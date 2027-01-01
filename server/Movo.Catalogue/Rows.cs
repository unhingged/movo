using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>A row of Home, or "More like this", opened as a page of its own: everything, where the row only has the beginning.</summary>
public sealed partial class Pages
{
    /// <summary>How many titles are on one page of what movo puts together itself. The movie database gives 20.</summary>
    const int Sheet = 40;

    /// <summary>
    /// In the order of the row, and without what the row leaves out: a page repeats what leads Home, so in "trending" the first title is number 1 of this week. The movie database moves its lists
    /// while somebody reads them, so a title can come once more on the next page.
    /// </summary>
    public async Task<TitlePage> Row(string key, int page, Caller who, CancellationToken cancel)
    {
        page = Math.Clamp(page, 1, 500);
        switch (key)
        {
            case "trending": return await Shown(await tmdb.Trending(cancel, page), null);
            case "movies": return await Shown(await tmdb.Popular(TitleKind.Movie, cancel, page), TitleKind.Movie);
            case "series": return await Shown(await tmdb.Popular(TitleKind.Series, cancel, page), TitleKind.Series);
            case "new":
                var total = await Here(cancel);
                return new(await Cards(await Newest(Sheet, cancel, null, (page - 1) * Sheet), who, cancel), page, Sheets(total), total, null);
            case "soon":
                // By day, and that only works when all of them are on one page. After the best known sixty come those that hardly anybody waits for
                var asked = Enumerable.Range(1, 3).Select(p => Soon(p, cancel)).ToList();
                await Task.WhenAll(asked).ContinueWith(_ => { }, cancel, TaskContinuationOptions.None, TaskScheduler.Default);
                if (asked.All(a => !a.IsCompletedSuccessfully)) await asked[0];
                var got = asked.Where(a => a.IsCompletedSuccessfully).Select(a => a.Result).ToList();
                var cards = (await Cards(got.SelectMany(t => Titled(t.Value, TitleKind.Movie)).Where(k => k.Released > Today).OrderBy(k => k.Released), who, cancel)).Where(c => Wanted(c.Standing)).ToList();
                return new(page == 1 ? cards : [], page, 1, cards.Count, got.Select(t => t.OldSince).Min());
            default: throw Problem.Missing("movo has no such row.");
        }

        async Task<TitlePage> Shown(Told<PageAnswer> told, TitleKind? kind) =>
            new(await Cards(Titled(told.Value, kind), who, cancel), page, Math.Min(500, told.Value.TotalPages), told.Value.TotalResults, told.OldSince);
    }

    static int Sheets(int total) => (total + Sheet - 1) / Sheet;
    static bool Wanted(Standing s) => s.Kind is StandingKind.None or StandingKind.OnTheWay;

    /// <summary>How many titles are in the library, as far as movo knows what they are.</summary>
    async Task<int> Here(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<HeldTitle>().CountAsync(t => t.GoneAt == null && db.Set<Known>().Any(k => k.Id == t.TitleId), cancel);
    }

    /// <summary>What a list of the movie database has for a row. Without a poster there is nothing to show.</summary>
    static IEnumerable<Known> Titled(PageAnswer answer, TitleKind? kind) => (answer.Results ?? []).Select(r => r.Known(kind)).OfType<Known>().Where(k => k.Poster is not null).DistinctBy(k => k.Id);

    /// <summary>What comes to the cinemas of the home's country. From Monday on, so the answer is one for the whole week and there is something to show when TMDB is away.</summary>
    async Task<Told<PageAnswer>> Soon(int page, CancellationToken cancel)
    {
        var monday = Today.AddDays(-(((int)Today.DayOfWeek + 6) % 7));
        return await tmdb.Discover(TitleKind.Movie, $"&sort_by=popularity.desc&region={await tmdb.Region(cancel)}&with_release_type=2|3&release_date.gte={monday:yyyy-MM-dd}&release_date.lte={monday.AddMonths(6):yyyy-MM-dd}&page={page}", cancel);
    }

    /// <summary>All of "More like this". It asks nothing that its row doesn't ask.</summary>
    public async Task<TitlePage> Alike(string id, int page, Caller who, CancellationToken cancel)
    {
        page = Math.Clamp(page, 1, 500);
        var all = await Similar(id, cancel);
        return new(await Cards(all.Skip((page - 1) * Sheet).Take(Sheet), who, cancel), page, Sheets(all.Count), all.Count, null);
    }

    /// <summary>Three who gave it a 10 say nothing yet.</summary>
    const int Enough = 50;

    /// <summary>
    /// What is in the library, the best rated first. What only a few have rated comes after that, and what nobody has rated last. As for the titles that lead Home it says how long each is and
    /// whether there is a lettering, and which prizes it has, as far as movo knows that already. Nobody is asked.
    /// </summary>
    public async Task<IReadOnlyList<TitleCard>> Best(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var skip = without.ToHashSet();
        var all = (await db.Set<HeldTitle>().Where(t => t.GoneAt == null).Join(db.Set<Known>(), t => t.TitleId, k => k.Id, (t, k) => new { k.Id, k.Rating }).ToListAsync(cancel)).Where(k => !skip.Contains(k.Id)).OrderByDescending(k => k.Rating).ToList();
        // How many rated a title stands in its page, and a large library has thousands of those. So it reads from the top, always all with the same rating, until there are enough
        var votes = new Dictionary<string, int>();
        for (var some = 2 * take; votes.Count < all.Count && votes.Values.Count(v => v >= Enough) < take; some *= 2)
        {
            var last = all[Math.Min(some, all.Count) - 1].Rating;
            string[] more = [.. all.Skip(votes.Count).TakeWhile(k => k.Rating >= last || last is null).Select(k => k.Id)];
            foreach (var (id, count) in await tmdb.Votes(more, cancel)) votes[id] = count;
        }

        all.RemoveRange(votes.Count, all.Count - votes.Count);
        string[] best = [.. all.OrderBy(k => k.Rating is null ? 2 : votes.GetValueOrDefault(k.Id) < Enough ? 1 : 0).ThenByDescending(k => k.Rating).ThenByDescending(k => votes.GetValueOrDefault(k.Id)).ThenBy(k => k.Id, StringComparer.Ordinal).Take(take).Select(k => k.Id)];
        var known = await db.Set<Known>().AsNoTracking().Where(k => best.Contains(k.Id)).ToDictionaryAsync(k => k.Id, cancel);
        var had = await tmdb.Had(best, cancel);
        var prizes = await scores.Prizes([.. had.Values.Select(f => f.ExternalIds?.ImdbId).OfType<string>()], cancel);
        return [.. (await Cards(best.Select(id => known[id]), who, cancel)).Select(c => had.TryGetValue(c.Id, out var f)
            ? Lasts(c, f) with { HasLettering = f.Lettering(Tmdb.Ours) is not null, Ink = whites.Of(f), Awards = f.ExternalIds?.ImdbId is { } number ? prizes.GetValueOrDefault(number) : null } : c)];
    }
}
