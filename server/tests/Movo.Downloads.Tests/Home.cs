using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>A household with real folders, a download app that is made up, and a switch that cuts the power between two steps.</summary>
sealed class Home : IAsyncDisposable
{
    public required TestApp App { get; init; }
    public required string Root { get; init; }
    public Torrents Torrents { get; init; } = new();
    public FakeSabnzbd Usenet { get; init; } = new();
    public FakeJellyfin Jellyfin { get; init; } = new();
    public Clock Clock { get; } = new();
    public Somebody Watched { get; } = new();
    public ConcurrentQueue<object> Said { get; } = new();

    /// <summary>What a story did already, for when it begins again after a power cut.</summary>
    public HashSet<string> Notes { get; } = [];
    public Between Between => App.Services.GetRequiredService<Between>();
    public Shelf Library => (Shelf)App.Services.GetRequiredService<ILibrary>();
    public StandInRequests Requests => (StandInRequests)App.Services.GetRequiredService<IRequests>();
    public StandInNotify Notify => (StandInNotify)App.Services.GetRequiredService<INotify>();
    public string Finished => Path.Combine(Root, "downloads");
    public string Movies => Path.Combine(Root, "Movies");
    public string Series => Path.Combine(Root, "Series");

    public static async Task<Home> Open(bool usenet = false, Action<Shelf, string>? folders = null, bool real = false, DiskNames? disks = null, bool boxed = false)
    {
        var root = Directory.CreateTempSubdirectory("movo-home-").FullName;
        foreach (var f in new[] { "downloads", "Movies", "Series" }) Directory.CreateDirectory(Path.Combine(root, f));
        var (torrents, sab, jelly) = (new Torrents(), new FakeSabnzbd { Folder = Path.Combine(root, "sab"), Calls = "/config" }, new FakeJellyfin());
        Home? home = null;
        var app = await TestApp.Start([new DownloadsModule()], s =>
        {
            s.RemoveAll<AppDoor>();
            s.AddSingleton(real ? new AppDoor() : new Door(torrents, new(() => Serve(sab)), new(() => Serve(jelly))));
            if (boxed) { s.RemoveAll<Movo.Downloads.Reach>(); s.AddScoped(p => new Movo.Downloads.Reach(p.GetRequiredService<Settings>()) { Boxed = true }); }
            if (disks is not null) { s.RemoveAll<DiskNames>(); s.AddSingleton(disks); }
            s.RemoveAll<ICatalogue>();
            s.AddSingleton<ICatalogue, Titles>();
            s.RemoveAll<ILibrary>();
            s.AddSingleton<ILibrary, Shelf>();
            s.RemoveAll<IReleases>();
            s.AddSingleton<IReleases, Names>();
            s.RemoveAll<TimeProvider>();
            s.AddSingleton<TimeProvider>(_ => home!.Clock);
            s.AddSingleton<IWatched>(_ => home!.Watched);
            s.AddSingleton<Func<Home>>(() => home!);
            s.AddScoped<IHandle<DownloadMoved>, Ear<DownloadMoved>>().AddScoped<IHandle<DownloadFinished>, Ear<DownloadFinished>>().AddScoped<IHandle<DownloadStuck>, Ear<DownloadStuck>>().AddScoped<IHandle<DownloadFreed>, Ear<DownloadFreed>>()
                .AddScoped<IHandle<Reachable>, Ear<Reachable>>().AddScoped<IHandle<DownloadFailed>, Ear<DownloadFailed>>().AddScoped<IHandle<CheckNeeded>, Ear<CheckNeeded>>().AddScoped<IHandle<DownloadLanded>, Ear<DownloadLanded>>().AddScoped<IHandle<OldFilmSettled>, Ear<OldFilmSettled>>();
        });
        home = new() { App = app, Root = root, Torrents = torrents, Usenet = sab, Jellyfin = jelly };
        home.Library.All.Clear();
        home.Library.All.AddRange([new("movies", home.Movies, TitleKind.Movie, null, null), new("series", home.Series, TitleKind.Series, null, null)]);
        folders?.Invoke(home.Library, root);
        if (!real) await home.Set<SavedApps>(a =>
        {
            a.All.Add(new(AppKind.QBittorrent, "http://qb:8080", "admin", null, null, "5.3.2", "/downloads", home.Finished));
            if (usenet) a.All.Add(new(AppKind.Sabnzbd, "http://sab:8085", null, null, app.Services.GetRequiredService<Secrets>().Lock(FakeSabnzbd.Key), "5.2.0", "/config/finished/movo", Path.Combine(root, "sab", "finished", "movo")));
        });
        // Like a container: it knows two folders, by names of its own
        torrents.Real = path => path.StartsWith("/downloads", StringComparison.Ordinal) ? home.Finished + path["/downloads".Length..] : path.StartsWith("/temp", StringComparison.Ordinal) ? Path.Combine(root, "unfinished") + path["/temp".Length..] : "/nothing" + path;
        return home;
    }

