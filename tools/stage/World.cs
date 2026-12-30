using Movo;
using Movo.Fakes;
using System.Collections.Concurrent;
using System.Net;
using System.Reflection;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Staging;

/// <summary>
/// One movo with its own disks, network, time and made-up services. A reset stops it, empties everything and fills it again. The front starts several of
/// these, so pages can be looked at side by side.
/// </summary>
public sealed class World(int number, int port)
{
    public const string Data = "/data", Sockets = "/run/stage";
    readonly SemaphoreSlim one = new(1);
    readonly IReadOnlyList<IModule> modules = MovoHost.Find();
    public StageClock Clock { get; } = new();
    public Outside Outside { get; private set; } = null!;
    public WebApplication Host { get; private set; } = null!;
    public Rounds Rounds { get; private set; } = null!;
    public Film Films { get; private set; } = null!;
    public JsonObject State { get; private set; } = [];
    public string What { get; private set; } = "";
    HttpClient? web;

    /// <summary>What opens an invite or a new password, by the code the prototype gives it.</summary>
    public Dictionary<string, string> Secrets { get; } = [];

    string Socket => $"{Sockets}/web-{number}.sock";

    public async Task Run()
    {
        Machine.Network();
        Machine.User();
        // Movo.Fakes lets nothing leave this computer, for tests. The download apps are at 192.168.1.20 here, in a network that has only this world in it, so
        // movo's own guard is the right one: the home network yes, the internet no
        System.Runtime.CompilerServices.RuntimeHelpers.RunModuleConstructor(typeof(NoNet).Module.ModuleHandle);
        HttpClient.DefaultProxy = new Alone();
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders().AddConsole().SetMinimumLevel(LogLevel.Warning);
        var control = $"{Sockets}/ctl-{number}.sock";
        File.Delete(control);
        builder.WebHost.ConfigureKestrel(k => k.ListenUnixSocket(control));
        var app = builder.Build();
        Doors.Map(app, this);
        // For looking into the stage itself: what movo couldn't reach, and why
        if (Environment.GetEnvironmentVariable("STAGE_TIMES") == "2") AppDomain.CurrentDomain.FirstChanceException += (_, e) => { if (e.Exception is HttpRequestException or System.Net.Sockets.SocketException) Console.WriteLine($"  ! {e.Exception.GetType().Name} {e.Exception.Message}"); };
        await app.RunAsync();
    }

    /// <summary>Everything new: the world or the use case with this name, as the prototype has it.</summary>
    public async Task<(string Path, string? As)> Fill(string what)
    {
        await one.WaitAsync();
        try
        {
            var began = DateTimeOffset.UtcNow;
            var use = Worlds.Case(what);
            State = (use?["data"] ?? Worlds.World(what) ?? throw new KeyNotFoundException($"There is no world and no use case \"{what}\"."))!.DeepClone().AsObject();
            What = what;
            await Stop();
            Outside = new(Clock, port, $"{Sockets}/outside-{number}.sock");
            if (File.Exists(Worlds.MoreSites)) Outside.Web.More(Worlds.MoreSites);
            await Outside.Start();
            await new Fill(this).Run();
            Clock.Set(State.Moment("now")!.Value);
            // In the prototype nothing moves until somebody lets time run. So in a use case what was approved waits for the first step
            if (use is not null) Rounds.Wait = () => Use<Db, bool>(db => { var at = Clock.GetUtcNow(); return db.Set<Movo.Requests.Request>().AnyAsync(r => r.State == RequestState.Approved && r.HoldUntil == null && !r.Paused && r.DueAt <= at); });
            if (!Locked) Rounds.Go();
            Console.WriteLine($"{number}: {what} in {(DateTimeOffset.UtcNow - began).TotalSeconds:0.0} s");
            // A use case that only shows a phone has no page to open
            return use?["web"] is { } web ? (Doors.Path(this, web.Text("at")!, web["p"] as JsonObject), web.Text("as")) : ("/", use.Text("as"));
        }
        finally { one.Release(); }
    }

    /// <summary>movo's own folder can't be written, and movo waits.</summary>
    public bool Locked { get; private set; }

