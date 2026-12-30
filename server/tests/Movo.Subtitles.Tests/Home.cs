using System.Collections.Concurrent;
using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Subtitles.Tests;

sealed class Clock : TimeProvider
{
    public TimeSpan Ahead { get; set; }
    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Ahead;
}

/// <summary>A library whose files are really on the disk.</summary>
sealed class Shelves : ILibrary
{
    public List<LibraryFolder> All { get; } = [];
    public ConcurrentDictionary<string, Holding> Holdings { get; } = new();
    public int Held;

    public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LibraryFolder>>(All);
    public Task<Holding?> Of(string titleId, CancellationToken cancel = default) => Task.FromResult(Holdings.GetValueOrDefault(titleId));
    public Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default) => throw new NotSupportedException();
    Task<IReadOnlyList<Holding>> ILibrary.All(CancellationToken cancel) => Task.FromResult<IReadOnlyList<Holding>>([.. Holdings.Values]);
    public Task<IDisposable> Hold(string titleId, CancellationToken cancel = default) { Interlocked.Increment(ref Held); return Task.FromResult<IDisposable>(new MemoryStream()); }
}

sealed class Askers : IRequests
{
    public ConcurrentDictionary<string, string[]> By { get; } = new();
    public ConcurrentQueue<(string Title, string Runs, string Plain)> Lines { get; } = new();
    public Task<IReadOnlyDictionary<string, RequestView>> Open(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default) => Task.FromResult<IReadOnlyDictionary<string, RequestView>>(new Dictionary<string, RequestView>());
    Task<IReadOnlyDictionary<string, IReadOnlyList<string>>> IRequests.Askers(IReadOnlyCollection<string> titleIds, CancellationToken cancel) => Task.FromResult<IReadOnlyDictionary<string, IReadOnlyList<string>>>(By.Where(b => titleIds.Contains(b.Key)).ToDictionary(b => b.Key, b => (IReadOnlyList<string>)b.Value));
    public Task Log(string titleId, string runs, string plain, CancellationToken cancel = default) { Lines.Enqueue((titleId, runs, plain)); return Task.CompletedTask; }
}

sealed class Player : IPlayer
{
    public ConcurrentQueue<string> Heard { get; } = new();
    public Task<bool> Connected(CancellationToken cancel = default) => Task.FromResult(true);
    public Task<JellyfinPerson?> SignIn(string name, string password, CancellationToken cancel = default) => Task.FromResult<JellyfinPerson?>(null);
    public Task<IReadOnlyList<JellyfinPerson>> People(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<JellyfinPerson>>([]);
    public Task<string?> LinkTo(string titleId, CancellationToken cancel = default) => Task.FromResult<string?>(null);
    public Task Changed(IReadOnlyList<string> here, IReadOnlyList<string> gone, CancellationToken cancel = default) { foreach (var h in here) Heard.Enqueue(Path.GetFileName(h)); return Task.CompletedTask; }
}

/// <summary>Everything movo writes down for whoever looks for mistakes.</summary>
sealed class Written : ILoggerProvider, ILogger
{
    public ConcurrentQueue<string> Lines { get; } = new();
    public ILogger CreateLogger(string category) => this;
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    public bool IsEnabled(LogLevel level) => true;
    public void Log<TState>(LogLevel level, EventId what, TState state, Exception? e, Func<TState, Exception?, string> say) => Lines.Enqueue($"{say(state, e)} {e}");
    public void Dispose() { }
}

/// <summary>Hears for which titles movo has looked.</summary>
sealed class Looked : IHandle<SubtitlesLooked>
{
    public ConcurrentQueue<string> Titles { get; } = new();
    public Task Handle(SubtitlesLooked happened, CancellationToken cancel) { Titles.Enqueue(happened.TitleId); return Task.CompletedTask; }
}

/// <summary>movo with subtitles, a disk with made-up films, and a made-up OpenSubtitles.com on this computer. Rounds run when a test says so.</summary>
sealed class Home : IAsyncDisposable
{
    public const string Password = "seven green umbrellas", Key = "made-up-key-of-this-home-3f7a", Given = "made-up-key-of-movo", Dune = "m-666277", Rain = "m-496243", Horses = "s-95480";
    static readonly StandInReleases Names = new();

