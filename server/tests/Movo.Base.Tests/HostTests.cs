using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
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

    [Fact]
    public async Task Me_says_who_and_whether_setup_is_done()
    {
        await using var app = await TestApp.Start([]);
        Assert.Equal(new(null, false, "movo", MovoHost.Version), await app.Browser().Send("GET", "/api/me").Read<Me>());
        await app.With(async s => { await s.GetRequiredService<Settings>().Save(new ServerInfo { Name = "Home", SetupDone = true }); return 0; });
        var me = await (await app.SignIn("Nora", Role.Owner)).Send("GET", "/api/me").Read<Me>();
        Assert.Equal(("Home", true, "Nora", Role.Owner), (me.ServerName, me.SetupDone, me.Person!.Name, me.Person.Role));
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
        Assert.Equal(["requests", "requests/1"], await heard.Task.WaitAsync(TimeSpan.FromSeconds(5)));
    }
}
