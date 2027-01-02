using System.Collections.Concurrent;
using System.Net;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>Nobody learns what somebody else watches, whoever they are. A new address of this part has to be written in here before these tests pass again.</summary>
public sealed partial class PrivacyTests
{
    static readonly string[] Everybody = ["POST /api/pair", "GET /api/pair/{ticket}", "GET /api/play/s/{token}/film.mp4"], Runs = ["GET /api/play/busy", "GET /api/play/settings", "PUT /api/play/settings"], OnlyMe =
    [
        "POST /api/play", "GET /api/play/{id}", "PUT /api/play/{id}", "PUT /api/play/{id}/place", "DELETE /api/play/{id}",
        "GET /api/play/light/{titleId}", "GET /api/play/carry-on", "DELETE /api/play/carry-on/{titleId}", "POST /api/play/carry-on/{titleId}/undo",
        "GET /api/play/seen", "GET /api/play/unseen", "GET /api/play/titles/{titleId}", "PUT /api/play/titles/{titleId}/place", "PUT /api/play/titles/{titleId}/watched",
        "GET /api/pair/code/{code}", "POST /api/pair/code/{code}",
    ];

    public static TheoryData<Role> Roles => [.. Enum.GetValues<Role>()];

    [GeneratedRegex(@"\{[^}]+\}")]
    private static partial Regex Hole();

    static object? Body(string route) => route switch
    {
        "POST /api/play" => new PlayAsk(Film, Theatre.Screen),
        "PUT /api/play/{id}" => new PlayChange(From: 10),
        "PUT /api/play/{id}/place" => new PlayPlace(5900, true),
        "PUT /api/play/titles/{titleId}/place" => new PlayLate(100, 6000, DateTimeOffset.UnixEpoch),
        "PUT /api/play/titles/{titleId}/watched" => new WatchedForm(true),
        "POST /api/pair" => new PairForm(ScreenKind.AppleTv, "TV"),
        "PUT /api/play/settings" => new PlaySettings(2),
        _ => null,
    };

    static Task<HttpResponseMessage> Send(HttpClient who, string route, string hole) => route.Split(' ') is [var method, var path] ? who.Send(method, Hole().Replace(path, hole), Body(route)) : throw new ArgumentException(route);

    [Fact]
    public async Task Every_address_is_known_here()
    {
        await using var home = await Open();
        var all = home.App.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>().Where(e => e.RoutePattern.RawText is { } t && (t.StartsWith("/api/play", StringComparison.Ordinal) || t.StartsWith("/api/pair", StringComparison.Ordinal)))
            .Select(e => (Name: $"{e.Metadata.GetRequiredMetadata<HttpMethodMetadata>().HttpMethods.Single()} {e.RoutePattern.RawText!.TrimEnd('/')}", Open: e.Metadata.GetMetadata<IAllowAnonymous>() is not null)).ToList();
        Assert.Equal(Everybody.Concat(Runs).Concat(OnlyMe).Order(), all.Select(a => a.Name).Order());
        Assert.Equal(Everybody.Order(), all.Where(a => a.Open).Select(a => a.Name).Order());
    }

