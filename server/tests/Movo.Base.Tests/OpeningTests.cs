using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Somebody who updated wants to use movo right away: it answers from the first moment, and its own work comes later.</summary>
public sealed class OpeningTests
{
    static IConfiguration Settings(params string[] of) => new ConfigurationBuilder().AddCommandLine(["--port=0", .. of]).Build();

    [Fact]
    public async Task While_movo_looks_after_its_data_it_says_so_at_its_port()
    {
        using var http = new HttpClient();
        int port;
        using (var here = Meanwhile.Open(Settings())!)
        {
            port = here.Port;
            async Task<(HttpStatusCode, string)> Ask(HttpMethod how, string path)
            {
                using var answer = await http.SendAsync(new(how, $"http://127.0.0.1:{port}{path}") { Content = how == HttpMethod.Post ? new StringContent(new string('x', 100_000)) : null });
                return (answer.StatusCode, await answer.Content.ReadAsStringAsync());
            }

            foreach (var how in new[] { HttpMethod.Get, HttpMethod.Post })
            {
                var (status, text) = await Ask(how, "/api/me");
                Assert.Equal((HttpStatusCode.ServiceUnavailable, "updating"), (status, JsonDocument.Parse(text).RootElement.GetProperty("code").GetString()));
            }

            // Docker's health check and the keeper may not take it for movo
            var (ready, said) = await Ask(HttpMethod.Get, "/live/ready");
            Assert.Equal((HttpStatusCode.ServiceUnavailable, false), (ready, JsonDocument.Parse(said).RootElement.GetProperty("ok").GetBoolean()));
            var (shut, page) = await Ask(HttpMethod.Get, "/library/m-101?secret=1");
            Assert.Equal(HttpStatusCode.ServiceUnavailable, shut);
            Assert.Contains("http-equiv=\"refresh\"", page);
            Assert.DoesNotContain("secret", page);
            // Somebody who connects and says nothing holds up nobody
            using var silent = new TcpClient();
            await silent.ConnectAsync(IPAddress.Loopback, port);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await Ask(HttpMethod.Get, "/")).Item1);
        }

        // Then the port is movo's at once
        var movo = new TcpListener(IPAddress.Loopback, port);
        movo.Start();
        movo.Stop();
    }

    sealed class Part : IModule
    {
        public ConcurrentQueue<string?> By { get; } = [];
        public void Services(IServiceCollection services, IConfiguration settings) { }
        public void Endpoints(IEndpointRouteBuilder api) => api.MapGet("/library", (Caller me) => { By.Enqueue(me.Name); return By.Count; });
    }

    [Fact]
    public async Task Whoever_asks_while_movo_takes_its_port_always_hears_something_and_movo_has_asked_itself_before()
    {
        var folder = Directory.CreateTempSubdirectory("movo-test-").FullName;
        try
        {
            // She is there from an earlier start. movo looks for its owner as soon as its parts are made
            await using (var before = await MovoHost.Build(["--port", "0", "--data", folder], [new StandIns()]))
            await using (var db = await before.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync())
            {
                db.People.Add(new() { Id = "nora", Name = "Nora", Role = Role.Owner, JoinedAt = DateTimeOffset.UtcNow });
                await db.SaveChangesAsync();
            }

            var (part, meanwhile) = (new Part(), Meanwhile.Open(Settings())!);
            await using var app = await MovoHost.Build(["--port", "0", "--data", folder], [part, new StandIns()], b => Opening.Last(b.Services, meanwhile));

            // Every question comes over a connection of its own, and one that breaks off ends the test
            using var http = new HttpClient(new SocketsHttpHandler { PooledConnectionLifetime = TimeSpan.Zero }) { BaseAddress = new($"http://127.0.0.1:{meanwhile.Port}") };
            var heard = Enumerable.Range(0, 4).Select(_ => new TaskCompletionSource()).ToList();
            var asks = heard.Select(first => Task.Run(async () =>
            {
                var said = new List<HttpStatusCode>();
                while (said.LastOrDefault() is not HttpStatusCode.OK)
                {
                    using var answer = await http.GetAsync("/live/ready");
                    said.Add(answer.StatusCode);
                    first.TrySetResult();
                }

                return said;
            })).ToList();
            // On a busy computer one of them can take longer to begin than movo to open
            await Task.WhenAll(heard.Select(h => h.Task)).WaitAsync(TimeSpan.FromSeconds(30));
            await app.StartAsync();
            foreach (var said in await Task.WhenAll(asks).WaitAsync(TimeSpan.FromSeconds(30)))
                Assert.Equal([HttpStatusCode.ServiceUnavailable, HttpStatusCode.OK], said.Distinct());
            Assert.Equal(["Nora"], part.By);
            Assert.Equal(HttpStatusCode.Unauthorized, (await http.GetAsync("/api/library")).StatusCode);
            await app.StopAsync();
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public void The_keeper_hears_nothing_before_the_new_version_itself_answers() => Assert.Null(Meanwhile.Open(Settings("--kept=true")));

    sealed class Life : IHostApplicationLifetime
    {
        public CancellationTokenSource Began { get; } = new();
        public CancellationToken ApplicationStarted => Began.Token;
        public CancellationToken ApplicationStopping => default;
        public CancellationToken ApplicationStopped => default;
        public void StopApplication() { }
    }

    sealed class Work(IServiceScopeFactory scopes, TimeSpan begins) : Loop(scopes, NullLogger.Instance)
    {
        public TaskCompletionSource<bool> Began { get; } = new();
        protected override TimeSpan Every => TimeSpan.FromHours(1);
        protected override TimeSpan Begins => begins;
        public override Task Once(IServiceProvider services, CancellationToken cancel) { Began.TrySetResult(Early); return Task.CompletedTask; }
    }

    [Fact]
    public async Task Work_begins_after_the_door_is_open_and_heavy_work_later_unless_somebody_asks()
    {
        var life = new Life();
        await using var all = new ServiceCollection().AddSingleton<IHostApplicationLifetime>(life).BuildServiceProvider();
        var scopes = all.GetRequiredService<IServiceScopeFactory>();
        var (light, heavy) = (new Work(scopes, TimeSpan.Zero), new Work(scopes, TimeSpan.FromMinutes(5)));
        await light.StartAsync(default);
        await heavy.StartAsync(default);
        await Task.Delay(200);
        Assert.False(light.Began.Task.IsCompleted);
        await life.Began.CancelAsync();
        Assert.False(await light.Began.Task.WaitAsync(TimeSpan.FromSeconds(5)));
        await Task.Delay(200);
        Assert.False(heavy.Began.Task.IsCompleted);
        heavy.Nudge();
        // It knows that its own time hasn't come, so it can do only what it was asked for
        Assert.True(await heavy.Began.Task.WaitAsync(TimeSpan.FromSeconds(5)));
        await light.StopAsync(default);
        await heavy.StopAsync(default);
    }
}
