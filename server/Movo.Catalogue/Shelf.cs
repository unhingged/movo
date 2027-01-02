using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>What one title of the library needs to be found and put in order. Sort is its name without "The", accents and capitals. Called is what it has for when the movie database has nothing.</summary>
public sealed record Shelved(string Id, TitleKind Kind, string Called, string Name, string Sort, int? Year, IReadOnlyList<string> Genres, bool Poster, DateTimeOffset AddedAt, long Size, int? Resolution, int EpisodesMissing, DateTimeOffset? GoneAt);

/// <summary>
/// The whole library in memory. To show sixty titles in their order movo needs something of every title, and reading thousands of them was most of the work of that page. Nobody has to remember
/// to throw it away: each change to these tables passes the <see cref="Line"/>, and what TMDB says passes <see cref="Tmdb.Learned"/>. Nothing in it depends on who asks. That is added for each
/// question.
/// </summary>
public sealed class Shelf : IDisposable
{
    sealed record Kept(long At, IReadOnlyList<Shelved> All);
    readonly IDbContextFactory<Db> dbs;
    readonly Tmdb tmdb;
    readonly Line.Changes written;
    readonly SemaphoreSlim one = new(1);
    volatile Kept? kept;
    int told, reads;

    public Shelf(IDbContextFactory<Db> dbs, Tmdb tmdb, Line line)
    {
        (this.dbs, this.tmdb, written) = (dbs, tmdb, line.Watch("CatalogueTitles", "CatalogueKnown"));
        tmdb.Learned += Learn;
    }

    public void Dispose()
    {
        tmdb.Learned -= Learn;
        one.Dispose();
    }

    void Learn(IReadOnlyCollection<Known> some) => Restart();

    /// <summary>After a backup came back it is another library.</summary>
    public void Restart() => Interlocked.Increment(ref told);

    /// <summary>Both only go up, so together they are never the same again after a change.</summary>
    long Now => (long)written.Count + Volatile.Read(ref told);

    /// <summary>How often it was read from the database. For tests.</summary>
    public int Reads => Volatile.Read(ref reads);

    /// <summary>Reads it for every question, as if nothing were kept. For tests that compare both.</summary>
    public bool Anew { get; set; }

    /// <summary>Also the titles whose files vanished. In no order.</summary>
    public async Task<IReadOnlyList<Shelved>> All(CancellationToken cancel)
    {
        var asked = Now;
        if (!Anew && kept is { } had && had.At == asked) return had.All;
        await one.WaitAsync(cancel);
        try
        {
            // Somebody else read it while this one waited
            if (!Anew && kept is { } same && same.At >= asked) return same.All;
            // First the number, then the tables: what changes meanwhile makes this one old at once
            var at = Now;
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var held = await db.Set<HeldTitle>().AsNoTracking().ToListAsync(cancel);
            var known = await tmdb.Known([.. held.Select(t => t.TitleId)], k => new Known { Id = k.Id, Kind = k.Kind, Name = k.Name, Year = k.Year, Genres = k.Genres, Poster = k.Poster }, k => k.Id, cancel);
            // The same few words for all of them, and not thousands of copies
            var words = new Dictionary<string, string>();
            string Same(string word) => words.TryGetValue(word, out var first) ? first : words[word] = word;
            var all = new List<Shelved>(held.Count);
            foreach (var t in held)
            {
                var k = known.GetValueOrDefault(t.TitleId);
                var name = k?.Name ?? t.Name;
                all.Add(new(t.TitleId, t.Kind, t.Name == name ? name : t.Name, name, Pages.SortName(name), k?.Year, [.. (k?.Genres ?? []).Select(Same)], k?.Poster is not null, t.AddedAt, t.Size, t.Resolution, t.EpisodesMissing, t.GoneAt));
            }

            Interlocked.Increment(ref reads);
            kept = new(at, all);
            return all;
        }
        finally { one.Release(); }
    }
}
