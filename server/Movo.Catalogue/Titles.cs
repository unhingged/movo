using System.Globalization;
using System.Linq.Expressions;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>What exists in the world. Everything here comes from TMDB, or from what movo kept of it.</summary>
public sealed class Titles(Tmdb tmdb, IDbContextFactory<Db> dbs, IServiceProvider services) : ICatalogue
{
    /// <summary>From here on movo takes a guess without asking.</summary>
    public const double Sure = .85;

    public async Task<TitleInfo> Title(string titleId, CancellationToken cancel = default) => Info(titleId, (await tmdb.About(titleId, cancel)).Value);

    static TitleInfo Info(string id, Full f) => new(
        id, Tmdb.Read(id).Kind, f.Shown, f.Original, f.Released?.Year, f.Others, [.. Seasons(f).Where(s => s.SeasonNumber > 0).Select(s => new SeasonInfo(s.SeasonNumber, s.EpisodeCount, Dates.Of(s.AirDate)))],
        f.OriginalLanguage ?? "en", f.ExternalIds?.ImdbId, f.ExternalIds?.TvdbId, Minutes(f), f.Released) { Genres = Genres.Official(f.Genres ?? []), Overview = f.Overview ?? "", Running = f.Running };

    /// <summary>What a letter can carry. A poster is a tenth of it.</summary>
    const long ForALetter = 600_000;

    public Task<string?> Poster(string titleId, CancellationToken cancel = default) => OnDisk(titleId, default, cancel);
    public Task<string?> Cover(string titleId, CancellationToken cancel = default) => OnDisk(titleId, Opens.All, cancel);

    async Task<string?> OnDisk(string titleId, Opens opens, CancellationToken cancel)
    {
        using var soon = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        soon.CancelAfter(TimeSpan.FromSeconds(3));
        try { return await services.GetRequiredService<Art>().Of(titleId, false, opens, soon.Token) is { } p && new FileInfo(p.Path).Length <= ForALetter ? p.Path : null; }
        catch (Exception e) when (e is Problem or IOException or OperationCanceledException && !cancel.IsCancellationRequested) { return null; }
    }

    public static IEnumerable<SeasonPart> Seasons(Full f) => (f.Seasons ?? []).Where(s => s.SeasonNumber >= 0 && s.EpisodeCount is > 0 and < 5000).OrderBy(s => s.SeasonNumber);

    public static int? Minutes(Full f) => f.Runtime is > 0 ? f.Runtime : f.EpisodeRunTime is [> 0, ..] ? f.EpisodeRunTime[0] : f.LastEpisodeToAir?.Runtime is > 0 ? f.LastEpisodeToAir.Runtime : null;

    public async Task<IReadOnlyList<EpisodeInfo>> Episodes(string titleId, int season, CancellationToken cancel = default)
    {
        if (Tmdb.Read(titleId).Kind is TitleKind.Movie) return [];
        return [.. ((await tmdb.Season(titleId, season, cancel))?.Value.Episodes ?? []).Select(e => new EpisodeInfo(season, e.EpisodeNumber, e.Name is { Length: > 0 } n ? n : $"Episode {e.EpisodeNumber}", Dates.Of(e.AirDate), e.StillPath is not null, e.Runtime is > 0 ? e.Runtime : null))];
    }

