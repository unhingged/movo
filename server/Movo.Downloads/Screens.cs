using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>What the screens show.</summary>
public sealed class Screens(Db db, Where where, Apps apps, Filing filing, Desk desk, Asked wanted, IRequests requests, IReleases releases, Settings settings, Copies copies, Spots spots, Reach reach)
{
    DbSet<Job> Jobs => db.Set<Job>();

    static TitleRef Ref(TitleInfo t) => new(t.Id, t.Kind, t.Name, t.Year);

    static string What(Job job)
    {
        if (job.Real.Kind is TitleKind.Movie) return job.Real.Year is { } y ? $"Movie, {y}" : "Movie";
        return job.Part is { } part ? $"Series, {part}" : "Series";
    }

    // ---------- Activity ----------

    public async Task<DownloadsView> Downloads(CancellationToken cancel)
    {
        var (saved, places) = (await where.Apps(cancel), await where.Places(cancel));
        // What somebody can still take back is in the library already
        var now = (await Jobs.AsNoTracking().Where(j => j.Stage != Stage.Landed && j.Stage != Stage.Failed && j.Stage != Stage.Removed).OrderByDescending(j => j.At).ToListAsync(cancel)).Where(j => j is not { Stage: Stage.Placed, Back.Shown: true });
        var (views, folders) = (new List<DownloadView>(), await where.Folders(cancel));
        foreach (var job in now)
        {
            var app = saved.Of(job.App);
            var goes = Filing.FolderFor(job, folders);
            List<string> way = [];
            if (app?.Kind is AppKind.QBittorrent && places is { Temp: true, Unfinished: { } temp, TheirUnfinished: not null } && !job.Direct) way.Add(temp);
            if (app is not null) way.Add(app.Ours);
            if (goes is not null) way.Add(goes.Path);
            var state = job.Stage switch { Stage.Sending => DownloadState.Starting, Stage.Downloading => DownloadState.Downloading, Stage.Checking => DownloadState.Checking, _ => DownloadState.Filing };
            var at = state is DownloadState.Starting or DownloadState.Downloading ? 0 : Math.Max(0, way.Count - 2);
            views.Add(new(job.Id, job.RequestId.Length > 0 ? job.RequestId : null, Ref(job.Real), What(job), job.App is null ? Path.GetFileName(job.Name) : job.Name, releases.Read(job.Name), app?.Name, state, job.Percent, job.Size, job.Speed, job.SecondsLeft, job.Paused,
                job.Stage is Stage.Finished or Stage.Placing or Stage.Placed ? Says(job) : job.Doubt is { } doubt ? job.Of(doubt) : job.Detail, job.Stuck is { } code ? new(code, job.Trouble ?? "") : null, way, at, [.. job.Tags.Select(Tags.Name)], job.Stage is Stage.Checking ? job.Id : null) { Copy = copies.Of(job.Id) });
        }

        return new(views, await Filed(8, cancel), [.. (await Apps(cancel)).Where(a => !a.Answers)]);
    }

    /// <summary>"Copying, 40%, about 2 minutes". An app that doesn't know about copies shows these words too.</summary>
    string Says(Job job) => copies.Of(job.Id) is { } c ? Says(c) : copies.Any && job.Stuck is null ? "Waiting for another copy" : "Going into the library";

    public static string Says(CopyingView c) => $"Copying, {c.Percent}%{c.MinutesLeft switch { null => "", <= 1 => ", about a minute", < 90 and var m => $", about {m} minutes", var m => $", about {Math.Round(m.Value / 60.0)} hours" }}";

    /// <summary>The latest things movo put in the library, as long as they are still there.</summary>
    async Task<IReadOnlyList<FiledView>> Filed(int most, CancellationToken cancel) =>
        [.. (await Jobs.AsNoTracking().Where(j => (j.Stage == Stage.Landed || j.Stage == Stage.Placed) && !j.Replaced && j.EndedAt != null).OrderByDescending(j => j.EndedAt).Take(most * 2).ToListAsync(cancel)).Where(j => j.Stage is Stage.Landed || j.Back is { Shown: true, Taking: false }).Where(j => j.Plan.Any(p => p.IsThere())).Take(most).Select(j => new FiledView(j.Id, Ref(j.Real), Goes(j.Plan), [.. j.Tags.Select(Tags.Name)], j.Plan.Sum(p => p.Size), j.EndedAt ?? j.At))];

