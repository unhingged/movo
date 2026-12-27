using System.Globalization;
using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes;

/// <summary>A plain RSS feed of torrents, made up: /feed/new.xml?key=… is the good one, /feed/page a web page, /feed/empty.xml has nothing in it.</summary>
public sealed class FakeFeed : IOutside
{
    public string Name => "feed";

    /// <summary>How many of the newest are in it. A test adds one.</summary>
    public int Shown { get; set; } = 40;

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/new.xml", (HttpContext c, string? key) => key?.Contains("wrong") == true ? Results.Text("no", statusCode: 401) : Results.Content(Rss(string.Concat(FakeReleases.All.Take(Shown).Reverse().Select(r =>
            $"<item><title>{r.Name}</title><link>{WebUtility.HtmlEncode($"{c.Request.Scheme}://{c.Request.Host}/feed/get/{r.Number}?key={key}")}</link><description>Size: {(r.Gb * 1e9 / 1073741824).ToString("0.00", CultureInfo.InvariantCulture)} GiB, Seeders: {r.Seeds}</description><pubDate>{DateTimeOffset.UtcNow.AddHours(-r.Number):r}</pubDate></item>"))
            + "<item><title>Some album (2024) FLAC</title><link>http://localhost/music</link></item><item><link>nothing with no name</link></item>"), "application/rss+xml"));
        at.MapGet("/empty.xml", () => Results.Content(Rss(""), "application/rss+xml"));
        at.MapGet("/page", () => Results.Content("<!doctype html><html><body>What's new</body></html>", "text/html"));
        at.MapGet("/get/{number:int}", (int number) => Results.File(FakeReleases.Torrent(FakeReleases.All[number - 1]), "application/x-bittorrent"));
    }

    static string Rss(string items) => $"<?xml version=\"1.0\"?><rss version=\"2.0\"><channel><title>New here</title>{items}</channel></rss>";
}