    sealed class Ear<T>(Func<Home> home) : IHandle<T>
    {
        public Task Handle(T happened, CancellationToken cancel) { home().Said.Enqueue(happened!); return Task.CompletedTask; }
    }

    /// <summary>The made-up servers start when somebody asks them something.</summary>
    sealed class Door(Torrents torrents, Lazy<HttpMessageHandler> sab, Lazy<HttpMessageHandler> jelly) : AppDoor
    {
        public override HttpMessageHandler? Handler(AppKind kind) => new Shared(sab.Value);
        public override HttpMessageHandler Player() => new Shared(jelly.Value);
        public override Task<(IApp, AppFacts)> Open(AppKind kind, string address, string? user, string? password, string? key, CancellationToken cancel) =>
            kind is AppKind.Sabnzbd ? base.Open(kind, address, user, password, key, cancel) : torrents.Away ? throw new Problem("no-answer", "Nothing answers at this address.") : Task.FromResult<(IApp, AppFacts)>((torrents, new("http://qb:8080", "v5.3.2", "/downloads", null, true)));
    }

    /// <summary>A client that is thrown away doesn't take the made-up server with it.</summary>
    sealed class Shared(HttpMessageHandler inner) : DelegatingHandler(inner) { protected override void Dispose(bool disposing) { } }

