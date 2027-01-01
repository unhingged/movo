using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>Puts together what the screens show: titles from TMDB, with where each one stands in this household.</summary>
public sealed partial class Pages(Tmdb tmdb, Scores scores, Finder finder, Library library, IDbContextFactory<Db> dbs, IServiceScopeFactory scopes, Live live, TimeProvider clock, Whites whites, IGlimpses? glimpses = null, IFilms? films = null)
{
    DateOnly Today => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

    // ---------- Cards ----------

    public async Task<IReadOnlyList<TitleCard>> Cards(IEnumerable<Known> some, Caller who, CancellationToken cancel)
    {
        var all = some.DistinctBy(k => k.Id).ToList();
        var stand = await Standings([.. all.Select(k => k.Id)], who, cancel);
        // A day is only worth saying for what nobody has yet
        return [.. all.Select(k => Card(k, stand[k.Id]) is var c && k.Kind is TitleKind.Movie && k.Released > Today && c.Standing.Kind is StandingKind.None or StandingKind.OnTheWay ? c with { Comes = k.Released } : c)];
    }

    static AgeRating? Age(Full f) => f.Age is { } age ? new(age.Label, age.Country) : null;

    static TitleCard Lasts(TitleCard c, Full f) => c with { Minutes = Titles.Minutes(f), Seasons = c.Kind is TitleKind.Series ? Titles.Seasons(f).Count(s => s.SeasonNumber > 0) : null };

    /// <summary>What is in the library also says how long it is, as far as movo knows that already.</summary>
    async Task<IReadOnlyList<TitleCard>> Timed(IEnumerable<Known> some, Caller who, CancellationToken cancel)
    {
        var cards = await Cards(some, who, cancel);
        var had = await tmdb.Had([.. cards.Where(c => c.Standing.Kind is StandingKind.Here or StandingKind.Part).Select(c => c.Id)], cancel);
        return [.. cards.Select(c => had.TryGetValue(c.Id, out var f) ? Lasts(c, f) : c)];
    }

    /// <summary>Every card in movo is made here. Whether there is a short piece of the film is known without a look at the disk or into the database, because a library can show 200 at once.</summary>
    TitleCard Card(Known k, Standing standing) => new(k.Id, k.Kind, k.Name, k.Year, k.Overview, k.Rating, k.Genres, standing) { HasPoster = k.Poster is not null, HasBackdrop = k.Backdrop is not null, Glimpse = glimpses?.Has(k.Id) is true };

    public async Task<Dictionary<string, Standing>> Standings(IReadOnlyCollection<string> ids, Caller who, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var held = await db.Set<HeldTitle>().AsNoTracking().Where(t => ids.Contains(t.TitleId) && t.GoneAt == null).ToDictionaryAsync(t => t.TitleId, cancel);
        await using var scope = scopes.CreateAsyncScope();
        var open = await scope.ServiceProvider.GetRequiredService<IRequests>().Open(ids, cancel);
        return ids.Distinct().ToDictionary(id => id, id => Stand(held.GetValueOrDefault(id), open.GetValueOrDefault(id), who));
    }

    static Standing Stand(HeldTitle? held, RequestView? open, Caller who) => new(
        open is not null ? StandingKind.OnTheWay : held is null ? StandingKind.None : held.EpisodesMissing > 0 ? StandingKind.Part : StandingKind.Here,
        open is not null && MayOpen(open, who) ? open.Id : null, open?.State, held?.SeasonsHere ?? 0, held?.SeasonsMissing ?? 0)
    { Percent = open?.Percent ?? 0, Stuck = open?.Stuck is { } s && !who.RunsMovo ? s with { Text = "" } : open?.Stuck, HoldUntil = open?.HoldUntil, Paused = open?.Paused ?? false };

    static bool MayOpen(RequestView r, Caller who) => who.RunsMovo || r.By.Any(p => p.Id == who.Id);

    // ---------- Discover ----------

    /// <summary>How many of the newest titles of the library stand on Home.</summary>
    const int Fresh = 12;

