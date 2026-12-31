using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>What takes the room. Everything comes from what the library knows already, so the page is there at once with thousands of titles, also on a disk that is slow or asleep.</summary>
public sealed class Storage(Db db, ILibrary library, ICatalogue catalogue, Where where, Spots spots, Twins twins, DiskNames names, TimeProvider clock)
{
    static readonly TimeSpan Lately = TimeSpan.FromDays(30);

    internal static bool IsMovie(string titleId) => !titleId.StartsWith("s-", StringComparison.Ordinal);

    public async Task<StorageView> View(CancellationToken cancel)
    {
        var (folders, places, apps, files) = (await library.Folders(cancel), await where.Places(cancel), await where.Apps(cancel), await library.Sizes(cancel: cancel));
        string? unfinished = places.Temp ? places.Unfinished : null;
        var finished = apps.All.Select(a => a.Ours).Append(places.Finished).OfType<string>().Distinct(StringComparer.Ordinal).ToArray();
        var layout = await spots.Look(folders, [unfinished, .. finished], files);
        var second = await twins.Second(files);
        var once = files.Where(f => !second.Contains(f)).Select(f => (File: f, Disk: layout.Of(f))).ToList();
        var loads = await Loads(places, apps, cancel);
        var lately = clock.GetUtcNow() - Lately;
        var at = once.Where(f => f.Disk is not null).ToLookup(f => f.Disk!, f => f.File);
        var disks = layout.Disks.Select(d =>
        {
            var here = at[d].ToList();
            var (movies, series, unnamed) = (Sum(here.Where(f => f.TitleId is { } id && IsMovie(id))), Sum(here.Where(f => f.TitleId is { } id && !IsMovie(id))), Sum(here.Where(f => f.TitleId is null)));
            var loading = loads.Where(l => ReferenceEquals(layout.Of(l.Folder), d)).Sum(l => l.Bytes);
            var fresh = here.Where(f => f.AddedAt >= lately && f.TitleId is not null).ToList();
            var name = names.Of(d.Path);
            // Where movo keeps downloads and films in one folder, it is named once, as what it is for the library
            var used = folders.Select(f => (f.Path, Use: f.Kind is TitleKind.Series ? StorageUse.Series : StorageUse.Movies, Id: (string?)f.Id)).Concat(finished.Select(p => (Path: p, Use: StorageUse.Finished, Id: (string?)null)))
                .Concat(unfinished is null ? [] : [(unfinished, StorageUse.Unfinished, null)]).DistinctBy(f => f.Path);
            return new StorageDisk(d.Path, name?.Name, name?.Kind, d.State, d.Free, d.Total, movies, series, unnamed, loading, d.Total - d.Free - movies - series - unnamed - loading is { } other ? Math.Max(0, other) : null,
                Titles(here), Sum(fresh), Titles(fresh),
                [.. used.Where(f => ReferenceEquals(layout.Of(f.Path), d)).Select(f => f.Id is null ? new StorageFolder(f.Path, f.Use, 0, loads.Where(l => l.Folder == f.Path).Sum(l => l.Bytes)) : new(f.Path, f.Use, Titles(here.Where(x => x.FolderId == f.Id)), Sum(here.Where(x => x.FolderId == f.Id))))]);
        });
        var titles = once.Where(f => f.File.TitleId is not null).Select(f => f.File).ToList();
        var qualities = titles.GroupBy(f => f.Resolution).OrderByDescending(g => g.Key ?? 0).Select(g => new StorageQuality(g.Key, Titles(g), Sum(g), Titles(g.Where(f => IsMovie(f.TitleId!))), Sum(g.Where(f => IsMovie(f.TitleId!)))));
        // The one with the most of the library first. One that isn't there right now is no less important
        return new([.. disks.OrderByDescending(d => d.Movies + d.Series + d.Unnamed).ThenBy(d => d.Path, StringComparer.Ordinal)], Titles(files), Titles(files.Where(f => f.TitleId is { } id && IsMovie(id))), Titles(files.Where(f => f.TitleId is { } id && !IsMovie(id))), Sum(titles), [.. qualities]);
    }

    static long Sum(IEnumerable<SizedFile> files) => files.Sum(f => f.Size);
    static int Titles(IEnumerable<SizedFile> files) => files.Select(f => f.TitleId).OfType<string>().Distinct().Count();

