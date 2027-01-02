using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>A folder of the library. Removing it here never touches the disk.</summary>
public sealed class Folder
{
    public required string Id { get; init; }
    public required string Path { get; set; }
    public TitleKind Kind { get; set; }
    /// <summary>What new titles in here get instead of what the household chose. Null for nearly every folder.</summary>
    public string? QualityId { get; set; }
    public string? Tag { get; set; }
    public DateTimeOffset AddedAt { get; init; }
    public DateTimeOffset? ReadAt { get; set; }
    public FolderState State { get; set; }
    /// <summary>How big the disk was the last time. Another size means that another disk answers, or none.</summary>
    public long? DiskSize { get; set; }
    /// <summary>How many files vanished at once, while movo waits for somebody to say that it is right.</summary>
    public int Vanished { get; set; }
}

/// <summary>New: movo has not looked it up yet. Unsure: a person has to say. Out: a person said to leave it out.</summary>
public enum FileState { New, Held, Unsure, Out }

public sealed class HeldRow
{
    public long Id { get; init; }
    public required string FolderId { get; init; }
    public required string Path { get; set; }
    /// <summary>Files that belong together and are one title: a film's own folder, a series' folder, or one file.</summary>
    public required string SetId { get; set; }
    public long Size { get; set; }
    public DateTimeOffset ChangedAt { get; set; }
    public DateTimeOffset AddedAt { get; set; }
    public FileState State { get; set; }
    public string? TitleId { get; set; }
    public required ReleaseFacts Facts { get; set; }
    public IReadOnlyList<EpisodeRef> Episodes { get; set; } = [];
    public IReadOnlyList<string> Subtitles { get; set; } = [];
    /// <summary>Where it really is, when a link leads out of its folder. It may be another disk.</summary>
    public string? Lies { get; set; }
}

/// <summary>What movo keeps ready about a title that is here, so a list of thousands doesn't have to open every file.</summary>
public sealed class HeldTitle
{
    public required string TitleId { get; init; }
    public TitleKind Kind { get; init; }
    /// <summary>From the file, for when the movie database has nothing.</summary>
    public required string Name { get; set; }
    public DateTimeOffset AddedAt { get; set; }
    /// <summary>When movo recognised it: the order in which the wall fills.</summary>
    public DateTimeOffset FoundAt { get; init; }
    public long Size { get; set; }
    public int? Resolution { get; set; }
    public int SeasonsHere { get; set; }
    public int SeasonsMissing { get; set; }
    public int EpisodesMissing { get; set; }
    /// <summary>Its files vanished from the disk, and nobody told movo to remove them.</summary>
    public DateTimeOffset? GoneAt { get; set; }
}

/// <summary>What somebody said about a set of files, or what movo would guess. It outlives the files, so a disk that was away changes nothing.</summary>
public sealed class FileSet
{
    public required string Id { get; init; }
    public required string FolderId { get; init; }
    public IReadOnlyList<string> Guesses { get; set; } = [];
    public string Read { get; set; } = "";
    /// <summary>A person decided. TitleId null means that the files are left out.</summary>
    public bool Said { get; set; }
    public string? TitleId { get; set; }
}

