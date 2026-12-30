using System.Collections;
using System.Reflection;
using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Movo.Whole.Tests;

/// <summary>Whoever updates keeps everything. These tests fail as soon as this movo can't go on with what a released one has saved, and say what to do about it.</summary>
public sealed class StoredTests : IDisposable
{
    /// <summary>
    /// Given up on purpose, with the reason why nobody misses it. For a table or a column: "Table.Column". For something inside JSON: "Class.property".
    /// </summary>
    static readonly Dictionary<string, string> Given = [];

    readonly string at = Directory.CreateTempSubdirectory("movo-stored-").FullName;
    readonly List<string> found = [];

    public void Dispose() => Directory.Delete(at, true);

    public static TheoryData<string> Released => [.. Directory.GetFiles(Stored.Folder, "*.sql").Select(f => Path.GetFileNameWithoutExtension(f))];

    void Say(string where, string what, string todo)
    {
        if (!Given.ContainsKey(where)) found.Add($"{where}: {what}\n    {todo}");
    }

    void NothingFound(string version) => Assert.True(found.Count == 0, $"""


        movo {version} is out there, and this movo can't go on with everything it has saved. Whoever updates would lose it, or movo wouldn't start any more.

        {string.Join("\n", found.Distinct())}

        A HandStep is one line at the end of Growth.Steps in server/Movo.Base/Core/Growth.cs. Something may really go? Then write it into Given in StoredTests.cs, with the reason. Never change the files in Stored/ of a version that is out: they are what people have.

        """);