    /// <summary>The folder belongs to movo again. The next question opens it, and after that movo's loops run.</summary>
    public async Task Unlock()
    {
        if (!Locked) return;
        Machine.Lock(Data, false);
        await Ask(null, "GET", "/setup", must: false);
        Locked = false;
        Rounds.Go();
    }

    async Task Stop()
    {
        if (Host is not null)
        {
            await Rounds.Stop();
            await Host.StopAsync();
            await Host.DisposeAsync();
            SqliteConnection.ClearAllPools();
            Host = null!;
        }

        // Also when the last filling stopped half way
        if (Outside is not null) await Outside.DisposeAsync();
        Outside = null!;
    }

    /// <summary>movo itself: the real modules, with the real pages, on the made-up network.</summary>
    public async Task Start(params string[] more)
    {
        var at = Outside.At;
        File.Delete(Socket);
        Locked = State["server"].Is("dbBad");
        if (Locked) Machine.Lock(Data, true);
        string[] args = [$"--data={Data}", $"--Outside:Tmdb={at}/tmdb/", $"--Outside:TmdbImages={at}/tmdb/", $"--Outside:Resend={at}/resend/", $"--Outside:Ntfy={at}/ntfy", $"--Outside:NCore={at}/ncore/", $"--Outside:Sites={at}/sites/", "--SiteList=https://sites.movo.example/list.json", "--Play:StripRoom=0", $"--Outside:Releases={at}/releases/", $"--Outside:Imdb={at}/imdb/", $"--Outside:Omdb={at}/omdb/", $"--Outside:OpenSubtitles={at}/opensubtitles", .. more];
        Rounds? rounds = null;
        Host = await MovoHost.Build(args, modules, b =>
        {
            b.WebHost.ConfigureKestrel(k => k.ListenUnixSocket(Socket));
            b.Logging.SetMinimumLevel(LogLevel.Warning).AddFilter("Microsoft.AspNetCore.DataProtection", LogLevel.Error).AddFilter("Microsoft.Hosting", LogLevel.Warning);
            var s = b.Services;
            s.Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock));
            s.Replace(ServiceDescriptor.Singleton<IPasswordHasher<Person>, AnyPassword>());
            s.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromMilliseconds(200));
            s.AddSingleton<IStartupFilter>(new FromHere(Clock));
            s.Replace(ServiceDescriptor.Singleton<Movo.Downloads.DiskNames, NamedDisks>());
            s.Replace(ServiceDescriptor.Singleton<Movo.Play.IEngine>(Films = new(Clock)));
            rounds = new(s, Clock);
        });
        Rounds = rounds!;
        await Host.StartAsync();
        Rounds.Take(Host.Services);
        web = Client();
    }

    HttpClient Client() => new(new SocketsHttpHandler
    {
        UseCookies = false,
        ConnectCallback = async (_, cancel) =>
        {
            var s = new System.Net.Sockets.Socket(System.Net.Sockets.AddressFamily.Unix, System.Net.Sockets.SocketType.Stream, System.Net.Sockets.ProtocolType.Unspecified);
            await s.ConnectAsync(new System.Net.Sockets.UnixDomainSocketEndPoint(Socket), cancel);
            return new System.Net.Sockets.NetworkStream(s, true);
        },
    }) { BaseAddress = new("http://localhost/api/") };

    /// <summary>A client that is signed in as this person.</summary>
    public async Task<HttpClient> As(string who)
    {
        var client = Client();
        client.DefaultRequestHeaders.Add("X-Movo", "1");
        client.DefaultRequestHeaders.Add("Cookie", $"{Sessions.Cookie}={await Token(who)}");
        return client;
    }

    async Task<string> Token(string who) => tokens.TryGetValue(who, out var token) ? token : tokens[who] = await Use<Sessions, string>(s => s.Start(who, "stage"));

    public async Task<T> Use<S, T>(Func<S, Task<T>> what) where S : notnull
    {
        await using var scope = Host.Services.CreateAsyncScope();
        return await what(scope.ServiceProvider.GetRequiredService<S>());
    }

    public Task Use<S>(Func<S, Task> what) where S : notnull => Use<S, bool>(async s => { await what(s); return true; });

    /// <summary>Changes the database, for what movo's own pages can't make: the past.</summary>
    public Task Rows(Action<Db> what) => Use<Db>(async db => { what(db); await db.SaveChangesAsync(); });
    public Task Set<T>(Action<T> what) where T : class, new() => Use<Settings>(async s => { var now = await s.Get<T>(); what(now); await s.Save(now); });

    readonly Dictionary<string, string> tokens = [];

    /// <summary>By person: what signs a browser in as the device it is in the prototype.</summary>
    public System.Collections.Concurrent.ConcurrentDictionary<string, string> Devices { get; } = new();

    /// <summary>What a press in the web app would ask, by this person.</summary>
    public async Task<JsonNode?> Ask(string? who, string method, string path, object? body = null, bool must = true)
    {
        using var ask = new HttpRequestMessage(new(method), path.TrimStart('/'));
        ask.Headers.Add("X-Movo", "1");
        if (who is not null) ask.Headers.Add("Cookie", $"{Sessions.Cookie}={await Token(who)}");

        if (body is not null) ask.Content = JsonContent.Create(body, options: Json.Options);
        using var answer = await web!.SendAsync(ask);
        var said = await answer.Content.ReadAsStringAsync();
        if (!answer.IsSuccessStatusCode && must) throw new InvalidOperationException($"{method} {path}: {(int)answer.StatusCode} {said}");
        return said.Length > 0 && said[0] is '{' or '[' ? JsonNode.Parse(said) : null;
    }

    public void Forget() => tokens.Clear();
}

