using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo;

public sealed class Person
{
    public required string Id { get; init; }
    public required string Name { get; set; }
    public string? Email { get; set; }
    /// <summary>Which of the drawings that come with the apps this person has, such as "cat". Nobody else here has the same one. Null is the letter of the name.</summary>
    public string? Picture { get; set; }
    public Role Role { get; set; }
    public bool SkipsApproval { get; set; }
    public Limit? Limit { get; set; }
    /// <summary>Null for somebody who only signs in with Jellyfin.</summary>
    public string? PasswordHash { get; set; }
    public string? JellyfinId { get; set; }
    public DateTimeOffset JoinedAt { get; init; }
    public DateTimeOffset? SeenAt { get; set; }

    public PersonView View() => new(Id, Name, Email, Role, SkipsApproval, Limit, JellyfinId is null ? "movo" : "jellyfin", SeenAt, Picture);

    public PersonRef Ref() => new(Id, Name, Picture);
}

/// <summary>One signed-in device. Only the hash of its token is kept.</summary>
public sealed class Session
{
    public required string Id { get; init; }
    public required string PersonId { get; init; }
    public required string TokenHash { get; init; }
    public required string Device { get; set; }
    public DateTimeOffset StartedAt { get; init; }
    public DateTimeOffset SeenAt { get; set; }
}

public sealed class Setting
{
    public required string Key { get; init; }
    public required string Json { get; set; }
}

/// <summary>
/// The one database, a SQLite file. Each module adds its own tables. A changed table needs nothing more: <see cref="Growth"/> brings the database of an older movo
/// to it. Only a new name, another meaning or a stricter rule needs a <see cref="HandStep"/>, and StoredTests says when.
/// </summary>
public sealed class Db(DbContextOptions<Db> options, IEnumerable<IModule> modules) : DbContext(options)
{
    internal string Parts { get; } = string.Join(' ', modules.Select(m => m.GetType().FullName));

    internal static void At(DataFolder data, DbContextOptionsBuilder to, Line? line = null) =>
        to.UseSqlite($"Data Source={data.In("movo.db")};Default Timeout=15{(line is null ? ";Pooling=False" : "")}").ReplaceService<IModelCacheKeyFactory, PartsKey>().AddInterceptors([Stays.Always, .. line is null ? (IInterceptor[])[] : [line]])
            // Whoever called says what broke, once. Without this every mistake stands in the log three times
            .ConfigureWarnings(w => w.Log((CoreEventId.SaveChangesFailed, LogLevel.Debug), (RelationalEventId.CommandError, LogLevel.Debug)));

    public DbSet<Person> People => Set<Person>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<Setting> Settings => Set<Setting>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        model.Entity<Person>(p => { p.HasIndex(x => x.Name).IsUnique(); p.HasIndex(x => x.Picture).IsUnique(); p.Property(x => x.Name).UseCollation("NOCASE"); p.Property(x => x.Limit).AsJson(); });
        model.Entity<Session>(s => { s.HasIndex(x => x.TokenHash).IsUnique(); s.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade); });
        model.Entity<Setting>().HasKey(s => s.Key);
        foreach (var module in modules) module.Tables(model);
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder conventions)
    {
        // SQLite can't compare a DateTimeOffset, but it can compare a number
        conventions.Properties<DateTimeOffset>().HaveConversion<Moment>();
        conventions.Properties<Enum>().HaveConversion<string>();
    }

    sealed class Moment() : ValueConverter<DateTimeOffset, long>(d => d.ToUnixTimeMilliseconds(), n => DateTimeOffset.FromUnixTimeMilliseconds(n));
}

public static class Json
{
    public static readonly JsonSerializerOptions Options = Set(new(JsonSerializerDefaults.Web));

    public static JsonSerializerOptions Set(JsonSerializerOptions options)
    {
        options.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter(JsonNamingPolicy.CamelCase));
        return options;
    }

    /// <summary>
    /// For what comes in from outside: a field that has to be there and is missing or null is a mistake of the sender, and not a null somewhere deep in movo.
    /// Never for Options, because older rows in the database may lack a field.
    /// </summary>
    public static JsonSerializerOptions Strict(JsonSerializerOptions options)
    {
        options.RespectNullableAnnotations = true;
        options.TypeInfoResolver = new System.Text.Json.Serialization.Metadata.DefaultJsonTypeInfoResolver { Modifiers = { t =>
        {
            foreach (var p in t.Properties)
            {
                if (p.AssociatedParameter is { IsNullable: false, HasDefaultValue: false } a && !a.ParameterType.IsValueType) p.IsRequired = true;
                // What movo itself sends out is never refused
                if (p.Get is not null && !p.PropertyType.IsValueType) p.IsGetNullable = true;
            }
        } } };
        return options;
    }

    /// <summary>Keeps a list or a small record as JSON in one column. Good for what is only read as a whole; what you search on gets a real column.</summary>
    public static PropertyBuilder<T> AsJson<T>(this PropertyBuilder<T> property) =>
        property.HasConversion(v => JsonSerializer.Serialize(v, Options), s => JsonSerializer.Deserialize<T>(s, Options)!, new ValueComparer<T>((a, b) => JsonSerializer.Serialize(a, Options) == JsonSerializer.Serialize(b, Options), v => JsonSerializer.Serialize(v, Options).GetHashCode(), v => JsonSerializer.Deserialize<T>(JsonSerializer.Serialize(v, Options), Options)!));
}

/// <summary>Which tables there are depends on the parts movo was started with. Without this, the first start in a program decides for all others, which only tests do.</summary>
sealed class PartsKey : IModelCacheKeyFactory
{
    public object Create(DbContext context, bool designTime) => (context.GetType(), (context as Db)?.Parts, designTime);
}
