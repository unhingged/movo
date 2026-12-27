using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>A download whose name promises less than what is in it.</summary>
public sealed class PackTests
{
    [Fact]
    public async Task A_season_that_comes_along_without_a_word_isnt_filed_before_somebody_says_yes()
    {
        await using var h = await Whole.Open();
        await h.SetUp(torrents: false, usenet: true);
        h.Usenet.Brings = _ => Enumerable.Range(0, 12).ToDictionary(e => $"Low.Tide.S0{e / 6 + 1}E{e % 6 + 1:00}.1080p.WEB-DL.mkv", _ => FakeFilm.Matroska(52, ["eng"]));
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "s-201", seasons = new[] { 1 } }).Json()).Text("requestId")!;
        for (var i = 0; i < 25; i++) { await h.Round(); h.Clock.Ahead += TimeSpan.FromSeconds(5); }
        Assert.DoesNotContain(h.InLibrary, f => f.Contains("Season 02", StringComparison.Ordinal));
        // Either a check asks about season 2, or season 1 is filed and season 2 stays where it is
        var r = (await h.Request(id)).GetProperty("request");
        Assert.True(r.Text("state") == "ready" && h.InLibrary.Length == 6 || r.GetProperty("stuck").Text("code") == "check", r.ToString());
    }
}