/// <summary>The disks under the names they have in the prototype.</summary>
sealed class NamedDisks : Movo.Downloads.DiskNames
{
    static readonly Movo.Downloads.DiskAt[] Disks = [new("/media", "Storage", "hard disk"), new("/ssd", "Fast disk", "SSD"), new("/archive", "Archive", "hard disk")];
    public override IReadOnlyList<Movo.Downloads.DiskAt> All() => [.. Disks.Where(d => Machine.Mounted(d.Path))];
}

/// <summary>Every password is right, except one with "wrong" in it. The real check takes a tenth of a second on purpose, and a test signs in often.</summary>
sealed class AnyPassword : IPasswordHasher<Person>
{
    public string HashPassword(Person user, string password) => $"stage:{password}";
    public PasswordVerificationResult VerifyHashedPassword(Person user, string hashedPassword, string providedPassword) => providedPassword.Contains("wrong") ? PasswordVerificationResult.Failed : PasswordVerificationResult.Success;
}

/// <summary>The front passes everything on through a file, so movo is told that it comes from this computer. And every answer says what time it is here.</summary>
sealed class FromHere(StageClock clock) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use((c, go) =>
        {
            c.Connection.RemoteIpAddress ??= IPAddress.Loopback;
            c.Connection.LocalIpAddress ??= IPAddress.Loopback;
            FillSubtitles.Pressed(c.Request.Path.Value ?? "");
            c.Response.Headers["Stage-Time"] = clock.GetUtcNow().ToUnixTimeMilliseconds().ToString();
            return go(c);
        });
        next(app);
    };
}

/// <summary>
/// movo's own loops, by the stage's time and never two rounds of one at once. So a step of time is over when its answer comes, and nothing moves while the
/// past is made.
/// </summary>
public sealed class Rounds
{
    static readonly PropertyInfo every = typeof(Loop).GetProperty("Every", BindingFlags.Instance | BindingFlags.NonPublic)!;
    static readonly FieldInfo nudged = typeof(Loop).GetField("nudged", BindingFlags.Instance | BindingFlags.NonPublic)!;

    sealed class Turn(Loop loop)
    {
        public Loop Loop { get; } = loop;
        public SemaphoreSlim Nudged { get; } = (SemaphoreSlim)nudged.GetValue(loop)!;
        public SemaphoreSlim Busy { get; } = new(1);
        public DateTimeOffset Next { get; set; }
        public TimeSpan Every => (TimeSpan)every.GetValue(Loop)!;
    }