    public static HttpMessageHandler Serve(IOutside outside)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddRouting();
        var app = builder.Build();
        outside.Map(app.MapGroup(""));
        app.Start();
        return app.GetTestServer().CreateHandler();
    }

    public Task<T> With<TService, T>(Func<TService, Task<T>> run) where TService : notnull => App.With(s => run(s.GetRequiredService<TService>()));
    public Task Do<TService>(Func<TService, Task> run) where TService : notnull => App.With(async s => { await run(s.GetRequiredService<TService>()); return true; });
    public Task Set<T>(Action<T> change) where T : class, new() => Do<Settings>(async s => { var v = await s.Get<T>(); change(v); await s.Save(v); });
    public Task<Job> Job(string id) => With<Db, Job>(async db => await db.Set<Job>().AsNoTracking().FirstAsync(j => j.Id == id));
    public Task<List<Job>> Jobs() => With<Db, List<Job>>(db => db.Set<Job>().AsNoTracking().OrderBy(j => j.At).ToListAsync());

    public Task<string> Start(string titleId, string release, byte[]? torrent = null, Sharing? sharing = null, IReadOnlyList<int>? seasons = null, IReadOnlyList<EpisodeRef>? episodes = null, string request = "r1", string? folder = null, OldFilm? old = null) =>
        With<IDownloads, string>(d => d.Start(new(Protocol.Torrent, release, torrent ?? TorrentFile.Make(release, [1, 2, 3], "x"), null, sharing), new(request, Titles.Of(titleId), seasons ?? [], episodes ?? [], folder) { Old = old }));

    /// <summary>A film somebody had before movo, with subtitles of their own. The library knows the film.</summary>
    public async Task<string> Had(string titleId, string file, byte[] content)
    {
        var path = Path.Combine(Movies, file);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllBytesAsync(path, content);
        File.SetLastWriteTimeUtc(path, new(2020, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        await File.WriteAllTextAsync(Path.ChangeExtension(path, "en.srt"), "mine");
        await Library.Add(titleId, [new(path, content.Length, new Names().Read(Path.GetFileName(file)), [])], []);
        return path;
    }

    /// <summary>Nora looks at the page and presses "Replace it with this".</summary>
    public async Task<OldFilm> Seen(string titleId) => (await With<IDownloads, OldFilm?>(d => d.FromBefore(titleId)))! with { By = "Nora" };

    /// <summary>One look at the apps and one round of filing, as the loops do it.</summary>
    public async Task Round()
    {
        await Do<Runner>(r => r.Follow(default));
        await Do<Runner>(r => r.FileAll(default));
    }

    /// <summary>Later, when nobody watches: copies are compared with what they came from.</summary>
    public Task Compares() => Do<Comparer>(c => c.All(default));

    /// <summary>The copies that still wait for that, or can't be compared any more.</summary>
    public Task<List<Copied>> Copies() => With<Db, List<Copied>>(db => db.Set<Copied>().AsNoTracking().OrderBy(c => c.Path).ToListAsync());

    /// <summary>The time to take a press back is over, so what it did counts for good.</summary>
    public async Task Settled()
    {
        await Round();
        Clock.Now += Runner.Window + TimeSpan.FromSeconds(1);
        await Round();
    }

    /// <summary>The download is complete, with these files in it.</summary>
    public async Task<string> Arrives(string titleId, string release, Dictionary<string, byte[]> files, Sharing? sharing = null, IReadOnlyList<int>? seasons = null, IReadOnlyList<EpisodeRef>? episodes = null, string request = "r1", string? folder = null, OldFilm? old = null)
    {
        var id = await Start(titleId, release, sharing: sharing, seasons: seasons, episodes: episodes, request: request, folder: folder, old: old);
        Torrents.Finish((await Job(id)).AppId!, files);
        await Round();
        return id;
    }

    public IEnumerable<string> Files(string folder) => Directory.Exists(folder) ? Directory.EnumerateFiles(folder, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(Root, f).Replace('\\', '/')).Order(StringComparer.Ordinal) : [];
    public IEnumerable<string> InLibrary => Files(Movies).Concat(Files(Series));

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        Directory.Delete(Root, true);
    }
}

/// <summary>A library that knows what it has, and deletes real files. While somebody holds a title it doesn't.</summary>
sealed class Shelf : ILibrary
{
    public List<LibraryFolder> All { get; } = [];
    public ConcurrentDictionary<string, Holding> Holdings { get; } = new();
    public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LibraryFolder>>([.. All]);
    public Task<Holding?> Of(string titleId, CancellationToken cancel = default) => Task.FromResult(Holdings.GetValueOrDefault(titleId));
    readonly ConcurrentDictionary<string, SemaphoreSlim> turns = new();
    public TimeSpan Patience { get; set; } = TimeSpan.FromMilliseconds(100);

    /// <summary>For tests: something happens right before the first file goes.</summary>
    public Action<string>? Deleting { get; set; }

    /// <summary>For tests: a file with a second name somewhere, or one that can't be deleted.</summary>
    public HashSet<string> Shared { get; } = [];
    public HashSet<string> Stuck { get; } = [];

    public async Task<IDisposable> Hold(string titleId, CancellationToken cancel = default)
    {
        var turn = turns.GetOrAdd(titleId, _ => new(1));
        await turn.WaitAsync(cancel);
        return new Turned(turn);
    }

    sealed class Turned(SemaphoreSlim turn) : IDisposable { public void Dispose() => turn.Release(); }

