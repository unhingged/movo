using System.Collections.Concurrent;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>Where downloads go. Unfinished is movo's name for the temporary folder, TheirUnfinished the download app's. Without a name of its own the app can't see it, and nothing is sent there.</summary>
public sealed class Places
{
    public bool Temp { get; set; }
    public string? Unfinished { get; set; }
    public string? TheirUnfinished { get; set; }

    /// <summary>The finished folder somebody chose before qBittorrent was connected. movo asks for it first when it comes.</summary>
    public string? Finished { get; set; }

    /// <summary>The folders are on one disk and have lines of their own in the compose file, and whoever runs movo keeps it that way.</summary>
    public bool Apart { get; set; }

    /// <summary>When the temporary folder is full, a download goes straight to the finished folder.</summary>
    public bool SkipFull { get; set; }
    public AfterDownload After { get; set; }

    /// <summary>The temporary folder SABnzbd gets as soon as its queue is empty, by its own name.</summary>
    public string? UsenetSoon { get; set; }
    public string? UsenetSoonOurs { get; set; }
}

/// <summary>Upper: when two rules fit, the upper one wins and movo doesn't ask. Order has the ids of the folders with a rule.</summary>
public sealed class TagRules
{
    public bool UpperWins { get; set; }
    public CheckWhen Ask { get; set; }
    public List<string> Order { get; set; } = [];
}

/// <summary>Everything is paused, from the small menu next to the clock.</summary>
public sealed class Stillness
{
    public bool On { get; set; }
}

/// <summary>Finds out which folder is which: the app's names and movo's, and the library folder a download belongs in.</summary>
public sealed class Where(Settings settings, ILibrary library, Apps apps, DiskNames disks, IServiceScopeFactory scopes)
{
    /// <summary>movo's name for a folder an app named. Null when movo has no way to know.</summary>
    public static string? Ours(SavedApp app, Places places, string theirs)
    {
        IEnumerable<(string Theirs, string Ours)> same = [(app.Theirs, app.Ours), .. app.Before.Select(b => (b.Theirs, b.Ours)), .. places is { TheirUnfinished: { } a, Unfinished: { } b } && app.Kind is AppKind.QBittorrent ? [(a, b)] : Array.Empty<(string, string)>()];
        foreach (var (there, here) in same.OrderByDescending(s => s.Theirs.Length))
            if (Theirs.Below(theirs, there) is { } inside)
                return inside.Length == 0 ? here : Contents.Within(here, inside);
        return Path.IsPathFullyQualified(theirs) && Directory.Exists(theirs) ? theirs : null;
    }

    /// <summary>Whether something lies in a finished folder itself, and not behind ".." or a link.</summary>
    public static bool InFinished(SavedApps saved, string path) =>
        Path.IsPathFullyQualified(path) && !path.Split('/', '\\').Contains("..") && saved.All.Any(a => Disk.Inside(path, a.Ours) && Contents.Within(a.Ours, Path.GetRelativePath(a.Ours, path)) is not null);

    /// <summary>The app's name for a folder of movo's, as far as the folders they share tell. Without that, the same name.</summary>
    public static IReadOnlyList<string> TheirNames(SavedApp app, string ours)
    {
        var names = new List<string>();
        // /media/downloads is /downloads there, so /media/unfinished may be /unfinished
        for (var (here, there) = (Path.TrimEndingDirectorySeparator(app.Ours), app.Theirs.TrimEnd('/', '\\')); ;)
        {
            if (Disk.Inside(ours, here)) names.Add(Path.GetRelativePath(here, ours) is "." ? there : Theirs.Join(there, Path.GetRelativePath(here, ours)));
            if (Path.GetDirectoryName(here) is not { Length: > 0 } up || !Path.GetFileName(here).Equals(Theirs.Name(there), StringComparison.OrdinalIgnoreCase)) break;
            var cut = there.Length - Theirs.Name(there).Length;
            (here, there) = (up, there[..cut].TrimEnd('/', '\\'));
            if (there.Length == 0) there = "/";
        }

        names.Add(ours);
        return [.. names.Distinct().Take(4)];
    }

    public Task<SavedApps> Apps(CancellationToken cancel = default) => settings.Get<SavedApps>(cancel);
    public Task<Places> Places(CancellationToken cancel = default) => settings.Get<Places>(cancel);

