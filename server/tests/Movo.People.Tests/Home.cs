using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.People;

namespace Movo.Tests;

/// <summary>A house with the real People part. Time stands still until a test moves it, and nobody waits for real.</summary>
public sealed class Home(TestApp app, Clock clock, FakeWindow window) : IAsyncDisposable
{
    public const string Good = "a quiet green sofa";

    public TestApp App => app;
    public Clock Clock => clock;
    public FakeWindow Window => window;
    public StandInNotify Notify => (StandInNotify)app.Services.GetRequiredService<INotify>();
    public StandInPlayer Player => (StandInPlayer)app.Services.GetRequiredService<IPlayer>();

    public static async Task<Home> Open(Action<IServiceCollection>? change = null, params string[] settings)
    {
        var (clock, window) = (new Clock(), new FakeWindow());
        return new(await TestApp.Start([new PeopleModule()], s =>
        {
            s.AddSingleton<TimeProvider>(clock).AddSingleton<Window>(window).AddSingleton<IStartupFilter, Addresses>();
            change?.Invoke(s);
        }, settings), clock, window);
    }

    /// <summary>A browser somewhere: "here" is on movo's own computer.</summary>
    public HttpClient From(string address = "192.168.1.30", string host = "192.168.1.20:6686", string? token = null)
    {
        var browser = app.Browser(token);
        browser.DefaultRequestHeaders.Add("Test-Address", address == "here" ? "127.0.0.1" : address);
        browser.DefaultRequestHeaders.Host = address == "here" ? "localhost:6686" : host;
        return browser;
    }

    public async Task<HttpClient> Owner()
    {
        var browser = From("here");
        await SignedIn(browser, browser.Send("POST", "/api/setup/owner", new OwnerForm("Nóra", Good, "nora@example.com", "Home", null)));
        return browser;
    }

    /// <summary>A test client keeps no cookies, so the one it got is put in by hand.</summary>
    public static async Task<HttpResponseMessage> SignedIn(HttpClient browser, Task<HttpResponseMessage> sent)
    {
        var answer = await sent;
        Assert.True(answer.IsSuccessStatusCode, await answer.Content.ReadAsStringAsync());
        browser.DefaultRequestHeaders.Remove("Cookie");
        browser.DefaultRequestHeaders.Add("Cookie", answer.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("movo=", StringComparison.Ordinal)).Split(';')[0]);
        return answer;
    }

    /// <summary>Somebody joins with an invite this person made.</summary>
    public async Task<(HttpClient Browser, PersonView Person)> Join(HttpClient by, string name, Role role = Role.Member, string? email = null)
    {
        var invite = await by.Send("POST", "/api/invites", new InviteForm(role, null, false, 1, Clock.Now.AddDays(7))).Read<InviteLink>();
        var browser = From();
        var joined = await SignedIn(browser, browser.Send("POST", "/api/invites/join", new JoinForm(invite.Secret, false, name, Good, email)));
        return (browser, (await Task.FromResult(joined).Read<JoinedView>()).Person);
    }

    public static async Task Until(Func<bool> true_)
    {
        for (var i = 0; i < 1500 && !true_(); i++) await Task.Delay(20);
        Assert.True(true_());
    }

    public ValueTask DisposeAsync() => app.DisposeAsync();

    sealed class Addresses : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((c, go) =>
            {
                if (c.Request.Headers["Test-Address"].ToString() is { Length: > 0 } address) c.Connection.RemoteIpAddress = IPAddress.Parse(address);
                return go(c);
            });
            next(app);
        };
    }
}

public sealed class Clock : TimeProvider
{
    public DateTimeOffset Now { get; set; } = DateTimeOffset.FromUnixTimeMilliseconds(1_798_000_000_000);
    public List<TimeSpan> Waited { get; } = [];

    public override DateTimeOffset GetUtcNow() => Now;
    public override long GetTimestamp() => Now.UtcTicks;
    public override long TimestampFrequency => TimeSpan.TicksPerSecond;

    public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
    {
        lock (Waited) Waited.Add(dueTime);
        return base.CreateTimer(callback, state, TimeSpan.Zero, period);
    }
}

public sealed class FakeWindow : Window
{
    public List<string> Said { get; } = [];

    public override void Say(string text)
    {
        lock (Said) Said.Add(text);
    }
}
