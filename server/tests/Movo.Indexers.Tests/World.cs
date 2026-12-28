using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;

namespace Movo.Tests;

public sealed class HandClock : TimeProvider
{
    public DateTimeOffset Now { get; set; } = new(2026, 12, 27, 12, 0, 0, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => Now;
    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
}

/// <summary>A movo with every made-up site on one server, at http://localhost/, and a clock that moves by hand. It writes down each request: which door it took, where to, and which cookies went along.</summary>
public sealed class World : IAsyncDisposable
{
    WebApplication outside = null!;
    readonly bool ownsOutside;

    public TestApp App { get; private set; } = null!;
    public HttpClient Nora { get; private set; } = null!;
    public HandClock Clock { get; private init; } = new();
    public FakeTidepool Tidepool { get; private init; } = new();
    public FakeArchive Archive { get; private init; } = new();
    public FakeFeed Feed { get; private init; } = new();
    /// <summary>All the sites of the prototype, for a movo that starts with made: true. There every address that isn't on this computer is one of these.</summary>
    public FakeSites Sites { get; private init; } = new() { Quick = true };
    public FakeNCore MadeNCore { get; private init; } = new();
    public FakeUnit3d Unit3d { get; private init; } = new();
    public OtherPrograms Programs { get; private init; } = new();
    public List<(string Door, string At, string Cookies)> Asked { get; } = [];

    World(bool owns) => ownsOutside = owns;

    /// <summary>The files of the public list, and the sites in it.</summary>
    public FileSites Files => Sites.Files;

    /// <summary>after: the same folder, sites and clock again, which is a restart. open: with the public list, as movo comes, and its made-up archive.</summary>
    public static async Task<World> Start(World? after = null, bool made = false, bool open = false)
    {
        var w = after is null ? new World(true) : new World(false) { Clock = after.Clock, Tidepool = after.Tidepool, Archive = after.Archive, Feed = after.Feed, Sites = after.Sites, MadeNCore = after.MadeNCore, Unit3d = after.Unit3d, Programs = after.Programs, outside = after.outside };
        if (after is null)
        {
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            w.outside = builder.Build();
            foreach (var o in new IOutside[] { new FakeNewznab(), new FakeTorznab(), w.Feed, w.Tidepool, w.Archive, w.Sites, w.MadeNCore, w.Unit3d, w.Programs }) o.Map(w.outside.MapGroup($"/{o.Name}"));
            w.Sites.Clock = w.Clock;
            await w.outside.StartAsync();
        }

        w.App = await TestApp.Start([new IndexersModule()], s =>
        {
            s.AddSingleton<TimeProvider>(w.Clock);
            s.AddSingleton<IHandle<Reachable>>(w.Ears);
            foreach (var door in new[] { Lines.AtHome, Lines.Away }) s.AddHttpClient(door).ConfigurePrimaryHttpMessageHandler(() => new Notes(w, door, w.outside.GetTestServer().CreateHandler()));
            s.AddSingleton(p => new NCore(w.outside.GetTestServer().CreateHandler(), TimeSpan.Zero, new("http://localhost/ncore/"), p.GetRequiredService<DataFolder>().In(NCore.Kept), w.Clock));
        }, [.. after is null ? (string[])[] : ["--data", Path.Combine(after.App.Folder, "data")], .. open ? (string[])["--Outside:Sites", "http://localhost/sites/"] : made ? ["--Outside:Sites", "http://localhost/sites/", "--SiteList", $"https://{FakeSites.ListHost}/list.json"] : ["--Outside:Archive", "http://localhost/archive/"]]);
        w.Nora = await w.App.SignIn("Nora", Role.Owner);
        return w;
    }

