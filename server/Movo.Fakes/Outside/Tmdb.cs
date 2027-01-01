using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes.Outside;

/// <summary>
/// A movie database where every title and person is invented. Any key works, except one with "wrong" in it.
/// /tmdb/switch?down=true makes it stop answering, ?refuses=true makes it refuse every key.
/// </summary>
public sealed class FakeTmdb : IOutside
{
    public string Name => "tmdb";
    public bool Down { get; set; }
    /// <summary>So many of the most popular titles have had their week.</summary>
    public int Over { get; set; }
    public bool Refuses { get; set; }
    /// <summary>Runs before each answer, with the question. A test can hold one back with it.</summary>
    public Func<string, Task> Before { get; set; } = _ => Task.CompletedTask;
    /// <summary>Only the last word may be unfinished. Nobody has told how the real one does it, so the search has to work both ways.</summary>
    public bool WholeWords { get; set; }
    /// <summary>How many of the next questions get "too many requests".</summary>
    public int Busy;
    /// <summary>What it was asked, without the key.</summary>
    public ConcurrentQueue<string> Asked { get; } = new();
    /// <summary>The pictures it was asked for, each with its size.</summary>
    public ConcurrentQueue<string> Pictures { get; } = new();

    static readonly JsonSerializerOptions Snake = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower, DictionaryKeyPolicy = null };
    static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);

    public sealed record Season(int Number, int Episodes, DateOnly Starts, int Apart = 7);

    public sealed record Title(int Id, bool Movie, string Name, string Original, string Lang, DateOnly Date, int Minutes, int[] Genres, double Rating, int Votes, string[] Others, string By, string[] Cast, string Overview)
    {
        public IReadOnlyList<Season> Seasons { get; init; } = [];
        public bool Running { get; init; }
        public bool NoPoster { get; init; }
        public double Popularity => Math.Round(Votes / 40.0 + (Id * 37 % 100), 1);
        public string Imdb => $"tt{9_000_000 + Id}";
        public int Tvdb => 800_000 + Id;
    }

    // id | name | date or year | minutes | genres | rating | votes | language | original | other names | by | cast | overview
    const string Movies = """
        101|The Quiet Harbor|2021-09-03|118|18,9648|7.8|6200|en|||Ines Marlow|Theo Brandt,Mira Colson,Dale Okafor|A harbor master finds a ship in the fog that nobody has reported missing. Its lights are on, and its table is set for dinner.
        102|The Quiet Harbor|1994-05-13|96|18|6.4|900|en|||Walter Finch|June Harrow,Peter Lisk|Two brothers come home to sell their father's boat, and neither of them wants to be the one who says yes.
        103|Glass Orchard|2023-03-17|131|18,10749|8.1|8900|en||Üvegkert|Lena Voss|Mira Colson,Jonas Ekdahl|A botanist grows trees that ring in the wind. Then somebody starts to record what they say.
        104|Glass Orchard|2008|11|18|5.1|3|en|||A. Student|Nobody Known|A short film.
        105|Station 2049|2017-10-06|142|878,53|7.9|15400|en||Állomás 2049|Marek Dolan|Aiko Tan,Theo Brandt,Rosa Lind|The last crew of a station at the edge of the solar system gets a message from itself.
        106|2061|2019-02-08|109|878|6.9|2300|en|||Rosa Lind|Dale Okafor,Aiko Tan|One year, told by nine people who will not live to see it.
        107|House of Stone|2020-01-30|124|18,53|8.3|11200|hu|Kőház|Kőház,Stone House|Bálint Sárosi|Réka Vadas,Gergő Hollós|A family moves into the house that their grandfather built, and finds a room that is on no plan.
        108|Garden of Rain|2004-07-17|115|16,14,10751|8.5|14100|ja|雨の庭|Ame no Niwa,Az eső kertje|Haru Minase|Yui Kanda,Ren Asahi|A girl who is afraid of storms has to look after the garden where the rain is grown.
        109|The Long Table|2022-11-25|108|35,18|7.2|4100|en||A hosszú asztal|Dale Okafor|June Harrow,Mira Colson,Sam Ito|Eleven people who don't like each other cook one dinner together.
        110|Paper Lions|2015-04-10|101|28,80|7.0|5200|en||Papíroroszlánok|Marek Dolan|Theo Brandt,Ana Reyes|A forger who can't hurt a fly has to pretend to be the most dangerous person in town.
        111|Northern Line|2018-08-24|97|53|6.7|1800|en|||Ines Marlow|Rosa Lind,Peter Lisk|The last train of the night doesn't stop where it should.
        112|Bright Water|2016-06-17|94|99|7.6|1500|en|||Sam Ito|Sam Ito|A year on a river, from the ice to the first storm of autumn.
        113|Mr. Pennywhistle|2017-12-01|103|10751,35|7.7|7300|en||Pennywhistle úr|Lena Voss|Dale Okafor,June Harrow|A clockmaker's bear goes looking for the person who wound him up.
        114|Mr. Pennywhistle 2|2020-12-04|105|10751,35|7.5|4800|en||Pennywhistle úr 2.|Lena Voss|Dale Okafor,June Harrow,Aiko Tan|The bear is back, and so is the clock.
        115|Desert Kings|2021-10-22|155|878,12|8.0|13200|en||Sivatagi királyok|Marek Dolan|Aiko Tan,Theo Brandt,Ana Reyes|A young heir is sent to a planet without rain, and learns whose it is.
        116|Desert Kings: Part Two|2024-03-01|166|878,12|8.4|9900|en||Sivatagi királyok: Második rész|Marek Dolan|Aiko Tan,Theo Brandt,Rosa Lind|The desert has chosen. Now the heir has to.
        117|Letters to Nobody|2019-05-22|122|18,10749|8.2|3900|fr|Lettres à personne|Levelek senkinek|Élise Garnier|Camille Roux,Inès Delorme|A painter is asked to paint somebody who must not know about it.
        118|Amandine|2001-04-25|122|35,10749|8.0|10100|fr|Amandine Poulin||Élise Garnier|Camille Roux,Mathis Leroy|A shy waitress decides to put right what goes wrong for others.
        119|Second Sunday|2020-07-10|90|35,14,10749|7.4|4400|en||Második vasárnap|Sam Ito|Ana Reyes,Jonas Ekdahl|Two guests at a wedding wake up on the same day, again and again.
        120|After the Heat|2022-10-21|102|18|7.6|2900|en|||Ines Marlow|Mira Colson,Dale Okafor|A holiday with a father, watched again twenty years later.
        121|Everything Twice|2022-03-25|139|28,12,878|7.8|7100|en||Mindent kétszer|Rosa Lind|Aiko Tan,Sam Ito,June Harrow|A launderette owner finds out that she has done all of this before, and better.
        122|The Visitor's Tongue|2016-11-11|116|18,878|7.6|16800|en||A vendég nyelve|Walter Finch|Rosa Lind,Peter Lisk|A linguist has to ask something enormous what it wants.
        123|Beyond the Meridian|2014-11-07|169|12,18,878|8.4|19900|en||Túl a meridiánon|Walter Finch|Theo Brandt,Ana Reyes|A pilot leaves a dying farm to look for another world, and promises to be back.
        124|Kitchen Fire|2023-09-01|98|80,53|6.8|1200|en|||Ana Reyes|Peter Lisk,Rosa Lind|A robbery in a restaurant goes wrong when the guests keep ordering.
        125|The Lantern Thief|2023-12-15|112|16,10751,14|7.9|3300|en||A lámpástolvaj|Haru Minase|Yui Kanda,Sam Ito|Somebody steals the light from a small town, one lamp at a time.
        126|Cold Harvest|2012-10-26|107|27|6.1|2100|en|||Peter Lisk|June Harrow,Jonas Ekdahl|The scarecrows are the only ones who stay for winter.
        127|Salt Road|1978-06-30|128|37,12|7.5|1700|en|||Walter Finch|Peter Lisk|Three riders bring salt across a border that moved overnight.
        128|Seven Winters|2011-02-04|134|18,10752|7.7|2600|de|Sieben Winter|Hét tél|Jonas Ekdahl|Lotte Brandner,Emil Haas|A nurse keeps a list of everybody who comes through her door.
        129|Moth Season|2024-08-16|99|27,9648|6.6|1400|en|||Lena Voss|Ana Reyes,Mira Colson|Every seven years they come back to the lamp on the hill.
        130|Untitled Lake Film|2025-01-17|88|18|0|0|en|||Ines Marlow|Dale Okafor|There is not much to say about this one yet.
        """;

    const string SeriesList = """
        201|Low Tide|2022-04-01|52|18,53|8.2|4100|en||Apály|Ines Marlow|Peter Lisk,Rosa Lind,Dale Okafor|The spies who made mistakes are sent to one office at the end of a pier. Then the water goes out and doesn't come back.
        202|The Cut|2022-02-18|50|18,9648,10765|8.4|6800|en||A vágás|Sam Ito|Jonas Ekdahl,Mira Colson|At work nobody remembers home. At home nobody remembers work. Then somebody leaves a note.
        203|Corner Kitchen|2022-06-23|31|18,35|8.3|5200|en||A sarki konyha|Ana Reyes|Theo Brandt,Aiko Tan|A cook from a famous restaurant comes home to run a sandwich shop.
        204|Night Shift|1999-01-11|44|18|6.9|300|en|||Walter Finch|June Harrow|One hospital, after dark.
        205|Night Shift|2020-01-10|46|80,18|7.4|1900|en||Éjszakai műszak|Rosa Lind|Aiko Tan,Peter Lisk|A police station where only the odd cases come in, and only at night.
        206|Sky Courier|2016-04-03|24|16,10759,10765|8.1|3700|ja|空の配達人|Sora no Haitatsunin|Haru Minase|Yui Kanda,Ren Asahi|A girl brings the post to islands that float.
        207|Harbor Court|2005-09-27|43|80,18|7.5|2800|en||Kikötői bíróság|Marek Dolan|Mira Colson,Sam Ito|A small court with large cases.
        208|The Late Table|2023-01-09|45|10767|6.8|150|en|||Dale Okafor|Dale Okafor|Guests, soup and questions, every weekday.
        209|The Extras|2009-07-21|28|35|7.3|640|en|||June Harrow|June Harrow,Sam Ito|They are in every film, and nobody knows their names.
        210|Two Rivers|2018-03-02|58|18,10768|7.9|2200|de|Zwei Flüsse|Két folyó|Jonas Ekdahl|Lotte Brandner,Emil Haas|One town, two countries, and a bridge that is closed at ten.
        211|Building Four|2021-08-31|34|35,80,9648|8.0|3100|en||Négyes épület|Sam Ito|June Harrow,Theo Brandt,Ana Reyes|Three neighbors make a podcast about a murder in their own stairwell.
        212|Lord of Tides|2024-02-27|59|18,10768|8.6|2700|ja|潮の将軍|Az árapály ura|Haru Minase|Ren Asahi,Yui Kanda|A pilot is washed ashore in a country that is about to choose its ruler.
        213|Small Planets|2017-10-10|52|99|8.7|1100|en||Kis bolygók|Sam Ito|Sam Ito|Eight worlds that would fit in a garden.
        """;

    static readonly Title[] All = [.. Movies.Split('\n').Select(l => Read(l, true)), .. SeriesList.Split('\n').Select(l => Read(l, false)), Soon(131, "The Winter Clock", 24), Soon(132, "Orbit of Two", 60), Soon(133, "A Field of Doors", 95)];
    /// <summary>For the other made-up services that know the same titles.</summary>
    public static IReadOnlyList<Title> Titles => All;
    /// <summary>They write, film, cut, pay and make the music. The last one makes the coffee, and nobody reads about that.</summary>
    static readonly string[] Crew = ["Ilse Moor", "Tomas Wren", "Noor Halabi", "Greta Sund", "Osei Mensah", "Pia Lindqvist", "Marta Quill", "Ivo Brandl", "Hana Sorel", "Caspar Dow", "Bea Coffey"];
    /// <summary>So many play in Station 2049, and more than anybody keeps.</summary>
    static readonly string[] Extras = [.. from first in new[] { "Ada", "Bruno", "Carla", "Dov", "Edda", "Femi", "Gita", "Hugo" } from last in new[] { "Alder", "Birch", "Cedar", "Dogwood", "Elder", "Fir", "Ginkgo", "Hazel", "Ivy" } select $"{first} {last}"];
    static readonly string[] People = [.. All.SelectMany(t => t.Cast.Prepend(t.By)).Concat(Crew).Concat(Extras).Distinct()];

    static Title Soon(int id, string name, int days) => new(id, true, name, name, "en", Today.AddDays(days), 110, [18, 14], 0, 0, [], "Lena Voss", ["Mira Colson", "Aiko Tan"], "It isn't out yet, and already people talk about it.");

    static Title Read(string line, bool movie)
    {
        var p = line.Trim().Split('|');
        var date = p[2].Length == 4 ? new DateOnly(int.Parse(p[2], CultureInfo.InvariantCulture), 6, 1) : DateOnly.ParseExact(p[2], "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var id = int.Parse(p[0], CultureInfo.InvariantCulture);
        var t = new Title(id, movie, p[1], p[8].Length > 0 ? p[8] : p[1], p[7], date, int.Parse(p[3], CultureInfo.InvariantCulture), [.. p[4].Split(',').Select(int.Parse)], double.Parse(p[5], CultureInfo.InvariantCulture), int.Parse(p[6], CultureInfo.InvariantCulture),
            p[9].Split(',', StringSplitOptions.RemoveEmptyEntries), p[10], p[11].Split(','), p[12]) { NoPoster = id == 130 };
        IReadOnlyList<Season> Yearly(params int[] episodes) => [.. episodes.Select((n, i) => new Season(i + 1, n, date.AddYears(i)))];
        return movie ? t : t with
        {
            Running = id is 201 or 202 or 205 or 208,
            Seasons = id switch
            {
                // The fourth season is running now: two episodes are still to come
                201 => [new(0, 3, date.AddDays(100)), .. Yearly(6, 6, 6), new(4, 8, Today.AddDays(-38))],
                202 => Yearly(9, 10), 203 => Yearly(8, 10, 10), 204 => Yearly(13, 13), 205 => Yearly(10, 10, 8, 8, 10, 6), 206 => Yearly(12, 12, 13), 207 => Yearly(24, 24, 22, 24, 23),
                208 => [new(1, 200, date, 1)], 209 => Yearly(6, 6), 210 => Yearly(8, 8), 211 => Yearly(10, 10, 10, 10), 212 => Yearly(10), _ => Yearly(8),
            },
        };
    }

    // ---------- Answers ----------

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/switch", (bool? down, bool? refuses) => { (Down, Refuses) = (down ?? Down, refuses ?? Refuses); return $"down: {Down}, refuses: {Refuses}"; });
        // Movie 102 has a wide picture that is larger than movo takes
        at.MapGet("/t/p/{size}/{file}", (string size, string file) => { Pictures.Enqueue($"{size}/{file}"); return Down ? Results.StatusCode(503) : (size, file) is ("original", "b-102.png") ? Results.Bytes(new byte[7_000_000], "image/png") : Paint(file, size == "original") is { } png ? Results.Bytes(png, "image/png") : Results.NotFound(); });
        var api = at.MapGroup("/3");
        api.AddEndpointFilter(async (c, next) =>
        {
            var http = c.HttpContext;
            if (Down) return Results.StatusCode(503);
            if (Interlocked.Decrement(ref Busy) >= 0) { http.Response.Headers.RetryAfter = "1"; return Results.Json(new { StatusCode = 25, StatusMessage = "Too many requests." }, Snake, statusCode: 429); }
            var key = http.Request.Headers.Authorization.ToString() is { Length: > 7 } bearer ? bearer[7..] : http.Request.Query["api_key"].ToString();
            Asked.Enqueue($"{http.Request.Path.Value!.Split("/3/")[^1]}?{string.Join('&', http.Request.Query.Where(q => q.Key != "api_key").Select(q => $"{q.Key}={q.Value}"))}");
            await Before(http.Request.Path.Value!.Split("/3/")[^1]);
            return Refuses || key.Length == 0 || key.Contains("wrong") ? Results.Json(new { StatusCode = 7, StatusMessage = "Invalid API key.", Success = false }, Snake, statusCode: 401) : await next(c);
        });
        api.MapGet("/authentication", () => Say(new { Success = true, StatusCode = 1, StatusMessage = "Success." }));
        api.MapGet("/trending/all/week", (int? page) => Page(All.Where(t => t.Date <= Today && t.Votes > 1000).OrderByDescending(t => t.Date).Skip(Over).Select(t => Card(t, true)), page ?? 1));
        api.MapGet("/{kind:regex(^(movie|tv)$)}/popular", (string kind, int? page) => Page(Some(kind).Where(t => t.Votes > 500).OrderByDescending(t => t.Popularity).Select(t => Card(t)), page ?? 1));
        api.MapGet("/discover/{kind:regex(^(movie|tv)$)}", (string kind, HttpContext c, int? page) => Page(Filter(Some(kind), c.Request.Query).OrderByDescending(t => c.Request.Query["sort_by"] == "vote_average.desc" ? t.Rating : t.Popularity).Select(t => Card(t)), page ?? 1));
        api.MapGet("/search/{kind:regex(^(movie|tv|multi|person)$)}", (string kind, string query, int? year, int? first_air_date_year, int? page) =>
        {
            var words = Fold(query);
            bool Fits(string name) => Fold(name) is var parts && words.Select((w, i) => WholeWords && i < words.Length - 1 ? parts.Contains(w) : parts.Any(x => x.StartsWith(w, StringComparison.Ordinal))).All(x => x);
            var hits = kind == "person" ? [] : Some(kind).Where(t => t.Others.Append(t.Name).Append(t.Original).Any(Fits));
            if ((year ?? first_air_date_year) is { } y) hits = hits.Where(t => t.Date.Year == y);
            var titles = hits.OrderByDescending(t => t.Votes).Select(t => Card(t, kind == "multi"));
            return Page(kind is "multi" or "person" ? titles.Concat(People.Where(Fits).Select(p => new { Id = PersonId(p), MediaType = "person", Name = p, ProfilePath = Face(p), KnownFor = Of(p).Take(3).Select(t => Card(t, true)) })) : titles, page ?? 1);
        });
        api.MapGet("/{kind:regex(^(movie|tv)$)}/{id:int}", (string kind, int id, string? include_image_language, string? include_video_language) => Find(kind, id) is { } t ? Say(Whole(t, include_image_language, include_video_language)) : None);
        api.MapGet("/{kind:regex(^(movie|tv)$)}/{id:int}/recommendations", (string kind, int id) => Find(kind, id) is { } t ? Page(Some(kind).Where(o => o != t && o.Votes > 100 && o.Genres.Intersect(t.Genres).Any()).OrderByDescending(o => o.Genres.Intersect(t.Genres).Count()).Select(o => Card(o)), 1) : None);
        api.MapGet("/collection/{id:int}", (int id) => Collections.FirstOrDefault(c => c.Id == id) is { Id: > 0 } c ? Say(new { c.Id, c.Name, Parts = All.Where(t => t.Movie && c.Films.Contains(t.Id)).OrderByDescending(t => t.Date).Select(t => Card(t)).Prepend(new Dictionary<string, object?> { ["id"] = 9000 + c.Id, ["title"] = "One More Time", ["release_date"] = "", ["overview"] = "" }) }) : None);
        api.MapGet("/tv/{id:int}/season/{n:int}", (int id, int n) => Find("tv", id) is { } t && t.Seasons.FirstOrDefault(s => s.Number == n) is { } s ? Say(new { SeasonNumber = n, Episodes = Enumerable.Range(1, s.Episodes).Select(e => Episode(t, s, e)) }) : None);
        api.MapGet("/person/{id:int}", (int id, string? language) => People.FirstOrDefault(p => PersonId(p) == id) is { } p ? Say(new { Id = id, Name = p, ProfilePath = Face(p), KnownForDepartment = Known(p), CombinedCredits = Made(p), Biography = Life(p, (language ?? "en")[..2]) ?? "" }) : None);
        api.MapGet("/find/{number}", (string number, string external_source) =>
        {
            var found = All.Where(t => external_source == "imdb_id" ? t.Imdb == number : t.Tvdb.ToString(CultureInfo.InvariantCulture) == number).ToList();
            return Say(new { MovieResults = found.Where(t => t.Movie).Select(t => Card(t)), TvResults = found.Where(t => !t.Movie).Select(t => Card(t)) });
        });
        api.MapGet("/watch/providers/{kind}", () => Say(new { Results = Services.Select((n, i) => new { ProviderId = 11 + i, ProviderName = n, DisplayPriority = i }) }));
    }

    static readonly string[] Services = ["Lantern", "Popcorn Plus", "Home Cinema Club", "Reel One"];

    static IResult Say(object o) => Results.Json(o, Snake);
    static IResult None => Results.Json(new { StatusCode = 34, StatusMessage = "The resource you requested could not be found." }, Snake, statusCode: 404);
    static IEnumerable<Title> Some(string kind) => All.Where(t => kind == "multi" || t.Movie == (kind == "movie"));
    static Title? Find(string kind, int id) => Some(kind).FirstOrDefault(t => t.Id == id);
    static IEnumerable<Title> Of(string person) => All.Where(t => t.By == person || t.Cast.Contains(person));
    static int PersonId(string name) => 5000 + Array.IndexOf(People, name);

    // ---------- People ----------

    static readonly string[] Parts = ["Mara Voss", "Captain Ito", "The Stranger", "Old Fenn", "Dr. Amsel", "Juno", "Mr. Pike", "The Voice on the Radio", "Tilda", "A Guard"];

    /// <summary>Everybody has a picture, except every fourth.</summary>
    static string? Face(string name) => PersonId(name) % 4 == 3 ? null : $"/f-{PersonId(name)}.png";

    /// <summary>Who plays what. In Bright Water and The Late Table the maker plays, and in Building Four too, which the list above doesn't say. In a series somebody can be two people: the second one is in more episodes.</summary>
    static IEnumerable<(string Name, string Part, string? Also)> Plays(Title t) =>
        t.Cast.Concat(t.Id == 211 ? [t.By] : []).Concat(t.Id == 105 ? Extras : []).Select((n, i) => (n, t.Id is 112 or 208 ? "Self" : Parts[(t.Id * 3 + i) % Parts.Length], !t.Movie && i == 1 ? "Somebody at the Door" : null));

    /// <summary>Who did what, and in a series in how many episodes. The jobs are TMDB's own words.</summary>
    static IEnumerable<(string Name, string Job, int Often)> Did(Title t)
    {
        string One(int n) => Crew[(t.Id + n) % (Crew.Length - 1)];
        if (t.Movie) yield return (t.By, "Director", 1);
        else for (var n = 0; n < 12; n++) yield return (n == 0 ? t.By : Extras[(t.Id + n) % Extras.Length], "Director", n == 3 ? 9 : 1);
        if (t.Id % 2 == 0) yield return (t.By, "Screenplay", 1);
        else foreach (var job in new[] { "Writer", "Screenplay", "Story" }) yield return (One(0), job, 2);
        yield return (One(1), "Original Music Composer", 8);
        yield return (One(2), "Director of Photography", 6);
        yield return (One(3), "Editor", 6);
        yield return (One(4), "Producer", 8);
        yield return (One(5), "Executive Producer", 8);
        yield return (Crew[^1], "Craft Service", 8);
    }

    static string Known(string name) => All.Any(t => t.By == name) ? "Directing" : Crew.Contains(name) ? "Crew" : "Acting";

    /// <summary>A few lines about somebody, in the language of the question. Most have none, and one has them only in Hungarian. Not everybody writes paragraphs in the same way.</summary>
    static string? Life(string name, string language) => (name, language) switch
    {
        ("Ines Marlow", "en") => "Ines Marlow makes films by the sea.\r\n\r\n\r\nShe was born in a lighthouse. \n Description above from an encyclopedia, licensed under CC-BY-SA.\n",
        ("Ines Marlow", "hu") => "Ines Marlow a tengernél forgat.", ("Theo Brandt", "hu") => "Theo Brandt színész.", ("Mira Colson", "en") => " \n ", _ => null,
    };

    static object Made(string name)
    {
        Dictionary<string, object?> With(Title t, string key, string what) { var card = (Dictionary<string, object?>)Card(t, true); card[key] = what; return card; }
        return new { Cast = All.SelectMany(t => Plays(t).Where(p => p.Name == name).Select(p => With(t, "character", p.Part))), Crew = All.SelectMany(t => Did(t).Where(d => d.Name == name).Select(d => With(t, "job", d.Job)).Concat(!t.Movie && t.By == name ? [With(t, "job", "Creator")] : [])) };
    }
    static string[] Fold(string s) => [.. new string([.. s.ToLowerInvariant().Where(c => c is not ('\'' or '’')).Select(c => "áàâäéèêëíîïóôöőúùûüűç".IndexOf(c) is >= 0 and var i ? "aaaaeeeeiiioooouuuuuc"[i] : c).Select(c => char.IsLetterOrDigit(c) ? c : ' ')]).Split(' ', StringSplitOptions.RemoveEmptyEntries)];

    static IResult Page(IEnumerable<object> all, int page)
    {
        var l = all.ToList();
        return Say(new { Page = page, TotalPages = (l.Count + 19) / 20, TotalResults = l.Count, Results = l.Skip((page - 1) * 20).Take(20) });
    }

    static IEnumerable<Title> Filter(IEnumerable<Title> all, IQueryCollection q)
    {
        DateOnly? Day(string key) => DateOnly.TryParseExact(q[key], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
        if (int.TryParse(q["with_genres"], out var g)) all = all.Where(t => t.Genres.Contains(g));
        if (int.TryParse(q["primary_release_year"], out var y) || int.TryParse(q["first_air_date_year"], out y)) all = all.Where(t => t.Date.Year == y);
        if (double.TryParse(q["vote_average.gte"], CultureInfo.InvariantCulture, out var r)) all = all.Where(t => t.Rating >= r);
        if (int.TryParse(q["vote_count.gte"], out var votes)) all = all.Where(t => t.Votes >= votes);
        if (q["with_original_language"].ToString() is { Length: > 0 } l) all = all.Where(t => t.Lang == l);
        if (int.TryParse(q["with_watch_providers"], out var s)) all = all.Where(t => t.Id % 4 == s - 11);
        if (Day("release_date.gte") is { } from) all = all.Where(t => t.Date >= from);
        if (Day("release_date.lte") is { } to) all = all.Where(t => t.Date <= to);
        // Several years at once: from the first day of one to the last day of another
        if ((Day("primary_release_date.gte") ?? Day("first_air_date.gte")) is { } first) all = all.Where(t => t.Date >= first);
        if ((Day("primary_release_date.lte") ?? Day("first_air_date.lte")) is { } last) all = all.Where(t => t.Date <= last);
        return all;
    }

    static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    static string? Pic(Title t, char kind) => t.NoPoster ? null : $"/{kind}-{t.Id}.png";

    static object Card(Title t, bool mixed = false) => new Dictionary<string, object?>
    {
        ["id"] = t.Id, [t.Movie ? "title" : "name"] = t.Name, [t.Movie ? "original_title" : "original_name"] = t.Original, ["original_language"] = t.Lang, ["overview"] = t.Overview, [t.Movie ? "release_date" : "first_air_date"] = Iso(t.Date), ["vote_average"] = t.Rating,
        ["vote_count"] = t.Votes, ["popularity"] = t.Popularity, ["genre_ids"] = t.Genres, ["poster_path"] = Pic(t, 'p'), ["backdrop_path"] = Pic(t, 'b'), ["adult"] = false, ["media_type"] = mixed ? t.Movie ? "movie" : "tv" : null,
    };

    /// <summary>Lettering in English, in the title's own language, and in Hungarian when it has a Hungarian name. Every fifth title has only a drawing, every seventh nothing, and that of title 104 was made for white paper.</summary>
    static IEnumerable<Logo> Logos(Title t) => t.Id % 7 == 0 || t.NoPoster ? [] : new[] { "en", t.Lang, t.Others.Length > 0 ? "hu" : "en" }.Distinct().SelectMany(l => new[] { new Logo($"/l-{t.Id}-{l}-drawn.svg", l, 900, 8), new Logo($"/l-{t.Id}-{l}.png", l, 900, 5), new Logo($"/l-{t.Id}-{l}-old.png", l, 900, 2) }.Take(t.Id % 5 == 0 ? 1 : 3));
    sealed record Logo(string FilePath, string? Iso_639_1, int Width, double VoteAverage, int Height = 240, int VoteCount = 4);

    static object Episode(Title t, Season s, int n) => new
    {
        SeasonNumber = s.Number, EpisodeNumber = n, Name = s.Number == 0 ? $"Extra {n}" : Names[(t.Id * 7 + s.Number * 13 + n * 5) % Names.Length], AirDate = Iso(s.Starts.AddDays((n - 1) * s.Apart)), Runtime = t.Minutes + (n % 3), Overview = Happens(t, s.Number, n),
        StillPath = s.Starts.AddDays((n - 1) * s.Apart) <= Today ? $"/s-{t.Id}-{s.Number}-{n}.png" : null,
    };

    static readonly string[] Lines =
    [
        "Somebody rings the bell, and nobody is there.", "Mara comes home after nine years, and her room is as she left it.", "The lights go out at ten, as every evening, but tonight they don't come back.", "A letter arrives that was sent before the house was built.",
        "Old Fenn says that he has seen the ship, and for once somebody believes him.", "There is a party, and one guest too many.", "Juno finds the second key, and tries it on every door in the hall.", "Nobody says anything at dinner.",
    ];

    /// <summary>What happens in it. Every fourth has nothing, the others one to three sentences, and the second one of each season is told by somebody who can't stop.</summary>
    static string Happens(Title t, int season, int n) => n % 4 == 0 ? "" : string.Join(' ', Enumerable.Range(0, n == 2 ? 16 : 1 + (t.Id + n) % 3).Select(i => Lines[(t.Id + season * 3 + n + i) % Lines.Length]));

    static readonly string[] Names = ["The First Light", "Salt", "Nobody's Dog", "A Door in the Wall", "What the Water Said", "Old Friends", "The Second Key", "Fever", "Paper Trail", "The Visitor", "Half a Map", "Good Morning", "Everything Must Go", "The Longest Day", "Quiet", "Rust", "The Price of Bread", "Homecoming", "Signals", "Under the Bridge", "Winter Coats", "The Wrong House", "Last Orders"];

    /// <summary>Each one has another film that somebody only talks about.</summary>
    static readonly (int Id, string Name, int[] Films)[] Collections = [(900, "Desert Kings Collection", [115, 116]), (901, "Mr. Pennywhistle Collection", [113, 114])];

    /// <summary>What is printed on it. Nothing in Hungary for every fourth title, and nothing anywhere for title 130.</summary>
    /// <summary>One film has everything there is, and in four languages.</summary>
    static IEnumerable<(string, string, string, string, string, bool)> Clips(Title t) => t.Id != 103 ? [] :
    [
        ("en", "YouTube", "Clip", "clip-103-a", "The fog", true), ("en", "YouTube", "Clip", "clip-103-b", "The table", false), ("en", "YouTube", "Clip", "clip-103-c", "The lights", false), ("en", "YouTube", "Clip", "clip-103-d", "The ship", false),
        ("en", "YouTube", "Featurette", "feature-103", "", true), ("en", "YouTube", "Behind the Scenes", "behind-103", "", true), ("en", "YouTube", "Bloopers", "oops-103", "Oops", true), ("en", "YouTube", "Opening Credits", "opens-103", "", true),
        ("fr", "YouTube", "Clip", "clip-103-fr", "Le brouillard", true), ("hu", "YouTube", "Clip", "clip-103-hu", "A köd", true), ("en", "YouTube", "Clip", "no key", "Bent", true),
    ];

    /// <summary>What could upset somebody. Most titles have nothing. How the real one writes it nobody has told, so there is everything that could be: words, letters, another language, and nonsense.</summary>
    static object? Upsets(Title t, string country) => (t.Id, country) switch
    {
        (115, "HU") => new[] { "Erőszak" }, (115, "US") => new[] { "violence", " Strong language. ", "Violence", "x" }, (201, "US") => new[] { "V", "L", "Q" }, (107, "HU") => new[] { "Erőszak" },
        (109, "US") => "violence", (105, "US") => null, (103, "US") => new object[] { 7, "Nudity" }, _ => Array.Empty<string>(),
    };

    static IEnumerable<(string Country, string Label)> Printed(Title t) => t.Id == 130 ? [] : t.Id % 4 == 0 ? [("US", t.Movie ? "PG-13" : "TV-14"), ("DE", "12")] : [("US", t.Movie ? "PG-13" : "TV-14"), ("HU", "16"), ("DE", "12")];

    static object Whole(Title t, string? pictures, string? videos)
    {
        var cast = Plays(t).Select((p, i) => (p.Name, p.Part, p.Also, Order: i)).ToList();
        var whole = (Dictionary<string, object?>)Card(t);
        whole["genres"] = t.Genres.Select(g => new { Id = g, Name = $"Genre {g}" });
        // A teaser, one from another site and one with a bent key are none movo can play
        whole["videos"] = new { Results = new[] { ("en", "YouTube", "Teaser", $"tease-{t.Id}", "First look", true), ("en", "YouTube", "Trailer", $"early-{t.Id}xyz", "By somebody", false), ("en", "YouTube", "Trailer", $"fake-{t.Id}xyz", "Official Trailer", true), ("en", "Vimeo", "Trailer", $"{t.Id}999", "Elsewhere", true), ("en", "YouTube", "Trailer", "a\"b/../c", "Bent", true), ("hu", "YouTube", "Trailer", $"magyar-{t.Id}", "Magyar előzetes", true) }.Concat(Clips(t))
            .Where(v => (videos ?? "en").Split(',').Contains(v.Item1) && (v.Item1 != "hu" || t.Others.Length > 0)).Select(v => new { Iso_639_1 = v.Item1, Site = v.Item2, Type = v.Item3, Key = v.Item4, Name = v.Item5, Official = v.Item6 }) };
        whole["tagline"] = t.Id % 3 == 0 ? "" : $"Nobody told them about {t.Name}.";
        whole["production_countries"] = new[] { t.Lang switch { "hu" => ("HU", "Hungary"), "ja" => ("JP", "Japan"), "fr" => ("FR", "France"), "de" => ("DE", "Germany"), _ => ("US", "United States of America") } }.Select(c => new { Iso_3166_1 = c.Item1, Name = c.Item2 });
        whole["production_companies"] = new[] { "Lantern Pictures", "Two Doors Film" }.Take(1 + t.Id % 2).Select((n, i) => new { Id = 70 + i, Name = n });
        whole["watch/providers"] = new { Results = new Dictionary<string, object>
        {
            ["HU"] = new { Link = "https://www.themoviedb.org/", Flatrate = new[] { new { ProviderId = 11 + t.Id % 4, ProviderName = Services[t.Id % 4], DisplayPriority = 1 } }, Rent = new[] { new { ProviderId = 99, ProviderName = "Rent-a-Reel", DisplayPriority = 0 } } },
            ["US"] = new { Link = "https://www.themoviedb.org/", Ads = new[] { new { ProviderId = 12, ProviderName = Services[1], DisplayPriority = 4 } }, Flatrate = new[] { new { ProviderId = 13, ProviderName = Services[2], DisplayPriority = 9 }, new { ProviderId = 11, ProviderName = Services[0], DisplayPriority = 2 } } },
        } };
        whole["external_ids"] = new { ImdbId = t.Imdb, TvdbId = t.Movie ? (int?)null : t.Tvdb };
        var others = t.Others.Select(o => new { Iso_3166_1 = "HU", Title = o });
        whole["alternative_titles"] = t.Movie ? new { Titles = others } : new { Results = others };
        whole["translations"] = new { Translations = Array.Empty<object>() };
        whole["images"] = new
        {
            Logos = Logos(t).Where(l => (pictures ?? "en").Split(',').Contains(l.Iso_639_1 ?? "null")),
            // The one at the top is among them, and one has words on it. m-101 has more than anybody needs, and m-130 has none
            Backdrops = t.NoPoster ? [] : new[] { (Pic(t, 'b')!, (string?)null, 9.0), ($"/b-{t.Id}-words.png", "en", 8.9) }.Concat(Enumerable.Range(1, t.Id % 100 == 1 ? 7 : 2).Select(n => ($"/b-{t.Id}-{n}.png", (string?)null, n / 2.0)))
                .Where(b => (pictures ?? "en").Split(',').Contains(b.Item2 ?? "null")).Select(b => new { FilePath = b.Item1, Iso_639_1 = b.Item2, VoteAverage = b.Item3, VoteCount = 3, Width = 3840, Height = 2160 }),
        };
        if (t.Movie)
        {
            whole["runtime"] = t.Minutes;
            whole["belongs_to_collection"] = Collections.FirstOrDefault(c => c.Films.Contains(t.Id)) is { Id: > 0 } c ? new { c.Id, c.Name } : null;
            whole["release_dates"] = new { Results = Printed(t).Select(p => new { Iso_3166_1 = p.Country, ReleaseDates = new[] { new { Certification = "", Type = 1, Descriptors = Upsets(t, p.Country) }, new { Certification = p.Country == "HU" ? "18" : p.Label, Type = 4, Descriptors = (object?)Array.Empty<string>() }, new { Certification = p.Label, Type = 3, Descriptors = Upsets(t, p.Country) } } }) };
            whole["status"] = t.Date <= Today ? "Released" : "Post Production";
            whole["credits"] = new { Cast = cast.Select(c => new { Id = PersonId(c.Name), c.Name, Character = c.Part, c.Order, ProfilePath = Face(c.Name) }), Crew = Did(t).Select(d => new { Id = PersonId(d.Name), d.Name, d.Job, ProfilePath = Face(d.Name) }) };
            return whole;
        }

        var episodes = t.Seasons.Where(s => s.Number > 0).SelectMany(s => Enumerable.Range(1, s.Episodes).Select(n => (s, n, Day: s.Starts.AddDays((n - 1) * s.Apart)))).ToList();
        whole["episode_run_time"] = Array.Empty<int>();
        whole["networks"] = new[] { new { Id = 80, Name = "Channel Nine" } };
        whole["content_ratings"] = new { Results = Printed(t).Select(p => new { Iso_3166_1 = p.Country, Rating = p.Label, Descriptors = Upsets(t, p.Country) }) };
        whole["status"] = t.Running ? "Returning Series" : "Ended";
        whole["seasons"] = t.Seasons.Select(s => new { SeasonNumber = s.Number, EpisodeCount = s.Episodes, AirDate = Iso(s.Starts), Name = s.Number == 0 ? "Specials" : $"Season {s.Number}" });
        whole["created_by"] = new[] { new { Id = PersonId(t.By), Name = t.By, ProfilePath = Face(t.By) } };
        whole["last_air_date"] = Iso(episodes.Last(e => e.Day <= Today).Day);
        whole["last_episode_to_air"] = episodes.Last(e => e.Day <= Today) is var last ? Episode(t, last.s, last.n) : null;
        whole["next_episode_to_air"] = episodes.FirstOrDefault(e => e.Day > Today) is { s: not null } next ? Episode(t, next.s, next.n) : null;
        whole["aggregate_credits"] = new
        {
            Cast = cast.Select(c => new { Id = PersonId(c.Name), c.Name, c.Order, ProfilePath = Face(c.Name), Roles = c.Also is { } also ? new[] { new { Character = c.Part, EpisodeCount = 2 }, new { Character = also, EpisodeCount = 7 } } : [new { Character = c.Part, EpisodeCount = 8 }] }),
            Crew = Did(t).GroupBy(d => d.Name).Select(g => new { Id = PersonId(g.Key), Name = g.Key, ProfilePath = Face(g.Key), Jobs = g.Select(d => new { d.Job, EpisodeCount = d.Often }) }),
        };
        return whole;
    }

    // ---------- Pictures: a sky, a sun and three hills, always the same for the same name ----------

    static byte[]? Paint(string file, bool large)
    {
        if (!file.EndsWith(".png", StringComparison.Ordinal)) return null;
        if (file[0] == 'l') return Letters(file);
        if (file[0] == 'f') return Portrait(file);
        var (wide, high) = file[0] switch { 'p' => (320, 480), 'b' => (960, 540), 's' => large ? (1280, 720) : (300, 169), _ => (0, 0) };
        if (wide == 0) return null;
        var seed = file[..^4].Aggregate(17, (a, c) => a * 31 + c) & 0xFFFFFF;
        double Part(int n) => (seed * (n * 2 + 7) % 997) / 997.0;
        var (hue, sunX, sunY, sun) = (Part(1) * 360, wide * (.2 + .6 * Part(2)), high * (.18 + .25 * Part(3)), Math.Min(wide, high) * (.07 + .1 * Part(4)));
        var raw = new byte[(wide * 3 + 1) * high];
        for (var y = 0; y < high; y++)
        {
            var row = y * (wide * 3 + 1);
            for (var x = 0; x < wide; x++)
            {
                var (h, s, l) = (hue + 40.0 * y / high, .55, .16 + .42 * y / high);
                if (Math.Sqrt((x - sunX) * (x - sunX) + (y - sunY) * (y - sunY)) < sun) (h, s, l) = (hue + 150, .75, .78);
                for (var k = 0; k < 3; k++) if (y > high * (.55 + .14 * k) + Math.Sin(x * (1.2 + Part(5 + k)) * 4 / wide + k * 2 + Part(8) * 6) * high * .07) (h, s, l) = (hue + 180 + 12 * k, .4, .26 - .07 * k);
                var (r, g, b) = Rgb(h, s, l);
                var i = row + 1 + x * 3;
                (raw[i], raw[i + 1], raw[i + 2]) = (r, g, b);
            }
        }

        return Png(wide, high, raw);
    }

    /// <summary>Nobody's face: a wall, shoulders, a head and hair, each in one colour. As wide and as high as TMDB's.</summary>
    public static byte[] Portrait(string file)
    {
        const int wide = 421, high = 632;
        var seed = file[..^4].Aggregate(17, (a, c) => a * 31 + c) & 0xFFFFFF;
        double Part(int n) => (seed * (n * 2 + 7) % 997) / 997.0;
        var (wall, coat, skin, hair, long_) = (Rgb(Part(1) * 360, .35, .3 + .4 * Part(2)), Rgb(Part(3) * 360, .5, .3), Rgb(24, .4, .35 + .45 * Part(4)), Rgb(30, .3, .08 + .5 * Part(5)), Part(6) > .5);
        var raw = new byte[(wide * 3 + 1) * high];
        for (var y = 0; y < high; y++)
            for (var x = 0; x < wide; x++)
            {
                double In(double cx, double cy, double rx, double ry) => (x - cx) * (x - cx) / (rx * rx) + (y - cy) * (y - cy) / (ry * ry);
                var ink = In(210, 236, 84, 112) < 1 && y > 172 ? skin : In(210, 205, 104, 116) < 1 || (long_ && Math.Abs(x - 210) is > 62 and < 104 && y is > 200 and < 400) ? hair : Math.Abs(x - 210) < 40 && y is > 300 and < 420 ? skin : In(210, 640, 190, 240) < 1 ? coat : wall;
                var i = y * (wide * 3 + 1) + 1 + x * 3;
                (raw[i], raw[i + 1], raw[i + 2]) = ink;
            }

        return Png(wide, high, raw);
    }

    /// <summary>A name in nobody's alphabet: a bar for each letter, on nothing.</summary>
    static byte[] Letters(string file)
    {
        var (wide, high, ink) = (900, 240, file.StartsWith("l-104", StringComparison.Ordinal) ? (byte)20 : (byte)244);
        var raw = new byte[(wide * 4 + 1) * high];
        for (var y = 0; y < high; y++)
            for (var x = 0; x < wide; x++)
                if (x % 100 < 74 && (x % 100 < 26 || (y + x / 100 * file[2..].Length * 40) % 240 < 60)) raw.AsSpan(y * (wide * 4 + 1) + 1 + x * 4, 4).Fill(ink);
                else continue;
        for (var i = 0; i < raw.Length; i++) if (i % (wide * 4 + 1) is > 0 and var n && n % 4 == 0 && raw[i] > 0) raw[i] = 255;
        return Png(wide, high, raw, alpha: true);
    }

    static (byte, byte, byte) Rgb(double h, double s, double l)
    {
        double F(double n) { var k = (n + h / 30) % 12; return l - s * Math.Min(l, 1 - l) * Math.Max(-1, Math.Min(k - 3, Math.Min(9 - k, 1))); }
        return ((byte)(F(0) * 255), (byte)(F(8) * 255), (byte)(F(4) * 255));
    }

    public static byte[] Png(int wide, int high, byte[] raw, bool alpha = false)
    {
        using var file = new MemoryStream();
        file.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var head = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(head, wide);
        BinaryPrimitives.WriteInt32BigEndian(head.AsSpan(4), high);
        (head[8], head[9]) = (8, (byte)(alpha ? 6 : 2));
        Part("IHDR"u8, head);
        using var packed = new MemoryStream();
        using (var zip = new ZLibStream(packed, CompressionLevel.Fastest, true)) zip.Write(raw);
        Part("IDAT"u8, packed.ToArray());
        Part("IEND"u8, []);
        return file.ToArray();

        void Part(ReadOnlySpan<byte> name, byte[] data)
        {
            var four = new byte[4];
            BinaryPrimitives.WriteInt32BigEndian(four, data.Length);
            file.Write(four);
            byte[] body = [.. name, .. data];
            file.Write(body);
            BinaryPrimitives.WriteUInt32BigEndian(four, Crc(body));
            file.Write(four);
        }
    }

    static uint Crc(byte[] data)
    {
        var c = 0xFFFFFFFFu;
        foreach (var b in data) { c ^= b; for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1; }
        return ~c;
    }
}