    public async Task<DiscoverView> Discover(Caller who, CancellationToken cancel)
    {
        Task<Told<PageAnswer>>[] asked = [tmdb.Trending(cancel), tmdb.Popular(TitleKind.Movie, cancel), tmdb.Popular(TitleKind.Series, cancel), Soon(1, cancel)];
        await Task.WhenAll(asked).ContinueWith(_ => { }, cancel, TaskContinuationOptions.None, TaskScheduler.Default);
        // One row that can't be had doesn't take the others away
        if (asked.All(a => !a.IsCompletedSuccessfully)) await asked[0];
        Told<PageAnswer>? Got(int i) => asked[i].IsCompletedSuccessfully ? asked[i].Result : null;
        List<Known> Row(int i, TitleKind? kind, Func<Item, bool>? only = null) => [.. (Got(i)?.Value.Results ?? []).Where(r => only is null || only(r)).Select(r => r.Known(kind)).OfType<Known>().Where(k => k.Poster is not null)];

        var trending = Row(0, null);
        var fresh = await Newest(Fresh, cancel);
        // Somebody who can only watch sees first what they can watch. What isn't out yet has its own row, and nobody can have it
        var lead = (who.Role is Role.Viewer && fresh.Count > 0 ? fresh : trending).Where(k => k.Overview.Length > 0 && !(k.Released > Today)).Take(6).ToList();
        var rows = new (string Key, string Name, List<Known> Titles)[]
        {
            ("trending", "Popular now", trending), ("new", "New in the library", fresh), ("soon", "Coming soon", [.. Row(3, TitleKind.Movie, r => Dates.Of(r.ReleaseDate) > Today).OrderBy(k => k.Released)]),
            ("movies", "Popular movies", Row(1, TitleKind.Movie)), ("series", "Series", Row(2, TitleKind.Series)),
        };
        var cards = (await Cards(rows.SelectMany(r => r.Titles).Concat(lead), who, cancel)).ToDictionary(c => c.Id);
        rows = [.. Once(rows, lead, k => Wanted(cards[k.Id].Standing))];
        // What can't be had is left out, and the page still comes
        var leads = await Task.WhenAll(lead.Select(async k =>
        {
            try
            {
                var f = (await tmdb.About(k.Id, cancel)).Value;
                return Lasts(cards[k.Id], f) with { HasLettering = f.Lettering(Tmdb.Ours) is not null, Ink = whites.Of(f), Age = Age(f) };
            }
            catch (Problem) { return cards[k.Id]; }
        }));
        var top = await Top([.. lead.Concat(fresh).Select(k => k.Id).Distinct()], cancel);
        var here = fresh.Count < Fresh ? fresh.Count : await Here(cancel);
        int All(string key) => key switch { "new" => here, "soon" => Got(3)?.Value.TotalPages > 1 ? int.MaxValue : 0, _ => Got(key switch { "movies" => 1, "series" => 2, _ => 0 })?.Value.TotalResults ?? 0 };
        return new([.. leads.Select(top)], [.. rows.Select(r => new DiscoverRow(r.Key, r.Name, [.. r.Titles.DistinctBy(k => k.Id).Select(k => top(cards[k.Id]))]) { More = All(r.Key) > r.Titles.Count })], Enumerable.Range(0, 4).Select(i => Got(i)?.OldSince).Min())
        { Popular = [.. trending.DistinctBy(k => k.Id).Select(k => top(cards[k.Id]))] };
    }

    /// <summary>
    /// No title is in two rows. The library and what is coming soon keep theirs, and after them the row that comes first. What leads the page isn't repeated below it.
    /// A row with fewer than four titles of its own isn't worth one.
    /// </summary>
    static IEnumerable<(string Key, string Name, List<Known> Titles)> Once(IReadOnlyList<(string Key, string Name, List<Known> Titles)> rows, IReadOnlyList<Known> lead, Func<Known, bool> wanted)
    {
        static bool Whole(string key) => key is "new" or "soon";
        var whole = rows.Where(r => Whole(r.Key)).ToDictionary(r => r.Key, r => r.Titles.Where(k => r.Key != "soon" || wanted(k)).DistinctBy(k => k.Id).ToList());
        var had = lead.Concat(whole.Values.SelectMany(t => t)).Select(k => k.Id).ToHashSet();
        foreach (var (key, name, titles) in rows)
        {
            var own = Whole(key) ? whole[key] : [.. titles.DistinctBy(k => k.Id).Where(k => !had.Contains(k.Id))];
            if (own.Count < (Whole(key) ? 1 : 4)) continue;
            had.UnionWith(own.Select(k => k.Id));
            yield return (key, name, own);
        }
    }

