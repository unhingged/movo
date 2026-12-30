using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>
/// One step of one request. It asks something outside, or it saves what comes next, and it is over: a crash between any two steps loses nothing.
/// What asked outside looks at the request again before it saves, because somebody may have pressed something in the meantime.
/// </summary>
public sealed class Work(Book book, Looker looker, IReleases releases, IDownloads downloads, Secrets secrets)
{
    static readonly int[] NothingPauses = [2, 4, 8, 12, 24], SitesPauses = [5, 10, 20, 40, 60], Retries = [1, 2, 5, 10];
    static T At<T>(T[] list, int n) => list[Math.Clamp(n, 1, list.Length) - 1];

    /// <summary>False when there was nothing to do after all.</summary>
    public async Task<bool> Step(string id, CancellationToken cancel)
    {
        var r = await book.Read(db => db.Requests().FirstOrDefaultAsync(r => r.Id == id, cancel), cancel);
        if (r is null) return false;
        var now = book.Now;
        if (r is { CompareAt: not null, OpenFor: not null })
        {
            if (r.CompareAt <= now) await Compare(r, cancel);
            return r.CompareAt <= now;
        }

        bool Due(Fetch f) => !(f.TryAt > now);
        var waits = r.UndoUntil > now;
        var active = r.OpenFor is null ? [] : r.Fetches.Where(f => f.Active() && Due(f)).ToList();

        if (!waits && r.Fetches.FirstOrDefault(f => f.LeaveAt <= now && Due(f)) is { } gone) await Remove(r, gone, cancel);
        else if (active.FirstOrDefault(f => f.State is FetchState.Handing) is { } lost) await Recover(r, lost, cancel);
        else if (!waits && active.FirstOrDefault(f => f.State is FetchState.Picked) is { } picked) await Get(r, picked, cancel);
        else if (!waits && !r.Paused && !(r.HoldUntil > now) && active.FirstOrDefault(f => f.State is FetchState.Held) is { } held) await Hand(r, held, cancel);
        else if (active.FirstOrDefault(f => f.State is FetchState.Downloading && f.StalledAt + Course.StallLimit <= now) is { } stalled) await GiveUp(r, stalled, "No progress for 6 hours", "That copy got stuck, so movo took another one", cancel);
        else if (active.FirstOrDefault(f => f.State is FetchState.Downloading && f.PauseWanted is not null && f.PauseSentAt is null) is { } pause) await Pause(r, pause, cancel);
        else if (r.OpenFor is not null && r.State is not RequestState.Asked && !(r.LookAt > now) && !(r.HoldUntil > now) && (r.Pieces.Count == 0 || r.Missing().Count > 0)) await Look(r, cancel);
        else
        {
            // Loading it is enough: when it is due next is worked out again
            await book.Write(db => db.Requests().FirstOrDefaultAsync(x => x.Id == id, cancel), cancel);
            return false;
        }

        return true;
    }

    /// <summary>Changes one download, if it is still there.</summary>
    Task On(Request r, Fetch f, Func<Db, Request, Fetch, DateTimeOffset, Task> change, CancellationToken cancel) => book.Write(async db =>
    {
        if (await db.Requests().FirstOrDefaultAsync(x => x.Id == r.Id, cancel) is { } now && now.Fetches.FirstOrDefault(x => x.Id == f.Id) is { } fetch) await change(db, now, fetch, book.Now);
    }, cancel);

    Task On(Request r, Fetch f, Action<Fetch, DateTimeOffset> change, CancellationToken cancel) => On(r, f, (_, _, x, now) => { change(x, now); return Task.CompletedTask; }, cancel);

    static void Later(Fetch f, DateTimeOffset now) => f.TryAt = now.AddMinutes(At(Retries, ++f.Tries));

    // ---------- After a backup ----------

