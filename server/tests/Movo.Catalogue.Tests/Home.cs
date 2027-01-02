using System.Reflection;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Catalogue.Tests;

sealed class Clock : TimeProvider
{
    public TimeSpan Ahead { get; set; }
    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Ahead;
}

/// <summary>Counts what the database is asked.</summary>
sealed class Questions : ILoggerProvider, ILogger
{
    int count;
    public int Count => count;
    /// <summary>Hears every question after it was answered. A test can stop movo at one.</summary>
    public Action<string>? Heard { get; set; }
    public ILogger CreateLogger(string category) => this;
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    public bool IsEnabled(LogLevel level) => true;
    public void Log<TState>(LogLevel level, EventId what, TState state, Exception? e, Func<TState, Exception?, string> say) { if (what.Id != RelationalEventId.CommandExecuted.Id) return; Interlocked.Increment(ref count); Heard?.Invoke(say(state, e)); }
    public void Dispose() { }
}

sealed class Ears : IHandle<LibraryChanged>, IHandle<Reachable>
{
    public List<string> Heard { get; } = [];
    public int Folders { get; private set; }
    public Task Handle(Reachable happened, CancellationToken cancel)
    {
        Assert.Equal(ReachableKind.Folder, happened.Kind);
        lock (Heard) Folders++;
        return Task.CompletedTask;
    }

    public Task Handle(LibraryChanged happened, CancellationToken cancel)
    {
        lock (Heard) Heard.AddRange(happened.TitleIds);
        return Task.CompletedTask;
    }
}

/// <summary>Reads names like the stand-in, and tells the test about each one.</summary>
public class Reader : DispatchProxy
{
    readonly StandInReleases names = new();
    public Action? Heard { get; set; }
    protected override object? Invoke(MethodInfo? method, object?[]? with)
    {
        if (method!.Name == nameof(IReleases.Read)) Heard?.Invoke();
        return method.Invoke(names, with);
    }
}

/// <summary>A disk whose size and rights a test can change.</summary>
sealed class TestDisk : Disk
{
    public long Total { get; set; } = 4_000_000_000_000;
    public HashSet<string> ReadOnly { get; } = [];
    public bool Container { get; set; }
    public override bool InContainer => Container;
    public string[]? Has { get; set; }
    public override IReadOnlyList<string> Places() => Has ?? base.Places();
    public override (long Free, long Total)? Room(string path) => (Total / 2, Total);
    /// <summary>A network disk that went away: a question about this folder waits until the test lets go.</summary>
    public string? Hangs { get; set; }
    public ManualResetEventSlim LetGo { get; } = new();
    public override bool CanWrite(string folder)
    {
        if (folder == Hangs) LetGo.Wait();
        return !ReadOnly.Contains(folder) && base.CanWrite(folder);
    }
}

/// <summary>What Downloads knows about the disks.</summary>
sealed class TestDisks : IDisks
{
    public List<NamedDisk> All { get; } = [];
    public IReadOnlyList<NamedDisk> Named() => All;
}

/// <summary>How long the videos run, as Downloads would read it from the files. A film nobody gave a length doesn't say.</summary>
sealed class TestLengths : ILengths
{
    public Dictionary<string, int> All { get; } = [];
    public int? Minutes(string path) => All.TryGetValue(path, out var m) ? m : null;
}

/// <summary>Makes pictures smaller as Play would, but only pretends to. A test says what comes of it.</summary>
sealed class TestPress : IPress
{
    public static readonly byte[] Small = [.. "small"u8];
    public Pressed Says { get; set; } = Pressed.Made;
    /// <summary>The files it was asked for, by their names.</summary>
    public List<string> Asked { get; } = [];
    /// <summary>How wide the last one may be at most.</summary>
    public int Most { get; private set; }
    /// <summary>Somebody watches a film.</summary>
    public bool Busy { get; set; }
    /// <summary>Somebody begins one as soon as movo is in the middle of something.</summary>
    public bool Begins { get; set; }
    /// <summary>A program runs, for something movo does by itself.</summary>
    public bool Works { get; set; }
    public Task<bool> Ready(CancellationToken cancel) => Task.FromResult(!Busy && !Works);
    public bool Quiet => !Busy && !Begins;

