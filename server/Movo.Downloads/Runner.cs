using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>Only one thing at a time happens to a download. Somebody who removes one stops what is going on with it.</summary>
public sealed class Turns
{
    readonly ConcurrentDictionary<string, SemaphoreSlim> turns = new();
    readonly ConcurrentDictionary<string, CancellationTokenSource> busy = new();

    public sealed class Turn(Action end, CancellationToken stop) : IDisposable
    {
        public CancellationToken Stop { get; } = stop;
        public void Dispose() => end();
    }

    /// <summary>Whoever is at work stops, because the database under them is another one now.</summary>
    public void StopAll()
    {
        foreach (var at in busy.Values) try { at.Cancel(); } catch (ObjectDisposedException) { }
    }

    /// <summary>Null when somebody else is at it and there is no time to wait. most: how long, when it isn't for as long as it takes.</summary>
    public async Task<Turn?> Take(string id, bool wait = true, bool stop = false, TimeSpan? most = null, CancellationToken cancel = default)
    {
        var turn = turns.GetOrAdd(id, _ => new(1));
        if (stop && busy.TryGetValue(id, out var other)) try { await other.CancelAsync(); } catch (ObjectDisposedException) { }
        if (!await turn.WaitAsync(wait ? most ?? Timeout.InfiniteTimeSpan : TimeSpan.Zero, cancel)) return null;
        var mine = busy[id] = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        return new(() => { busy.TryRemove(id, out _); mine.Dispose(); turn.Release(); }, mine.Token);
    }
}

sealed class Holds : IDisposable
{
    public List<IDisposable> All { get; } = [];
    public void Dispose() => All.ForEach(h => h.Dispose());
}

