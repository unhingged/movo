using System.Collections.Concurrent;
using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Catalogue.Tests;

/// <summary>A clock that stands until a test moves it, in a home one hour ahead of the world's clock.</summary>
sealed class Standing : TimeProvider
{
    public DateTimeOffset Now { get; set; } = new(2026, 12, 28, 11, 0, 0, TimeSpan.Zero);
    public override DateTimeOffset GetUtcNow() => Now;
    public override TimeZoneInfo LocalTimeZone { get; } = TimeZoneInfo.CreateCustomTimeZone("home", TimeSpan.FromHours(1), "home", "home");
}

/// <summary>Every line movo would write down, with its own filters.</summary>
sealed class Lines : ILoggerProvider, ILogger
{
    public ConcurrentQueue<string> All { get; } = new();
    public ILogger CreateLogger(string category) => this;
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    public bool IsEnabled(LogLevel level) => true;
    public void Log<TState>(LogLevel level, EventId what, TState state, Exception? e, Func<TState, Exception?, string> say) => All.Enqueue($"{say(state, e)} {e}");
    public void Dispose() { }
}

/// <summary>What every open page hears.</summary>
sealed class Told : IHubContext<LiveHub>, IHubClients, IClientProxy
{
    public ConcurrentQueue<string> Topics { get; } = new();
    public Task SendCoreAsync(string method, object?[] args, CancellationToken cancel = default) { foreach (var t in (string[])args[0]!) Topics.Enqueue(t); return Task.CompletedTask; }
    public int Of(string topic) => Topics.Count(t => t == topic);
    public IHubClients Clients => this;
    public IGroupManager Groups => throw new NotSupportedException();
    public IClientProxy All => this;
    public IClientProxy AllExcept(IReadOnlyList<string> not) => this;
    public IClientProxy Client(string id) => this;
    IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> ids) => this;
    public IClientProxy Group(string name) => this;
    public IClientProxy GroupExcept(string name, IReadOnlyList<string> not) => this;
    IClientProxy IHubClients<IClientProxy>.Groups(IReadOnlyList<string> names) => this;
    public IClientProxy User(string id) => this;
    public IClientProxy Users(IReadOnlyList<string> ids) => this;
}

/// <summary>movo with the real Catalogue and made-up services on a real port, because here it matters how a connection breaks and where an answer points.</summary>
sealed class Fair : IAsyncDisposable
{
    readonly string folder = Directory.CreateTempSubdirectory("movo-fair-").FullName;
    readonly WebApplication outside;
    readonly string[] settings;
    string at = "";

    public FakeTmdb Tmdb { get; } = new();
    public FakeImdb Imdb { get; } = new();
    public FakeOmdb Omdb { get; } = new();
    public Standing Clock { get; } = new();
    public Lines Log { get; } = new();
    public Told Told { get; } = new();
    /// <summary>Everybody who came to an address where only a wrong turn leads.</summary>
    public ConcurrentQueue<string> Elsewhere { get; } = new();
    public string ElsewhereAt => $"{at}/elsewhere";
    public TestApp App { get; private set; } = null!;
    public string Data => Path.Combine(folder, "data");
    public string Scores => Path.Combine(Data, "imdb.scores");

    Fair(string[] settings)
    {
        this.settings = settings;
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        builder.Logging.ClearProviders();
        outside = builder.Build();
        Tmdb.Map(outside.MapGroup("/tmdb"));
        Imdb.Map(outside.MapGroup("/imdb"));
        Omdb.Map(outside.MapGroup("/omdb"));
        outside.Map("/elsewhere/{**rest}", (HttpContext c) => { Elsewhere.Enqueue(c.Request.QueryString.Value ?? ""); return Results.Bytes(FakeImdb.Pack(FakeImdb.Text(9))); });
    }

    public static async Task<Fair> Start(params string[] settings)
    {
        var fair = new Fair(settings);
        await fair.outside.StartAsync();
        fair.at = fair.outside.Urls.Single();
        await fair.Boot();
        return fair;
    }

    async Task Boot() => App = await TestApp.Start([new CatalogueModule()], s =>
    {
        s.AddLogging(l => l.AddProvider(Log).SetMinimumLevel(LogLevel.Trace));
        s.AddSingleton<TimeProvider>(Clock).AddSingleton<IHubContext<LiveHub>>(Told);
    }, [$"--data={Data}", $"--Outside:Tmdb={at}/tmdb/", $"--Outside:TmdbImages={at}/tmdb/", $"--Outside:Imdb={at}/imdb/", $"--Outside:Omdb={at}/omdb/", "--Outside:TmdbKey=test-key-0123456789", .. settings]);

    /// <summary>Turns movo off and on again. In between a test can do something to what it has.</summary>
    public async Task Restart(Action? between = null)
    {
        await App.DisposeAsync();
        between?.Invoke();
        await Boot();
    }

    /// <summary>After a test has turned movo off itself.</summary>
    public Task Again() => Boot();

    public Imdb File => App.Services.GetRequiredService<Imdb>();
    /// <summary>One round of the loop.</summary>
    public Task Look(CancellationToken cancel = default) => File.Look(cancel);
    public Task Settled() => App.Services.GetRequiredService<Omdb>().Settled();

    public async Task<TitleView> Page(string id, string language = "en")
    {
        var aron = await App.SignIn("Aron");
        aron.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);
        return await aron.Send("GET", $"/api/titles/{id}").Read<TitleView>();
    }

    /// <summary>The page as it is once what it asked for has come.</summary>
    public async Task<TitleView> Later(string id)
    {
        await Page(id);
        await Settled();
        return await Page(id);
    }

    public Task<HttpClient> Nora() => App.SignIn("Nora", Role.Owner);
    public async Task<ScoresView> View() => await (await Nora()).Send("GET", "/api/catalogue/scores").Read<ScoresView>();
    public async Task<ScoresView> UseKey(string key) => await (await Nora()).Send("PUT", "/api/catalogue/scores/key", new OmdbKey(key)).Read<ScoresView>();

    /// <summary>movo answers first and saves what TMDB said a moment later. On a busy computer that moment is long.</summary>
    public Task Saved() => App.Services.GetRequiredService<Tmdb>().Settled().WaitAsync(TimeSpan.FromSeconds(20));

    public async Task<T> Rows<T>(Func<Db, Task<T>> ask)
    {
        await Saved();
        await using var db = await App.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
        return await ask(db);
    }

    public async ValueTask DisposeAsync()
    {
        await App.DisposeAsync();
        await outside.DisposeAsync();
        Directory.Delete(folder, true);
    }
}
