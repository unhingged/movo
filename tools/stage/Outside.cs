using Movo;
using System.Net;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Staging;

/// <summary>
/// Everything outside movo, made up, inside one world: the apps at 192.168.1.20 with their usual ports, and every service on the internet under its name at
/// http://localhost:port/. A world's network leads nowhere else, so nothing real can be asked by mistake.
/// </summary>
public sealed class Outside(StageClock clock, int port, string socket) : IAsyncDisposable
{
    public Sites Sites { get; } = new(clock);
    /// <summary>Every site on the internet, by its host. Quick while the past is made.</summary>
    public FakeSites Web { get; } = new() { Clock = clock, Quick = true };
    public Movies Movies { get; } = new(clock);
    public Player Player { get; } = new();
    public Scores Scores { get; } = new();
    public FakeResend Resend { get; } = new() { Verified = true };
    public FakeNtfy Ntfy { get; } = new();
    public Programs Programs { get; } = new();
    public FakeOpenSubtitles Words { get; } = new() { Clock = clock };
    WebApplication? app;

    public string At => $"http://localhost:{port}";

    static readonly Dictionary<int, string> Apps = new() { [8080] = "/qbittorrent", [8085] = "/sabnzbd", [8096] = "/jellyfin", [2586] = "/ntfy" };

    public async Task Start()
    {
        File.Delete(socket);
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders().AddConsole().SetMinimumLevel(LogLevel.Warning);
        builder.WebHost.ConfigureKestrel(k =>
        {
            k.Listen(IPAddress.Loopback, port);
            k.ListenUnixSocket(socket);
            foreach (var app in Apps.Keys) k.Listen(IPAddress.Parse("192.168.1.20"), app);
        });
        builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromMilliseconds(100));
        app = builder.Build();
        if (Environment.GetEnvironmentVariable("STAGE_TIMES") == "2") app.Use(async (c, next) => { var a = System.Diagnostics.Stopwatch.GetTimestamp(); await next(); Console.WriteLine($"  {DateTime.UtcNow:ss.fff} {System.Diagnostics.Stopwatch.GetElapsedTime(a).TotalMilliseconds:0} {c.Request.Path}{c.Request.QueryString}"); });
        app.Use(async (c, next) =>
        {
            if (Apps.TryGetValue(c.Connection.LocalPort, out var name))
            {
                if (name switch { "/qbittorrent" => Programs.QBittorrentDown, "/sabnzbd" => Programs.SabnzbdDown, "/jellyfin" => Player.Down, _ => false }) { c.Abort(); return; }
                c.Request.Path = name + c.Request.Path;
            }

            // A fault of the stage must not look like one of movo
            try { await next(); }
            catch (Exception e) when (e is not (OperationCanceledException or BadHttpRequestException)) { Console.WriteLine($"The made-up {c.Request.Method} {c.Request.Path} failed: {e}"); throw; }
        });
        app.UseRouting();
        Movies.Map(app.MapGroup("/tmdb"));
        Web.Things = Sites.Has;
        Web.Map(app.MapGroup("/sites"));
        Programs.MapQBittorrent(app);
        Programs.MapSabnzbd(app);
        Player.Map(app);
        Scores.Map(app.MapGroup("/imdb"), app.MapGroup("/omdb"));
        Resend.Map(app.MapGroup("/resend"));
        Ntfy.Map(app.MapGroup("/ntfy"));
        Words.Map(app.MapGroup("/opensubtitles"));
        foreach (var other in Outsiders.All().Where(o => o.Name is not ("tmdb" or "sites" or "resend" or "ntfy" or "jellyfin" or "sabnzbd" or "qbittorrent" or "imdb" or "omdb" or "opensubtitles"))) other.Map(app.MapGroup($"/{other.Name}"));
        await app.StartAsync();
    }

    public async ValueTask DisposeAsync()
    {
        if (app is null) return;
        await app.StopAsync();
        await app.DisposeAsync();
    }
}
