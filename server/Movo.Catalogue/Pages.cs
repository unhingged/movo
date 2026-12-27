using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>Puts together what the screens show: titles from TMDB, with where each one stands in this household.</summary>
public sealed partial class Pages(Tmdb tmdb, Library library, IDbContextFactory<Db> dbs, IServiceScopeFactory scopes, TimeProvider clock)
{
    DateOnly Today => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

    // ---------- Cards ----------

    public async Task<IReadOnlyList<TitleCard>> Cards(IEnumerable<Known> some, Caller who, CancellationToken cancel)
    {
        var all = some.DistinctBy(k => k.Id).ToList();
        var stand = await Standings([.. all.Select(k => k.Id)], who, cancel);
        return [.. all.Select(k => Card(k, stand[k.Id]))];
    }

    public static TitleCard Card(Known k, Standing standing) => new(k.Id, k.Kind, k.Name, k.Year, k.Overview, k.Rating, k.Genres, standing) { HasPoster = k.Poster is not null };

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

    public async Task<DiscoverView> Discover(Caller who, CancellationToken cancel)
    {
        var region = await tmdb.Region(cancel);
        // From Monday on, so the answer is one for the whole week and there is something to show when TMDB is away
        var monday = Today.AddDays(-(((int)Today.DayOfWeek + 6) % 7));
        var soon = $"&sort_by=popularity.desc&region={region}&with_release_type=2|3&release_date.gte={monday:yyyy-MM-dd}&release_date.lte={monday.AddMonths(6):yyyy-MM-dd}&page=1";
        Task<Told<PageAnswer>>[] asked = [tmdb.Trending(cancel), tmdb.Popular(TitleKind.Movie, cancel), tmdb.Popular(TitleKind.Series, cancel), tmdb.Discover(TitleKind.Movie, soon, cancel)];
        await Task.WhenAll(asked).ContinueWith(_ => { }, cancel, TaskContinuationOptions.None, TaskScheduler.Default);
        // One row that can't be had doesn't take the others away
        if (asked.All(a => !a.IsCompletedSuccessfully)) await asked[0];
        Told<PageAnswer>? Got(int i) => asked[i].IsCompletedSuccessfully ? asked[i].Result : null;
        List<Known> Row(int i, TitleKind? kind, Func<Item, bool>? only = null) => [.. (Got(i)?.Value.Results ?? []).Where(r => only is null || only(r)).Select(r => r.Known(kind)).OfType<Known>().Where(k => k.Poster is not null)];

        var trending = Row(0, null);
        var fresh = await Newest(12, cancel);
        // Somebody who can only watch sees first what they can watch
        var lead = (who.Role is Role.Viewer && fresh.Count > 0 ? fresh : trending).Where(k => k.Overview.Length > 0).Take(6).ToList();
        var rows = new (string Key, string Name, List<Known> Titles)[]
        {
            ("trending", "Popular now", trending), ("new", "New in the library", fresh), ("movies", "Popular movies", Row(1, TitleKind.Movie)), ("series", "Series", Row(2, TitleKind.Series)),
            ("soon", "Coming soon", Row(3, TitleKind.Movie, r => Dates.Of(r.ReleaseDate) > Today)),
        }.Where(r => r.Titles.Count > 0).ToList();
        var cards = (await Cards(rows.SelectMany(r => r.Titles).Concat(lead), who, cancel)).ToDictionary(c => c.Id);
        var sizes = await Task.WhenAll(lead.Select(async k =>
        {
            try { return (await tmdb.About(k.Id, cancel)).Value; }
            catch (Problem) { return null; }
        }));
        return new([.. lead.Select((k, i) => cards[k.Id] with { Minutes = sizes[i] is { } f ? Titles.Minutes(f) : null, Seasons = k.Kind is TitleKind.Series && sizes[i] is { } s ? Titles.Seasons(s).Count(x => x.SeasonNumber > 0) : null })], [.. rows.Select(r => new DiscoverRow(r.Key, r.Name, [.. r.Titles.DistinctBy(k => k.Id).Select(k => cards[k.Id])]))], Enumerable.Range(0, 4).Select(i => Got(i)?.OldSince).Min());
    }

