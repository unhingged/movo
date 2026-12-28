using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Http;

namespace Movo.Fakes;

/// <summary>
/// Made-up answers of the sites that movo knows by itself, each in the form that the site's own public documentation describes. Nothing in them is from the real sites.
/// Mood says what is wrong at a host: "empty", "limit", "page" (a web page in place of the answer), "torn" (JSON of another form), "bad" (an answer that means harm), "down",
/// and for BroadcasTheNet the number of an error.
/// </summary>
public sealed class DocumentedSites
{
    public const string Csv = "torrents-csv.com", Knaben = "api.knaben.org", Broadcast = "api.broadcasthe.net", Eztv = "eztvx.to", Subs = "subsplease.org", Key = "made-up-broadcast-key";

    public sealed record Thing(string Name, double Gb, int Seeds, int Tvdb = 0, bool Season = false, string Category = "Movies / HD");

    public List<Thing> Things { get; } =
    [
        new("Arrival.2016.2160p.UHD.BluRay.REMUX.HDR.HEVC-HARBOR", 57.7, 41, Category: "Movies / UHD"),
        new("Arrival.2016.1080p.BluRay.x265-HARBOR", 7.3, 112),
        new("The.Arrival.1996.1080p.BluRay.x264-OLD", 6.1, 9),
        new("Arrival 2016 soundtrack FLAC", 0.4, 12, Category: "Audio / Lossless"),
        new("Slow.Horses.S01.1080p.WEB-DL.H.264-PIER", 14, 55, 370524, true, "TV / HD"),
        new("Slow.Horses.S01E02.1080p.WEB-DL.H.264-PIER", 2.4, 30, 370524, false, "TV / HD"),
        new("Slow.Horses.S01E03.1080p.WEB-DL.H.264-PIER", 2.4, 30, 370524, false, "TV / HD"),
    ];

    /// <summary>How many other releases of the same film Torrents.csv has before these.</summary>
    public int Before { get; set; }
    public ConcurrentDictionary<string, string> Mood { get; } = new();
    /// <summary>What was asked: the host, the method, the address and what was sent.</summary>
    public ConcurrentQueue<string> Asked { get; } = new();

    public static bool Has(string host) => host is Csv or Knaben or Broadcast or Eztv or Subs or "broadcasthe.net";

    static string Hash(string name) => Convert.ToHexStringLower(System.Security.Cryptography.SHA1.HashData(System.Text.Encoding.UTF8.GetBytes(name)));
    static string Bad(string answer) => System.Text.RegularExpressions.Regex.Replace(answer, "#([a-z])#", m => Hash(m.Groups[1].Value));
    static readonly DateTimeOffset Day = new(2026, 12, 20, 10, 0, 0, TimeSpan.Zero);

    static IResult Json(object o, int status = 200) => Results.Json(o, new JsonSerializerOptions { DictionaryKeyPolicy = null }, statusCode: status);

    public async Task<IResult> Answer(HttpContext c, string host, string path)
    {
        var sent = await new StreamReader(c.Request.Body).ReadToEndAsync();
        Asked.Enqueue($"{host} {c.Request.Method} {path}{c.Request.QueryString} {sent}".TrimEnd());
        var mood = Mood.GetValueOrDefault(host) ?? "";
        if (mood == "down") return Results.StatusCode(503);
        if (mood == "limit") { c.Response.Headers.RetryAfter = "600"; return Results.StatusCode(429); }
        if (mood == "page") return Results.Content("<!doctype html><html><body>Welcome</body></html>", "text/html");
        if (mood == "torn") return Json(new { something = "else", torrents = "none", hits = 7, result = "yes" });
        return host switch
        {
            Csv when path == "service/search" => FromCsv(c.Request.Query["q"].ToString(), long.TryParse(c.Request.Query["after"], out var after) ? after : 0, mood),
            Knaben when path == "v1" && c.Request.Method == "POST" => FromKnaben(c, sent, mood),
            Broadcast when c.Request.Method == "POST" => FromBroadcast(c, sent, mood),
            "broadcasthe.net" => Results.File(FakeReleases.Torrent(FakeReleases.All[0]), "application/x-bittorrent"),
            Eztv when path == "ezrss.xml" => Feed(mood == "empty" ? "" : Items(t => t.Tvdb > 0, t => $"<link>https://{Eztv}/ep/1/x/</link><torrent:contentLength>{Bytes(t)}</torrent:contentLength><torrent:infoHash>{Hash(t.Name).ToUpperInvariant()}</torrent:infoHash><torrent:magnetURI><![CDATA[magnet:?xt=urn:btih:{Hash(t.Name)}&dn=x]]></torrent:magnetURI><torrent:seeds>{t.Seeds}</torrent:seeds><enclosure url=\"https://files.example/{Hash(t.Name)}.torrent\" length=\"{Bytes(t)}\" type=\"application/x-bittorrent\"/>")),
            Subs when path == "rss/" => Feed(mood == "empty" ? "" : Items(t => t.Tvdb > 0, t => $"<link>magnet:?xt=urn:btih:{Hash(t.Name)}&amp;dn=x</link><subsplease:size>{(Bytes(t) / 1073741824d).ToString("0.00", CultureInfo.InvariantCulture)} GiB</subsplease:size>")),
            _ => Results.Content("<!doctype html><html><body>Made up</body></html>", "text/html"),
        };
    }

