using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>What people do with downloads, and what the other parts ask for.</summary>
public sealed class Desk(Db db, Where where, Apps apps, Filing filing, Runner runner, ILibrary library, ICatalogue catalogue, IReleases releases, Settings settings, Live live, Turns turns, Between between, FileLoopNudge nudge, TimeProvider clock, Copies copies) : IDownloads
{
    DbSet<Job> Jobs => db.Set<Job>();

    // ---------- What Requests asks ----------

    public async Task<string> Start(Grab grab, Order order, CancellationToken cancel = default)
    {
        // Two presses at the same moment make one download
        using var one = await turns.Take($"start {order.RequestId}", cancel: cancel);
        if (await Find(order.RequestId, grab.Name, cancel) is { } there) return there;

        var app = (await where.Apps(cancel)).Of(grab.Protocol) ?? throw new Problem("no-client", grab.Protocol is Protocol.Torrent ? "No download app for torrents is connected. Connect qBittorrent under Settings, Download apps." : "No download app for Usenet is connected. Connect SABnzbd under Settings, Download apps.");
        var size = grab.File is null ? 0 : grab.Protocol is Protocol.Torrent ? TorrentFile.Size(grab.File) : Sabnzbd.Size(grab.File);
        if (size > 0 && Disk.Free(app.Ours) is { } free && free < size) throw new Problem("space", $"It needs {Text.Size(size)} and {app.Ours} has {Text.Size(free)} left.");

        var appId = grab.Protocol is Protocol.Usenet ? null : grab.File is null ? TorrentFile.MagnetHash(grab.Magnet ?? "") : TorrentFile.Hash(grab.File);
        var facts = releases.Read(grab.Name);
        var job = new Job
        {
            Id = Ids.New(), RequestId = order.RequestId, Name = grab.Name, Title = order.Title, Seasons = order.Seasons, Episodes = order.Episodes, FolderId = order.FolderId,
            Protocol = grab.Protocol, File = grab.File, Magnet = grab.Magnet, ShareRatio = grab.Sharing?.Ratio, ShareMinutes = grab.Sharing?.Time is { } time ? (long)time.TotalMinutes : null,
            App = app.Kind, AppId = appId, Stage = Stage.Sending, At = clock.GetUtcNow(), MovedAt = clock.GetUtcNow(), Size = size, Detail = "Starting",
            Tags = await filing.TagsOf(order.Title, facts, cancel), Old = order.Old is { } film ? new(film) : null,
        };

        // The temporary folder is full: around it when the owner said so, and otherwise it waits until there is room or somebody decides
        Problem? wait = await runner.NoRoom(job, app, cancel);
        if (wait is not null && (await where.Places(cancel)).SkipFull) { job.Direct = true; wait = null; }

        // The same torrent for an earlier request: from now on it belongs to this one
        if (appId is not null) foreach (var old in await Jobs.Where(j => j.App == app.Kind && j.AppId == appId && (j.InApp || j.From != null && (j.Stage == Stage.Finished || j.Stage == Stage.Checking))).ToListAsync(cancel))
        {
            old.InApp = false;
            // Somebody added it by hand, or it came along with something, and nobody said yet what to do with it. Now it's clear
            if (old is { RequestId: "", Stage: Stage.Finished or Stage.Checking }) db.Remove(old);
        }

        using var turn = await turns.Take(job.Id, cancel: cancel);
        db.Add(job);
        await db.SaveChangesAsync(cancel);
        between.Here("job saved");
        if (wait is not null) { await runner.Hold(job, StuckCode.Space, wait.Message, cancel); return job.Id; }

        try { await runner.HandOver(job, cancel); }
        catch (Problem p) when (p.Code is "no-answer" && apps.Reached(app.Kind))
        {
            // It answered before and not now, so nobody knows whether it has the download. The loop finds out
            return job.Id;
        }
        catch (Problem p)
        {
            db.Remove(job);
            await db.SaveChangesAsync(CancellationToken.None);
            throw p.Code is "space" or "client" || Runner.BadFile(p) ? p : new Problem("client", $"{app.Name} didn't take it. {p.Message}");
        }

        await live.Changed("downloads");
        return job.Id;
    }

    public async Task<string> Use(string path, Order order, CancellationToken cancel = default)
    {
        using var one = await turns.Take($"start {order.RequestId}", cancel: cancel);
        if (await Find(order.RequestId, path, cancel) is { } there) return there;
        var saved = await where.Apps(cancel);
        if (!Where.InFinished(saved, path)) throw new Problem("file", "movo only takes files that lie in the folder for complete downloads, not links to other places. Choose one from the list.", "path");
        if (!File.Exists(path) && !Directory.Exists(path)) throw new Problem("file", $"{path} isn't there any more. Choose another file.", "path");
        if ((await library.Folders(cancel)).Any(f => Disk.Inside(path, f.Path) || Disk.Inside(f.Path, path))) throw new Problem("file", "This is in your library already.", "path");
        foreach (var app in saved.All.Where(a => Disk.Inside(path, a.Ours)))
        {
            var taken = await Taken(app, cancel) ?? throw new Problem("client", $"{app.Name} doesn't answer, so movo can't tell whether this is complete. Try again when it's back.");
            if (taken(path)) throw new Problem("file", "This is still being downloaded, or it belongs to another request.", "path");
        }

        var job = new Job
        {
            Id = Ids.New(), RequestId = order.RequestId, Name = path, Title = order.Title, Seasons = order.Seasons, Episodes = order.Episodes, FolderId = order.FolderId,
            Stage = Stage.Finished, At = clock.GetUtcNow(), MovedAt = clock.GetUtcNow(), Percent = 100, Detail = "Complete", Say = ["finished"],
        };
        db.Add(job);
        await db.SaveChangesAsync(cancel);
        between.Here("job saved");
        nudge.Now();
        return job.Id;
    }