    sealed class Notes(World world, string door, HttpMessageHandler to) : DelegatingHandler(to)
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            lock (world.Asked) world.Asked.Add((door, request.RequestUri!.AbsoluteUri, request.Headers.TryGetValues("Cookie", out var c) ? string.Join("; ", c) : ""));
            if (world.Meanwhile is { } happens) { world.Meanwhile = null; await happens(); }
            return await base.SendAsync(request, cancel);
        }
    }

    public sealed class Listener : IHandle<Reachable>
    {
        int times;
        public Task Handle(Reachable happened, CancellationToken cancel)
        {
            if (happened.Kind is ReachableKind.Indexer) Interlocked.Increment(ref times);
            return Task.CompletedTask;
        }

        /// <summary>How often movo said that an indexer can be asked again, since the last time somebody wanted to know.</summary>
        public int Heard() => Interlocked.Exchange(ref times, 0);
    }

    public Listener Ears { get; } = new();

    /// <summary>Happens once, before the next site answers, so in the middle of a test or a search.</summary>
    public Func<Task>? Meanwhile { get; set; }

    public HttpClient Outside() => outside.GetTestClient();
    public Releases Releases => (Releases)App.Services.GetRequiredService<IReleases>();
    public Task Round() => App.With(async s => { await ActivatorUtilities.CreateInstance<Rounds>(s).Once(s, default); return 0; });
    public IReadOnlyList<string> To(string part) { lock (Asked) return [.. Asked.Select(a => a.At).Where(a => a.Contains(part))]; }

    public static IndexerDraft Draft(string site, string? address = null, string? key = null, string? user = null, string? password = null, string? code = null, string? cookie = null, string? file = null, string? name = null, bool anyWay = false, string? agent = null, string? helper = null, bool unlock = false, Dictionary<string, string>? fields = null) =>
        new(site, name, address, file, key, user, password, code, cookie, anyWay, agent, helper, unlock, fields);

    public Task<TestResult> Try(IndexerDraft draft) => Nora.Send("POST", "/api/indexers", draft).Read<TestResult>();

    public async Task<IndexerView> Add(IndexerDraft draft)
    {
        var result = await Try(draft);
        return result.Indexer ?? throw new InvalidOperationException($"{result.Problem?.Code}: {result.Problem?.Title}. {result.Problem?.Text}");
    }

    public Task<IndexerView> Newznab(string site = "good", string key = "abc123", string? name = null, bool anyWay = false) => Add(Draft("newznab", $"http://localhost/newznab/{site}", key, name: name ?? $"{char.ToUpperInvariant(site[0])}{site[1..]}", anyWay: anyWay));
    public Task<IndexerView> Torznab(string site = "good", string key = "abc123", string? name = null, bool anyWay = false) => Add(Draft("torznab", $"http://localhost/torznab/{site}", key, name: name ?? $"{char.ToUpperInvariant(site[0])}{site[1..]}", anyWay: anyWay));

    public Task<IndexerView> Change(string id, object change) => Nora.Send("PATCH", $"/api/indexers/{id}", change).Read<IndexerView>();
    public async Task<IndexerView> See(string id) => (await Nora.Send("GET", $"/api/indexers/{id}").Read<IndexerPage>()).Indexer;

    public static TitleInfo Title(string id) => StandInCatalogue.Titles.First(t => t.Id == id);
    public static readonly TitleInfo PastLives = Title("m-666277"), Parasite = Title("m-496243"), SlowHorses = Title("s-95480");
    public static Wanted Want(TitleInfo title, int? season = null, string? quality = null, params string[] languages) => new(title, season is { } s ? [s] : [], [], quality, languages);
    public static Wanted Want(TitleInfo title, params EpisodeRef[] episodes) => new(title, [], episodes, null, []);

    /// <summary>The example of docs/site-files.md, pointed at the made-up site.</summary>
    public static string TidepoolFile()
    {
        var text = File.ReadAllText(Path.Combine(Root(), "docs", "site-files.md"));
        var file = text.Split("```yaml")[1].Split("```")[0];
        return file.Replace("https://tidepool.example", "http://localhost/tidepool/").Replace("https://tidepool.test", "http://127.0.0.1/tidepool/").Replace("wait: 1 second", "wait: 0 seconds");
    }

    /// <summary>The project's folder, from where this file was compiled.</summary>
    public static string Root([System.Runtime.CompilerServices.CallerFilePath] string here = "") => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(here)!, "..", "..", ".."));

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        if (ownsOutside) await outside.DisposeAsync();
    }
}
