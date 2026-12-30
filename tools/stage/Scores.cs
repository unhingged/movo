using Movo;
using System.Buffers.Binary;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Movo.Catalogue;

namespace Staging;

/// <summary>
/// IMDb's daily file and OMDb with the prototype's scores. A key for OMDb that starts with 0000 is refused, as in the prototype, and one that starts with eeee
/// has no questions left.
/// </summary>
public sealed class Scores
{
    static readonly JsonSerializerOptions AsIs = new();
    public bool ImdbDown { get; set; }
    public bool OmdbDown { get; set; }
    /// <summary>What it was asked for, without the key.</summary>
    public int Asked => asked;
    int asked;

    static string N(double n, string how = "0") => n.ToString(how, CultureInfo.InvariantCulture);

    public void Map(IEndpointRouteBuilder imdb, IEndpointRouteBuilder omdb)
    {
        imdb.MapGet("/title.ratings.tsv.gz", () => ImdbDown ? Results.StatusCode(503) : Results.Bytes(Movo.Fakes.Outside.FakeImdb.Pack(Movo.Fakes.Outside.FakeImdb.Head + string.Concat(Rated().OrderBy(t => t.Imdb, StringComparer.Ordinal).Select(t => $"{t.Imdb}\t{N(t.Facts!.Number("imdb")!.Value, "0.0")}\t{N(t.Facts!.Number("votes")!.Value)}\n"))), "binary/octet-stream"));
        omdb.MapGet("/", (string? i, string? apikey) =>
        {
            Interlocked.Increment(ref asked);
            if (OmdbDown) return Results.StatusCode(522);
            if (apikey is null || apikey.StartsWith("0000", StringComparison.Ordinal)) return Results.Json(new { Response = "False", Error = "Invalid API key!" }, AsIs, statusCode: 401);
            if (apikey.StartsWith("eeee", StringComparison.Ordinal)) return Results.Json(new { Response = "False", Error = "Request limit reached!" }, AsIs, statusCode: 401);
            if (Worlds.Titles.FirstOrDefault(t => t.Imdb == i) is not { Facts: { } f }) return i == "tt0111161" ? Results.Json(new { Title = "A Film", imdbID = i, Response = "True" }, AsIs) : Results.Json(new { Response = "False", Error = "Error getting data." }, AsIs);
            return Results.Json(new
            {
                Response = "True", imdbID = i, imdbRating = N(f.Number("imdb")!.Value, "0.0"), imdbVotes = f.Number("votes")!.Value.ToString("#,##0", CultureInfo.InvariantCulture), Awards = f.Text("won") is { } won ? $"{won}. 12 wins total" : "N/A", tomatoURL = "N/A",
                Ratings = new[] { ("Rotten Tomatoes", f.Number("rt"), "%"), ("Metacritic", f.Number("mc"), "/100") }.Where(r => r.Item2 > 0).Select(r => new { Source = r.Item1, Value = $"{N(r.Item2!.Value)}{r.Item3}" }),
            }, AsIs);
        });
    }

    static IEnumerable<Title> Rated() => Worlds.Titles.Where(t => t.Facts?.Number("imdb") is not null);

    /// <summary>
    /// What movo has got already in this world: IMDb's list from this morning, as large as the real one, and OMDb's answers when there is a key. The file has the
    /// form that Imdb.cs writes: 256 bytes about it, then eight for each title in order.
    /// </summary>
    public static void Had(string folder, DateTimeOffset now)
    {
        const int Titles = 1_700_000, Front = 256;
        var file = new byte[Front + Titles * 8];
        "movoimd1"u8.CopyTo(file);
        void Say(int at, long n) => BinaryPrimitives.WriteInt64LittleEndian(file.AsSpan(at), n);
        Say(8, now.AddHours(-2).ToUnixTimeMilliseconds());
        Say(16, Titles);
        Say(24, new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero).AddHours(5).ToUnixTimeMilliseconds());
        var rows = Rated().ToDictionary(t => (long)(1_000_000 + t.Number), t => ((ulong)(1_000_000 + t.Number) << 32) | ((ulong)t.Facts!.Number("votes")!.Value << 7) | (ulong)Math.Round(t.Facts!.Number("imdb")!.Value * 10));
        // The others are numbers no title of the prototype has
        for (var n = 100_000_000L; rows.Count < Titles; n++) rows[n] = ((ulong)n << 32) | (9 << 7) | 60;
        foreach (var (row, i) in rows.Values.Order().Select((r, i) => (r, i))) BinaryPrimitives.WriteUInt64LittleEndian(file.AsSpan(Front + i * 8), row);
        File.WriteAllBytes(Path.Combine(folder, "imdb.scores"), file);
    }

    public static IEnumerable<Answer> Known(DateTimeOffset now) => Rated().Select(t => new Answer
    {
        Key = $"omdb/{t.Imdb}", At = now,
        Json = JsonSerializer.Serialize(new Omdb.Said(t.Facts!.Number("imdb"), (int?)t.Facts!.Number("votes"), Some("rt", t), null, Some("mc", t), t.Facts!.Text("won")), Movo.Json.Options),
    });
    static int? Some(string which, Title t) => t.Facts!.Number(which) is > 0 and var n ? (int)n : null;
}
