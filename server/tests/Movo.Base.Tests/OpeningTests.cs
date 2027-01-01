using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;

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