    async Task<List<Known>> Newest(int count, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<HeldTitle>().Where(t => t.GoneAt == null).Join(db.Set<Known>(), t => t.TitleId, k => k.Id, (t, k) => new { t.AddedAt, k }).OrderByDescending(x => x.AddedAt).Select(x => x.k).AsNoTracking().Take(count).ToListAsync(cancel);
    }

    public async Task<DiscoverFilters> Filters(CancellationToken cancel)
    {
        var region = await tmdb.Region(cancel);
        IReadOnlyList<Choice> services = [];
        try { services = await tmdb.Services(region, cancel); }
        catch (Problem) { /* The other filters work without them */ }
        return new(Genres.Filters, [.. Languages.OrderBy(l => l.Value, StringComparer.Ordinal).Select(l => new Choice(l.Key, l.Value))], services, region);
    }

    public async Task<TitlePage> Find(TitleKind? kind, string? genre, int? year, double? rating, string? language, string? service, bool best, int page, Caller who, CancellationToken cancel)
    {
        if (genre is not null && !Genres.Filters.Contains(genre) || year is < 1870 or > 2200 || rating is < 0 or > 10 || language is not null && !Languages.ContainsKey(language) || service is not null && !int.TryParse(service, NumberStyles.None, CultureInfo.InvariantCulture, out _))
            throw new Problem("filter", "movo doesn't know one of these filters. Take them away and choose again.");
        page = Math.Clamp(page, 1, 500);
        var region = await tmdb.Region(cancel);
        async Task<Told<PageAnswer>?> Ask(TitleKind k)
        {
            var number = genre is null ? 0 : Genres.Number(genre, k);
            if (genre is not null && number == 0) return null;
            var movie = k is TitleKind.Movie;
            return await tmdb.Discover(k, $"&sort_by={(best ? "vote_average" : "popularity")}.desc&page={page}{(number > 0 ? $"&with_genres={number}" : "")}{(year is { } y ? $"&{(movie ? "primary_release_year" : "first_air_date_year")}={y}" : "")}"
                // Three people who gave it a 10 say nothing yet
                + (rating is > 0 and var r ? string.Create(CultureInfo.InvariantCulture, $"&vote_average.gte={r}") : "") + (best ? "&vote_count.gte=300" : rating is > 0 ? "&vote_count.gte=50" : "") + (language is null ? "" : $"&with_original_language={language}") + (service is null ? "" : $"&with_watch_providers={service}&watch_region={region}"), cancel);
        }

        var both = await Task.WhenAll((kind is { } one ? [one] : new[] { TitleKind.Movie, TitleKind.Series }).Select(async k => (k, Told: await Ask(k))));
        var found = both.Where(b => b.Told is not null).ToList();
        var all = found.SelectMany(b => (b.Told!.Value.Results ?? []).Select(i => (i.Popularity, Known: i.Known(b.k)))).Where(x => x.Known is not null).OrderByDescending(x => best ? x.Known!.Rating ?? 0 : x.Popularity ?? 0).Select(x => x.Known!);
        return new(await Cards(all, who, cancel), page, Math.Min(500, found.Select(b => b.Told!.Value.TotalPages).DefaultIfEmpty().Max()), found.Sum(b => b.Told!.Value.TotalResults), found.Select(b => b.Told!.OldSince).DefaultIfEmpty().Min());
    }

