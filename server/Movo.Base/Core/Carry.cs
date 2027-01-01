using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Movo;

/// <summary>
/// What movo saves goes into a log beside the database first, and from there into the database. SQLite does the second with the first change that finds the log long enough, and on a slow disk that
/// change took ten seconds, with everybody in the <see cref="Line"/> behind it. Here it happens apart from every change. It holds up nobody who reads or writes, and nothing is lost when the power
/// fails: the log is on the disk already.
/// </summary>
public sealed class Carry(IServiceScopeFactory scopes, ILogger<Carry> log, DataFolder data) : Loop(scopes, log)
{
    /// <summary>In bytes. A quarter of what SQLite waits for: little at a time, because whoever saves something meanwhile waits for the same disk.</summary>
    const long Long = 1_000_000;
    /// <summary>In pages, for SQLite itself: should this loop ever not keep up, the log still doesn't grow without end.</summary>
    internal const int AtMost = 25_000;

    protected override TimeSpan Every => TimeSpan.FromSeconds(5);
    protected override string What => "carrying the database's log over";

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        if (new FileInfo(data.In("movo.db") + "-wal") is not { Exists: true, Length: > Long }) return;
        var db = services.GetRequiredService<Db>();
        await db.Database.OpenConnectionAsync(cancel);
        await using var carry = db.Database.GetDbConnection().CreateCommand();
        carry.CommandText = "PRAGMA wal_checkpoint(PASSIVE)";
        // The log only begins anew when all of it was carried over, and what somebody saved meanwhile is left. That is less each time
        for (var n = 0; n < 5; n++)
        {
            await using var row = await carry.ExecuteReaderAsync(cancel);
            if (!await row.ReadAsync(cancel) || row.GetInt64(1) == row.GetInt64(2)) return;
        }
    }
}