    /// <summary>Copies that aren't what they came from, and those movo can't compare right now. Nobody hears of the others, because people can watch them already.</summary>
    public async Task<IReadOnlyList<HealthLine>> Wrong(CancellationToken cancel)
    {
        var rows = (await db.Set<Copied>().AsNoTracking().Where(c => c.Kept != Kept.Changed).ToListAsync(cancel)).Where(c => c.Kept is not null || copies.Later.ContainsKey(c.Path)).ToArray();
        var ids = rows.Select(r => r.JobId).ToHashSet();
        var names = rows.Length == 0 ? [] : (await Jobs.AsNoTracking().Where(j => ids.Contains(j.Id)).ToListAsync(cancel)).ToDictionary(j => j.Id, j => j.Real.Name);
        return [.. rows.Select(r =>
        {
            var (id, name, page) = ($"copy-{Ids.Hash(r.Path)[..12]}", names.GetValueOrDefault(r.JobId) ?? Path.GetFileNameWithoutExtension(r.Path), $"/title/{r.TitleId}");
            return r.Kept is Kept.Wrong
                ? new HealthLine(id, HealthLevel.Broken, $"{name} isn't whole", "The file in the library is different from its download, and the download is gone. Delete the title and ask for it again.", page, HealthGroup.Files, "folder", new("Open the title", page))
                : new(id, HealthLevel.Attention, $"movo can't check its copy of {name}", $"{copies.Later.GetValueOrDefault(r.Path).Why} movo keeps the download and tries again every hour.", page, HealthGroup.Files, "folder");
        })];
    }

    // ---------- Checks ----------

    /// <summary>The newest first. With take only so many of them, and First leads when somebody comes for that one. Without are the ones to leave out.</summary>
    public async Task<IReadOnlyList<CheckView>> Checks(CancellationToken cancel, int? take = null, string? first = null, IReadOnlyCollection<string>? without = null)
    {
        without ??= [];
        var asks = Jobs.AsNoTracking().Where(j => j.Stage == Stage.Checking && !without.Contains(j.Id)).OrderByDescending(j => j.Id == first).ThenByDescending(j => j.At).ThenBy(j => j.Id);
        var waiting = await (take is { } few ? asks.Take(Math.Clamp(few, 1, 200)) : asks).ToListAsync(cancel);
        if (waiting.Count == 0) return [];
        // Everything is read once for all of them
        var on = await filing.Look(waiting, cancel);
        var folders = on.Folders;
        var asked = await requests.Open([.. waiting.Select(j => j.Title.Id).Distinct()], cancel);
        var saved = await where.Apps(cancel);
        string[] mains = [.. waiting.Select(j => j.From).OfType<string>().Distinct()];
        var shared = mains.Length == 0 ? [] : await Jobs.Where(j => mains.Contains(j.Id) && j.InApp).Select(j => j.Id).ToListAsync(cancel);
        var views = new List<CheckView>();
        foreach (var job in waiting)
        {
            var doubt = job.Doubt ?? new("always", "", true, []);
            if (doubt.Code == "two" && job.Real.Kind is TitleKind.Movie) job.Film ??= desk.Suggested(job);
            var can = !Doubts.Empty(doubt.Code) && job.Real.Id.Length > 0;
            IReadOnlyList<Placement> plan = [];
            string? trouble = null;
            if (can) try { plan = await filing.Plan(job, on, cancel); } catch (Problem p) { trouble = p.Message; }
            if (can && plan.Count == 0 && job.Real.Kind is TitleKind.Series && job.Files.All(f => f.Episodes.Count == 0)) trouble ??= "No file has the number of an episode. If it is another title, choose that one.";
            // The rest has a question of its own, once this part is filed
            var agreed = doubt.Code == "other" ? _ => true : wanted.Among(job, asked);
            var two = doubt.Code == "rules" ? Where.Wanting(folders, job.Real.Kind, job.Tags) : [];
            var rule = Filing.FolderFor(job, folders);
            var how = plan.Count > 0 ? plan[0].How : (How?)null;
            views.Add(new(job.Id, job.RequestId.Length > 0 ? job.RequestId : null, doubt.Code, job.Of(doubt), doubt.Sure, can && trouble is null && plan.Count > 0, Ref(job.Real), Ref(job.Title), What(job),
                job.From is null ? asked.GetValueOrDefault(job.Title.Id)?.By ?? [] : [], job.App is null ? Path.GetFileName(job.Name) : job.Name, saved.Of(job.App)?.Name, doubt.Clues,
                can ? await Filing.Goes(job, on) : null, trouble is null ? HowTitle(how) : "It can't go there now", trouble ?? HowText(plan.FirstOrDefault(), job), Switches(job.Tags), job.FolderId, Where.For(folders, job.Real.Kind, job.Tags)?.Path,
                [.. folders.Where(f => f.Kind == job.Real.Kind).Select(Choice)], two.Count > 1 ? [.. two.Select(Choice)] : [], two.Count > 1 ? rule?.Id : null,
                [.. job.Files.Where(f => (f.Kind is not InsideKind.Junk || job.Files.Count < 6) && (f.Episodes.Count == 0 || f.Episodes.Any(agreed))).Select(f => new CheckFile(f.Path, f.FileName, f.Size, f.Kind.ToString().ToLowerInvariant(), f.Kind is InsideKind.Video && job.Real.Kind is TitleKind.Movie ? releases.Read(Path.GetFileNameWithoutExtension(f.Path)) is { Title: { } called } read ? read.Year is { } y ? $"{called} ({y})" : called : null : null, plan.FirstOrDefault(p => p.From == f.Full)?.To is { } to ? Path.GetFileName(to) : null, f.Path == job.Film))],
                job.RequestId.Length == 0 && job.From is null, job.From is { } main && !shared.Contains(main) ? Path.GetDirectoryName(job.Files[0].Full) : null));
        }

        return views;
    }

