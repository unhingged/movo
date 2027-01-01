using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Movo;

public static class Turns
{
    /// <summary>
    /// One change at a time. SQLite lets one writer in, and what was read before is forgotten, so a rule is checked against what is true now.
    /// Whoever reads a row, changes a part of it and saves it needs this, and so does whoever looks for a row and then adds it. Two at once would lose one change, and nobody sees it.
    /// Never ask an outside service in here: everybody else waits.
    /// </summary>
    public static async Task InTurn(this Db db, Func<Task> work, CancellationToken cancel)
    {
        await using var change = await db.Database.BeginTransactionAsync(cancel);
        db.ChangeTracker.Clear();
        await work();
        await change.CommitAsync(cancel);
    }

    /// <summary>Starts something that nobody who asks waits for. It doesn't know who started it, and doesn't end with them.</summary>
    public static void Apart(Func<Task> work)
    {
        using (ExecutionContext.SuppressFlow()) _ = Task.Run(work);
    }

    /// <summary>
    /// Saves what only spares movo the same work another time. Whoever asked has the answer already, so they wait a moment at most, and when the database is busy movo finds it out again later.
    /// </summary>
    /// <param name="wait">False: they don't even wait for that moment.</param>
    public static async Task Aside(ILogger log, Func<Task> save, bool wait = true)
    {
        Task going;
        using (ExecutionContext.SuppressFlow())
            going = Task.Run(async () =>
            {
                try { await save(); }
                catch (Exception e) when (e.Busy()) { log.SayBusy(e); }
            });
        if (wait && await Task.WhenAny(going, Task.Delay(50)) == going) await going;
    }

    /// <summary>Somebody else wrote for so long that this one gave up. Nothing is broken, and nothing was changed.</summary>
    public static bool Busy(this Exception? e) => e is SqliteException { SqliteErrorCode: 5 or 6 } || e is DbUpdateException && e.InnerException.Busy();

    static long said;
    static int more;

    /// <summary>One line a minute, however many had to give up. What was going on then says <see cref="Pulse"/>.</summary>
    public static void SayBusy(this ILogger log, Exception e)
    {
        var (now, last) = (Environment.TickCount64, Interlocked.Read(ref said));
        if (last > 0 && now - last < 60_000 || Interlocked.CompareExchange(ref said, now, last) != last) { Interlocked.Increment(ref more); return; }
        var others = Interlocked.Exchange(ref more, 0);
        log.LogWarning("The database was busy for too long, so something wasn't saved and has to be tried again. {Why}{More}", (e is DbUpdateException ? e.InnerException : e)!.Message, others > 0 ? $" {others} others gave up as well since the last line." : "");
    }
}