    /// <summary>What the download apps have got so far and the library doesn't have yet, and the folder it is in.</summary>
    async Task<IReadOnlyList<(string Folder, long Bytes)>> Loads(Places places, SavedApps apps, CancellationToken cancel)
    {
        var jobs = await db.Set<Job>().AsNoTracking().Where(j => j.App != null && (j.Stage == Stage.Downloading || j.Stage == Stage.Finished || j.Stage == Stage.Checking || j.Stage == Stage.Placing)).Select(j => new { j.Id, j.App, j.AppId, j.Stage, j.Direct, j.Percent, j.Size }).ToListAsync(cancel);
        // One download can have two questions, about its films and about the rest. It is there once
        return [.. jobs.GroupBy(j => (j.App, j.AppId ?? j.Id)).Select(g => g.MaxBy(j => j.Size)!).Where(j => apps.Of(j.App) is not null).Select(j =>
            (j.Stage is Stage.Downloading && j.App is AppKind.QBittorrent && places is { Temp: true, Unfinished: { } temp, TheirUnfinished: not null } && !j.Direct ? temp : apps.Of(j.App)!.Ours,
            j.Stage is Stage.Downloading ? (long)(j.Size * Math.Clamp(j.Percent, 0, 100) / 100) : j.Size))];
    }

    /// <summary>The whole library by what it takes, one part after the other.</summary>
    /// <param name="sort">size, added, oldest or name. The largest first when nobody says.</param>
    public async Task<StoragePage> Titles(TitleKind? kind, string? sort, int skip, int take, CancellationToken cancel)
    {
        var (folders, all) = (await library.Folders(cancel), await library.Sizes(cancel: cancel));
        var files = all.Where(f => f.TitleId is { } id && (kind is null || IsMovie(id) == kind is TitleKind.Movie)).ToList();
        var second = await twins.Second(files);
        var titles = files.GroupBy(f => f.TitleId!).Select(g => (Id: g.Key, Files: g.ToList())).Select(t => (t.Id, t.Files, Size: Once(t.Files, second), AddedAt: t.Files.Max(f => f.AddedAt))).ToList();
        var known = sort is "name" ? await catalogue.Known([.. titles.Select(t => t.Id)], cancel) : null;
        var order = sort switch
        {
            "name" => titles.OrderBy(t => catalogue.Order(known!.GetValueOrDefault(t.Id)?.Name ?? Called(t.Files[0], folders)), StringComparer.Ordinal),
            "added" => titles.OrderByDescending(t => t.AddedAt),
            "oldest" => titles.OrderBy(t => t.AddedAt),
            _ => titles.OrderByDescending(t => t.Size),
        };
        var page = order.ThenBy(t => t.Id, StringComparer.Ordinal).Skip(Math.Max(0, skip)).Take(Math.Clamp(take, 1, 200)).ToList();
        known ??= await catalogue.Known([.. page.Select(t => t.Id)], cancel);
        var layout = page.Count == 0 || folders.Count < 2 && page.All(t => t.Files.All(f => f.Lies is null)) ? null : await spots.Look(folders, [], [.. page.SelectMany(t => t.Files)]);
        return new([.. page.Select(t => new StorageTitle(Ref(t.Id, known, t.Files[0], folders), t.Size, t.Files.Max(f => f.Resolution), t.AddedAt, Parts(t.Files)))], titles.Count, files.Where(f => !second.Contains(f)).Sum(f => f.Size));

        IReadOnlyList<StoragePart> Parts(List<SizedFile> of)
        {
            var parts = layout is null ? [] : of.Where(f => !second.Contains(f)).GroupBy(layout.Of).Where(g => g.Key is not null).Select(g => new StoragePart(g.Key!.Path, Sum(g))).OrderByDescending(p => p.Size).ToArray();
            return parts.Length > 1 ? parts : [];
        }
    }

    /// <summary>What one title takes. When the other name of a file belongs to another title, both show what they have, and only the sum counts it once.</summary>
    static long Once(List<SizedFile> files, HashSet<SizedFile> second)
    {
        if (second.Count == 0 || !files.Exists(second.Contains)) return Sum(files);
        var first = files.Where(f => !second.Contains(f)).ToList();
        return Sum(first) + Sum(files.Where(second.Contains).DistinctBy(f => (f.Size, f.ChangedAt)).Where(f => !first.Exists(o => (o.Size, o.ChangedAt) == (f.Size, f.ChangedAt))));
    }

    internal static TitleRef Ref(string id, IReadOnlyDictionary<string, TitleBrief> known, SizedFile first, IReadOnlyList<LibraryFolder> folders) =>
        known.GetValueOrDefault(id) is { } t ? new(t.Id, t.Kind, t.Name, t.Year) : new(id, IsMovie(id) ? TitleKind.Movie : TitleKind.Series, Called(first, folders), null);

    /// <summary>A title the movie database lost is called like its folder.</summary>
    static string Called(SizedFile file, IReadOnlyList<LibraryFolder> folders)
    {
        var inside = folders.FirstOrDefault(f => f.Id == file.FolderId) is { } home ? Path.GetRelativePath(home.Path, file.Path) : Path.GetFileName(file.Path);
        return inside.Split('/', '\\') is { Length: > 1 } parts ? parts[0] : Path.GetFileNameWithoutExtension(inside);
    }
}
