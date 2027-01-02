using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

public class HostTests
{
    sealed class Row { public int Id { get; init; } public DateTimeOffset At { get; init; } public Role Role { get; init; } public IReadOnlyList<string> Names { get; init; } = []; }

    sealed class Part : IModule
    {
        public void Services(IServiceCollection services, IConfiguration settings) { }
        public void Tables(ModelBuilder model) => model.Entity<Row>(r => r.Property(x => x.Names).AsJson());
        public void Endpoints(IEndpointRouteBuilder api)
        {
            api.MapGet("/part/me", (Caller me) => me.Name);
            api.MapGet("/part/admin", () => "yes").RunsMovo();
            api.MapGet("/part/owner", () => "yes").OwnerOnly();
            api.MapGet("/part/from", (Microsoft.AspNetCore.Http.HttpContext c) => $"{c.Request.Scheme} {c.Connection.RemoteIpAddress}").AllowAnonymous();
            api.MapPost("/part/problem", () => { throw new Problem("nope", "It can't.", "name"); });
            api.MapPost("/part/read", (Limit limit) => limit);
            api.MapPost("/part/live", (Live live) => live.Changed("requests", "requests/1"));
            api.MapPost("/part/tell", (Live live, Caller me) => live.Tell(me.Id, "play"));
            // The real ones belong to other parts. Here they only break
            foreach (var opening in new[] { "/play/s/{token}/film.mp4", "/pair/{ticket}", "/part/broken/{name}" }) api.MapGet(opening, string () => throw new InvalidOperationException("It broke.")).AllowAnonymous();
        }
    }

