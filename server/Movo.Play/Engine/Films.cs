using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Movo.Play;

/// <summary>What movo found in a file, so that it looks only once. A file that has changed has another size or time, and is looked at again.</summary>
public sealed class FilmRow
{
    public required string Path { get; init; }
    public required long Size { get; init; }
    public required long ChangedAt { get; init; }
    public required string Facts { get; init; }
    /// <summary>Where it can be cut, in thousandths of a second. Null: not looked for yet. Empty: nowhere.</summary>
    public string? Cuts { get; init; }
}

sealed class Films(IDbContextFactory<Db> dbs, Programs programs, ILogger<Films> log)
{
    readonly ConcurrentDictionary<string, Film> known = new(StringComparer.Ordinal);
    readonly SemaphoreSlim looking = new(3);
    readonly List<(string Path, long Size, long Time, Task<Contents?> Film)> watched = [];

    /// <summary>Facts is null for a file that isn't a video.</summary>
    sealed record Film(long Size, long ChangedAt, Facts? Facts);

    public static void Tables(ModelBuilder model) => model.Entity<FilmRow>(f =>
    {
        f.ToTable("PlayFilms");
        f.HasKey(x => x.Path);
    });

    public Facts? Known(string path) => known.GetValueOrDefault(path)?.Facts;

    /// <summary>After movo started, so that pages with many titles know how long they are. Without the places to cut, which are many.</summary>
    public async Task Remember(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        foreach (var row in await db.Set<FilmRow>().AsNoTracking().Select(f => new { f.Path, f.Size, f.ChangedAt, f.Facts }).ToListAsync(cancel))
            if (Read(row.Facts) is { } facts) known.TryAdd(row.Path, new(row.Size, row.ChangedAt, facts));
    }

    public async Task<Facts?> Of(string path, CancellationToken cancel)
    {
        if (Now(path) is not var (size, time)) return null;
        if (Fresh() is { } film) return film.Facts;
        await looking.WaitAsync(cancel);
        try
        {
            if (Fresh() is { } since) return since.Facts;
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var row = await db.Set<FilmRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Path == path, cancel);
            if (row is not null && row.Size == size && row.ChangedAt == time && Read(row.Facts) is { } before) return Keep(before);
            Facts? facts;
            try { facts = await Reading.Of(path, programs, cancel); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException or OverflowException)
            {
                log.LogWarning("A video couldn't be looked at: {Kind}", e.GetType().Name);
                return null;
            }

            if (facts is null) return Keep(null);
            // Two people can open the same new film at the same moment, and both find the same. Where it can be cut stays when only that was looked for in between
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO "PlayFilms" ("Path", "Size", "ChangedAt", "Facts") VALUES ({path}, {size}, {time}, {JsonSerializer.Serialize(facts, Json.Options)})
                ON CONFLICT ("Path") DO UPDATE SET "Cuts" = CASE WHEN "Size" = excluded."Size" AND "ChangedAt" = excluded."ChangedAt" THEN "Cuts" END,
                    "Size" = excluded."Size", "ChangedAt" = excluded."ChangedAt", "Facts" = excluded."Facts"
                """, cancel);
            return Keep(facts);
        }
        finally { looking.Release(); }

        Film? Fresh() => known.TryGetValue(path, out var f) && f.Size == size && f.ChangedAt == time ? f : null;
        Facts? Keep(Facts? facts) { known[path] = new(size, time, facts); return facts; }
    }

    /// <summary>Where the picture can be cut, counted from the beginning of the film. Empty when that can't be known.</summary>
    public async Task<IReadOnlyList<double>> Cuts(string path, Facts facts, CancellationToken cancel)
    {
        if (Known(path)?.Keys is { } keys) return keys;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var row = await db.Set<FilmRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Path == path, cancel);
        if (row?.Cuts is { } cuts) keys = [.. cuts.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(c => long.Parse(c, System.Globalization.CultureInfo.InvariantCulture) / 1000d)];
        else
        {
            var all = await Keys.Of(path, facts, facts.Form is "matroska" ? await Contents(path) : null, programs, cancel);
            keys = all is null ? [] : [.. all.Select(k => Math.Round(k - facts.Start, 3)).Where(k => k > -0.02)];
            var text = string.Join(' ', keys.Select(k => ((long)Math.Round(k * 1000)).ToString(System.Globalization.CultureInfo.InvariantCulture)));
            // Not when the file has changed since then
            if (row is not null) await db.Set<FilmRow>().Where(f => f.Path == path && f.Size == row.Size && f.ChangedAt == row.ChangedAt).ExecuteUpdateAsync(f => f.SetProperty(x => x.Cuts, text), cancel);
        }

        if (known.TryGetValue(path, out var film) && film.Facts is { } f) known.TryUpdate(path, film with { Facts = f with { Keys = keys } }, film);
        return keys;
    }

    /// <summary>What a Matroska file says about itself, so that movo can give it to ffmpeg. Kept for the last few that somebody watched. Null when movo can't do that with this file.</summary>
    public async Task<Contents?> Contents(string path)
    {
        if (Now(path) is not var (size, time)) return null;
        Task<Contents?> film;
        lock (watched)
        {
            var at = watched.FindIndex(w => w.Path == path && w.Size == size && w.Time == time);
            var one = at >= 0 ? watched[at] : (Path: path, Size: size, Time: time, Film: Task.Run(Look));
            film = one.Film;
            if (at >= 0) watched.RemoveAt(at);
            watched.RemoveAll(w => w.Path == path);
            watched.Insert(0, one);
            if (watched.Count > 8) watched.RemoveAt(8);
        }

        return await film;

        Contents? Look()
        {
            try
            {
                using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16);
                return Play.Contents.Of(file);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or OverflowException or ArgumentException or IndexOutOfRangeException)
            {
                log.LogDebug("The head of a film can't be read: {Kind}", e.GetType().Name);
                return null;
            }
        }
    }

    static Facts? Read(string text)
    {
        try { return JsonSerializer.Deserialize<Facts>(text, Json.Options); }
        catch (Exception e) when (e is JsonException or NotSupportedException) { return null; }
    }

    static (long Size, long Time)? Now(string path)
    {
        try { return new FileInfo(path) is { Exists: true } f ? (f.Length, f.LastWriteTimeUtc.Ticks) : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }
}