    public async Task<string?> Find(string requestId, string name, CancellationToken cancel = default) =>
        (await Jobs.AsNoTracking().Where(j => j.RequestId == requestId && j.Name == name && j.Stage != Stage.Failed && j.Stage != Stage.Removed && !j.Replaced).OrderByDescending(j => j.At).ToListAsync(cancel)).FirstOrDefault(j => j.Instead is null || j.Instead.Id == j.Title.Id)?.Id;

    public async Task<OldFilm?> FromBefore(string titleId, CancellationToken cancel = default) => (await filing.Theirs(titleId, cancel)).Film;
    public Task LetGo(string downloadId, OldFilm film, CancellationToken cancel = default) => runner.LetGo(downloadId, film, cancel);

    public Task Pause(string downloadId, CancellationToken cancel = default) => WithApp(downloadId, async (job, app) => { await app.Pause(job.AppId!, cancel); await Until(job, app, true, cancel); (job.Paused, job.Held, job.Speed, job.SecondsLeft) = (true, null, 0, null); }, cancel);
    public Task Resume(string downloadId, CancellationToken cancel = default) => WithApp(downloadId, async (job, app) => { await app.Resume(job.AppId!, cancel); await Until(job, app, false, cancel); (job.Paused, job.Held, job.MovedAt) = (false, await AllPaused(cancel) ? false : null, clock.GetUtcNow()); }, cancel);

    public CopyingView? Copying(string downloadId) => copies.Of(downloadId);

    public async Task<bool> AllPaused(CancellationToken cancel = default) => (await settings.Get<Stillness>(cancel)).On;

    /// <summary>What an app that is away should do, it does when it's back: every look at the apps goes by what is saved here.</summary>
    public async Task PauseAll(bool on, CancellationToken cancel = default)
    {
        await settings.Save(new Stillness { On = on }, cancel);
        if (on) await Jobs.Where(j => j.Stage == Stage.Downloading && j.Held == false).ExecuteUpdateAsync(s => s.SetProperty(j => j.Held, (bool?)null), cancel);
        between.Here("all or nothing");
        await runner.Follow(cancel);
        nudge.Now();
        await live.Changed("downloads");
    }

    /// <summary>qBittorrent needs a moment. Without waiting, the next look would say that nothing changed.</summary>
    static async Task Until(Job job, IApp app, bool paused, CancellationToken cancel)
    {
        for (var i = 0; i < 10; i++)
        {
            if ((await app.List(cancel)).FirstOrDefault(d => d.Id == job.AppId) is not { } now || now.State == "paused" == paused) return;
            await Task.Delay(300, cancel);
        }
    }

    async Task WithApp(string id, Func<Job, IApp, Task> run, CancellationToken cancel)
    {
        using var turn = await turns.Take(id, cancel: cancel);
        var job = await Job(id, cancel);
        if (job is not { Stage: Stage.Downloading, App: { } kind }) throw new Problem("late", "This download is past that already.");
        var saved = (await where.Apps(cancel)).Of(kind) ?? throw new Problem("client", $"{Apps.NameOf(kind)} isn't connected any more.");
        try
        {
            var app = await apps.Open(saved, cancel);
            await apps.Try(saved, async () => { await run(job, app); return true; });
        }
        catch (Problem p) when (p.Code is not "client") { throw new Problem("client", $"{saved.Name} didn't answer. {p.Message}"); }

        await db.SaveChangesAsync(cancel);
        await live.Changed("downloads");
    }

    /// <summary>Stops a download in whatever step it is. The app keeps sharing what is complete for as long as the site's rule asks, and what is in the library stays there.</summary>
    public async Task Remove(string downloadId, CancellationToken cancel = default)
    {
        using var turn = await turns.Take(downloadId, stop: true, cancel: cancel);
        if (await Jobs.FindAsync([downloadId], cancel) is not { } job) return;
        await db.Entry(job).ReloadAsync(cancel);
        if (job.Stage is Stage.Failed or Stage.Removed or Stage.Landed) return;
        if (job.Before is not null) throw new Problem("late", "movo is moving it inside the library right now. Wait a moment.");
        await End(job, cancel);
        await live.Changed("downloads", "checks");
    }

    /// <summary>Somebody presses Remove on a screen. Requests then takes another release, or it was told already that nobody wants the title any more.</summary>
    public async Task Drop(string id, bool lookAgain, CancellationToken cancel)
    {
        if (!lookAgain) { await Remove(id, cancel); return; }
        using var turn = await turns.Take(id, stop: true, cancel: cancel);
        var job = await Job(id, cancel);
        if (job.Stage is Stage.Failed or Stage.Removed or Stage.Landed || job.Before is not null) throw new Problem("late", "It is past that already.");
        await End(job, cancel);
        (job.Stage, job.Trouble, job.Say) = (Stage.Failed, "Somebody removed it to look for another release.", ["failed"]);
        await db.SaveChangesAsync(cancel);
        await runner.Speak(job, cancel);
        await live.Changed("downloads", "checks");
    }