/// <summary>Takes every download one step further. Each step is saved before the next begins, and every step can be done again without harm.</summary>
public sealed class Runner(Db db, Where where, Apps apps, Filing filing, Doubts doubts, ICatalogue catalogue, ILibrary library, IReleases releases, Settings settings, Jellyfin player,
    Bus bus, Live live, INotify notify, IPeople people, Turns turns, Between between, TimeProvider clock, ILogger<Runner> log, Copies copies, FileLoopNudge nudge, Follows follows)
{
    static readonly TimeSpan Patience = TimeSpan.FromMinutes(15), Silence = TimeSpan.FromMinutes(1), Vanished = TimeSpan.FromMinutes(2), Moment = TimeSpan.FromSeconds(1);

    DbSet<Job> Jobs => db.Set<Job>();
    DateTimeOffset Now => clock.GetUtcNow();

    async Task Save(string step, CancellationToken cancel)
    {
        await db.SaveChangesAsync(cancel);
        between.Here(step);
    }

    // ---------- Handing over ----------

    /// <summary>Gives a download to its app. The app knows it by its hash or by the mark in its name, so doing this twice makes one download.</summary>
    public async Task HandOver(Job job, CancellationToken cancel)
    {
        var saved = (await where.Apps(cancel)).Of(job.App) ?? throw new Problem("client", $"{Apps.NameOf(job.App!.Value)} isn't connected any more.");
        var places = await where.Places(cancel);
        var app = await apps.Open(saved, cancel);
        var facts = await apps.Facts(saved, cancel);
        var temp = places.Temp && !job.Direct && facts.HasUnfinished ? places.TheirUnfinished : null;
        var name = saved.Kind is AppKind.Sabnzbd ? Marked(job) : job.Name;
        var still = (await settings.Get<Stillness>(cancel)).On;
        job.AppId = await apps.Try(saved, () => app.Add(new(name, job.File, job.Magnet, job.Tags, saved.Theirs, temp, job.ShareRatio is not null || job.ShareMinutes is not null) { Paused = still }, cancel));
        between.Here("handed over");
        (job.InApp, job.Stage, job.MovedAt, job.File, job.Magnet, job.Detail, job.Paused, job.Held) = (true, Stage.Downloading, Now, null, null, "Starting", still, still ? true : null);
        await Save("handover saved", cancel);
    }

    /// <summary>SABnzbd gives an id only in its answer. When that gets lost, movo finds the job by this name. A password in the name has to stay at its end.</summary>
    static string Marked(Job job) => job.Name.IndexOf("{{", StringComparison.Ordinal) is > 0 and var at ? $"{job.Name[..at]}.movo-{job.Id}{job.Name[at..]}" : $"{job.Name}.movo-{job.Id}";

    // ---------- Following the download apps ----------

    /// <summary>One look at every download app, and what follows from it.</summary>
    public async Task Follow(CancellationToken cancel)
    {
        var saved = await where.Apps(cancel);
        var changed = false;
        foreach (var app in saved.All)
        {
            IReadOnlyList<Download>? list = null;
            var ids = await Jobs.AsNoTracking().Where(j => j.App == app.Kind && (j.InApp || j.Stage == Stage.Sending)).OrderBy(j => j.At).Select(j => j.Id).ToListAsync(cancel);
            try
            {
                var open = await apps.Open(app, cancel);
                list = await apps.Try(app, () => open.List(cancel));
                if (app.Kind is AppKind.Sabnzbd) await UsenetFolder(open, cancel); else list = apps.Counted(list);
                changed |= await ByHand(app, list, cancel);
            }
            catch (Problem p) { log.LogInformation("{App} doesn't answer: {Why}", app.Name, p.Message); }

            if (list is not null && apps.Back(app.Kind)) await bus.Say(new Reachable(ReachableKind.DownloadApp), cancel);

            foreach (var id in ids)
            {
                using var turn = await turns.Take(id, wait: false, cancel: cancel);
                if (turn is null || await Load(id, cancel) is not { } job) continue;
                try { changed |= list is null ? await Unanswered(job, app, cancel) : await Step(job, app, list, cancel); }
                catch (Problem p) when (job.Stage is Stage.Sending or Stage.Downloading) { changed |= await Trouble(job, p, cancel); }
                catch (Problem p) { log.LogInformation("{Job} waits: {Why}", job.Id, p.Message); }
            }
        }

        if (changed) await live.Changed("downloads", "checks", "clients");
    }

    async Task<Job?> Load(string id, CancellationToken cancel)
    {
        // One that this round has seen already may have changed since. Any other is read now, and once is enough: this happens every few seconds for everything in the download apps
        var seen = Jobs.Local.FindEntry(id);
        if (seen is null) return await Jobs.FindAsync([id], cancel);
        await seen.ReloadAsync(cancel);
        return seen.State is EntityState.Detached ? null : seen.Entity;
    }

    async Task<bool> Step(Job job, SavedApp app, IReadOnlyList<Download> list, CancellationToken cancel)
    {
        if (job.Stage is Stage.Sending)
        {
            if (!list.Any(d => d.Id == job.AppId || d.Name.Contains(job.Id)) && await WasFiled(job, cancel)) return true;
            if (await NoRoom(job, app, cancel) is { } full) return await Trouble(job, full, cancel);
            await HandOver(job, cancel);
            await Free(job, cancel);
            return true;
        }

        var there = list.FirstOrDefault(d => d.Id == job.AppId);
        if (job.Stage is Stage.Downloading) return await Progress(job, app, there is null ? null : await Still(job, app, there, cancel), cancel);
        if (job.Stage is Stage.Landed or Stage.Removed or Stage.Failed) return await EndSharing(job, app, there, cancel);
        return false;
    }

    /// <summary>While everything is paused, whatever starts to move is paused too, unless somebody let this one go on. Afterwards only what movo paused itself goes on.</summary>
    async Task<Download> Still(Job job, SavedApp app, Download there, CancellationToken cancel)
    {
        var on = (await settings.Get<Stillness>(cancel)).On;
        if (on ? job.Held is false || there.State is not ("getting" or "waiting") : job.Held is null) return there;
        var stop = on || job.Held is true && there.State == "paused";
        if (stop)
        {
            var open = await apps.Open(app, cancel);
            await apps.Try(app, async () => { await (on ? open.Pause(there.Id, cancel) : open.Resume(there.Id, cancel)); return true; });
            between.Here(on ? "held" : "let go on");
        }

        job.Held = on ? true : null;
        if (!on) job.MovedAt = Now;
        await Save("pause for all saved", cancel);
        return !stop ? there : there with { State = on ? "paused" : "waiting", Speed = 0, SecondsLeft = null, Detail = on ? $"Paused in {app.Name}" : there.Detail };
    }

    async Task<bool> Progress(Job job, SavedApp app, Download? there, CancellationToken cancel)
    {
        if (there is null)
        {
            // Right after a start an app doesn't list everything yet
            if (job.Detail != Gone) { (job.Detail, job.MovedAt, job.Speed, job.SecondsLeft) = (Gone, Now, 0, null); await Save("gone", cancel); return true; }
            if (Now - job.MovedAt < Vanished) return false;
            job.InApp = false;
            if (await WasFiled(job, cancel)) return true;
            await Fail(job, $"Somebody removed it in {app.Name}, or gave it another category.", cancel);
            return true;
        }

        var before = (job.Percent, job.Speed, job.Paused, job.Detail, job.Size, job.SecondsLeft);
        var percent = Math.Floor(there.Progress * 1000) / 10;
        // Time only runs against a download that could move
        if (percent > job.Percent || there.Speed > 0 || there.State is "paused" or "checking" || there.Detail == "Waiting its turn" || job.Detail == Gone) job.MovedAt = Now;
        (job.Percent, job.Speed, job.Paused, job.Detail, job.SecondsLeft, job.Size) = (percent, there.Speed, there.State == "paused", there.Detail, there.State == "getting" ? there.SecondsLeft : null, there.Size > 0 ? there.Size : job.Size);

        if (there.State == "done")
        {
            job.Files = [];
            (job.Percent, job.Speed, job.SecondsLeft, job.Detail, job.Stage) = (100, 0, null, "Complete", Stage.Finished);
            Calm(job);
            job.Say = [.. job.Say, "finished"];
            await Save("finished", cancel);
            await Speak(job, cancel);
            nudge.Files();
            return true;
        }

        if (there is { State: "failed", Broken: true }) { await Fail(job, $"{there.Detail}.", cancel); return true; }

        (StuckCode Code, string Text)? stuck = there switch
        {
            { State: "failed", Full: true } => (StuckCode.Space, $"{there.Detail}. Make room there, then try again."),
            { State: "failed" } => (StuckCode.Client, $"{there.Detail}."),
            { State: "waiting" or "getting" } when Now - job.MovedAt >= Patience => (StuckCode.Stalled, $"No progress for {Minutes(Now - job.MovedAt)}. {(job.RequestId.Length > 0 ? "At 6 hours movo takes the next best release by itself." : there.Alone ? "Nobody shares it right now." : "movo keeps waiting.")}"),
            _ => null,
        };
        if (stuck is { } s) return await Hold(job, s.Code, s.Text, cancel) | before != (job.Percent, job.Speed, job.Paused, job.Detail, job.Size, job.SecondsLeft);

        await Free(job, cancel);
        if (before == (job.Percent, job.Speed, job.Paused, job.Detail, job.Size, job.SecondsLeft)) return false;
        await Save("moved", cancel);
        if (job.RequestId.Length > 0) await bus.Say(new DownloadMoved(job.Id, job.RequestId, job.Percent, job.Speed, job.SecondsLeft, job.Paused), cancel);
        return true;
    }

    const string Gone = "Not in the app's list";

    static string Minutes(TimeSpan time) => time.TotalHours < 2 ? $"{(int)time.TotalMinutes} minutes" : time.TotalDays < 2 ? $"{(int)time.TotalHours} hours" : $"{(int)time.TotalDays} days";

    async Task<bool> Unanswered(Job job, SavedApp app, CancellationToken cancel) =>
        job.Stage is Stage.Sending or Stage.Downloading && apps.Silent(app.Kind) is { } silent && Now - silent.Since >= Silence && await Hold(job, StuckCode.Client, $"{app.Name} doesn't answer. {silent.Why.Message}", cancel);

    /// <summary>The app is there and can't use this one file, so another release has to do.</summary>
    public static bool BadFile(Problem p) => p.Code is "not-a-torrent" or "not-an-nzb";

    /// <summary>What a refusal means for a download that waits: it stays, and movo tries again.</summary>
    Task<bool> Trouble(Job job, Problem p, CancellationToken cancel) =>
        BadFile(p) ? FailWith(job, p.Message, cancel) : Hold(job, p.Code == "space" ? StuckCode.Space : StuckCode.Client, p.Message, cancel);

    async Task<bool> FailWith(Job job, string text, CancellationToken cancel) { await Fail(job, text, cancel); return true; }

    public async Task<bool> Hold(Job job, StuckCode code, string text, CancellationToken cancel)
    {
        var news = job.Stuck != code;
        if (!news && job.Trouble == text) { if (db.ChangeTracker.HasChanges()) await db.SaveChangesAsync(cancel); return false; }
        (job.Stuck, job.Trouble, job.Speed, job.SecondsLeft) = (code, text, 0, null);
        if (news) job.Say = [.. job.Say.Where(s => s is not ("stuck" or "freed")), "stuck"];
        await Save("stuck", cancel);
        await Speak(job, cancel);
        return true;
    }

    async Task Free(Job job, CancellationToken cancel)
    {
        if (job.Stuck is null) return;
        Calm(job);
        await Save("freed", cancel);
        await Speak(job, cancel);
    }

    static void Calm(Job job)
    {
        if (job.Stuck is not null) job.Say = [.. job.Say.Where(s => s is not ("stuck" or "freed")), "freed"];
        (job.Stuck, job.Trouble) = (null, null);
    }

    async Task Fail(Job job, string text, CancellationToken cancel)
    {
        (job.Stage, job.Trouble, job.Stuck, job.EndedAt, job.Speed, job.SecondsLeft, job.File, job.Magnet, job.Doubt) = (Stage.Failed, text, null, Now, 0, null, null, null, null);
        job.Say = ["failed"];
        await Save("failed", cancel);
        await Speak(job, cancel);
    }

    /// <summary>A torrent somebody put into movo's category in the download app. Once it is complete, movo asks what to do with it.</summary>
    async Task<bool> ByHand(SavedApp app, IReadOnlyList<Download> list, CancellationToken cancel)
    {
        var done = list.Where(d => d.State == "done" && !d.Name.StartsWith(".movo-test", StringComparison.Ordinal) && d.Name != "movo-test").ToArray();
        if (done.Length == 0) return false;
        var ids = done.Select(d => d.Id).ToArray();
        var known = await Jobs.AsNoTracking().Where(j => j.App == app.Kind && ids.Contains(j.AppId)).Select(j => j.AppId).ToListAsync(cancel);
        // One movo is handing over at this moment has no id yet
        var sending = await Jobs.AsNoTracking().Where(j => j.Stage == Stage.Sending).Select(j => j.Id).ToListAsync(cancel);
        var any = false;
        foreach (var d in done.Where(d => !known.Contains(d.Id) && !sending.Any(s => d.Name.Contains(s))))
        {
            var says = releases.Read(d.Name);
            TitleInfo? guess = null;
            try { guess = says.Title is { } t ? (await catalogue.Guess(t, says.Year, says.Aired is not null || says.Seasons.Count + says.Episodes.Count > 0 ? TitleKind.Series : null, cancel)).FirstOrDefault()?.Title : null; }
            catch (Exception e) when (e is Problem or HttpRequestException) { continue; }
            var title = guess ?? new("", says.Aired is not null || says.Seasons.Count + says.Episodes.Count > 0 ? TitleKind.Series : TitleKind.Movie, says.Title ?? d.Name, says.Title ?? d.Name, says.Year, [], [], "", null, null, null, null);
            db.Add(new Job { Id = Ids.New(), RequestId = "", Name = d.Name, Title = title, Protocol = app.For, App = app.Kind, AppId = d.Id, InApp = true, Stage = Stage.Finished, At = Now, MovedAt = Now, Percent = 100, Size = d.Size, Detail = "Complete" });
            await Save("by hand", cancel);
            any = true;
        }

        return any;
    }

    /// <summary>Cleans up in the download app, and not a moment before the site's rule allows it. Ratio or time: whichever comes first.</summary>
    async Task<bool> EndSharing(Job job, SavedApp app, Download? there, CancellationToken cancel)
    {
        if (there is not null)
        {
            var rule = job.ShareRatio is not null || job.ShareMinutes is not null;
            var kept = job.ShareRatio is { } ratio && there.Ratio >= ratio || job.ShareMinutes is { } minutes && there.Shared.TotalMinutes >= minutes;
            // What never became whole has nothing to share. Without a rule the owner's own settings in the app decide when it stops
            var over = there.State is not "done" ? job.Stage is not Stage.Landed && there.State != "checking" : rule ? kept : there.Stopped || job.Stage is not Stage.Landed;
            if (!over) return false;
            // What came along stays as well for as long as somebody can still say that they want it
            var rest = await Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.From == job.Id, cancel);
            if (rest is { Stage: Stage.Finished or Stage.Checking or Stage.Placing or Stage.Placed } || rest?.Back?.Until > Now) return false;
            // Somebody can watch the copy already, and this is what movo compares it with
            var files = job.Files.Concat(rest?.Files ?? []).Select(f => f.Full).ToHashSet();
            var compares = (await db.Set<Copied>().AsNoTracking().ToListAsync(cancel)).Where(c => c.JobId == job.Id || files.Contains(c.From)).ToArray();
            if (compares.Any(c => c.Kept is null)) return false;
            var done = job.Plan.Concat(rest?.Plan ?? []).Select(p => p.From).Concat(rest is { Stage: Stage.Removed } ? rest.Files.Select(f => f.Full) : []).ToHashSet();
            var leftover = compares.Length > 0 || job.Stage is Stage.Landed && job.Files.Any(f => f.Kind is InsideKind.Video && !done.Contains(f.Full) && File.Exists(f.Full));
            var open = await apps.Open(app, cancel);
            // Before SABnzbd forgets it: after a power cut in between, movo comes here once more
            if (app.Kind is AppKind.Sabnzbd && !leftover) Sweep(job, app);
            await apps.Try(app, async () => { await open.Remove(there.Id, !leftover, cancel); return true; });
            between.Here("cleaned");
        }

        job.InApp = false;
        await Save("clean", cancel);
        return true;
    }

    /// <summary>
    /// SABnzbd leaves the folder of a finished job. movo removes the files it saw there, and each folder they were in when it is empty then, also when movo moved the last one out itself.
    /// A file somebody put in the place of one stays, and so does everything behind a link.
    /// </summary>
    static void Sweep(Job job, SavedApp app)
    {
        // Up to the folder of the job, which carries movo's mark. One around it is somebody's own
        string Around(Inside f)
        {
            var top = f.Root;
            for (var at = Path.GetDirectoryName(f.Full); at is not null && Disk.Inside(at, app.Ours); at = Path.GetDirectoryName(at))
                if (Path.GetFileName(at).Contains($".movo-{job.Id}", StringComparison.Ordinal)) top = at;
            return Disk.SameFolder(top, app.Ours) || !Disk.Inside(top, app.Ours) ? app.Ours : Path.GetDirectoryName(top)!;
        }

        foreach (var file in job.Files.Where(f => Disk.Inside(f.Full, app.Ours) && !Disk.Linked(f.Full, app.Ours)))
            try { if (Disk.Delete(file.Full, file.Stamp) || !File.Exists(file.Full)) Filing.Tidy(Path.GetDirectoryName(file.Full), [Around(file)]); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    async Task UsenetFolder(IApp app, CancellationToken cancel)
    {
        var places = await settings.Get<Places>(cancel);
        if (places.UsenetSoon is not { } folder || app is not Sabnzbd sab || !await sab.Unfinished(folder, cancel)) return;
        (places.UsenetSoon, places.UsenetSoonOurs) = (null, null);
        await settings.Save(places, cancel);
        await live.Changed("clients");
    }

    /// <summary>Null when there is room. The temporary folder only counts when the download goes there.</summary>
    public async Task<Problem?> NoRoom(Job job, SavedApp app, CancellationToken cancel)
    {
        var places = await where.Places(cancel);
        if (!places.Temp || job.Direct || app.Kind is not AppKind.QBittorrent || places is not { Unfinished: { } folder, TheirUnfinished: not null }) return null;
        if (!Directory.Exists(folder)) return new("space", $"{folder} isn't there, because its disk isn't connected.");
        return job.Size > 0 && Disk.Free(folder) is { } free && free < job.Size ? new("space", $"It needs {Text.Size(job.Size)} and {folder} has {Text.Size(free)} left.") : null;
    }

    // ---------- Filing ----------

    /// <summary>Looks inside what is finished, asks when it isn't sure, and puts the rest in the library.</summary>
    public async Task FileAll(CancellationToken cancel)
    {
        await follows.Look(cancel);
        var ids = await Jobs.AsNoTracking().Where(j => j.Stage == Stage.Finished || j.Stage == Stage.Placing || j.Stage == Stage.Placed).OrderBy(j => j.At).Select(j => j.Id).ToListAsync(cancel);
        List<string> busy = [];
        foreach (var id in ids) if (!await One(id, TimeSpan.Zero)) busy.Add(id);
        // Whoever follows the download apps looks at each for a moment, and both begin when somebody presses Yes. What was just looked at comes right after the others, not with the
        // next round: that person waits for it
        foreach (var id in busy) await One(id, Moment);

        async Task<bool> One(string id, TimeSpan most)
        {
            using var turn = await turns.Take(id, most: most, cancel: cancel);
            if (turn is null) return false;
            if (await Load(id, cancel) is { } job) await FileOne(job, turn.Stop, cancel);
            return true;
        }

        // Whatever wasn't said before the power went
        foreach (var id in (await Jobs.AsNoTracking().Where(j => j.At > Now.AddDays(-30)).Select(j => new { j.Id, j.Say }).ToListAsync(cancel)).Where(j => j.Say.Count > 0).Select(j => j.Id))
        {
            using var turn = await turns.Take(id, wait: false, cancel: cancel);
            if (turn is not null && await Load(id, cancel) is { } job) await Speak(job, cancel);
        }
    }

    /// <summary>
    /// While a large film is copied, which can take an hour, whatever takes less time than the rest of it goes past: a small film, one that is only linked or renamed, and a question somebody has
    /// to answer. The large one waits for as long as one of them is copied.
    /// </summary>
    public async Task FilePast(CancellationToken cancel)
    {
        if (copies.Large is null) return;
        foreach (var id in await Jobs.AsNoTracking().Where(j => j.Stage == Stage.Finished || j.Stage == Stage.Placing || j.Stage == Stage.Placed).OrderBy(j => j.Size).ThenBy(j => j.At).Select(j => j.Id).ToListAsync(cancel))
        {
            if (copies.Large is not { } large) return;
            using var turn = await turns.Take(id, wait: false, cancel: cancel);
            // The library is held for the title of the large one, so others of the same title wait
            if (turn is not null && await Load(id, cancel) is { } job && !large.Titles.Contains(job.Real.Id) && (job.Before is null || !large.Titles.Contains(job.Before)) && Passes(job, large)) await FileOne(job, turn.Stop, cancel, large);
        }
    }

    static bool Passes(Job job, Copies.Copy large) => job.Stage is Stage.Finished || Filing.ToCopy(job) < large.Left;

    /// <param name="past">Somebody else is copying this, and only what is over sooner goes past it.</param>
    public async Task FileOne(Job job, CancellationToken stop, CancellationToken cancel, Copies.Copy? past = null)
    {
        try
        {
            if (job.Stage is Stage.Finished) await Look(job, stop);
            if (past is not null && !Passes(job, past)) return;
            if (job.Stage is Stage.Placing or Stage.Placed)
            {
                // Nobody deletes a title while its files are put in place, also when this goes on after a restart
                using var hold = await Hold(job, stop);
                if (job.Back is { Taking: true }) { await TakeBack(job, stop); return; }
                if (job.Stage is Stage.Placing) await Place(job, stop);
                if (job.Back is { } b && b.Until > Now) { if (!b.Shown) await Show(job, stop); return; }
                await Land(job, stop);
            }
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested && !cancel.IsCancellationRequested) { return; }
        catch (Problem p) when (p.Code is "again" or "changed" && job.Before is null)
        {
            // What somebody looked at was another file, so movo asks again when it isn't sure
            (job.Stage, job.Plan, job.Back) = (Stage.Finished, [], null);
            if (p.Code == "changed") job.CheckedBy = null;
            await Save("again", cancel);
        }
        // While a disk has much to do its download app can be slow to answer. That is no trouble yet, and movo asks again in a few seconds
        catch (Problem p) when (p.Code is "no-answer" && job is { Stuck: null, App: { } kind } && (apps.Silent(kind) is not { } silent || Now - silent.Since < Silence)) { }
        catch (Problem p) { await Hold(job, p.Code == "space" ? StuckCode.Space : StuckCode.Client, p.Message, cancel); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            log.LogWarning(e, "{Job} can't be filed", job.Id);
            // 28 is "no space left" on Linux and a Mac, 112 on Windows
            var full = (e.HResult & 0xFFFF) is 28 or 112;
            await Hold(job, full ? StuckCode.Space : StuckCode.Client, full ? "The disk is full. movo goes on when there is room again." : "movo can't read or write the files. Check that the account it runs as may use both folders.", cancel);
        }

        finally { await live.Changed("downloads", "checks", "library"); }
    }

    /// <summary>The library keeps its hands off the titles of a download until everything is told. Always in the same order, so two never wait for each other.</summary>
    async Task<IDisposable> Hold(Job job, CancellationToken cancel)
    {
        var held = new Holds();
        try { foreach (var id in new[] { job.Real.Id, job.Before }.OfType<string>().Where(i => i.Length > 0).Distinct().Order(StringComparer.Ordinal)) held.All.Add(await library.Hold(id, cancel)); }
        catch { held.Dispose(); throw; }
        return held;
    }

    async Task Look(Job job, CancellationToken cancel)
    {
        if (job.From is not null)
        {
            var left = job.Files.Where(f => System.IO.File.Exists(f.Full)).ToArray();
            if (left.Length == 0) { await Fail(job, "The files aren't there any more.", cancel); return; }
            job.Files = await Contents.Look(left[0].Root, [.. left.Select(f => new AppFile(f.Path, f.Size))], job.Title, job.Name, releases.Read, catalogue, cancel);
        }
        else if (job.App is { } kind)
        {
            var app = (await where.Apps(cancel)).Of(kind) ?? throw new Problem("client", $"{Apps.NameOf(kind)} isn't connected any more.");
            var open = await apps.Open(app, cancel);
            var there = (await apps.Try(app, () => open.List(cancel))).FirstOrDefault(d => d.Id == job.AppId);
            if (there is null) { if (await WasFiled(job, cancel)) return; throw new Problem("client", $"{app.Name} doesn't list it any more."); }
            var root = Where.Ours(app, await where.Places(cancel), there.Folder ?? app.Theirs);
            if (root is null || !Directory.Exists(root) && !System.IO.File.Exists(root)) throw new Problem("client", $"{app.Name} says the files are in {there.Folder}, and movo can't find that folder. Open Settings, Download apps, and tell movo what it's called here.");

            var files = await open.Files(there.Id, cancel);
            if (files is null)
            {
                // The app could name its whole folder, and that isn't one download
                if (Disk.Inside(app.Ours, root)) throw new Problem("client", $"{app.Name} names its whole folder for this download, so movo can't tell which files belong to it.");
                (root, files) = System.IO.File.Exists(root) ? (Path.GetDirectoryName(root)!, [new AppFile(Path.GetFileName(root), new FileInfo(root).Length)]) : (root, Contents.All(root));
            }

            job.Files = await Contents.Look(root, files, job.Title, job.Name, releases.Read, catalogue, cancel);
            if (job.Files.Count == 0 && files.Count > 0) throw new Problem("client", $"movo doesn't see the files in {root}. Check that this is the folder {app.Name} calls {there.Folder}.");
            if (job.Files.Count > 0 && job.Files.FirstOrDefault(f => files.FirstOrDefault(x => x.Path.Replace('\\', '/') == f.Path.Replace('\\', '/')) is { } x && x.Size > f.Size) is { } small) throw new Problem("client", $"{small.FileName} is smaller here than {app.Name} says. movo waits until it's whole.");
        }
        else
        {
            var folder = Directory.Exists(job.Name);
            if (!folder && !System.IO.File.Exists(job.Name) || !Where.InFinished(await where.Apps(cancel), job.Name)) { if (!await WasFiled(job, cancel)) await Fail(job, $"{job.Name} isn't there any more.", cancel); return; }
            var root = folder ? job.Name : Path.GetDirectoryName(job.Name)!;
            job.Files = await Contents.Look(root, folder ? Contents.All(root) : [new AppFile(Path.GetFileName(job.Name), 0)], job.Title, Path.GetFileName(job.Name), releases.Read, catalogue, cancel);
        }

        if (job.Files.Count > 0) job.Size = job.Files.Sum(f => f.Size);
        await Retag(job, cancel);
        job.Doubt = job.CheckedBy is null ? await doubts.About(job, await where.Folders(cancel), cancel) : null;
        if (job.Doubt is not null && job is { RequestId: "", Real.Id.Length: > 0 } && await Rewound(cancel) is not null && await Filed(job, cancel)) job.Doubt = null;
        between.Here("looked");
        if (job.Doubt is null)
        {
            job.Plan = await filing.Plan(job, cancel);
            // Only now it is sure that there is a folder to go to. Until then it stays stuck, and says so once
            if (job.Plan.Count > 0) { Calm(job); job.Stage = Stage.Placing; await Save("planned", cancel); return; }
            job.Doubt = new("empty", "Everything inside is in the library already.", false, [new(false, "movo has nothing new to file")]);
        }

        Calm(job);
        job.Stage = Stage.Checking;
        job.Say = [.. job.Say, "check"];
        await Save("asks", cancel);
        await Speak(job, cancel);
    }

    /// <summary>The tags of what is really inside, which can differ from what the name promised.</summary>
    public async Task Retag(Job job, CancellationToken cancel)
    {
        var before = job.Tags;
        if (Filing.Main(job.Files) is { } facts) job.Tags = await filing.TagsOf(job.Real, facts, cancel);
        await SameTags(job, before, cancel);
    }

    public async Task SameTags(Job job, IReadOnlyList<string> before, CancellationToken cancel)
    {
        // What somebody added by hand stays as it is until they say what it is
        if (job is not { InApp: true, AppId: { } id, App: { } kind } || job is { RequestId: "", CheckedBy: null } || before.SequenceEqual(job.Tags) || (await where.Apps(cancel)).Of(kind) is not { } app) return;
        // Only for the looks of it in the app, so nothing waits for this
        try { var open = await apps.Open(app, cancel); await apps.Try(app, async () => { await open.Tag(id, job.Tags, before, cancel); return true; }); }
        catch (Problem p) { log.LogInformation("The tags of {Job} stay as they are in the app: {Why}", job.Id, p.Message); }
    }

    async Task Place(Job job, CancellationToken cancel)
    {
        if (job.Plan.Any(p => !p.Done && !System.IO.File.Exists(p.From)) && await WasFiled(job, cancel)) return;

        // What is moved can't be shared any more, so the app lets go of it first and leaves the files
        if (job is { InApp: true, App: AppKind.QBittorrent, Before: null } && job.Plan.Any(p => p.How is How.Move) && (await where.Apps(cancel)).Of(job.App) is { } app)
        {
            var open = await apps.Open(app, cancel);
            if ((await apps.Try(app, () => open.List(cancel))).Any(d => d.Id == job.AppId)) await apps.Try(app, async () => { await open.Remove(job.AppId!, false, cancel); return true; });
            between.Here("let go");
            job.InApp = false;
            await Save("let go saved", cancel);
        }

        await filing.Place(job, cancel);
        Calm(job);
        job.Stage = Stage.Placed;
        await Save("placed", cancel);
    }

    async Task Land(Job job, CancellationToken cancel)
    {
        var moved = job.Plan.Where(p => p.From != p.To).ToArray();
        var stayed = job.Plan.Where(p => p.Trouble is not null).ToArray();
        if (job is { Before: not null, Back: { } was } && moved.Length == 0 && stayed.Length > 0)
        {
            await Return(job, was, cancel);
            job.Stayed = $"Nothing was moved. {stayed[0].Trouble}";
            await Save("stayed", cancel);
            return;
        }

        var gone = await filing.TakeOld(job, cancel);
        between.Here("old gone");
        if (await filing.TakeTheirs(job, cancel) is { } theirs) gone = [.. gone, theirs];
        await Tell(job, gone, cancel);
        between.Here("library told");

        if (await Rest(job, cancel) is { } rest) db.Add(rest);
        var other = job.Before is not null && job.Before != job.Real.Id;
        if (job.RequestId.Length > 0 && (job.Before is null || other)) job.Say = [.. job.Say, job.Real.Id == job.Title.Id ? "landed" : "failed"];
        if (job.Old is { Told: false }) job.Say = [.. job.Say, "old"];
        if (job.Real.Id != job.Title.Id) job.Trouble = $"It was {job.Real.Name}, not {job.Title.Name}.";
        if (stayed.Length > 0) (job.Stayed, job.Plan) = (Half(moved, stayed), other ? [.. job.Plan.Except(stayed)] : job.Plan);
        (job.Stage, job.EndedAt, job.Before, job.Back, job.Detail) = (Stage.Landed, job.Back is { Shown: true } ? job.EndedAt : Now, null, null, "In the library");
        await Save("landed", cancel);
        await player.Changed([.. job.Plan.Where(p => p.Kind is not InsideKind.Subtitles).Select(p => p.To)], gone, cancel);
        await Speak(job, cancel);
    }

    /// <summary>What came along that nobody asked for, as a question of its own. It is saved together with "landed", so it is asked once, and what was asked for doesn't wait for the answer.</summary>
    async Task<Job?> Rest(Job job, CancellationToken cancel)
    {
        if (job is not { Before: null, Instead: null, RequestId.Length: > 0, Title.Kind: TitleKind.Series } || (await settings.Get<TagRules>(cancel)).Ask is CheckWhen.Never || await Jobs.AnyAsync(j => j.From == job.Id, cancel)) return null;
        var have = (await library.Of(job.Title.Id, cancel))?.Files.SelectMany(f => f.Episodes).ToHashSet() ?? [];
        var films = job.Files.Where(f => f.Kind is InsideKind.Video && f.Episodes.Count > 0 && job.Plan.All(p => p.From != f.Full) && !f.Episodes.Any(have.Contains)).ToArray();
        if (films.Length == 0) return null;
        EpisodeRef[] episodes = [.. films.SelectMany(f => f.Episodes).Distinct()];
        var seasons = Asked.Whole(job.Title, episodes);
        return new()
        {
            Id = Ids.New(), From = job.Id, RequestId = "", Name = job.Name, Title = job.Title, Seasons = seasons, Episodes = seasons.Count > 0 ? [] : episodes, FolderId = job.FolderId, Protocol = job.Protocol, App = job.App, AppId = job.AppId,
            Stage = Stage.Finished, At = Now, MovedAt = Now, Percent = 100, Size = films.Sum(f => f.Size), Detail = "Complete", Tags = job.Tags,
            Files = [.. films, .. job.Files.Where(f => f.Kind is InsideKind.Subtitles && f.Episodes.Count > 0 && f.Episodes.All(episodes.Contains))],
        };
    }

    /// <summary>Which files are where, when only some of them could be moved.</summary>
    static string Half(Placement[] moved, Placement[] stayed) =>
        $"{moved.Length} of {moved.Length + stayed.Length} files are in {Path.GetDirectoryName(moved[0].To)} now. {string.Join(", ", stayed.Select(p => Path.GetFileName(p.From)))} stayed in {Path.GetDirectoryName(stayed[0].From)}. {stayed[0].Trouble}";

    /// <summary>The library learns what it has now, and what is gone. Saying it twice changes nothing.</summary>
    async Task Tell(Job job, IReadOnlyList<string> gone, CancellationToken cancel)
    {
        var other = job.Before is not null && job.Before != job.Real.Id;
        var was = job.Before is null ? [] : (await library.Of(job.Before, cancel))?.Files ?? [];
        // A copied disc is one thing for the library, whatever number of files it has
        var discs = job.Plan.Where(p => p.Kind is InsideKind.Disc && p.From != p.To).SelectMany(p => was.Where(f => Disk.Inside(f.Path, p.From)).Select(f => (From: f.Path, File: f with { Path = Path.Combine(p.To, Path.GetRelativePath(p.From, f.Path)) }))).ToArray();
        HeldFile[] files = [.. job.Plan.Where(p => p.Kind is InsideKind.Video && p.Trouble is null && (job.Before is null || other || p.From != p.To) && File.Exists(p.To)).Select(p => new HeldFile(p.To, p.Size, p.Facts, p.Episodes)), .. discs.Select(d => d.File)];
        gone = [.. gone, .. discs.Select(d => d.From)];
        if (other) await library.Add(job.Before!, [], gone, cancel);
        var held = (await library.Of(job.Real.Id, cancel))?.Files.Select(f => f.Path).ToHashSet() ?? [];
        if (files.Any(f => !held.Contains(f.Path)) || !other && gone.Any(held.Contains)) await library.Add(job.Real.Id, files, other ? [] : gone, cancel);
    }

    // ---------- Taking something back ----------

    /// <summary>How long a press can be taken back. The message with Undo stays six seconds.</summary>
    public static readonly TimeSpan Window = TimeSpan.FromSeconds(8);

    /// <summary>The files are in the library now. Everything that can't be undone waits until nobody can press Undo any more.</summary>
    async Task Show(Job job, CancellationToken cancel)
    {
        await Tell(job, job.Before is null ? [] : [.. job.Plan.Where(p => p.From != p.To && p.Kind is not InsideKind.Disc).Select(p => p.From)], cancel);
        between.Here("shown");
        (job.Back, job.EndedAt, job.Detail) = (job.Back! with { Shown = true }, Now, "In the library");
        await Save("shown saved", cancel);
    }

    async Task TakeBack(Job job, CancellationToken cancel)
    {
        var was = job.Back!;
        var stayed = await filing.TakeBack(job, cancel);
        between.Here("all back");
        Placement[] back = [.. job.Plan.Where(p => p.From != p.To && stayed.All(s => s.To != p.To))];
        var held = (await library.Of(job.Real.Id, cancel))?.Files ?? [];
        var discs = back.Where(p => p.Kind is InsideKind.Disc).SelectMany(p => held.Where(f => Disk.Inside(f.Path, p.To)).Select(f => (To: f.Path, File: f with { Path = Path.Combine(p.From, Path.GetRelativePath(p.To, f.Path)) }))).ToArray();
        string[] gone = [.. back.Where(p => p.Kind is not InsideKind.Disc).Select(p => p.To), .. discs.Select(d => d.To)];
        HeldFile[] files = job.Before is null ? [] : [.. back.Where(p => p.Kind is InsideKind.Video && File.Exists(p.From)).Select(p => new HeldFile(p.From, p.Size, p.Facts, p.Episodes)), .. discs.Select(d => d.File)];
        if (job.Before is { } before && before != job.Real.Id) { await library.Add(before, files, [], cancel); files = []; }
        if (files.Length + gone.Length > 0) await library.Add(job.Real.Id, files, gone, cancel);
        between.Here("library told back");

        await Return(job, was, cancel);
        // A file that came back from another disk is a new one
        job.Files = [.. job.Files.Select(f => back.Any(p => p.From == f.Full) ? f with { Stamp = Disk.Stamp(f.Full) } : f)];
        if (stayed.Count > 0) job.Stayed = $"{string.Join(", ", stayed.Select(p => Path.GetFileName(p.To)))} stayed in {Path.GetDirectoryName(stayed[0].To)}. {stayed[0].Trouble}";
        await Save("taken back", cancel);
    }

    /// <summary>Everything about a download as it was before the press. Saved together.</summary>
    async Task Return(Job job, Back was, CancellationToken cancel)
    {
        if (was.Learned is { } title)
        {
            var row = await db.Set<Correction>().FindAsync([title], cancel);
            if (was.WasLearned is null) { if (row is not null) db.Remove(row); }
            else if (row is null) db.Add(new Correction { TitleId = title, Tags = was.WasLearned });
            else row.Tags = was.WasLearned;
        }

        if (was.Rules is { } rules) await settings.Save(rules, cancel);
        var tags = job.Tags;
        (job.Stage, job.Instead, job.FolderId, job.Film, job.Tags, job.Plan, job.Doubt, job.EndedAt) = (was.Stage, was.Instead, was.FolderId, was.Film, was.Tags, was.Plan, was.Doubt, was.EndedAt);
        if (was.Files is { } files) job.Files = files;
        (job.Before, job.Back, job.Trouble, job.Stayed) = (null, null, null, null);
        if (was.Stage is Stage.Checking) (job.CheckedBy, job.Detail) = (null, "Complete");
        await SameTags(job, tags, cancel);
    }

    /// <summary>Somebody pressed Undo. Throws when it is too late.</summary>
    public async Task Undo(string id, CancellationToken cancel)
    {
        using var turn = (await turns.Take(id, stop: true, cancel: cancel))!;
        var job = await Load(id, cancel) ?? throw Problem.Missing("This isn't here any more.");
        if (job.Back is not { } was || was.Until <= Now) throw new Problem("late", "It's too late to take that back.");
        if (job.Stage is Stage.Removed)
        {
            // Somebody had left it to the download app
            (job.InApp, job.Say) = (job.From is null, []);
            await Return(job, was, cancel);
            await Save("taken back", cancel);
        }
        else
        {
            job.Back = was with { Taking = true };
            await Save("undo", cancel);
            using var hold = await Hold(job, turn.Stop);
            await TakeBack(job, turn.Stop);
        }

        await live.Changed("downloads", "checks", "library");
        if (job.Stayed is { } half) throw new Problem("half", half);
    }

    /// <summary>Nobody can take it back any more: somebody does the next thing with it already.</summary>
    public async Task Settle(Job job, CancellationToken cancel)
    {
        if (job is not { Stage: Stage.Placed, Back: { Shown: true, Taking: false } was }) return;
        job.Back = was with { Until = Now };
        await FileOne(job, cancel, cancel);
    }

    /// <summary>Somebody saw both copies and wants the one from before movo gone. The film goes through its last steps again, so a power cut in between is no different from one while it was filed.</summary>
    public async Task LetGo(string id, OldFilm film, CancellationToken cancel)
    {
        using var turn = (await turns.Take(id, cancel: cancel))!;
        if (await Load(id, cancel) is not { Stage: Stage.Landed, Replaced: false, RequestId.Length: > 0 } job) throw new Problem("late", "The new copy isn't here any more, so movo keeps the other one.");
        if (await filing.Waits([.. job.Plan.Select(p => p.To)], cancel)) throw new Problem("compares", "movo is still comparing the new copy with its download. Try again in a few minutes.");
        (job.Old, job.Stage) = (new(film), Stage.Placed);
        await Save("asked again", cancel);
        await FileOne(job, turn.Stop, cancel);
        if (job.Old is not { Over: true, Stays: null }) throw new Problem("stays", $"It stays. {job.Old!.Stays ?? job.Trouble}");
    }

    /// <summary>Tells Requests that somebody paused one here, or let it go on.</summary>
    public async Task Moved(string id, CancellationToken cancel)
    {
        if (await Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == id, cancel) is { RequestId.Length: > 0, Stage: Stage.Downloading } job) await bus.Say(new DownloadMoved(job.Id, job.RequestId, job.Percent, job.Speed, job.SecondsLeft, job.Paused), cancel);
    }

    // ---------- After a backup was restored ----------

    async Task<DateTimeOffset?> Rewound(CancellationToken cancel) => (await settings.Get<Rewound>(cancel)).At;

    /// <summary>A restored database can be older than the library. What was filed after the backup was made isn't fetched or filed again.</summary>
    async Task<bool> WasFiled(Job job, CancellationToken cancel)
    {
        if (job.RequestId.Length == 0 || await Rewound(cancel) is not { } at || job.At >= at || await filing.Arrived(job, releases.Read, cancel) is not { Count: > 0 } came) return false;
        Calm(job);
        (job.Plan, job.Before, job.Doubt, job.File, job.Magnet, job.Percent, job.Speed, job.SecondsLeft, job.Stage) = (came, null, null, null, null, 100, 0, null, Stage.Placed);
        await Save("found", cancel);
        return true;
    }

    /// <summary>A download this database doesn't know, whose files are all in their place in the library. It was movo that put them there.</summary>
    async Task<bool> Filed(Job job, CancellationToken cancel)
    {
        try { return await filing.Plan(job, cancel) is { Count: > 0 } plan && plan.All(p => p.Stamp is not null); }
        catch (Problem) { return false; }
    }

    /// <summary>Checks somebody answered after the backup was made aren't asked again.</summary>
    public async Task CatchUp(CancellationToken cancel)
    {
        foreach (var id in await Jobs.AsNoTracking().Where(j => j.Stage == Stage.Checking).Select(j => j.Id).ToListAsync(cancel))
        {
            using var turn = await turns.Take(id, cancel: cancel);
            if (await Load(id, cancel) is { Stage: Stage.Checking } job) await WasFiled(job, cancel);
        }
    }

    // ---------- Saying what happened ----------

    /// <summary>Says what is still to be said, one thing at a time. After a power cut in between, the last one is said once more.</summary>
    public async Task Speak(Job job, CancellationToken cancel)
    {
        while (job.Say.Count > 0)
        {
            if (job.RequestId.Length > 0)
                switch (job.Say[0])
                {
                    case "finished": await bus.Say(new DownloadFinished(job.Id, job.RequestId), cancel); break;
                    case "stuck" when job.Stuck is { } code: await bus.Say(new DownloadStuck(job.Id, job.RequestId, code, job.Trouble ?? ""), cancel); break;
                    case "freed": await bus.Say(new DownloadFreed(job.Id, job.RequestId), cancel); break;
                    case "failed": await bus.Say(new DownloadFailed(job.Id, job.RequestId, job.Trouble ?? ""), cancel); break;
                    case "check" when job.Doubt is { } doubt: await bus.Say(new CheckNeeded(job.Id, job.RequestId, job.Id, job.Of(doubt)), cancel); break;
                    case "landed": await bus.Say(new DownloadLanded(job.Id, job.RequestId, job.Real.Id, [.. job.Plan.Where(p => p.Kind is InsideKind.Video).Select(p => new HeldFile(p.To, p.Size, p.Facts, p.Episodes))]), cancel); break;
                }
            else if (job.Say[0] == "check" && job.Doubt is not null) await Ask(job, cancel);
            if (job is { Old: { } old, Say: ["old", ..] })
            {
                await bus.Say(new OldFilmSettled(job.Id, job.RequestId, old.Film, old.Stays), cancel);
                job.Old = old with { Told = true };
            }

            between.Here($"said {job.Say[0]}");
            job.Say = [.. job.Say.Skip(1)];
            await Save("said", cancel);
        }
    }

    /// <summary>Tells the people who run movo that somebody has to look at a torrent nobody asked for. For a request, Requests tells them.</summary>
    async Task Ask(Job job, CancellationToken cancel)
    {
        string[] who = [.. (await people.All(cancel)).Where(p => p.Role is Role.Owner or Role.Admin).Select(p => p.Id)];
        if (who.Length > 0) await notify.Tell(new(NoteKind.Check, who, job.From is not null ? $"{job.Real.Name}: {char.ToLowerInvariant(job.Doubt!.Why[0])}{job.Doubt.Why[1..^1]}" : $"movo asks about {job.Real.Name}", job.Real.Id.Length > 0 ? job.Real.Id : null, null, $"/checks?id={job.Id}"), cancel);
    }
}