    public async Task<SearchView> Search(string words, TitleKind? kind, int page, Caller who, CancellationToken cancel)
    {
        words = string.Join(' ', words.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (words.Length == 0) return new([], [], 1, 0, null);
        if (words.Length > 120) throw new Problem("long", "That is too long. A few words of the title are enough.");
        page = Math.Clamp(page, 1, 500);
        try
        {
            if (kind is { } one)
            {
                var (list, since) = await tmdb.Search(one, words, null, page, cancel);
                return new(await Cards(list.Select(i => i.Known(one)).OfType<Known>(), who, cancel), [], page, list.Count < 20 ? page : page + 1, since);
            }

            var (answer, old) = await tmdb.Everything(words, page, cancel);
            var people = (answer.Results ?? []).Where(r => r is { MediaType: "person", Name.Length: > 0, Adult: false }).Take(5).ToList();
            var made = await Task.WhenAll(people.Select(async p =>
            {
                try { return (await tmdb.Maker(p.Id, cancel)).Value.Titles().Select(i => i.Known(null)!).ToList(); }
                catch (Problem) { return null; }
            }));
            var titles = answer.Titles(null).ToList();
            var same = people.Where(p => Titles.Fold(p.Name!) == Titles.Fold(words)).ToList();
            // One whole name: everything with that person. Otherwise what each of them is known for
            IEnumerable<Known> With(int i) => same.Count != 1 ? (people[i].KnownFor ?? []).Select(k => k.Known(null)).OfType<Known>() : people[i] == same[0] ? made[i] ?? [] : [];
            var with = Enumerable.Range(0, people.Count).SelectMany(i => With(i).Select(k => (Known: k, Name: people[i].Name!)))
                .Where(x => titles.All(t => t.Id != x.Known.Id)).GroupBy(x => x.Known.Id).ToDictionary(g => g.First().Known, g => g.Select(x => x.Name).Distinct().ToList());
            var cards = (await Cards(titles.Concat(with.Keys), who, cancel)).ToDictionary(c => c.Id);
            return new([.. titles.Select(t => t.Id).Distinct().Select(id => cards[id])], [.. people.Select((p, i) => new MakerView(p.Id, p.Name!, string.Join(", ", (p.KnownFor ?? []).Select(k => k.Shown).Where(n => n.Length > 0).Take(2))) { Titles = made[i]?.Count })],
                page, Math.Min(500, answer.TotalPages), old) { With = [.. with.Select(w => new TitleWith(cards[w.Key.Id], w.Value))], Exactly = same.Count == 1 ? same[0].Name : null };
        }
        catch (Problem p) when (p.Code is "away" or "no-key" or "key-refused")
        {
            // What movo has seen before can still be found
            var asked = Titles.Fold(words);
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var mine = (await db.Set<Known>().AsNoTracking().Where(k => kind == null || k.Kind == kind).ToListAsync(cancel)).Where(k => Titles.Fold(k.Name).Contains(asked, StringComparison.Ordinal)).Take(40).ToList();
            if (mine.Count == 0) throw;
            return new(await Cards(mine, who, cancel), [], 1, 1, mine.Min(k => k.At));
        }
    }

    public async Task<MakerTitles> Maker(int id, Caller who, CancellationToken cancel)
    {
        var (maker, _) = await tmdb.Maker(id, cancel);
        return new(id, maker.Name ?? "", await Cards(maker.Titles().Select(i => i.Known(null)!), who, cancel));
    }

    /// <summary>Titles of both kinds that share the most genres with this one, and among those the best known first.</summary>
    public async Task<IReadOnlyList<TitleCard>> Like(string id, Caller who, CancellationToken cancel)
    {
        var (own, asked) = (Tmdb.Read(id).Kind, new List<(TitleKind Kind, Task<Told<PageAnswer>> Told)>());
        var genres = (await tmdb.About(id, cancel)).Value.Known(own).Genres;
        asked.Add((own, tmdb.Like(id, cancel)));
        // One list for each genre, so all titles of that genre share it
        foreach (var kind in new[] { TitleKind.Movie, TitleKind.Series })
            foreach (var genre in genres.Select(g => Genres.Number(g, kind)).Where(g => g > 0).Distinct()) asked.Add((kind, tmdb.Discover(kind, $"&with_genres={genre}&sort_by=vote_count.desc", cancel)));
        await Task.WhenAll(asked.Select(a => a.Told)).ContinueWith(_ => { }, cancel, TaskContinuationOptions.None, TaskScheduler.Default);
        if (asked.All(a => !a.Told.IsCompletedSuccessfully)) await asked[0].Told;
        return await Cards(asked.Where(a => a.Told.IsCompletedSuccessfully).SelectMany(a => (a.Told.Result.Value.Results ?? []).Select(i => (Title: i.Known(a.Kind), Votes: i.VoteCount ?? 0)))
            .Where(x => x.Title?.Poster is not null && x.Title.Id != id).DistinctBy(x => x.Title!.Id).Select(x => (x.Title, x.Votes, Same: x.Title!.Genres.Intersect(genres).Count())).Where(x => x.Same > 0)
            .OrderByDescending(x => x.Same).ThenByDescending(x => x.Votes).Take(8).Select(x => x.Title!), who, cancel);
    }

    // ---------- One title ----------

    public async Task<TitleView> Title(string id, Caller who, CancellationToken cancel)
    {
        var (full, old) = await tmdb.About(id, cancel);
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
        var credits = full.AggregateCredits ?? full.Credits;
        var spoken = Languages.GetValueOrDefault(full.OriginalLanguage ?? "en") ?? "Its own language";
        return new(
            id, kind, full.Shown, full.Original, known.Overview, known.Year, Dates.Of(full.LastAirDate)?.Year, full.Released, full.Running, Titles.Minutes(full), known.Rating, known.Genres, spoken,
            [.. (kind is TitleKind.Movie ? full.Credits?.Crew ?? [] : full.CreatedBy ?? []).Where(p => p.Name is not null).DistinctBy(p => p.Id).Take(3).Select(p => new Credit(p.Id, p.Name!, null))],
            [.. (credits?.Cast ?? []).Where(p => p.Name is not null).Take(6).Select(p => new Credit(p.Id, p.Name!, p.Character ?? p.Roles?.FirstOrDefault()?.Character))],
            (full.Videos?.Results ?? []).OrderByDescending(v => v.Official).Select(v => v.Key).FirstOrDefault(k => k is not null && VideoKey().IsMatch(k)) is { } trailer ? $"https://www.youtube.com/watch?v={trailer}" : null,
            [.. seasons.Select(s => new SeasonView(s.SeasonNumber, s.EpisodeCount, Dates.Of(s.AirDate), Marks(full, s, here, open, now)))],
            full.NextEpisodeToAir is { } n && Dates.Of(n.AirDate) > Today ? new(n.SeasonNumber, n.EpisodeNumber, Name(n), Dates.Of(n.AirDate), n.Runtime, false, EpisodeMark.Soon) : null,
            Stand(held is { GoneAt: null } ? held : null, open, who), open is null ? null : Seen(open, who), Copy(files, open, spoken), who.RunsMovo ? [.. files.Select(f => new TitleFile(Disc.Shown(f.Path), f.Size, f.SetId, f.Episodes, f.Facts))] : null,
            held?.AddedAt, held?.GoneAt, owners, known.Poster is not null, old) { Frees = who.RunsMovo && files.Count > 0 ? await Frees(id, cancel) : null };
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

    public async Task<IReadOnlyList<EpisodeView>> Episodes(string id, int number, CancellationToken cancel)
    {
        var full = (await tmdb.About(id, cancel)).Value;
        var season = Titles.Seasons(full).FirstOrDefault(s => s.SeasonNumber == number) ?? throw Problem.Missing("This series has no such season.");
        var files = await library.Rows(id, cancel);
        await using var scope = scopes.CreateAsyncScope();
        var open = (await scope.ServiceProvider.GetRequiredService<IRequests>().Open([id], cancel)).GetValueOrDefault(id);
        var marks = Marks(full, season, [.. files.SelectMany(f => f.Episodes)], open, clock.GetUtcNow());
        var told = ((await tmdb.Season(id, number, cancel))?.Value.Episodes ?? []).DistinctBy(e => e.EpisodeNumber).ToDictionary(e => e.EpisodeNumber);
        return [.. marks.Select((mark, i) => told.GetValueOrDefault(i + 1) is { } e ? new EpisodeView(number, i + 1, Name(e), Dates.Of(e.AirDate), e.Runtime is > 0 ? e.Runtime : null, e.StillPath is not null, mark) : new(number, i + 1, $"Episode {i + 1}", null, null, false, mark))];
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

    // ---------- The library ----------

    public async Task<LibraryView> Held(TitleKind? kind, string? genre, bool gaps, string? sort, int skip, int take, Caller who, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var all = await db.Set<HeldTitle>().AsNoTracking().ToListAsync(cancel);
        var known = (await db.Set<Known>().AsNoTracking().Where(k => db.Set<HeldTitle>().Any(t => t.TitleId == k.Id)).ToListAsync(cancel)).ToDictionary(k => k.Id);
        var rows = all.Select(t => (Held: t, Known: known.GetValueOrDefault(t.TitleId) ?? new() { Id = t.TitleId, Kind = t.Kind, Name = t.Name })).ToList();
        var genres = rows.SelectMany(r => r.Known.Genres).Distinct().Order(StringComparer.Ordinal).ToList();
        var fit = rows.Where(r => (kind is null || r.Held.Kind == kind) && (genre is null || r.Known.Genres.Contains(genre)) && (!gaps || r.Held.EpisodesMissing > 0 || r.Held.GoneAt is not null));
        fit = sort switch
        {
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
        return new([.. page.Select(r => new LibraryTitle(Card(r.Known, stand[r.Held.TitleId]), r.Held.Resolution, r.Held.Size, r.Held.AddedAt, r.Held.EpisodesMissing, r.Held.GoneAt) { Seasons = [.. parts[r.Held.TitleId].SelectMany(e => e).Select(e => e.Season).Where(s => s > 0).Distinct().Order()] })], shown.Count, shown.Sum(r => r.Held.Size), genres)
        {
            Newest = rows.Where(r => r.Known.Poster is not null && r.Held.GoneAt is null).OrderByDescending(r => r.Held.AddedAt).ThenBy(r => r.Held.TitleId, StringComparer.Ordinal).FirstOrDefault().Known?.Id,
        };
    }

    static string SortName(string name) => Titles.Fold(name) is var n && n.StartsWith("the ", StringComparison.Ordinal) ? n[4..] : n;

    /// <summary>Two-letter codes as TMDB uses them, with their English names.</summary>
    public static readonly IReadOnlyDictionary<string, string> Languages = new Dictionary<string, string>
    {
        ["en"] = "English", ["hu"] = "Hungarian", ["de"] = "German", ["fr"] = "French", ["es"] = "Spanish", ["it"] = "Italian", ["ja"] = "Japanese", ["ko"] = "Korean", ["zh"] = "Chinese", ["cn"] = "Cantonese", ["pt"] = "Portuguese", ["nl"] = "Dutch",
        ["sv"] = "Swedish", ["da"] = "Danish", ["no"] = "Norwegian", ["fi"] = "Finnish", ["is"] = "Icelandic", ["pl"] = "Polish", ["cs"] = "Czech", ["sk"] = "Slovak", ["ro"] = "Romanian", ["ru"] = "Russian", ["uk"] = "Ukrainian", ["sr"] = "Serbian",
        ["hr"] = "Croatian", ["sl"] = "Slovenian", ["bg"] = "Bulgarian", ["el"] = "Greek", ["tr"] = "Turkish", ["ar"] = "Arabic", ["he"] = "Hebrew", ["fa"] = "Persian", ["hi"] = "Hindi", ["ta"] = "Tamil", ["te"] = "Telugu", ["th"] = "Thai", ["id"] = "Indonesian", ["vi"] = "Vietnamese",
    };
}
