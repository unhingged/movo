using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>What the sheet "Find another copy" says about the old file is what happens to it.</summary>
public sealed class OldFileTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task The_old_file_stays_or_goes_as_the_sheet_says(bool before)
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        if (before)
        {
            var folder = Directory.CreateDirectory(Path.Combine(h.Movies, "The Quiet Harbor (2021)")).FullName;
            await File.WriteAllBytesAsync(Path.Combine(folder, "The.Quiet.Harbor.2021.720p.WEB-DL.H.264-OLD.mkv"), FakeFilm.Matroska(118, ["eng"]));
            // As large as a film: movo asks about one of a few kilobytes
            using (var film = File.OpenWrite(Path.Combine(folder, "The.Quiet.Harbor.2021.720p.WEB-DL.H.264-OLD.mkv"))) film.SetLength(900_000_000);
            await h.Until(async () => (await h.Nora.Send("GET", "/api/titles/m-101").Json()).GetProperty("standing").Text("kind") == "here");
        }
        else await h.Until((await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!, "ready");

        var old = Assert.Single(h.InLibrary, f => f.EndsWith(".mkv", StringComparison.Ordinal));
        System.Text.Json.JsonElement better = default;
        await h.Until(async () => (better = await h.Nora.Send("GET", "/api/requests/title/m-101/better?kind=picture").Json()).GetProperty("offers").GetArrayLength() > 0);
        Assert.Equal(before, better.GetProperty("stays").GetBoolean());

        var swap = await h.Nora.Send("POST", "/api/requests/title/m-101/better", new { offerId = better.GetProperty("offers")[0].Text("id"), season = (int?)null, kind = "picture" }).Json();
        await h.Until(swap.Text("requestId")!, "ready");
        var now = h.InLibrary.Where(f => f.EndsWith(".mkv", StringComparison.Ordinal)).ToList();
        Assert.Equal(before ? 2 : 1, now.Count);
        if (before) Assert.Contains(old, now);
    }
}
