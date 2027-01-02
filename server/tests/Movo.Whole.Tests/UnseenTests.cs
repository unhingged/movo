using System.Text.Json;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>The row "Here, and you haven't seen them", with a real library.</summary>
public sealed class UnseenTests
{
    static async Task<JsonElement[]> Unseen(HttpClient who) => [.. (await who.Send("GET", "/api/play/unseen?take=20").Json()).EnumerateArray()];

    static async Task<string[]> Ids(HttpClient who) => [.. (await Unseen(who)).Select(t => t.Text("id")!)];

    [Fact]
    public async Task The_newest_first_and_only_what_is_here()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var lili = await h.Join("Lili", Role.Viewer);
        Assert.Empty(await Unseen(h.Nora));

        foreach (var (name, day) in new[] { ("2061 (2019)/2061.mkv", 1), ("Salt Road (1978)/Salt.Road.mkv", 3) })
        {
            var path = Path.Combine(h.Movies, name);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            using (var f = File.Create(path)) f.SetLength(900_000_000);
            File.SetLastWriteTimeUtc(path, new DateTime(2025, 1, day, 3, 4, 5, DateTimeKind.Utc));
        }

        await h.Nora.Send("POST", "/api/library/scan").Json();
        await h.Once<ScanLoop>();
        var library = (await h.Nora.Send("GET", "/api/library").Json()).GetProperty("titles").EnumerateArray().Select(t => t.GetProperty("title").Text("id")!).ToArray();
        Assert.Equal(2, library.Length);
        // The same order as in the library, which begins with the newest
        Assert.Equal(library, await Ids(h.Nora));
        Assert.All(await Unseen(lili), t => Assert.Equal("here", t.GetProperty("standing").Text("kind")));

        // The large cards on a TV play a piece of each film, so whoever opens Home has them made
        var glimpses = h.App.Services.GetRequiredService<Movo.Play.Glimpses>();
        Assert.Empty(glimpses.Wanted());
        var best = (await h.Nora.Send("GET", "/api/play/unseen?take=60&order=best").Json()).EnumerateArray().Where(t => t.GetProperty("rating").ValueKind is JsonValueKind.Number && t.GetProperty("rating").GetDouble() > 0).Select(t => t.Text("id")!).ToArray();
        Assert.NotEmpty(best);
        Assert.Equal(best, glimpses.Wanted());

        // Nora has seen the newer one. For Lili nothing changes
        await h.Nora.Send("PUT", $"/api/play/titles/{library[0]}/watched", new { on = true }).Json();
        Assert.Equal([library[1]], await Ids(h.Nora));
        Assert.Equal(library, await Ids(lili));

        // The file of the other one vanishes from the disk
        Directory.Delete(Path.Combine(h.Movies, library[1] == "m-106" ? "2061 (2019)" : "Salt Road (1978)"), true);
        await h.Nora.Send("POST", "/api/library/scan").Json();
        await h.Once<ScanLoop>();
        Assert.Empty(await Ids(h.Nora));
        Assert.Equal([library[0]], await Ids(lili));
    }
}