    /// <summary>A new column or table needs nothing. Everything else that has to do with a table of an older version is looked at here.</summary>
    [Theory]
    [MemberData(nameof(Released))]
    public void The_tables_of_every_released_version_grow_into_these_and_keep_every_value(string version)
    {
        var path = Path.Combine(at, "movo.db");
        Stored.Fill(path, version);
        var before = Stored.Rows(version);
        using var db = Stored.Open(path);
        db.Database.OpenConnection();
        var file = (SqliteConnection)db.Database.GetDbConnection();
        var seen = (long)Stored.Ask(file, "PRAGMA user_version")[0]["user_version"]!;
        try { Growth.Run(db); }
        catch (Exception e) when (e is Growth.Unfit or SqliteException)
        {
            Say(e is SqliteException { SqliteErrorCode: 19 } && e.Message.Split("failed: ") is [_, var which] ? which.TrimEnd('\'', '.') : "The database", e.Message, e switch
            {
                Growth.Unfit { Newer: true } => "It was in that version and is gone. A new name: HandStep with ALTER TABLE \"…\" RENAME COLUMN \"…\" TO \"…\". Nobody needs it: HandStep with ALTER TABLE \"…\" DROP COLUMN \"…\".",
                Growth.Unfit when e.Message.Contains("point to", StringComparison.Ordinal) => "What a new link points to may be long gone. HandStep that puts such rows right first, with UPDATE or DELETE.",
                Growth.Unfit => "Give the property a value to begin with in its class, such as = [], or let it be null.",
                SqliteException { SqliteErrorCode: 19 } => "Rows from before don't keep this new rule. HandStep that puts them right first: with DELETE it says which one of two stays, with UPDATE what stands where nothing stood.",
                _ => "A HandStep has a mistake in its SQL, or the tables can't become these by themselves.",
            });
            NothingFound(version);
        }

        // What a step says something about is the step's business
        var steps = Growth.Steps.Skip((int)seen).ToList();
        bool Stepped(string table, string column) => steps.Any(s => s.Table == table && s.Sql.Any(q => q.Contains($"\"{column}\"", StringComparison.Ordinal)));
        var kinds = db.Model.GetEntityTypes().ToDictionary(k => k.GetTableName()!);
        foreach (var (table, rows) in before)
        {
            if (!kinds.TryGetValue(table, out var kind))
            {
                if (steps.All(s => s.Table != table)) Say(table, "this table is gone.", $"It has a new name: HandStep with ALTER TABLE \"{table}\" RENAME TO \"…\". Nobody needs it: HandStep with DROP TABLE \"{table}\".");
                continue;
            }

            var columns = kind.GetProperties().ToDictionary(p => p.GetColumnName());
            foreach (var gone in rows[0].Keys.Where(c => !columns.ContainsKey(c) && !Stepped(table, c)))
                Say($"{table}.{gone}", "this column is gone.", $"It has a new name: HandStep with ALTER TABLE \"{table}\" RENAME COLUMN \"{gone}\" TO \"…\". Nobody needs it: HandStep with ALTER TABLE \"{table}\" DROP COLUMN \"{gone}\".");

            List<object> now;
            try { now = [.. ((IQueryable<object>)typeof(DbContext).GetMethod(nameof(DbContext.Set), [])!.MakeGenericMethod(kind.ClrType).Invoke(db, null)!).AsNoTracking()]; }
            catch (Exception e) when (e is JsonException or InvalidOperationException or FormatException or InvalidCastException or ArgumentException)
            {
                Say(table, $"this movo can't read the rows any more. {(e.InnerException ?? e).Message}", "A value of an enum has a new name or is gone, or something in a JSON column has another form. Take the old one back, or HandStep with UPDATE.");
                continue;
            }

            var keys = kind.FindPrimaryKey()!.Properties;
            if (keys.Any(k => !rows[0].ContainsKey(k.GetColumnName()) || Stepped(table, k.GetColumnName()))) continue;
            string Key(Func<string, object?> of) => string.Join(' ', keys.Select(k => of(k.GetColumnName())));
            var mine = now.ToDictionary(e => Key(c => Stored.Raw(columns[c], columns[c].PropertyInfo!.GetValue(e))));
            foreach (var row in rows)
            {
                if (!mine.TryGetValue(Key(c => row[c]), out var entity))
                {
                    if (steps.All(s => s.Table != table)) Say(table, $"the row {Key(c => row[c])} is gone.", "HandStep, when that is meant to be.");
                    continue;
                }

                foreach (var (name, p) in columns)
                {
                    var value = p.PropertyInfo!.GetValue(entity);
                    if (value is null && !p.IsNullable) Say($"{table}.{name}", "it is null after the update.", "Give the property a value to begin with, such as = [].");
                    if (Stored.IsJson(p)) Whole(value, p.PropertyInfo, $"{table}.{name}");
                    if (!row.TryGetValue(name, out var was) || Stepped(table, name)) continue;
                    if (Stored.IsJson(p) && was is string json && value is not null) Kept(json, Stored.Say(value, p.ClrType), $"{table}.{name}");
                    else if (!Alike(was, Stored.Raw(p, value))) Say($"{table}.{name}", $"it was \"{was}\" and is now \"{Stored.Raw(p, value)}\".", "It has another type or another meaning, or an enum has other names: HandStep with UPDATE that says what each old value is now.");
                }
            }
        }

        NothingFound(version);
    }

    /// <summary>Settings, what TMDB said, sign-ins and other locked things, and the small files. No step reaches into what is locked, so the class itself has to go on reading it.</summary>
    [Theory]
    [MemberData(nameof(Released))]
    public void Everything_else_every_released_version_has_saved_can_still_be_read(string version)
    {
        foreach (var (name, json) in Stored.OthersOf(version))
        {
            var where = name[(name.LastIndexOfAny(['.', '+']) + 1)..];
            try
            {
                var (value, again) = Stored.Read(name, json);
                Whole(value, null, where);
                Kept(json, again, where);
            }
            catch (KeyNotFoundException) { Say(where, "this class is gone or has a new name.", "A setting is found by the name of its class, so take the name back. Only where it stands has changed? Then change it in Stored.Others. An answer of the movie database can be asked for again: HandStep with DELETE FROM \"CatalogueAnswers\"."); }
            catch (Exception e) when (e is JsonException or NotSupportedException or InvalidOperationException) { Say(where, $"what was saved can't be read. {e.Message}", "Add the new form under a new name, and go on reading the old one. An answer of the movie database can be asked for again: HandStep with DELETE FROM \"CatalogueAnswers\"."); }
        }

        NothingFound(version);
    }