    async Task End(Job job, CancellationToken cancel)
    {
        if (job.Stage is Stage.Placing or Stage.Placed) await filing.Undo(job, cancel);
        // The loop takes it off the app's list, so this works while the app is away
        if (job.Stage is Stage.Sending && job.AppId is not null) job.InApp = true;
        (job.Stage, job.EndedAt, job.Stuck, job.Trouble, job.Doubt, job.Plan, job.File, job.Magnet, job.Speed, job.SecondsLeft) = (Stage.Removed, clock.GetUtcNow(), null, null, null, [], null, null, 0, null);
        job.Say = [];
        await db.SaveChangesAsync(cancel);
        between.Here("removed");
    }

    public Task<Room> RoomFor(TitleKind kind, long size, CancellationToken cancel = default) => where.RoomFor(kind, size, cancel);

    public async Task<LibraryFolder?> FolderOf(TitleInfo title, string? chosen, CancellationToken cancel = default) =>
        Where.Before(await where.Folders(cancel), title.Kind, await filing.TagsOf(title, new(null, null, null, null, null, false, false, null, [], [], [], null, false), cancel), chosen);

    /// <summary>The newest thousand, so a folder that grew for years still opens at once.</summary>
    const int Most = 1000;

    public async Task<IReadOnlyList<string>> Ours(IReadOnlyCollection<string> paths, CancellationToken cancel = default) =>
        [.. (await db.Set<Filed>().AsNoTracking().Where(f => paths.Contains(f.Path)).ToListAsync(cancel)).Where(f => f.StillOurs).Select(f => f.Path)];

