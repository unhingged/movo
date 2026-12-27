using System.Net;
using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo;

/// <summary>Where movo keeps its own things: the database, the key that locks the secrets, pictures it has fetched.</summary>
public sealed record DataFolder(string Path)
{
    public string In(params string[] parts) => System.IO.Path.Combine([Path, .. parts]);
}

public static class MovoHost
{
    public static readonly string Version = typeof(MovoHost).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0] ?? "0";

    /// <summary>Every module in the folder movo runs from. A stand-in steps back when the real part is there.</summary>
    public static IReadOnlyList<IModule> Find() =>
        [.. Directory.GetFiles(AppContext.BaseDirectory, "Movo.*.dll").Select(f => Assembly.Load(AssemblyName.GetAssemblyName(f))).SelectMany(a => a.GetTypes())
            .Where(t => t is { IsClass: true, IsAbstract: false } && t.IsAssignableTo(typeof(IModule))).Select(t => (IModule)Activator.CreateInstance(t)!).OrderBy(m => m.GetType().Assembly.GetName().Name == "Movo.Fakes")];

    public static async Task<WebApplication> Build(string[] args, IReadOnlyList<IModule> modules, Action<WebApplicationBuilder>? change = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = args, ContentRootPath = AppContext.BaseDirectory });
        var settings = builder.Configuration;
        Alone.If(settings);
        var data = new DataFolder(settings["data"] ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "movo"));
        var gate = new Gate(data, settings.GetValue("trial", false));

        // Only this computer, unless somebody asks for more: --listen any
        builder.WebHost.ConfigureKestrel(k => k.Listen(settings["listen"] == "any" ? IPAddress.Any : IPAddress.Loopback, settings.GetValue("port", 6686)));

        // The HTTP client's own log lines hold whole addresses, and those can hold keys
        builder.Logging.AddFilter("System.Net.Http", LogLevel.Warning).AddFilter("Microsoft.AspNetCore", LogLevel.Warning).AddFilter("Microsoft.EntityFrameworkCore", LogLevel.Warning)
            // movo says itself that it runs and where. That its keys lie next to its data is known: the folder is only for movo, and while movo can't write there it says so in its own words
            .AddFilter("Microsoft.Hosting.Lifetime", LogLevel.Warning).AddFilter("Microsoft.AspNetCore.DataProtection", level => level >= (gate.Trouble is null ? LogLevel.Error : LogLevel.None));

        var services = builder.Services;
        services.AddSingleton(data).AddSingleton(_ => gate).AddSingleton<Ending>();
        services.AddDbContextFactory<Db>(o => o.UseSqlite($"Data Source={data.In("movo.db")};Default Timeout=15").ReplaceService<IModelCacheKeyFactory, PartsKey>());
        services.AddDataProtection().SetApplicationName("movo").PersistKeysToFileSystem(new(data.In("keys")));
        services.AddAuthentication("session").AddScheme<AuthenticationSchemeOptions, SessionAuth>("session", null);
        services.AddAuthorization(Access.Policies);
        services.AddSignalR();
        services.AddHttpClient();
        services.ConfigureHttpClientDefaults(h => h.ConfigureHttpClient(c => { c.Timeout = TimeSpan.FromSeconds(20); c.DefaultRequestHeaders.UserAgent.ParseAdd("media-client/0.1"); }));
        services.ConfigureHttpJsonOptions(o => Json.Strict(Json.Set(o.SerializerOptions)));
        services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);
        services.TryAddSingleton(TimeProvider.System);
        services.AddSingleton<Bus>().AddSingleton<Live>().AddSingleton<Secrets>().AddSingleton<IPasswordHasher<Person>, PasswordHasher<Person>>();
        services.AddScoped<Sessions>().AddScoped<Settings>();
        foreach (var module in modules)
        {
            services.AddSingleton(module);
            module.Services(services, settings);
        }

        change?.Invoke(builder);
        gate.Look(services);
        var app = builder.Build();
        await gate.Prepare(app.Services);

        app.UseForwardedHeaders(Proxies(settings["proxy"]));
        app.Use(Guard);
        app.Use(gate.Pass);
        app.UseDefaultFiles();
        app.UseStaticFiles(Files);
        // A part of an older version is gone. The start page in its place would only be a script that can't be read
        app.Use((c, next) => c.Request.Path.StartsWithSegments("/assets") ? throw Problem.Missing("There is nothing at this address.") : next(c));
        app.UseAuthentication();
        app.UseAuthorization();
        app.Use(Small);

        var api = app.MapGroup("/api");
        api.MapGet("/me", async (HttpContext c, Db db, Settings all) =>
        {
            var server = await all.Get<ServerInfo>(c.RequestAborted);
            var me = Caller.Of(c.User) is { } caller ? await db.People.FindAsync([caller.Id], c.RequestAborted) : null;
            return new Me(me?.View(), server.SetupDone, server.Name, Version);
        }).AllowAnonymous();
        foreach (var module in modules) module.Endpoints(api);
        api.MapFallback(() => { throw Problem.Missing("There is nothing at this address."); }).AllowAnonymous();
        app.MapHub<LiveHub>("/live");
        app.MapGet("/live/ready", gate.Ready).AllowAnonymous();

        // Every other address is a page of the web app
        app.MapFallbackToFile("index.html", Files).AllowAnonymous();
        return app;
    }

    /// <summary>What is in /assets gets a new name whenever it changes. Everything else has to be asked for each time, or a browser goes on with an old version.</summary>
    static readonly StaticFileOptions Files = new() { OnPrepareResponse = f => f.Context.Response.Headers.CacheControl = f.Context.Request.Path.StartsWithSegments("/assets") ? "public, max-age=31536000, immutable" : "no-cache" };

    /// <summary>
    /// Who may say for somebody else where they come from and whether it was https: a proxy on this computer, and those named with
    /// --proxy 172.18.0.0/16 or --proxy 192.168.1.5. Anybody else who says so isn't believed.
    /// </summary>
    static ForwardedHeadersOptions Proxies(string? named)
    {
        var options = new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto };
        foreach (var one in (named ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            if (System.Net.IPNetwork.TryParse(one, out var network)) options.KnownIPNetworks.Add(network);
            else if (IPAddress.TryParse(one, out var address)) options.KnownProxies.Add(address);
            else throw new ArgumentException($"--proxy needs an address such as 192.168.1.5 or a network such as 172.18.0.0/16, not \"{one}\".");
        return options;
    }

    /// <summary>
    /// Whoever isn't signed in can only send little, so nobody fills the memory with names of 30 MB. A page that takes more from a stranger, such as
    /// a backup for a new server, raises this itself once it knows that they may.
    /// </summary>
    static Task Small(HttpContext c, RequestDelegate next)
    {
        if (c.User.Identity?.IsAuthenticated is not true && c.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } size) size.MaxRequestBodySize = 64 * 1024;
        return next(c);
    }

    static async Task Guard(HttpContext c, RequestDelegate next)
    {
        var path = c.Request.Path;
        var headers = c.Response.Headers;
        headers.ContentSecurityPolicy = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = "no-referrer";
        if (path.StartsWithSegments("/api")) headers.CacheControl = "no-store";
        try
        {
            // A page somewhere else can't send this header, so it can't act for somebody who is signed in here
            if (path.StartsWithSegments("/api") && !HttpMethods.IsGet(c.Request.Method) && !HttpMethods.IsHead(c.Request.Method) && c.Request.Headers["X-Movo"] != "1")
                throw Problem.NotAllowed("This has to come from movo itself.");
            await next(c);
        }
        catch (Problem p) when (!c.Response.HasStarted) { await Say(p.Status, new(p.Code, p.Message, p.Field)); }
        catch (Exception e) when (e is BadHttpRequestException or JsonException && !c.Response.HasStarted) { await Say(400, new("request", "movo didn't understand that.", null)); }
        // Whoever left isn't waiting for an answer
        catch (Exception e) when (!c.Response.HasStarted && !c.RequestAborted.IsCancellationRequested)
        {
            c.RequestServices.GetRequiredService<ILogger<Db>>().LogError(e, "{Method} {Path} broke", c.Request.Method, path);
            c.Response.ContentLength = null;
            await Say(500, new("broke", "movo couldn't do that. Its log says more.", null));
        }

        Task Say(int status, ProblemView problem)
        {
            c.Response.StatusCode = status;
            return c.Response.WriteAsJsonAsync(problem, Json.Options);
        }
    }
}
