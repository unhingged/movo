using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>
/// What Downloads and the others say. The same thing can be said twice, late, or about something movo doesn't know any more: each is written
/// so that hearing it again changes nothing.
/// </summary>
public sealed class Ears(Book book, Looker looker, Desk desk, IDownloads downloads, Eyes eyes, Bus bus) :
    IHandle<DownloadMoved>, IHandle<DownloadFinished>, IHandle<DownloadStuck>, IHandle<DownloadFreed>, IHandle<Reachable>, IHandle<TasteChanged>, IHandle<DownloadFailed>, IHandle<CheckNeeded>, IHandle<DownloadLanded>, IHandle<OldFilmSettled>,
    IHandle<LibraryChanged>, IHandle<PersonLeft>, IHandle<DataRestored>
{
    static readonly TimeSpan PauseTime = TimeSpan.FromSeconds(30);
    /// <summary>For Catalogue to read the folders again after a backup, and for Downloads to see what is still there.</summary>
    public static readonly TimeSpan LibraryTime = TimeSpan.FromMinutes(10);

    /// <summary>The download an event is about, if movo still has it. One that has to go hears it too, because somebody may press Undo.</summary>
    async Task On(string downloadId, string requestId, Func<Db, Request, Fetch, DateTimeOffset, Task> change, CancellationToken cancel, bool progress = false)
    {
        var name = await book.Read(async db =>
        {
            var l = await db.Set<Fetch>().Where(f => f.RequestId == requestId).ToListAsync(cancel);
            return l.Any(f => f.DownloadId == downloadId) ? null : l.FirstOrDefault(f => f.State is FetchState.Handing)?.Name ?? "";
        }, cancel);
        if (name == "") return;
        // It can be quicker than the answer to handing it over, or than a restart. Only when Downloads says it is this one
        if (name is not null)
        {
            string? id;
            try { id = await downloads.Find(requestId, name, cancel); }
            catch (Exception) when (!cancel.IsCancellationRequested) { return; }

            if (id != downloadId) return;
        }

        await book.Write(async db =>
        {
            if (await db.Requests().FirstOrDefaultAsync(r => r.Id == requestId, cancel) is not { } r) return;
            var now = book.Now;
            if (name is not null && r.Fetches.FirstOrDefault(f => f.State is FetchState.Handing && f.Name == name) is { } mine) Work.Adopt(db, r, mine, downloadId, now);
            if (r.Fetches.FirstOrDefault(f => f.DownloadId == downloadId) is { } fetch && fetch.State is not FetchState.Landed) await change(db, r, fetch, now);
        }, cancel, progress);
    }

    public Task Handle(DownloadMoved e, CancellationToken cancel) => On(e.DownloadId, e.RequestId, (db, r, f, now) =>
    {
        if (f.State is not FetchState.Downloading) return Task.CompletedTask;
        var percent = Math.Clamp(double.IsFinite(e.Percent) ? Math.Round(e.Percent, 1) : 0, 0, 100);
        if (percent > f.Percent || e.BytesPerSecond > 0) (f.Stuck, f.StalledAt) = (null, null);
        (f.Percent, f.BytesPerSecond, f.SecondsLeft) = (percent, Math.Max(0, e.BytesPerSecond), e.SecondsLeft is >= 0 ? e.SecondsLeft : null);
        // What the download app says right after Pause can be a moment old
        if (f.PauseWanted is { } wanted && wanted != e.Paused && !(f.PauseSentAt + PauseTime < now)) return Task.CompletedTask;
        (f.PauseWanted, f.PauseSentAt, f.Paused) = (null, null, e.Paused);
        // Somebody pressed resume in the download app itself
        if (r.Paused && !e.Paused) r.Paused = false;
        return Task.CompletedTask;
    }, cancel, progress: true);

    public Task Handle(DownloadFinished e, CancellationToken cancel) => On(e.DownloadId, e.RequestId, async (db, r, f, now) =>
    {
        if (f.State is not FetchState.Downloading) return;
        if (f.BytesPerSecond > 100_000) await Learn(db, f.BytesPerSecond, cancel);
        (f.State, f.Percent, f.Stuck, f.StalledAt, f.SecondsLeft, f.PauseWanted, f.PauseSentAt, f.Paused) = (FetchState.Importing, 100, null, null, null, null, null, false);
    }, cancel);

    static async Task Learn(Db db, long speed, CancellationToken cancel)
    {
        var row = await db.Settings.FindAsync([nameof(Pace)], cancel) ?? db.Settings.Add(new() { Key = nameof(Pace), Json = "{}" }).Entity;
        var old = JsonSerializer.Deserialize<Pace>(row.Json, Json.Options)!.BytesPerSecond;
        row.Json = JsonSerializer.Serialize(new Pace { BytesPerSecond = old == 0 ? speed : (old * 3 + speed) / 4 }, Json.Options);
    }

    public async Task Handle(DownloadStuck e, CancellationToken cancel)
    {
        var folk = await book.Folk(cancel);
        await On(e.DownloadId, e.RequestId, async (db, r, f, now) =>
        {
            if (e.Code is StuckCode.Stalled)
            {
                if (f.State is not FetchState.Downloading) return;
                f.StalledAt ??= now;
            }

            f.BytesPerSecond = 0;
            await Work.Stop(db, r, f, new(e.Code, e.Text, e.Code is StuckCode.Space && f.State < FetchState.Importing && f.Percent == 0), folk, now, cancel);
        }, cancel);
    }

    public async Task Handle(DownloadFreed e, CancellationToken cancel)
    {
        await On(e.DownloadId, e.RequestId, (db, r, f, now) =>
        {
            (f.Stuck, f.StalledAt) = (null, null);
            return Task.CompletedTask;
        }, cancel);
        // One that goes on means the download app is back, or there is room again
        await GoOn([StuckCode.Client, StuckCode.Space], cancel);
    }

    public Task Handle(Reachable e, CancellationToken cancel) => GoOn(e.Kind switch { ReachableKind.DownloadApp => [StuckCode.Client], ReachableKind.Folder => [StuckCode.Space], _ => [StuckCode.Sites] }, cancel);

    /// <summary>
    /// Another quality counts now. A request that is looking decides once more, because it may have judged by the old one a moment ago. One that found nothing looks again when
    /// something the indexers said before fits now, and otherwise waits for its turn, so a few presses on the quality page don't ask every site about every title. What is on its way stays.
    /// </summary>
    public async Task Handle(TasteChanged e, CancellationToken cancel)
    {
        var none = await book.Read(async db =>
        {
            var l = await db.Requests().Where(r => r.OpenFor != null && r.State == RequestState.Nothing).ToListAsync(cancel);
            var ids = l.Select(r => r.TitleId).ToList();
            var looks = await db.Set<Look>().Where(x => ids.Contains(x.TitleId)).ToDictionaryAsync(x => x.TitleId, cancel);
            var no = (await db.Set<Refusal>().Where(x => ids.Contains(x.TitleId)).ToListAsync(cancel)).ToLookup(x => x.TitleId, x => x.Key);
            return l.Where(r => r.Stuck?.Code is StuckCode.Nothing && looks.ContainsKey(r.TitleId)).Select(r => (Request: r, Look: looks[r.TitleId], Without: r.Fetches.Select(f => f.Key).Concat(no[r.TitleId]).ToHashSet())).ToList();
        }, cancel);
        var again = new HashSet<string>();
        foreach (var (r, look, without) in none)
        {
            try
            {
                var t = await looker.Title(r.TitleId, cancel);
                if (looker.Rank(t, r.Missing(), await looker.Counts(t, r.Wish, cancel), look, without).Any(w => w.Offer.Fits)) again.Add(r.Id);
            }
            catch (Exception x) when (x is Problem or HttpRequestException) { /* It has its turn anyway */ }
        }

        await book.Write(async db =>
        {
            foreach (var r in await db.Requests().Where(r => r.OpenFor != null && (r.State == RequestState.Approved || r.State == RequestState.Searching || again.Contains(r.Id))).ToListAsync(cancel))
            {
                r.Turn++;
                if (again.Contains(r.Id)) r.LookAt = null;
            }
        }, cancel);
        book.Wake();
    }

    /// <summary>Whatever waits for one of these needn't wait for its turn any longer.</summary>
    Task GoOn(StuckCode[] codes, CancellationToken cancel) => book.Write(async db =>
    {
        foreach (var r in await db.Requests().Where(r => r.OpenFor != null && (r.State == RequestState.Nothing || r.Fetches.Any(f => f.TryAt != null))).ToListAsync(cancel))
        {
            if (r.State is RequestState.Nothing && r.Stuck is { } s && codes.Contains(s.Code)) r.LookAt = null;
            foreach (var f in r.Fetches.Where(f => f.Active() && f.Stuck is { } s && codes.Contains(s.Code))) f.TryAt = null;
        }
    }, cancel);

    public Task Handle(DownloadFailed e, CancellationToken cancel) => On(e.DownloadId, e.RequestId, (db, r, f, now) =>
    {
        // Right after a backup it is only gone, because it ended long ago. That says nothing against the release
        if (r.CompareAt is null) return Work.GiveUp(db, r, f, now, e.Text, "That copy didn't work, so movo took another one", cancel);
        r.Fetches.Remove(f);
        return Task.CompletedTask;
    }, cancel);

    public async Task Handle(CheckNeeded e, CancellationToken cancel)
    {
        var folk = await book.Folk(cancel);
        await On(e.DownloadId, e.RequestId, async (db, r, f, now) =>
        {
            // The same question again, after somebody has answered it
            if (f.CheckId == e.CheckId && f.Stuck is null) return;
            (f.State, f.Percent, f.CheckId, f.StalledAt) = (FetchState.Importing, 100, e.CheckId, null);
            await Work.Stop(db, r, f, new(StuckCode.Check, e.Text), folk, now, cancel);
        }, cancel);
    }

    public Task Handle(DownloadLanded e, CancellationToken cancel) => On(e.DownloadId, e.RequestId, async (db, r, f, now) =>
    {
        if (e.TitleId != r.TitleId)
        {
            await Work.GiveUp(db, r, f, now, "It was another title", "That copy didn't work, so movo took another one", cancel);
            return;
        }

        (f.State, f.Percent, f.Stuck, f.StalledAt, f.SecondsLeft, f.BytesPerSecond, f.PauseWanted, f.Paused, f.TryAt) = (FetchState.Landed, 100, null, null, null, 0, null, false, null);
        if (r.Kind is TitleKind.Movie) return;
        // A pack can hold less than its name says, or more
        var here = e.Files.SelectMany(x => x.Episodes).ToHashSet();
        if (here.Count == 0) return;
        var missing = r.Missing().ToHashSet();
        var brings = r.Pieces.Where(p => here.Contains(p) && (f.Brings.Contains(p) || missing.Contains(p))).ToList();
        var short_ = f.Brings.Except(brings).ToList();
        f.Brings = brings;
        if (short_.Count == 0 || f.LeaveAt is not null || r.OpenFor is null) return;
        if (brings.Count == 0) await db.Refuse(r.TitleId, f.Key, now, cancel);
        (r.Looking, r.LookAt, r.Looks) = (false, null, 0);
        db.Log(r, now, $"{Words.Cap(Words.What(short_, r.Wish))} {(short_.Count == 1 ? "wasn't" : "weren't")} in it, so movo looks again", "Some of it is still missing, so movo looks again");
    }, cancel);

    /// <summary>The film from before movo is gone, or both are here and movo asks. Said twice, the second one finds nothing to settle.</summary>
    public async Task Handle(OldFilmSettled e, CancellationToken cancel)
    {
        var (folk, name) = (await book.Folk(cancel), Words.File(e.Film.Path));
        var title = await book.Write(async db =>
        {
            if (await db.Requests().FirstOrDefaultAsync(r => r.Id == e.RequestId, cancel) is not { } r || r.Fetches.FirstOrDefault(f => f.DownloadId == e.DownloadId) is not { } f) return null;
            var (now, asked, both) = (book.Now, r.Both is not null, e.Stays is null ? null : $"movo kept the film you had. {e.Stays}");
            if (f.Old is null && (r.Both == both || f.LeaveAt is not null)) return null;
            (f.Old, r.Both) = (null, both);
            db.Log(r, now, e.Stays is null ? $"{name}, {Words.Gb(e.Film.Size)}, is deleted. {e.Film.By} said so" : $"{name} stays. {e.Stays}", null);
            if (r.Both is { } why && !asked) db.AskBoth(r, now, folk.Admins, why);
            return r.TitleName;
        }, cancel);
        if (title is not null && e.Stays is null) await bus.Say(new Happened($"{e.Film.By} replaced a film from before movo", $"{name}, {Words.Gb(e.Film.Size)}, was deleted when the new copy of {title} was in its place."), cancel);
    }

    /// <summary>Something may be here that nobody downloaded through movo. What is on its way for it is left alone.</summary>
    public async Task Handle(LibraryChanged e, CancellationToken cancel)
    {
        var waiting = await book.Read(db => db.Requests().Where(r => r.OpenFor != null && e.TitleIds.Contains(r.TitleId) && !r.Swap).ToListAsync(cancel), cancel);
        foreach (var old in waiting.Where(r => r.CompareAt is not null || r.Missing().Count > 0))
        {
            HashSet<EpisodeRef> here;
            try { here = await looker.Here(await looker.Title(old.TitleId, cancel), cancel); }
            catch (Problem) { continue; }

            await book.Write(async db => (await db.Find(old.Id, cancel) is { OpenFor: not null } r) && r.Came(here, book.Now), cancel);
        }

        if (waiting.Count == 0 && e.TitleIds.Count > 0) await book.Said();
    }

    public Task Handle(PersonLeft e, CancellationToken cancel) => desk.PersonLeft(e.PersonId, cancel);

    public async Task Handle(DataRestored e, CancellationToken cancel)
    {
        eyes.Clear();
        await book.Write(async db =>
        {
            var (now, soon, old) = (book.Now, book.Now + LibraryTime, book.Now - Looker.Fresh);
            // They were told in the time the backup doesn't know about
            await db.Set<Telling>().ExecuteDeleteAsync(cancel);
            // The indexers have forgotten their offers, so the same releases need new ones
            await db.Set<Look>().Where(l => l.At > old).ExecuteUpdateAsync(l => l.SetProperty(x => x.At, old), cancel);
            await db.Set<Follow>().Where(f => f.LookAt == null || f.LookAt < soon).ExecuteUpdateAsync(f => f.SetProperty(x => x.LookAt, soon), cancel);
            foreach (var r in await db.Requests().Where(r => r.OpenFor != null).ToListAsync(cancel))
            {
                // An answer to a question from before the backup never fits
                r.Turn += 1000;
                if (r.State is RequestState.Asked) continue;
                (r.CompareAt, r.Looking, r.LookAt) = (soon, false, null);
                foreach (var f in r.Fetches) (f.StalledAt, f.Stuck, f.TryAt, f.BytesPerSecond, f.SecondsLeft) = (null, f.Stuck?.Code is StuckCode.Check ? f.Stuck : null, null, 0, null);
                db.Log(r, now, "A backup was restored. movo compares it with the library first", null);
            }
        }, cancel);
        await book.Said();
        book.Wake();
    }
}
