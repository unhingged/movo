using System.Collections.Concurrent;
using System.Globalization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes.Outside;

/// <summary>
/// Made-up scores for the made-up titles of <see cref="FakeTmdb"/>. Any key works, except one with "wrong" in it, and one with "empty" has no questions left.
/// Every third title isn't at Rotten Tomatoes. /omdb/switch?down=true makes it stop answering.
/// </summary>
public sealed class FakeOmdb : IOutside
{
    public string Name => "omdb";
    public bool Down { get; set; }
    /// <summary>Whether the key has become a wrong one, or has no questions left.</summary>
    public bool Refuses { get; set; }
    public bool Empty { get; set; }
    /// <summary>Added to every score, so that a test sees that movo asked again.</summary>
    public int More { get; set; }
    /// <summary>The numbers it was asked about.</summary>
    public ConcurrentQueue<string> Asked { get; } = new();
    /// <summary>Runs before each answer. A test can hold one back with it.</summary>
    public Func<Task> Before { get; set; } = () => Task.CompletedTask;
    public Func<HttpContext, Task>? Instead { get; set; }

    public static int Tomatoes(FakeTmdb.Title t) => (int)Math.Clamp(t.Rating * 10 + t.Id % 13, 1, 98);
    public static int Critics(FakeTmdb.Title t) => (int)Math.Clamp(t.Rating * 9 + t.Id % 7, 1, 98);

    static string N(double n, string how = "0") => n.ToString(how, CultureInfo.InvariantCulture);

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/switch", (bool? down, bool? refuses, bool? empty) => { (Down, Refuses, Empty) = (down ?? Down, refuses ?? Refuses, empty ?? Empty); return $"down: {Down}, refuses: {Refuses}, empty: {Empty}"; });
        at.MapGet("/", async (HttpContext c, string? i, string? apikey) =>
        {
            Asked.Enqueue(i ?? "");
            await Before();
            if (Instead is { } other) { await other(c); return; }
            IResult Say(object what, int status = 200) => Results.Json(what, new System.Text.Json.JsonSerializerOptions(), statusCode: status);
            var titles = FakeTmdb.Titles.Where(t => t.Imdb == i && t.Votes > 0).ToList();
            await (Down ? Results.StatusCode(522)
                : string.IsNullOrEmpty(apikey) || Refuses || apikey.Contains("wrong") ? Say(new { Response = "False", Error = "Invalid API key!" }, 401)
                : Empty || apikey.Contains("empty") ? Say(new { Response = "False", Error = "Request limit reached!" }, 401)
                : titles is [var t, ..] ? Say(new Dictionary<string, object?>
                {
                    ["Title"] = t.Name, ["Year"] = N(t.Date.Year), ["Rated"] = "N/A",
                    ["Ratings"] = new[] { new { Source = "Internet Movie Database", Value = $"{N(t.Rating, "0.0")}/10" }, new { Source = "Rotten Tomatoes", Value = $"{N(Tomatoes(t) + More)}%" }, new { Source = "Metacritic", Value = $"{N(Critics(t) + More)}/100" } }.Where(r => t.Id % 3 != 0 || r.Source != "Rotten Tomatoes"),
                    ["Metascore"] = N(Critics(t) + More), ["imdbRating"] = N(t.Rating, "0.0"), ["imdbVotes"] = (t.Votes * 3).ToString("#,##0", CultureInfo.InvariantCulture), ["imdbID"] = i,
                    ["Awards"] = (t.Id % 4) switch { 0 => "Won 4 Oscars. 31 wins & 52 nominations total", 1 => "3 wins & 5 nominations", 2 => "Nominated for 2 Primetime Emmys. 9 nominations total", _ => "N/A" },
                    ["tomatoURL"] = t.Id % 2 == 0 ? $"http://www.rottentomatoes.com/m/made_up_{t.Id}/" : "N/A", ["Response"] = "True",
                })
                // The film movo asks about when somebody puts in a key
                : i == "tt0111161" ? Say(new { Title = "A Film", imdbID = i, Response = "True" })
                : Say(new { Response = "False", Error = "Error getting data." })).ExecuteAsync(c);
        });
    }
}
