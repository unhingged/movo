using System.Collections;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization.Metadata;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Movo.Catalogue;
using Movo.Downloads;
using Movo.Indexers;
using Movo.Notify;
using Movo.People;
using Movo.Play;
using Movo.Requests;

namespace Movo.Whole.Tests;

/// <summary>
/// Everything a version of movo writes, filled with made-up values: each table, each setting, and what is locked or lies in a file of its own. Two files keep it
/// for each version that was released. 0.1.0.sql has the empty tables as that version made them, 0.1.0.json what it writes into them.
/// </summary>
static class Stored
{
    public static readonly string Folder = Here();
    static string Here([CallerFilePath] string path = "") => Path.GetDirectoryName(path)!;

    public static IReadOnlyList<IModule> Modules => [new PeopleModule(), new NotifyModule(), new CatalogueModule(), new IndexersModule(), new DownloadsModule(), new RequestsModule(), new PlayModule()];

    public static Db Open(string path) => new(new DbContextOptionsBuilder<Db>().UseSqlite($"Data Source={path};Pooling=False").Options, Modules);

    /// <summary>What no table and no setting names: it is locked before it is saved, or it is a file.</summary>
    static readonly string[] Others = ["Movo.Indexers.Secret", "Movo.Grab", "Movo.Notify.Mail", "Movo.Notify.Push", "Movo.Notify.Backups+KeptKey", "Movo.Notify.Backups+Inside", "Movo.Notify.Vault+Start", "Movo.Care+Note", "Movo.Indexers.NCore+Missed", "Movo.Catalogue.Omdb+Said"];

    // ---------- As JSON ----------

