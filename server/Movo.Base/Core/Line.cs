using System.Data.Common;
using System.Diagnostics;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Movo;

/// <summary>Somebody who has something for the database that isn't in it yet.</summary>
public interface IUnsaved
{
    /// <summary>When it is saved, or null when this question doesn't need it.</summary>
    Task? For(DbCommand question);
    /// <summary>Somebody waited long enough and read without it.</summary>
    void Missed();
}

/// <summary>
/// Everybody who wants to change something in the database stands in line here. SQLite lets one writer in, and whoever comes second waits there by putting a whole thread to sleep and looking
/// again. Twenty who wait take twenty threads, and then nobody is left to answer anything, also not those who only read and need no turn. In this line nobody takes a thread, and they go in the
/// order they came. Only the first one meets SQLite itself, where somebody outside of movo may still be writing.
/// It needs nothing from those who write: every change through a <see cref="Db"/> passes here.
/// </summary>
public sealed class Line : IDbTransactionInterceptor, IDbCommandInterceptor, IDbConnectionInterceptor
{
    /// <summary>As long as SQLite itself would wait.</summary>
    public TimeSpan Patience { get; set; } = TimeSpan.FromSeconds(15);
    readonly SemaphoreSlim one = new(1);
    volatile Turn? now;
    int waiting;

    /// <summary>Who changes something right now, and since when. Of several changes that belong together it is known when SQLite let them in.</summary>
    sealed record Turn(DbConnection Connection, string By, long Since) { public bool Whole { get; init; } public volatile bool In; public HashSet<Changes> Made { get; } = []; }

    // ---------- What changed, for whoever keeps something of it in memory ----------

    /// <summary>How often these tables changed. It goes up when the change can be read and before whoever made it goes on, so whoever reads the number first and the tables after it never keeps something old.</summary>
    public sealed class Changes(params string[] tables)
    {
        int count;
        public int Count => Volatile.Read(ref count);
        internal void More() => Interlocked.Increment(ref count);
        /// <summary>A table that is only read for the change counts too. That happens rarely, and then something is read once more than it has to be.</summary>
        internal bool In(string command) => tables.Any(t => command.Contains(t, StringComparison.Ordinal));
    }

    volatile Changes[] watched = [];

    public Changes Watch(params string[] tables)
    {
        var mine = new Changes(tables);
        lock (lately) watched = [.. watched, mine];
        return mine;
    }

    // ---------- Who only reads, and what isn't saved yet ----------

    /// <summary>So long somebody waits for it altogether, however much they read. After that they get what is there.</summary>
    static readonly TimeSpan AWhile = TimeSpan.FromMilliseconds(300);
    public IUnsaved? Unsaved { get; set; }
    int waits;
    /// <summary>How often somebody waited for it. For tests.</summary>
    public int Waits => Volatile.Read(ref waits);

    async ValueTask Read(DbCommand question, CancellationToken cancel)
    {
        if (Unsaved is not { } from || from.For(question) is not { } saved) return;
        Interlocked.Increment(ref waits);
        // A loop may go on for hours, so each of its questions has its own while
        var (asker, since) = (Doing.Now is { Asked: true } one ? one : null, Stopwatch.GetTimestamp());
        var left = AWhile - (asker?.Waited ?? default);
        try { await saved.WaitAsync(left > TimeSpan.Zero ? left : TimeSpan.Zero, cancel); }
        catch (TimeoutException) { from.Missed(); }
        var took = Stopwatch.GetElapsedTime(since);
        asker?.Wait(took);
    }

    /// <summary>A loop waits for so long while somebody opens something, then it goes on all the same.</summary>
    static readonly TimeSpan Kind = TimeSpan.FromSeconds(5);
    int opening;

    /// <summary>
    /// Somebody waits for something on the same disk, such as a film that begins. Until this is thrown away no loop begins to write. On a busy disk one change takes more than half a second, and
    /// whoever wants to read there waits for it.
    /// </summary>
    public IDisposable Opens()
    {
        Interlocked.Increment(ref opening);
        return new Opened(this);
    }

    sealed class Opened(Line of) : IDisposable
    {
        int gone;
        public void Dispose() { if (Interlocked.Exchange(ref gone, 1) == 0) Interlocked.Decrement(ref of.opening); }
    }

