using System.Globalization;
using System.Net;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>One made-up release. Imdb is null when the site doesn't say it.</summary>
public sealed record FakeRelease(int Number, string Name, double Gb, int Seeds, int DaysOld, TitleInfo Title, int Category);

/// <summary>What the made-up sites have: a few releases of every title the stand-in catalogue knows, and some of other things.</summary>
public static class FakeReleases
{
    static readonly (string Tail, double Gb, int Seeds, int Days, int Category)[] Movies =
    [
        ("2160p.UHD.BluRay.REMUX.DV.HDR.TrueHD.7.1.Atmos.HEVC-GRANITE", 58.7, 48, 400, 2045), ("2160p.WEB-DL.DV.HDR.DDP5.1.H.265-LANTERN", 17.4, 131, 200, 2045), ("1080p.BluRay.x265.DTS.HUN.ENG-PELIKAN", 11.2, 84, 160, 2040),
        ("1080p.WEB-DL.DDP5.1.H.264-HARBOR", 6.1, 212, 210, 2040), ("1080p.WEBRip.x265.AAC-SPARROW", 2.6, 96, 190, 2040), ("720p.WEB-DL.H.264-FERRY", 2.2, 3, 300, 2040), ("1080p.WEB-DL.ITALIAN.H.264-LAGUNA", 6.6, 22, 120, 2040), ("HDCAM.x264-ROW9", 1.8, 310, 500, 2030),
    ];
    static readonly (string Tail, double Gb, int Seeds, int Days, int Category)[] Seasons =
    [
        ("2160p.WEB-DL.DV.HDR.DDP5.1.H.265-GRANITE", 38, 41, 90, 5045), ("1080p.WEB-DL.HUN.ENG.H.264-PELIKAN", 19, 77, 80, 5040), ("1080p.WEBRip.x265.AAC-SPARROW", 8.4, 140, 88, 5040), ("720p.WEB-DL.H.264-FERRY", 5.2, 2, 85, 5040),
    ];

    /// <summary>Some of the titles that only the made-up movie database has.</summary>
    static readonly TitleInfo[] Invented = [Film(101, "The Quiet Harbor", 2021), Film(107, "House of Stone", 2020), Film(109, "The Long Table", 2022), Film(116, "Desert Kings: Part Two", 2024), Show(201, "Low Tide", 2022), Show(202, "The Cut", 2022)];

    static TitleInfo Film(int id, string name, int year) => new($"m-{id}", TitleKind.Movie, name, name, year, [], [], "en", $"tt{9_000_000 + id}", null, 110, null);
    static TitleInfo Show(int id, string name, int year) => new($"s-{id}", TitleKind.Series, name, name, year, [], [new(1, 6, null), new(2, 6, null)], "en", $"tt{9_000_000 + id}", 800_000 + id, 50, null);

    public static IReadOnlyList<FakeRelease> All { get; } = Make();

    static List<FakeRelease> Make()
    {
        List<FakeRelease> all = [];
        void Add(string name, double gb, int seeds, int days, TitleInfo title, int category) => all.Add(new(all.Count + 1, name, gb, seeds, days, title, category));
        foreach (var t in StandInCatalogue.Titles.Concat(Invented))
        {
            var name = t.Name.Replace(":", "").Replace(' ', '.');
            if (t.Kind is TitleKind.Movie) foreach (var m in Movies) Add($"{name}.{t.Year}.{m.Tail}", m.Gb, m.Seeds, m.Days, t, m.Category);
            foreach (var s in t.Seasons)
            {
                foreach (var m in Seasons) Add($"{name}.S{s.Number:00}.{m.Tail}", m.Gb, m.Seeds, m.Days, t, m.Category);
                for (var e = 1; e <= s.Episodes; e++) Add($"{name}.S{s.Number:00}E{e:00}.1080p.WEB-DL.DDP5.1.H.264-HARBOR", 3.1, 60 + e, 100 - e, t, 5040);
            }
        }

        // A daily one: the second episode of the first season, by the calendar of the stand-in catalogue
        Add("Slow.Horses.2022.01.17.1080p.WEB-DL.H.264-DAILY", 3, 30, 100, StandInCatalogue.Titles.First(t => t.Id == "s-95480"), 5040);
        return all;
    }

    static string Plain(string s) => new([.. s.ToLowerInvariant().Where(char.IsLetterOrDigit)]);