    public async Task<Pressed> Press(string from, string to, int wide, int high, int most, CancellationToken cancel)
    {
        Most = most;
        Assert.NotNull(Art.Look(await System.IO.File.ReadAllBytesAsync(from, cancel)));
        Asked.Add(Path.GetFileName(to));
        if (Says is Pressed.Made) await System.IO.File.WriteAllBytesAsync(to, Small, cancel);
        return Says;
    }
}

/// <summary>Which titles have a short piece of film. A test says which.</summary>
sealed class TestGlimpses : IGlimpses
{
    public HashSet<string> Some { get; } = [];
    /// <summary>All that movo said somebody looks at.</summary>
    public List<string> Asked { get; } = [];

    public void Miss(IReadOnlyCollection<string> titleIds) => Asked.AddRange(titleIds);
    public bool Has(string titleId) => Some.Contains(titleId);
}

/// <summary>What movo has read in the files, by their names. A test says it, and a file that isn't in here wasn't read yet.</summary>
sealed class TestFilms : IFilms
{
    public Dictionary<string, FilmFacts?> Some { get; } = [];
    /// <summary>What the page said about each file it asked for.</summary>
    public List<(string Name, long Size, DateTimeOffset ChangedAt)> Asked { get; } = [];

    public bool Read(string path, long size, DateTimeOffset changedAt, out FilmFacts? found)
    {
        Asked.Add((Path.GetFileName(path), size, changedAt));
        return Some.TryGetValue(Path.GetFileName(path), out found);
    }
}

/// <summary>What lies beside the films. Null until a test says that movo looked.</summary>
sealed class TestWords : ISubtitles
{
    public Dictionary<string, (bool Any, bool Sounds)>? Here { get; set; }
    /// <summary>What each person misses.</summary>
    public Func<Caller, IReadOnlyDictionary<string, SubtitleLack>> Lacks { get; set; } = _ => new Dictionary<string, SubtitleLack>();

    public Task<IReadOnlyDictionary<string, (bool Any, bool Sounds)>> Beside(string titleId, CancellationToken cancel = default) => Task.FromResult<IReadOnlyDictionary<string, (bool Any, bool Sounds)>>(Here ?? []);
    public Task<IReadOnlyDictionary<string, SubtitleLack>> Lacking(Caller who, CancellationToken cancel = default) => Task.FromResult(Lacks(who));
    public Task<IReadOnlyDictionary<string, string>?> Behind(string titleId, IReadOnlyCollection<string> personIds, bool now, CancellationToken cancel = default) => throw new NotSupportedException();
    public Task<IReadOnlyList<PlayFind>?> Finds(string titleId, int? season, int? episode, Caller who, CancellationToken cancel = default) => throw new NotSupportedException();
}

/// <summary>movo with the real Catalogue, an invented TMDB, and a folder for films. Restart keeps the data and the films.</summary>
sealed class Home : IAsyncDisposable
{
    public const string Key = "test-key-0123456789";
    readonly string folder = Directory.CreateTempSubdirectory("movo-home-").FullName;
    readonly WebApplication outside;
    readonly string[] settings;

    public FakeTmdb Tmdb { get; } = new();
    public Clock Clock { get; } = new();
    public Ears Ears { get; } = new();
    public Questions Questions { get; } = new();
    public TestDisk Disk { get; } = new();
    public TestDisks Disks { get; } = new();
    public TestLengths Lengths { get; } = new();
    public TestPress Press { get; } = new();
    public TestGlimpses Glimpses { get; } = new();
    public TestFilms Films { get; } = new();
    public TestWords Words { get; } = new();
    public IReleases Names { get; } = DispatchProxy.Create<IReleases, Reader>();
    public TestApp App { get; private set; } = null!;
    public string Movies => Path.Combine(folder, "Movies");
    public string Series => Path.Combine(folder, "Series");

    Home(string[] settings)
    {
        this.settings = settings;
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Logging.ClearProviders();
        outside = builder.Build();
        Tmdb.Map(outside.MapGroup("/tmdb"));
        Directory.CreateDirectory(Movies);
        Directory.CreateDirectory(Series);
    }