    public int Waiting => Volatile.Read(ref waiting);
    /// <summary>Outside: it is this one's turn, but SQLite doesn't let it in. So somebody who isn't movo writes.</summary>
    public (string By, TimeSpan For, bool Outside)? Now => now is { } turn ? (turn.By, Stopwatch.GetElapsedTime(turn.Since), turn.Whole && !turn.In) : null;

    // ---------- Who wrote, for Pulse. Names of loops and addresses, and numbers ----------

    static readonly TimeSpan Minute = TimeSpan.FromMinutes(1);
    readonly Queue<(string By, long Since, TimeSpan Took)> lately = new();
    (string By, TimeSpan For) waited;

    void Note(Turn turn)
    {
        lock (lately)
        {
            lately.Enqueue((turn.By, turn.Since, Stopwatch.GetElapsedTime(turn.Since)));
            while (lately.Count > 5000 || lately.TryPeek(out var old) && Stopwatch.GetElapsedTime(old.Since) > Minute) lately.Dequeue();
        }
    }

    /// <summary>Many short changes one after the other keep everybody else waiting just like a long one, and then no single one is to blame.</summary>
    public string Lately()
    {
        lock (lately)
        {
            var all = lately.Where(l => Stopwatch.GetElapsedTime(l.Since) <= Minute).GroupBy(l => l.By).Select(g => (By: g.Key, Times: g.Count(), Took: g.Sum(l => l.Took.TotalSeconds))).OrderByDescending(g => g.Took).ToList();
            return all.Count == 0 ? "nobody" : string.Join(", ", all.Take(5).Select(g => string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{g.By} ({g.Times} times, {g.Took:0.0} s)"))) + (all.Count > 5 ? $" and {all.Count - 5} more" : "");
        }
    }

    /// <summary>Who had to wait longest for a turn since this was asked last.</summary>
    public (string By, TimeSpan For) Waited()
    {
        lock (lately)
        {
            var longest = waited;
            waited = default;
            return longest;
        }
    }

    async ValueTask Enter(DbConnection connection, bool whole, CancellationToken cancel)
    {
        if (now?.Connection == connection) return;
        var (doing, since) = (Doing.Now, Stopwatch.GetTimestamp());
        if (doing is { Asked: false })
        {
            while (Volatile.Read(ref opening) > 0 && Stopwatch.GetElapsedTime(since) < Kind) await Task.Delay(50, cancel);
            since = Stopwatch.GetTimestamp();
        }

        Interlocked.Increment(ref waiting);
        try { if (!await one.WaitAsync(Patience, cancel)) throw Full(); }
        finally
        {
            Interlocked.Decrement(ref waiting);
            var took = Stopwatch.GetElapsedTime(since);
            doing?.Database(took);
            lock (lately) if (took > waited.For) waited = (Doing.Name, took);
        }

        now = new(connection, Doing.Name, Stopwatch.GetTimestamp()) { Whole = whole };
    }

    void Enter(DbConnection connection, bool whole)
    {
        if (now?.Connection == connection) return;
        if (!one.Wait(Patience)) throw Full();
        now = new(connection, Doing.Name, Stopwatch.GetTimestamp()) { Whole = whole };
    }

    /// <summary>The same as SQLite says it, so whoever tries again for the one does so for the other.</summary>
    SqliteException Full() => new($"SQLite Error 5: 'database is locked'.{(Now is var (by, time, _) ? $" {by} has been writing for {time.TotalSeconds:0} s." : "")}", 5);

    /// <param name="end">False after one command: the others of the same change still come.</param>
    void Leave(DbConnection? connection, bool end = true)
    {
        if (now is not { } turn || turn.Connection != connection || turn.Whole && !end) return;
        now = null;
        foreach (var made in turn.Made) made.More();
        Note(turn);
        one.Release();
    }

    async ValueTask Enter(DbCommand command, CancellationToken cancel)
    {
        await Enter(command.Connection!, false, cancel);
        Made(command);
    }

    void Enter(DbCommand command)
    {
        Enter(command.Connection!, false);
        Made(command);
    }

    void Made(DbCommand command) => now!.Made.UnionWith(watched.Where(w => w.In(command.CommandText)));

    static bool Writes(DbCommand command)
    {
        var text = command.CommandText.AsSpan().TrimStart();
        return !text.StartsWith("SELECT", StringComparison.OrdinalIgnoreCase) && !text.StartsWith("PRAGMA", StringComparison.OrdinalIgnoreCase);
    }

    // ---------- Several changes that belong together ----------

    public async ValueTask<InterceptionResult<DbTransaction>> TransactionStartingAsync(DbConnection connection, TransactionStartingEventData about, InterceptionResult<DbTransaction> result, CancellationToken cancel = default)
    {
        await Enter(connection, true, cancel);
        return result;
    }

    public InterceptionResult<DbTransaction> TransactionStarting(DbConnection connection, TransactionStartingEventData about, InterceptionResult<DbTransaction> result)
    {
        Enter(connection, true);
        return result;
    }

    public ValueTask<DbTransaction> TransactionStartedAsync(DbConnection connection, TransactionEndEventData about, DbTransaction result, CancellationToken cancel = default) => new(TransactionStarted(connection, about, result));
    public DbTransaction TransactionStarted(DbConnection connection, TransactionEndEventData about, DbTransaction result)
    {
        if (now is { } turn && turn.Connection == connection) turn.In = true;
        return result;
    }

    public Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData about, CancellationToken cancel = default) { Leave(about.Connection()); return Task.CompletedTask; }
    public void TransactionCommitted(DbTransaction transaction, TransactionEndEventData about) => Leave(about.Connection());

    // ---------- One change alone ----------

    public async ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData about, InterceptionResult<int> result, CancellationToken cancel = default)
    {
        if (Writes(command)) await Enter(command, cancel);
        return result;
    }