    /// <summary>The version in Directory.Build.props goes up for a release, and what it saves has to be written down before it is out.</summary>
    [Fact]
    public void This_version_is_written_down()
    {
        var there = Path.Combine(Stored.Folder, $"{MovoHost.Version}.sql");
        // Never over the files of a version that people have
        if (Environment.GetEnvironmentVariable("MOVO_STORED") == "write" && !File.Exists(there)) Stored.Write(MovoHost.Version);
        Assert.True(File.Exists(there), $"Nothing in Stored/ says yet what movo {MovoHost.Version} saves. Right before its release run\n\n    MOVO_STORED=write dotnet test server/tests/Movo.Whole.Tests --filter This_version_is_written_down\n\nand keep the two new files. From then on every change is tried with them.");
    }

    // ---------- Looking into it ----------

    /// <summary>Left out on purpose, and nothing is lost without it. A letter that still waits to be sent is written already, with its link.</summary>
    static readonly HashSet<string> Dropped = ["Mail.films.jellyfin"];

    static bool Alike(object? a, object? b) => (a, b) switch { (byte[] x, byte[] y) => x.SequenceEqual(y), (long or double, long or double) => Convert.ToDouble(a) == Convert.ToDouble(b), _ => Equals(a, b) };

    static readonly NullabilityInfoContext nulls = new();

    /// <summary>Nothing in it is null where the class says that it never is. The compiler believed that, so movo would break on it much later.</summary>
    void Whole(object? value, PropertyInfo? of, string where, NullabilityInfo? may = null, int depth = 0)
    {
        may ??= of is null ? null : nulls.Create(of);
        if (value is null)
        {
            if (may?.ReadState is NullabilityState.NotNull) Say(where, "older data has nothing here, and the class says that it is never null.", "Let it be null (?), or make it a property with a value to begin with, such as { get; init; } = [];");
            return;
        }

        if (value is string or byte[] || depth > 10) return;
        if (value is IDictionary map) { foreach (var one in map.Values) Whole(one, null, where, may?.GenericTypeArguments.LastOrDefault(), depth + 1); return; }
        if (value is IEnumerable all) { foreach (var one in all) Whole(one, null, where, may?.ElementType ?? may?.GenericTypeArguments.FirstOrDefault(), depth + 1); return; }
        var type = value.GetType();
        if (type.Namespace?.StartsWith("Movo", StringComparison.Ordinal) != true || type.IsEnum) return;
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(p => p.SetMethod is not null && p.GetIndexParameters().Length == 0)) Whole(p.GetValue(value), p, $"{type.Name}.{JsonNamingPolicy.CamelCase.ConvertName(p.Name)}", null, depth + 1);
    }

    /// <summary>Everything that was in it is still in it when this movo writes it again.</summary>
    void Kept(string was, string now, string where)
    {
        using var a = JsonDocument.Parse(was);
        using var b = JsonDocument.Parse(now);
        Look(a.RootElement, b.RootElement, where);

        void Look(JsonElement x, JsonElement y, string path)
        {
            if (x.ValueKind is JsonValueKind.Object && y.ValueKind is JsonValueKind.Object)
                foreach (var p in x.EnumerateObject())
                    if (y.TryGetProperty(p.Name, out var same)) Look(p.Value, same, $"{path}.{p.Name}");
                    else if (!Dropped.Contains($"{path}.{p.Name}")) Say($"{path}.{p.Name}", "it was saved and nobody reads it any more.", "It has a new name: keep the old name for what is saved, with [JsonPropertyName].");
            else if (x.ValueKind is JsonValueKind.Array && y.ValueKind is JsonValueKind.Array && x.GetArrayLength() == y.GetArrayLength())
                foreach (var (one, other) in x.EnumerateArray().Zip(y.EnumerateArray())) Look(one, other, path);
            else if (!JsonElement.DeepEquals(x, y)) Say(path, $"it was {x.GetRawText()} and is read as {y.GetRawText()}.", "It has another type or another meaning. Take the old one back, or add the new one under a new name.");
        }
    }
}