    /// <summary>The way movo keeps it, without what a class works out from the rest: that isn't read again.</summary>
    static JsonSerializerOptions Only(JsonSerializerOptions like) => new(like)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        TypeInfoResolver = new DefaultJsonTypeInfoResolver { Modifiers = { t => { foreach (var p in t.Properties.Where(p => p.Set is null && p.AssociatedParameter is null)) p.ShouldSerialize = (_, _) => false; } } },
    };

    static readonly JsonSerializerOptions plain = Only(Json.Options), snake = Only((JsonSerializerOptions)typeof(Tmdb).GetFields(BindingFlags.Static | BindingFlags.NonPublic | BindingFlags.Public).First(f => f.FieldType == typeof(JsonSerializerOptions)).GetValue(null)!);

    public static string Say(object? value, Type type) => JsonSerializer.Serialize(value, type, plain);

    /// <summary>What today's movo reads, and what it would write in its place.</summary>
    public static (object? Value, string Again) Read(string name, string json)
    {
        var (type, options) = Named(name) is { } t && Answers().Contains(t) ? (t, snake) : (Named(name) ?? throw new KeyNotFoundException(), plain);
        var value = JsonSerializer.Deserialize(json, type, options);
        return (value, JsonSerializer.Serialize(value, type, options));
    }

    static readonly Assembly[] movo = [typeof(Db).Assembly, .. Modules.Select(m => m.GetType().Assembly)];
    static Type? Named(string name) => movo.Select(a => a.GetType(name)).FirstOrDefault(t => t is not null);

    /// <summary>The types somebody calls this method with. The compiler keeps a list of them.</summary>
    static HashSet<Type> With(Type owner, params string[] methods)
    {
        var all = new HashSet<Type>();
        foreach (var module in movo.Select(a => a.ManifestModule))
            for (var i = 1; ; i++)
                try { if (module.ResolveMethod(0x2B000000 + i) is MethodInfo m && m.DeclaringType == owner && methods.Contains(m.Name) && m.GetGenericArguments() is [{ IsGenericParameter: false } type]) all.Add(type); }
                catch (ArgumentOutOfRangeException) { break; }
                // One that only makes sense inside another generic method
                catch (Exception e) when (e is ArgumentException or BadImageFormatException) { }
        return all;
    }

    static HashSet<Type> Answers() => With(typeof(Tmdb), "Get");

    // ---------- Writing the two files ----------

    public static void Write(string version)
    {
        var path = Path.GetTempFileName();
        try
        {
            using var db = Open(path);
            Growth.Run(db);
            var file = (SqliteConnection)db.Database.GetDbConnection();
            var tables = Ask(file, "SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type DESC, rowid").Select(r => $"{r["sql"]};");
            File.WriteAllText(Path.Combine(Folder, $"{version}.sql"), $"{string.Join('\n', tables)}\nPRAGMA user_version={Ask(file, "PRAGMA user_version")[0]["user_version"]};\n");

            var all = new JsonObject { ["tables"] = Tables(db, file), ["others"] = new JsonObject() };
            foreach (var type in With(typeof(Settings), "Get", "Save").Concat(Answers()).Concat(Others.Select(o => Named(o) ?? throw new KeyNotFoundException(o))).OrderBy(t => t.FullName, StringComparer.Ordinal))
            {
                var options = Answers().Contains(type) ? snake : plain;
                Sample.Most = 1;
                var some = new List<string>();
                for (var n = 0; n < Sample.Rows; n++) some.Add(JsonSerializer.Serialize(new Sample(n).Of(type, type.Name), type, options));
                all["others"]![type.FullName!] = new JsonArray([.. some.Distinct().Select(s => JsonNode.Parse(s))]);
            }

            // One line for each row, so that a person can read it and git can compare it
            File.WriteAllText(Path.Combine(Folder, $"{version}.json"), $"{{\n{string.Join(",\n", all.Select(part => $"\"{part.Key}\": {{\n{string.Join(",\n", part.Value!.AsObject().Select(t => $"\"{t.Key}\": [\n{string.Join(",\n", t.Value!.AsArray().Select(r => r!.ToJsonString(plain)))}\n]"))}\n}}"))}\n}}\n");
        }
        finally { File.Delete(path); }
    }

    static JsonObject Tables(Db db, SqliteConnection file)
    {
        var kinds = db.Model.GetEntityTypes().OrderBy(k => k.GetTableName(), StringComparer.Ordinal).ToList();
        Sample.Most = 1;
        foreach (var kind in kinds) new Sample(0).Row(kind);
        var rows = kinds.ToDictionary(k => k, _ => new List<object>());
        for (var n = 0; n < Sample.Rows; n++) foreach (var kind in kinds) rows[kind].Add(new Sample(n).Row(kind));
        db.AddRange(rows.Values.SelectMany(r => r));
        db.SaveChanges();

        var all = new JsonObject();
        foreach (var kind in kinds)
        {
            var there = Ask(file, $"SELECT * FROM \"{kind.GetTableName()}\" ORDER BY rowid");
            var (mine, first) = (new JsonArray(), (Dictionary<string, JsonNode?>?)null);
            foreach (var row in there)
            {
                var entity = rows[kind].Single(e => kind.FindPrimaryKey()!.Properties.All(p => Equal(Raw(p, p.PropertyInfo!.GetValue(e)), row[p.GetColumnName()])));
                var said = row.ToDictionary(c => c.Key, c => Node(c.Value));
                foreach (var p in kind.GetProperties().Where(IsJson)) said[p.GetColumnName()] = p.PropertyInfo!.GetValue(entity) is { } value ? Say(value, p.ClrType) : null;
                // Only what differs from the first row, or the file would be ten times as long
                mine.Add(new JsonObject(said.Where(c => first is null || !JsonNode.DeepEquals(c.Value, first[c.Key])).Select(c => KeyValuePair.Create(c.Key, c.Value?.DeepClone()))));
                first ??= said;
            }

            all[kind.GetTableName()!] = mine;
        }

        return all;
    }

    static bool Equal(object? a, object? b) => Convert.ToString(a, System.Globalization.CultureInfo.InvariantCulture) == Convert.ToString(b, System.Globalization.CultureInfo.InvariantCulture);

    static JsonNode? Node(object? value) => value switch { null or DBNull => null, byte[] b => new JsonObject { ["bytes"] = Convert.ToHexString(b) }, _ => JsonValue.Create(value) };

    // ---------- Columns ----------

    static ValueConverter? How(IProperty p) => p.GetTypeMapping().Converter;

    /// <summary>A column that <see cref="Json.AsJson{T}"/> made.</summary>
    public static bool IsJson(IProperty p) => How(p) is { ProviderClrType: var to } && to == typeof(string) && !(Nullable.GetUnderlyingType(p.ClrType) ?? p.ClrType).IsEnum;

    /// <summary>How the database keeps it.</summary>
    public static object? Raw(IProperty p, object? value) => value is null ? null : (How(p) is { } how ? how.ConvertToProvider(value) : value) switch { bool b => b ? 1L : 0L, int i => (long)i, DateOnly d => d.ToString("yyyy-MM-dd"), var other => other };

    public static List<Dictionary<string, object?>> Ask(SqliteConnection file, string sql)
    {
        using var command = file.CreateCommand();
        command.CommandText = sql;
        using var rows = command.ExecuteReader();
        var all = new List<Dictionary<string, object?>>();
        while (rows.Read()) all.Add(Enumerable.Range(0, rows.FieldCount).ToDictionary(rows.GetName, i => rows.IsDBNull(i) ? null : (object?)rows.GetValue(i)));
        return all;
    }

    /// <summary>A database as this version left it, full of its rows.</summary>
    public static void Fill(string path, string version)
    {
        using var file = new SqliteConnection($"Data Source={path};Pooling=False");
        file.Open();
        using var all = file.BeginTransaction();
        Ask(file, File.ReadAllText(Path.Combine(Folder, $"{version}.sql")));
        Ask(file, "PRAGMA defer_foreign_keys=ON");
        foreach (var (table, rows) in Rows(version))
            foreach (var row in rows)
            {
                using var add = file.CreateCommand();
                add.CommandText = $"INSERT INTO \"{table}\" ({string.Join(", ", row.Keys.Select(c => $"\"{c}\""))}) VALUES ({string.Join(", ", row.Select((_, i) => $"$p{i}"))})";
                foreach (var (value, i) in row.Values.Select((v, i) => (v, i))) add.Parameters.AddWithValue($"$p{i}", value ?? DBNull.Value);
                add.ExecuteNonQuery();
            }

        all.Commit();
    }

    public static Dictionary<string, List<Dictionary<string, object?>>> Rows(string version) => File_(version)["tables"]!.AsObject().ToDictionary(t => t.Key, t =>
    {
        var first = t.Value![0]!.AsObject();
        return t.Value.AsArray().Select(r => first.ToDictionary(c => c.Key, c => Value(r!.AsObject().TryGetPropertyValue(c.Key, out var own) ? own : c.Value))).ToList();
    });

    public static IEnumerable<(string Type, string Json)> OthersOf(string version) => File_(version)["others"]!.AsObject().SelectMany(o => o.Value!.AsArray().Select(j => (o.Key, j!.ToJsonString())));

    static JsonNode File_(string version) => JsonNode.Parse(File.ReadAllText(Path.Combine(Folder, $"{version}.json")))!;

    static object? Value(JsonNode? node) => node switch
    {
        null => null,
        JsonObject bytes => Convert.FromHexString(bytes["bytes"]!.GetValue<string>()),
        _ => node.GetValueKind() switch { JsonValueKind.String => node.GetValue<string>(), JsonValueKind.Number when node.ToJsonString().Contains('.') => node.GetValue<double>(), _ => node.GetValue<long>() },
    };
}

