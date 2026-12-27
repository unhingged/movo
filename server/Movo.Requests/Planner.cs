using Movo.Contracts;

namespace Movo.Requests;

public sealed record Pick(OfferView Offer, IReadOnlyList<EpisodeRef> Brings);

public sealed record Plan(IReadOnlyList<Pick> Picks, IReadOnlyList<EpisodeRef> Short)
{
    public long Size => Picks.Sum(p => p.Offer.Size);
}

/// <summary>An offer, what it brings of the episodes that are wanted, how many episodes come along that nobody asked for, and which whole seasons.</summary>
public sealed record Weighed(OfferView Offer, IReadOnlyList<EpisodeRef> Brings, int Extra, IReadOnlyList<int> Others);

/// <summary>Which question to put to the indexers next. Seasons and Episodes are what it is about, Marks what it answers.</summary>
public sealed record Scope(IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, IReadOnlyList<string> Marks);

/// <summary>Chooses releases for what is wanted. One for everything if there is one, otherwise by season, then by episode. Nothing in here asks anybody anything.</summary>
public static class Planner
{
    public static readonly EpisodeRef Movie = new(0, 0);
    const int MostEpisodes = 30;

    /// <summary>The same release, whatever id an indexer gives it today.</summary>
    public static string Key(OfferView o) => $"{o.Protocol}:{o.Name.Trim().ToLowerInvariant()}";

    /// <summary>Wide: asks for the whole season somebody wants, also when only some of it is out or missing. Otherwise a season is only named when all of it is meant.</summary>
    public static Wanted Ask(TitleInfo title, IReadOnlyCollection<EpisodeRef> pieces, RequestWish wish, bool wide = false)
    {
        if (title.Kind is TitleKind.Movie) return new(title, [], [], wish.QualityId, wish.Languages);
        var whole = pieces.GroupBy(p => p.Season).Where(g => (wide && wish.Seasons.Contains(g.Key)) || g.Count() >= Count(title, g.Key)).Select(g => g.Key).Order().ToList();
        return new(title, whole, [.. pieces.Where(p => !whole.Contains(p.Season))], wish.QualityId, wish.Languages);
    }

    static int Count(TitleInfo title, int season) => title.Seasons.FirstOrDefault(s => s.Number == season)?.Episodes ?? int.MaxValue;

    public static Weighed Weigh(TitleInfo title, IReadOnlyCollection<EpisodeRef> pieces, RequestWish wish, OfferView offer)
    {
        if (title.Kind is TitleKind.Movie) return new(offer, [.. pieces], 0, []);
        var f = offer.Facts;
        var seasons = pieces.Select(p => p.Season).Distinct().ToList();
        if (f.Episodes.Count > 0)
        {
            // An episode number without a season only means something when a single season is wanted
            int? season = f.Seasons.Count > 0 ? f.Seasons[0] : seasons.Count == 1 ? seasons[0] : null;
            var brings = pieces.Where(p => p.Season == season && f.Episodes.Contains(p.Number)).ToList();
            return new(offer, brings, f.Episodes.Count - brings.Count, []);
        }

        var has = f.Seasons.Count > 0 ? f.Seasons : [.. title.Seasons.Select(s => s.Number).DefaultIfEmpty(1)];
        var got = pieces.Where(p => has.Contains(p.Season)).ToList();
        var others = has.Except(seasons).Where(s => s > 0).Order().ToList();
        var extra = others.Sum(s => Math.Min(Count(title, s), 100)) + has.Intersect(seasons).Where(s => !wish.Seasons.Contains(s)).Sum(s => Math.Max(0, Math.Min(Count(title, s), 100) - got.Count(p => p.Season == s)));
        // What comes along would be filed too, so somebody has to say yes to it
        return others.Count == 0 ? new(offer, got, extra, others) : new(offer with { Fits = false, WhyNot = [.. offer.WhyNot, Along(f, others)] }, got, extra, others);
    }

    static string Along(ReleaseFacts f, IReadOnlyList<int> others) => f.Seasons.Count > 0 ? $"Brings {Words.What(others, [])} along too" : "Its name doesn't say which seasons are inside";

