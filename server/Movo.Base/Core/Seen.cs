using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo;

/// <summary>
/// When each device was last here. Every question somebody asks says it again, and SQLite lets one writer in: noted in the database at once, a question that only reads
/// waits for whoever writes, and breaks when that takes long. So it stands here, and goes into the database in one go, once a minute and when movo stops.
/// Whoever shows or checks the time of a row from the database asks here, because the row may be older.
/// </summary>
public sealed class Seen
{
    readonly ConcurrentDictionary<string, (string PersonId, DateTimeOffset At)> devices = new();

    public DateTimeOffset At(Session device) => devices.TryGetValue(device.Id, out var now) && now.At > device.SeenAt ? now.At : device.SeenAt;

    public PersonView View(Person person)
    {
        var last = person.SeenAt;
        foreach (var (personId, at) in devices.Values) if (personId == person.Id && !(last >= at)) last = at;
        return person.View() with { SeenAt = last };
    }

    internal void Note(Session device, DateTimeOffset now) => devices[device.Id] = (device.PersonId, now);

    /// <summary>Only changes what is there: a device that was signed out in between stays signed out. What couldn't be saved stays here for the next time.</summary>
    public async Task Save(Db db, CancellationToken cancel)
    {
        var now = devices.ToArray();
        if (now.Length == 0) return;
        await db.InTurn(async () =>
        {
            foreach (var (id, (_, at)) in now) await db.Sessions.Where(s => s.Id == id && s.SeenAt < at).ExecuteUpdateAsync(s => s.SetProperty(x => x.SeenAt, at), cancel);
            foreach (var person in now.GroupBy(d => d.Value.PersonId))
            {
                DateTimeOffset? at = person.Max(d => d.Value.At);
                await db.People.Where(p => p.Id == person.Key && (p.SeenAt == null || p.SeenAt < at)).ExecuteUpdateAsync(p => p.SetProperty(x => x.SeenAt, at), cancel);
            }
        }, cancel);
        // Whoever came again while this was saved stays
        foreach (var one in now) devices.TryRemove(one);
    }
}

public sealed class SeenLoop(IServiceScopeFactory scopes, ILogger<SeenLoop> log, Seen seen) : Loop(scopes, log)
{
    readonly IServiceScopeFactory scopes = scopes;

    protected override TimeSpan Every => TimeSpan.FromMinutes(1);

    public override Task Once(IServiceProvider services, CancellationToken cancel) => seen.Save(services.GetRequiredService<Db>(), cancel);

    public override async Task StopAsync(CancellationToken cancel)
    {
        await base.StopAsync(cancel);
        await using var scope = scopes.CreateAsyncScope();
        // At worst a device was last here a minute earlier than it was
        try { await Once(scope.ServiceProvider, cancel); }
        catch (Exception e) when (e is Microsoft.Data.Sqlite.SqliteException or OperationCanceledException) { }
    }
}