    static string? HowTitle(How? how) => how switch { How.Link => "Stored once", How.Copy => "A second copy", How.Move => "Moved", _ => null };

    static string? HowText(Placement? first, Job job) => (first?.How, job.App) switch
    {
        (How.Move, AppKind.Sabnzbd) => "Usenet has nothing to share, so the file is moved.",
        (How.Link, _) => "It takes no extra space and sharing goes on.",
        (How.Copy, null) => "A second file. The one you have stays where it is.",
        (How.Copy, _) => "A second file, so it takes the space twice for as long as it's shared.",
        (How.Move, _) => "It takes no extra space, and sharing stops.",
        _ => null,
    };

    static PlaceChoice Choice(LibraryFolder f) => new(f.Id, f.Kind, f.Path, f.Tag, f.Tag is null ? null : Tags.Says(f.Tag, f.Kind));

    static IReadOnlyList<TagView> Switches(IReadOnlyList<string> tags) => [.. Tags.Switches.Concat(tags).Distinct().Where(t => t is not ("movie" or "series")).Select(t => new TagView(t, Tags.Name(t), tags.Contains(t)))];

    // ---------- Putting something right ----------

    public async Task<FixView> Fix(string id, FixChange change, CancellationToken cancel)
    {
        var turned = await desk.Preview(id, change, cancel);
        var (job, plan) = (turned.Job, turned.Plan);
        var goes = turned.Moves && plan.Count > 0 ? Goes(plan) : turned.From;
        var folders = await where.Folders(cancel);
        var to = folders.Where(x => Disk.Inside(goes, x.Path)).MaxBy(x => x.Path.Length);
        var shown = await filing.Shown(turned.Was.Id, job.Tags, cancel);
        // Hungarian is a switch, so it stands there as it is
        var switches = Switches([.. job.Tags.Where(t => t == "hungarian" || shown.Contains(t))]);
        string[] says = [job.Real.Kind is TitleKind.Series ? "Series" : "Movie", .. switches.Where(t => t.On && shown.Contains(t.Tag)).OrderBy(t => t.Tag == "hungarian").Select(t => t.Name)];
        return new(id, Ref(job.Real), turned.Size, turned.From, switches, change.FolderId is { Length: > 0 } f ? f : null, Where.For(folders, job.Real.Kind, job.Tags)?.Path, [.. folders.Where(x => x.Kind == job.Real.Kind).Select(Choice)], goes, turned.Moves,
            !turned.Moves || to is null || !Directory.Exists(to.Path) || Disk.OneDisk(plan[0].From, to.Path), turned.Moves || !job.Tags.Order().SequenceEqual(turned.WasTags.Order()), string.Join(", ", says), turned.Busy);
    }

