using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

public sealed class HandClock : TimeProvider
{
    long ticks;
    public DateTimeOffset Now { get; set; } = new(2026, 12, 27, 12, 0, 0, TimeSpan.Zero);
    /// <summary>A millisecond passes each time somebody looks, so that things have an order.</summary>
    public override DateTimeOffset GetUtcNow() => Now.AddMilliseconds(Interlocked.Increment(ref ticks) % 20_000);
    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
}

/// <summary>A movo with a made-up Resend and ntfy, and a clock that moves by hand.</summary>
public sealed class Home : IAsyncDisposable
{
    readonly List<WebApplication> outside = [];
    readonly string? shared;

    public TestApp App { get; private set; } = null!;
    public FakeResend Resend { get; }
    public FakeNtfy Ntfy { get; }
    public HandClock Clock { get; }

    Home(FakeResend resend, FakeNtfy ntfy, HandClock clock, string? folder) => (Resend, Ntfy, Clock, shared) = (resend, ntfy, clock, folder);

    /// <summary>The same folder, Resend, ntfy and clock again: a restart.</summary>
    public static async Task<Home> Start(string? folder = null, Home? after = null, Action<IServiceCollection>? change = null, params IModule[] more)
    {
        var home = new Home(after?.Resend ?? new(), after?.Ntfy ?? new(), after?.Clock ?? new(), folder);
        var (resend, ntfy) = (await home.Host(home.Resend), await home.Host(home.Ntfy));
        home.App = await TestApp.Start([.. more, new NotifyModule()], s =>
        {
            s.AddSingleton<TimeProvider>(home.Clock);
            s.AddHttpClient(Notify.Resend.Client).ConfigurePrimaryHttpMessageHandler(() => resend.GetTestServer().CreateHandler());
            s.AddHttpClient(Notify.Ntfy.Client).ConfigurePrimaryHttpMessageHandler(() => ntfy.GetTestServer().CreateHandler());
            change?.Invoke(s);
        }, [.. folder is null ? (string[])[] : ["--data", folder], "--Outside:Resend", "http://localhost/resend/", "--Outside:Ntfy", "http://localhost/ntfy"]);
        return home;
    }

    async Task<WebApplication> Host(IOutside service)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        var app = builder.Build();
        service.Map(app.MapGroup($"/{service.Name}"));
        await app.StartAsync();
        outside.Add(app);
        return app;
    }

    public Task<int> Run<T>() where T : Loop => App.With(async s => { await s.GetRequiredService<T>().Once(s, default); return 0; });

    public Task<int> Do(Func<INotify, Task> what) => App.With(async s => { await what(s.GetRequiredService<INotify>()); return 0; });

    /// <summary>Nora owns it and has an address. Email works.</summary>
    public async Task<HttpClient> WithEmail(string key = "re_good12345678", string domain = "movo.example.com")
    {
        var nora = await App.SignIn("Nora", Role.Owner);
        await Mail("nora", "nora@example.com");
        await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, domain, key, null)).Read<EmailView>();
        await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, null, key, "movo")).Read<EmailView>();
        await nora.Send("POST", "/api/email/on").Read<EmailView>();
        return nora;
    }

    /// <summary>Where people reach this movo.</summary>
    public Task<int> At(string address) => App.With(async s => { var all = s.GetRequiredService<Settings>(); await all.Save(new Addresses { Home = address }); await all.Save(new ServerInfo { Name = "Home", Address = address, SetupDone = true }); return 0; });

    public Task<int> Mail(string person, string? address) => App.With(async s =>
    {
        var db = s.GetRequiredService<Db>();
        (await db.People.FindAsync(person))!.Email = address;
        return await db.SaveChangesAsync();
    });

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        foreach (var app in outside) await app.DisposeAsync();
    }
}