    public static IEnumerable<FakeRelease> Named(string q) => All.Where(r => q.Split([' ', '.', '+'], StringSplitOptions.RemoveEmptyEntries) is var words && words.All(w => Plain(r.Name).Contains(Plain(w))));

    public static IEnumerable<FakeRelease> Of(int? season, int? episode, IEnumerable<FakeRelease> from) => from.Where(r => season is null || r.Name.Contains($".S{season:00}", StringComparison.Ordinal) && (episode is null ? !r.Name.Contains($".S{season:00}E") : r.Name.Contains($".S{season:00}E{episode:00}.")));

    public static byte[] Torrent(FakeRelease r)
    {
        var name = $"{r.Name}.mkv";
        var length = (long)(r.Gb * 1e9);
        return Encoding.UTF8.GetBytes($"d8:announce32:http://localhost:1/none/announce4:infod6:lengthi{length}e4:name{Encoding.UTF8.GetByteCount(name)}:{name}12:piece lengthi16777216e6:pieces20:{Ids.Hash(r.Name)[..20]}ee");
    }

    public static string Nzb(FakeRelease r) => $"""
        <?xml version="1.0" encoding="UTF-8"?>
        <!DOCTYPE nzb PUBLIC "-//newzBin//DTD NZB 1.1//EN" "http://localhost:1/nzb-1.1.dtd">
        <nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><head><meta type="title">{r.Name}</meta></head>
        <file poster="somebody@example.com" date="1750000000" subject="{r.Name}"><groups><group>alt.binaries.example</group></groups>
        <segments><segment bytes="{(long)(r.Gb * 1e9)}" number="1">one@example</segment></segments></file></nzb>
        """;

    public static string Hash(FakeRelease r) => Ids.Hash(r.Name)[..40];
}

/// <summary>
/// The two open standards, made up: /newznab/{site}/api and /torznab/{site}/api. The site's name says how it behaves: "names" can't search by number, "slow" takes 40 seconds,
/// "down" answers 500, "page" with a web page, "nonsense" with half a feed, "outside" with an XML that wants a file from this computer, "moved" sends everybody to another address,
/// "shared" says that 400 searches were used today, "away" keeps its files on another host. A key with "wrong" in it is refused, "full" has no searches left. Any other key works.
/// </summary>
public abstract class FakeStandard(bool torrents) : IOutside
{
    const int PageSize = 50;