    static long Bytes(Thing t) => (long)(t.Gb * 1e9);
    static bool Fits(Thing t, string words) => words.Split(' ', StringSplitOptions.RemoveEmptyEntries).All(w => t.Name.Split('.', ' ', '-').Contains(w, StringComparer.OrdinalIgnoreCase));

    string Items(Func<Thing, bool> which, Func<Thing, string> more) => string.Concat(Things.Where(which).Select(t => $"<item><title>{WebUtility.HtmlEncode(t.Name)}</title><pubDate>{Day:r}</pubDate>{more(t)}</item>"));
    static IResult Feed(string items) => Results.Content($"<?xml version=\"1.0\" encoding=\"UTF-8\"?><rss version=\"2.0\" xmlns:torrent=\"http://xmlns.ezrss.it/0.1/\" xmlns:subsplease=\"https://subsplease.org/rss\"><channel><title>Made up</title>{items}</channel></rss>", "application/rss+xml");

    // ---------- README of codeberg.org/heretic/torrents-csv-server ----------

    IResult FromCsv(string q, long after, string mood)
    {
        if (q.Length < 3) return Results.Text("bad request", statusCode: 400);
        if (mood == "bad") return Results.Text(Bad("""
            {"torrents":[{"infohash":"../../etc","name":"Arrival 2016 1080p","size_bytes":1},{"infohash":"#a#","name":"\ud800"},{"infohash":"#b#","name":["Arrival 2016"]},null,7,
            {"infohash":"#c#","name":"Arrival\u0000 2016\n1080p","size_bytes":-5,"seeders":99999999999999999999,"created_unix":9223372036854775807}],"next":1}
            """), "application/json");
        var all = Enumerable.Range(1, Before).Select(i => new Thing($"Arrival.2016.480p.WEBRip.x264-NO{i}", 0.7, 1)).Concat(Things).Select((t, i) => (Thing: t, Id: i + 1L));
        var found = mood == "empty" ? [] : all.Where(t => t.Id > after && Fits(t.Thing, q)).Take(25).ToList();
        return Json(new
        {
            torrents = found.Select(t => new { infohash = Hash(t.Thing.Name), name = t.Thing.Name, size_bytes = Bytes(t.Thing), created_unix = Day.ToUnixTimeSeconds(), seeders = t.Thing.Seeds, leechers = 1, completed = 5, scraped_date = Day.ToUnixTimeSeconds(), id = t.Id }),
            next = found.Count == 0 ? (long?)null : found[^1].Id,
        });
    }

    // ---------- knaben.org/api/v1 ----------