    public async Task<IReadOnlyList<LooseFile>> Loose(CancellationToken cancel = default)
    {
        var saved = await where.Apps(cancel);
        var temp = (await where.Places(cancel)).Unfinished;
        var roots = (await library.Folders(cancel)).Select(f => f.Path).ToArray();
        var found = new List<LooseFile>();
        foreach (var app in saved.All.Where(a => Directory.Exists(a.Ours)))
        {
            if (await Taken(app, cancel) is not { } taken) continue;
            try
            {
                foreach (var entry in new DirectoryInfo(app.Ours).EnumerateFileSystemInfos().Where(e => e.LinkTarget is null && !e.Name.StartsWith('.')).OrderByDescending(e => e.LastWriteTimeUtc).Take(Most))
                {
                    if (temp is not null && Disk.Inside(temp, entry.FullName) || roots.Any(r => Disk.Inside(r, entry.FullName) || Disk.Inside(entry.FullName, r)) || taken(entry.FullName)) continue;
                    var (at, files) = entry is FileInfo one ? (app.Ours, [new AppFile(one.Name, one.Length)]) : (entry.FullName, Contents.All(entry.FullName));
                    // Somebody's code can be thousands of files called .ts. They are too small for a film, so movo doesn't open them
                    var size = files.Where(f => (f.Size >= Head.Least || !Head.IsUnclear(f.Path)) && Contents.MayBeFilm(Path.Combine(at, f.Path))).Sum(f => f.Size);
                    if (size > 0) found.Add(new(entry.FullName, size));
                }
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }

        return [.. found.DistinctBy(f => f.Path)];
    }

    /// <summary>
    /// Tells for a path in the finished folder whether an app is still working on it or movo has it already. Null when the app doesn't answer: then nobody knows what is whole.
    /// </summary>
    async Task<Func<string, bool>?> Taken(SavedApp app, CancellationToken cancel)
    {
        IReadOnlyList<Held> held;
        try { var open = await apps.Open(app, cancel); held = await apps.Try(app, () => open.Holds(cancel)); }
        catch (Problem) { return null; }

        var places = await where.Places(cancel);
        var jobs = await Jobs.AsNoTracking().Where(j => j.Stage != Stage.Removed && j.Stage != Stage.Failed).Select(j => new { j.App, j.AppId, j.Name, j.Files }).ToListAsync(cancel);
        var ours = jobs.Where(j => j.App == app.Kind && j.AppId is not null).Select(j => j.AppId!).ToHashSet();
        var way = OperatingSystem.IsLinux() ? StringComparer.Ordinal : StringComparer.OrdinalIgnoreCase;

        // Every path movo has, and the folders above it up to the finished one
        var (paths, above) = (new HashSet<string>(way), new HashSet<string>(way));
        foreach (var path in held.Where(h => !h.Whole || ours.Contains(h.Id)).Select(h => Where.Ours(app, places, h.Path)).Concat(jobs.Where(j => j.App is null).Select(j => j.Name)).Concat(jobs.SelectMany(j => j.Files).Select(f => f.Full)).OfType<string>().Select(Path.TrimEndingDirectorySeparator))
        {
            if (path == app.Ours) continue;
            paths.Add(path);
            for (var up = Path.GetDirectoryName(path); up is not null && Disk.Inside(up, app.Ours) && above.Add(up); up = Path.GetDirectoryName(up)) ;
        }

        return path =>
        {
            if (Path.GetFileName(path) is var name && (name.StartsWith("_UNPACK_", StringComparison.Ordinal) || name.StartsWith("_FAILED_", StringComparison.Ordinal))) return true;
            if (above.Contains(path)) return true;
            for (var up = path; up is not null; up = Path.GetDirectoryName(up)) if (paths.Contains(up)) return true;
            return false;
        };
    }

    // ---------- What people do on the activity page ----------

    async Task<Job> Job(string id, CancellationToken cancel)
    {
        var job = await Jobs.FindAsync([id], cancel) ?? throw Problem.Missing("This download isn't here any more.");
        await db.Entry(job).ReloadAsync(cancel);
        return job;
    }

    /// <summary>Tries what is stuck again now.</summary>
    public async Task Retry(string id, CancellationToken cancel)
    {
        using (await turns.Take(id, cancel: cancel))
        {
            var job = await Job(id, cancel);
            if (job.Stuck is null) return;
            if (job is { Stage: Stage.Downloading, App: { } kind, AppId: { } there } && (await where.Apps(cancel)).Of(kind) is { } saved)
            {
                var app = await apps.Open(saved, cancel);
                job.AppId = await apps.Try(saved, () => app.Retry(there, cancel));
            }

            job.MovedAt = clock.GetUtcNow();
            await db.SaveChangesAsync(cancel);
        }

        nudge.Now();
    }

    /// <summary>The temporary folder has no room: this one goes straight to the finished folder.</summary>
    public async Task Direct(string id, CancellationToken cancel)
    {
        using var turn = await turns.Take(id, cancel: cancel);
        var job = await Job(id, cancel);
        if (job.Stage is not Stage.Sending) throw new Problem("late", "It is on its way already.");
        job.Direct = true;
        await db.SaveChangesAsync(cancel);
        nudge.Now();
    }

    // ---------- Checks ----------

    /// <summary>Changes what movo would do with a download it asks about.</summary>
    public async Task Change(string id, CheckChange change, CancellationToken cancel)
    {
        using var turn = await turns.Take(id, cancel: cancel);
        var job = await Open(id, cancel);
        await Apply(job, change, cancel);
        await db.SaveChangesAsync(cancel);
        await live.Changed("checks");
    }

    async Task Apply(Job job, CheckChange change, CancellationToken cancel)
    {
        if (change.TitleId is { } titleId)
        {
            var title = titleId == job.Title.Id ? job.Title : await catalogue.Title(titleId, cancel);
            job.Instead = titleId == job.Title.Id ? null : title;
            job.FolderId = null;
            job.Film = null;
            await Again(job, cancel);
            await runner.Retag(job, cancel);
        }

        if (change.Film is { } film) job.Film = job.Files.Any(f => f.Path == film && f.Kind is InsideKind.Video) ? film : throw new Problem("film", "This file isn't in the download.");
        if (change.Tags is { } tags)
        {
            var before = job.Tags;
            (job.Tags, job.FolderId) = ([Tags.Kind(job.Real.Kind), .. Clean(tags)], null);
            await runner.SameTags(job, before, cancel);
        }

        if (change.FolderId is { } folder) job.FolderId = folder.Length == 0 ? null : folder;
    }

    static IEnumerable<string> Clean(IEnumerable<string> tags) => tags.Select(t => t.Trim().ToLowerInvariant()).Where(t => t.Length is > 0 and < 30 && t is not ("movie" or "series") && !t.Contains(',')).Distinct();

    /// <summary>Another title can be of another kind, and then the names inside mean something else.</summary>
    async Task Again(Job job, CancellationToken cancel)
    {
        if (job.Files.Count == 0) return;
        job.Files = await Contents.Look(job.Files[0].Root, [.. job.Files.Select(f => new AppFile(f.Path, f.Size))], job.Real, job.App is null ? Path.GetFileName(job.Name) : job.Name, releases.Read, catalogue, cancel);
    }

    async Task<Job> Open(string id, CancellationToken cancel) => await Job(id, cancel) is { Stage: Stage.Checking } job ? job : throw new Problem("late", "Somebody has answered this already.", status: 409);

    /// <summary>It looks right, as it stands on the screen. With undo, everything that can't be taken back waits a few seconds.</summary>
    public async Task Yes(string id, bool always, Caller by, CancellationToken cancel, bool undo = false, CheckChange? change = null)
    {
        using (await turns.Take(id, cancel: cancel))
        {
            var job = await Open(id, cancel);
            if (job.Doubt is { } doubt && Doubts.Empty(doubt.Code)) throw new Problem("empty", "There is nothing in this download movo can file.");
            var was = Before(job, undo);
            if (change is not null)
            {
                var files = change.TitleId is null ? null : job.Files;
                await Apply(job, change, cancel);
                was = was with { Learned = job.Real.Id.Length > 0 ? job.Real.Id : null, Files = files };
            }

            if (job.Real.Id.Length == 0) throw new Problem("title", "Say which title it is first.");
            if (job is { Doubt.Code: "two", Film: null, Real.Kind: TitleKind.Movie }) job.Film = Suggested(job);
            job.Plan = await filing.Plan(job, cancel);
            if (job.Plan.Count == 0) throw new Problem("empty", "Everything inside is in the library already.");
            was = was with { WasLearned = await Learn(job.Real, Filing.Main(job.Files), job.Tags, cancel), Rules = always ? await settings.Get<TagRules>(cancel) : null };
            // A file that takes the place of another one, or that qBittorrent has to let go of first, can't go back
            job.Back = undo && job.Plan.All(p => p.Takes.Count == 0 && !(p.How is How.Move && job is { InApp: true, App: AppKind.QBittorrent })) ? was : null;
            if (always) await Always(job, cancel);
            (job.Stage, job.CheckedBy, job.Doubt) = (Stage.Placing, by.Id, null);
            await db.SaveChangesAsync(cancel);
            between.Here("answered");
        }

        nudge.Now();
        await live.Changed("checks", "downloads");
    }

    Back Before(Job job, bool undo) => new(undo ? clock.GetUtcNow() + Runner.Window : DateTimeOffset.MinValue, job.Stage, job.Instead, job.FolderId, job.Film, job.Tags, job.Plan) { Doubt = job.Doubt, EndedAt = job.EndedAt, Learned = job.Real.Id.Length > 0 ? job.Real.Id : null };

    /// <summary>What became of a press. It waits a moment, because linking a file takes no time; a copy to another disk goes on by itself.</summary>
    public async Task<Settled> Settle(IReadOnlyCollection<string> ids, CancellationToken cancel)
    {
        var folders = await where.Folders(cancel);
        var until = DateTime.UtcNow + (nudge.Now() ? TimeSpan.FromSeconds(3) : TimeSpan.Zero);
        while (true)
        {
            var jobs = await Jobs.AsNoTracking().Where(j => ids.Contains(j.Id)).ToListAsync(cancel);
            var here = jobs.Where(j => j.Stage is Stage.Landed or Stage.Removed || j is { Stage: Stage.Placed, Back.Shown: true }).ToArray();
            if (here.Length == jobs.Count || DateTime.UtcNow > until)
                return new(here.Length, jobs.Count - here.Length, [.. jobs.Where(j => j.Back is { Taking: false } b && b.Until > clock.GetUtcNow()).Select(j => j.Id)], here.Select(j => j.Stayed).FirstOrDefault(t => t is not null),
                    here.SelectMany(j => j.Plan).Where(p => p.Kind is InsideKind.Video or InsideKind.Disc).Select(p => folders.Where(f => Disk.Inside(p.To, f.Path)).MaxBy(f => f.Path.Length)?.Path).FirstOrDefault());
            await Task.Delay(100, cancel);
        }
    }

    /// <summary>Of several films, the one whose name and year fit best.</summary>
    public string? Suggested(Job job) => job.Files.Where(f => f.Kind is InsideKind.Video).OrderByDescending(f => releases.Read(Path.GetFileNameWithoutExtension(f.Path)) is var r && r.Title is { } t && Names.Fits(t, job.Real) ? r.Year == job.Real.Year ? 2 : 1 : 0).ThenByDescending(f => f.Size).FirstOrDefault()?.Path;

    /// <summary>What somebody changed about the tags counts for this title from now on.</summary>
    async Task<Dictionary<string, bool>?> Learn(TitleInfo title, ReleaseFacts? facts, IReadOnlyList<string> tags, CancellationToken cancel)
    {
        var own = facts is null ? [Tags.Kind(title.Kind)] : Tags.Of(title, facts);
        // Quality belongs to the file and not to the title
        var differ = own.Except(tags).Select(t => (t, false)).Concat(tags.Except(own).Select(t => (t, true))).Where(x => Tags.Switches.Contains(x.t)).ToDictionary(x => x.t, x => x.Item2);
        var row = await db.Set<Correction>().FindAsync([title.Id], cancel);
        var was = row?.Tags;
        if (row is null && differ.Count > 0) db.Add(new Correction { TitleId = title.Id, Tags = differ });
        else if (row is not null) row.Tags = differ;
        return was;
    }

    /// <summary>"Do the same next time": the rule that was chosen moves above the other one, and the upper one wins.</summary>
    async Task Always(Job job, CancellationToken cancel)
    {
        var folders = await where.Folders(cancel);
        if (await filing.FolderFor(job, cancel) is not { Tag: not null } chosen || Where.Wanting(folders, job.Real.Kind, job.Tags).FirstOrDefault() is not { } top) return;
        var rules = await settings.Get<TagRules>(cancel);
        rules.UpperWins = true;
        rules.Order = [.. folders.Where(f => f.Tag is not null).Select(f => f.Id)];
        if (rules.Order.IndexOf(chosen.Id) > rules.Order.IndexOf(top.Id)) { rules.Order.Remove(chosen.Id); rules.Order.Insert(rules.Order.IndexOf(top.Id), chosen.Id); }
        await settings.Save(rules, cancel);
    }

    /// <summary>It isn't this one. Requests hears it and looks for another release, unless somebody wants it to stop.</summary>
    public async Task No(string id, CancellationToken cancel)
    {
        using var turn = await turns.Take(id, cancel: cancel);
        var job = await Open(id, cancel);
        var why = job.Doubt?.Why ?? "Somebody looked, and it was something else.";
        await End(job, cancel);
        (job.Stage, job.Trouble, job.Say) = (Stage.Failed, why, ["failed"]);
        await db.SaveChangesAsync(cancel);
        between.Here("refused");
        await runner.Speak(job, cancel);
        await live.Changed("checks", "downloads");
    }

    /// <summary>Somebody added it in the download app and movo should not touch it.</summary>
    public async Task Leave(string id, CancellationToken cancel)
    {
        using var turn = await turns.Take(id, cancel: cancel);
        var job = await Open(id, cancel);
        if (job.RequestId.Length > 0) throw new Problem("asked", "Somebody asked for this one, so it can't be left alone.");
        (job.Back, job.Stage, job.InApp, job.EndedAt) = (Before(job, true) with { Learned = null }, Stage.Removed, false, clock.GetUtcNow());
        await db.SaveChangesAsync(cancel);
        await live.Changed("checks", "downloads");
    }

    // ---------- Putting something right later ----------

    /// <summary>What a change would do. Nothing is saved.</summary>
    public async Task<Turned> Preview(string id, FixChange change, CancellationToken cancel)
    {
        try
        {
            var (job, whole) = await Subject(id, false, cancel);
            return await Turn(job, whole, change, cancel, looks: change is { TitleId: null, Tags: null, FolderId: null });
        }
        catch (Problem p) when (p.Code == "late")
        {
            // A page may look at any time, also while movo puts files in place. It sees how the title stands
            var title = IsTitle(id) ? id : (await Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == id, cancel))?.Real.Id;
            if (title is null || await library.Of(title, cancel) is not { Files.Count: > 0 } now) throw;
            var row = await Row(title, now, cancel);
            return new(row, now, row.Real, row.Tags, Filing.Home([.. now.Files.Select(f => f.Path)]), row.Size, [], true);
        }
    }