    public string Name => torrents ? "torznab" : "newznab";

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/{site}/api", async (HttpContext c, string site, string? t, string? q, string? imdbid, string? tvdbid, string? season, string? ep, string? cat, string? apikey, int? offset, int? limit) =>
        {
            if (site.StartsWith("slow", StringComparison.Ordinal)) await Task.Delay(TimeSpan.FromSeconds(40), c.RequestAborted);
            if (site.StartsWith("down", StringComparison.Ordinal)) return Results.Text("down for a minute", statusCode: 503);
            if (site.StartsWith("page", StringComparison.Ordinal)) return Results.Content("<!doctype html><html><title>Welcome</title><body>Welcome</body></html>", "text/html");
            if (site.StartsWith("moved", StringComparison.Ordinal)) return Results.Redirect("https://moved.example/api", permanent: true);
            if (t == "caps") return Xml(Caps(!site.StartsWith("names", StringComparison.Ordinal)));
            if (string.IsNullOrEmpty(apikey) || apikey.Contains("wrong")) return Xml("<error code=\"100\" description=\"Incorrect user credentials\"/>");
            if (apikey.Contains("full")) return Xml("<error code=\"500\" description=\"Request limit reached\"/>");
            if (site.StartsWith("outside", StringComparison.Ordinal)) return Xml($"<!DOCTYPE rss [<!ENTITY x SYSTEM \"file:///etc/hosts\">]><rss version=\"2.0\"><channel>{Item(c, site, FakeReleases.All[0], apikey).Replace("<title>", "<title>&x;")}</channel></rss>");

            var found = imdbid is not null ? FakeReleases.All.Where(r => r.Title.ImdbId?.Replace("tt", "") == imdbid) : tvdbid is not null ? FakeReleases.All.Where(r => $"{r.Title.TvdbId}" == tvdbid) : string.IsNullOrEmpty(q) ? FakeReleases.All.OrderBy(r => r.DaysOld) : FakeReleases.Named(q);
            if (int.TryParse(season, out var s)) found = FakeReleases.Of(s, int.TryParse(ep, out var e) ? e : null, found);
            var cats = (cat ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries).Select(int.Parse).ToList();
            var all = found.Where(r => cats.Count == 0 || cats.Any(k => k % 1000 == 0 ? r.Category / 1000 == k / 1000 : r.Category == k)).ToList();
            var page = all.Skip(offset ?? 0).Take(Math.Min(limit ?? PageSize, PageSize)).Select(r => Item(c, site, r, apikey)).ToList();
            var feed = $"<rss version=\"2.0\" xmlns:newznab=\"http://www.newznab.com/DTD/2010/feeds/attributes/\" xmlns:torznab=\"http://torznab.com/schemas/2015/feed\"><channel><title>{site}</title><newznab:response offset=\"{offset ?? 0}\" total=\"{all.Count}\"/><newznab:apilimits{(site.StartsWith("shared", StringComparison.Ordinal) ? " apicurrent=\"400\"" : "")} apimax=\"500\"/>{string.Concat(page)}</channel></rss>";
            return Xml(site.StartsWith("nonsense", StringComparison.Ordinal) ? feed[..(feed.Length * 2 / 3)] : feed);
        });
        at.MapGet("/{site}/get/{number:int}", (string site, int number, string? apikey) =>
        {
            if (string.IsNullOrEmpty(apikey) || apikey.Contains("wrong")) return Results.Text("no", statusCode: 401);
            if (site.StartsWith("login", StringComparison.Ordinal)) return Results.Content("<html><body><form><input type=password></form></body></html>", "text/html");
            var release = FakeReleases.All[number - 1];
            return torrents ? Results.File(FakeReleases.Torrent(release), "application/x-bittorrent") : Results.Text(FakeReleases.Nzb(release), "application/x-nzb");
        });
    }

    static IResult Xml(string body) => Results.Content($"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n{body}", "application/xml; charset=utf-8");

    static string Caps(bool numbers) => $"""
        <caps><server title="Made up"/><limits max="{PageSize}" default="25"/>
        <searching><search available="yes" supportedParams="q"/><tv-search available="yes" supportedParams="q,season,ep{(numbers ? ",tvdbid" : "")}"/><movie-search available="yes" supportedParams="q{(numbers ? ",imdbid" : "")}"/></searching>
        <categories><category id="2000" name="Movies"><subcat id="2040" name="HD"/><subcat id="2045" name="UHD"/></category><category id="5000" name="TV"><subcat id="5040" name="HD"/></category></categories></caps>
        """;

    string Item(HttpContext c, string site, FakeRelease r, string key)
    {
        var size = (long)(r.Gb * 1e9);
        var host = site.StartsWith("away", StringComparison.Ordinal) ? "files.example" : c.Request.Host.Value;
        var link = $"{c.Request.Scheme}://{host}/{Name}/{site}/get/{r.Number}?apikey={WebUtility.UrlEncode(key)}";
        string Attr(string name, object value) => $"<{Name}:attr name=\"{name}\" value=\"{value}\"/>";
        var more = torrents ? Attr("seeders", r.Seeds) + Attr("peers", r.Seeds + 4) + Attr("infohash", FakeReleases.Hash(r)) + Attr("minimumratio", "1") + Attr("minimumseedtime", 432000) : Attr("usenetdate", Day(r)) + Attr("grabs", r.Seeds);
        var id = r.Title.Kind is TitleKind.Movie ? Attr("imdb", r.Title.ImdbId!.Replace("tt", "")) : Attr("tvdbid", r.Title.TvdbId!);
        return $"<item><title>{r.Name}</title><guid>{site}-{r.Number}</guid><pubDate>{Day(r)}</pubDate><enclosure url=\"{WebUtility.HtmlEncode(link)}\" length=\"{size}\" type=\"{(torrents ? "application/x-bittorrent" : "application/x-nzb")}\"/>{Attr("category", r.Category)}{Attr("size", size)}{more}{id}</item>";
    }

    static string Day(FakeRelease r) => DateTimeOffset.UtcNow.AddDays(-r.DaysOld).ToString("r", CultureInfo.InvariantCulture);
}

public sealed class FakeNewznab() : FakeStandard(false);
