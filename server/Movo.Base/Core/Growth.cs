using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace Movo;

/// <summary>
/// What happens to stored values when comparing can't know it: a column with a new name or another meaning, two rows where now only one may be.
/// </summary>
/// <param name="Since">The version it comes with.</param>
/// <param name="Table">Where. A movo without this table leaves the step out.</param>
/// <param name="Why">One sentence for whoever reads this in a year.</param>
/// <param name="Sql">Only what happens to values and names, with every name in "double quotes". Types, indexes and whatever is new follow by themselves afterwards.</param>
public sealed record HandStep(string Since, string Table, string Why, params string[] Sql);

/// <summary>
/// Brings the database of an older movo to what this one needs, before anything else opens it. Nobody writes down how: the tables this movo asks for are
/// compared with the ones that are there. What is missing is added, with a value to begin with, so that an older movo could still write next to it. A table that
/// can't be changed in place is made anew with everything that was in it. What comparing can't know is a <see cref="HandStep"/>.
/// <para>All of it is one transaction. There is only before and after, also when the power fails, and a second movo that starts at the same moment waits and finds it done.</para>
/// </summary>
public sealed class Growth
{
    /// <summary>
    /// In the order they came. The database counts how many it has seen (user_version), so only ever add one at the end, and never change or remove one that was released.
    /// For example: new("0.2.0", "Downloads", "Name says since then what the site calls it", """ALTER TABLE "Downloads" RENAME COLUMN "Name" TO "Release" """)
    /// </summary>
    public static readonly IReadOnlyList<HandStep> Steps = [];

    /// <summary>A database this movo can't use. The message is for the log, and holds no values.</summary>
    public sealed class Unfit(string message, bool newer = false) : Exception(message)
    {
        /// <summary>A newer movo has worked with it.</summary>
        public bool Newer => newer;
    }

    sealed record Column(string Type, string Collation, bool Filled, bool Begins, int Key);

    readonly Db db;
    readonly SqliteConnection file;
    readonly IReadOnlyList<HandStep> steps;
    readonly Action? cut;
    readonly IModel model;
    readonly List<string> did = [];

    Growth(Db db, IReadOnlyList<HandStep> steps, Action? cut)
    {
        (this.db, this.steps, this.cut, file) = (db, steps, cut, (SqliteConnection)db.Database.GetDbConnection());
        model = db.GetService<IDesignTimeModel>().Model;
    }

    /// <summary>Gives back what it did, for the log. Throws an <see cref="Unfit"/> or a <see cref="SqliteException"/> when it can't, and then nothing has changed.</summary>
    /// <param name="db">On a connection of its own that isn't kept for others: while tables are made anew, it doesn't look after what points to them.</param>
    /// <param name="cut">For tests: called before every change, and may throw as if the power had failed.</param>
    public static IReadOnlyList<string> Run(Db db, IReadOnlyList<HandStep>? steps = null, Action? cut = null)
    {
        db.Database.OpenConnection();
        return new Growth(db, steps ?? Steps, cut).Go();
    }

    IReadOnlyList<string> Go()
    {
        if (Seen == steps.Count && Tables().Count == 0 && Indexes().Count == 0) return [];
        did.Clear();
        // Has to be said before the transaction. Without it, making a table anew would delete what belongs to its rows
        Do("PRAGMA foreign_keys=OFF");
        using var all = file.BeginTransaction();
        // Only now nobody else can change it any more
        var isNew = Ask("SELECT count(*) FROM sqlite_master WHERE type = 'table'") == 0;
        if (Seen > steps.Count) throw new Unfit($"It has seen {Seen} steps, and this movo knows {steps.Count}.", newer: true);
        if (!isNew)
            foreach (var step in steps.Skip((int)Seen).Where(s => Columns(s.Table).Count > 0))
            {
                foreach (var sql in step.Sql) Change(sql);
                did.Add($"{step.Table}: {step.Why}");
            }

        foreach (var sql in Sql(Tables())) Change(sql);
        foreach (var sql in Indexes()) Change(sql);
        var done = did.ToList();
        Change($"PRAGMA user_version={steps.Count}");
        if (Tables().Count > 0 || Indexes().Count > 0) throw new Unfit($"It still doesn't fit: {string.Join(", ", did.Skip(done.Count))}.");
        if (!isNew && Ask("SELECT count(*) FROM pragma_foreign_key_check") > 0) throw new Unfit("Some rows would point to something that isn't there.");
        cut?.Invoke();
        all.Commit();
        return isNew ? [] : done;
    }