    /// <summary>Was: how it is now. Job: how it would be. Plan is empty when nothing moves.</summary>
    public sealed record Turned(Job Job, Holding? Whole, TitleInfo Was, IReadOnlyList<string> WasTags, string From, long Size, IReadOnlyList<Placement> Plan, bool Busy = false)
    {
        public bool Moves => Plan.Any(p => p.From != p.To) || Job.Real.Id != Was.Id;
    }

    static bool IsTitle(string id) => id.StartsWith("m-", StringComparison.Ordinal) || id.StartsWith("s-", StringComparison.Ordinal);

    /// <summary>
    /// What somebody wants to put right: something movo filed, or a title of the library, however it got there. When one download brought all of a title, it is that download. Otherwise movo makes a row for the move.
    /// </summary>
    async Task<(Job Job, Holding? Whole)> Subject(string id, bool save, CancellationToken cancel)
    {
        if (!IsTitle(id)) return (await Here(id, save, cancel), null);
        var holding = await library.Of(id, cancel);
        if (holding is not { Files.Count: > 0 }) throw new Problem("gone", "It isn't in the library any more.", status: 404);
        var brought = await db.Set<Filed>().Where(f => f.TitleId == id).Select(f => f.JobId).Distinct().ToListAsync(cancel);
        var rows = await Jobs.AsNoTracking().Where(j => !j.Replaced && (j.Stage == Stage.Landed && brought.Contains(j.Id) || j.Stage == Stage.Placing || j.Stage == Stage.Placed)).OrderByDescending(j => j.EndedAt).ToListAsync(cancel);
        if (rows.FirstOrDefault(j => j.Stage is not Stage.Landed && j is not { Back.Shown: true } && (j.Real.Id == id || j.Before == id)) is not null) throw new Problem("late", "movo is still working on this one.");
        if (rows.FirstOrDefault(j => j.Real.Id == id && holding.Files.All(f => j.Plan.Any(p => p.To == f.Path))) is { } one) return (await Here(one.Id, save, cancel), null);
        return (await Row(id, holding, cancel), holding);
    }