    public async Task<Removal> Remove(string titleId, Shown shown, CancellationToken cancel = default)
    {
        var turn = turns.GetOrAdd(titleId, _ => new(1));
        if (!await turn.WaitAsync(Patience, cancel)) return new(0, [new(titleId, "movo is putting new files of this title in place. Try again when that is done.")]);
        using var mine = new Turned(turn);
        var files = Holdings.GetValueOrDefault(titleId)?.Files ?? [];
        if (new Shown(files.Count, files.Sum(f => f.Size)) != shown) throw new Problem("changed", "This changed since you looked. Look again before you delete.", status: 409);
        Deleting?.Invoke(titleId);
        foreach (var f in files.Where(f => !Stuck.Contains(f.Path))) File.Delete(f.Path);
        if (files.Where(f => Stuck.Contains(f.Path)).ToArray() is { Length: > 0 } left) { Holdings[titleId] = new(titleId, left); return new(0, [.. left.Select(f => new KeptFile(f.Path, "movo isn't allowed to delete it."))]); }
        Holdings.TryRemove(titleId, out _);
        return new(files.Where(f => !Shared.Contains(f.Path)).Sum(f => f.Size), []);
    }

    /// <summary>For tests: how long the disk takes to say what a title would give.</summary>
    public TimeSpan Slow { get; set; }

    public async Task<IReadOnlyDictionary<string, long>> Frees(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default) =>
        await Task.Delay(Slow, cancel).ContinueWith<IReadOnlyDictionary<string, long>>(_ => titleIds.ToDictionary(i => i, i => Holdings.GetValueOrDefault(i)?.Files.Where(f => !Shared.Contains(f.Path)).Sum(f => f.Size) ?? 0), cancel);

    Task<IReadOnlyList<Holding>> ILibrary.All(CancellationToken cancel) => Task.FromResult<IReadOnlyList<Holding>>([.. Holdings.Values]);

    public Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default)
    {
        Holdings.AddOrUpdate(titleId, new Holding(titleId, files), (_, old) => old with { Files = [.. old.Files.Where(f => !replaced.Contains(f.Path) && files.All(n => n.Path != f.Path)), .. files] });
        return Task.CompletedTask;
    }
}

sealed class PowerCut : Exception;

/// <summary>Somebody in front of a player. Waits: for the next part of the film.</summary>
sealed class Somebody : IWatched
{
    public bool Now { get; set; }
    public bool Waits { get; set; }
}

sealed class Clock : TimeProvider
{
    public DateTimeOffset Now { get; set; } = new(2026, 12, 27, 12, 0, 0, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => Now;
}

/// <summary>A download app that is made up. It keeps its own list, puts real files on the disk, and remembers what it was asked to do.</summary>
sealed class Torrents : IApp
{
    public ConcurrentDictionary<string, Download> All { get; } = new();
    public ConcurrentDictionary<string, Dictionary<string, byte[]>> Inside { get; } = new();
    public ConcurrentQueue<string> Did { get; } = new();
    public List<Handover> Added { get; } = [];
    public Func<string, string> Real { get; set; } = p => p;
    public bool Away { get; set; }

    /// <summary>For tests: somebody does something to the test file while the app looks for it.</summary>
    public Action<string>? Looking { get; set; }

    /// <summary>It takes the download, and the answer gets lost.</summary>
    public bool LosesAnswer { get; set; }

    void Check() { if (Away) throw new Problem("no-answer", "Nothing answers at this address."); }

    public Task<IReadOnlyList<Download>> List(CancellationToken cancel = default) { Check(); return Task.FromResult<IReadOnlyList<Download>>([.. All.Values.Where(d => d.Category == "movo")]); }

    public Task<string> Add(Handover what, CancellationToken cancel = default)
    {
        Check();
        var hash = what.File is null ? TorrentFile.MagnetHash(what.Magnet!) : TorrentFile.Hash(what.File);
        if (All.TryGetValue(hash, out var there)) return there.Category == "movo" ? Task.FromResult(hash) : throw new Problem("client", "qBittorrent has this download already, but not in the category movo.");
        Added.Add(what);
        All[hash] = new(hash, what.Name, 0, 1000, 0, null, what.Paused ? "paused" : "waiting", "Waiting for somebody who shares it") { Category = "movo", Folder = what.Folder };
        if (!LosesAnswer) return Task.FromResult(hash);
        Away = true;
        throw new Problem("no-answer", "Nothing answered in time.");
    }

    public void Finish(string id, Dictionary<string, byte[]> files, double ratio = 0, TimeSpan shared = default)
    {
        var d = All[id];
        Inside[id] = files;
        foreach (var (name, content) in files)
        {
            var path = Path.Combine(Real(d.Folder!), name);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, content);
        }