    /// <summary>What a restored request says was on its way may have landed long ago, or be gone. The library and Downloads know.</summary>
    async Task Compare(Request r, CancellationToken cancel)
    {
        HashSet<EpisodeRef> here;
        var there = new Dictionary<string, string?>();
        try
        {
            here = await looker.Here(await looker.Title(r.TitleId, cancel), cancel);
            foreach (var f in r.Fetches.Where(f => f.Active() && f.DownloadId is not null)) there[f.Id] = await downloads.Find(r.Id, f.Name, cancel);
        }
        catch (Exception) when (!cancel.IsCancellationRequested)
        {
            await book.Write(async db => { if (await db.Find(r.Id, cancel) is { CompareAt: not null } x) x.CompareAt = book.Now.AddMinutes(1); }, cancel);
            return;
        }

        await book.Write(async db =>
        {
            if (await db.Find(r.Id, cancel) is not { CompareAt: not null } x) return;
            var now = book.Now;
            x.Came(here, now);
            var gone = x.Fetches.Where(f => f.Active() && there.TryGetValue(f.Id, out var id) && id is null).ToList();
            foreach (var f in gone) x.Fetches.Remove(f);
            foreach (var f in x.Fetches.Where(f => f.Active())) if (there.GetValueOrDefault(f.Id) is { } id) f.DownloadId = id;
            x.CompareAt = null;
            if (gone.Count > 0) db.Log(x, now, "The download isn't there any more, so movo looks again", "movo looks for it again");
        }, cancel);
    }

    // ---------- What has to go ----------

    async Task Remove(Request r, Fetch f, CancellationToken cancel)
    {
        try
        {
            var id = f.DownloadId ?? (f.State is FetchState.Handing ? await downloads.Find(r.Id, f.Name, cancel) : null);
            if (id is not null && f.State is not FetchState.Landed) await downloads.Remove(id, cancel);
        }
        catch (Exception e) when (!cancel.IsCancellationRequested && e is not Problem { Status: 404 })
        {
            await On(r, f, Later, cancel);
            return;
        }

        await On(r, f, (db, now, x, _) =>
        {
            now.Fetches.Remove(x);
            return Task.CompletedTask;
        }, cancel);
    }

    /// <summary>movo never takes this release again for this title, and looks for the next best.</summary>
    Task GiveUp(Request r, Fetch f, string why, string plain, CancellationToken cancel) => On(r, f, (db, now, x, at) => GiveUp(db, now, x, at, why, plain, cancel), cancel);

    /// <summary>Why is a sentence or two for people who run movo.</summary>
    public static async Task GiveUp(Db db, Request r, Fetch f, DateTimeOffset now, string why, string plain, CancellationToken cancel)
    {
        if (!f.Active()) return;
        if (f.File is not null) r.FileProblem = why;
        await db.Refuse(r.TitleId, f.Key, now, cancel);
        f.LeaveAt = now;
        Lapse(db, r, f, now);
        (r.Looking, r.LookAt, r.Looks, r.Stuck) = (false, null, 0, null);
        if (r.OpenFor is not null) db.Log(r, now, $"{why.TrimEnd('.', ' ')}. movo {(f.File is null ? "takes the next best release" : "looks for a release")}", plain);
    }

    /// <summary>Somebody wanted the film from before movo replaced with this very release, and it won't come. movo chooses the next one by itself, and for that nobody said yes. So the old one stays, and movo asks when the new one is here.</summary>
    public static void Lapse(Db db, Request r, Fetch f, DateTimeOffset now)
    {
        if (f.Old is not { } old) return;
        r.Both = $"The copy {old.By} chose isn't the one that came. movo took another one by itself, so it kept the film you had.";
        db.Log(r, now, $"{Words.File(old.Path)} stays, because {old.By} chose another copy than the one that comes now", null);
    }

    // ---------- From a release to a download ----------

