using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

static class LibraryApi
{
    public static void Map(IEndpointRouteBuilder api)
    {
        var library = api.MapGroup("/library");
        library.MapGet("", (string? q, string? kind, string? genre, bool? gaps, bool? subtitles, string? sort, int? skip, int? take, Pages pages, Caller who, CancellationToken cancel) => pages.Held(q, CatalogueApi.Kind(kind), genre, gaps is true, subtitles is true, sort, skip ?? 0, take ?? 60, who, cancel));
        library.MapDelete("/titles/{id}", async (string id, int? files, long? size, Library all, IDbContextFactory<Db> dbs, CancellationToken cancel) =>
        {
            Tmdb.Read(id);
            if (files is not { } many || size is not { } bytes) throw new Problem("shown", "movo only deletes what you have seen. Send how many files there are and their size.", status: 400);
            var shown = new Shown(many, bytes);
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var held = await db.Set<HeldTitle>().AsNoTracking().FirstOrDefaultAsync(t => t.TitleId == id, cancel) ?? throw Problem.Missing("This title isn't in the library.");
            if (held.GoneAt is not null && shown == new Shown(0, 0)) { await all.Forget(id, cancel); return new Removal(0, []); }
            var done = await all.Remove(id, shown, cancel);
            return done.Kept.Count == 0 ? done : throw new Problem("delete", Words.Of(done.Kept, many));
        }).RunsMovo();

        library.MapGet("/scan", View).RunsMovo();
        library.MapPost("/scan", (Scan scan) => scan.Ask()).RunsMovo();

        library.MapGet("/unsure", Unsure).RunsMovo();
        library.MapPut("/unsure/{id}", (string id, UnsureAnswer body, Scan scan, CancellationToken cancel) => scan.Answer(id, body.TitleId, cancel)).RunsMovo();
        library.MapDelete("/unsure/{id}", (string id, Scan scan, CancellationToken cancel) => scan.TakeBack(id, cancel)).RunsMovo();

        var asks = library.MapGroup("/asks").RunsMovo();
        asks.MapGet("", (int? take, string? first, string[]? without, string[]? apart, Asks all, Caller who, CancellationToken cancel) => all.Next(take ?? 6, first, Few(without), Few(apart), who, cancel));
        asks.MapGet("/clear", (string[]? without, Asks all, Caller who, CancellationToken cancel) => all.Clear(Few(without), who, cancel));
        asks.MapGet("/of/{id}", (string id, Asks all, Caller who, CancellationToken cancel) => all.Of(id, who, cancel));
        asks.MapPost("/answers", (FileAnswers body, Asks all, CancellationToken cancel) => all.Answer(body.Answers ?? [], cancel));
        asks.MapPost("/leave", (AskLeave body, Asks all, CancellationToken cancel) => all.Leave(body.Path, cancel));
        asks.MapPost("/undo/{id}", (string id, Asks all, CancellationToken cancel) => all.Undo(id, cancel));
        library.MapGet("/left", (Asks all, CancellationToken cancel) => all.Left(cancel)).RunsMovo();
        library.MapDelete("/left/{id}", (string id, Asks all, CancellationToken cancel) => all.Again(id, cancel)).RunsMovo();

        var folders = library.MapGroup("/folders").RunsMovo();
        folders.MapGet("", All);
        folders.MapPost("", Add);
        folders.MapPut("/{id}", Change);
        folders.MapDelete("/{id}", Remove);
        folders.MapPost("/{id}/gone", async (string id, IDbContextFactory<Db> dbs, Scan scan, CancellationToken cancel) =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var folder = await db.Set<Folder>().FindAsync([id], cancel) ?? throw NoFolder;
            if (folder.State is not FolderState.Emptied) throw new Problem("fine", "Nothing vanished from this folder.");
            folder.Vanished = Scan.ReallyGone;
            await db.SaveChangesAsync(cancel);
            scan.Ask();
        });