    async Task<List<Known>> Newest(int count, CancellationToken cancel, IReadOnlyCollection<string>? without = null, int skip = 0)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var held = db.Set<HeldTitle>().Where(t => t.GoneAt == null);
        if (without is { Count: > 0 }) held = held.Where(t => !without.Contains(t.TitleId));
        return await held.Join(db.Set<Known>(), t => t.TitleId, k => k.Id, (t, k) => new { t.AddedAt, k }).OrderByDescending(x => x.AddedAt).ThenBy(x => x.k.Id).Select(x => x.k).AsNoTracking().Skip(skip).Take(count).ToListAsync(cancel);
    }

    /// <summary>Some rows of the library, for a page that isn't about it.</summary>
    public async Task<IReadOnlyList<TitleCard>> Newest(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel) => await Cards(await Newest(take, cancel, without), who, cancel);

    public async Task<DiscoverFilters> Filters(CancellationToken cancel)
    {
        var region = await tmdb.Region(cancel);
        IReadOnlyList<Choice> services = [];
        try { services = await tmdb.Services(region, cancel); }
        catch (Problem) { /* The other filters work without them */ }
        return new(Genres.Filters, [.. Languages.OrderBy(l => l.Value, StringComparer.Ordinal).Select(l => new Choice(l.Key, l.Value))], services, region);
    }

    /// <summary>Until makes the year the first of several: 2010 until 2019. On its own it means everything up to that year.</summary>
    public async Task<TitlePage> Find(TitleKind? kind, string? genre, int? year, int? until, double? rating, string? language, string? service, bool best, int page, Caller who, CancellationToken cancel)
    {
        // An address somebody shortened by hand may still name a filter without saying anything
        (genre, language, service) = (genre is "" ? null : genre, language is "" ? null : language, service is "" ? null : service);
        if (genre is not null && !Genres.Filters.Contains(genre) || year is < 1870 or > 2200 || until is < 1870 or > 2200 || until < year || rating is < 0 or > 10 or double.NaN || language is not null && !Languages.ContainsKey(language) || service is not null && !int.TryParse(service, NumberStyles.None, CultureInfo.InvariantCulture, out _))
            throw new Problem("filter", "movo doesn't know one of these filters. Take them away and choose again.");
        page = Math.Clamp(page, 1, 500);
        var region = await tmdb.Region(cancel);
        async Task<Told<PageAnswer>?> Ask(TitleKind k)
        {
            var number = genre is null ? 0 : Genres.Number(genre, k);
            if (genre is not null && number == 0) return null;
            var movie = k is TitleKind.Movie;
            var day = movie ? "primary_release_date" : "first_air_date";
            return await tmdb.Discover(k, $"&sort_by={(best ? "vote_average" : "popularity")}.desc&page={page}{(number > 0 ? $"&with_genres={number}" : "")}{(until is null && year is { } y ? $"&{(movie ? "primary_release_year" : "first_air_date_year")}={y}" : "")}{(until is { } last ? $"{(year is { } from ? $"&{day}.gte={from}-01-01" : "")}&{day}.lte={last}-12-31" : "")}"
                // Three people who gave it a 10 say nothing yet
                + (rating is > 0 and var r ? string.Create(CultureInfo.InvariantCulture, $"&vote_average.gte={r}") : "") + (best ? "&vote_count.gte=300" : rating is > 0 ? "&vote_count.gte=50" : "") + (language is null ? "" : $"&with_original_language={language}") + (service is null ? "" : $"&with_watch_providers={service}&watch_region={region}"), cancel);
        }

        var both = await Task.WhenAll((kind is { } one ? [one] : new[] { TitleKind.Movie, TitleKind.Series }).Select(async k => (k, Told: await Ask(k))));
        var found = both.Where(b => b.Told is not null).ToList();
        var all = found.SelectMany(b => (b.Told!.Value.Results ?? []).Select(i => (i.Popularity, Known: i.Known(b.k)))).Where(x => x.Known is not null).OrderByDescending(x => best ? x.Known!.Rating ?? 0 : x.Popularity ?? 0).Select(x => x.Known!);
        return new(await Cards(all, who, cancel), page, Math.Min(500, found.Select(b => b.Told!.Value.TotalPages).DefaultIfEmpty().Max()), found.Sum(b => b.Told!.Value.TotalResults), found.Select(b => b.Told!.OldSince).DefaultIfEmpty().Min());
    }

    /// <summary>Here looks only through the library. Exact takes the words as they are, and doesn't try others.</summary>
    public async Task<SearchView> Search(string words, FindIn where, bool here, bool exact, int page, Caller who, CancellationToken cancel)
    {
        var typed = Typed.Read(words, Today.Year);
        // Only signs, and TMDB would answer with anything
        if (Titles.Fold(typed.Words).Length == 0) return new([], [], 1, 0, null);
        if (typed.Words.Length > 120 && typed.Imdb is null && typed.Number is null) throw new Problem("long", "That is too long. A few words of the title are enough.");
        page = Math.Clamp(page, 1, 500);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var held = await db.Set<HeldTitle>().Where(t => t.GoneAt == null).ToDictionaryAsync(t => t.TitleId, t => t.Name, cancel);
        var (own, guess) = await finder.Own(typed, held, exact, cancel);
        async Task<List<Known>> Kept(IReadOnlyList<string> ids) => [.. (await db.Set<Known>().AsNoTracking().Where(k => ids.Contains(k.Id)).ToListAsync(cancel)).OrderBy(k => ids.ToList().IndexOf(k.Id))];
        if (here)
        {
            string[] ids = [.. own.OrderByDescending(o => o.Value).Select(o => o.Key)];
            var kept = (await Kept(ids)).ToDictionary(k => k.Id);
            return new(await Timed(ids.Select(id => kept.GetValueOrDefault(id) ?? new() { Id = id, Kind = Tmdb.Read(id).Kind, Name = held[id] }), who, cancel), [], 1, 1, null) { Here = own.Count, Total = own.Count, Season = typed.Season, Instead = guess };
        }

        Finding f;
        try { f = await finder.Find(typed, where, exact, page, held.Keys.ToHashSet(), cancel); }
        catch (Problem p) when (p.Code is "away" or "no-key" or "key-refused")
        {
            // What movo has seen before can still be found
            var mine = await Kept(await finder.Remember(typed, where switch { FindIn.Movies => TitleKind.Movie, FindIn.Series => TitleKind.Series, _ => null }, cancel));
            if (mine.Count == 0 || where is FindIn.People) throw;
            return new(await Timed(mine, who, cancel), [], 1, 1, mine.Min(k => k.At)) { Here = own.Count, Total = mine.Count, Season = typed.Season };
        }

        // One whole name: everything with that person. Otherwise what each of them is known for
        var made = new List<(Known Title, string Name)>();
        int? count = null;
        if (f.Exactly is { } name)
        {
            try { made = [.. (await tmdb.Maker(f.People[0].Id, cancel)).Value.Titles().Select(i => (i.Known(null)!, name))]; count = made.Count; }
            catch (Problem) { /* The person is still found */ }
        }
        else if (page == 1 && where is FindIn.All) made = [.. f.People.Take(5).SelectMany(p => (p.KnownFor ?? []).Select(k => k.Known(null)).OfType<Known>().Select(k => (k, p.Name!)))];
        var with = made.Where(x => f.Titles.All(t => t.Id != x.Title.Id)).GroupBy(x => x.Title.Id).ToDictionary(g => g.First().Title, g => g.Select(x => x.Name).Distinct().ToList());
        var near = await Kept(f.Near);
        var cards = (await Timed(f.Titles.Concat(with.Keys).Concat(near), who, cancel)).ToDictionary(c => c.Id);
        var titles = f.Titles.Select(t => t.Id).Distinct().ToList();
        return new([.. titles.Select(id => cards[id])], [.. f.People.Select((p, i) => new MakerView(p.Id, p.Name!, string.Join(", ", (p.KnownFor ?? []).Select(k => k.Shown).Where(n => n.Length > 0).Take(2))) { Titles = i == 0 ? count : null })], page, Math.Min(500, f.Pages), f.OldSince)
        {
            With = [.. with.Select(w => new TitleWith(cards[w.Key.Id], w.Value))], Exactly = f.Exactly, Instead = f.Instead, Meant = f.Meant, Called = f.Called, Near = [.. near.Select(k => cards[k.Id])],
            Here = own.Count, Total = f.Pages <= 1 ? titles.Count + f.People.Count : null, Season = f.Titles is [{ Kind: TitleKind.Series }, ..] ? typed.Season : null,
        };
    }

    /// <summary>What movo can find without asking anybody, for the browser to look through while somebody types.</summary>
    public async Task<IReadOnlyList<KnownTitle>> Known(Caller who, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var famous = await finder.Famous(1200, (await db.Set<HeldTitle>().Where(t => t.GoneAt == null).Select(t => t.TitleId).ToListAsync(cancel)).ToHashSet(), cancel);
        var ids = famous.Keys.ToList();
        return [.. (await Cards(await db.Set<Known>().AsNoTracking().Where(k => ids.Contains(k.Id)).ToListAsync(cancel), who, cancel)).Select(c => new KnownTitle(c with { Overview = "" }, famous[c.Id].Votes, famous[c.Id].Names)).OrderByDescending(k => k.Votes)];
    }

    public async Task<MakerTitles> Maker(int id, Caller who, CancellationToken cancel)
    {
        var (maker, _) = await tmdb.Maker(id, cancel);
        return new(id, maker.Name ?? "", await Cards(maker.Titles().Select(i => i.Known(null)!), who, cancel)) { HasPicture = (await tmdb.Faces([id], cancel)).Count > 0, Does = maker.Does, Parts = maker.Parts ?? [], Biography = maker.Biography is { Length: > 0 } life ? life : null };
    }

    /// <summary>Everybody in a title. When movo asked about it before it wanted to know them and nobody answers now, it is the few it has.</summary>
    public async Task<Everybody> People(string id, CancellationToken cancel)
    {
        var kind = Tmdb.Read(id).Kind;
        if (await tmdb.Everybody(id, cancel) is not { } all)
        {
            var full = (await tmdb.About(id, cancel)).Value;
            if (await tmdb.Everybody(id, cancel) is null && await Newer(id, full, TimeSpan.FromSeconds(10), cancel) is { } newer) full = newer;
            all = await tmdb.Everybody(id, cancel) ?? Folk.Of(full, kind).All!;
        }

        var faces = await tmdb.Faces([.. all.Cast.Concat(all.Crew).Select(p => p.Id).Distinct()], cancel);
        return new(Credits(all.Cast, faces), Credits(all.Crew, faces));
    }

    static IReadOnlyList<Credit> Credits(IEnumerable<Somebody> some, IReadOnlyDictionary<int, string> faces) => [.. some.Select(p => new Credit(p.Id, p.Name, p.As) { HasPicture = faces.ContainsKey(p.Id) })];

    /// <summary>What movo knew before it wanted to know the people, or what could upset somebody, is asked for once more. The page doesn't wait long for that: it shows what is there, and hears when there is more.</summary>
    async Task<Full> Newer(string id, Full had, TimeSpan patience, CancellationToken cancel)
    {
        var again = tmdb.Again(id);
        try { return await again.WaitAsync(patience, cancel); }
        catch (Problem) { return had; }
        catch (TimeoutException)
        {
            _ = again.ContinueWith(t => t.IsCompletedSuccessfully && t.Result is { Everybody: not null, Warnings: not null } ? live.Changed("titles") : Task.CompletedTask, CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);
            return had;
        }
    }

    public async Task<IReadOnlyList<TitleCard>> Like(string id, Caller who, CancellationToken cancel) => await Cards((await Similar(id, cancel)).Take(8), who, cancel);

    /// <summary>Titles of both kinds that share the most genres with this one, and among those the best known first.</summary>
    async Task<IReadOnlyList<Known>> Similar(string id, CancellationToken cancel)
    {
        var (own, asked) = (Tmdb.Read(id).Kind, new List<(TitleKind Kind, Task<Told<PageAnswer>> Told)>());
        var genres = (await tmdb.About(id, cancel)).Value.Known(own).Genres;
        asked.Add((own, tmdb.Like(id, cancel)));
        // One list for each genre, so all titles of that genre share it
        foreach (var kind in new[] { TitleKind.Movie, TitleKind.Series })
            foreach (var genre in genres.Select(g => Genres.Number(g, kind)).Where(g => g > 0).Distinct()) asked.Add((kind, tmdb.Discover(kind, $"&with_genres={genre}&sort_by=vote_count.desc", cancel)));
        await Task.WhenAll(asked.Select(a => a.Told)).ContinueWith(_ => { }, cancel, TaskContinuationOptions.None, TaskScheduler.Default);
        if (asked.All(a => !a.Told.IsCompletedSuccessfully)) await asked[0].Told;
        return [.. asked.Where(a => a.Told.IsCompletedSuccessfully).SelectMany(a => (a.Told.Result.Value.Results ?? []).Select(i => (Title: i.Known(a.Kind), Votes: i.VoteCount ?? 0)))
            .Where(x => x.Title?.Poster is not null && x.Title.Id != id).DistinctBy(x => x.Title!.Id).Select(x => (x.Title, x.Votes, Same: x.Title!.Genres.Intersect(genres).Count())).Where(x => x.Same > 0)
            .OrderByDescending(x => x.Same).ThenByDescending(x => x.Votes).Select(x => x.Title!)];
    }

    // ---------- One title ----------

    public async Task<TitleView> Title(string id, Caller who, string language, CancellationToken cancel)
    {
        var (full, old) = await tmdb.About(id, cancel, whole: true);
        if (full.Everybody is null || full.Warnings is null) full = await Newer(id, full, TimeSpan.FromMilliseconds(700), cancel);
        var (worth, credit, awards) = await scores.Of(id, full, cancel);
        var (kind, now) = (Tmdb.Read(id).Kind, clock.GetUtcNow());
        var files = await library.Rows(id, cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var held = await db.Set<HeldTitle>().AsNoTracking().FirstOrDefaultAsync(t => t.TitleId == id, cancel);
        await using var scope = scopes.CreateAsyncScope();
        var open = (await scope.ServiceProvider.GetRequiredService<IRequests>().Open([id], cancel)).GetValueOrDefault(id);
        var owners = (await scope.ServiceProvider.GetRequiredService<IPeople>().All(cancel)).Where(p => p.Role is Role.Owner).Select(p => p.Name).ToList();
        var here = files.SelectMany(f => f.Episodes).ToHashSet();
        var seasons = kind is TitleKind.Movie ? [] : Titles.Seasons(full).Where(s => s.SeasonNumber > 0 || here.Any(e => e.Season == 0)).ToList();
        var known = full.Known(kind);
        var row = Folk.Shown(full, kind);
        var (by, cast) = (Folk.Makers(full, kind).ToList(), ((full.AggregateCredits ?? full.Credits)?.Cast ?? []).Where(p => p.Name is not null).Take(6).ToList());
        var faces = await tmdb.Faces([.. row.Select(p => p.Id).Concat(by.Concat(cast).Select(p => p.Id)).Distinct()], cancel);
        var spoken = Languages.GetValueOrDefault(full.OriginalLanguage ?? "en") ?? "Its own language";
        return new(
            id, kind, full.Shown, full.Original, known.Overview, known.Year, Dates.Of(full.LastAirDate)?.Year, full.Released, full.Running, Titles.Minutes(full), known.Rating, known.Genres, spoken,
            Credits(by.Select(p => new Somebody(p.Id, p.Name!, null)), faces), Credits(cast.Select(p => new Somebody(p.Id, p.Name!, Folk.Part(p))), faces),
            Playable(full).Where(v => v.Language is null or "en").Select(v => v.Key).FirstOrDefault() is { } trailer ? $"https://www.youtube.com/watch?v={trailer}" : null,
            [.. seasons.Select(s => new SeasonView(s.SeasonNumber, s.EpisodeCount, Dates.Of(s.AirDate), Marks(full, s, here, open, now)))],
            full.NextEpisodeToAir is { } n && Dates.Of(n.AirDate) > Today ? new(n.SeasonNumber, n.EpisodeNumber, Name(n), Dates.Of(n.AirDate), n.Runtime, false, EpisodeMark.Soon) : null,
            Stand(held is { GoneAt: null } ? held : null, open, who), open is null ? null : Seen(open, who), Copy(files, open, spoken) is { } copy ? await Really(copy, id, files, scope.ServiceProvider, cancel) : null, who.RunsMovo ? [.. files.Select(f => new TitleFile(Disc.Shown(f.Path), f.Size, f.SetId, f.Episodes, f.Facts))] : null,
            held?.AddedAt, held?.GoneAt, owners, known.Poster is not null, old)
        {
            People = Credits(row, faces), Everybody = full.Everybody,
            Frees = who.RunsMovo && files.Count > 0 ? await Frees(id, cancel) : null, Scores = worth, ScoreCredits = credit, Awards = awards, HasBackdrop = known.Backdrop is not null, HasLettering = full.Lettering(Tmdb.Ours) is not null, Ink = whites.Of(full), Glimpse = glimpses?.Has(id) is true,
            Trailers = [.. Trailers(full, language).Select(v => new TrailerView(v.Key!, Called(v), v.Language, v.Official))], Videos = [.. Videos(full, language)], Scenes = full.Scenes?.Count ?? 0,
            Tagline = full.Tagline is { Length: > 0 } line ? line : null, Status = Status(full.Status), Age = Age(full), Warnings = full.Warnings ?? [], Alike = true,
            Countries = Names(full.ProductionCountries), Studios = Names(full.ProductionCompanies), Networks = Names(full.Networks), Collection = full.BelongsToCollection is { } saga ? await Part(saga, id, cancel) : null,
            Streaming = full is { Region: { } region, Streams.Count: > 0 } ? new(region, [.. full.Streams.Select(s => new Choice(s.ProviderId.ToString(CultureInfo.InvariantCulture), s.ProviderName!))], "JustWatch") : null,
        };
    }

    /// <summary>The official ones first. A key that isn't one from YouTube never gets into an address.</summary>
    static IEnumerable<Video> Playable(Full f) => Playable(f.Videos?.Results);
    static IEnumerable<Video> Playable(List<Video>? some) => (some ?? []).Where(v => v.Key is not null && VideoKey().IsMatch(v.Key)).OrderByDescending(v => v.Official);

    /// <summary>How well somebody understands it: in their language, in English or without words, in the title's own, in another.</summary>
    static int Far(Video v, Full f, string language) => v.Language == language ? 0 : v.Language is null or "en" ? 1 : v.Language == f.OriginalLanguage ? 2 : 3;

    static IEnumerable<Video> Trailers(Full f, string language) => Playable(f).OrderBy(v => Far(v, f, language)).Take(3);

    static IEnumerable<VideoView> Videos(Full f, string language) => Trailers(f, language)
        .Concat(Playable(f.Extras).Where(v => Far(v, f, language) < 3).OrderBy(v => Far(v, f, language)).GroupBy(Kind).OrderBy(g => g.Key).SelectMany(g => g.Take(3))).DistinctBy(v => v.Key).Take(8).Select(v => new VideoView(v.Key!, Called(v), Kind(v), v.Language, v.Official));

    static VideoKind Kind(Video v) => v.Type switch
    {
        "Trailer" => VideoKind.Trailer, "Teaser" => VideoKind.Teaser, "Clip" => VideoKind.Clip, "Featurette" => VideoKind.Featurette, "Behind the Scenes" => VideoKind.Behind, "Bloopers" => VideoKind.Bloopers, _ => VideoKind.Other,
    };

    static string Called(Video v) => v.Name is { Length: > 0 } name ? name : Kind(v) switch { VideoKind.Behind => "Behind the scenes", VideoKind.Other => "Video", var kind => kind.ToString() };

    static IReadOnlyList<string> Names(List<Named>? some) => [.. (some ?? []).Select(n => n.Name).OfType<string>()];

    static TitleStatus? Status(string? text) => text switch
    {
        "Rumored" => TitleStatus.Rumored, "Planned" => TitleStatus.Planned, "In Production" => TitleStatus.InProduction, "Post Production" => TitleStatus.PostProduction, "Pilot" => TitleStatus.Pilot,
        "Released" => TitleStatus.Released, "Returning Series" => TitleStatus.Returning, "Ended" => TitleStatus.Ended, "Canceled" => TitleStatus.Canceled, _ => null,
    };

    public async Task<CollectionView> Collection(string id, Caller who, CancellationToken cancel)
    {
        if ((await tmdb.About(id, cancel)).Value.BelongsToCollection is not { } saga) throw Problem.Missing("This title belongs to no collection.");
        return new(Short(saga), await Cards(InOrder((await tmdb.Collection(saga.Id, cancel)).Value).Select(p => p.Known(TitleKind.Movie)).OfType<Known>(), who, cancel));
    }

    /// <summary>A film that comes later stands last, also when nobody knows the day yet.</summary>
    static IEnumerable<Item> InOrder(Saga all) => (all.Parts ?? []).OrderBy(p => Dates.Of(p.ReleaseDate) ?? DateOnly.MaxValue);

    /// <summary>"Desert Kings", where TMDB says "Desert Kings Collection".</summary>
    static string Short(Saga saga) => saga.Name is { } name && name.EndsWith(" Collection", StringComparison.Ordinal) ? name[..^11] : saga.Name ?? "";

    /// <summary>The number needs a question of its own, once a week. The page doesn't wait long for that, and the next one has it.</summary>
    async Task<CollectionPart> Part(Saga saga, string id, CancellationToken cancel)
    {
        try
        {
            var all = InOrder((await tmdb.Collection(saga.Id, CancellationToken.None).WaitAsync(TimeSpan.FromSeconds(1), cancel)).Value).Where(p => Dates.Of(p.ReleaseDate) is not null).ToList();
            if (all.FindIndex(p => $"m-{p.Id}" == id) is >= 0 and var at && all.Count > 1) return new(Short(saga), at + 1, all.Count);
        }
        catch (Exception e) when (e is Problem or TimeoutException) { }
        return new(Short(saga), null, null);
    }

    /// <summary>A network disk that went away can hold the question for minutes, and the page doesn't wait for that.</summary>
    async Task<long?> Frees(string id, CancellationToken cancel)
    {
        try { return (await library.Frees([id], cancel).WaitAsync(TimeSpan.FromSeconds(2), cancel)).GetValueOrDefault(id); }
        catch (TimeoutException) { return null; }
    }

    [GeneratedRegex("^[A-Za-z0-9_-]{5,20}$")] private static partial Regex VideoKey();

    static string Name(Episode e) => e.Name is { Length: > 0 } name ? name : $"Episode {e.EpisodeNumber}";

    /// <summary>What somebody who neither asked for it nor runs movo may know: that it comes, and how far it is.</summary>
    static RequestView Seen(RequestView r, Caller who) => who.RunsMovo ? r : r with { Id = MayOpen(r, who) ? r.Id : "", Release = null, Steps = [], DeclinedBecause = null };

    static IReadOnlyList<EpisodeMark> Marks(Full full, SeasonPart season, HashSet<EpisodeRef> here, RequestView? open, DateTimeOffset now)
    {
        var (s, isOut, any) = (season.SeasonNumber, Library.Out(full, season, now), here.Any(e => e.Season == season.SeasonNumber));
        var all = open is { Seasons.Count: 0, Episodes.Count: 0 };
        return [.. Enumerable.Range(1, season.EpisodeCount).Select(n =>
            here.Contains(new(s, n)) ? EpisodeMark.Here
            // Nobody can say which specials belong in a library
            : s == 0 ? EpisodeMark.None
            : n > isOut ? EpisodeMark.Soon
            : open is not null && (all || open.Seasons.Contains(s) || open.Episodes.Contains(new(s, n))) ? EpisodeMark.OnTheWay
            : any ? EpisodeMark.Missing : EpisodeMark.None)];
    }

    static CopyView? Copy(IReadOnlyList<HeldRow> files, RequestView? open, string spoken)
    {
        // A release only names a language when it isn't the original one
        IReadOnlyList<string> Sound(IEnumerable<ReleaseFacts> f) => f.SelectMany(x => x.Languages).Distinct().ToList() is { Count: > 0 } said ? said : [spoken];
        if (files.Count > 0)
        {
            var best = files.MaxBy(f => f.Facts.Resolution ?? 0)!.Facts;
            return new(false, best.Resolution, files.Any(f => f.Facts.Hdr), files.Any(f => f.Facts.DolbyVision), best.Source, Sound(files.Select(f => f.Facts)), [.. files.SelectMany(f => f.Subtitles.Concat(f.Facts.Subtitles)).Distinct().Order(StringComparer.Ordinal)], files.Sum(f => f.Size));
        }

        return open?.Release is { } r ? new(true, r.Facts.Resolution, r.Facts.Hdr, r.Facts.DolbyVision, r.Facts.Source, Sound([r.Facts]), r.Facts.Subtitles, r.Size) : null;
    }

    /// <summary>
    /// What movo has read in the files counts more than their names. This is only for the page: which copy is better, and what to download, movo goes on deciding by the names. Of several copies
    /// of one film or episode it is enough when one has something, and of a series all episodes have to.
    /// </summary>
    async Task<CopyView> Really(CopyView copy, string id, IReadOnlyList<HeldRow> files, IServiceProvider services, CancellationToken cancel)
    {
        if (films is null || copy.Coming || files.Count == 0) return copy;
        var read = files.ToDictionary(f => f, f => (Done: films.Read(f.Path, f.Size, f.ChangedAt, out var found), Found: found));
        var best = files.MaxBy(f => read[f].Found?.Resolution ?? f.Facts.Resolution ?? 0)!;
        copy = copy with
        {
            Resolution = read[best].Found?.Resolution ?? best.Facts.Resolution, Source = best.Facts.Source,
            Hdr = files.Any(f => read[f].Found?.Hdr ?? f.Facts.Hdr), DolbyVision = files.Any(f => read[f].Found?.DolbyVision ?? f.Facts.DolbyVision),
        };

        // A copied disc, and a file movo can't play, say nothing about the others
        var beside = services.GetService<ISubtitles>() is { } finds ? await finds.Beside(id, cancel) : null;
        var things = files.Where(f => !Disc.Is(f.Path) && read[f] is not { Done: true, Found: null }).SelectMany(f => f.Episodes.DefaultIfEmpty().Select(e => (Episode: e, File: f))).GroupBy(x => x.Episode, x => x.File).ToList();
        if (things.Count == 0) return copy;

        // With null for what nobody knows yet, | and & answer as people do: one yes is enough for any, and one no for all
        bool? All(Func<HeldRow, bool?> has) => things.Select(t => t.Select(has).Aggregate((bool?)false, (a, b) => a | b)).Aggregate((bool?)true, (a, b) => a & b);
        int? Least(Func<FilmFacts, int> much) => things.SelectMany(t => t).Any(f => read[f].Found is null) ? null : things.Min(t => t.Max(f => much(read[f].Found!)));
        bool? Next(HeldRow f, Func<(bool Any, bool Sounds), bool> has) => beside is null ? false : beside.TryGetValue(f.Path, out var some) ? has(some) : null;
        return copy with
        {
            AllResolution = Least(f => f.Resolution), AllHdr = All(f => read[f].Found?.Hdr), AllDolbyVision = All(f => read[f].Found?.DolbyVision), Atmos = All(f => read[f].Found?.Atmos), Channels = Least(f => f.Channels),
            Sdh = All(f => read[f].Found?.Sdh | Next(f, n => n.Sounds)), AudioDescription = All(f => read[f].Found?.AudioDescription), HasSubtitles = All(f => read[f].Found?.Subtitles | Next(f, n => n.Any)),
        };
    }

    public async Task<IReadOnlyList<EpisodeView>> Episodes(string id, int number, CancellationToken cancel)
    {
        var full = (await tmdb.About(id, cancel)).Value;
        var season = Titles.Seasons(full).FirstOrDefault(s => s.SeasonNumber == number) ?? throw Problem.Missing("This series has no such season.");
        var files = await library.Rows(id, cancel);
        await using var scope = scopes.CreateAsyncScope();
        var open = (await scope.ServiceProvider.GetRequiredService<IRequests>().Open([id], cancel)).GetValueOrDefault(id);
        var marks = Marks(full, season, [.. files.SelectMany(f => f.Episodes)], open, clock.GetUtcNow());
        var told = ((await tmdb.Season(id, number, cancel, words: true))?.Value.Episodes ?? []).DistinctBy(e => e.EpisodeNumber).ToDictionary(e => e.EpisodeNumber);
        return [.. marks.Select((mark, i) => told.GetValueOrDefault(i + 1) is { } e ? new EpisodeView(number, i + 1, Name(e), Dates.Of(e.AirDate), e.Runtime is > 0 ? e.Runtime : null, e.StillPath is not null, mark) { Overview = e.Overview } : new(number, i + 1, $"Episode {i + 1}", null, null, false, mark))];
    }

    public async Task<PlayView> Play(string id, CancellationToken cancel)
    {
        Tmdb.Read(id);
        await using var scope = scopes.CreateAsyncScope();
        var player = scope.ServiceProvider.GetRequiredService<IPlayer>();
        if (!await player.Connected(cancel)) return new(false, null);
        // Only a web address becomes a button
        try { return new(true, await player.LinkTo(id, cancel) is { } link && Uri.TryCreate(link, UriKind.Absolute, out var at) && at.Scheme is "http" or "https" ? link : null) { Answers = player.Answers }; }
        catch (Problem) { return new(true, null) { Answers = false }; }
    }

    /// <summary>Only ever about whoever asks, and only for people who joined with Jellyfin.</summary>
    public async Task<WatchView?> Place(string id, Caller who, CancellationToken cancel)
    {
        if (Tmdb.Read(id).Kind is TitleKind.Movie) return null;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        if (await db.People.Where(p => p.Id == who.Id).Select(p => p.JellyfinId).FirstOrDefaultAsync(cancel) is not { Length: > 0 } there) return null;
        await using var scope = scopes.CreateAsyncScope();
        try { return await scope.ServiceProvider.GetRequiredService<IPlayer>().PlaceIn(id, there, cancel); }
        catch (Problem) { return null; }
    }

    // ---------- The library ----------

    public async Task<LibraryView> Held(string? words, TitleKind? kind, string? genre, bool gaps, bool subtitles, string? sort, int skip, int take, Caller who, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var all = await db.Set<HeldTitle>().AsNoTracking().ToListAsync(cancel);
        var known = (await db.Set<Known>().AsNoTracking().Where(k => db.Set<HeldTitle>().Any(t => t.TitleId == k.Id)).ToListAsync(cancel)).ToDictionary(k => k.Id);
        var rows = all.Select(t => (Held: t, Known: known.GetValueOrDefault(t.TitleId) ?? new() { Id = t.TitleId, Kind = t.Kind, Name = t.Name })).ToList();
        await using var scope = scopes.CreateAsyncScope();
        var lacks = scope.ServiceProvider.GetService<ISubtitles>() is { } finds ? await finds.Lacking(who, cancel) : new Dictionary<string, SubtitleLack>();
        var genres = rows.SelectMany(r => r.Known.Genres).Distinct().Order(StringComparer.Ordinal).ToList();
        var fit = rows.Where(r => (kind is null || r.Held.Kind == kind) && (genre is null || r.Known.Genres.Contains(genre)) && (!gaps || r.Held.EpisodesMissing > 0 || r.Held.GoneAt is not null) && (!subtitles || lacks.ContainsKey(r.Held.TitleId)));
        string? instead = null;
        if (!string.IsNullOrWhiteSpace(words))
        {
            (var fits, instead) = await finder.Own(Typed.Read(words.Length > 120 ? words[..120] : words, Today.Year), all.ToDictionary(t => t.TitleId, t => t.Name), false, cancel);
            fit = fit.Where(r => fits.ContainsKey(r.Held.TitleId)).OrderByDescending(r => fits[r.Held.TitleId]);
            // The best match first, unless somebody chose an order
            sort ??= "fit";
        }

        fit = sort switch
        {
            "fit" => fit,
            "name" => fit.OrderBy(r => SortName(r.Known.Name), StringComparer.Ordinal),
            "year" => fit.OrderByDescending(r => r.Known.Year ?? 0).ThenBy(r => r.Known.Name, StringComparer.Ordinal),
            "size" => fit.OrderByDescending(r => r.Held.Size),
            _ => fit.OrderByDescending(r => r.Held.AddedAt).ThenBy(r => r.Held.TitleId, StringComparer.Ordinal),
        };
        var shown = fit.ToList();
        var page = shown.Skip(Math.Max(0, skip)).Take(Math.Clamp(take, 1, 200)).ToList();
        var stand = await Standings([.. page.Select(r => r.Held.TitleId)], who, cancel);
        var ids = page.Where(r => r.Held.Kind is TitleKind.Series).Select(r => r.Held.TitleId).ToList();
        var parts = (await db.Set<HeldRow>().AsNoTracking().Where(f => f.State == FileState.Held && ids.Contains(f.TitleId!)).Select(f => new { f.TitleId, f.Episodes }).ToListAsync(cancel)).ToLookup(f => f.TitleId!, f => f.Episodes);
        return new([.. page.Select(r => new LibraryTitle(Card(r.Known, stand[r.Held.TitleId]), r.Held.Resolution, r.Held.Size, r.Held.AddedAt, r.Held.EpisodesMissing, r.Held.GoneAt) { Seasons = [.. parts[r.Held.TitleId].SelectMany(e => e).Select(e => e.Season).Where(s => s > 0).Distinct().Order()], Lacks = lacks.GetValueOrDefault(r.Held.TitleId) })], shown.Count, shown.Sum(r => r.Held.Size), genres)
        {
            Newest = rows.Where(r => r.Known.Poster is not null && r.Held.GoneAt is null).OrderByDescending(r => r.Held.AddedAt).ThenBy(r => r.Held.TitleId, StringComparer.Ordinal).FirstOrDefault().Known?.Id,
            Instead = shown.Count > 0 ? instead : null,
            Lacking = rows.Count(r => lacks.ContainsKey(r.Held.TitleId)),
        };
    }

    internal static string SortName(string name) => Titles.Fold(name) is var n && n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n;

    /// <summary>Two-letter codes as TMDB uses them, with their English names.</summary>
    public static readonly IReadOnlyDictionary<string, string> Languages = new Dictionary<string, string>
    {
        ["en"] = "English", ["hu"] = "Hungarian", ["de"] = "German", ["fr"] = "French", ["es"] = "Spanish", ["it"] = "Italian", ["ja"] = "Japanese", ["ko"] = "Korean", ["zh"] = "Chinese", ["cn"] = "Cantonese", ["pt"] = "Portuguese", ["nl"] = "Dutch",
        ["sv"] = "Swedish", ["da"] = "Danish", ["no"] = "Norwegian", ["fi"] = "Finnish", ["is"] = "Icelandic", ["pl"] = "Polish", ["cs"] = "Czech", ["sk"] = "Slovak", ["ro"] = "Romanian", ["ru"] = "Russian", ["uk"] = "Ukrainian", ["sr"] = "Serbian",
        ["hr"] = "Croatian", ["sl"] = "Slovenian", ["bg"] = "Bulgarian", ["el"] = "Greek", ["tr"] = "Turkish", ["ar"] = "Arabic", ["he"] = "Hebrew", ["fa"] = "Persian", ["hi"] = "Hindi", ["ta"] = "Tamil", ["te"] = "Telugu", ["th"] = "Thai", ["id"] = "Indonesian", ["vi"] = "Vietnamese",
    };
}