    public async Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel = default) =>
        await Task.WhenAll((await Likely(name, year, kind, cancel)).Take(5).Select(async g => new TitleGuess(Info(g.Id, (await tmdb.About(g.Id, cancel)).Value), g.Sure)));

    // ---------- Which title is meant ----------

    public sealed record Likeliness(string Id, double Sure);

    sealed record Candidate(string Id, IReadOnlyList<string> Names, int? Year, int Votes);

    public async Task<IReadOnlyList<Likeliness>> Likely(string name, int? year, TitleKind? kind, CancellationToken cancel)
    {
        if (string.IsNullOrWhiteSpace(name)) return [];
        // "Parasite AKA Gisaengchung" is two names for one film
        var names = Regex.Split(name, " aka ", RegexOptions.IgnoreCase);
        var all = new Dictionary<string, Candidate>();
        async Task Ask(string words, int? y)
        {
            foreach (var k in kind is { } one ? [one] : new[] { TitleKind.Movie, TitleKind.Series })
                foreach (var i in (await tmdb.Search(k, words, y, 1, cancel)).Value.Take(20))
                    if (i.Known(k) is { } known) all.TryAdd(known.Id, new(known.Id, [.. new[] { i.Shown, i.OriginalTitle ?? i.OriginalName }.OfType<string>()], known.Year, i.VoteCount ?? 0));
        }

        foreach (var words in names) await Ask(words, year);
        var guesses = Judge(names, year, all.Values);
        if (Clear(guesses) is not null) return guesses;

        // The year in a file name is sometimes the wrong one, or part of the title: Wonder Woman 1984
        if (year is not null)
        {
            foreach (var words in names) await Ask(words, null);
            guesses = Judge(names, year, all.Values);
            if (Clear(guesses) is not null) return guesses;
            await Ask($"{names[0]} {year}", null);
            if (Judge([$"{names[0]} {year}"], null, all.Values) is var whole && Clear(whole) is not null) return whole;
        }

        // TMDB also finds a title by what it is called elsewhere, but the list doesn't say so. The page of the title does
        var asked = await Task.WhenAll(all.Values.Take(4).Select(async c => (c.Id, Other: (await tmdb.About(c.Id, cancel)).Value.Others)));
        foreach (var (id, other) in asked) all[id] = all[id] with { Names = [.. all[id].Names, .. other] };
        return Judge(names, year, all.Values);
    }

    /// <summary>The one movo may take without asking, or null.</summary>
    public static Likeliness? Clear(IReadOnlyList<Likeliness> guesses) =>
        guesses is [var first, ..] && first.Sure >= Sure && (guesses.Count == 1 || first.Sure - guesses[1].Sure >= .08) ? first : null;

    static IReadOnlyList<Likeliness> Judge(IReadOnlyList<string> names, int? year, IEnumerable<Candidate> all)
    {
        var alike = all.Select(c => (c, Like: names.Max(n => c.Names.Select(x => Alike(n, x)).DefaultIfEmpty().Max()))).Where(x => x.Like > .3).ToList();
        // A short film nobody knows with the same name isn't a reason to ask
        var famous = alike.Where(x => x.Like >= .95).Select(x => x.c.Votes).DefaultIfEmpty().Max();
        var rivals = alike.Count(x => x.Like >= .95 && x.c.Votes >= famous * .05);
        return [.. alike.Select(x =>
        {
            var when = year is null ? rivals > 1 ? .7 : .93 : x.c.Year is not { } y ? .75 : Math.Abs(y - year.Value) switch { 0 => 1, 1 => .92, _ => .5 };
            return new Likeliness(x.c.Id, Math.Round(x.Like * when * (x.c.Votes >= famous * .05 ? 1 : .85), 3));
        }).OrderByDescending(g => g.Sure)];
    }

    /// <summary>1 for the same name, however it is written.</summary>
    public static double Alike(string a, string b)
    {
        var (x, y) = (Fold(a), Fold(b));
        if (x.Length == 0 || y.Length == 0) return 0;
        if (x == y) return 1;
        var (p, q) = (x.Split(' ').Where(w => w is not ("the" or "a" or "an" or "and" or "az")).ToList(), y.Split(' ').Where(w => w is not ("the" or "a" or "an" or "and" or "az")).ToList());
        if (p.Count > 0 && p.SequenceEqual(q) || x.Replace(" ", "") == y.Replace(" ", "")) return .97;
        var common = p.Intersect(q).Count();
        return .9 * 2 * common / Math.Max(1, p.Distinct().Count() + q.Distinct().Count());
    }

    /// <summary>Small letters without accents or signs, so "Amélie: Le film" and "amelie le film" are the same. .NET's own way of taking accents off does nothing without language data, which movo leaves out.</summary>
    public static string Fold(string text)
    {
        var s = new StringBuilder(text.Length);
        foreach (var c in text.ToLowerInvariant())
        {
            var at = c > 127 ? From.IndexOf(c) : -1;
            if (at >= 0) s.Append(To[at]);
            else if (c is 'ß') s.Append("ss");
            else if (c is 'æ') s.Append("ae");
            else if (c is 'œ') s.Append("oe");
            else if (c is '&' or '+') s.Append(" and ");
            else if (c is '\'' or '’' or '‘' or '`' || CharUnicodeInfo.GetUnicodeCategory(c) is UnicodeCategory.NonSpacingMark) { }
            else s.Append(char.IsLetterOrDigit(c) ? c : ' ');
        }

        return string.Join(' ', s.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    const string From = "áàâäãåāăąçćčďđéèêëēęěğíìîïīįıłñńňóòôöõøōőðŕřśšşșťţțúùûüūůűųýÿžźż";
    const string To = "aaaaaaaaacccddeeeeeeegiiiiiiilnnnoooooooodrrsssstttuuuuuuuuyyzzz";

    // ---------- What movo knows by itself ----------

    public Task<IReadOnlyList<TitleCard>> Newest(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel = default) => services.GetRequiredService<Pages>().Newest(take, without, who, cancel);

    public Task<IReadOnlyList<TitleCard>> Best(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel = default) => services.GetRequiredService<Pages>().Best(take, without, who, cancel);

    public string Order(string name) => Pages.SortName(name);

    public Task<Dictionary<string, Known>> Known(IReadOnlyCollection<string> ids, CancellationToken cancel) => Known(ids, k => k, k => k.Id, cancel);

    async Task<IReadOnlyDictionary<string, TitleBrief>> ICatalogue.Known(IReadOnlyCollection<string> titleIds, CancellationToken cancel) =>
        (await Known(titleIds, k => new { k.Id, k.Kind, k.Name, k.Year, k.Genres }, k => k.Id, cancel)).ToDictionary(k => k.Key, k => new TitleBrief(k.Key, k.Value.Kind, k.Value.Name, k.Value.Year, Genres.Official(k.Value.Genres, k.Value.Kind)));

    async Task<Dictionary<string, T>> Known<T>(IReadOnlyCollection<string> ids, Expression<Func<Known, T>> what, Func<T, string> id, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        // All ids go as one value. One by one the database can only take so many, and ten thousand of them take six times as long
        string[] all = [.. ids.Distinct()];
        var known = (await db.Set<Known>().AsNoTracking().Where(k => EF.Parameter(all).Contains(k.Id)).Select(what).ToListAsync(cancel)).ToDictionary(id);
        if (tmdb.Unsaved(all) is { Count: > 0 } fresh)
        {
            var take = what.Compile();
            foreach (var k in fresh) known[k.Id] = take(k);
        }

        return known;
    }
}