    /// <summary>The folder of the title: above the seasons for a series, around a copied disc.</summary>
    static string Goes(IReadOnlyList<Placement> plan)
    {
        var films = plan.Where(p => p.Kind is InsideKind.Video or InsideKind.Disc).ToArray();
        return Filing.Home([.. (films.Length > 0 ? films : [.. plan]).Select(p => p.Kind is InsideKind.Disc ? Path.Combine(p.To, "disc") : p.To)]);
    }

    // ---------- Folders on the way ----------

    public async Task<PlacesView> Places(CancellationToken cancel)
    {
        var (saved, places, folders) = (await where.Apps(cancel), await where.Places(cancel), await where.Folders(cancel));
        var (q, s) = (saved.Of(AppKind.QBittorrent), saved.Of(AppKind.Sabnzbd));
        var movies = folders.FirstOrDefault(f => f is { Kind: TitleKind.Movie, Tag: null })?.Path;
        var series = folders.FirstOrDefault(f => f is { Kind: TitleKind.Series, Tag: null })?.Path;
        var (done, chosen) = await where.Finished(cancel);
        var (first, temp) = (movies ?? series, places.Temp ? places.Unfinished : null);
        var works = q is null && s is null;
        (string? Theirs, string? Ours) usenet = default;
        if (q is not null) try { works = (await apps.Facts(q, cancel)).HasUnfinished; } catch (Problem) { works = true; }
        if (s is not null) try { usenet.Theirs = (await apps.Facts(s, cancel)).Unfinished; usenet.Ours = usenet.Theirs is null ? null : Where.Ours(s, places, usenet.Theirs); } catch (Problem) { }
        // SABnzbd makes its folder with the first download, so one that isn't there yet says nothing about the disk
        var unmade = usenet.Ours is { } own && !Directory.Exists(own) && Directory.Exists(Path.GetDirectoryName(own));
        var suggested = await where.Suggest(q ?? s, "unfinished", cancel);
        // Next to the other temporary folder, so both are on the same fast disk
        var apart = s is null || Path.GetDirectoryName(temp ?? suggested) is not { Length: > 1 } near ? null : Path.Combine(near, "unfinished-usenet");
        return new(await Small(await where.Look(temp, "unfinished", cancel), cancel), chosen ? await where.Look(done, "finished", cancel) : where.Glance(done), await where.Look(movies, null, cancel), await where.Look(series, null, cancel), places.Temp, places.SkipFull, places.After,
            done is null || first is null || (chosen && Directory.Exists(done) ? Disk.CanLink(done, first) : Disk.OneDisk(done, first)), temp is null || done is null || Directory.Exists(temp) && Directory.Exists(done) && Disk.CanLink(temp, done), folders.Count(f => f.Tag is not null),
            q?.Name, works, suggested, usenet.Theirs is null ? null : usenet.Ours is null ? new(usenet.Theirs, false, null, null, null, null, null) : unmade ? where.Glance(usenet.Ours) : await where.Look(usenet.Ours, null, cancel),
            apart is not null && folders.Any(f => Disk.Inside(apart, f.Path)) ? null : apart, places.UsenetSoonOurs, Reach.InDocker) { Apart = chosen ? await Apart(done!, folders, places.Apart) : null };
    }

    /// <summary>
    /// Folders of the library that are on the same disk as this one, and still no file can be in both. In Docker that happens when each was given with a line of its own. Where the disk can't link
    /// at all, one line for everything would change nothing.
    /// </summary>
    async Task<ApartView?> Apart(string done, IReadOnlyList<LibraryFolder> folders, bool kept)
    {
        if (!reach.Boxed || folders.Count == 0) return null;
        var layout = await spots.Look(folders, [done], []);
        if (layout.Of(done) is not { State: DiskState.Fine } disk || !Disk.CanLink(done, done)) return null;
        var (same, above) = (folders.Select(f => f.Path).Where(f => layout.Of(f) == disk).ToArray(), Path.GetDirectoryName(done));
        while (above is { Length: > 1 } && !same.All(f => f != above && Disk.Inside(f, above))) above = Path.GetDirectoryName(above);
        return same.Where(f => !Disk.CanLink(done, f)).ToArray() is { Length: > 0 } apart ? new(apart, above is { Length: > 1 } ? above : null, kept) : null;
    }

