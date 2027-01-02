using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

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

sealed class Films(IDbContextFactory<Db> dbs, Programs programs, Hurry hurry, ILogger<Films> log) : IFilms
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

    /// <summary>The library keeps the time of a file in whole milliseconds.</summary>
    Film? Unchanged(string path, long size, DateTimeOffset changedAt) =>
        known.GetValueOrDefault(path) is { } f && f.Size == size && new DateTimeOffset(f.ChangedAt, TimeSpan.Zero).ToUnixTimeMilliseconds() == changedAt.ToUnixTimeMilliseconds() ? f : null;

    public bool Read(string path, long size, DateTimeOffset changedAt, out FilmFacts? found)
    {
        var film = Unchanged(path, size, changedAt);
        found = film?.Facts is { } facts ? Telling.Short(facts) : null;
        return film is not null;
    }

    /// <summary>Whether the quiet work has something to read here. No disk is asked.</summary>
    public bool Lacks(SizedFile file) => Unchanged(file.Path, file.Size, file.ChangedAt) is not { } film || film.Facts is { } facts && Old(facts);

    /// <summary>Read by a movo that didn't look for everything yet. For playing it is good enough.</summary>
    static bool Old(Facts facts) => facts.Sounds.Any(s => s.Describes is null) || facts.Picture is { Bits: > 8, Light: Light.Normal, Asked: null };

    /// <summary>After movo started, so that pages with many titles know how long they are. Without the places to cut, which are many.</summary>
    public async Task Remember(CancellationToken cancel)
    {
        if (remembers) return;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        foreach (var row in await db.Set<FilmRow>().AsNoTracking().Select(f => new { f.Path, f.Size, f.ChangedAt, f.Facts }).ToListAsync(cancel))
            if (Read(row.Facts) is { } facts) known.TryAdd(row.Path, new(row.Size, row.ChangedAt, facts));
        remembers = true;
    }

    volatile bool remembers;

    /// <summary>Whole: also reads it again when an older movo didn't look for everything in it. That can wait until nobody plays anything.</summary>
    public async Task<Facts?> Of(string path, CancellationToken cancel, bool whole = false)
    {
        if (Now(path) is not var (size, time)) return null;
        if (Fresh() is { } film) return film.Facts;
        await looking.WaitAsync(cancel);
        try
        {
            if (Fresh() is { } since) return since.Facts;
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var row = await db.Set<FilmRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Path == path, cancel);
            var before = row is not null && row.Size == size && row.ChangedAt == time ? Read(row.Facts) : null;
            if (before is not null && !(whole && Old(before))) return Keep(before);
            Facts? facts;
            try { facts = await Reading.Of(path, programs, cancel); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or InvalidOperationException or FormatException or OverflowException)
            {
                log.LogWarning("A video couldn't be looked at: {Kind}", e.GetType().Name);
                return null;
            }

            // It was a film before, so this time something came in between
            if (facts is null) return Keep(before);
            // Two people can open the same new film at the same moment, and both find the same. Where it can be cut stays when only that was looked for in between
            await Save(own => own.Database.ExecuteSqlAsync($"""
                INSERT INTO "PlayFilms" ("Path", "Size", "ChangedAt", "Facts") VALUES ({path}, {size}, {time}, {JsonSerializer.Serialize(facts, Json.Options)})
                ON CONFLICT ("Path") DO UPDATE SET "Cuts" = CASE WHEN "Size" = excluded."Size" AND "ChangedAt" = excluded."ChangedAt" THEN "Cuts" END,
                    "Size" = excluded."Size", "ChangedAt" = excluded."ChangedAt", "Facts" = excluded."Facts"
                """));
            return Keep(facts);
        }
        finally { looking.Release(); }

        Film? Fresh() => known.TryGetValue(path, out var f) && f.Size == size && f.ChangedAt == time && !(whole && f.Facts is { } had && Old(had)) ? f : null;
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
            if ((row is not null ? (row.Size, row.ChangedAt) : known.TryGetValue(path, out var now) ? (now.Size, now.ChangedAt) : default((long, long)?)) is var (size, time))
                await Save(own => own.Set<FilmRow>().Where(f => f.Path == path && f.Size == size && f.ChangedAt == time).ExecuteUpdateAsync(f => f.SetProperty(x => x.Cuts, text)));
        }

        if (known.TryGetValue(path, out var film) && film.Facts is { } f) known.TryUpdate(path, film with { Facts = f with { Keys = keys } }, film);
        return keys;
    }

    /// <summary>One after the other, and not while somebody opens a film: they wait for the same disk, and movo knows it already.</summary>
    Task Save(Func<Db, Task> save)
    {
        lock (watched)
        {
            var before = saving;
            var mine = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            saving = mine.Task;
            return Turns.Aside(log, async () =>
            {
                try
                {
                    await before;
                    await hurry.Over(TimeSpan.Zero, default);
                    await using var own = await dbs.CreateDbContextAsync();
                    await save(own);
                }
                finally { mine.SetResult(); }
            }, wait: !hurry.IsOpening);
        }
    }

    Task saving = Task.CompletedTask;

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
        try { return Itself(path) is { Exists: true } f ? (f.Length, f.LastWriteTimeUtc.Ticks) : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    /// <summary>Where a library is made of links, the size and the time of a link say nothing about the film.</summary>
    internal static FileInfo Itself(string path) => new FileInfo(path) is var file && file.LinkTarget is null ? file : file.ResolveLinkTarget(true) as FileInfo ?? file;
}