    public static async Task<Home> Start(bool key = true, params string[] settings)
    {
        var home = new Home([.. settings, .. key ? [$"--Outside:TmdbKey={Key}"] : Array.Empty<string>()]);
        await home.outside.StartAsync();
        await home.Boot();
        return home;
    }

    async Task Boot() => App = await TestApp.Start([new CatalogueModule()], s =>
    {
        s.AddHttpClient(Catalogue.Tmdb.Client).ConfigurePrimaryHttpMessageHandler(() => outside.GetTestServer().CreateHandler());
        s.AddLogging(l => l.AddProvider(Questions).AddFilter<Questions>("Microsoft.EntityFrameworkCore.Database.Command", LogLevel.Information));
        s.AddSingleton<TimeProvider>(Clock).AddSingleton<IHandle<LibraryChanged>>(Ears).AddSingleton<IHandle<Reachable>>(Ears).AddSingleton<Disk>(Disk).AddSingleton(Names).AddSingleton<IDisks>(Disks).AddSingleton<IPress>(Press).AddSingleton<IGlimpses>(Glimpses).AddSingleton<IFilms>(Films).AddSingleton<ISubtitles>(Words).AddSingleton<ILengths>(Lengths);
    }, [$"--data={Path.Combine(folder, "data")}", "--Outside:Tmdb=http://localhost/tmdb/", "--Outside:TmdbImages=http://localhost/tmdb/", .. settings]);

    public async Task Restart()
    {
        await Saved();
        await App.DisposeAsync();
        await Boot();
    }

    /// <summary>Makes a file as large as a film, without taking the room of one.</summary>
    public static string File(string path, double gb = 2, DateTime? at = null)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using (var f = System.IO.File.Create(path)) f.SetLength((long)(gb * 1e9));
        System.IO.File.SetLastWriteTimeUtc(path, at ?? new DateTime(2025, 1, 2, 3, 4, 5, DateTimeKind.Utc));
        return path;
    }

    /// <summary>A file that begins with these bytes, and is as large as it has to be without taking the room.</summary>
    public static string File(string path, byte[] start, double mb)
    {
        File(path, mb / 1000);
        using (var f = System.IO.File.OpenWrite(path)) f.Write(start);
        System.IO.File.SetLastWriteTimeUtc(path, new DateTime(2025, 1, 2, 3, 4, 5, DateTimeKind.Utc));
        return path;
    }

    public string Movie(string name, double gb = 2, DateTime? at = null) => File(Path.Combine(Movies, name), gb, at);
    public string Episode(string name, double gb = 1, DateTime? at = null) => File(Path.Combine(Series, name), gb, at);

    public Scan Scan => App.Services.GetRequiredService<Scan>();
    public Library Library => App.Services.GetRequiredService<Library>();

    public async Task<LibraryFolderView> Use(string path, TitleKind kind, string? tag = null) => await (await App.SignIn("Nora", Role.Owner)).Send("POST", "/api/library/folders", new LibraryFolderForm(path, kind, tag)).Read<LibraryFolderView>();

    public async Task Look() => await Scan.Round(default);

    /// <summary>Both folders, read once.</summary>
    public async Task Both()
    {
        await Use(Movies, TitleKind.Movie);
        await Use(Series, TitleKind.Series);
        await Look();
    }

    /// <summary>movo answers first and saves what TMDB said a moment later. On a busy computer that moment is long.</summary>
    Task Saved() => App.Services.GetRequiredService<Tmdb>().Settled().WaitAsync(TimeSpan.FromSeconds(20));

    public async Task<T> Data<T>(Func<Db, Task<T>> ask)
    {
        await Saved();
        await using var db = await App.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
        return await ask(db);
    }

    public Task<List<HeldRow>> Rows() => Data(db => db.Set<HeldRow>().AsNoTracking().OrderBy(r => r.Path).ToListAsync());
    public async Task<string?> TitleOf(string path) => (await Rows()).Single(r => r.Path == path).TitleId;
    public async Task<string> EpisodesOf(string path) => string.Join(' ', (await Rows()).Single(r => r.Path == path).Episodes.Select(e => $"{e.Season}x{e.Number}"));

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        await outside.DisposeAsync();
        Directory.Delete(folder, recursive: true);
    }
}