    /// <summary>What is downloading right now can be larger than what is left.</summary>
    async Task<PlaceView> Small(PlaceView temp, CancellationToken cancel)
    {
        if (temp is not { Path: { } path, Free: { } free, Fault: null }) return temp;
        var running = (await Jobs.AsNoTracking().Where(j => j.Stage == Stage.Downloading && j.App == AppKind.QBittorrent && !j.Direct).ToListAsync(cancel)).Select(j => (j.Real.Name, Left: (long)(j.Size * (100 - j.Percent) / 100))).OrderByDescending(j => j.Left).FirstOrDefault();
        return running.Left <= free ? temp : temp with { Fault = new("small", "Not enough room for what is downloading", $"{running.Name} still needs {Text.Size(running.Left)} and {path} has {Text.Size(free)} left.") };
    }

    // ---------- Tags ----------

    public async Task<TagsView> TagsPage(CancellationToken cancel)
    {
        var (rules, folders, have) = (await settings.Get<TagRules>(cancel), await where.Folders(cancel), await desk.Tagged(cancel));

        RuleView Rule(LibraryFolder f)
        {
            var fits = have.Where(h => h.Title.Kind == f.Kind && h.Tags.Contains(f.Tag!)).ToArray();
            return new(f.Id, f.Kind, f.Tag!, Tags.Says(f.Tag!, f.Kind), f.Path, fits.Length, Desk.Strays(fits, folders, f).Count(), fits.Count(h => Where.Wanting(folders, f.Kind, h.Tags).Count > 1));
        }

        int Count(string tag) => have.Count(h => h.Tags.Contains(tag));
        return new([.. folders.Where(f => f.Tag is not null).Select(Rule)],
        [
            new("kids", "Kids", "From the genre Family", Count("kids")), new("animation", "Animation", "From the genre", Count("animation")), new("documentary", "Documentary", "From the genre", Count("documentary")),
            new("quality", "4K, 1080p, 720p and HDR", "From the file", have.Count),
            new("language", Tags.AllLanguages([.. have.SelectMany(h => h.Tags)]), "From the sound in the file", 0),
        ], rules.UpperWins, rules.Ask, [.. folders.Select(Choice)]);
    }

    static TitleRef Ref(TitleBrief t) => new(t.Id, t.Kind, t.Name, t.Year);

    /// <summary>The titles a rule would fit, before anybody makes it.</summary>
    public async Task<FitsView> Fits(TitleKind kind, string tag, string? but, CancellationToken cancel)
    {
        var folders = (await where.Folders(cancel)).Where(f => f.Id != but).ToArray();
        var fits = (await desk.Tagged(cancel)).Where(h => h.Title.Kind == kind && h.Tags.Contains(tag)).ToArray();
        return new(fits.Length, [.. fits.Take(7).Select(h => Ref(h.Title))], fits.Count(h => Where.Wanting(folders, kind, h.Tags).Count > 0));
    }

    public async Task<StraysView> Strays(string folderId, CancellationToken cancel)
    {
        var folders = await where.Folders(cancel);
        var rule = folders.FirstOrDefault(f => f.Id == folderId && f.Tag is not null) ?? throw Problem.Missing("This rule isn't there any more.");
        var all = Desk.Strays(await desk.Tagged(cancel), folders, rule).ToArray();
        return new(all.Length, [.. all.Take(200).Select(h => new StrayView(Ref(h.Title), Filing.Home(h.Paths)))]);
    }

    // ---------- Download apps ----------