        All[id] = d with { Progress = 1, State = "done", Shares = true, Detail = "Complete, and sharing", Size = files.Values.Sum(f => (long)f.Length), Ratio = ratio, Shared = shared };
    }

    public void Now(string id, Func<Download, Download> change) => All[id] = change(All[id]);
    public Task Pause(string id, CancellationToken cancel = default) { Check(); Did.Enqueue($"pause {id}"); Now(id, d => d with { State = "paused" }); return Task.CompletedTask; }
    public Task Resume(string id, CancellationToken cancel = default) { Check(); Did.Enqueue($"resume {id}"); Now(id, d => d with { State = "waiting" }); return Task.CompletedTask; }
    public Task<string> Retry(string id, CancellationToken cancel = default) { Check(); Did.Enqueue($"retry {id}"); Now(id, d => d with { State = "waiting" }); return Task.FromResult(id); }

    public Task Remove(string id, bool files, CancellationToken cancel = default)
    {
        Check();
        if (!All.TryRemove(id, out var d)) throw new Problem("not-ours", "movo only touches downloads in its own category.");
        Did.Enqueue($"remove {id} {(files ? "with files" : "without files")}");
        if (files) foreach (var name in Inside.GetValueOrDefault(id)?.Keys.ToArray() ?? []) File.Delete(Path.Combine(Real(d.Folder!), name));
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<AppFile>?> Files(string id, CancellationToken cancel = default) { Check(); return Task.FromResult<IReadOnlyList<AppFile>?>([.. Inside[id].Select(f => new AppFile(f.Key, f.Value.Length))]); }
    public Task<IReadOnlyList<Held>> Holds(CancellationToken cancel = default) { Check(); return Task.FromResult<IReadOnlyList<Held>>([.. All.Values.Select(d => new Held(d.Id, $"{d.Folder}/{(Inside.GetValueOrDefault(d.Id)?.Keys.First() ?? d.Name).Split('/')[0]}", d.Progress >= 1))]); }
    public Task<string?> Sees(string file, IReadOnlyList<string> folders, CancellationToken cancel = default)
    {
        var found = folders.FirstOrDefault(f => File.Exists(Path.Combine(Real(f), Path.GetFileName(file))));
        Looking?.Invoke(file);
        return Task.FromResult(found);
    }

    public Task Tag(string id, IReadOnlyList<string> tags, IReadOnlyList<string> before, CancellationToken cancel = default) { Did.Enqueue($"tags {string.Join(',', tags)}"); return Task.CompletedTask; }

    /// <summary>For tests: whether it moves what is running to another folder.</summary>
    public bool Shifts { get; set; } = true;
    public Task<bool> Shift(IReadOnlyCollection<string> ids, string folder, bool unfinished, CancellationToken cancel = default) { Did.Enqueue($"shift {string.Join(',', ids)} to {folder}{(unfinished ? " unfinished" : "")}"); return Task.FromResult(Shifts); }
    public void Dispose() { }
}

sealed class Titles : ICatalogue
{
    static TitleInfo Movie(int id, string name, int year, int minutes, string language, string[] genres, params string[] others) => new($"m-{id}", TitleKind.Movie, name, others.FirstOrDefault() ?? name, year, others, [], language, null, null, minutes, new(year, 6, 1)) { Genres = genres };

    static readonly TitleInfo[] All =
    [
        Movie(666277, "Past Lives", 2023, 106, "en", ["Drama", "Romance"]), Movie(438631, "Dune", 2021, 155, "en", ["Science Fiction"]), Movie(841, "Dune", 1984, 137, "en", ["Science Fiction"]),
        Movie(346648, "Paddington 2", 2017, 103, "en", ["Family", "Comedy"]), Movie(116149, "Paddington", 2014, 95, "en", ["Family", "Comedy"]), Movie(354912, "Coco", 2017, 105, "en", ["Family", "Animation"]),
        Movie(531428, "Portrait of a Lady on Fire", 2019, 120, "fr", ["Drama"], "Portrait de la jeune fille en feu"), Movie(496243, "Parasite", 2019, 133, "ko", ["Thriller"], "기생충", "Élősködők"),
        new("s-95480", TitleKind.Series, "Slow Horses", "Slow Horses", 2022, [], [new(1, 6, new(2022, 4, 1)), new(2, 6, new(2022, 12, 2))], "en", null, null, 50, new(2022, 4, 1)) { Genres = ["Drama"] },
        new("s-1", TitleKind.Series, "Still Airing", "Still Airing", 2026, [], [new(1, 6, new(2026, 12, 7))], "en", null, null, 50, new(2026, 12, 7)),
    ];