/// <summary>
/// Made-up values. Row 0 and 1 have everything and are the same but for their keys, because a version that didn't forbid it may have two of the same.
/// Row 2 has nothing where nothing is allowed. The others go through every value of every enum.
/// </summary>
sealed class Sample(int n)
{
    public static int Most { get; set; }
    public static int Rows => Most + 2;

    static readonly NullabilityInfoContext nulls = new();
    readonly bool full = n != 2;
    readonly int step = Math.Max(0, n - 2);

    public object Row(IEntityType kind)
    {
        var row = Activator.CreateInstance(kind.ClrType)!;
        foreach (var p in kind.GetProperties()) p.PropertyInfo!.SetValue(row, Column(kind, p));
        return row;
    }

    object? Column(IEntityType kind, IProperty p)
    {
        if (p.FindFirstPrincipal() is { } to) return Column(to.DeclaringType.ContainingEntityType, to);
        if (p.IsPrimaryKey() || p.IsUniqueIndex())
        {
            if (p.ClrType == typeof(string)) return full || !p.IsNullable ? $"{kind.ClrType.Name}-{p.Name}-{n}".ToLowerInvariant() : null;
            if (p.ClrType == typeof(int) || p.ClrType == typeof(long)) return Convert.ChangeType(n + 1, p.ClrType);
        }

