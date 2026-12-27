using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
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
/// loop runs, because loops would write too.
/// </summary>
public sealed class Gate(DataFolder data, bool trial) : IHostedService, IDisposable
{
    readonly SemaphoreSlim one = new(1);
    readonly List<IHostedService> started = [];
    List<ServiceDescriptor> held = [];
    IServiceProvider? services;
    bool trial = trial, listening;

    public Care? Care { get; private set; }
    public Problem? Trouble { get; private set; }

    /// <summary>Every table has the columns this version asks for.</summary>
    public bool Fits { get; private set; }

    bool Closed => trial || Trouble is not null;

    /// <summary>Before the services are made. Takes the loops out of them when they have to wait.</summary>
    public void Look(IServiceCollection all)
    {
        try { Care = Care.Open(data.Path, MovoHost.Version); }
        catch (Problem p) { Trouble = p; }
        if (!Closed) return;
        held = [.. all.Where(s => s.ServiceType == typeof(IHostedService) && (s.ImplementationType ?? s.ImplementationFactory?.Method.DeclaringType) is { } t && t.Namespace?.StartsWith("Movo", StringComparison.Ordinal) == true && !t.IsAssignableTo(typeof(IAlways)))];
        foreach (var one in held) all.Remove(one);
        all.AddHostedService(_ => this);
    }

    public async Task Prepare(IServiceProvider all)
    {
        // Asked for, so that it is let go of with everything else
        services = all.GetRequiredService<Gate>() == this ? all : throw new InvalidOperationException();
        if (Trouble is not null) return;
        await using var scope = all.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Db>();
        // "movo new-password owner" can come while a brand-new movo makes its tables. Then one of them was faster, and the other finds them there
        for (var tries = 1; ; tries++)
            try
            {
                await db.Database.EnsureCreatedAsync();
                await db.Database.ExecuteSqlRawAsync("PRAGMA journal_mode=WAL");
                break;
            }
            catch (Microsoft.Data.Sqlite.SqliteException e) when (e.SqliteErrorCode is 1 or 5 or 6 && tries < 50) { await Task.Delay(100); }

        Fits = await Fit(db, all.GetRequiredService<ILogger<Gate>>());
    }

    static async Task<bool> Fit(Db db, ILogger log)
    {
        var fits = true;
        foreach (var kind in db.Model.GetEntityTypes().Where(e => e.GetTableName() is not null))
        {
            var table = StoreObjectIdentifier.Table(kind.GetTableName()!, kind.GetSchema());
            var ask = $"SELECT {string.Join(", ", kind.GetProperties().Select(p => $"\"{p.GetColumnName(table)}\""))} FROM \"{table.Name}\" LIMIT 0";
            try { await db.Database.ExecuteSqlRawAsync(ask); }
            catch (Exception e) when (e is Microsoft.Data.Sqlite.SqliteException) { log.LogError("The table {Table} doesn't fit this version of movo: {Why}", table.Name, e.Message); fits = false; }
        }

        return fits;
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
            Care = Care.Open(data.Path, MovoHost.Version);
            Trouble = null;
            await Prepare(services!);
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

    /// <summary>For Docker's health check, for the keeper and for whoever watches from outside: the database answers and its tables fit.</summary>
    public async Task<IResult> Ready(IDbContextFactory<Db> dbs, CancellationToken cancel)
    {
        var ok = Trouble is null && Fits;
        try
        {
            if (ok)
            {
                await using var db = await dbs.CreateDbContextAsync(cancel);
                await db.Settings.AsNoTracking().FirstOrDefaultAsync(s => s.Key == nameof(ServerInfo), cancel);
            }
        }
        catch (Microsoft.Data.Sqlite.SqliteException) { ok = false; }

        return Results.Json(new { MovoHost.Version, ok, why = Trouble?.Message }, Json.Options, statusCode: ok ? 200 : 503);
    }
}