    /// <summary>The library folders, those with a rule first and in the order the owner gave them.</summary>
    public async Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default)
    {
        var order = (await settings.Get<TagRules>(cancel)).Order;
        // A folder that was a rule before doesn't become the one for everything else
        return [.. (await library.Folders(cancel)).OrderBy(f => f.Tag is null).ThenBy(f => order.IndexOf(f.Id) is var i && f.Tag is null ? i : i < 0 ? int.MaxValue : i)];
    }

    /// <summary>The folders with a rule that fits these tags, the upper one first.</summary>
    public static IReadOnlyList<LibraryFolder> Wanting(IReadOnlyList<LibraryFolder> folders, TitleKind kind, IReadOnlyList<string> tags) => [.. folders.Where(f => f.Kind == kind && f.Tag is { } tag && tags.Contains(tag))];

    /// <summary>The folder for these tags: a rule, or the ordinary folder of its kind. Null when there is none for this kind.</summary>
    public static LibraryFolder? For(IReadOnlyList<LibraryFolder> folders, TitleKind kind, IReadOnlyList<string> tags) => Wanting(folders, kind, tags).FirstOrDefault() ?? folders.FirstOrDefault(f => f.Kind == kind && f.Tag is null);

    /// <summary>
    /// The folder a title goes into as far as that is sure without a release. One that waits for a 4K release or for a language can still take it, but then its quality was
    /// chosen already. That is why such a folder has none.
    /// </summary>
    public static LibraryFolder? Before(IReadOnlyList<LibraryFolder> folders, TitleKind kind, IReadOnlyList<string> tags, string? chosen) =>
        folders.FirstOrDefault(f => f.Id == chosen && f.Kind == kind) is { } own ? LibraryFolder.Sure(own.Tag) ? own : own with { QualityId = null } : For([.. folders.Where(f => LibraryFolder.Sure(f.Tag))], kind, tags);

    /// <summary>
    /// Link, copy or move. With a rule of the site to share for a while, moving would break the rule, so movo links or copies and cleans up when the time is over.
    /// </summary>
    public static How How(AfterDownload after, Job job, string from, string to)
    {
        if (job.App is AppKind.Sabnzbd) return Downloads.How.Move;
        if (after is AfterDownload.Move && job.App is not null && job.ShareRatio is null && job.ShareMinutes is null) return Downloads.How.Move;
        return after is not AfterDownload.Copy && Disk.CanLink(from, to) ? Downloads.How.Link : Downloads.How.Copy;
    }

    public async Task<Room> RoomFor(TitleKind kind, long size, CancellationToken cancel)
    {
        var app = (await Apps(cancel)).All.FirstOrDefault();
        var folder = For(await Folders(cancel), kind, [])?.Path;
        var tight = new[] { app?.Ours, folder }.OfType<string>().Select(p => (Path: p, Free: Disk.Free(p))).OrderBy(p => p.Free ?? long.MaxValue).FirstOrDefault();
        // The folder it ends up in, or the one that is too full for it
        return tight.Free < size ? new(tight.Path, tight.Free, false) : new(folder ?? tight.Path ?? "", folder is null ? tight.Free : Disk.Free(folder), true);
    }

    /// <summary>Where finished downloads go. Chosen: false when nobody chose it yet, so it's only what movo would take.</summary>
    public async Task<(string? Path, bool Chosen)> Finished(CancellationToken cancel)
    {
        var saved = await Apps(cancel);
        if ((saved.Of(AppKind.QBittorrent) ?? saved.All.FirstOrDefault())?.Ours is { } ours) return (ours, true);
        if ((await Places(cancel)).Finished is { } wish) return (wish, true);
        var shelves = await library.Folders(cancel);
        var near = Path.GetDirectoryName(shelves.FirstOrDefault()?.Path) ?? disks.All().Where(d => d.Path.Length > 1 && d.Kind != "SSD").Select(d => d.Path).FirstOrDefault();
        if (near is not { Length: > 1 }) return (null, false);
        var path = Path.Combine(near, "downloads");
        try { path = Directory.EnumerateDirectories(near).FirstOrDefault(d => Path.GetFileName(d).Equals("downloads", StringComparison.OrdinalIgnoreCase)) ?? path; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return shelves.Any(l => Disk.Inside(path, l.Path)) ? (null, false) : (path, false);
    }

    /// <summary>What movo would take, without trying it: nobody has chosen it yet, so movo writes nothing there.</summary>
    public PlaceView Glance(string? path) => path is null ? new(null, false, null, null, null, null, null) : new(path, Directory.Exists(path), Disk.Free(path), Disk.Total(path), disks.Of(path)?.Name, disks.Of(path)?.Kind, null);

    // ---------- What is wrong with a folder ----------

    /// <summary>A folder as the pages show it. What: "unfinished" or "finished" for one on the way of a download, and null for any other.</summary>
    public async Task<PlaceView> Look(string? path, string? what, CancellationToken cancel)
    {
        if (string.IsNullOrWhiteSpace(path) || !Path.IsPathFullyQualified(path)) return new(null, false, null, null, null, null, null);
        path = path == Path.GetPathRoot(path) ? path : Path.TrimEndingDirectorySeparator(path);
        var (disk, there) = (disks.Of(path), Directory.Exists(path));
        var why = Disk.WhyNot(path);
        // One that movo would make is as good as the folder it goes into. One in use was there before: its disk is gone, and only the empty place for it is left
        var fresh = !there && !(what is not null && await OnTheWay(path, cancel)) && Path.GetDirectoryName(path) is { } up && Disk.WhyNot(up) is null;
        var name = await NameOf(path, disk, there, cancel);
        return new(path, there, Disk.Free(there ? path : fresh ? Path.GetDirectoryName(path) : null), Disk.Total(there ? path : fresh ? Path.GetDirectoryName(path) : null), name, disk?.Kind, await Fault(path, what, name, fresh && what is not null ? null : why, cancel));
    }

    async Task<string?> NameOf(string path, DiskAt? disk, bool there, CancellationToken cancel)
    {
        var memory = await settings.Get<DiskMemory>(cancel);
        if (!there && !(disk is { Path.Length: > 1 } && !Directory.Exists(disk.Path))) return memory.Names.GetValueOrDefault(path) ?? disk?.Name;
        if (!there || disk?.Name is not { } name || memory.Names.GetValueOrDefault(path) == name || !await OnTheWay(path, cancel)) return disk?.Name;
        Remember(path, name);
        return name;
    }

    static readonly ConcurrentDictionary<string, bool> remembering = new();

    /// <summary>Somebody only looks at this page, so they don't wait until it is saved. When that doesn't work, the next look tries again.</summary>
    void Remember(string path, string name)
    {
        if (!remembering.TryAdd(path, true)) return;
        Movo.Turns.Apart(async () =>
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var (db, all) = (scope.ServiceProvider.GetRequiredService<Db>(), scope.ServiceProvider.GetRequiredService<Settings>());
                await db.InTurn(async () =>
                {
                    var memory = await all.Get<DiskMemory>();
                    memory.Names[path] = name;
                    await all.Save(memory);
                }, default);
            }
            catch (Exception e) when (e.Busy() || e is ObjectDisposedException) { }
            finally { remembering.TryRemove(path, out _); }
        });
    }

    async Task<bool> OnTheWay(string path, CancellationToken cancel) => await Places(cancel) is var p && (p.Temp && p.Unfinished == path || p.Finished == path) || (await Apps(cancel)).All.Any(a => a.Ours == path);

    async Task<Fault?> Fault(string path, string? what, string? disk, string? why, CancellationToken cancel)
    {
        if (why == "gone") return new("gone", $"{(disk is null or "This Mac" ? "The folder" : disk)} isn't there", $"movo can't find {path}. Connect the disk again, or choose another folder. Until then new downloads wait.");
        if (why == "locked") return new("locked", "movo can't add files here", "The folder belongs to another user on the server. Choose another one.");
        if (what is null) return null;
        if ((await library.Folders(cancel)).FirstOrDefault(f => Disk.Inside(path, f.Path)) is { } inside)
            return new("inside", what == "unfinished" ? "Half-finished films land in your library" : "Downloads land inside your library", $"{path} is inside {inside.Path}, so Jellyfin would show {(what == "unfinished" ? "films that are only half there" : "everything twice")}.");
        var (saved, places) = (await Apps(cancel), await Places(cancel));
        if (what == "unfinished" && (await Finished(cancel)).Path is { } done && Disk.SameFolder(path, done)) return new("same", "Complete downloads go here", "Choose another folder, so half-finished films stay apart from complete ones.");
        if (what == "finished" && places is { Temp: true, Unfinished: { } u } && Disk.SameFolder(path, u)) return new("same", "Films wait here while they download", "Choose another folder, so half-finished films stay apart from complete ones.");
        if (what == "unfinished" && places is { Temp: true, TheirUnfinished: null } && places.Unfinished == path && saved.Of(AppKind.QBittorrent) is not null) return new("blind", "qBittorrent can't see this folder", $"movo finds {path}, qBittorrent doesn't.{(Reach.InDocker ? " Its container needs the same folder in the compose file." : "")} Until then films download straight to {(await Finished(cancel)).Path ?? "its own folder"}.");
        return null;
    }

    /// <summary>
    /// A folder of its own for unfinished downloads. On a fast disk, when there is one and the app has it too, because downloading writes in many small pieces.
    /// Otherwise next to the finished one, and inside it for a container that only knows "/downloads" and can't see what lies next to it.
    /// </summary>
    public async Task<string?> Suggest(SavedApp? app, string name, CancellationToken cancel)
    {
        if ((app?.Ours ?? (await Finished(cancel)).Path) is not { } done) return null;
        var shelves = await library.Folders(cancel);
        bool Fine(string path) => !shelves.Any(l => Disk.Inside(path, l.Path)) && !Disk.SameFolder(path, done);
        foreach (var fast in disks.All().Where(d => d is { Kind: "SSD", Path.Length: > 1 } && !Disk.Inside(done, d.Path) && Disk.WhyNot(d.Path) is null).Select(d => d.Path))
            if (Fine(Path.Combine(fast, name)) && (app is null || await Has(app, fast, cancel))) return Path.Combine(fast, name);
        if (Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(done)) is not { Length: > 1 } up) return null;
        var alone = app is not null && app.Theirs != app.Ours && app.Theirs.Trim('/').IndexOf('/') < 0;
        var there = Path.Combine(!alone && (app is null || Disk.WhyNot(up) is null) ? up : done, name);
        return Fine(there) ? there : null;
    }

    async Task<bool> Has(SavedApp app, string folder, CancellationToken cancel)
    {
        try { var open = await apps.Open(app, cancel); return await apps.Try(app, () => open.Has(folder, cancel)) == true; }
        catch (Problem) { return false; }
    }
}
