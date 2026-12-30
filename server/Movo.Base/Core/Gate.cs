using Microsoft.AspNetCore.Http;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Movo;

/// <summary>Work that also runs while the gate is closed.</summary>
public interface IAlways;

/// <summary>How movo ends. Program.cs reads it when everything has stopped.</summary>
public sealed class Ending
{
    /// <summary>Read by the keeper. HandOver: another version is ready. PortTaken: another program listens where movo should.</summary>
    public const int HandOver = 75, PortTaken = 76;

    public int Code { get; set; }
    public bool Again { get; set; }
}

/// <summary>
/// Closed while movo can't write its data folder: then every address under /api says why, and each call looks again. Closed for changes while the keeper
/// still tries out a new version (--trial true): then people can look around, but nothing that would be lost on the way back is saved. While it is closed no
/// loop runs, because loops would write too. It also takes over what an older movo left there, and when that doesn't work, it stays closed.
/// </summary>
public sealed class Gate(DataFolder data, bool trial) : IHostedService, IDisposable
{
    readonly SemaphoreSlim one = new(1);
    readonly List<IHostedService> started = [];
    List<ServiceDescriptor> held = [];
    IReadOnlyList<IModule> modules = [];
    IReadOnlyList<string> grown = [];
    Exception? cause;
    IServiceProvider? services;
    bool trial = trial, listening;

    public Care? Care { get; private set; }
    public Problem? Trouble { get; private set; }
    /// <summary>What lies behind it when it is about the database. For whoever has no log.</summary>
    public string? Why => cause?.Message;

    bool Closed => trial || Trouble is not null;

    /// <summary>Before the services are made. Takes the loops out of them when they have to wait.</summary>
    public void Look(IServiceCollection all, IReadOnlyList<IModule> parts)
    {
        modules = parts;
        try { Open(); }
        catch (Problem p) { Trouble = p; }
        if (!Closed) return;
        held = [.. all.Where(s => s.ServiceType == typeof(IHostedService) && (s.ImplementationType ?? s.ImplementationFactory?.Method.DeclaringType) is { } t && t.Namespace?.StartsWith("Movo", StringComparison.Ordinal) == true && !t.IsAssignableTo(typeof(IAlways)))];
        foreach (var one in held) all.Remove(one);
        all.AddHostedService(_ => this);
    }

    /// <summary>First the folder, then the database in it. Whoever comes after this finds everything as this version needs it.</summary>
    void Open()
    {
        using var turn = Care.Turn(data.Path);
        var care = Care.Open(data.Path, MovoHost.Version);
        try
        {
            var options = new DbContextOptionsBuilder<Db>();
            Db.At(data, options, alone: true);
            using var file = new Db(options.Options, modules);
            // A movo that runs already may be writing, and this one thing SQLite doesn't wait for by itself
            for (var tries = 1; ; tries++)
                try { file.Database.ExecuteSqlRaw("PRAGMA journal_mode=WAL"); break; }
                catch (SqliteException e) when (e.SqliteErrorCode is 5 or 6 && tries < 100) { Thread.Sleep(100); }
            grown = Growth.Run(file);
            (Care, cause) = (care, null);
        }
        catch (Exception e)
        {
            care.Dispose();
            if (e is not (SqliteException or Growth.Unfit)) throw;
            cause = e;
            throw NotTaken(e, care.From ?? care.Kept);
        }
    }