/// <summary>Looks at the download apps every few seconds.</summary>
public sealed class FollowLoop(IServiceScopeFactory scopes, ILogger<FollowLoop> log) : Loop(scopes, log)
{
    protected override TimeSpan Every => TimeSpan.FromSeconds(3);
    public override Task Once(IServiceProvider services, CancellationToken cancel) => services.GetRequiredService<Runner>().Follow(cancel);
}

/// <summary>Files what is finished. It has a loop of its own, because a copy to another disk takes minutes.</summary>
public sealed class FileLoop(IServiceScopeFactory scopes, ILogger<FileLoop> log) : Loop(scopes, log)
{
    protected override TimeSpan Every => TimeSpan.FromSeconds(3);
    public override Task Once(IServiceProvider services, CancellationToken cancel) => services.GetRequiredService<Runner>().FileAll(cancel);
}

/// <summary>Files what is small or needs no copy, while the other loop copies something large.</summary>
public sealed class PastLoop(IServiceScopeFactory scopes, ILogger<PastLoop> log) : Loop(scopes, log)
{
    protected override TimeSpan Every => TimeSpan.FromSeconds(3);
    public override Task Once(IServiceProvider services, CancellationToken cancel) => services.GetRequiredService<Runner>().FilePast(cancel);
}

/// <summary>Clears away what a power cut left behind. Once after every start, and again as long as something was too new to tell.</summary>
public sealed class SweepLoop(IServiceScopeFactory scopes, ILogger<SweepLoop> log) : Loop(scopes, log)
{
    bool done;
    protected override TimeSpan Every => TimeSpan.FromHours(1);
    public override async Task Once(IServiceProvider services, CancellationToken cancel) { if (!done) done = !await services.GetRequiredService<Filing>().Sweep(cancel); }
}
