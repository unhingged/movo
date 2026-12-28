using System.Collections.Concurrent;
using System.Globalization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes;

/// <summary>
/// A made-up site that runs UNIT3D. It answers as the program's own source does (app/Http/Controllers/API/TorrentController.php, version 9.2): a refused key is
/// a short JSON text with 401 for an app and the sign-in page for a browser, imdb_id and tvdb_id are numbers, and the file's address holds a second key.
/// </summary>
public sealed class FakeUnit3d : IOutside
{
    public sealed record Thing(string Name, int Imdb, int Tvdb, int? Season, int? Episode, string? Resolution, long Size, int Seeds, int Tmdb = 0, string Kind = "Encode", string Genres = "Drama");

    public string Name => "unit3d";
    public const string Key = "made-up-api-token-0123456789";

    public List<Thing> Things { get; } =
    [
        new("Arrival 2016 2160p UHD BluRay REMUX HDR HEVC Atmos-HARBOR", 2543164, 0, null, null, "2160p", 62_000_000_000, 41),
        new("Arrival 2016 1080p BluRay x265-HARBOR", 2543164, 0, null, null, "1080p", 7_800_000_000, 112),
        new("The Arrival 1996 1080p BluRay x264-OLD", 115571, 0, null, null, "1080p", 6_100_000_000, 9),
        new("Slow Horses S01 1080p WEB-DL H.264-PIER", 5875444, 370524, 1, 0, "1080p", 14_000_000_000, 55),
        new("Slow Horses S01E02 1080p WEB-DL H.264-PIER", 5875444, 370524, 1, 2, "1080p", 2_400_000_000, 30),
        new("Past Lives 2023 1080p WEB-DL H.264-PIER", 0, 0, null, null, "1080p", 5_200_000_000, 18, 666277),
        new("A Harbour Film 2019 1080p BluRay x264-OLD", 0, 0, null, null, "1080p", 5_000_000_000, 7, 666277),
        new("Past Lives 2023 COMPLETE BLURAY-DISC", 0, 0, null, null, "1080p", 41_000_000_000, 4, 666277, "Full Disc"),
    ];

    /// <summary>What was asked, without the key.</summary>
    public ConcurrentQueue<string> Asked { get; } = new();

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/{site}/api/torrents/filter", (string site, HttpContext c) => Filter(c, site, k => k == Key, $"http://localhost/unit3d/{site}"));
        at.MapGet("/{site}/torrent/download/{file}", (string file) => file.EndsWith(".second-key", StringComparison.Ordinal) ? Results.File(FakeReleases.Torrent(FakeReleases.All[int.Parse(file.Split('.')[0], CultureInfo.InvariantCulture) - 1]), "application/x-bittorrent") : Results.StatusCode(403));
        at.MapGet("/{site}/login", () => Results.Content("<!doctype html><html><body><form action=\"/login\"></form></body></html>", "text/html"));
        at.MapGet("/{site}/{**rest}", (string site) => Results.Content("<!doctype html><html><body>Not found</body></html>", "text/html", statusCode: 404));
    }

    /// <summary>right: which keys are good. home: where the site is, for the links in its answer.</summary>
    public IResult Filter(HttpContext c, string site, Func<string, bool> right, string home)
    {
        var q = c.Request.Query;
        Asked.Enqueue(string.Join('&', q.Where(x => x.Key != "api_token").Select(x => $"{x.Key}={x.Value}")));
        if (!right(q["api_token"].ToString())) return c.Request.Headers.Accept.ToString().Contains("json") ? Results.Json(new { message = "Unauthenticated." }, statusCode: 401) : Results.Redirect($"/unit3d/{site}/login");
        if (site == "busy") { c.Response.Headers.RetryAfter = "40"; return Results.Json(new { message = "Too Many Attempts." }, statusCode: 429); }
        int? N(string name) => int.TryParse(q[name], out var n) ? n : null;
        var words = q["name"].ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var all = site == "many" ? Enumerable.Range(1, 130).Select(i => new Thing($"Arrival 2016 1080p BluRay x265-NO{i}", 2543164, 0, null, null, "1080p", 7_000_000_000 + i, i)) : Things;
        var found = all.Where(t => (N("imdbId") is not { } i || t.Imdb == i) && (N("tvdbId") is not { } v || t.Tvdb == v) && (N("tmdbId") is not { } m || t.Tmdb == m) && (N("seasonNumber") is not { } s || t.Season == s) && (N("episodeNumber") is not { } e || t.Episode == e)
            && words.All(w => t.Name.Contains(w, StringComparison.OrdinalIgnoreCase))).ToList();
        var (page, most) = (N("page") ?? 1, Math.Min(N("perPage") ?? 25, 100));
        return Results.Json(new
        {
            data = found.Skip((page - 1) * most).Take(most).Select((t, n) => new
            {
                type = "torrent", id = $"{n + 1}",
                attributes = new
                {
                    name = t.Name, category = t.Season is null ? "Movie" : "TV", type = t.Kind, meta = new { poster = "", genres = t.Genres }, resolution = t.Resolution, size = t.Size, freeleech = "0%", seeders = t.Seeds, leechers = 1,
                    imdb_id = t.Imdb, tvdb_id = t.Tvdb, created_at = "2026-12-20T10:00:00.000000Z", download_link = $"{home}/torrent/download/{n + 1}.second-key", details_link = $"{home}/torrents/{n + 1}",
                },
            }),
            links = new { self = "" }, meta = new { current_page = page, per_page = most },
        });
    }
}