    readonly StageClock clock;
    readonly List<Type> kinds = [];
    readonly CancellationTokenSource end = new();
    IReadOnlyList<Turn> turns = [];
    IServiceProvider all = null!;
    Task driver = Task.CompletedTask;
    bool started;

    public Rounds(IServiceCollection services, StageClock clock)
    {
        this.clock = clock;
        foreach (var d in services.Where(s => s.ServiceType == typeof(IHostedService) && s.ImplementationType is { } t && t.Namespace?.StartsWith("Movo") == true).ToList())
        {
            var kind = d.ImplementationType!;
            // Some loops are reached by others too, and then only something that starts them is registered here
            var inside = kind.IsAssignableTo(typeof(Loop)) ? null : kind.GetConstructors().SelectMany(c => c.GetParameters()).Select(p => p.ParameterType).FirstOrDefault(p => p.IsAssignableTo(typeof(Loop)));
            if (inside is null && !kind.IsAssignableTo(typeof(Loop))) continue;
            services.Remove(d);
            kinds.Add(inside ?? kind);
            if (inside is not null) continue;
            services.AddSingleton(kind);
            services.AddTransient<IHostedService>(s => started ? (IHostedService)s.GetRequiredService(kind) : new Nothing());
        }
    }

    sealed class Nothing : IHostedService
    {
        public Task StartAsync(CancellationToken cancel) => Task.CompletedTask;
        public Task StopAsync(CancellationToken cancel) => Task.CompletedTask;
    }

    public void Take(IServiceProvider services)
    {
        (all, started) = (services, true);
        turns = [.. kinds.Select(k => new Turn((Loop)services.GetRequiredService(k)))];
    }

    public void Go()
    {
        // What the past left behind isn't news, and everything has just been looked at
        foreach (var t in turns) t.Next = clock.GetUtcNow() + (t.Every < TimeSpan.FromSeconds(30) ? TimeSpan.Zero : t.Every);
        driver = Drive();
    }

    public async Task Stop()
    {
        await end.CancelAsync();
        try { await driver; } catch (OperationCanceledException) { }
        foreach (var t in turns) await t.Busy.WaitAsync(TimeSpan.FromSeconds(2));
    }

    /// <summary>Whether requests stay where they are until a step of time takes them further.</summary>
    public Func<Task<bool>>? Wait { get; set; }

    async Task Drive()
    {
        while (!end.IsCancellationRequested)
        {
            foreach (var t in turns)
                if (t.Busy.CurrentCount > 0 && (t.Next <= clock.GetUtcNow() || t.Nudged.CurrentCount > 0) && !(t.Loop is Movo.Requests.Engine && Wait is not null && await Wait())) _ = Round(t);
            await Task.Delay(40, end.Token);
        }
    }

    async Task Round(Turn t)
    {
        if (end.IsCancellationRequested) return;
        await t.Busy.WaitAsync();
        try
        {
            t.Nudged.Wait(0);
            await using var scope = all.CreateAsyncScope();
            await t.Loop.Once(scope.ServiceProvider, end.Token);
        }
        catch (Exception e) when (e is not OperationCanceledException) { Console.WriteLine($"{t.Loop.GetType().Name} failed: {e.GetType().Name} {e.Message}"); }
        catch (OperationCanceledException) { }
        finally
        {
            t.Next = clock.GetUtcNow() + t.Every;
            t.Busy.Release();
        }
    }

    /// <summary>One round of these, now, by their class names.</summary>
    public async Task Now(params string[] names)
    {
        foreach (var name in names) await Round(turns.First(t => t.Loop.GetType().Name == name));
    }

    /// <summary>Downloads, files and requests go on until nothing more happens.</summary>
    public async Task Settle(int most = 8)
    {
        string[] names = ["Engine", "FollowLoop", "FileLoop", "Finder"];
        await Now(names);
        for (var i = 0; i < most && turns.Any(t => names.Contains(t.Loop.GetType().Name) && t.Nudged.CurrentCount > 0); i++) await Now(names);
    }
}
