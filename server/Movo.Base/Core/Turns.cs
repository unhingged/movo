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
}
