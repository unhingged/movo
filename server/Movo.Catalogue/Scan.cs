using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>Which files belong together. What somebody says about one of them is true for all.</summary>
public static class Sets
{
    public static string Id(Folder folder, string path, bool own) => Ids.Hash($"{folder.Id}/{Place(folder, path, own)}")[..20];

    /// <summary>The folders between the library folder and the file.</summary>
    public static string[] Folders(Folder folder, string path) => Path.GetDirectoryName(Path.GetRelativePath(folder.Path, Disc.Shown(path))) is { Length: > 0 } between ? between.Split(Path.DirectorySeparatorChar) : [];

    /// <param name="own">A film that has its folder for itself. The folder's name counts then, and is often the better one.</param>
    static string Place(Folder folder, string path, bool own)
    {
        var folders = Folders(folder, path);
        if (folder.Kind is TitleKind.Movie) return own && folders.Length > 0 && !Disc.Is(path) ? string.Join('/', folders) : Path.GetRelativePath(folder.Path, Disc.Shown(path));
        var last = Array.FindLastIndex(folders, f => !Names.IsOnlySeason(f));
        return last >= 0 ? string.Join('/', folders[..(last + 1)]) : Titles.Fold(Names.Title(Disc.Stem(path), folder.Kind, _ => Nothing, 9998)?.Name ?? Path.GetFileName(path));
    }

    public static readonly ReleaseFacts Nothing = new(null, null, null, null, null, false, false, null, [], [], [], null, false);
}

/// <summary>
/// Keeps the library the same as the disk. First every folder is read: only names, sizes and dates, and nothing is ever changed there. Then each new
/// file gets its title. What is found is saved at once, so after a restart movo goes on where it was. A disk that isn't there empties nothing.
/// </summary>
public sealed class Scan(IDbContextFactory<Db> dbs, IServiceScopeFactory scopes, Disk disk, Tmdb tmdb, Titles titles, Library library, Art art, Bus bus, Live live, TimeProvider clock, ILogger<Scan> log)
{
    const int AtOnce = 12;
    /// <summary>In Folder.Vanished: somebody said that the files are really gone.</summary>
    public const int ReallyGone = -1;
    readonly SemaphoreSlim one = new(1);
    readonly HashSet<string> touched = [];
    readonly Queue<string> older = new();
    DateTimeOffset said, freshened;
    volatile bool asked;
    CancellationTokenSource stale = new();

    public bool Running { get; private set; }
    /// <summary>What movo is reading right now, for the screen.</summary>
    public string? Reading { get; private set; }
    public string? FolderId { get; private set; }
    /// <summary>Why some files still have no title, in words for a person.</summary>
    public string? Problem { get; private set; }
    /// <summary>The loop fills this in.</summary>
    public Action Soon { get; set; } = () => { };

    /// <summary>Look at the disk again now.</summary>
    public void Ask()
    {
        asked = true;
        Soon();
    }

    /// <summary>A backup took the place of the database. What this round knows is about the old one, so it stops, and movo reads the disk from the start.</summary>
    public async Task Restart(CancellationToken cancel)
    {
        await stale.CancelAsync();
        await one.WaitAsync(cancel);
        try
        {
            touched.Clear();
            older.Clear();
            (said, freshened, Problem, stale) = (default, default, null, new());
        }
        finally { one.Release(); }

        Ask();
    }

    public async Task Round(CancellationToken stopping)
    {
        await one.WaitAsync(stopping);
        var old = stale.Token;
        using var either = CancellationTokenSource.CreateLinkedTokenSource(stopping, old);
        var cancel = either.Token;
        try
        {
            Running = true;
            asked = false;
            if (!tmdb.Heard) await tmdb.Try(cancel);
            var read = new HashSet<string>();
            for (var crossed = 0; ;)
            {
                // A folder somebody adds in the middle has its turn at once
                try
                {
                    if ((await Folders(cancel)).FirstOrDefault(f => !read.Contains(f.Id)) is { } next)
                    {
                        await Read(next, cancel);
                        read.Add(next.Id);
                    }
                    else if (!await Name(cancel)) break;
                }
                // Somebody took the folder away, or decided about these files, while movo was busy with them. The next look sees how it is now
                catch (Exception e) when (e is DbUpdateException or KeyNotFoundException && ++crossed < 10) { }
            }

            Running = false;
            Reading = null;
            await Say(cancel);
            await Freshen(cancel);
        }
        catch (OperationCanceledException) when (old.IsCancellationRequested && !stopping.IsCancellationRequested) { }
        finally
        {
            Running = false;
            Reading = FolderId = null;
            one.Release();
        }
    }

