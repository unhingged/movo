using System.Text.Json;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Whole.Tests;

/// <summary>Subtitles with every part real: they arrive with the film, follow it, and go with it.</summary>
public sealed class SubtitleTests
{
    const int Harbor = 101;

    static async Task<Whole> Open()
    {
        var h = await Whole.Open();
        await h.SetUp(subtitles: true);
        await h.Nora.Send("PUT", "/api/subtitles/settings", new { home = new[] { "hu" } }).Json();
        return h;
    }

    static void Offer(Whole h, int id, string release = "Made.Up", IReadOnlyList<FakeLine>? lines = null, int? season = null, int? episode = null, int film = Harbor, double minutes = 118)
    {
        lines ??= FakeWords.Lines("hu", film, minutes);
        h.Words.All.Add(new(id, film, "hu", () => lines.Bytes()) { Release = release, Season = season, Episode = episode });
    }

    static async Task<List<string>> Told(HttpClient who) => [.. (await who.Send("GET", "/api/notes").Json()).GetProperty("notes").EnumerateArray().Where(n => n.Text("kind") == "ready").Select(n => n.Text("text")!)];
    static List<string> Films(Whole h, string end) => [.. h.InLibrary.Where(f => f.EndsWith(end, StringComparison.Ordinal))];

    [Fact]
    public async Task They_are_there_when_the_message_comes_and_it_says_so_once()
    {
        await using var h = await Open();
        var aron = await h.Join("Aron", skips: true);
        Offer(h, 1);
        var id = (await aron.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        await h.Until(async () => (await Told(aron)).Count > 0);
        for (var i = 0; i < 3; i++) { await h.Round(); h.Clock.Ahead += TimeSpan.FromMinutes(2); }
        Assert.Equal(["The Quiet Harbor is ready to watch, with Hungarian subtitles"], await Told(aron));
        var film = Assert.Single(Films(h, ".mkv"));
        Assert.Equal([film[..^4] + ".hu.srt"], Films(h, ".srt"));
        Assert.Equal([1], h.Words.Counted);
        Assert.Contains("Hungarian subtitles found", (await h.Request(id)).ToString());
        // Only what they may see
        var detail = (await aron.Send("GET", "/api/subtitles/titles/m-101/hu").Json()).ToString();
        Assert.DoesNotContain(".srt", detail);
        Assert.DoesNotContain(h.Movies, detail);
    }

    [Fact]
    public async Task When_there_are_none_yet_the_film_is_told_and_later_the_subtitles()
    {
        await using var h = await Open();
        var aron = await h.Join("Aron", skips: true);
        var id = (await aron.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        await h.Until(async () => (await Told(aron)).Count > 0);
        Assert.Equal(["The Quiet Harbor is ready to watch. Hungarian subtitles come later"], await Told(aron));
        async Task<(int, int)> Lacks()
        {
            var list = await aron.Send("GET", "/api/library?subtitles=true").Json();
            return (list.GetProperty("total").GetInt32(), list.GetProperty("lacking").GetInt32());
        }

        Assert.Equal((1, 1), await Lacks());
        Offer(h, 1);
        h.Clock.Ahead += TimeSpan.FromHours(25);
        await h.Round();
        h.Clock.Ahead += TimeSpan.FromMinutes(3);
        for (var i = 0; i < 3; i++) await h.Round();
        Assert.Equal(["The Quiet Harbor: Hungarian subtitles are here now", "The Quiet Harbor is ready to watch. Hungarian subtitles come later"], await Told(aron));
        Assert.DoesNotContain(await Told(h.Nora), t => t.Contains("here now", StringComparison.Ordinal));
        Assert.Equal((0, 0), await Lacks());
    }

    [Fact]
    public async Task A_better_copy_of_the_film_gets_its_own_and_the_old_ones_go()
    {
        await using var h = await Open();
        Offer(h, 1);
        await h.Until((await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!, "ready");
        await h.Until(() => Task.FromResult(Films(h, ".srt").Count == 1));
        var old = new FileInfo(Path.Combine(Path.GetDirectoryName(h.Movies)!, Assert.Single(Films(h, ".mkv")))).Length;
        JsonElement better = default;
        await h.Until(async () => (better = await h.Nora.Send("GET", "/api/requests/title/m-101/better?kind=picture").Json()).GetProperty("offers").GetArrayLength() > 0);
        h.Torrents.Brings = name => new() { [name] = FakeFilm.Matroska(119, ["eng", "eng"]) };
        var swap = await h.Nora.Send("POST", "/api/requests/title/m-101/better", new { offerId = better.GetProperty("offers")[0].Text("id"), season = (int?)null, kind = "picture", old = (object?)null }).Json();
        await h.Until(swap.Text("requestId")!, "ready");
        for (var i = 0; i < 3; i++) await h.Round();
        var film = Assert.Single(Films(h, ".mkv"));
        Assert.NotEqual(old, new FileInfo(Path.Combine(Path.GetDirectoryName(h.Movies)!, film)).Length);
        Assert.Equal([film[..^4] + ".hu.srt"], Films(h, ".srt"));
        Assert.Equal("here", (await h.Nora.Send("GET", "/api/subtitles/titles/m-101").Json()).GetProperty("languages")[0].GetProperty("pieces")[0].Text("state"));
    }

    [Fact]
    public async Task A_film_that_is_deleted_takes_its_subtitles_along()
    {
        await using var h = await Open();
        Offer(h, 1);
        await h.Until((await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!, "ready");
        await h.Until(() => Task.FromResult(Films(h, ".srt").Count == 1));
        var here = (await h.Nora.Send("GET", "/api/titles/m-101").Json()).GetProperty("files").EnumerateArray().Select(f => f.GetProperty("size").GetInt64()).ToList();
        await h.Nora.Send("DELETE", $"/api/library/titles/m-101?files={here.Count}&size={here.Sum()}").Json();
        for (var i = 0; i < 3; i++) { await h.Round(); h.Clock.Ahead += TimeSpan.FromMinutes(10); }
        Assert.Empty(h.InLibrary);
        Assert.Empty((await h.Nora.Send("GET", "/api/subtitles/needs").Json()).EnumerateArray());
        await h.Restart();
        for (var i = 0; i < 2; i++) await h.Round();
        Assert.Empty(h.InLibrary);
    }

    [Fact]
    public async Task movo_goes_on_where_it_was_after_a_restart_at_any_moment()
    {
        await using var h = await Open();
        Offer(h, 1);
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        for (var i = 0; i < 40 && !(await h.State(id) == "ready" && Films(h, ".srt").Count == 1 && (await Told(h.Nora)).Count > 0); i++)
        {
            await h.Round();
            h.Clock.Ahead += TimeSpan.FromSeconds(5);
            await h.Restart();
        }

        for (var i = 0; i < 4; i++) { h.Clock.Ahead += TimeSpan.FromMinutes(2); await h.Round(); await h.Restart(); }
        Assert.Single(Films(h, ".srt"));
        Assert.Equal([1], h.Words.Counted);
        Assert.Single(await Told(h.Nora));
        // It signed in once: the password isn't sent again after every start
        Assert.True(h.Words.Asked.Count(a => a.StartsWith("POST login", StringComparison.Ordinal)) <= 2, string.Join('\n', h.Words.Asked));
    }
}