    [Fact]
    public async Task Nothing_opens_without_signing_in_and_roles_are_kept()
    {
        await using var app = await TestApp.Start([new Part()]);
        Assert.Equal("signed-out", (await app.Browser().Send("GET", "/api/part/me").Problem()).Code);
        Assert.Equal("signed-out", (await app.Browser("wrong").Send("GET", "/api/part/me").Problem()).Code);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.Browser().PostAsync("/live/negotiate?negotiateVersion=1", null)).StatusCode);

        var (lili, nora, adam) = (await app.SignIn("Lili"), await app.SignIn("Nora", Role.Owner), await app.SignIn("Adam", Role.Admin));
        Assert.Equal("Lili", await lili.Send("GET", "/api/part/me").Read<string>());
        Assert.Equal("not-allowed", (await lili.Send("GET", "/api/part/admin").Problem()).Code);
        Assert.Equal("yes", await adam.Send("GET", "/api/part/admin").Read<string>());
        Assert.Equal("not-allowed", (await adam.Send("GET", "/api/part/owner").Problem()).Code);
        Assert.Equal("yes", await nora.Send("GET", "/api/part/owner").Read<string>());
    }

    sealed class Lines : ILoggerProvider, ILogger
    {
        public System.Collections.Concurrent.ConcurrentQueue<string> All { get; } = new();

        public ILogger CreateLogger(string categoryName) => this;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => All.Enqueue($"{formatter(state, exception)} {exception}");
        public void Dispose() { }
    }

    /// <summary>A film while it plays and an account on a TV are opened by their address alone. When something breaks there, the log may not say it.</summary>
    [Fact]
    public async Task What_opens_something_by_itself_never_gets_into_the_log()
    {
        var log = new Lines();
        await using var app = await TestApp.Start([new Part()], s => s.AddSingleton<ILoggerProvider>(log));
        foreach (var path in new[] { "/api/play/s/very-secret/film.mp4", "/API/Play/S/very-secret/film.mp4", "/api/pl%61y/s/very-secret/film.mp4", "/api/pair/very-secret", "/api/part/broken/this-one" })
            Assert.Equal((HttpStatusCode.InternalServerError, false), await app.Browser().GetAsync(path) is var a ? (a.StatusCode, (await a.Content.ReadAsStringAsync()).Contains("secret", StringComparison.Ordinal)) : default);
        Assert.DoesNotContain(log.All, l => l.Contains("very-secret", StringComparison.Ordinal));
        Assert.Equal((3, 1, 1), (log.All.Count(l => l.StartsWith("GET /api/play/s/… broke", StringComparison.Ordinal)), log.All.Count(l => l.StartsWith("GET /api/pair/… broke", StringComparison.Ordinal)), log.All.Count(l => l.StartsWith("GET /api/part/broken/this-one broke", StringComparison.Ordinal))));
    }

    [Fact]
    public async Task What_is_for_one_person_reaches_nobody_else()
    {
        await using var app = await TestApp.Start([new Part()]);
        var heard = new System.Collections.Concurrent.ConcurrentQueue<string>();
        async Task<HubConnection> Screen(string name)
        {
            var token = await app.With(async s => { await app.SignIn(name); return await s.GetRequiredService<Sessions>().Start(name.ToLowerInvariant(), "Test"); });
            var hub = new HubConnectionBuilder().WithUrl("http://localhost/live", o => { o.HttpMessageHandlerFactory = _ => app.Handler(); o.Transports = HttpTransportType.LongPolling; o.Headers["Cookie"] = $"movo={token}"; }).Build();
            hub.On<string[]>("changed", t => heard.Enqueue($"{name} {string.Join(",", t)}"));
            hub.On<Dictionary<string, long>>("lately", t => heard.Enqueue($"{name} lately {string.Join(",", t.Keys.Order())}"));
            await hub.StartAsync();
            return hub;
        }

        async Task Heard(int lines) { for (var i = 0; i < 1500 && heard.Count < lines; i++) await Task.Delay(20); }

        await using var nora = await Screen("Nora");
        await using var lili = await Screen("Lili");
        await (await app.SignIn("Nora")).Send("POST", "/api/part/tell");
        await (await app.SignIn("Nora")).Send("POST", "/api/part/live");
        await Heard(3);
        Assert.Equal(["Lili requests,requests/1", "Nora play", "Nora requests,requests/1"], heard.Order(StringComparer.Ordinal));

        // The same for a screen that connects a moment later
        heard.Clear();
        await using var hers = await Screen("Nora");
        await using var theirs = await Screen("Lili");
        await Heard(2);
        Assert.Equal(["Lili lately requests,requests/1", "Nora lately play,requests,requests/1"], heard.Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task Me_says_who_and_whether_setup_is_done()
    {
        await using var app = await TestApp.Start([]);
        await app.With(async s => { await s.GetRequiredService<Settings>().Save(new ServerInfo { Name = "Home", SetupDone = true }); return 0; });
        // Whoever isn't signed in doesn't hear what the server is called
        Assert.Equal(new(null, true, "", MovoHost.Version), await app.Browser().Send("GET", "/api/me").Read<Me>());
        var me = await (await app.SignIn("Nora", Role.Owner)).Send("GET", "/api/me").Read<Me>();
        Assert.Equal(("Home", true, "Nora", Role.Owner), (me.ServerName, me.SetupDone, me.Person!.Name, me.Person.Role));
    }

    [Fact]
    public async Task An_app_hears_whether_there_are_sharp_pictures_of_episodes()
    {
        foreach (var (settings, makes) in new (string[], bool)[] { ([], true), (["--Pictures:Smaller=false"], false) })
        {
            await using var app = await TestApp.Start([], null, settings);
            Assert.Equal(makes, (await (await app.SignIn("Nora")).Send("GET", "/api/me").Read<Me>()).SharpStills);
        }
    }

    [Fact]
    public async Task Other_pages_cannot_act_and_problems_are_plain()
    {
        await using var app = await TestApp.Start([new Part()]);
        var nora = await app.SignIn("Nora");
        Assert.Equal(new("nope", "It can't.", "name"), await nora.Send("POST", "/api/part/problem").Problem());
        Assert.Equal("request", (await nora.Send("POST", "/api/part/read", new { per = "never" }).Problem()).Code);
        Assert.Equal(new(3, LimitPer.Week), await nora.Send("POST", "/api/part/read", new Limit(3, LimitPer.Week)).Read<Limit>());
        Assert.Equal("missing", (await nora.Send("GET", "/api/nothing").Problem()).Code);
        nora.DefaultRequestHeaders.Remove("X-Movo");
        Assert.Equal("not-allowed", (await nora.Send("POST", "/api/part/problem").Problem()).Code);
    }

    [Fact]
    public async Task Tables_of_a_part_keep_times_enums_and_lists()
    {
        await using var app = await TestApp.Start([new Part()]);
        var now = DateTimeOffset.FromUnixTimeMilliseconds(1_798_000_000_123);
        var found = await app.With(async s =>
        {
            var db = s.GetRequiredService<Db>();
            db.AddRange(new Row { Id = 1, At = now, Role = Role.Admin, Names = ["a", "b"] }, new Row { Id = 2, At = now.AddDays(-1) });
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();
            return await db.Set<Row>().Where(r => r.At > now.AddHours(-1)).OrderBy(r => r.At).SingleAsync();
        });
        Assert.Equal((1, now, Role.Admin), (found.Id, found.At, found.Role));
        Assert.Equal(["a", "b"], found.Names);
    }

    [Theory]
    [InlineData("127.0.0.1", null, "https 203.0.113.9")]
    [InlineData("172.18.0.4", "172.18.0.0/16", "https 203.0.113.9")]
    [InlineData("192.168.1.5", "10.0.0.1, 192.168.1.5", "https 203.0.113.9")]
    [InlineData("192.168.1.77", "192.168.1.5", "http 192.168.1.77")]
    [InlineData("172.18.0.4", null, "http 172.18.0.4")]
    public async Task Only_a_known_proxy_is_believed(string from, string? known, string seen)
    {
        await using var app = await TestApp.Start([new Part()], null, known is null ? [] : ["--proxy", known]);
        var answer = await app.Server().SendAsync(c =>
        {
            c.Connection.RemoteIpAddress = IPAddress.Parse(from);
            c.Request.Path = "/api/part/from";
            // The first address is what the visitor claims, the last what the proxy saw
            c.Request.Headers["X-Forwarded-For"] = "127.0.0.1, 203.0.113.9";
            c.Request.Headers["X-Forwarded-Proto"] = "https";
        });
        Assert.Equal(seen, await new StreamReader(answer.Response.Body).ReadToEndAsync());
    }

    [Fact]
    public async Task Secrets_are_locked_on_the_disk()
    {
        await using var app = await TestApp.Start([]);
        var secrets = app.Services.GetRequiredService<Secrets>();
        var locked = secrets.Lock("re_1234567890abcd");
        Assert.DoesNotContain("1234567890", locked);
        Assert.Equal("re_1234567890abcd", secrets.Open(locked));
        Assert.Equal("••••••••abcd", Secrets.Mask("re_1234567890abcd"));
        Assert.Equal("••••••••", Secrets.Mask("short"));
    }

    [Fact]
    public async Task A_new_version_is_seen_at_once_and_a_missing_part_is_missing()
    {
        var web = Directory.CreateTempSubdirectory("movo-web-").FullName;
        Directory.CreateDirectory(Path.Combine(web, "assets"));
        File.WriteAllText(Path.Combine(web, "index.html"), "start");
        File.WriteAllText(Path.Combine(web, "assets", "page-1.js"), "part");
        await using var app = await TestApp.Start([], s => ((Microsoft.AspNetCore.Hosting.IWebHostEnvironment)s.Last(x => x.ServiceType == typeof(Microsoft.AspNetCore.Hosting.IWebHostEnvironment)).ImplementationInstance!).WebRootFileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(web));
        foreach (var page in new[] { "/", "/people", "/index.html" })
        {
            var start = await app.Browser().GetAsync(page);
            Assert.Equal(("start", true), (await start.Content.ReadAsStringAsync(), start.Headers.CacheControl?.NoCache));
        }
        var part = await app.Browser().GetAsync("/assets/page-1.js");
        Assert.Equal(("part", TimeSpan.FromDays(365)), (await part.Content.ReadAsStringAsync(), part.Headers.CacheControl?.MaxAge));
        Assert.Equal(HttpStatusCode.NotFound, (await app.Browser().GetAsync("/assets/page-0.js")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await app.Browser().GetAsync("/assets/page")).StatusCode);
        Directory.Delete(web, true);
    }

    [Fact]
    public async Task An_ended_session_is_over_at_once()
    {
        await using var app = await TestApp.Start([new Part()]);
        var nora = await app.SignIn("Nora");
        await nora.Send("GET", "/api/part/me").Read<string>();
        await app.With(async s => { await s.GetRequiredService<Sessions>().End("nora"); return 0; });
        Assert.Equal("signed-out", (await nora.Send("GET", "/api/part/me").Problem()).Code);
    }

    [Fact]
    public async Task Open_screens_hear_what_changed()
    {
        await using var app = await TestApp.Start([new Part()]);
        var token = await app.With(async s => { await app.SignIn("Nora"); return await s.GetRequiredService<Sessions>().Start("nora", "Test"); });
        await using var hub = new HubConnectionBuilder().WithUrl("http://localhost/live", o => { o.HttpMessageHandlerFactory = _ => app.Handler(); o.Transports = HttpTransportType.LongPolling; o.Headers["Cookie"] = $"movo={token}"; }).Build();
        var heard = new TaskCompletionSource<string[]>();
        hub.On<string[]>("changed", heard.SetResult);
        await hub.StartAsync();
        await (await app.SignIn("Nora")).Send("POST", "/api/part/live");
        Assert.Equal(["requests", "requests/1"], await heard.Task.WaitAsync(TimeSpan.FromSeconds(30)));

        // A page that has asked already and is only connecting now hears it too
        await using var late = new HubConnectionBuilder().WithUrl("http://localhost/live", o => { o.HttpMessageHandlerFactory = _ => app.Handler(); o.Transports = HttpTransportType.LongPolling; o.Headers["Cookie"] = $"movo={token}"; }).Build();
        var missed = new TaskCompletionSource<Dictionary<string, long>>();
        late.On<Dictionary<string, long>>("lately", missed.SetResult);
        await late.StartAsync();
        var lately = await missed.Task.WaitAsync(TimeSpan.FromSeconds(30));
        Assert.Equal(["requests", "requests/1"], lately.Keys.Order());
        Assert.All(lately.Values, ago => Assert.InRange(ago, 0, 60_000));
    }
}