    async Task<List<Folder>> Folders(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<Folder>().AsNoTracking().OrderBy(f => f.AddedAt).ToListAsync(cancel);
    }

    // ---------- What is on the disk ----------

    public async Task Read(Folder folder, CancellationToken cancel)
    {
        (FolderId, Reading) = (folder.Id, folder.Path);
        await Say(cancel, first: folder.ReadAt is null);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        db.ChangeTracker.AutoDetectChangesEnabled = false;
        var known = (await db.Set<HeldRow>().AsNoTracking().Where(r => r.FolderId == folder.Id).Select(r => new { r.Id, r.Path, r.Size, r.ChangedAt, r.TitleId, r.Subtitles }).ToListAsync(cancel)).ToDictionary(r => r.Path, StringComparer.Ordinal);
        var room = disk.Room(folder.Path);
        var state = disk.State(folder.Path);
        if (state is FolderState.Gone or FolderState.NoRead) { await Save(folder, f => f.State = state, cancel); return; }

        var others = (await Folders(cancel)).Where(f => f.Id != folder.Id).Select(f => f.Path).ToHashSet(Disk.Same);
        var walk = new Walk(folder.Path, others);
        await Task.Run(() => walk.Go(at => Reading = at, cancel), cancel);
        if (walk.Blind.Contains(folder.Path)) { await Save(folder, f => f.State = FolderState.NoRead, cancel); return; }

        // Walking takes a while. A film that came or was deleted meanwhile, through movo, is neither new nor lost
        var now = await db.Set<HeldRow>().AsNoTracking().Where(r => r.FolderId == folder.Id).Select(r => r.Path).ToHashSetAsync(StringComparer.Ordinal, cancel);
        var found = walk.Found.ToDictionary(f => f.Path, StringComparer.Ordinal);
        var lost = known.Values.Where(r => !found.ContainsKey(r.Path) && now.Contains(r.Path) && !walk.Blind.Any(b => Disk.Inside(r.Path, b))).ToList();
        var fresh = walk.Found.Where(f => !known.ContainsKey(f.Path) && !now.Contains(f.Path)).ToList();

        // A disk that isn't connected often leaves an empty folder behind. Its size gives it away, or that everything is gone at once
        var otherDisk = folder.DiskSize is { } was && room is { } r && was != r.Total;
        if (folder.Vanished != ReallyGone && (found.Count == 0 && lost.Count > 0 && (otherDisk || lost.Count >= 10) || otherDisk && lost.Count >= 10 && lost.Count * 2 >= known.Count))
        {
            await Save(folder, f => (f.State, f.Vanished) = (FolderState.Emptied, lost.Count), cancel);
            lost = [];
            state = FolderState.Emptied;
        }

        // When movo looked here before, it saw the empty place of a disk that wasn't connected yet. Said at once, so a restart in the middle doesn't forget it.
        // Two disks of the same size look like one, and one whose size moves (ZFS) looks like another: then only the day a film was added is wrong, and nothing is lost
        if (folder.ReadAt is not null && otherDisk && known.Count == 0 && fresh.Count > 0)
        {
            folder.ReadAt = null;
            await Save(folder, f => f.ReadAt = null, cancel);
        }

        var changed = new HashSet<string>();
        await using var scope = scopes.CreateAsyncScope();
        var facts = scope.ServiceProvider.GetRequiredService<IReleases>().Read;

        // The same size and the same moment under another name: somebody renamed it, so what movo knows about it stays
        var bySize = lost.GroupBy(l => (l.Size, l.ChangedAt)).Where(g => g.Count() == 1).ToDictionary(g => g.Key, g => g.Single());
        var together = walk.Found.GroupBy(f => Path.GetDirectoryName(f.Path)!).ToDictionary(g => g.Key, g => g.Count() == 1 || g.Select(f => Titles.Fold(Names.Title(Disc.Stem(f.Path), folder.Kind, facts, clock.GetUtcNow().Year)?.Name ?? f.Path)).Distinct().Count() == 1);
        foreach (var some in fresh.Chunk(400))
        {
            foreach (var f in some)
            {
                var set = Sets.Id(folder, f.Path, together[Path.GetDirectoryName(f.Path)!]);
                if (bySize.Remove((f.Size, f.ChangedAt), out var old))
                {
                    lost.Remove(old);
                    if (old.TitleId is not null) changed.Add(old.TitleId);
                    await db.Set<HeldRow>().Where(x => x.Id == old.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.Path, f.Path).SetProperty(x => x.SetId, set), cancel);
                }
                else db.Add(new HeldRow { FolderId = folder.Id, Path = f.Path, SetId = set, Size = f.Size, ChangedAt = f.ChangedAt, AddedAt = folder.ReadAt is null ? f.ChangedAt : clock.GetUtcNow(), Facts = Facts(f.Path, facts), Subtitles = f.Subtitles });
            }

            await db.SaveChangesAsync(cancel);
            db.ChangeTracker.Clear();
        }