    long Seen => Ask("PRAGMA user_version");

    /// <summary>All of what this movo asks for, as if nothing were there. Fresh each time: writing the SQL of a table takes its key out of it.</summary>
    IReadOnlyList<MigrationOperation> Asked() => db.GetService<IMigrationsModelDiffer>().GetDifferences(null, model.GetRelationalModel());

    // ---------- What is missing ----------

    List<MigrationOperation> Tables()
    {
        List<MigrationOperation> all = [];
        foreach (var table in Asked().OfType<CreateTableOperation>())
        {
            var there = Columns(table.Name);
            if (there.Count == 0)
            {
                all.Add(table);
                did.Add($"the table {table.Name}");
                continue;
            }

            foreach (var (name, column) in there)
                if (column is { Filled: true, Begins: false } && table.Columns.All(c => !Same(c.Name, name))) throw new Unfit($"{table.Name}.{name} has to be filled, and this movo doesn't know it.", newer: true);

            List<MigrationOperation> anew = [];
            foreach (var c in table.Columns)
                if (there.GetValueOrDefault(c.Name) is { } old && (!Same(old.Type, c.ColumnType!) || !Same(old.Collation, c.Collation ?? "BINARY") || old.Filled == c.IsNullable))
                    anew.Add(new AlterColumnOperation { Table = table.Name, Name = c.Name, ClrType = c.ClrType, ColumnType = c.ColumnType, Collation = c.Collation, IsNullable = c.IsNullable, DefaultValue = c.IsNullable ? null : Begin(table.Name, c), OldColumn = { ClrType = c.ClrType, ColumnType = old.Type, IsNullable = !old.Filled } });
            // EF makes a table anew for any of these, and takes what it should look like from the model
            if (anew.Count == 0 && (!Keys(there).SequenceEqual(table.PrimaryKey?.Columns ?? [], StringComparer.OrdinalIgnoreCase) || !Links(table.Name).SetEquals(table.ForeignKeys.Select(Link))) && table.Columns.FirstOrDefault(c => there.ContainsKey(c.Name)) is { } any)
                anew.Add(new AlterColumnOperation { Table = table.Name, Name = any.Name, ClrType = any.ClrType, ColumnType = any.ColumnType, IsNullable = any.IsNullable, OldColumn = { ClrType = any.ClrType, ColumnType = any.ColumnType, IsNullable = any.IsNullable } });
            if (anew.Count > 0) did.Add($"{table.Name} made anew for {string.Join(" and ", anew.Cast<AlterColumnOperation>().Select(a => a.Name))}");
            all.AddRange(anew);

            foreach (var c in table.Columns.Where(c => !there.ContainsKey(c.Name)))
            {
                all.Add(new AddColumnOperation { Table = table.Name, Name = c.Name, ClrType = c.ClrType, ColumnType = c.ColumnType, Collation = c.Collation, IsNullable = c.IsNullable, DefaultValue = c.IsNullable ? null : Begin(table.Name, c), DefaultValueSql = c.DefaultValueSql });
                did.Add($"{table.Name}.{c.Name}");
            }
        }

        return all;
    }

    List<string> Indexes()
    {
        List<string> all = [];
        var made = Asked();
        foreach (var table in made.OfType<CreateTableOperation>())
        {
            var asked = made.OfType<CreateIndexOperation>().Where(i => i.Table == table.Name).ToDictionary(i => i.Name, i => Sql([i]).Single(), StringComparer.OrdinalIgnoreCase);
            var there = Rows("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL AND tbl_name = $a COLLATE NOCASE", table.Name, r => (Name: r.GetString(0), Sql: r.GetString(1)));
            foreach (var (name, _) in there.Where(i => asked.GetValueOrDefault(i.Name) != i.Sql)) { all.Add($"DROP INDEX {Quoted(name)}"); did.Add($"without the index {name}"); }
            foreach (var (name, sql) in asked.Where(i => there.All(t => t.Name != i.Key || t.Sql != i.Value))) { all.Add(sql); did.Add($"the index {name}"); }
        }

        return all;
    }