    public async Task<IReadOnlyList<AppView>> Apps(CancellationToken cancel)
    {
        var first = (await where.Folders(cancel)).FirstOrDefault(f => f.Tag is null)?.Path;
        return [.. (await where.Apps(cancel)).All.OrderBy(a => a.Kind).Select(a =>
        {
            var why = apps.Silent(a.Kind)?.Why;
            var away = why is { Code: "no-answer" };
            return new AppView(a.Kind, a.Name, a.Address, a.User, a.LockedKey is not null, why is null, why is null ? null : away ? $"{a.Name} doesn't answer" : why.Code is "refused" or "banned" ? $"{a.Name} doesn't let movo in" : $"{a.Name} doesn't work with movo right now",
                why is null ? null : away ? $"Check that it's running on {new Uri(a.Address).Authority}" : why.Message.TrimEnd('.'), !away && why is not null, a.Version, new(a.Theirs, a.Ours), first is null || Disk.CanLink(a.Ours, first));
        })];
    }
}

/// <summary>What the health page says about the download apps, the folders on the way and Jellyfin. Checks are the part of requests, because nothing is broken there.</summary>
public sealed class Health(Screens screens, Settings settings, Where where, Apps apps, PlayerState player, Jellyfin jellyfin, FileLoopNudge nudge) : IHealth
{
    /// <summary>What is wrong has the same words and the same id as on the overview (web/src/slices/downloads/needs.tsx).</summary>
    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        const string places = "/settings/places", downloads = "/settings/downloads", jellyfin = "/settings/jellyfin";
        var lines = new List<HealthLine>();
        var all = await screens.Apps(cancel);
        if (all.Count == 0) lines.Add(new("no-app", HealthLevel.Attention, "No download app yet", "Connect qBittorrent or SABnzbd, so movo can hand over what it finds.", downloads, HealthGroup.Programs, "download", new("Connect one", downloads)));
        else
        {
            var way = await screens.Places(cancel);
            var faults = new[] { ("place-unfinished", way.Unfinished), ("place-finished", way.Finished) }.Where(p => p.Item2.Fault is not null).ToArray();
            foreach (var (id, place) in faults) lines.Add(new(id, HealthLevel.Broken, place.Fault!.Title, place.Fault.Text, places, HealthGroup.Files, "folder", new("Choose another folder", places)));
            if (way.Apart is { Kept: false }) lines.Add(new("places-apart", HealthLevel.Attention, "movo copies every new film", "Your folders are on one disk, but each has its own line in the Compose file. With one line for all of them a new film is there at once.", places, HealthGroup.Files, "copy", new("See how", places)));
            else if (faults.Length == 0) lines.Add(new("places", HealthLevel.Fine, "Downloads", $"{string.Join(" and ", new[] { way.Unfinished.Path, way.Finished.Path }.OfType<string>())} can be used", places, HealthGroup.Files, "arrow"));
        }

        lines.AddRange(await screens.Wrong(cancel));
        foreach (var app in all)
        {
            var id = $"app-{app.Kind.ToString().ToLowerInvariant()}";
            lines.Add(app.Answers ? new(id, HealthLevel.Fine, app.Name, $"Version {app.Version} answers", downloads, HealthGroup.Programs, "download")
                : new(id, HealthLevel.Broken, app.Trouble!, app.Refused ? $"{app.Help}." : $"{app.Help}, then test it.", downloads, HealthGroup.Programs, "download", new("Test again", Post: $"/clients/{app.Kind.ToString().ToLowerInvariant()}/test")));
        }

        var connected = (await settings.Get<SavedPlayer>(cancel)).Address is not null;
        lines.Add(!connected ? new("player", HealthLevel.Fine, "Jellyfin isn't connected", "You don't need it, because movo plays films itself.", jellyfin, HealthGroup.Programs, "play", new("Connect", jellyfin), Off: true)
            : player.Trouble is null ? new("player", HealthLevel.Fine, "Jellyfin", "Hears about new files", jellyfin, HealthGroup.Programs, "play")
            : new("player", HealthLevel.Broken, "Jellyfin doesn't answer", "movo tells it about new files when it's back. You can still watch everything in movo.", jellyfin, HealthGroup.Programs, "play", new("Open Jellyfin settings", jellyfin)));
        return lines;
    }

    public async Task Check(CancellationToken cancel = default)
    {
        var saved = await where.Apps(cancel);
        await Task.WhenAll([.. saved.All.Select(a => apps.Test(a, cancel)), jellyfin.Check(cancel)]);
        nudge.Now();
        await jellyfin.Tell(cancel);
    }
}