        var server = api.MapGroup("/folders").RunsMovo();
        server.MapGet("", async (string? path, Disk disk, DataFolder data, IEnumerable<IDisks> disks, IDbContextFactory<Db> dbs, CancellationToken cancel) => await List(path, disk, data, disks, dbs, cancel));
        server.MapPost("", async (NewFolder body, Disk disk, DataFolder data, IEnumerable<IDisks> disks, IDbContextFactory<Db> dbs, CancellationToken cancel) =>
        {
            var inside = Whole(body.In);
            var name = (body.Name ?? "").Trim();
            if (name.Length is 0 or > 120 || name is "." or ".." || name[0] == '.' || name.IndexOfAny([.. Path.GetInvalidFileNameChars(), '/', '\\', ':', '*', '?', '"', '<', '>', '|']) >= 0 || name.Any(char.IsControl)) throw new Problem("name", name.StartsWith('.') ? "A folder name can't start with a dot." : "A folder name can't have \\ / : * ? \" < > or |.", "name");
            if (!Directory.Exists(inside)) throw new Problem("folder", "This folder isn't there any more.");
            if (!disk.CanWrite(inside)) throw new Problem("folder", Words.Of(FolderState.NoWrite, inside)!);
            var path = Path.Combine(inside, name);
            if (Path.Exists(path)) throw new Problem("name", "There is already a folder with this name.", "name");
            try { disk.Make(path); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw new Problem("folder", "movo couldn't make this folder."); }
            return await List(path, disk, data, disks, dbs, cancel);
        });
    }

    // An address has room for a few hundred of them
    static HashSet<string> Few(string[]? ids) => [.. (ids ?? []).Where(i => i.Length <= 40).TakeLast(400)];

    static Problem NoFolder => Problem.Missing("movo doesn't use this folder any more.");

    // ---------- Folders of the library ----------

    static async Task<IReadOnlyList<LibraryFolderView>> All(Disk disk, Scan scan, IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var titles = await db.Set<HeldRow>().Where(r => r.TitleId != null).GroupBy(r => r.FolderId).Select(g => new { g.Key, Count = g.Select(r => r.TitleId).Distinct().Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, cancel);
        return [.. (await db.Set<Folder>().AsNoTracking().OrderBy(f => f.AddedAt).ToListAsync(cancel)).Select(f =>
        {
            var room = f.State is FolderState.Gone ? null : disk.Room(f.Path);
            return new LibraryFolderView(f.Id, f.Path, f.Kind, f.Tag, titles.GetValueOrDefault(f.Id), room?.Free, room?.Total, scan.FolderId == f.Id ? FolderState.Reading : f.State, Words.Of(f), Math.Max(0, f.Vanished), f.ReadAt) { QualityId = LibraryFolder.Sure(f.Tag) ? f.QualityId : null, MayHaveQuality = LibraryFolder.Sure(f.Tag) };
        })];
    }

    /// <summary>Read is false during the setup: there the owner first chooses every folder, and then lets movo read them.</summary>
    static async Task<LibraryFolderView> Add(LibraryFolderForm body, bool? read, Disk disk, DataFolder data, Scan scan, Bus bus, Live live, IReleases releases, IDbContextFactory<Db> dbs, TimeProvider clock, CancellationToken cancel)
    {
        var quality = await Quality(body, releases, cancel);
        var id = await Crossing.Again(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var path = Usable(body.Path, disk, data, await db.Set<Folder>().Select(f => f.Path).ToListAsync(cancel));
            var folder = db.Add(new Folder { Id = Ids.New(), Path = path, Kind = body.Kind, Tag = Short(body.Tag), QualityId = quality, AddedAt = clock.GetUtcNow() }).Entity;
            await db.SaveChangesAsync(cancel);
            return folder.Id;
        });
        await live.Changed("library", "health");
        await bus.Say(new Reachable(ReachableKind.Folder), cancel);
        if (quality is not null) await bus.Say(new TasteChanged(), cancel);
        if (read is not false) scan.Ask();
        return (await All(disk, scan, dbs, cancel)).Single(f => f.Id == id);
    }

    /// <summary>The quality the form asks for. Null when the folder has none of its own.</summary>
    static async Task<string?> Quality(LibraryFolderForm body, IReleases releases, CancellationToken cancel)
    {
        if (string.IsNullOrEmpty(body.QualityId)) return null;
        if (!LibraryFolder.Sure(Short(body.Tag))) throw new Problem("quality", "What goes in here depends on the file, so this folder has no quality of its own.", "qualityId");
        return (await releases.Choices(body.Kind, cancel)).All.Any(q => q.Id == body.QualityId) ? body.QualityId : throw new Problem("quality", "This quality is gone. Choose another one.", "qualityId");
    }

    static async Task<LibraryFolderView> Change(string id, LibraryFolderForm body, bool? read, Disk disk, DataFolder data, Scan scan, Bus bus, Live live, Library library, IReleases releases, IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        var (titles, moved, taste) = (new HashSet<string>(), false, false);
        var quality = await Quality(body, releases, cancel);
        await Crossing.Again(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var folder = await db.Set<Folder>().FindAsync([id], cancel) ?? throw NoFolder;
            moved = !Disk.Same.Equals(folder.Path, body.Path);
            var before = (folder.Kind, folder.Tag, folder.QualityId);
            folder.Tag = Short(body.Tag);
            if (body.QualityId is not null) folder.QualityId = quality;
            // Only a folder with a quality of its own changes what movo takes, before or from now on
            taste = before != (body.Kind, folder.Tag, folder.QualityId) && (before.QualityId ?? folder.QualityId) is not null;
            if (moved)
            {
                var path = Usable(body.Path, disk, data, await db.Set<Folder>().Where(f => f.Id != id).Select(f => f.Path).ToListAsync(cancel));
                // The same disk in another place: what movo knows about the files moves along, and the next look sorts out the rest
                foreach (var row in await db.Set<HeldRow>().Where(r => r.FolderId == id).ToListAsync(cancel)) row.Path = Path.Combine(path, Path.GetRelativePath(folder.Path, row.Path));
                (folder.Path, folder.State, folder.DiskSize, folder.Vanished) = (path, FolderState.Waiting, null, 0);
            }

            if (folder.Kind != body.Kind)
            {
                titles.UnionWith(await db.Set<HeldRow>().Where(r => r.FolderId == id && r.TitleId != null).Select(r => r.TitleId!).Distinct().ToListAsync(cancel));
                await db.Set<HeldRow>().Where(r => r.FolderId == id).ExecuteDeleteAsync(cancel);
                await db.Set<FileSet>().Where(s => s.FolderId == id).ExecuteDeleteAsync(cancel);
                db.ChangeTracker.Entries<HeldRow>().ToList().ForEach(e => e.State = EntityState.Detached);
                (folder.Kind, folder.ReadAt, folder.State) = (body.Kind, null, FolderState.Waiting);
            }

            await db.SaveChangesAsync(cancel);
        });
        await library.Count(titles, cancel, onPurpose: true);
        await live.Changed("library", "health");
        if (moved) await bus.Say(new Reachable(ReachableKind.Folder), cancel);
        if (taste) await bus.Say(new TasteChanged(), cancel);
        if (read is not false) scan.Ask();
        return (await All(disk, scan, dbs, cancel)).Single(f => f.Id == id);
    }

    /// <summary>movo forgets the folder. Nothing happens on the disk.</summary>
    static async Task Remove(string id, Library library, Live live, Bus bus, IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var taste = await db.Set<Folder>().AnyAsync(f => f.Id == id && f.QualityId != null, cancel);
        var titles = await db.Set<HeldRow>().Where(r => r.FolderId == id && r.TitleId != null).Select(r => r.TitleId!).Distinct().ToListAsync(cancel);
        await db.Set<FileSet>().Where(s => s.FolderId == id).ExecuteDeleteAsync(cancel);
        if (await db.Set<Folder>().Where(f => f.Id == id).ExecuteDeleteAsync(cancel) == 0) throw NoFolder;
        var settings = new Settings(db);
        var left = await settings.Get<LeftOut>(cancel);
        if (left.Folders.RemoveAll(l => l.FolderId == id) > 0) await settings.Save(left, cancel);
        await library.Count(titles, cancel, onPurpose: true);
        await live.Changed("library", "health");
        if (taste) await bus.Say(new TasteChanged(), cancel);
    }

    static string? Short(string? id) => string.IsNullOrWhiteSpace(id) ? null : id.Length <= 60 ? id : throw new Problem("choice", "movo doesn't know this choice.");

    static string Whole(string? path) => !string.IsNullOrWhiteSpace(path) && path.Length < 2000 && !path.Any(char.IsControl) && Path.IsPathFullyQualified(path)
        ? Path.TrimEndingDirectorySeparator(Path.GetFullPath(path)) : throw new Problem("path", "Choose a folder from the list.", "path");

    static string Usable(string typed, Disk disk, DataFolder data, IReadOnlyList<string> taken)
    {
        var path = Whole(typed);
        return Blocked(path, disk, data) is { } why ? throw new Problem("path", why, "path") : taken.Contains(path, Disk.Same) ? throw new Problem("path", "movo already uses this folder.", "path") : path;
    }

    /// <summary>Why this can't be a folder for files, in words for a person. Null when it can.</summary>
    static string? Blocked(string path, Disk disk, DataFolder data) =>
        Path.GetDirectoryName(path) is null && !OperatingSystem.IsWindows() ? "This is the whole server. Choose a folder in it."
        : Disk.Inside(path, Path.GetFullPath(data.Path)) ? "movo keeps its own things in here. Choose another folder."
        : disk.State(path) is FolderState.NoWrite ? $"The folder belongs to another user on the server. Give {Disk.Me()} permission to write to it, then check again. Or pick another folder." : Words.Of(disk.State(path), path);

    // ---------- Any folder on the server ----------

    static async Task<FolderList> List(string? path, Disk disk, DataFolder data, IEnumerable<IDisks> disks, IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        var inContainer = disk.InContainer;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var used = await db.Set<Folder>().AsNoTracking().ToListAsync(cancel);
        var named = disks.SelectMany(d => d.Named()).ToList();
        // The top of a container is thrown away with every update, so what it was given counts, and not the rest of it
        var places = disk.Places().Union(named.Select(n => n.Path), Disk.Same).Where(p => !(inContainer && p == "/") && !Disk.Inside(p, Path.GetFullPath(data.Path))).ToList();
        // A container that was given nothing has nothing to choose from: whatever lay in it would be gone with the next update
        if (places.Count == 0 && !OperatingSystem.IsWindows() && !inContainer) places = ["/"];
        // With one disk there is nothing to choose, so its folders come at once
        if (string.IsNullOrEmpty(path) && places is [var only]) path = only;
        if (string.IsNullOrEmpty(path))
            return new("", OperatingSystem.IsWindows() ? "This PC" : "Server", null, [.. places.Select(p => new FolderPlace(Name(p), p, p == "/" ? "Everything on the server" : What(p), disk.Room(p)?.Free, true))], true, false, null, null, null, null, inContainer);

        path = Whole(path);
        if (!Directory.Exists(path)) throw Problem.Missing("This folder isn't there any more.");
        IReadOnlyList<string> inside = [];
        var canRead = true;
        try { inside = disk.Folders(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { canRead = false; }
        var (room, counting) = (disk.Room(path), Stopwatch.StartNew());
        return new(path, Name(path), places.Contains(path, Disk.Same) ? places.Count == 1 ? null : "" : Path.GetDirectoryName(path) ?? "", [.. inside.Take(2000).Select(n => new FolderPlace(n, Path.Combine(path, n), Use(Path.Combine(path, n)), null, false, Things(Path.Combine(path, n))))],
            canRead, disk.CanWrite(path), room?.Free, room?.Total, Use(path), Blocked(path, disk, data), inContainer, Things(path));

        // A folder on a slow disk opens all the same, only without the numbers
        int? Things(string p)
        {
            try { return counting.ElapsedMilliseconds > 400 ? null : Directory.EnumerateFileSystemEntries(p).Take(1000).Count(); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        }

        string? Use(string p) => used.FirstOrDefault(f => Disk.Same.Equals(f.Path, p)) is { } f ? f.Kind is TitleKind.Movie ? "Your movies" : "Your series" : null;
        // "Storage, hard disk". A name that only says again where it is helps nobody
        string? What(string p) => named.FirstOrDefault(n => Disk.Same.Equals(n.Path, p)) is { } n && string.Join(", ", new[] { n.Name == p || n.Name == Name(p) ? null : n.Name, n.Kind }.OfType<string>()) is { Length: > 0 } said ? said : null;
        static string Name(string p) => p == "/" ? "Server" : Path.GetFileName(Path.TrimEndingDirectorySeparator(p)) is { Length: > 0 } n ? n : p;
    }

    // ---------- How far the reading is ----------

    static async Task<ScanView> View(Scan scan, IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var titles = db.Set<HeldTitle>().Where(t => t.GoneAt == null);
        var counts = await titles.GroupBy(t => t.Kind).Select(g => new { g.Key, Count = g.Count(), Size = g.Sum(t => t.Size) }).ToListAsync(cancel);
        var wall = await titles.OrderBy(t => t.FoundAt).ThenBy(t => t.TitleId).Take(30).Select(t => new { t.TitleId, t.Name, Poster = db.Set<Known>().Any(k => k.Id == t.TitleId && k.Poster != null) }).ToListAsync(cancel);
        return new(scan.Running, scan.Reading, counts.FirstOrDefault(c => c.Key is TitleKind.Movie)?.Count ?? 0, counts.FirstOrDefault(c => c.Key is TitleKind.Series)?.Count ?? 0, counts.Sum(c => c.Size),
            await db.Set<HeldRow>().CountAsync(r => r.State == FileState.New, cancel), await db.Set<HeldRow>().Where(r => r.State == FileState.Unsure).Select(r => r.SetId).Distinct().CountAsync(cancel), [.. wall.Select(w => new PosterView(w.TitleId, w.Name, w.Poster))], scan.Problem);
    }

    static async Task<IReadOnlyList<UnsureView>> Unsure(Pages pages, Titles titles, Caller who, IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var files = (await db.Set<HeldRow>().AsNoTracking().Where(r => r.State == FileState.Unsure).Select(r => new { r.SetId, r.FolderId, r.Path, r.Size }).ToListAsync(cancel)).GroupBy(r => r.SetId).OrderBy(g => g.Min(r => r.Path), StringComparer.OrdinalIgnoreCase).Take(200).ToList();
        var ids = files.Select(f => f.Key).ToList();
        var sets = await db.Set<FileSet>().AsNoTracking().Where(s => ids.Contains(s.Id)).ToDictionaryAsync(s => s.Id, cancel);
        var kinds = await db.Set<Folder>().ToDictionaryAsync(f => f.Id, f => f.Kind, cancel);
        var known = await titles.Known([.. sets.Values.SelectMany(s => s.Guesses).Distinct()], cancel);
        var cards = (await pages.Cards(known.Values, who, cancel)).ToDictionary(c => c.Id);
        return [.. files.Select(f => new UnsureView(f.Key, Disc.Shown(f.Min(r => r.Path)!), f.Count(), f.Sum(r => r.Size), kinds.GetValueOrDefault(f.First().FolderId), sets.GetValueOrDefault(f.Key)?.Read ?? "", [.. (sets.GetValueOrDefault(f.Key)?.Guesses ?? []).Where(cards.ContainsKey).Select(g => cards[g])]))];
    }
}
