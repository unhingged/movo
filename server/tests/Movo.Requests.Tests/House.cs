using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>A clock a test moves by hand. Its zone is two hours ahead, so a day doesn't begin where UTC says.</summary>
public sealed class Clock : TimeProvider
{
    public DateTimeOffset Now { get; set; } = new(2026, 12, 27, 19, 40, 0, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => Now;
    public override TimeZoneInfo LocalTimeZone { get; } = TimeZoneInfo.CreateCustomTimeZone("test", TimeSpan.FromHours(2), "test", "test");
}

/// <summary>Downloads as it promised to be: the row is saved before the app is called, Find knows it, and a second Start would be a second download.</summary>
public sealed class FakeDownloads : IDownloads
{
    public sealed record Row(string Id, string RequestId, string Name, Order Order);

    public ConcurrentDictionary<string, Row> Rows { get; } = new();
    public ConcurrentQueue<string> Said { get; } = new();
    public ConcurrentQueue<Row> Started { get; } = new();
    public Exception? Refuses { get; set; }
    /// <summary>It takes the release and then the connection is lost, so nobody hears the id.</summary>
    public bool LosesAnswer { get; set; }
    public Func<Row, Task>? OnStart { get; set; }
    public ConcurrentDictionary<string, CopyingView> Copies { get; } = new();
    public CopyingView? Copying(string downloadId) => Copies.GetValueOrDefault(downloadId);
    public bool Silent { get; set; }
    public long Free { get; set; } = 1_840_000_000_000;
    /// <summary>Files that were there before movo.</summary>
    public HashSet<string> Older { get; } = [];
    public Task<IReadOnlyList<string>> Ours(IReadOnlyCollection<string> paths, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<string>>([.. paths.Where(x => !Older.Contains(x))]);
    public List<LooseFile> Files { get; } = [];

    /// <summary>The film from before movo, as it lies on the disk now. Goes: what happens when it should go.</summary>
    public OldFilm? Film { get; set; }
    public Func<string, OldFilm, Task>? Goes { get; set; }
    public Task<OldFilm?> FromBefore(string titleId, CancellationToken cancel = default) => Task.FromResult(Film);
    public Task LetGo(string downloadId, OldFilm film, CancellationToken cancel = default) => Goes!(downloadId, film);
    /// <summary>The folders with a quality of their own. The first of a kind is where a title goes when nobody chose one.</summary>
    public List<LibraryFolder> Folders { get; } = [];
    public Task<LibraryFolder?> FolderOf(TitleInfo title, string? chosen, CancellationToken cancel = default) =>
        Task.FromResult(Folders.FirstOrDefault(f => f.Id == chosen && f.Kind == title.Kind) ?? Folders.FirstOrDefault(f => f.Kind == title.Kind));
    int n;

    public async Task<string> Start(Grab grab, Order order, CancellationToken cancel = default)
    {
        if (Refuses is not null) throw Refuses;
        var row = new Row($"d{Interlocked.Increment(ref n)}", order.RequestId, grab.Name, order);
        Rows[row.Id] = row;
        Started.Enqueue(row);
        if (OnStart is not null) await OnStart(row);
        if (LosesAnswer) throw new HttpRequestException("lost");
        return row.Id;
    }

    public Problem? RefusesFile { get; set; }
    public Task<string> Use(string path, Order order, CancellationToken cancel = default) => RefusesFile is not null ? throw RefusesFile : Start(new(Protocol.Torrent, path, null, null, null), order, cancel);

    public Task<string?> Find(string requestId, string name, CancellationToken cancel = default) =>
        Silent ? throw new HttpRequestException("silent") : Task.FromResult(Rows.Values.FirstOrDefault(r => r.RequestId == requestId && r.Name == name)?.Id);

    public Task Pause(string downloadId, CancellationToken cancel = default) => Say($"pause {downloadId}");
    public Task Resume(string downloadId, CancellationToken cancel = default) => Say($"resume {downloadId}");

    public Task Remove(string downloadId, CancellationToken cancel = default)
    {
        if (!Silent) Rows.TryRemove(downloadId, out _);
        return Say($"remove {downloadId}");
    }

    public Task<Room> RoomFor(TitleKind kind, long size, CancellationToken cancel = default) => Task.FromResult(new Room(kind is TitleKind.Movie ? "/media/Movies" : "/media/Series", Free, size <= Free));
    public Task<IReadOnlyList<LooseFile>> Loose(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LooseFile>>(Files);

    Task Say(string what)
    {
        if (Silent) throw new Problem("client", "qBittorrent doesn't answer.");
        Said.Enqueue(what);
        return Task.CompletedTask;
    }
}

/// <summary>Indexers with a list a test writes. Names are read the simple way: S02, S02E05, 1080p, HUN.</summary>
public sealed partial class FakeReleases : IReleases
{
    public List<(string Name, double Gb)> Has { get; } = [];
    public ConcurrentQueue<Wanted> Searches { get; } = new();
    public ConcurrentQueue<string> Fetched { get; } = new();
    public bool Silent { get; set; }
    public int Asked { get; set; } = 3;
    public HashSet<string> Expired { get; } = [];
    public HashSet<string> Broken { get; } = [];
    /// <summary>Its search works, but it gives no files.</summary>
    public bool Away { get; set; }
    public QualityChoices Own { get; set; } = QualityChoices.Usual;
    public Task<QualityChoices> Choices(TitleKind kind, CancellationToken cancel = default) => Task.FromResult(Own);
    /// <summary>What a quality that isn't one of the three takes.</summary>
    public Func<string, Func<OfferView, bool>?>? Judges { get; set; }
    /// <summary>Happens once an indexer was asked and before movo hears the answer.</summary>
    public Func<Task>? OnSearch { get; set; }
    int round;

    [GeneratedRegex(@"S(\d+)(?:-S(\d+))?((?:E\d+)*)")]
    private static partial Regex Part();

    public ReleaseFacts Read(string name)
    {
        var m = Part().Match(name);
        List<int> seasons = [], episodes = [];
        if (m.Success)
        {
            var a = int.Parse(m.Groups[1].Value);
            seasons = [.. Enumerable.Range(a, (m.Groups[2].Success ? int.Parse(m.Groups[2].Value) : a) - a + 1)];
            episodes = [.. m.Groups[3].Value.Split('E', StringSplitOptions.RemoveEmptyEntries).Select(int.Parse)];
        }

        return new(Regex.Split(name, @"\.(S\d|\d{4})")[0].Replace('.', ' '), null, name.Contains("2160p") ? 2160 : name.Contains("1080p") ? 1080 : 720, "WEB-DL", "x265", name.Contains("HDR"), false, null, name.Contains("HUN") ? ["English", "Hungarian"] : ["English"], seasons, episodes, name.Split('-')[^1], false);
    }

    OfferView Offer(string name, double gb) => new($"{name}#{round}", name, "northlight", "Northlight", Protocol.Torrent, (long)(gb * 1e9), 40, new(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), Read(name), true, 0, [], []);

    public async Task<Found> Search(Wanted wanted, CancellationToken cancel = default)
    {
        Searches.Enqueue(wanted);
        round++;
        if (OnSearch is { } happens) await happens();
        if (Silent) return new([], Asked, 0);
        var name = wanted.Title.Name.Replace(' ', '.');
        return new Found(Judge([.. Has.Where(h => h.Name.StartsWith(name, StringComparison.Ordinal)).Select(h => Offer(h.Name, h.Gb))], wanted), Asked, Asked);
    }

    /// <summary>small: at most 1080p and 5 GB a piece. tv: 1080p and up, at most 20 GB a piece. best: 4K.</summary>
    public IReadOnlyList<OfferView> Judge(IReadOnlyList<OfferView> offers, Wanted wanted) => [.. offers.Select(o =>
    {
        var pieces = Math.Max(1, wanted.Seasons.Sum(s => wanted.Title.Seasons.First(x => x.Number == s).Episodes) + wanted.Episodes.Count);
        List<string> no = [];
        var q = wanted.QualityId ?? "tv";
        if (Judges?.Invoke(q) is { } takes && !takes(o)) no.Add("It isn't what this quality takes");
        if (q == "tv" && o.Facts.Resolution < 1080) no.Add("720p isn't in \"Good on a TV\"");
        if (q == "best" && o.Facts.Resolution < 2160) no.Add("Not 4K");
        if (q == "small" && o.Size / pieces > 5e9) no.Add("Larger than your limit");
        if (wanted.Languages.Count > 0 && !wanted.Languages.Any(o.Facts.Languages.Contains)) no.Add($"No {wanted.Languages[0]} sound");
        return o with { Fits = no.Count == 0, WhyNot = no, Why = no.Count == 0 ? ["1080p"] : [], Score = o.Facts.Resolution ?? 0 };
    }).OrderByDescending(o => o.Fits).ThenByDescending(o => o.Score)];

    public Task<Grab> Fetch(string offerId, CancellationToken cancel = default)
    {
        Fetched.Enqueue(offerId);
        var name = offerId.Split('#')[0];
        if (Expired.Contains(offerId)) throw new Problem("offer-gone", "This release was found more than an hour ago. Search again.");
        if (Away) throw new Problem("site", "Northlight didn't answer in time. Try again, or take another release.");
        return Broken.Contains(name) ? throw new Problem("not-a-torrent", "The file that came back isn't a torrent. Try another release.") : Task.FromResult(new Grab(Protocol.Torrent, name, [1, 2, 3], null, null));
    }

    public Task<OfferView> FromLink(string link, Wanted wanted, CancellationToken cancel = default) =>
        link.StartsWith("magnet:", StringComparison.Ordinal) ? Task.FromResult(Judge([Offer(link.Split("dn=")[1], 8)], wanted)[0] is var o && o.Name.StartsWith(wanted.Title.Name.Replace(' ', '.'), StringComparison.Ordinal) ? o : o with { Fits = false, WhyNot = [$"Its name doesn't say {wanted.Title.Name}"] }) : throw new Problem("link", "This isn't a link movo can use.");
}

/// <summary>The whole of Requests, with everything around it made up. Restart throws away all that isn't in the database.</summary>
public sealed class House : IAsyncDisposable
{
    public Clock Clock { get; } = new();
    public FakeDownloads Downloads { get; } = new();
    public FakeReleases Releases { get; } = new();
    public TestApp App { get; private set; } = null!;

    public StandInNotify Notify => (StandInNotify)App.Services.GetRequiredService<INotify>();
    public StandInLibrary Library => (StandInLibrary)App.Services.GetRequiredService<ILibrary>();
    public HttpClient Nora { get; private set; } = null!;
    public HttpClient Aron { get; private set; } = null!;
    public HttpClient Lili { get; private set; } = null!;
    public HttpClient Mate { get; private set; } = null!;

    public static async Task<House> Open(Action<IServiceCollection>? change = null)
    {
        var h = new House();
        h.Releases.Has.AddRange([("Past.Lives.2023.1080p.WEB-DL-ONE", 8), ("Past.Lives.2023.1080p.BluRay-TWO", 12), ("Past.Lives.2023.720p.WEB-DL-THREE", 2),
            ("Parasite.2019.2160p.HDR.HUN-ONE", 15), ("Parasite.2019.1080p-TWO", 6),
            ("Slow.Horses.S01.1080p-ONE", 12), ("Slow.Horses.S02.1080p-ONE", 12), ("Slow.Horses.S03.1080p-ONE", 12), ("Slow.Horses.S04.1080p-ONE", 12)]);
        h.App = await TestApp.Start([new RequestsModule()], s =>
        {
            s.Replace(ServiceDescriptor.Singleton<TimeProvider>(h.Clock));
            s.Replace(ServiceDescriptor.Singleton<IDownloads>(h.Downloads));
            s.Replace(ServiceDescriptor.Singleton<IReleases>(h.Releases));
            change?.Invoke(s);
        });
        h.Nora = await h.App.SignIn("Nora", Role.Owner);
        h.Aron = await h.App.SignIn("Aron");
        h.Lili = await h.App.SignIn("Lili");
        h.Mate = await h.App.SignIn("Mate", Role.Viewer);
        return h;
    }

    // ---------- The engine ----------

    Engine? engine;

    /// <summary>movo stopped and started: a new engine, and nothing remembered. All other parts keep nothing between two calls.</summary>
    public void Restart()
    {
        App.Services.GetRequiredService<Eyes>().Clear();
        engine = ActivatorUtilities.CreateInstance<Engine>(App.Services);
    }

    public async Task Step(int times = 1)
    {
        for (var i = 0; i < times; i++)
        {
            await using var scope = App.Services.CreateAsyncScope();
            engine ??= App.Services.GetRequiredService<Engine>();
            await engine.Once(scope.ServiceProvider, default);
        }
    }

    /// <summary>Until nothing is due any more.</summary>
    public async Task Run()
    {
        for (var i = 0; i < 40; i++)
        {
            await Step();
            var now = Clock.Now;
            if (!await Db(db => db.Set<Request>().AnyAsync(r => r.DueAt <= now)) && !await Db(db => db.Set<Telling>().AnyAsync(t => t.After <= now))) return;
        }

        throw new InvalidOperationException("The engine never comes to rest.");
    }

    /// <summary>Lets the time for Undo pass, then runs.</summary>
    public async Task Settle()
    {
        Clock.Now += Course.UndoTime;
        await Run();
    }

    public async Task Later(TimeSpan t)
    {
        Clock.Now += t;
        await Run();
    }

    // ---------- What happens around it ----------

    public Task<T> Db<T>(Func<Db, Task<T>> look) => App.With(s => look(s.GetRequiredService<Db>()));
    public Task Say<T>(T happened) where T : notnull => App.Services.GetRequiredService<Bus>().Say(happened);
    public Task<Request> Request(string id) => Db(db => db.Set<Request>().Include(r => r.Askers).Include(r => r.Fetches).Include(r => r.Steps).AsNoTracking().FirstAsync(r => r.Id == id));
    public async Task<RequestState> State(string id) => (await Request(id)).State;
    /// <summary>As Notify tells it: a note that comes again with the same key reaches nobody twice.</summary>
    public IReadOnlyList<Note> Told(NoteKind kind) => [.. Notify.Told.Where(n => n.Kind == kind).DistinctBy(n => n.Key)];

    public static HeldFile File(string path, double gb, params EpisodeRef[] episodes) => new(path, (long)(gb * 1e9), new(null, null, 1080, "WEB-DL", "x265", false, false, null, ["English"], [], [], null, false), episodes);

    public async Task<string> Ask(HttpClient who, string titleId, int[]? seasons = null, EpisodeRef[]? episodes = null) =>
        (await who.Send("POST", "/api/requests", new AskFor(titleId, seasons, episodes, null)).Read<AskAnswer>()).RequestId;

    /// <summary>The download with this number: ready, and filed with these episodes.</summary>
    public async Task Land(FakeDownloads.Row row, params EpisodeRef[] episodes)
    {
        await Say(new DownloadFinished(row.Id, row.RequestId));
        await Say(new DownloadLanded(row.Id, row.RequestId, row.Order.Title.Id, [File($"/media/{row.Name}.mkv", 8, episodes)]));
    }

    public static EpisodeRef[] Season(int s, int from = 1, int to = 6) => [.. Enumerable.Range(from, to - from + 1).Select(n => new EpisodeRef(s, n))];

    public ValueTask DisposeAsync() => App.DisposeAsync();
}
