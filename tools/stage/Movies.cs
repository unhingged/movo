using Movo;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Movo.Contracts;

namespace Staging;

/// <summary>A made-up TMDB that knows the prototype's titles and nothing else.</summary>
public sealed class Movies(TimeProvider clock)
{
    static readonly JsonSerializerOptions Snake = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };
    static readonly Dictionary<string, (int Movie, int Series)> Genres = new()
    {
        ["Family"] = (10751, 10751), ["Animation"] = (16, 16), ["Thriller"] = (53, 53), ["Action"] = (28, 10759), ["Musical"] = (10402, 0), ["Mystery"] = (9648, 9648), ["Sci-fi"] = (878, 10765), ["Adventure"] = (12, 0), ["Drama"] = (18, 18),
        ["Romance"] = (10749, 0), ["Comedy"] = (35, 35), ["Horror"] = (27, 0),
    };

    /// <summary>The order of Discover in the prototype.</summary>
    static readonly string[] Popular = ["shogun", "dune", "slow-horses", "the-bear", "everything-everywhere", "only-murders", "past-lives", "arrival", "interstellar", "paddington-2", "portrait-lady-fire", "palm-springs", "aftersun", "blade-runner-2049"];
    static readonly string[] People = [.. Worlds.Titles.SelectMany(t => t.Cast.Concat(Makers(t))).Distinct()];
    static readonly IReadOnlyList<Title> Known = [.. Popular.Select(Worlds.Title), .. Worlds.Titles.Where(t => !Popular.Contains(t.Id)), .. Worlds.Soon];

    public bool Down { get; set; }
    /// <summary>How long every answer takes, as over a slow line, and how many questions came so far.</summary>
    public int Slow { get; set; }
    public int Asked => asked;
    int asked;

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/t/p/{size}/{file}", (string file) => file.StartsWith("person-", StringComparison.Ordinal) ? Results.Bytes(Movo.Fakes.Outside.FakeTmdb.Portrait(file), "image/png") : File.Exists(Worlds.Picture(file)) ? Results.File(Worlds.Picture(file), file.EndsWith(".png", StringComparison.Ordinal) ? "image/png" : "image/jpeg") : Results.NotFound());
        var api = at.MapGroup("/3");
        api.AddEndpointFilter(async (c, next) => { Interlocked.Increment(ref asked); await Task.Delay(Slow); return await next(c); });
        api.AddEndpointFilter(async (c, next) => Down ? Results.StatusCode(503) : c.HttpContext.Request.Query["api_key"].ToString() is var key && (key.Contains("wrong") || key.StartsWith("0000", StringComparison.Ordinal)) || c.HttpContext.Request.Headers.Authorization.ToString().Contains("wrong") ? Results.Json(new { StatusCode = 7, StatusMessage = "Invalid API key." }, Snake, statusCode: 401) : await next(c));
        api.MapGet("/authentication", () => Say(new { Success = true }));
        api.MapGet("/trending/all/week", () => Page(Popular.Select(p => Card(Worlds.Title(p), true)), 1));
        api.MapGet("/{kind:regex(^(movie|tv)$)}/popular", (string kind) => Page(Some(kind).Where(t => t.Out is null).Select(t => Card(t)), 1));
        api.MapGet("/discover/{kind:regex(^(movie|tv)$)}", (string kind, HttpContext c, int? page) => Page(Filter(Some(kind), c.Request.Query).Select(t => Card(t)), page ?? 1));
        api.MapGet("/search/{kind:regex(^(movie|tv|multi|person)$)}", (string kind, string query, int? year, int? first_air_date_year, int? page) =>
        {
            var words = Fold(query);
            bool Fits(string name) => Fold(name) is var parts && words.All(w => parts.Any(p => p.StartsWith(w, StringComparison.Ordinal)));
            var titles = Some(kind).Where(t => kind != "person" && (Fits(t.Name) || t.Also.Any(Fits)) && ((year ?? first_air_date_year) is not { } y || t.Year == y)).Select(t => Card(t, kind == "multi"));
            return Page(kind is "multi" or "person" ? titles.Concat(People.Where(Fits).Select(p => new { Id = PersonId(p), MediaType = "person", Name = p, ProfilePath = Face(p), KnownFor = Of(p).Take(3).Select(t => Card(t, true)) })) : titles, page ?? 1);
        });
        api.MapGet("/{kind:regex(^(movie|tv)$)}/{id:int}", (string kind, int id) => Find(kind, id) is { } t ? Say(Whole(t)) : None);
        api.MapGet("/{kind:regex(^(movie|tv)$)}/{id:int}/recommendations", (string kind, int id) => Find(kind, id) is { } t ? Page(Some(kind).Where(o => o != t && o.Out is null && o.Genres.Intersect(t.Genres).Any()).OrderByDescending(o => o.Genres.Intersect(t.Genres).Count()).Select(o => Card(o)), 1) : None);
        api.MapGet("/tv/{id:int}/season/{n:int}", (int id, int n) => Find("tv", id) is { } t && n > 0 && n <= t.Seasons.Count ? Say(new { SeasonNumber = n, Episodes = t.Seasons[n - 1].Select((_, i) => Episode(t, n, i + 1)) }) : None);
        api.MapGet("/person/{id:int}", (int id) => People.FirstOrDefault(p => PersonId(p) == id) is { } p ? Say(new { Id = id, Name = p, ProfilePath = Face(p), CombinedCredits = new { Cast = Of(p).Where(t => !Makers(t).Contains(p)).Select(t => Card(t, true)), Crew = Of(p).Where(t => Makers(t).Contains(p)).Select(t => Card(t, true)) } }) : None);
        api.MapGet("/find/{number}", (string number) => { var hit = Known.Where(t => t.Imdb == number).ToList(); return Say(new { MovieResults = hit.Where(t => t.Kind is TitleKind.Movie).Select(t => Card(t)), TvResults = hit.Where(t => t.Kind is TitleKind.Series).Select(t => Card(t)) }); });
        // The other films of a collection aren't in the prototype. Only how many there are, and which one this is
        api.MapGet("/collection/{id:int}", (int id) => Known.FirstOrDefault(t => t.Kind is TitleKind.Movie && t.Number == id - 700_000) is { Facts: { } f } t && f["set"] is JsonArray set
            ? Say(new { Id = id, Name = $"{(string)set[0]!} Collection", Parts = Enumerable.Range(1, (int)set[2]!).Select(n => n == (int)set[1]! ? Card(t) : new { Id = id * 10 + n, Title = $"Part {n}", ReleaseDate = $"{t.Year + (n - (int)set[1]!) * 2}-05-01" }) }) : None);
        api.MapGet("/watch/providers/{kind}", () => Say(new { Results = Worlds.Services.Select((s, i) => new { ProviderId = Service(s), ProviderName = s, DisplayPriority = i }) }));
    }

    static IResult Say(object o) => Results.Json(o, Snake);
    static IResult None => Results.Json(new { StatusCode = 34, StatusMessage = "The resource you requested could not be found." }, Snake, statusCode: 404);
    static IEnumerable<Title> Some(string kind) => Known.Where(t => kind == "multi" || t.Kind is TitleKind.Movie == (kind == "movie"));
    static Title? Find(string kind, int id) => Some(kind).FirstOrDefault(t => t.Number == id);
    static IEnumerable<Title> Of(string person) => Known.Where(t => Makers(t).Contains(person) || t.Cast.Contains(person));
    /// <summary>Some films have two directors.</summary>
    static string[] Makers(Title t) => t.By.Split(", ");
    static int PersonId(string name) => 5000 + Array.IndexOf(People, name);
    /// <summary>The names in the prototype are real, so the pictures are drawn and nobody's. Every fourth has none.</summary>
    static string? Face(string name) => PersonId(name) % 4 == 3 ? null : $"/person-{PersonId(name)}.png";
    static int Genre(string name, TitleKind kind) => Genres[name] is var g && kind is TitleKind.Movie ? g.Movie : g.Series;

    static string[] Fold(string s) => new string([.. s.ToLowerInvariant().Normalize(NormalizationForm.FormD).Where(c => CharUnicodeInfo.GetUnicodeCategory(c) is not UnicodeCategory.NonSpacingMark && c is not ('\'' or '’')).Select(c => char.IsLetterOrDigit(c) ? c : ' ')]).Split(' ', StringSplitOptions.RemoveEmptyEntries);

    static IResult Page(IEnumerable<object> all, int page)
    {
        var l = all.ToList();
        return Say(new { Page = page, TotalPages = (l.Count + 19) / 20, TotalResults = l.Count, Results = l.Skip((page - 1) * 20).Take(20) });
    }

    static IEnumerable<Title> Filter(IEnumerable<Title> all, IQueryCollection q)
    {
        if (int.TryParse(q["with_genres"], out var g)) all = all.Where(t => t.Genres.Any(n => Genre(n, t.Kind) == g));
        if (int.TryParse(q["primary_release_year"], out var y) || int.TryParse(q["first_air_date_year"], out y)) all = all.Where(t => t.Year == y);
        if (double.TryParse(q["vote_average.gte"], CultureInfo.InvariantCulture, out var r)) all = all.Where(t => t.Rating >= r);
        if (q["with_original_language"].ToString() is { Length: > 0 } l) all = all.Where(t => t.LanguageCode == l);
        // Only the row of what is coming soon asks for days. Everything else is about what is out
        all = q.ContainsKey("release_date.gte") ? all.Where(t => string.CompareOrdinal(t.Out, q["release_date.gte"]) >= 0 && string.CompareOrdinal(t.Out, q["release_date.lte"]) <= 0) : all.Where(t => t.Out is null);
        if ((q["primary_release_date.gte"].ToString() + q["first_air_date.gte"]) is { Length: > 0 } first) all = all.Where(t => string.CompareOrdinal(Out(t), first) >= 0);
        if ((q["primary_release_date.lte"].ToString() + q["first_air_date.lte"]) is { Length: > 0 } last) all = all.Where(t => string.CompareOrdinal(Out(t), last) <= 0);
        if (int.TryParse(q["with_watch_providers"], out var on)) all = all.Where(t => t.On.Any(s => Service(s) == on));
        return q["sort_by"] == "vote_average.desc" ? all.OrderByDescending(t => t.Rating) : all;
    }

    static int Service(string name) => 11 + Worlds.Services.ToList().IndexOf(name);

    static string Out(Title t) => t.Out ?? (t.Seasons.Count > 0 ? t.Seasons[0][0].Date : $"{t.Year}-06-01");

    /// <summary>The prototype has a wide picture and the lettering for a few titles.</summary>
    static string? Extra(string file) => File.Exists(Worlds.Picture(file)) ? $"/{file}" : null;

    static object Card(Title t, bool mixed = false) => new Dictionary<string, object?>
    {
        ["id"] = t.Number, [t.Kind is TitleKind.Movie ? "title" : "name"] = t.Name, [t.Kind is TitleKind.Movie ? "original_title" : "original_name"] = t.Name, ["original_language"] = t.LanguageCode, ["overview"] = t.Text, [t.Kind is TitleKind.Movie ? "release_date" : "first_air_date"] = Out(t),
        ["vote_average"] = t.Rating, ["vote_count"] = t.Out is not null ? 0 : 9000 - 100 * Worlds.Titles.ToList().IndexOf(t), ["popularity"] = 900 - 10 * Known.ToList().IndexOf(t), ["genre_ids"] = t.Genres.Select(g => Genre(g, t.Kind)).Where(g => g > 0), ["poster_path"] = $"/{t.Id}.jpg", ["backdrop_path"] = Extra($"{t.Id}-wide.jpg"), ["adult"] = false,
        ["media_type"] = mixed ? t.Kind is TitleKind.Movie ? "movie" : "tv" : null,
    };

    static object Episode(Title t, int season, int n)
    {
        var e = t.Seasons[season - 1][n - 1];
        return new { SeasonNumber = season, EpisodeNumber = n, e.Name, AirDate = e.Date, Runtime = e.Minutes, Overview = "", StillPath = e.HasStill ? $"/{t.Id}-{season}-{n}.jpg" : null };
    }

    object Whole(Title t)
    {
        var whole = (Dictionary<string, object?>)Card(t);
        whole["genres"] = t.Genres.Where(g => Genre(g, t.Kind) > 0).Select(g => new { Id = Genre(g, t.Kind), Name = g });
        var f = t.Facts;
        // Not a key of YouTube's. The tests put their own page in the place of the player
        whole["videos"] = new { Results = (t.Trailer ? new[] { "a", "b" } : []).Select(n => new { Site = "YouTube", Type = "Trailer", Key = $"stage-{t.Number}{n}", Official = n == "a", Name = "Official Trailer", Iso_639_1 = "en" }) };
        if (f.Text("own") is { } own) whole[t.Kind is TitleKind.Movie ? "original_title" : "original_name"] = own;
        whole["production_countries"] = (f.Text("country")?.Split(", ") ?? []).Select(c => new { Name = c });
        whole["production_companies"] = new[] { f.Text("made") }.OfType<string>().Select(n => new { Name = n });
        if (f.Text("on") is { } net) whole["networks"] = new[] { new { Name = net } };
        if (f.Number("age") is { } age) whole[t.Kind is TitleKind.Movie ? "release_dates" : "content_ratings"] = new { Results = new[] { new { Iso_3166_1 = "HU", Rating = age > 0 ? $"{age}" : "KN", ReleaseDates = new[] { new { Certification = age > 0 ? $"{age}" : "KN", Type = 3 } } } } };
        if (f?["set"] is JsonArray set) whole["belongs_to_collection"] = new { Id = 700_000 + t.Number, Name = $"{(string)set[0]!} Collection" };
        whole["watch/providers"] = new { Results = new Dictionary<string, object> { ["HU"] = new { Flatrate = t.On.Select((s, i) => new { ProviderId = Service(s), ProviderName = s, DisplayPriority = i }) } } };
        whole["external_ids"] = new { ImdbId = t.Imdb, TvdbId = t.Kind is TitleKind.Movie ? (int?)null : t.Number };
        whole["alternative_titles"] = new { Titles = Array.Empty<object>() };
        whole["translations"] = new { Translations = t.Also.Select(n => new { Data = t.Kind is TitleKind.Movie ? (object)new { Title = n } : new { Name = n } }) };
        whole["images"] = new { Logos = new[] { Extra($"{t.Id}-logo.png") }.OfType<string>().Select(l => new { FilePath = l, Iso_639_1 = "en", Width = 1100, Height = 360, VoteAverage = 5, VoteCount = 4 }) };
        var cast = t.Cast.Select((n, i) => new { Id = PersonId(n), Name = n, Order = i, ProfilePath = Face(n), Roles = new[] { new { Character = "" } } });
        if (t.Kind is TitleKind.Movie)
        {
            whole["runtime"] = t.Minutes;
            whole["status"] = t.Out is null ? "Released" : "Post Production";
            whole["credits"] = new { Cast = cast, Crew = Makers(t).Select(m => new { Id = PersonId(m), Name = m, Job = "Director", ProfilePath = Face(m) }) };
            return whole;
        }

        var today = clock.GetUtcNow().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var all = t.Seasons.SelectMany((s, i) => s.Select((e, n) => (Season: i + 1, Number: n + 1, e.Date))).ToList();
        // "To Be Determined" is Bluey, and nobody can follow that one in the prototype
        whole["status"] = t.Status == "Running" ? "Returning Series" : "Ended";
        whole["seasons"] = t.Seasons.Select((s, i) => new { SeasonNumber = i + 1, EpisodeCount = s.Count, AirDate = s[0].Date, Name = $"Season {i + 1}" });
        whole["created_by"] = Makers(t).Select(m => new { Id = PersonId(m), Name = m, ProfilePath = Face(m) });
        whole["last_air_date"] = all.Last(e => string.CompareOrdinal(e.Date, today) <= 0).Date;
        whole["last_episode_to_air"] = all.Last(e => string.CompareOrdinal(e.Date, today) <= 0) is var last ? Episode(t, last.Season, last.Number) : null;
        whole["next_episode_to_air"] = all.FirstOrDefault(e => string.CompareOrdinal(e.Date, today) > 0) is { Season: > 0 } next ? Episode(t, next.Season, next.Number) : null;
        whole["aggregate_credits"] = new { Cast = cast };
        return whole;
    }
}