    /// <summary>A title of the library as a row that has landed, however it got there.</summary>
    async Task<Job> Row(string id, Holding holding, CancellationToken cancel)
    {
        var known = (await catalogue.Known([id], cancel)).GetValueOrDefault(id) ?? throw new Problem("catalogue", "movo doesn't know this title well enough yet. Try again in a minute.");
        var title = new TitleInfo(known.Id, known.Kind, known.Name, known.Name, known.Year, [], [], "", null, null, null, null) { Genres = known.Genres };
        return new()
        {
            Id = Ids.New(), RequestId = "", Name = title.Name, Title = title, Stage = Stage.Landed, At = clock.GetUtcNow(), MovedAt = clock.GetUtcNow(), Percent = 100, Detail = "Moving",
            Tags = (await filing.Tagger(cancel))(known, holding.Outline()), Size = holding.Files.Sum(f => f.Size),
        };
    }

    async Task<Job> Here(string id, bool save, CancellationToken cancel)
    {
        var job = save ? await Job(id, cancel) : await Jobs.AsNoTracking().FirstOrDefaultAsync(j => j.Id == id, cancel) ?? throw Problem.Missing("This isn't here any more.");
        if (save) await runner.Settle(job, cancel);
        return job is { Replaced: false } && (job.Stage is Stage.Landed || !save && job is { Stage: Stage.Placed, Back.Shown: true }) ? job : throw new Problem("late", "movo is still working on this one.");
    }

