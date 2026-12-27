using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

sealed class Health(Tmdb tmdb, IDbContextFactory<Db> dbs, Disk disk, Scan scan, Bus bus, Live live) : IHealth
{
    /// <summary>Below this a few titles fill the disk, and below the second one even one may not fit.</summary>
    const long Low = 100_000_000_000, Last = 30_000_000_000;

    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        const string page = "/settings/tmdb", folders = "/settings/folders";
        var open = new HealthAct("Open folders", folders);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var all = await db.Set<Folder>().AsNoTracking().OrderBy(f => f.AddedAt).ToListAsync(cancel);
        var lines = all.Select(f => f.State is FolderState.Fine or FolderState.Waiting or FolderState.Reading
            ? new HealthLine($"folder-{f.Id}", HealthLevel.Fine, f.Path, "movo can read it and add to it", folders, HealthGroup.Files, "folder")
            : new($"folder-{f.Id}", f.State is FolderState.NoWrite ? HealthLevel.Attention : HealthLevel.Broken, f.Path, f.State is FolderState.NoWrite ? $"movo can't add files here. Check who owns the folder. {Disk.Give(f.Path)}".Trim() : Words.Of(f)!, folders, HealthGroup.Files, "folder", open)).ToList();
        if (all.Count == 0) lines.Add(new("folders", HealthLevel.Attention, "No folders yet", "movo needs to know where your movies and series are.", folders, HealthGroup.Files, "folder", open));
        // In trouble the page draws the overview's line of this id, with its button
        else if ((await Task.WhenAll(all.Where(f => f.State is not FolderState.Gone).Select(f => Free(f.Path, cancel)))).Min() is { } free)
            lines.Add(free >= Low ? new("space", HealthLevel.Fine, $"{Words.Size(free)} free", "Room for new titles", folders, HealthGroup.Files, "disk")
                : new("space", free < Last ? HealthLevel.Broken : HealthLevel.Attention, $"{Words.Size(free)} left for movies and series", "Enough for a title or two. After that, downloads wait.", folders, HealthGroup.Files, "disk"));

        HealthLine Tmdb(HealthLevel level, string title, string text, HealthAct? act) => new("tmdb", level, title, text, page, HealthGroup.Finding, "film", act);
        if (await tmdb.Key(cancel) is null) lines.Add(Tmdb(HealthLevel.Broken, "No key for the movie database", "movo can't find titles or posters without it.", new("Add a key", page)));
        else if (tmdb.State is CatalogueState.Refused) lines.Add(Tmdb(HealthLevel.Broken, "The movie database doesn't accept the key", "movo shows what it already knows, and can't look up anything new.", new("Change the key", page)));
        else if (tmdb.State is CatalogueState.Away) lines.Add(Tmdb(HealthLevel.Attention, "The movie database doesn't answer", "movo shows what it already knows and keeps trying. Check that this server reaches the internet.", null));
        return lines;
    }

    /// <summary>A disk that doesn't answer has nothing to say about its room.</summary>
    async Task<long?> Free(string path, CancellationToken cancel)
    {
        try { return (await Task.Run(() => disk.Room(path), cancel).WaitAsync(TimeSpan.FromSeconds(2), cancel))?.Free; }
        catch (TimeoutException) { return null; }
    }

    public Task Check(CancellationToken cancel = default) => Task.WhenAll(tmdb.Try(cancel), Folders(cancel));

    async Task Folders(CancellationToken cancel)
    {
        var (trouble, back) = await Crossing.Again(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var all = await db.Set<Folder>().Where(f => f.State != FolderState.Waiting).ToListAsync(cancel);
            var was = all.ConvertAll(f => f.State);
            // Whether files vanished is for the scan to say
            await Task.WhenAll(all.Where(f => f.State != FolderState.Emptied).Select(async f => f.State = await State(f.Path, cancel)));
            await db.SaveChangesAsync(cancel);
            return (was.Any(s => s != FolderState.Fine), all.Zip(was).Any(f => Scan.Back(f.Second, f.First.State)));
        });
        await live.Changed("library");
        if (back) await bus.Say(new Reachable(ReachableKind.Folder), cancel);
        if (trouble) scan.Ask();
    }

    /// <summary>A network disk that went away can hold every question about it for minutes.</summary>
    async Task<FolderState> State(string path, CancellationToken cancel)
    {
        try { return await Task.Run(() => disk.State(path), cancel).WaitAsync(TimeSpan.FromSeconds(5), cancel); }
        catch (TimeoutException) { return FolderState.Gone; }
    }
}

static class Words
{
    /// <summary>The way the web shows it: "7.2 GB", "16 GB", "2.1 TB".</summary>
    public static string Size(long bytes) => (bytes / 1e9) switch { >= 1000 and var n => $"{n / 1000:0.0} TB", < .095 and var n => $"{Math.Max(1, Math.Round(n * 1000))} MB", < 10 and var n => $"{n:0.0} GB", var n => $"{Math.Round(n)} GB" };

    public static string? Of(Folder f) => f.State switch
    {
        FolderState.Gone => "This folder isn't there right now. Is the disk connected? Your library stays as it was.",
        FolderState.Emptied => $"{f.Vanished} files vanished at once. movo keeps them in the library until you say that they are really gone.",
        FolderState.NoRead => $"movo isn't allowed to look in here. {Right(f.Path, "read it")}",
        FolderState.NoWrite => $"movo can read this folder, but not put anything into it. {Right(f.Path, "write there")}",
        _ => null,
    };

    static string Right(string path, string what) => $"Give {Disk.Me()} the right to {what}.{(path.Length > 0 && Disk.Give(path) is { } run ? $" {run}" : "")}";

    /// <summary>What couldn't be deleted. Files with the same reason are named together.</summary>
    public static string Of(IReadOnlyList<KeptFile> kept, int files) => files == 1 ? kept[0].Why
        : $"{kept.Count} of {files} files {(kept.Count == 1 ? "is" : "are")} still there. {string.Join(' ', kept.GroupBy(k => k.Why).Select(g => $"{Path.GetFileName(g.First().Path)}{(g.Count() == 1 ? "" : $" and {g.Count() - 1} more")}: {g.Key}"))}";

    public static string? Of(FolderState state, string path) => state is FolderState.Fine ? null : Of(new Folder { Id = "", Path = path, State = state });
}