    IResult FromKnaben(HttpContext c, string sent, string mood)
    {
        if (c.Request.ContentType?.StartsWith("application/json", StringComparison.Ordinal) != true) return Results.StatusCode(400);
        if (mood == "bad") return Results.Text(Bad("""
            {"total":{"value":3},"hits":[{"title":"Arrival 2016 1080p","hash":null,"magnetUrl":"http://192.168.1.1/restart","link":"http://192.168.1.1/restart"},
            {"title":"Arrival 2016 720p","hash":"#a#","magnetUrl":"javascript:alert(1)","bytes":1e400,"seeders":-4,"date":"soon"},{"title":{"a":1}},[]]}
            """), "application/json");
        var words = JsonDocument.Parse(sent).RootElement.GetProperty("query").GetString()!;
        var found = mood == "empty" ? [] : Things.Where(t => Fits(t, words)).OrderByDescending(t => t.Seeds).ToList();
        return Json(new
        {
            max_score = 1, total = new { relation = "eq", value = found.Count },
            hits = found.Select((t, i) => new
            {
                bytes = Bytes(t), cachedOrigin = "made-up", category = t.Category, categoryId = new[] { 1 }, date = "2026-12-20T10:00:00", details = "https://elsewhere.example/1", hash = i % 2 == 0 ? Hash(t.Name) : null, id = $"{i}", lastSeen = "2026-12-20T10:00:00",
                magnetUrl = i % 2 == 0 ? null : $"magnet:?xt=urn:btih:{Hash(t.Name)}&dn=x", peers = 1, score = 1, seeders = t.Seeds, title = t.Name, tracker = "Elsewhere", trackerId = "elsewhere", virusDetection = 0,
            }),
        });
    }

    // ---------- apidocs.broadcasthe.net ----------

    IResult FromBroadcast(HttpContext c, string sent, string mood)
    {
        var ask = JsonDocument.Parse(sent).RootElement;
        if (!ask.TryGetProperty("id", out var id) || c.Request.ContentType?.StartsWith("application/json", StringComparison.Ordinal) != true) return Results.Text("");
        IResult No(int code, string why) => Json(new { id, result = (object?)null, error = new { code, message = why } });
        var with = ask.GetProperty("params");
        if (int.TryParse(mood, out var code)) return No(code, "Made up");
        if (with.GetProperty("key").GetString() != Key) return No(-32001, "Invalid API Key");
        if (ask.GetProperty("method").GetString() != "getTorrents") return No(-32601, "No such method");
        var search = with.GetProperty("search");
        string? Get(string name) => search.TryGetProperty(name, out var v) ? v.ToString() : null;
        bool Like(string text, string? pattern) => pattern is null || (pattern.Contains('%') ? text.Contains(pattern.Trim('%'), StringComparison.OrdinalIgnoreCase) : text.Equals(pattern, StringComparison.OrdinalIgnoreCase));
        if (mood == "bad") return Results.Text("""
            {"id":"movo","result":{"results":"2","torrents":{"1":{"ReleaseName":"Slow.Horses.S01.1080p","DownloadURL":"file:///etc/passwd"},"2":{"ReleaseName":"Slow.Horses.S01.720p","DownloadURL":"http://broadcasthe.net/x"},"3":null}}}
            """, "application/json");
        var found = mood == "empty" ? [] : Things.Where(t => t.Tvdb > 0 && (Get("tvdb") is not { } n || n == $"{t.Tvdb}") && Like("Slow Horses", Get("series")) && Like(t.Season ? "Season" : "Episode", Get("category")) && (mood == "literal" && Get("release") is not null ? false : Like(t.Name, Get("release")))).ToList();
        if (found.Count == 0) return Json(new { id, result = new { results = "0" } });
        return Json(new
        {
            id,
            result = new
            {
                results = $"{found.Count}",
                torrents = found.Select((t, i) => (t, i)).ToDictionary(x => $"{x.i + 100}", x => new
                {
                    GroupName = "x", TorrentID = $"{x.i + 100}", Series = "Slow Horses", Category = x.t.Season ? "Season" : "Episode", Seeders = $"{x.t.Seeds}", ReleaseName = x.t.Name, Size = $"{Bytes(x.t)}", Time = $"{Day.ToUnixTimeSeconds()}",
                    TvdbID = $"{x.t.Tvdb}", ImdbID = (string?)null, InfoHash = Hash(x.t.Name).ToUpperInvariant(), DownloadURL = $"https://broadcasthe.net/torrents.php?action=download&id={x.i + 100}&authkey=made-up&torrent_pass=made-up",
                }),
            },
        });
    }
}