    /// <summary>looks: a page only shows how the title stands. Nothing would move, so it doesn't matter whether movo may write to the folder.</summary>
    async Task<Turned> Turn(Job job, Holding? whole, FixChange change, CancellationToken cancel, bool looks = false)
    {
        var (was, tags) = (job.Real, job.Tags);
        job.Before = was.Id;
        // Everything the title has. When one download brought all of it, what others put next to it later goes along too
        var holding = whole;
        var (from, size) = whole is not null ? (Filing.Home([.. whole.Files.Select(f => f.Path)]), whole.Files.Sum(f => f.Size)) : ("", 0L);
        if (whole is null)
        {
            // What is in the library now is what gets moved
            var there = job.Plan.Where(p => p.IsThere()).ToArray();
            if (!there.Any(p => p.Kind is InsideKind.Video or InsideKind.Disc)) throw new Problem("gone", "The files aren't there any more, so there is nothing to move.", status: 404);
            (from, size) = (Filing.Home([.. there.Where(p => p.Kind is InsideKind.Video or InsideKind.Disc).Select(p => p.Kind is InsideKind.Disc ? Path.Combine(p.To, "disc") : p.To)]), there.Sum(p => p.Size));
            if (there.Any(p => p.Kind is InsideKind.Disc)) whole = await library.Of(was.Id, cancel);
            else job.Files = [.. there.Select(p => new Inside(Path.GetDirectoryName(p.To)!, Path.GetFileName(p.To), p.Size, p.Kind, p.Episodes, p.Facts, null, []) { Stamp = Disk.Stamp(p.To) })];
            if (whole is null && await library.Of(was.Id, cancel) is { Files.Count: > 0 } all && all.Files.All(f => there.Any(p => p.To == f.Path))) holding = all;
        }

        if (change.TitleId is { } titleId && titleId != was.Id)
        {
            var title = titleId == job.Title.Id ? job.Title : await catalogue.Title(titleId, cancel);
            (job.Instead, job.FolderId) = (titleId == job.Title.Id ? null : title, null);
            if (whole is not null && !whole.Files.Any(f => Filing.IsDisc(f.Path))) job.Files = await filing.Inside(whole, cancel);
            else if (whole is null && holding is not null) job.Files = [.. job.Files.Where(f => f.Kind is not InsideKind.Junk), .. (await filing.Inside(holding, cancel)).Where(f => job.Files.All(o => o.Kind is InsideKind.Junk || o.Full != f.Full))];
            if (title.Kind != was.Kind) job.Files = await Look(job, cancel);
            // Two copies in one place is for "Take another release", not for putting something right
            if ((await library.Of(titleId, cancel))?.Files is { Count: > 0 } have && (title.Kind is TitleKind.Movie || have.SelectMany(f => f.Episodes).Intersect(job.Files.SelectMany(f => f.Episodes)).Any())) throw new Problem("here", $"{title.Name} is in the library already.", "titleId");
            if ((Filing.Main(job.Files) ?? whole?.Files.MaxBy(f => f.Size)?.Facts) is { } facts) job.Tags = await filing.TagsOf(job.Real, facts, cancel);
        }

        var retag = false;
        if (change.Tags is { } now)
        {
            // A language the page doesn't show can't come back with the others. It stays, because a rule may go by it
            var shown = await filing.Shown(was.Id, job.Tags, cancel);
            string[] next = [Tags.Kind(job.Real.Kind), .. Clean(now).Union(job.Tags.Where(t => t != "hungarian" && !shown.Contains(t)))];
            // Switched there and back is as it was
            retag = !next.Order().SequenceEqual(job.Tags.Order());
            if (retag) (job.Tags, job.FolderId) = (next, null);
        }

        if (change.FolderId is { } folder) job.FolderId = folder.Length == 0 ? null : folder;
        // Without a change it stays where it is, whatever the rules say today
        else if (!retag && job.Real.Id == was.Id)
        {
            if (whole is null && !looks) job.FolderId = Within(from, await where.Folders(cancel));
            else return new(job, whole, was, tags, from, size, []);
        }

        IReadOnlyList<Placement> plan;
        if (holding is null || job.Real.Id != was.Id && job.Files.Count > 0) plan = await filing.Plan(job, cancel);
        else
        {
            var known = await db.Set<Filed>().AsNoTracking().Where(f => f.TitleId == was.Id).ToDictionaryAsync(f => f.Path, f => f.Kind, cancel);
            plan = await filing.Carry(job.Real, holding, await filing.Ready(job, cancel), known, cancel);
        }

        if (plan.Any(p => p.From != p.To)) await NobodyShares(plan, cancel);
        return new(job, whole, was, tags, from, size, plan);
    }

    /// <summary>Another title can be of another kind, and then the names inside mean something else.</summary>
    async Task<IReadOnlyList<Inside>> Look(Job job, CancellationToken cancel)
    {
        var all = new List<Inside>();
        foreach (var root in job.Files.GroupBy(f => f.Root)) all.AddRange(await Contents.Look(root.Key, [.. root.Select(f => new AppFile(f.Path, f.Size))], job.Real, job.Name, releases.Read, catalogue, cancel));
        return all;
    }

    /// <summary>
    /// A download app can share a file right out of the library, when somebody set it up that way. Moving it would end the sharing, so it stays. What movo put there has a name of its own.
    /// </summary>
    async Task NobodyShares(IReadOnlyList<Placement> plan, CancellationToken cancel)
    {
        var ours = (await db.Set<Filed>().AsNoTracking().ToListAsync(cancel)).ToDictionary(f => f.Path);
        var others = plan.Where(p => p.From != p.To && !(ours.TryGetValue(p.From, out var mine) && mine.StillOurs)).ToArray();
        if (!others.Any(p => p.Kind is InsideKind.Video or InsideKind.Disc)) return;
        var (saved, places) = (await where.Apps(cancel), await where.Places(cancel));
        foreach (var app in saved.All)
        {
            IReadOnlyList<Held> held;
            try { var open = await apps.Open(app, cancel); held = await apps.Try(app, () => open.Holds(cancel)); }
            catch (Problem) { throw new Problem("client", $"{app.Name} doesn't answer, so movo can't tell whether it still shares these files. Try again when it's back."); }
            if (held.Select(h => Where.Ours(app, places, h.Path)).OfType<string>().Any(at => others.Any(p => Disk.Inside(p.From, at) || Disk.Inside(at, p.From)))) throw new Problem("shared", $"{app.Name} uses these files right where they are. Moving them would end that, so movo leaves them. Move them in {app.Name}.");
        }
    }