    /// <summary>Gets what the download app needs while the offer is still good, also when it starts only tonight.</summary>
    async Task Get(Request r, Fetch f, CancellationToken cancel)
    {
        Grab grab;
        try { grab = await releases.Fetch(f.Offer.Id, cancel); }
        catch (Problem p) when (p.Code is "not-a-torrent" or "not-an-nzb")
        {
            await GiveUp(r, f, p.Message, "That copy didn't work, so movo took another one", cancel);
            return;
        }
        catch (Problem p) when (p.Code is "offer-gone")
        {
            await Renew(r, f, cancel);
            return;
        }
        catch (Exception e) when (!cancel.IsCancellationRequested)
        {
            // The site is away for a moment, or for longer. The release is as good as before
            if (f.Tries < 2) await On(r, f, Later, cancel);
            else await Stuck(r, f, new(StuckCode.Sites, $"{(e is Problem p ? Sentence(p.Message) : $"{f.Offer.IndexerName} doesn't answer")}. movo keeps the release and tries again."), cancel);
            return;
        }

        var locked = secrets.Lock(JsonSerializer.Serialize(grab, Json.Options));
        await On(r, f, (x, _) =>
        {
            if (x.State is FetchState.Picked) (x.Grab, x.State, x.TryAt, x.Tries, x.Stuck) = (locked, FetchState.Held, null, 0, null);
        }, cancel);
    }

    /// <summary>An offer runs out after an hour. The same release under its new id is as good. One that couldn't be fetched the whole hour, or isn't offered any more, makes room for another.</summary>
    async Task Renew(Request r, Fetch f, CancellationToken cancel)
    {
        OfferView? same = null;
        var t = await looker.Title(r.TitleId, cancel);
        if (Planner.Next(t, f.Brings, r.Wish, [], [], false) is { } scope)
        {
            await looker.Forget(r.TitleId, cancel);
            var found = await looker.Ask(t, scope, cancel);
            if (found is { Asked: > 0, Answered: 0 })
            {
                await Stuck(r, f, new(StuckCode.Sites, "None of the indexers answers. movo keeps the release and tries again."), cancel);
                return;
            }

            same = found.Offers.FirstOrDefault(o => Planner.Key(o) == f.Key);
        }

        await On(r, f, async (db, now, x, at) =>
        {
            if (x.State is not FetchState.Picked || !x.Active()) return;
            if (same is not null && (x.Stuck is not null || x.Tries >= 3)) await GiveUp(db, now, x, at, x.Stuck is null ? "The indexer doesn't give this release" : Sentence(x.Stuck.Text), "That copy didn't work, so movo took another one", cancel);
            else if (same is not null) (x.Offer, x.TryAt, x.Tries) = (same, null, x.Tries + 1);
            else
            {
                Lapse(db, now, x, at);
                now.Fetches.Remove(x);
                (now.Looking, now.LookAt, now.Looks) = (false, null, 0);
                db.Log(now, at, $"{(x.Offer.IndexerId.Length == 0 ? "The link ran out before movo could use it" : $"{x.Offer.Name} isn't offered any more")}, so movo chooses again", null);
            }
        }, cancel);
    }

    async Task Hand(Request r, Fetch f, CancellationToken cancel)
    {
        if (f.File is null)
        {
            var room = await downloads.RoomFor(r.Kind, f.Offer.Size, cancel);
            if (!room.Enough)
            {
                await Stuck(r, f, new(StuckCode.Space, $"It needs {Words.Gb(f.Offer.Size)} and {room.Folder} has {(room.Free is { } free ? $"{Words.Gb(free)} left" : "less than that")}."), cancel);
                return;
            }
        }

        var t = await looker.Title(r.TitleId, cancel);
        var mine = false;
        await On(r, f, (_, now, x, at) =>
        {
            // Somebody may have paused, stopped or swapped it since
            mine = x.State is FetchState.Held && x.Active() && now is { Paused: false, OpenFor: not null } && now.Turn == r.Turn && !(now.HoldUntil > at) && !(now.UndoUntil > at);
            if (mine) x.State = FetchState.Handing;
            return Task.CompletedTask;
        }, cancel);
        if (!mine) return;

        var w = Planner.Ask(t, f.Brings, r.Wish);
        var order = new Order(r.Id, t, w.Seasons, w.Episodes, r.Wish.FolderId) { Old = f.Old };
        string id;
        try { id = f.File is not null ? await downloads.Use(f.File, order, cancel) : await downloads.Start(JsonSerializer.Deserialize<Grab>(secrets.Open(f.Grab!), Json.Options)!, order, cancel); }
        catch (Problem p) when (p.Code is "client" or "no-client" or "space")
        {
            // It stays Handing: whether the download app has it after all is asked before the next try
            var client = p.Code is not "space";
            await Stuck(r, f, new(client ? StuckCode.Client : StuckCode.Space, client ? $"{Sentence(p.Message)}. movo keeps {(f.File is null ? "the release and sends it" : "your choice and files it")} {(p.Code is "client" ? "when it's back" : "once one is connected")}." : p.Message, !client && f.File is null, p.Code is "no-client"), cancel);
            return;
        }
        catch (Problem p)
        {
            await GiveUp(r, f, p.Message, "That copy didn't work, so movo took another one", cancel);
            return;
        }
        catch (Exception) when (!cancel.IsCancellationRequested)
        {
            await On(r, f, Later, cancel);
            return;
        }

        await Started(r, f, id, cancel);
    }

    static string Sentence(string text) => text.Split(". ")[0].TrimEnd('.');

    Task Started(Request r, Fetch f, string id, CancellationToken cancel) => On(r, f, (db, now, x, at) =>
    {
        Adopt(db, now, x, id, at);
        return Task.CompletedTask;
    }, cancel);

    /// <summary>The download app has it. An event may have said so before the call came back.</summary>
    public static void Adopt(Db db, Request r, Fetch f, string id, DateTimeOffset now)
    {
        if (f.State is not FetchState.Handing) return;
        (f.DownloadId, f.State, f.Stuck, f.TryAt, f.Tries, f.Grab) = (id, f.File is null ? FetchState.Downloading : FetchState.Importing, null, null, 0, null);
        if (r.Paused) f.PauseWanted = true;
        if (r.OpenFor is not null) db.Log(r, now, f.File is null ? "The download started" : "movo files the one that is here", "The download started");
    }

    /// <summary>movo stopped between giving a release away and writing that down, or the download app didn't say what became of it. Asking comes before trying again, so nothing starts twice.</summary>
    async Task Recover(Request r, Fetch f, CancellationToken cancel)
    {
        string? id;
        try { id = await downloads.Find(r.Id, f.Name, cancel); }
        catch (Exception) when (!cancel.IsCancellationRequested)
        {
            await On(r, f, Later, cancel);
            return;
        }

        if (id is not null) await Started(r, f, id, cancel);
        else await On(r, f, (x, _) => { if (x.State is FetchState.Handing) (x.State, x.TryAt) = (FetchState.Held, null); }, cancel);
    }

    async Task Stuck(Request r, Fetch f, Stuck stuck, CancellationToken cancel)
    {
        var folk = await book.Folk(cancel);
        await On(r, f, async (db, now, x, at) =>
        {
            Later(x, at);
            await Stop(db, now, x, stuck, folk, at, cancel);
        }, cancel);
    }

    /// <summary>Something is in the way. It is written down and told once, however often it is said.</summary>
    public static async Task Stop(Db db, Request r, Fetch f, Stuck stuck, Folk folk, DateTimeOffset now, CancellationToken cancel)
    {
        var known = f.Stuck?.Code == stuck.Code;
        // The download app is away for all of them, and telling that once is enough
        var heard = stuck.Code is StuckCode.Client && (r.Fetches.Any(x => x.Stuck?.Code is StuckCode.Client) || (await db.Set<Fetch>().Where(x => x.State != FetchState.Landed && x.LeaveAt == null).Select(x => x.Stuck).ToListAsync(cancel)).Any(s => s?.Code is StuckCode.Client));
        f.Stuck = stuck;
        if (known || !f.Active() || r.OpenFor is null) return;
        if (stuck.Code is StuckCode.Stalled) return;
        db.Log(r, now, stuck.Code switch { StuckCode.Client => stuck.Missing ? "There is no download app yet" : "The download app doesn't answer", StuckCode.Space => !stuck.Unfinished ? "Not enough space" : stuck.Text.Contains("isn't there", StringComparison.Ordinal) ? "The disk it downloads to isn't connected" : "No room to download it", StuckCode.Sites => stuck.Text, _ => $"Waiting for a check: {stuck.Text}" },
            stuck.Code switch { StuckCode.Client => "Waiting for the download app", StuckCode.Space => "The disk is full", StuckCode.Sites => "movo couldn't get it yet and tries again", _ => "Waiting for a check" });
        if (!heard) db.Tell(r, now, stuck.Code is StuckCode.Check ? NoteKind.Check : NoteKind.Stuck, folk.Admins, stuck.Code switch { StuckCode.Client => Sentence(stuck.Text), StuckCode.Check => $"movo asks about {r.TitleName}", StuckCode.Space when stuck.Unfinished => $"No room to download {r.TitleName}", _ => $"{r.TitleName} needs a look" }, more: stuck.Text);
    }

    async Task Pause(Request r, Fetch f, CancellationToken cancel)
    {
        var pause = f.PauseWanted!.Value;
        try { await (pause ? downloads.Pause(f.DownloadId!, cancel) : downloads.Resume(f.DownloadId!, cancel)); }
        catch (Exception) when (!cancel.IsCancellationRequested)
        {
            await On(r, f, Later, cancel);
            return;
        }

        await On(r, f, (x, now) => { if (x.PauseWanted == pause) (x.PauseSentAt, x.TryAt, x.Tries, x.Paused, x.BytesPerSecond) = (now, null, 0, pause, pause ? 0 : x.BytesPerSecond); }, cancel);
    }

    // ---------- Looking and choosing ----------

    /// <summary>One look at a time: what nothing was found for is asked for more closely in the next step. Everything the indexers say is kept, so no question is asked twice.</summary>
    async Task Look(Request r, CancellationToken cancel)
    {
        if (r.Wish.QualityId is { } quality && await looker.Choices(r, cancel) is var choices && choices.All.All(q => q.Id != quality))
        {
            await Change(r, (db, x, now) =>
            {
                x.Wish = x.Wish with { QualityId = null };
                db.Log(x, now, $"The quality chosen for it was deleted, so movo uses \"{choices.All.FirstOrDefault(q => q.Id == choices.Default)?.Name}\"", null);
            }, cancel);
            return;
        }

        TitleInfo t;
        Resolved? count = null;
        IReadOnlyList<EpisodeRef> missing;
        DateOnly? next;
        try
        {
            t = await looker.Title(r.TitleId, cancel);
            if (r.Pieces.Count == 0) count = await looker.Resolve(t, r.Wish, r.Swap, cancel);
            (missing, next) = await looker.Out(t, r.Missing(), cancel);
        }
        catch (Exception e) when (!cancel.IsCancellationRequested && e is not Problem { Status: 404 })
        {
            await Change(r, (_, x, now) => x.LookAt = now.AddMinutes(10), cancel);
            return;
        }

        if (count is { Pieces.Count: > 0 })
        {
            await Change(r, (_, x, _) => (x.Pieces, x.Rest) = (count.Pieces, count.Later is null ? null : book.Today), cancel);
            return;
        }

        if (count is not null && count.Later is null)
        {
            // It got here some other way
            await Change(r, (_, x, _) => x.State = RequestState.Ready, cancel);
            return;
        }

        if (missing.Count == 0)
        {
            var day = count?.Later ?? next ?? book.Today.AddDays(1);
            var opens = book.Midnight(day <= book.Today ? book.Today.AddDays(1) : day);
            await Change(r, (db, x, now) =>
            {
                (x.Looking, x.Stuck) = (false, null);
                // What is on its way goes on. Otherwise all of it waits, and the page says until when
                if (x.Fetches.Any(Course.Active)) x.LookAt = opens;
                else x.HoldUntil = opens;
                var text = $"Waits for its release {Words.Day(day, book.Today)}";
                db.Log(x, now, text, text);
            }, cancel);
            return;
        }

        if (!r.Swap && await looker.Here(t, cancel) is var here && missing.Any(here.Contains))
        {
            // It got here some other way
            await Change(r, (_, x, now) => x.Came(here, now), cancel);
            return;
        }

        var (look, without) = await book.Read(async db =>
        {
            var used = r.Fetches.Select(f => f.Key).ToHashSet();
            used.UnionWith(await (r.Swap ? Looker.Had(db, r.TitleId, cancel) : Looker.Refused(db, r.TitleId, cancel)));
            return (await Looker.Of(db, r.TitleId, cancel), used);
        }, cancel);
        // When somebody opened the page a moment ago, movo knows already and doesn't ask again
        if (!(look?.At > book.Now - Looker.Fresh)) look = null;
        var counts = await looker.Counts(t, r.Wish, cancel);
        var ranked = looker.Rank(t, missing, counts, look, without);
        var plan = Planner.Choose(missing, ranked);
        var scope = plan.Short.Count == 0 ? null : Planner.Next(t, missing, r.Wish, look?.Scopes ?? [], plan.Short, true);

        if (scope is null)
        {
            await Decide(r, plan, looker.Rank(t, missing, counts, look).Count, cancel);
            return;
        }

        if (!r.Looking)
        {
            await Change(r, (db, x, now) =>
            {
                x.Looking = true;
                if (x.Looks == 0) db.Log(x, now, "Asking the indexers", "movo started looking");
            }, cancel);
            return;
        }

        if (look is null) await looker.Forget(r.TitleId, cancel);
        var found = await looker.Ask(t, scope, cancel);
        if (found.Answered == 0) await Nobody(r, found.Asked == 0, cancel);
    }

    /// <summary>Only when nobody changed the course while movo was asking.</summary>
    Task Change(Request r, Action<Db, Request, DateTimeOffset> change, CancellationToken cancel) => book.Write(async db =>
    {
        if (await db.Find(r.Id, cancel) is { OpenFor: not null } x && x.Turn == r.Turn && x.State is not RequestState.Asked) change(db, x, book.Now);
    }, cancel);

    async Task Decide(Request r, Plan plan, int all, CancellationToken cancel)
    {
        var folk = await book.Folk(cancel);
        await Change(r, (db, x, now) =>
        {
            x.Looking = false;
            foreach (var p in plan.Picks)
            {
                x.Fetches.Add(new() { Id = Ids.New(), RequestId = x.Id, Offer = p.Offer, Brings = p.Brings, At = now });
                db.Log(x, now, $"Picked {p.Offer.Name}{(p.Offer.Why.Count > 0 ? $": {string.Join(", ", p.Offer.Why)}" : "")}", x.Fetches.Count == 1 ? "Found a good copy" : null);
            }

            if (plan.Short.Count == 0)
            {
                (x.Stuck, x.LookAt, x.Looks) = (null, null, 0);
                return;
            }

            x.Looks = x.Stuck?.Code is StuckCode.Nothing ? x.Looks + 1 : 1;
            x.LookAt = now.AddHours(At(NothingPauses, x.Looks));
            var what = r.Kind is TitleKind.Series && plan.Picks.Count > 0 ? $"Nothing good enough for {Words.What(plan.Short, x.Wish)}" : all == 0 ? "No indexer has it yet" : $"{all} found, none fits";
            x.Stuck = new(StuckCode.Nothing, $"{what}. movo looks again every few hours.");
            if (x.Looks > 1) return;
            db.Log(x, now, plan.Picks.Count > 0 ? what : $"{Words.Many(all, "release")}, none good enough", "Nothing good enough yet, movo keeps looking");
            if (plan.Picks.Count == 0) db.Tell(x, now, NoteKind.Stuck, folk.Admins, $"Nothing good enough for {x.TitleName} yet", more: x.Stuck.Text);
        }, cancel);
    }

    async Task Nobody(Request r, bool none, CancellationToken cancel)
    {
        var folk = await book.Folk(cancel);
        await Change(r, (db, x, now) =>
        {
            x.Looking = false;
            x.Looks = x.Stuck?.Code is StuckCode.Sites ? x.Looks + 1 : 1;
            x.LookAt = now.AddMinutes(At(SitesPauses, x.Looks));
            x.Stuck = new(StuckCode.Sites, none ? $"There is no indexer for {(x.Kind is TitleKind.Movie ? "movies" : "series")} yet, so movo can't look for it." : "None of the indexers answers, so movo can't look for it.");
            if (x.Looks > 1) return;
            db.Log(x, now, none ? "There is no indexer to ask" : "No indexer answers", "movo couldn't search");
            db.Tell(x, now, NoteKind.Stuck, folk.Admins, $"{x.TitleName} needs a look", more: x.Stuck.Text);
        }, cancel);
    }
}