    /// <summary>What a page lists: the releases that bring all of it and no other season. The rest only when movo has to put it together from several, or when there is nothing else.</summary>
    public static IReadOnlyList<Weighed> Listed(IReadOnlyCollection<EpisodeRef> pieces, IReadOnlyList<Weighed> ranked, Plan plan) =>
        plan.Picks.All(p => p.Brings.Count == pieces.Count) && ranked.Where(w => w.Others.Count == 0 && w.Brings.Count == pieces.Count).ToList() is { Count: > 0 } whole ? whole : ranked;

    /// <summary>Every offer that brings something of what is wanted, judged by this wish. What fits comes first, then what brings most, then the better one.</summary>
    public static IReadOnlyList<Weighed> Rank(TitleInfo title, IReadOnlyCollection<EpisodeRef> pieces, RequestWish wish, IEnumerable<OfferView> offers, Func<IReadOnlyList<OfferView>, Wanted, IReadOnlyList<OfferView>> judge) =>
        [.. offers.Select(o => Weigh(title, pieces, wish, o)).Where(w => w.Brings.Count > 0).GroupBy(w => string.Join(',', w.Brings.Select(p => $"{p.Season}x{p.Number}")))
            .SelectMany(g =>
            {
                var by = g.DistinctBy(w => w.Offer.Id).ToDictionary(w => w.Offer.Id);
                return judge([.. by.Values.Select(w => w.Offer)], Ask(title, g.First().Brings, wish)).Where(o => by.ContainsKey(o.Id)).Select(o => Weigh(title, pieces, wish, o));
            })
            .OrderByDescending(w => w.Offer.Fits).ThenBy(w => w.Others.Count > 0).ThenByDescending(w => w.Brings.Count).ThenByDescending(w => w.Offer.Score).ThenBy(w => w.Extra)];

    public static Plan Choose(IReadOnlyCollection<EpisodeRef> pieces, IReadOnlyList<Weighed> ranked)
    {
        var left = pieces.ToHashSet();
        var picks = new List<Pick>();
        // First what brings nothing else, then what brings the rest of a season along. Other seasons are never taken without being asked for
        foreach (var round in new[] { ranked.Where(w => w.Offer.Fits && w.Extra == 0), ranked.Where(w => w.Offer.Fits && w.Extra > 0) })
        {
            var able = round.ToList();
            while (left.Count > 0 && able.Select(w => (w, n: w.Brings.Count(left.Contains))).Where(x => x.n > 0).OrderByDescending(x => x.n).FirstOrDefault() is { w: { } best })
            {
                picks.Add(new(best.Offer, [.. best.Brings.Where(left.Contains)]));
                left.ExceptWith(best.Brings);
                able.Remove(best);
            }
        }

        return new(picks, [.. left.OrderBy(p => p.Season).ThenBy(p => p.Number)]);
    }

    /// <summary>The next question for the indexers, or null when all were asked: everything at once, then each season nothing was found for, then each episode.</summary>
    public static Scope? Next(TitleInfo title, IReadOnlyCollection<EpisodeRef> pieces, RequestWish wish, IReadOnlyCollection<string> asked, IReadOnlyCollection<EpisodeRef> missing, bool episodes)
    {
        if (pieces.Count == 0) return null;
        if (title.Kind is TitleKind.Movie) return asked.Contains("m") ? null : new([], [], ["m"]);

        var fresh = pieces.Where(p => !asked.Contains($"s{p.Season}+")).ToList();
        if (fresh.Count > 0)
        {
            var w = Ask(title, fresh, wish, true);
            var seasons = fresh.Select(p => p.Season).Distinct().ToList();
            return new(w.Seasons, w.Episodes, [.. seasons.Select(s => $"s{s}+"), .. seasons.Count == 1 ? [$"s{seasons[0]}"] : Array.Empty<string>(), .. fresh.Count == 1 ? [Mark(fresh[0])] : Array.Empty<string>()]);
        }

        if (missing.Select(p => p.Season).Distinct().FirstOrDefault(s => !asked.Contains($"s{s}"), -1) is >= 0 and var season)
        {
            var w = Ask(title, [.. missing.Where(p => p.Season == season)], wish, true);
            return new(w.Seasons, w.Episodes, [$"s{season}"]);
        }

        return episodes && asked.Count(a => a.Contains('x')) < MostEpisodes && missing.FirstOrDefault(p => !asked.Contains(Mark(p))) is { } one ? new([], [one], [Mark(one)]) : null;
    }

    static string Mark(EpisodeRef p) => $"{p.Season}x{p.Number}";
}