    /// <summary>The library folder something is in.</summary>
    static string? Within(string path, IReadOnlyList<LibraryFolder> folders) => folders.Where(f => Disk.Inside(path, f.Path)).MaxBy(f => f.Path.Length)?.Id;

    /// <summary>Puts something right. Gives back the row to follow, or null when only the tags changed.</summary>
    public async Task<string?> Fix(string id, FixChange change, CancellationToken cancel, bool undo = false)
    {
        using var one = await turns.Take($"fix {id}", cancel: cancel);
        // The row it is about, before anything is changed
        var key = (await Subject(id, false, cancel)).Job.Id;
        using (await turns.Take(key, cancel: cancel))
        {
            var (job, whole) = await Subject(id, true, cancel);
            var (back, fresh, files) = (Before(job, undo), whole is not null, job.Files);
            var turned = await Turn(job, whole, change, cancel);
            back = back with { Learned = job.Real.Id, WasLearned = await Learn(job.Real, Filing.Main(job.Files) ?? whole?.Files.MaxBy(f => f.Size)?.Facts, job.Tags, cancel) };
            job.Stayed = null;
            if (!turned.Moves)
            {
                (job.Before, job.Files) = (null, files);
                if (fresh) job = null!;
            }
            else
            {
                if (fresh) db.Add(job);
                (job.Stage, job.Plan, job.Back) = (Stage.Placing, turned.Plan, fresh ? back with { Stage = Stage.Removed } : back);
            }

            await db.SaveChangesAsync(cancel);
            between.Here("fix saved");
            if (job is null) { await live.Changed("library"); return null; }
            await runner.SameTags(job, turned.WasTags, cancel);
            if (!turned.Moves) { await live.Changed("downloads", "library"); return null; }
            key = job.Id;
        }

        nudge.Now();
        await live.Changed("downloads", "library");
        return key;
    }

    /// <summary>Everything in the library with its tags.</summary>
    public async Task<IReadOnlyList<Tagged>> Tagged(CancellationToken cancel)
    {
        var all = await library.Outlines(cancel);
        var (known, tagger) = (await catalogue.Known([.. all.Select(h => h.TitleId)], cancel), await filing.Tagger(cancel));
        return [.. all.Where(h => known.ContainsKey(h.TitleId)).Select(h => new Tagged(known[h.TitleId], h.Paths, tagger(known[h.TitleId], h)))];
    }

    /// <summary>Titles that fit a rule and are in another folder. Only somebody who says so moves them.</summary>
    public static IEnumerable<Tagged> Strays(IEnumerable<Tagged> all, IReadOnlyList<LibraryFolder> folders, LibraryFolder rule) =>
        all.Where(h => h.Title.Kind == rule.Kind && Where.For(folders, rule.Kind, h.Tags)?.Id == rule.Id && h.Paths.Any(p => !Disk.Inside(p, rule.Path)));

    /// <summary>Moves the titles that fit a rule into its folder. One that can't go stays, and the others move. Gives back the rows to follow, and why something stayed.</summary>
    public async Task<(IReadOnlyList<string> Ids, string? Stayed)> MoveStrays(string folderId, CancellationToken cancel, bool undo = false)
    {
        var folders = await where.Folders(cancel);
        var rule = folders.FirstOrDefault(f => f.Id == folderId && f.Tag is not null) ?? throw Problem.Missing("This rule isn't there any more.");
        var ids = new List<string>();
        string? stayed = null;
        foreach (var title in Strays(await Tagged(cancel), folders, rule).Select(h => h.Title).ToArray())
            try { if (await Fix(title.Id, new(null, null, rule.Id), cancel, undo) is { } id) ids.Add(id); }
            catch (Problem p) when (p.Code is not "gone") { stayed ??= $"{title.Name} stayed. {p.Message}"; }
        return (ids, stayed);
    }
}

/// <summary>A title of the library with its tags, and where its files are.</summary>
public sealed record Tagged(TitleBrief Title, IReadOnlyList<string> Paths, IReadOnlyList<string> Tags);

/// <summary>Starts the next round of filing now, so a press shows its result at once.</summary>
public sealed class FileLoopNudge(IServiceProvider services)
{
    /// <summary>False when nobody listens, as in a test that does every round itself.</summary>
    public bool Now()
    {
        var any = false;
        foreach (var loop in Loops.Where(l => l is FollowLoop or FileLoop or PastLoop)) { loop.Nudge(); any = true; }
        return any;
    }

    /// <summary>A download is complete.</summary>
    public void Files() { foreach (var loop in Loops.Where(l => l is FileLoop or PastLoop)) loop.Nudge(); }

    /// <summary>A copy is compared, so what it came from may go.</summary>
    public void Follow() { foreach (var loop in Loops.OfType<FollowLoop>()) loop.Nudge(); }

    IEnumerable<Loop> Loops => Microsoft.Extensions.DependencyInjection.ServiceProviderServiceExtensions.GetServices<Microsoft.Extensions.Hosting.IHostedService>(services).OfType<Loop>();
}