/// <summary>What is on the disk.</summary>
public sealed class Library(IDbContextFactory<Db> dbs, Titles titles, Tmdb tmdb, Disk disk, Bus bus, Live live, TimeProvider clock) : ILibrary
{
    public async Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<Folder>().OrderBy(f => f.AddedAt).Select(f => new LibraryFolder(f.Id, f.Path, f.Kind, f.QualityId, f.Tag) { Away = f.State == FolderState.Emptied }).ToListAsync(cancel);
    }

    public async Task<Holding?> Of(string titleId, CancellationToken cancel = default)
    {
        var rows = await Rows(titleId, cancel);
        return rows.Count == 0 ? null : new(titleId, [.. rows.Select(r => new HeldFile(r.Path, r.Size, r.Facts, r.Episodes))]);
    }

    public async Task<IReadOnlyDictionary<string, Holding>> Of(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default) => (await All(titleIds, cancel)).ToDictionary(h => h.TitleId);
    public Task<IReadOnlyList<Holding>> All(CancellationToken cancel = default) => All(null, cancel);

    async Task<IReadOnlyList<Holding>> All(IReadOnlyCollection<string>? some, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var held = db.Set<HeldRow>().AsNoTracking().Where(r => r.State == FileState.Held);
        if (some is not null) held = held.Where(r => some.Contains(r.TitleId!));
        var rows = await held.Select(r => new { r.TitleId, r.Path, r.Size, r.Facts, r.Episodes }).ToListAsync(cancel);
        return [.. rows.GroupBy(r => r.TitleId!).Select(g => new Holding(g.Key, [.. g.OrderBy(r => r.Path, StringComparer.Ordinal).Select(r => new HeldFile(r.Path, r.Size, r.Facts, r.Episodes))]))];
    }

    sealed record Raw(string TitleId, string Path, long Size, string Facts);

    public async Task<IReadOnlyList<Outline>> Outlines(CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        // The facts come as text. Only those of the largest file are taken apart, because doing that for all of them takes longer than everything else. To let the database choose takes longer too
        var rows = await db.Database.SqlQuery<Raw>($"select TitleId, Path, Size, Facts from CatalogueFiles where State = 'Held'").ToListAsync(cancel);
        return [.. rows.GroupBy(r => r.TitleId).Select(g => g.OrderBy(r => r.Path, StringComparer.Ordinal).ToArray())
            .Select(f => new Outline(f[0].TitleId, [.. f.Select(r => r.Path)], JsonSerializer.Deserialize<ReleaseFacts>(f.MaxBy(r => r.Size)!.Facts, Json.Options)!))];
    }

    sealed record Line(string? TitleId, string FolderId, string Path, long Size, long ChangedAt, long AddedAt, int? Resolution, string? Lies);

    public async Task<IReadOnlyList<SizedFile>> Sizes(IReadOnlyCollection<string>? titleIds = null, CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        // Of all the facts only one is wanted, and with 60,000 files reading the others takes longer than everything else
        var lines = db.Database.SqlQuery<Line>($"""
            select case State when 'Held' then TitleId end as TitleId, FolderId, Path, Size, ChangedAt, AddedAt, json_extract(Facts, '$.resolution') as Resolution, Lies
            from CatalogueFiles where State in ('Held', 'New', 'Unsure')
            """);
        if (titleIds is not null) lines = lines.Where(l => titleIds.Contains(l.TitleId!));
        return [.. (await lines.ToListAsync(cancel)).Select(l => new SizedFile(l.TitleId, l.FolderId, l.Path, l.Size, DateTimeOffset.FromUnixTimeMilliseconds(l.ChangedAt), DateTimeOffset.FromUnixTimeMilliseconds(l.AddedAt), l.Resolution, l.Lies))];
    }

    public void LookAgain() => Again();

    public async Task<IReadOnlyList<HeldRow>> Rows(string titleId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<HeldRow>().AsNoTracking().Where(r => r.TitleId == titleId && r.State == FileState.Held).OrderBy(r => r.Path).ToListAsync(cancel);
    }

    public async Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default)
    {
        Tmdb.Read(titleId);
        var changed = new HashSet<string> { titleId };
        await Crossing.Again(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var folders = await db.Set<Folder>().AsNoTracking().ToListAsync(cancel);
            var paths = files.Select(f => f.Path).Concat(replaced).ToList();
            // A file that was there under this path, maybe as another title, makes way
            var old = await db.Set<HeldRow>().Where(r => paths.Contains(r.Path)).ToListAsync(cancel);
            changed.UnionWith(old.Select(r => r.TitleId).OfType<string>());
            db.RemoveRange(old.Where(o => files.All(f => f.Path != o.Path)));
            foreach (var f in files)
            {
                var folder = folders.Where(x => Disk.Inside(f.Path, x.Path)).MaxBy(x => x.Path.Length) ?? throw new Problem("folder", "These files aren't in a folder of the library.");
                var row = old.FirstOrDefault(o => o.Path == f.Path);
                if (row is null) db.Add(row = new() { FolderId = folder.Id, Path = f.Path, SetId = "", Facts = f.Facts, AddedAt = clock.GetUtcNow() });
                (row.SetId, row.State, row.TitleId, row.Facts, row.Episodes) = (Sets.Id(folder, f.Path, own: true), FileState.Held, titleId, f.Facts, f.Episodes);
                (row.Size, row.ChangedAt) = File.Exists(f.Path) ? Disc.Measure(new FileInfo(f.Path))!.Value : (f.Size, clock.GetUtcNow());
            }

            await db.SaveChangesAsync(cancel);
        });

        await Count(changed, cancel, onPurpose: true);
    }

    readonly SemaphoreSlim counting = new(1);

    /// <summary>Works out again what is here of these titles and what is missing, and says that the library changed. Call it after every change to the files.</summary>
    /// <param name="onPurpose">Somebody took the files away through movo, so a title without files is simply not here any more.</param>
    /// <param name="say">False leaves the telling to the caller. The answer says whether there is anything to tell.</param>
    public async Task<bool> Count(IReadOnlyCollection<string> titleIds, CancellationToken cancel, bool onPurpose = false, bool say = true)
    {
        if (titleIds.Count == 0) return false;
        var now = clock.GetUtcNow();
        await using var db = await dbs.CreateDbContextAsync(cancel);
        // TMDB can take its time, so it is asked before anybody has to wait for this count
        var about = new Dictionary<string, Full>();
        foreach (var id in await db.Set<HeldRow>().Where(r => r.State == FileState.Held && titleIds.Contains(r.TitleId!)).Select(r => r.TitleId!).Distinct().ToListAsync(cancel))
            if (Tmdb.Read(id).Kind is TitleKind.Series)
                try { about[id] = (await tmdb.About(id, cancel)).Value; }
                catch (Problem) { /* The numbers stay as they were until TMDB answers */ }
        var known = await titles.Known(titleIds, cancel);

        // Filing, a look at the disk and a person can count the same title at the same moment. The last one has to count what is there then
        await counting.WaitAsync(cancel);
        bool different;
        try
        {
            var rows = (await db.Set<HeldRow>().AsNoTracking().Where(r => r.State == FileState.Held && titleIds.Contains(r.TitleId!)).ToListAsync(cancel)).ToLookup(r => r.TitleId!);
            var held = await db.Set<HeldTitle>().Where(t => titleIds.Contains(t.TitleId)).ToDictionaryAsync(t => t.TitleId, cancel);
            foreach (var id in titleIds)
            {
                var files = rows[id].ToList();
                var title = held.GetValueOrDefault(id);
                if (files.Count == 0)
                {
                    if (title is null) continue;
                    if (onPurpose) db.Remove(title);
                    else (title.GoneAt, title.Size, title.SeasonsHere) = (title.GoneAt ?? now, 0, 0);
                    continue;
                }

                var kind = Tmdb.Read(id).Kind;
                if (title is null) db.Add(title = new() { TitleId = id, Kind = kind, Name = "", AddedAt = files.Min(f => f.AddedAt), FoundAt = now });
                title.Name = known.GetValueOrDefault(id)?.Name ?? files[0].Facts.Title ?? Disc.Stem(files[0].Path);
                title.GoneAt = null;
                title.Size = files.Sum(f => f.Size);
                title.Resolution = files.Max(f => f.Facts.Resolution);
                if (kind is TitleKind.Movie) continue;

                var here = files.SelectMany(f => f.Episodes).Where(e => e.Season > 0).ToHashSet();
                title.SeasonsHere = here.Select(e => e.Season).Distinct().Count();
                if (!about.TryGetValue(id, out var full)) continue;
                var missing = Titles.Seasons(full).Where(s => s.SeasonNumber > 0).Select(s => (s.SeasonNumber, Gone: Enumerable.Range(1, Out(full, s, now)).Count(n => !here.Contains(new(s.SeasonNumber, n))))).Where(s => s.Gone > 0).ToList();
                title.EpisodesMissing = missing.Sum(s => s.Gone);
                title.SeasonsMissing = missing.Count(s => here.All(e => e.Season != s.SeasonNumber));
                // A season with a hole in it isn't here yet
                title.SeasonsHere -= missing.Count - title.SeasonsMissing;
            }

            different = await db.SaveChangesAsync(cancel) > 0;
        }
        finally { counting.Release(); }

        if (!say) return different;
        await bus.Say(new LibraryChanged([.. titleIds]), cancel);
        await live.Changed("library", "titles");
        return different;
    }

    /// <summary>How many episodes of a season are out, from the page of the series alone.</summary>
    public static int Out(Full f, SeasonPart season, DateTimeOffset now)
    {
        if (f.LastEpisodeToAir is { } last && last.SeasonNumber > 0) return season.SeasonNumber < last.SeasonNumber ? season.EpisodeCount : season.SeasonNumber == last.SeasonNumber ? Math.Min(last.EpisodeNumber, season.EpisodeCount) : 0;
        return Dates.Of(season.AirDate) is { } day && day <= DateOnly.FromDateTime(now.UtcDateTime) ? season.EpisodeCount : 0;
    }

    public async Task<Removal> Remove(string titleId, Shown shown, CancellationToken cancel = default)
    {
        Tmdb.Read(titleId);
        using var mine = await Grab(titleId, Patience, cancel);
        var rows = await Rows(titleId, cancel);
        if (mine is null) return new(0, [.. rows.Select(r => new KeptFile(Disc.Shown(r.Path), "movo is putting new files of this title in place. Try again when that is done."))]);
        if (new Shown(rows.Count, rows.Sum(r => r.Size)) != shown) throw Changed();

        // From here on it ends what it began, also when the browser that asked is closed
        var folders = (await Folders(cancel)).ToDictionary(f => f.Id, f => f.Path);
        var (free, again, kept) = (0L, false, new List<KeptFile>());
        await using var db = await dbs.CreateDbContextAsync(cancel);
        foreach (var row in rows)
        {
            var done = await Task.Run(() => new Removing(disk, [.. folders.Values]).Take(folders.GetValueOrDefault(row.FolderId, ""), row), CancellationToken.None);
            (free, again) = (free + done.Free, again || done.Again);
            if (done.Why is not null) kept.Add(new(Disc.Shown(row.Path), done.Why));
            else await db.Set<HeldRow>().Where(r => r.Id == row.Id).ExecuteDeleteAsync(CancellationToken.None);
        }

        if (kept.Count < rows.Count) await Count([titleId], CancellationToken.None, onPurpose: true);
        if (again) Again();
        return new(free, kept);
    }

    public static Problem Changed() => new("changed", "This changed since you looked. Look again before you delete.", status: 409);

    public async Task<IReadOnlyDictionary<string, long>> Frees(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var rows = await db.Set<HeldRow>().AsNoTracking().Where(r => r.State == FileState.Held && titleIds.Contains(r.TitleId!)).ToListAsync(cancel);
        return await Task.Run(() => rows.GroupBy(r => r.TitleId!).ToDictionary(g => g.Key, g => Free([.. g])), cancel);

        long Free(List<HeldRow> of)
        {
            try { return disk.Frees(of.SelectMany(Removing.Files)); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return 0; }
        }
    }

    // ---------- One at a time for each title ----------

    readonly ConcurrentDictionary<string, SemaphoreSlim> turns = new();

    /// <summary>How long a deletion waits for new files that are put in place right now.</summary>
    public TimeSpan Patience { get; set; } = TimeSpan.FromSeconds(5);

    /// <summary>Look at the disk again. The scan fills this in.</summary>
    public Action Again { get; set; } = () => { };

    public async Task<IDisposable> Hold(string titleId, CancellationToken cancel = default) => (await Grab(titleId, Timeout.InfiniteTimeSpan, cancel))!;

    async Task<IDisposable?> Grab(string titleId, TimeSpan most, CancellationToken cancel)
    {
        var turn = turns.GetOrAdd(titleId, _ => new(1));
        return await turn.WaitAsync(most, cancel) ? new Turn(turn) : null;
    }

    sealed class Turn(SemaphoreSlim one) : IDisposable
    {
        int over;
        public void Dispose() { if (Interlocked.Exchange(ref over, 1) == 0) one.Release(); }
    }

    /// <summary>A saved file that never was a film or an episode.</summary>
    public sealed record Wrong(long Id, string FolderId, string SetId, string? TitleId);

    /// <summary>
    /// Forgets files that never were a film, with everything movo made up from them: titles, questions and guesses. A title that also has a real file keeps it.
    /// The titles go first, so nobody sees them any longer, and when movo is stopped in the middle the files are still there to tell it the rest. Everything goes in
    /// small steps, because only one can write to the database at a time. Returns the titles it was about, and the sets that also hold real files.
    /// </summary>
    public async Task<(IReadOnlyList<string> Titles, IReadOnlyList<string> Shared)> Never(IReadOnlyCollection<Wrong> wrong, CancellationToken cancel)
    {
        var ids = wrong.Select(w => w.Id).ToHashSet();
        var titles = wrong.Select(w => w.TitleId).OfType<string>().Distinct().ToList();
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await counting.WaitAsync(cancel);
        try
        {
            foreach (var some in titles.Chunk(500))
            {
                var real = (await db.Set<HeldRow>().Where(r => r.State == FileState.Held && some.Contains(r.TitleId!)).Select(r => new { r.Id, r.TitleId }).ToListAsync(cancel)).Where(r => !ids.Contains(r.Id)).Select(r => r.TitleId!).ToHashSet();
                var invented = some.Where(t => !real.Contains(t)).ToList();
                await db.Set<HeldTitle>().Where(t => invented.Contains(t.TitleId)).ExecuteDeleteAsync(cancel);
            }

            // Such files come and go while somebody works on them, and what they were taken for stayed behind as "its files vanished". Nothing says any more which file a
            // title had. In a folder that holds mostly such files it was one of them, unless its name spoke of a resolution
            foreach (var here in wrong.GroupBy(w => w.FolderId))
                if (await db.Set<HeldRow>().CountAsync(r => r.FolderId == here.Key, cancel) < here.Count() * 2 && await db.Set<Folder>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == here.Key, cancel) is { } folder)
                    await db.Set<HeldTitle>().Where(t => t.GoneAt != null && t.Resolution == null && t.Kind == folder.Kind && t.FoundAt >= folder.AddedAt).ExecuteDeleteAsync(cancel);
        }
        finally { counting.Release(); }

        await live.Changed("library", "titles");
        if (wrong.Count >= 100) await tmdb.ForgetSearches(cancel);

        foreach (var some in ids.Chunk(1000))
        {
            await db.Set<HeldRow>().Where(r => some.Contains(r.Id)).ExecuteDeleteAsync(cancel);
            await Breathe();
        }

        var shared = new List<string>();
        foreach (var some in wrong.Select(w => w.SetId).Distinct().Chunk(1000))
        {
            shared.AddRange(await db.Set<HeldRow>().Where(r => some.Contains(r.SetId)).Select(r => r.SetId).Distinct().ToListAsync(cancel));
            await db.Set<FileSet>().Where(s => some.Contains(s.Id) && !db.Set<HeldRow>().Any(r => r.SetId == s.Id)).ExecuteDeleteAsync(cancel);
            await Breathe();
        }

        foreach (var some in titles.Chunk(200)) await Count(some, cancel, onPurpose: true, say: false);
        return (titles, shared);

        // Whoever waits for the database asks for it again and again, and has to find it free sometimes
        Task Breathe() => ids.Count > 1000 ? Task.Delay(10, cancel) : Task.CompletedTask;
    }

    /// <summary>A title whose files vanished doesn't have to be shown any more.</summary>
    public async Task Forget(string titleId, CancellationToken cancel)
    {
        await counting.WaitAsync(cancel);
        try
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            await db.Set<HeldTitle>().Where(t => t.TitleId == titleId && t.GoneAt != null).ExecuteDeleteAsync(cancel);
        }
        finally { counting.Release(); }

        await live.Changed("library", "titles");
    }
}

/// <summary>Filing, the scan and people change the same files. Whoever comes second looks again, and decides with what is there then.</summary>
static class Crossing
{
    public static Task Again(Func<Task> work) => Again(async () => { await work(); return true; });

    public static async Task<T> Again<T>(Func<Task<T>> work)
    {
        for (var tries = 1; ; tries++)
            try { return await work(); }
            catch (DbUpdateException e) when (tries < 10 && (e is DbUpdateConcurrencyException || e.InnerException is SqliteException { SqliteErrorCode: 19 })) { }
    }
}