    /// <summary>Nothing has changed when somebody reads this, so it only says how to go on.</summary>
    static Problem NotTaken(Exception e, string? from)
    {
        var (own, docker) = (MovoHost.Version, Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true");
        return new("data", e switch
        {
            SqliteException { SqliteErrorCode: 5 or 6 } => "Another movo still uses this folder. Stop that one, then try again.",
            SqliteException { SqliteErrorCode: 13 } => $"There isn't enough room on the disk for movo {own} to take over your data, so it changed nothing. Make some room, then try again.",
            SqliteException { SqliteErrorCode: 11 or 26 } => "The file movo.db is damaged, so movo can't read it. movo changed nothing. Move every file whose name begins with movo.db out of movo's folder, then try again. movo then starts like a new one, and there you can choose your newest backup from the folder backups.",
            Growth.Unfit { Newer: true } => $"A newer movo has worked with this data, and movo {own} can't read what that one saved. Nothing was changed. Start the newer one again.",
            _ when from is not null => $"movo {own} couldn't take over your data from movo {from}, so it changed nothing. To go on as before, {(docker ? $"write ghcr.io/unhingged/movo:{from} after image: in your compose file and run docker compose up -d" : $"start movo {from} again")}. What went wrong is in movo's log.",
            _ => $"movo {own} can't work with the data in its folder, so it changed nothing. What went wrong is in movo's log.",
        });
    }

    public void Prepare(IServiceProvider all)
    {
        // Asked for, so that it is let go of with everything else
        services = all.GetRequiredService<Gate>() == this ? all : throw new InvalidOperationException();
        var log = all.GetRequiredService<ILogger<Gate>>();
        if (cause is not null) log.LogError(cause, "movo {Version} couldn't take over the data in its folder and changed nothing", MovoHost.Version);
        if (grown.Count > 0) log.LogInformation("The data is now as movo {Version} needs it. New: {What}", MovoHost.Version, string.Join(", ", grown));
    }

    /// <summary>In front of everything under /api.</summary>
    public async Task Pass(HttpContext c, RequestDelegate next)
    {
        if (Closed && c.Request.Path.StartsWithSegments("/api"))
        {
            if (Trouble is not null) await Again();
            if (Trouble is not null) throw Trouble;
            if (trial && !HttpMethods.IsGet(c.Request.Method) && !HttpMethods.IsHead(c.Request.Method))
                throw new Problem("updating", "movo is still checking its new version. Try again in a few seconds.", status: 503);
        }

        // Who somebody is stands in the database. The page has to open without it, to say what is wrong
        if (Trouble is not null) c.Request.Headers.Remove("Cookie");
        await next(c);
    }

    async Task Again()
    {
        await one.WaitAsync();
        try
        {
            if (Trouble is null) return;
            Open();
            Trouble = null;
            Prepare(services!);
            await Go();
        }
        catch (Problem p) { Trouble = p; }
        finally { one.Release(); }
    }

    /// <summary>The keeper says that the new version has proven itself.</summary>
    public async Task Proven()
    {
        await one.WaitAsync();
        try
        {
            trial = false;
            Care?.Forget(Care.Before, TimeSpan.Zero);
            await Go();
        }
        finally { one.Release(); }
    }

    async Task Go()
    {
        if (Closed || !listening) return;
        foreach (var kind in held)
        {
            var service = (IHostedService)(kind.ImplementationFactory?.Invoke(services!) ?? ActivatorUtilities.CreateInstance(services!, kind.ImplementationType!));
            started.Add(service);
            await service.StartAsync(default);
        }

        held = [];
    }

    public Task StartAsync(CancellationToken cancel)
    {
        listening = true;
        return Task.CompletedTask;
    }

    public async Task StopAsync(CancellationToken cancel)
    {
        foreach (var service in started) await service.StopAsync(cancel);
    }

    public void Dispose() => Care?.Dispose();

    /// <summary>For Docker's health check, for the keeper and for whoever watches from outside: the data is taken over and the database answers.</summary>
    public async Task<IResult> Ready(IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        var ok = Trouble is null;
        try
        {
            if (ok)
            {
                await using var db = await dbs.CreateDbContextAsync(cancel);
                await db.Settings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == nameof(ServerInfo), cancel);
            }
        }
        catch (SqliteException) { ok = false; }

        return Results.Json(new { MovoHost.Version, ok, why = Trouble?.Message }, Json.Options, statusCode: ok ? 200 : 503);
    }
}