    /// <summary>What rows that are already there get in a new column: what a new row has before anybody says anything, or nothing in the way of that kind.</summary>
    object Begin(string table, AddColumnOperation column)
    {
        if (column.DefaultValue is { } said) return said;
        var (property, kind) = model.GetEntityTypes().Where(e => e.GetTableName() == table).SelectMany(e => e.GetProperties().Select(p => (p, e))).First(p => p.p.GetColumnName() == column.Name);
        var fresh = property.PropertyInfo is null || kind.ClrType.GetConstructor([]) is null ? null : property.PropertyInfo.GetValue(Activator.CreateInstance(kind.ClrType));
        var type = Nullable.GetUnderlyingType(property.ClrType) ?? property.ClrType;
        var value = fresh ?? (type == typeof(string) ? "" : type == typeof(byte[]) ? Array.Empty<byte>() : type.IsValueType ? Activator.CreateInstance(type) : null)
            ?? throw new Unfit($"{table}.{column.Name} has to be filled, and {kind.ClrType.Name} gives it nothing to begin with.");
        return property.GetRelationalTypeMapping().Converter is { } converter ? converter.ConvertToProvider(value)! : value;
    }

    // ---------- What is there ----------

    Dictionary<string, Column> Columns(string table)
    {
        var all = Rows("SELECT name, type, \"notnull\", dflt_value IS NOT NULL, pk FROM pragma_table_info($a)", table, r => (Name: r.GetString(0), Type: r.GetString(1), Filled: r.GetBoolean(2), Begins: r.GetBoolean(3), Key: r.GetInt32(4)));
        return all.ToDictionary(c => c.Name, c =>
        {
            // The one thing only SQLite's own interface tells
            SQLitePCL.raw.sqlite3_table_column_metadata(file.Handle, "main", table, c.Name, out _, out var collation, out _, out _, out _);
            return new Column(c.Type, collation, c.Filled, c.Begins, c.Key);
        }, StringComparer.OrdinalIgnoreCase);
    }

    static IEnumerable<string> Keys(Dictionary<string, Column> there) => there.Where(c => c.Value.Key > 0).OrderBy(c => c.Value.Key).Select(c => c.Key);

    HashSet<string> Links(string table) => Rows("SELECT id, \"from\", \"to\", \"table\", on_delete FROM pragma_foreign_key_list($a) ORDER BY id, seq", table, r => (Id: r.GetInt32(0), Pair: $"{r.GetString(1)}>{r.GetString(2)}", To: $"{r.GetString(3)} {r.GetString(4)}"))
        .GroupBy(l => (l.Id, l.To)).Select(g => $"{string.Join(' ', g.Select(l => l.Pair))} {g.Key.To}").ToHashSet(StringComparer.OrdinalIgnoreCase);

    static string Link(AddForeignKeyOperation f) => $"{string.Join(' ', f.Columns.Zip(f.PrincipalColumns!, (from, to) => $"{from}>{to}"))} {f.PrincipalTable} " + f.OnDelete switch
    {
        ReferentialAction.Cascade => "CASCADE", ReferentialAction.SetNull => "SET NULL", ReferentialAction.SetDefault => "SET DEFAULT", ReferentialAction.Restrict => "RESTRICT", _ => "NO ACTION",
    };

    // ---------- Asking and changing ----------

    static bool Same(string a, string b) => a.Equals(b, StringComparison.OrdinalIgnoreCase);
    static string Quoted(string name) => $"\"{name.Replace("\"", "\"\"")}\"";

    /// <summary>As EF writes it. What it wants to say outside a transaction, about what points where, is said already.</summary>
    IEnumerable<string> Sql(IReadOnlyList<MigrationOperation> what) => what.Count == 0 ? [] : db.GetService<IMigrationsSqlGenerator>().Generate(what, model).Where(c => !c.TransactionSuppressed).Select(c => c.CommandText.Trim().TrimEnd(';'));

    void Change(string sql)
    {
        cut?.Invoke();
        Do(sql);
    }

    void Do(string sql)
    {
        using var command = file.CreateCommand();
        command.CommandText = sql;
        command.ExecuteNonQuery();
    }

    long Ask(string sql)
    {
        using var command = file.CreateCommand();
        command.CommandText = sql;
        return (long)command.ExecuteScalar()!;
    }

    List<T> Rows<T>(string sql, string about, Func<SqliteDataReader, T> read)
    {
        using var command = file.CreateCommand();
        command.CommandText = sql;
        command.Parameters.AddWithValue("$a", about);
        using var rows = command.ExecuteReader();
        var all = new List<T>();
        while (rows.Read()) all.Add(read(rows));
        return all;
    }
}
