using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;
using Movo.Indexers;
using Movo.Notify;
using Movo.People;
using Movo.Requests;
using Movo.Subtitles;

namespace Movo.Whole.Tests;

/// <summary>
/// The whole of movo: every part is the real one, and they talk over the network to services that are made up and run on this computer. Tests speak to it
/// only the way a page or the phone does. Loops run when a test says so. Restart keeps the data and the disk, as a computer does.
/// </summary>
sealed class Whole : IAsyncDisposable
{
    public const string Password = "a quiet green sofa", SubtitleKey = "a-typed-key-for-subtitles-5b2e", Host = "192.168.1.20:6686";

    readonly string root = Directory.CreateTempSubdirectory("movo-whole-").FullName;
    WebApplication outside = null!;
    readonly List<string> settings = [];

    public TestApp App { get; private set; } = null!;
    public Clock Clock { get; } = new();
    public Screen Window { get; } = new();
    public Movo.Fakes.Outside.FakeTmdb Tmdb { get; } = new();
    public FakeSabnzbd Usenet { get; }
    public Torrents Torrents { get; }
    public FakeJellyfin Jellyfin { get; }
    public FakeResend Mail { get; } = new() { Paid = true };
    public FakeNtfy Ntfy { get; } = new();
    public Movo.Fakes.Outside.FakeOpenSubtitles Words { get; } = new();
    public string Address { get; private set; } = "";
    public string Movies => Path.Combine(root, "Movies");
    public string Series => Path.Combine(root, "Series");
    public string Downloads => Path.Combine(root, "downloads");
    public string Data => Path.Combine(root, "data");

    Whole()
    {
        foreach (var folder in new[] { Movies, Series, Downloads, Path.Combine(root, "sab", "finished", "movo") }) Directory.CreateDirectory(folder);
        Usenet = new() { Folder = Path.Combine(root, "sab"), Calls = "/config" };
        Torrents = new(Downloads);
        Jellyfin = new() { Movies = Movies, Series = Series };
    }

    /// <summary>Films here are made up, but movo asks the real disk whether they fit. A build machine rarely has room for a film in 4K.</summary>
    [System.Runtime.CompilerServices.ModuleInitializer]
    internal static void Roomy() => Drives.Least = 500_000_000_000;

    public static async Task<Whole> Open()
    {
        var h = new Whole();
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Services.AddRouting(o => o.SetParameterPolicy<Microsoft.AspNetCore.Routing.Constraints.RegexInlineRouteConstraint>("regex"));
        builder.Logging.ClearProviders();
        h.outside = builder.Build();
        h.Words.Clock = h.Clock;
        IOutside[] ours = [h.Tmdb, h.Usenet, h.Torrents, h.Jellyfin, h.Mail, h.Ntfy, h.Words];
        foreach (var o in Outsiders.All().Where(o => ours.All(x => x.Name != o.Name)).Concat(ours)) o.Map(h.outside.MapGroup($"/{o.Name}"));
        await h.outside.StartAsync();
        h.Address = h.outside.Urls.Single();
        // Whatever isn't made up points at a port where nobody is
        h.settings.AddRange([$"--Outside:Tmdb={h.Address}/tmdb/", $"--Outside:TmdbImages={h.Address}/tmdb/", $"--Outside:NCore={h.Address}/ncore/", $"--Outside:Archive={h.Address}/archive/", $"--Outside:Resend={h.Address}/resend/", $"--Outside:Imdb={h.Address}/imdb/", $"--Outside:Omdb={h.Address}/omdb/", $"--Outside:Ntfy={h.Address}/ntfy", $"--Outside:OpenSubtitles={h.Address}/opensubtitles"]);
        await h.Boot();
        return h;
    }

    async Task Boot() => App = await TestApp.Start([new PeopleModule(), new NotifyModule(), new CatalogueModule(), new IndexersModule(), new DownloadsModule(), new RequestsModule(), new SubtitlesModule(), new Play.PlayModule()],
        s =>
        {
            s.AddSingleton<TimeProvider>(Clock).AddSingleton<Window>(Window).AddSingleton<IStartupFilter, Comes>().AddSingleton<AppDoor>(new Door(this));
            s.ConfigureHttpClientDefaults(c => c.AddHttpMessageHandler(() => new Fence(this)));
        }, [$"--data={Data}", .. settings]);

    /// <summary>Where movo wanted to go and wasn't let: every address that isn't one of the made-up services.</summary>
    public System.Collections.Concurrent.ConcurrentQueue<string> Strayed { get; } = new();

