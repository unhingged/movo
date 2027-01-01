using System.Data.Common;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Movo;

/// <summary>
/// Everybody who opens movo.db goes through here. SQLite would delete its two files beside the database (-wal and -shm) when the last one closes it, and make them again for the next one.
/// In a folder that Docker lends from a Mac, whoever makes a file and keeps it open is alone with it: nobody else sees its locks. Then movo and "movo new-password owner"
/// both wrote, and a part of what each one saved was gone, without an error. So the files stay, and are made while nobody else is there (<see cref="Care.Turn"/>).
/// <para>The first of them is empty after the last one has closed. Otherwise its lines would end up in an older movo.db that somebody puts back by hand.</para>
/// </summary>
public sealed class Stays : DbConnectionInterceptor
{
    /// <summary>SQLITE_FCNTL_PERSIST_WAL</summary>
    const int Persist = 10;

    internal static readonly Stays Always = new();
    /// <summary>A connection from the pool is opened many times, but SQLite opened it once.</summary>
    static readonly ConditionalWeakTable<SQLitePCL.sqlite3, Stays> told = [];

    [DllImport("e_sqlite3")]
    static extern int sqlite3_file_control(IntPtr db, [MarshalAs(UnmanagedType.LPUTF8Str)] string? which, int what, ref int on);

    public static void On(SqliteConnection file)
    {
        if (!told.TryAdd(file.Handle!, Always)) return;
        var on = 1;
        if (sqlite3_file_control(file.Handle!.DangerousGetHandle(), null, Persist, ref on) is var code and not 0) throw new SqliteException("SQLite didn't keep the files beside the database.", code);
        using var rules = file.CreateCommand();
        // And Carry brings its lines into movo.db, not whoever saves something
        rules.CommandText = $"PRAGMA journal_size_limit=0; PRAGMA wal_autocheckpoint={Carry.AtMost}";
        rules.ExecuteNonQuery();
    }

    public override void ConnectionOpened(DbConnection connection, ConnectionEndEventData about) => On((SqliteConnection)connection);

    public override Task ConnectionOpenedAsync(DbConnection connection, ConnectionEndEventData about, CancellationToken cancel = default)
    {
        On((SqliteConnection)connection);
        return Task.CompletedTask;
    }
}