        foreach (var k in known.Values)
            if (found.TryGetValue(k.Path, out var f) && (f.Size != k.Size || f.ChangedAt != k.ChangedAt || !f.Subtitles.SequenceEqual(k.Subtitles)))
            {
                var read = Facts(f.Path, facts);
                await db.Set<HeldRow>().Where(x => x.Id == k.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.Size, f.Size).SetProperty(x => x.ChangedAt, f.ChangedAt).SetProperty(x => x.Subtitles, f.Subtitles).SetProperty(x => x.Facts, read), cancel);
                if (k.TitleId is not null) changed.Add(k.TitleId);
            }

        foreach (var some in lost.Chunk(400))
        {
            var ids = some.Select(l => l.Id).ToList();
            await db.Set<HeldRow>().Where(x => ids.Contains(x.Id)).ExecuteDeleteAsync(cancel);
            changed.UnionWith(some.Select(l => l.TitleId).OfType<string>());
        }

        await Save(folder, f =>
        {
            (f.State, f.ReadAt) = (state, clock.GetUtcNow());
            if (state is not FolderState.Emptied) (f.Vanished, f.DiskSize) = (0, room?.Total);
        }, cancel);
        await Tell(changed, cancel);
    }

    /// <summary>What the file's name leaves out is often in the name of its folder.</summary>
    static ReleaseFacts Facts(string path, Func<string, ReleaseFacts> read)
    {
        var file = read(Disc.Stem(path));
        if (file.Resolution is not null) return file;
        var folder = read(Path.GetFileName(Path.GetDirectoryName(Disc.Shown(path))!));
        return file with { Resolution = folder.Resolution, Source = file.Source ?? folder.Source, Codec = file.Codec ?? folder.Codec, Audio = file.Audio ?? folder.Audio, Hdr = file.Hdr || folder.Hdr, DolbyVision = file.DolbyVision || folder.DolbyVision, Languages = file.Languages.Count > 0 ? file.Languages : folder.Languages };
    }

    /// <summary>Whether movo can put files into a folder again after it couldn't.</summary>
    public static bool Back(FolderState was, FolderState now) => now is FolderState.Fine && was is FolderState.Gone or FolderState.Emptied or FolderState.NoRead or FolderState.NoWrite;

    async Task Save(Folder folder, Action<Folder> change, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        // Somebody may have removed the folder meanwhile
        if (await db.Set<Folder>().FindAsync([folder.Id], cancel) is not { } row) return;
        var was = row.State;
        change(row);
        await db.SaveChangesAsync(cancel);
        await Say(cancel);
        if (Back(was, row.State)) await bus.Say(new Reachable(ReachableKind.Folder), cancel);
    }

    // ---------- Which title it is ----------

    sealed record Decision(string SetId, string? TitleId, bool Out, IReadOnlyList<string> Guesses, string Read);

    /// <summary>Gives the next few files their title. False when there is nothing left to do, or nothing that can be done now.</summary>
    async Task<bool> Name(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var next = await db.Set<HeldRow>().Where(r => r.State == FileState.New).GroupBy(r => r.SetId).OrderBy(g => g.Min(r => r.Id)).Select(g => g.Key).Take(AtOnce).ToListAsync(cancel);
        if (next.Count == 0) { Problem = null; return false; }

        var folders = (await Folders(cancel)).ToDictionary(f => f.Id);
        var rows = (await db.Set<HeldRow>().Where(r => next.Contains(r.SetId)).ToListAsync(cancel)).ToLookup(r => r.SetId);
        var sets = await db.Set<FileSet>().Where(s => next.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancel);
        Reading = rows[next[0]].First().Path;
        await using var scope = scopes.CreateAsyncScope();
        var facts = scope.ServiceProvider.GetRequiredService<IReleases>().Read;
        Decision[] all;
        try
        {
            all = await Task.WhenAll(next.Select(id => Decide(folders[rows[id].First().FolderId], [.. rows[id]], sets.GetValueOrDefault(id), facts, cancel)));
            foreach (var d in all.Where(d => d.TitleId is not null)) await Give([.. rows[d.SetId].Where(r => r.State is FileState.New)], folders[rows[d.SetId].First().FolderId], d.TitleId!, facts, cancel);
            Problem = null;
        }
        catch (Movo.Problem p)
        {
            // Nothing is lost: these files stay new, and the loop comes back for them
            Problem = p.Message;
            return false;
        }

        foreach (var d in all)
        {
            foreach (var r in rows[d.SetId].Where(r => r.State is FileState.New)) (r.State, r.TitleId) = (d.TitleId is not null ? FileState.Held : d.Out ? FileState.Out : FileState.Unsure, d.TitleId);
            if (d.TitleId is not null || d.Out) continue;
            if (!sets.TryGetValue(d.SetId, out var set)) db.Add(set = new() { Id = d.SetId, FolderId = rows[d.SetId].First().FolderId });
            (set.Guesses, set.Read) = (d.Guesses, d.Read);
        }

        await db.SaveChangesAsync(cancel);
        await Tell(all.Select(d => d.TitleId).OfType<string>().Distinct().ToList(), cancel);
        return true;
    }

    async Task<Decision> Decide(Folder folder, IReadOnlyList<HeldRow> rows, FileSet? set, Func<string, ReleaseFacts> facts, CancellationToken cancel)
    {
        var id = rows[0].SetId;
        if (set is { Said: true }) return new(id, set.TitleId, set.TitleId is null, [], "");
        // A new episode of a series that is here belongs to that series
        if (rows.FirstOrDefault(r => r.State is FileState.Held)?.TitleId is { } same) return new(id, same, false, [], "");

        var path = rows[0].Path;
        if (Names.Number(Path.GetRelativePath(folder.Path, path)) is var (at, number) && (at == "tmdb" ? $"{(folder.Kind is TitleKind.Movie ? 'm' : 's')}-{number}" : await tmdb.Find(number, at == "imdb", folder.Kind, cancel)) is { } written)
            try
            {
                await tmdb.About(written, cancel);
                return new(id, written, false, [], "");
            }
            catch (Movo.Problem p) when (p.Code == "missing") { /* The number is wrong, so the name decides */ }

        var names = Candidates(folder, rows, facts);
        var best = new Dictionary<string, double>();
        IReadOnlyList<Titles.Likeliness> guesses = [];
        foreach (var name in names)
        {
            foreach (var g in await titles.Likely(name.Name, name.Year, folder.Kind, cancel)) best[g.Id] = Math.Max(g.Sure, best.GetValueOrDefault(g.Id));
            guesses = [.. best.Select(b => new Titles.Likeliness(b.Key, b.Value)).OrderByDescending(g => g.Sure)];
            if (Titles.Clear(guesses) is { } sure) return new(id, sure.Id, false, [], "");
        }

        // Two series with one name: only one of them may have a ninth season
        if (folder.Kind is TitleKind.Series && guesses.Where(g => g.Sure >= .6).Take(4).ToList() is { Count: > 1 } same2)
        {
            var most = rows.Select(r => Names.Episodes(Disc.Stem(r.Path), Sets.Folders(folder, r.Path), facts)?.Season ?? 0).Where(s => s < 1900).DefaultIfEmpty().Max();
            var fit = (await Task.WhenAll(same2.Select(async g => (g.Id, Fits: Titles.Seasons((await tmdb.About(g.Id, cancel)).Value).Any(s => s.SeasonNumber >= most))))).Where(g => g.Fits).ToList();
            if (fit.Count == 1) return new(id, fit[0].Id, false, [], "");
        }

        return new(id, null, false, [.. guesses.Take(5).Select(g => g.Id)], names.Count > 0 ? names[0].Name : Disc.Stem(path));
    }

    /// <summary>What the title could be called, the best source first. A name with a year is worth more than one without.</summary>
    List<Called> Candidates(Folder folder, IReadOnlyList<HeldRow> rows, Func<string, ReleaseFacts> facts)
    {
        var (path, year) = (rows[0].Path, clock.GetUtcNow().Year);
        var folders = Sets.Folders(folder, path);
        var file = Names.Title(Disc.Stem(path), folder.Kind, facts, year);
        var own = folder.Kind is TitleKind.Series ? folders.LastOrDefault(f => !Names.IsOnlySeason(f)) : !Disc.Is(path) && rows[0].SetId == Sets.Id(folder, path, own: true) ? folders.LastOrDefault() : null;
        var above = own is null ? null : Names.Title(own, folder.Kind, facts, year);
        // "04.mkv" says something about the episode, not about the series
        if (folder.Kind is TitleKind.Series && above is not null && file?.Name.Any(char.IsLetter) != true) file = null;
        return [.. new[] { above, file }.OfType<Called>().Distinct().OrderBy(c => c.Year is null)];
    }

    /// <summary>Works out which episodes these files hold, now that the series is known.</summary>
    public async Task Give(IReadOnlyList<HeldRow> rows, Folder folder, string titleId, Func<string, ReleaseFacts> facts, CancellationToken cancel)
    {
        if (Tmdb.Read(titleId).Kind is TitleKind.Movie) return;
        var full = (await tmdb.About(titleId, cancel)).Value;
        var seasons = Titles.Seasons(full).Where(s => s.SeasonNumber > 0).ToList();
        foreach (var row in rows)
            row.Episodes = Names.Episodes(Disc.Stem(row.Path), Sets.Folders(folder, row.Path), facts) is { } holds ? await Episodes(titleId, seasons, holds, cancel) : [];
    }

    async Task<IReadOnlyList<EpisodeRef>> Episodes(string titleId, List<SeasonPart> seasons, Holds holds, CancellationToken cancel)
    {
        if (holds.Day is { } day)
        {
            foreach (var s in seasons.AsEnumerable().Reverse().Where(s => Dates.Of(s.AirDate) <= day))
                if ((await titles.Episodes(titleId, s.SeasonNumber, cancel)).FirstOrDefault(e => e.Airs == day) is { } e) return [new(e.Season, e.Number)];
            return [];
        }

        // Some name seasons by their year
        if (holds.Season is >= 1900 and var y) return seasons.FirstOrDefault(s => Dates.Of(s.AirDate)?.Year == y) is { } named ? [.. holds.Episodes.Select(n => new EpisodeRef(named.SeasonNumber, n))] : [];
        if (holds.Season is { } season) return [.. holds.Episodes.Select(n => new EpisodeRef(season, n))];

        // Counted through all seasons
        return [.. holds.Episodes.Select(n =>
        {
            foreach (var s in seasons) { if (n <= s.EpisodeCount) return new EpisodeRef(s.SeasonNumber, n); n -= s.EpisodeCount; }
            return null;
        }).OfType<EpisodeRef>()];
    }

    // ---------- Telling ----------

    async Task Tell(IReadOnlyCollection<string> changed, CancellationToken cancel)
    {
        if (changed.Count > 0)
        {
            foreach (var some in changed.Chunk(200)) await library.Count(some, cancel, say: false);
            touched.UnionWith(changed);
        }

        await Say(cancel);
    }

    /// <summary>At most once a second while it is busy, so a large library doesn't keep every screen asking.</summary>
    async Task Say(CancellationToken cancel, bool first = false)
    {
        var now = clock.GetUtcNow();
        if (Running && !first && now - said < TimeSpan.FromSeconds(1)) return;
        said = now;
        var titles = touched.ToList();
        touched.Clear();
        if (titles.Count > 0) await bus.Say(new LibraryChanged(titles), cancel);
        await live.Changed(titles.Count > 0 ? ["library", "titles"] : ["library"]);
    }

    /// <summary>Once a day: what movo knows about the titles that are here, which episodes came out, and old answers that have to go.</summary>
    async Task Freshen(CancellationToken cancel)
    {
        var now = clock.GetUtcNow();
        if (now - freshened > TimeSpan.FromHours(20))
        {
            freshened = now;
            await tmdb.Forget(cancel);
            art.Sweep();
            await using var db = await dbs.CreateDbContextAsync(cancel);
            older.Clear();
            foreach (var id in await db.Set<HeldTitle>().Where(t => t.GoneAt == null).OrderByDescending(t => t.Kind).Select(t => t.TitleId).ToListAsync(cancel)) older.Enqueue(id);
        }

        // It stops when somebody wants the disk read, and goes on afterwards
        while (!asked && older.Count > 0)
        {
            var some = new List<string>();
            while (some.Count < AtOnce && older.TryDequeue(out var id)) some.Add(id);
            try { await Task.WhenAll(some.Select(id => tmdb.About(id, cancel))); }
            catch (Movo.Problem p) when (p.Code == "missing") { log.LogInformation("A title in the library is gone from TMDB"); }
            catch (Movo.Problem) { freshened = now - TimeSpan.FromHours(19.5); older.Clear(); return; }
            if (await library.Count(some, cancel, say: false)) touched.UnionWith(some);
        }

        if (touched.Count > 0) await Say(cancel);
    }

    // ---------- What people say ----------

    /// <summary>These files are that title. Null leaves them out.</summary>
    public async Task Answer(string setId, string? titleId, CancellationToken cancel)
    {
        await library.Count(await Crossing.Again(() => Decided(setId, titleId, cancel)), cancel, onPurpose: true);
        await live.Changed("library");
    }

    async Task<List<string>> Decided(string setId, string? titleId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var rows = await db.Set<HeldRow>().Where(r => r.SetId == setId).ToListAsync(cancel);
        if (rows.Count == 0) throw Movo.Problem.Missing("These files aren't there any more.");
        var folder = await db.Set<Folder>().AsNoTracking().SingleAsync(f => f.Id == rows[0].FolderId, cancel);
        if (titleId is not null)
        {
            if (Tmdb.Read(titleId).Kind != folder.Kind) throw new Problem("kind", folder.Kind is TitleKind.Movie ? "This folder is for movies. Choose a movie, or move the files to a folder for series." : "This folder is for series. Choose a series, or move the files to a folder for movies.");
            await tmdb.About(titleId, cancel);
            await using var scope = scopes.CreateAsyncScope();
            await Give(rows, folder, titleId, scope.ServiceProvider.GetRequiredService<IReleases>().Read, cancel);
        }

        var before = rows.Select(r => r.TitleId).OfType<string>().ToHashSet();
        foreach (var r in rows) (r.State, r.TitleId) = (titleId is null ? FileState.Out : FileState.Held, titleId);
        var set = await db.Set<FileSet>().FindAsync([setId], cancel) ?? db.Add(new FileSet { Id = setId, FolderId = folder.Id }).Entity;
        (set.Said, set.TitleId) = (true, titleId);
        await db.SaveChangesAsync(cancel);
        return [.. before.Append(titleId).OfType<string>().Distinct()];
    }

    /// <summary>Takes back what somebody said, so the files are on the list again.</summary>
    public async Task TakeBack(string setId, CancellationToken cancel)
    {
        var (before, state) = await Crossing.Again(() => TakenBack(setId, cancel));
        if (before is not null) await library.Count([before], cancel, onPurpose: true);
        await live.Changed("library");
        if (state is FileState.New) Ask();
    }

    async Task<(string? Before, FileState State)> TakenBack(string setId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var set = await db.Set<FileSet>().FirstOrDefaultAsync(s => s.Id == setId && s.Said, cancel) ?? throw Movo.Problem.Missing("There is nothing to take back.");
        var before = set.TitleId;
        (set.Said, set.TitleId) = (false, null);
        // Without guesses movo looks for the title again
        var state = set.Guesses.Count > 0 ? FileState.Unsure : FileState.New;
        foreach (var r in await db.Set<HeldRow>().Where(r => r.SetId == setId).ToListAsync(cancel)) (r.State, r.TitleId, r.Episodes) = (state, null, []);
        await db.SaveChangesAsync(cancel);
        return (before, state);
    }
}

/// <summary>Looks at the disk every half hour, and every minute while files wait for TMDB.</summary>
public sealed class ScanLoop : Loop
{
    readonly Scan scan;

    public ScanLoop(IServiceScopeFactory scopes, ILogger<ScanLoop> log, Scan scan, Library library) : base(scopes, log)
    {
        this.scan = scan;
        scan.Soon = Nudge;
        library.Again = scan.Ask;
    }

    protected override TimeSpan Every => TimeSpan.FromMinutes(scan.Problem is null ? 30 : 1);
    public override Task Once(IServiceProvider services, CancellationToken cancel) => scan.Round(cancel);
}