    public static TitleInfo Of(string id) => All.First(t => t.Id == id);
    public Task<TitleInfo> Title(string titleId, CancellationToken cancel = default) => Task.FromResult(All.FirstOrDefault(t => t.Id == titleId) ?? throw Problem.Missing("movo doesn't know this title."));

    public Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel = default) =>
        Task.FromResult<IReadOnlyList<TitleGuess>>([.. All.Where(t => kind is null || t.Kind == kind).Where(t => Downloads.Names.Fits(name, t)).Select(t => new TitleGuess(t, year == t.Year ? 1 : .6)).OrderByDescending(g => g.Sure)]);

    // One episode a week
    public async Task<IReadOnlyList<EpisodeInfo>> Episodes(string titleId, int season, CancellationToken cancel = default) => (await Title(titleId, cancel)).Seasons.FirstOrDefault(s => s.Number == season) is { } s ? [.. Enumerable.Range(1, s.Episodes).Select(n => new EpisodeInfo(season, n, $"Episode {n}", s.Airs?.AddDays(7 * (n - 1))))] : [];
}

/// <summary>Reads release names well enough for these tests. The real reader is tested by its own part. MOVO_NAMES with the path of a built Movo.Indexers.dll uses that one.</summary>
sealed partial class Names : IReleases
{
    [GeneratedRegex(@"^(?<t>.+?)(?:[. ]\(?(?<y>(?:19|20)\d\d)\)?|[. ]S(?<s>\d\d)(?:E(?<e>\d\d)(?:-?E(?<f>\d\d))?)?|[. ]\d{3,4}p)(?:[. ]|$)")] private static partial Regex Whole();

    public static readonly Func<string, ReleaseFacts>? Real = Environment.GetEnvironmentVariable("MOVO_NAMES") is { Length: > 0 } dll
        ? System.Reflection.Assembly.LoadFrom(dll).GetType("Movo.Indexers.ReleaseName", true)!.GetMethod("Read")!.CreateDelegate<Func<string, ReleaseFacts>>() : null;

    public ReleaseFacts Read(string name)
    {
        if (Real is not null) return Real(name);
        var m = Whole().Match(name);
        int? Int(string g) => m.Groups[g].Success ? int.Parse(m.Groups[g].Value) : null;
        List<int> episodes = Int("e") is { } e ? [.. Enumerable.Range(e, (Int("f") ?? e) - e + 1)] : [];
        return new(m.Success ? m.Groups["t"].Value.Replace('.', ' ') : name.Replace('.', ' '), Int("y"), name.Contains("2160p") ? 2160 : name.Contains("1080p") ? 1080 : name.Contains("720p") ? 720 : null, name.Contains("BluRay") ? "BluRay" : name.Contains("WEB") ? "WEB-DL" : null, null, name.Contains("HDR"), false, null,
            [.. new[] { ("HUN", "Hungarian"), ("GERMAN", "German"), ("FRENCH", "French") }.Where(x => name.Contains(x.Item1)).Select(x => x.Item2)], Int("s") is { } s ? [s] : [], episodes, null, false);
    }

    public Task<Found> Search(Wanted wanted, CancellationToken cancel = default) => throw new NotSupportedException();
    public IReadOnlyList<OfferView> Judge(IReadOnlyList<OfferView> offers, Wanted wanted) => offers;
    public Task<Grab> Fetch(string offerId, CancellationToken cancel = default) => throw new NotSupportedException();
    public Task<OfferView> FromLink(string link, Wanted wanted, CancellationToken cancel = default) => throw new NotSupportedException();
}