    public InterceptionResult<int> NonQueryExecuting(DbCommand command, CommandEventData about, InterceptionResult<int> result)
    {
        if (Writes(command)) Enter(command);
        return result;
    }

    public async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData about, InterceptionResult<DbDataReader> result, CancellationToken cancel = default)
    {
        if (Writes(command)) await Enter(command, cancel);
        else if (command.Transaction is null) await Read(command, cancel);
        return result;
    }

    public InterceptionResult<DbDataReader> ReaderExecuting(DbCommand command, CommandEventData about, InterceptionResult<DbDataReader> result)
    {
        if (Writes(command)) Enter(command);
        return result;
    }

    public ValueTask<int> NonQueryExecutedAsync(DbCommand command, CommandExecutedEventData about, int result, CancellationToken cancel = default) => new(NonQueryExecuted(command, about, result));
    public int NonQueryExecuted(DbCommand command, CommandExecutedEventData about, int result)
    {
        Leave(command.Connection, end: false);
        Doing.Now?.Database(about.Duration);
        return result;
    }

    // ---------- How long the database takes, for Pulse ----------

    public ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData about, DbDataReader result, CancellationToken cancel = default) => new(ReaderExecuted(command, about, result));
    public DbDataReader ReaderExecuted(DbCommand command, CommandExecutedEventData about, DbDataReader result) { Doing.Now?.Database(about.Duration); return result; }
    public InterceptionResult DataReaderDisposing(DbCommand command, DataReaderDisposingEventData about, InterceptionResult result) { Doing.Now?.Database(about.Duration); return result; }

    // ---------- However it ended ----------

    /// <summary>EF Core closes the connection after every change, also when it broke or was taken back, and then nobody is left standing in the way.</summary>
    public void ConnectionClosed(DbConnection connection, ConnectionEndEventData about) => Leave(connection);
    public Task ConnectionClosedAsync(DbConnection connection, ConnectionEndEventData about) { Leave(connection); return Task.CompletedTask; }
    public void ConnectionDisposed(DbConnection connection, ConnectionEndEventData about) => Leave(connection);
    public Task ConnectionDisposedAsync(DbConnection connection, ConnectionEndEventData about) { Leave(connection); return Task.CompletedTask; }
}

static class Ends
{
    /// <summary>A transaction that has ended no longer knows its connection.</summary>
    public static DbConnection? Connection(this TransactionEndEventData about) => about.Context?.Database is { } db ? Microsoft.EntityFrameworkCore.RelationalDatabaseFacadeExtensions.GetDbConnection(db) : null;
}