    /// <summary>Nothing leaves this computer, whatever a test does.</summary>
    sealed class Fence(Whole home) : DelegatingHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            if (request.RequestUri!.GetLeftPart(UriPartial.Authority) == home.Address) return base.SendAsync(request, cancel);
            home.Strayed.Enqueue(request.RequestUri.GetLeftPart(UriPartial.Path));
            throw new HttpRequestException("Tests don't leave this computer.");
        }
    }

    sealed class Door(Whole home) : AppDoor
    {
        public override HttpMessageHandler Handler(AppKind kind) => new Fence(home) { InnerHandler = new SocketsHttpHandler { CookieContainer = new(), AllowAutoRedirect = false } };
        public override HttpMessageHandler Player() => new Fence(home) { InnerHandler = base.Player() };
    }

    public async Task Restart(Action? between = null)
    {
        await App.DisposeAsync();
        between?.Invoke();
        await Boot();
    }

    // ---------- Who asks ----------

    /// <summary>A browser somewhere. "here" is movo's own computer.</summary>
    public HttpClient From(string address, string? cookie = null)
    {
        var browser = App.Browser();
        browser.DefaultRequestHeaders.Add("Test-Address", address == "here" ? "127.0.0.1" : address);
        browser.DefaultRequestHeaders.Host = address == "here" ? "localhost:6686" : Host;
        if (cookie is not null) browser.DefaultRequestHeaders.Add("Cookie", cookie);
        return browser;
    }

    /// <summary>What the browser keeps, so somebody is still signed in after a restart.</summary>
    public static async Task<string> CookieOf(Task<HttpResponseMessage> sent)
    {
        using var answer = await sent;
        Assert.True(answer.IsSuccessStatusCode, await answer.Content.ReadAsStringAsync());
        return answer.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("movo=", StringComparison.Ordinal)).Split(';')[0];
    }

    public string OwnersCookie { get; private set; } = "";
    public HttpClient Nora => From("here", OwnersCookie);

    public async Task SignInAgain() => OwnersCookie = await CookieOf(From("here").Send("POST", "/api/session", new { name = "Nora", password = Password }));

    public async Task<HttpClient> Owner()
    {
        OwnersCookie = await CookieOf(From("here").Send("POST", "/api/setup/owner", new { name = "Nora", password = Password, email = "nora@example.com", serverName = "Home" }));
        return Nora;
    }

    /// <summary>Somebody joins by a link, as people do.</summary>
    public async Task<HttpClient> Join(string name, Role role = Role.Member, bool skips = false, object? limit = null, string? email = null)
    {
        var secret = (await Nora.Send("POST", "/api/invites", new { role = role.ToString().ToLowerInvariant(), limit, skipsApproval = skips, times = 1, endsAt = Clock.GetUtcNow().AddDays(7) }).Json()).GetProperty("secret").GetString();
        return From("192.168.1.31", await CookieOf(From("192.168.1.31").Send("POST", "/api/invites/join", new { secret, jellyfin = false, name, password = "another green sofa", email })));
    }

    // ---------- Setting it up as the guide does ----------

    public async Task<Whole> SetUp(bool torrents = true, bool usenet = false, bool player = false, bool subtitles = false)
    {
        await Owner();
        await Nora.Send("PUT", "/api/catalogue/key", new { key = "test-key-0123456789" }).Json();
        await Nora.Send("POST", "/api/library/folders", new { path = Movies, kind = "movie" }).Json();
        await Nora.Send("POST", "/api/library/folders", new { path = Series, kind = "series" }).Json();
        if (torrents) await Connect("qBittorrent", new { address = $"{Address}/qbittorrent", user = "admin", password = "right" }, "torznab");
        if (usenet) await Connect("sabnzbd", new { address = $"{Address}/sabnzbd", key = FakeSabnzbd.Key }, "newznab");
        if (player)
        {
            var trial = await Nora.Send("POST", "/api/player/try", new { address = $"{Address}/jellyfin", user = "Nora", password = "right" }).Json();
            Assert.Equal(JsonValueKind.Null, trial.GetProperty("trial").GetProperty("problem").ValueKind);
            await Nora.Send("PUT", "/api/player", new { ticket = trial.Text("ticket"), libraries = trial.GetProperty("libraries").EnumerateArray().Select(l => l.Text("id")).ToArray() }).Json();
        }
        if (subtitles)
        {
            var tried = await Nora.Send("POST", "/api/subtitles/site/try", new { user = "home", password = "seven green umbrellas", key = SubtitleKey }).Json();
            await Nora.Send("PUT", "/api/subtitles/site", new { ticket = tried.Text("ticket") }).Json();
        }
        await Nora.Send("POST", "/api/setup/done").Json();
        return this;
    }

    async Task Connect(string app, object signIn, string site)
    {
        var tried = await Nora.Send("POST", $"/api/clients/{app}/try", signIn).Json();
        Assert.True(tried.GetProperty("trial").GetProperty("problem").ValueKind is JsonValueKind.Null, tried.ToString());
        await Nora.Send("PUT", $"/api/clients/{app}", new { signIn, theirs = tried.GetProperty("theirs").GetString(), ours = app == "qBittorrent" ? Downloads : Path.Combine(root, "sab", "finished", "movo") }).Json();
        var added = await Nora.Send("POST", "/api/indexers", new { site, name = site == "torznab" ? "Northlight" : "Eastlight", address = $"{Address}/{site}/good", key = "invented", anyWay = false }).Json();
        Assert.True(added.GetProperty("indexer").ValueKind is JsonValueKind.Object, added.ToString());
    }

    // ---------- Time ----------

    /// <summary>One round of everything that runs by itself.</summary>
    public async Task Round()
    {
        await Once<Rounds>();
        await Once<ScanLoop>();
        await Once<Subtitles.Finder>();
        await Once<Engine>();
        await Once<FollowLoop>();
        await Once<FileLoop>();
        await Once<PlayerLoop>();
        await Once<Outbox>();
    }

    public Task Once<T>() where T : Loop => App.With(async s =>
    {
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        await (s.GetService<T>() ?? ActivatorUtilities.CreateInstance<T>(s)).Once(s, stop.Token);
        return true;
    });

    /// <summary>Rounds, with some time between them, until it is so.</summary>
    public async Task Until(Func<Task<bool>> so, int rounds = 25, Func<Task<string>>? why = null)
    {
        for (var i = 0; i < rounds; i++)
        {
            if (await so()) return;
            await Round();
            Clock.Ahead += TimeSpan.FromSeconds(5);
        }

        Assert.True(await so(), why is null ? "It never came to that." : await why());
    }

    public async Task<JsonElement> Request(string id) => await Nora.Send("GET", $"/api/requests/{id}").Json();
    public async Task<string> State(string id) => (await Request(id)).GetProperty("request").GetProperty("state").GetString()!;
    public Task Until(string id, string state, int rounds = 25) => Until(async () => await State(id) == state, rounds, async () => (await Request(id)).GetProperty("request").ToString());

    public async Task<T> Rows<T>(Func<Db, Task<T>> ask)
    {
        await using var db = await App.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
        return await ask(db);
    }

    public string[] InLibrary => [.. new[] { Movies, Series }.SelectMany(f => Directory.EnumerateFiles(f, "*", SearchOption.AllDirectories)).Select(f => Path.GetRelativePath(root, f).Replace('\\', '/')).Order(StringComparer.Ordinal)];

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        await outside.DisposeAsync();
        Directory.Delete(root, true);
    }

    sealed class Comes : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((c, go) => { if (c.Request.Headers["Test-Address"].ToString() is { Length: > 0 } from) c.Connection.RemoteIpAddress = IPAddress.Parse(from); return go(c); });
            next(app);
        };
    }
}

sealed class Clock : TimeProvider
{
    public TimeSpan Ahead { get; set; }
    public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Ahead;
}

/// <summary>What movo says in its own window.</summary>
sealed class Screen : Window
{
    public List<string> Said { get; } = [];
    public override void Say(string text) { lock (Said) Said.Add(text); }
}

static class Plain
{
    /// <summary>What came back, or a failed test with what the server said.</summary>
    public static async Task<JsonElement> Json(this Task<HttpResponseMessage> sent)
    {
        using var answer = await sent;
        var text = await answer.Content.ReadAsStringAsync();
        Assert.True(answer.IsSuccessStatusCode, $"{answer.RequestMessage?.Method} {answer.RequestMessage?.RequestUri?.PathAndQuery} said {(int)answer.StatusCode}: {text}");
        return text.Length == 0 ? default : JsonDocument.Parse(text).RootElement.Clone();
    }

    public static string? Text(this JsonElement e, string name) => e.GetProperty(name).GetString();
}