        return p.IsNullable && !full ? null : Of(p.ClrType, p.Name, nulls.Create(p.PropertyInfo!));
    }

    public object? Of(Type type, string name, NullabilityInfo? may = null, int depth = 0)
    {
        if (may?.ReadState is NullabilityState.Nullable && (!full || depth > 6)) return null;
        type = Nullable.GetUnderlyingType(type) ?? type;
        if (type.IsEnum)
        {
            var values = type.GetEnumValues();
            Most = Math.Max(Most, values.Length);
            return values.GetValue(step % values.Length);
        }

        if (type == typeof(string)) return name.Contains("Address", StringComparison.Ordinal) ? "https://example.org" : name.ToLowerInvariant();
        if (type == typeof(bool)) return full;
        if (type == typeof(int)) return full ? 3 : 0;
        if (type == typeof(long)) return full ? 5_000_000_000 : 0L;
        if (type == typeof(double)) return full ? 1.5 : 0.0;
        if (type == typeof(DateTimeOffset)) return DateTimeOffset.FromUnixTimeSeconds(1_767_225_600);
        if (type == typeof(DateOnly)) return new DateOnly(2026, 1, 1);
        if (type == typeof(TimeOnly)) return new TimeOnly(8, 30);
        if (type == typeof(TimeSpan)) return TimeSpan.FromMinutes(5);
        if (type == typeof(byte[])) return new byte[] { 1, 2, 3 };
        if (type == typeof(JsonElement)) return JsonSerializer.SerializeToElement(new[] { name.ToLowerInvariant() });
        if (type.IsGenericType && type.GetInterfaces().Append(type).FirstOrDefault(i => i.IsGenericType && (i.GetGenericTypeDefinition() == typeof(IDictionary<,>) || i.GetGenericTypeDefinition() == typeof(IReadOnlyDictionary<,>))) is { } map)
        {
            var (key, value) = (map.GenericTypeArguments[0], map.GenericTypeArguments[1]);
            var all = (IDictionary)Activator.CreateInstance(typeof(Dictionary<,>).MakeGenericType(key, value))!;
            if (full) all.Add(Of(key, "key")!, Of(value, name, may?.GenericTypeArguments.LastOrDefault(), depth + 1));
            return all;
        }

        if (type.IsGenericType && typeof(IEnumerable).IsAssignableFrom(type) || type.IsArray)
        {
            var (of, inside) = type.IsArray ? (type.GetElementType()!, may?.ElementType) : (type.GenericTypeArguments[0], may?.GenericTypeArguments.FirstOrDefault());
            var all = Array.CreateInstance(of, full && depth < 8 ? 1 : 0);
            if (all.Length > 0) all.SetValue(Of(of, name, inside, depth + 1), 0);
            return type.IsAssignableFrom(all.GetType()) ? all : type.IsInterface ? Activator.CreateInstance(typeof(HashSet<>).MakeGenericType(of), all) : Activator.CreateInstance(type, all);
        }

        if (type.Namespace?.StartsWith("Movo", StringComparison.Ordinal) != true || type.IsAbstract) throw new NotSupportedException($"{type} ({name}) has no made-up value yet. Add one in Sample.Of.");
        var make = type.GetConstructors(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance).Where(c => c.GetParameters() is not [var only] || only.ParameterType != type).OrderByDescending(c => c.GetParameters().Length).First();
        var made = make.Invoke([.. make.GetParameters().Select(p => Of(p.ParameterType, p.Name!, nulls.Create(p), depth + 1))]);
        foreach (var p in type.GetProperties().Where(p => p.SetMethod is { IsPublic: true } && make.GetParameters().All(a => !p.Name.Equals(a.Name, StringComparison.OrdinalIgnoreCase)))) p.SetValue(made, Of(p.PropertyType, p.Name, nulls.Create(p), depth + 1));
        return made;
    }
}