    readonly string root = Directory.CreateTempSubdirectory("movo-subs-").FullName;
    WebApplication outside = null!;
    string[] settings = [];

    public TestApp App { get; private set; } = null!;
    public FakeOpenSubtitles Site { get; } = new();
    public Clock Clock { get; } = new();
    public Shelves Library { get; } = new();
    public Askers Requests { get; } = new();
    public Player Player { get; } = new();
    public Written Log { get; } = new();
    public Between Between { get; } = new();
    public Looked Looked { get; } = new();
    public StandInNotify Notify => (StandInNotify)App.Services.GetRequiredService<INotify>();
    public string Movies => Path.Combine(root, "Movies");
    public string Series => Path.Combine(root, "Series");
    public string Address { get; private set; } = "";
    public HttpClient Nora { get; private set; } = null!;

    /// <summary>given: movo was started with a key.</summary>
    public static async Task<Home> Open(bool signIn = true, string home = "hu", bool given = false)
    {
        var h = new Home();
        Directory.CreateDirectory(h.Movies);
        Directory.CreateDirectory(h.Series);
        h.Library.All.AddRange([new("movies", h.Movies, TitleKind.Movie, null, null), new("series", h.Series, TitleKind.Series, null, null)]);
        h.Site.Clock = h.Clock;
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Logging.ClearProviders();
        h.outside = builder.Build();
        h.Site.Map(h.outside.MapGroup($"/{h.Site.Name}"));
        await h.outside.StartAsync();
        h.Address = h.outside.Urls.Single();
        h.settings = [$"--data={Path.Combine(h.root, "data")}", $"--Outside:OpenSubtitles={h.Address}/opensubtitles", .. given ? [$"--{OpenSubtitles.Setting}={Given}"] : Array.Empty<string>()];
        await h.Boot();
        h.Nora = await h.App.SignIn("Nora", Role.Owner);
        if (!signIn) return h;
        await h.Start();
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Home: [home])).Read<SubtitleSettings>();
        await h.Round();
        return h;
    }

    async Task Boot() => App = await TestApp.Start([new SubtitlesModule()], s =>
    {
        s.AddSingleton<TimeProvider>(Clock).AddSingleton<ILibrary>(Library).AddSingleton<IRequests>(Requests).AddSingleton<IPlayer>(Player).AddSingleton<ITracks, Downloads.Tracks>().AddSingleton(Between).AddSingleton<IHandle<SubtitlesLooked>>(Looked).AddSingleton<ILoggerProvider>(Log);
        s.AddLogging(l => l.SetMinimumLevel(LogLevel.Trace));
    }, settings);

    /// <summary>As after a power cut: only what is on the disk is still there. more: what else it is started with from now on.</summary>
    public async Task Restart(params string[] more)
    {
        Between.Cut = null;
        settings = [.. settings, .. more];
        await App.DisposeAsync();
        await Boot();
        Nora = await App.SignIn("Nora", Role.Owner);
    }

    bool Fixed => App.Services.GetRequiredService<ISite>().Fixed;
    /// <summary>Without a key it puts in the one of this home, unless movo has one from the start.</summary>
    public Task<SubtitleTrial> Try(string user = "home", string password = Password, string? key = null) => Nora.Send("POST", "/api/subtitles/site/try", new SubtitleSignIn(user, password, key ?? (Fixed ? null : Key))).Read<SubtitleTrial>();

    public async Task<SubtitleSettings> Start(string user = "home", string password = Password, bool? old = null, string? key = null)
    {
        var tried = await Try(user, password, key);
        Assert.True(tried.Ticket is not null, $"{tried} {string.Join('\n', tried.Trial.Steps)}");
        return await Nora.Send("PUT", "/api/subtitles/site", new SubtitleStart(tried.Ticket!, old)).Read<SubtitleSettings>();
    }

    // ---------- Films ----------

    /// <summary>A film on the disk and in the library. In English unless a test says otherwise, with nothing inside.</summary>
    public string Film(string id = Dune, string name = "Dune (2021)", string[]? sound = null, FakeTrack[]? inside = null, double minutes = 100, int? mark = null, bool say = true)
    {
        var path = Path.Combine(Movies, name, $"{name}.mkv");
        Put(path, sound, inside, minutes, mark ?? N(id));
        Library.Holdings[id] = new(id, [new(path, new FileInfo(path).Length, Names.Read(name), [])]);
        if (say) Arrived(id);
        return path;
    }

    public static int N(string id) => int.Parse(id[2..]);

    static void Put(string path, string[]? sound, FakeTrack[]? inside, double minutes, int mark)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        File.WriteAllBytes(path, FakeWords.Film(minutes, sound ?? ["eng"], inside ?? [], mark));
    }

    public IReadOnlyList<string> Season(string id = Horses, int season = 1, int episodes = 3, FakeTrack[]? inside = null, double minutes = 50)
    {
        var files = Enumerable.Range(1, episodes).Select(n =>
        {
            var path = Path.Combine(Series, "Slow Horses", $"Season {season:00}", $"Slow Horses S{season:00}E{n:00}.mkv");
            Put(path, null, inside, minutes, season * 100 + n);
            return new HeldFile(path, new FileInfo(path).Length, Names.Read("Slow Horses"), [new(season, n)]);
        }).ToList();
        Library.Holdings.AddOrUpdate(id, new Holding(id, files), (_, old) => old with { Files = [.. old.Files, .. files] });
        Arrived(id);
        return [.. files.Select(f => f.Path)];
    }

    public void Arrived(string id) => App.Services.GetRequiredService<Survey>().Soon([id]);

    /// <summary>Hungarian ones that fit the film with this number, unless a test says otherwise.</summary>
    public FakeOpenSubtitles.File Offer(int id, string title = Dune, string language = "hu", IReadOnlyList<FakeLine>? lines = null, string? print = null, int? season = null, int? episode = null, double minutes = 100)
    {
        lines ??= FakeWords.Lines(language[..2], season is null ? N(title) : season.Value * 100 + episode!.Value, minutes);
        var file = new FakeOpenSubtitles.File(id, N(title), language, () => lines.Bytes()) { Release = $"Made.Up.{id}", Prints = print is null ? [] : [Shelf.Fingerprint(print)!], Season = season, Episode = episode };
        Site.All.Add(file);
        return file;
    }

    // ---------- Time ----------

    public Task Round() => App.With(async s => { await App.Services.GetRequiredService<Finder>().Once(s, default); return true; });

    public async Task After(TimeSpan time, int rounds = 1)
    {
        for (var i = 0; i < rounds; i++) { Clock.Ahead += time; await Round(); }
    }

    public async Task<T> Rows<T>(Func<Db, Task<T>> ask)
    {
        await using var db = await App.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
        return await ask(db);
    }

    // ---------- What is there ----------

    public static string Beside(string film, string end = ".hu.srt") => Path.ChangeExtension(film, null) + end;
    public IReadOnlyList<string> Files => [.. Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories).Where(f => !f.StartsWith(Path.Combine(root, "data"), StringComparison.Ordinal) && !f.EndsWith(".mkv", StringComparison.Ordinal)).Select(f => Path.GetFileName(f)!).Order(StringComparer.Ordinal)];
    public string Data => Path.Combine(root, "data");

    public Task<TitleSubtitles> Title(string id = Dune, HttpClient? who = null) => (who ?? Nora).Send("GET", $"/api/subtitles/titles/{id}").Read<TitleSubtitles>();
    public async Task<SubtitlePiece> Piece(string id = Dune, string language = "hu", int? episode = null, HttpClient? who = null) => (await Title(id, who)).Languages.Single(l => l.Language.Code == language).Pieces.Single(p => p.Episode == episode);
    public async Task<IReadOnlyList<SubtitleChange>> History() => (await Nora.Send("GET", "/api/subtitles/history").Read<SubtitleHistory>()).Changes;
    public int Searches => Site.Asked.Count(a => a.StartsWith("GET subtitles", StringComparison.Ordinal));

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        await outside.DisposeAsync();
        if (!OperatingSystem.IsWindows()) foreach (var d in Directory.EnumerateDirectories(root, "*", SearchOption.AllDirectories).Prepend(root)) File.SetUnixFileMode(d, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        Directory.Delete(root, true);
    }
}