    [Fact]
    public async Task Signed_out_there_is_nothing_to_see()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var start = await home.Start(nora, Film);
        foreach (var route in OnlyMe.Concat(Runs))
            foreach (var hole in new[] { Film, start.Id })
                Assert.True((await Send(home.App.Browser(), route, hole)).StatusCode == HttpStatusCode.Unauthorized, route);
        Assert.True(home.Engine.Open.ContainsKey(start.Id));
    }

    [Theory]
    [MemberData(nameof(Roles))]
    public async Task Nothing_looks_different_after_somebody_else_has_watched(Role role)
    {
        await using var home = await Open();
        var (nora, other) = (await home.App.SignIn("Nora"), await home.App.SignIn("Somebody", role));
        string[] look = ["/api/play/carry-on", "/api/play/seen", "/api/play/unseen", $"/api/play/titles/{Film}", $"/api/play/titles/{Horses}"];
        async Task<List<string>> See()
        {
            var all = new List<string>();
            foreach (var path in look) all.Add(await other.GetAsync(path).Read<string>());
            return all;
        }

        var before = await See();
        await home.Watch(nora, Film, 1800);
        await home.Watch(nora, Horses, 5900, 1, 1);
        await Mark(nora, Horses, true, 1);
        Assert.Equal(before, await See());
        var start = await home.Start(other, Film);
        Assert.Equal((0d, null), (start.From, start.Subtitle));
        Assert.Equal((1, 1), (await home.Start(other, Horses)) is var s ? (s.Season, s.Episode) : default);
    }

    [Theory]
    [MemberData(nameof(Roles))]
    public async Task Somebody_elses_film_answers_like_one_that_does_not_exist(Role role)
    {
        await using var home = await Open();
        var (nora, other) = (await home.App.SignIn("Nora"), await home.App.SignIn("Somebody", role));
        var start = await home.Start(nora, Film);
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(1800, true)));
        foreach (var route in OnlyMe.Where(r => r.Contains("{id}")))
        {
            using var theirs = await Send(other, route, start.Id);
            using var nobodys = await Send(other, route, "aaaaaaaaaaaaaaaa");
            Assert.Equal((nobodys.StatusCode, await nobodys.Content.ReadAsStringAsync()), (theirs.StatusCode, await theirs.Content.ReadAsStringAsync()));
        }

        Assert.True(home.Engine.Open.ContainsKey(start.Id));
        Assert.Equal((1800d, false), await Title(nora, Film) is var t ? (t.At, t.Watched) : default);
    }

    [Theory]
    [MemberData(nameof(Roles))]
    public async Task What_somebody_changes_is_only_their_own(Role role)
    {
        await using var home = await Open();
        var (nora, other) = (await home.App.SignIn("Nora"), await home.App.SignIn("Somebody", role));
        await home.Watch(nora, Film, 1800);
        await home.Watch(nora, Horses, 900, 1, 2);
        var (row, film) = (await nora.GetAsync("/api/play/carry-on").Read<string>(), await nora.GetAsync($"/api/play/titles/{Film}").Read<string>());
        await Mark(other, Film, true);
        await Mark(other, Horses, true);
        await Mark(other, Horses, false);
        await home.Watch(other, Film, 300);
        foreach (var title in new[] { Film, Horses }) await Fine(other.Send("DELETE", $"/api/play/carry-on/{title}"));
        Assert.Equal((row, film), (await nora.GetAsync("/api/play/carry-on").Read<string>(), await nora.GetAsync($"/api/play/titles/{Film}").Read<string>()));
    }

    [Fact]
    public async Task Whoever_runs_movo_sees_two_numbers_and_nobody_else_sees_them()
    {
        await using var home = await Open();
        var (nora, viewer, owner, admin) = (await home.App.SignIn("Nora"), await home.App.SignIn("Vera", Role.Viewer), await home.App.SignIn("Olga", Role.Owner), await home.App.SignIn("Adam", Role.Admin));
        foreach (var who in new[] { nora, viewer })
            foreach (var route in Runs) Assert.True((await Send(who, route, "")).StatusCode == HttpStatusCode.Forbidden, route);
        home.Engine.Converting = 1;
        Assert.Equal("""{"watching":0,"converting":1}""", await owner.GetAsync("/api/play/busy").Read<string>());
        var start = await home.Start(nora, Film);
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(100, true)));
        foreach (var who in new[] { owner, admin }) Assert.Equal("""{"watching":1,"converting":1}""", await who.GetAsync("/api/play/busy").Read<string>());
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(110, false)));
        Assert.Equal(new PlayBusy(0, 1), await owner.GetAsync("/api/play/busy").Read<PlayBusy>());
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(120, true)));
        home.Later(60);
        Assert.Equal(new PlayBusy(0, 1), await owner.GetAsync("/api/play/busy").Read<PlayBusy>());
    }

    [Fact]
    public async Task Only_their_own_screens_hear_that_somebody_watches()
    {
        await using var home = await Open();
        var heard = new ConcurrentQueue<string>();
        async Task<HubConnection> Screen(string name, Role role)
        {
            var token = await home.App.With(async s => { await home.App.SignIn(name, role); return await s.GetRequiredService<Sessions>().Start(name.ToLowerInvariant(), "Test"); });
            var hub = new HubConnectionBuilder().WithUrl("http://localhost/live", o => { o.HttpMessageHandlerFactory = _ => home.App.Handler(); o.Transports = HttpTransportType.LongPolling; o.Headers["Cookie"] = $"movo={token}"; }).Build();
            hub.On<string[]>("changed", t => heard.Enqueue($"{name} {string.Join(",", t)}"));
            await hub.StartAsync();
            return hub;
        }

        await using var hers = await Screen("Nora", Role.Member);
        await using var owners = await Screen("Olga", Role.Owner);
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 1800);
        await Mark(nora, Horses, true, 1, 1);
        // Subtitles and small pictures that come while she watches
        var start = await home.Start(nora, Film);
        await home.App.Services.GetRequiredService<Bus>().Say(new SubtitlesLooked(Film));
        home.Engine.Draw(start.Id, new($"/api/play/s/token-{start.Id}/strip", 10, 320, 180, 5, 5, 600));
        await home.App.Services.GetRequiredService<Bus>().Say(new SubtitlesLooked(Other));
        // Something everybody hears comes last, so whatever was said before it has arrived
        await home.App.Services.GetRequiredService<Live>().Changed("end");
        for (var i = 0; i < 1500 && heard.Count(h => h.EndsWith("end", StringComparison.Ordinal)) < 2; i++) await Task.Delay(20);
        Assert.Contains("Nora play", heard);
        Assert.Equal(2, heard.Count(h => h == "Nora play/now"));
        Assert.Equal(["Olga end"], heard.Where(h => h.StartsWith("Olga", StringComparison.Ordinal)));
    }

    sealed class Lines : ILoggerProvider, ILogger
    {
        public ConcurrentQueue<string> All { get; } = new();

        public ILogger CreateLogger(string categoryName) => this;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => All.Enqueue($"{formatter(state, exception)} {exception}");
        public void Dispose() { }
    }

    [Fact]
    public async Task When_something_breaks_the_log_does_not_let_anybody_in()
    {
        var log = new Lines();
        await using var home = await Open(s => s.AddSingleton<ILoggerProvider>(log));
        var nora = await home.App.SignIn("Nora");
        home.Engine.Breaks = true;
        var film = await home.Start(nora, Film);
        Assert.Equal(HttpStatusCode.InternalServerError, (await home.App.Browser().GetAsync(film.Url)).StatusCode);

        var pair = await home.App.Browser().Send("POST", "/api/pair", new PairForm(ScreenKind.AppleTv, "TV")).Read<PairStart>();
        await Fine(nora.Send("POST", $"/api/pair/code/{pair.Code}"));
        await home.App.With(s => s.GetRequiredService<Db>().Database.ExecuteSqlRawAsync("ALTER TABLE Sessions RENAME TO Away"));
        Assert.Equal(HttpStatusCode.InternalServerError, (await home.App.Browser().GetAsync($"/api/pair/{pair.Ticket}")).StatusCode);

        Assert.Equal(2, log.All.Count(l => l.Contains(" broke", StringComparison.Ordinal)));
        foreach (var secret in new[] { film.Url.Split('/')[5], pair.Ticket, pair.Code }) Assert.DoesNotContain(log.All, l => l.Contains(secret, StringComparison.Ordinal));
    }

    [Fact]
    public async Task No_answer_says_where_a_file_lies()
    {
        await using var home = await Open();
        home.Has(Film, [new HeldFile("/media/Movies/a.mkv", 9, Facts(2160), []), new HeldFile("/media/Movies/b.mkv", 5, Facts(), [])]);
        var owner = await home.App.SignIn("Olga", Role.Owner);
        var answers = new List<string> { await owner.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen)).Read<string>() };
        foreach (var path in new[] { $"titles/{Film}", $"titles/{Horses}", "carry-on", "unseen" }) answers.Add(await owner.GetAsync($"/api/play/{path}").Read<string>());
        Assert.All(answers, a => Assert.DoesNotContain("/media/", a));
        Assert.DoesNotContain(".mkv", string.Concat(answers));
    }
}
