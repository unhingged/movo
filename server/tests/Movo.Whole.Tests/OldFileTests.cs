using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>What the sheet "Find another copy" and the page of a request say about the old file is what happens to it.</summary>
public sealed class OldFileTests
{
    /// <summary>From before movo, with a yes and without one, and one movo brought.</summary>
    [Theory]
    [InlineData(true, true)]
    [InlineData(true, false)]
    [InlineData(false, false)]
    public async Task The_old_file_stays_or_goes_as_the_sheet_says(bool before, bool yes)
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
        Assert.False(better.GetProperty("stays").GetBoolean());
        var shown = better.GetProperty("old");
        Assert.Equal(before ? (Path.GetFileName(old), 900_000_000L) : (null, 0), shown.ValueKind is System.Text.Json.JsonValueKind.Null ? (null, 0) : (Path.GetFileName(shown.Text("path")), shown.GetProperty("size").GetInt64()));

        var swap = await h.Nora.Send("POST", "/api/requests/title/m-101/better", new { offerId = better.GetProperty("offers")[0].Text("id"), season = (int?)null, kind = "picture", old = yes ? shown : (object?)null }).Json();
        var id = swap.Text("requestId")!;
        await h.Until(id, "ready");
        var now = h.InLibrary.Where(f => f.EndsWith(".mkv", StringComparison.Ordinal)).ToList();
        Assert.Equal(before && !yes ? 2 : 1, now.Count);
        if (before) Assert.Equal(!yes, now.Contains(old));
        var page = await h.Nora.Send("GET", $"/api/requests/{id}").Json();
        Assert.Equal(yes, page.GetProperty("request").GetProperty("steps").ToString().Contains($"{Path.GetFileName(old)}, 0.9 GB, is deleted. Nora said so"));
        Assert.Equal(System.Text.Json.JsonValueKind.Null, page.GetProperty("both").ValueKind);
        if (!yes) return;
        await h.Until(async () => (await h.Nora.Send("GET", "/api/server/history").Json()).ToString().Contains("Nora replaced a film from before movo"));
        var title = (await h.Nora.Send("GET", "/api/titles/m-101").Json()).ToString();
        Assert.DoesNotContain("OLD.mkv", title);
    }

    /// <summary>The file changed while the new one was on its way, so movo keeps both and asks. The answer is about the file as it is then.</summary>
    [Fact]
    public async Task One_that_changed_stays_until_somebody_says_yes_again()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var mine = Path.Combine(Directory.CreateDirectory(Path.Combine(h.Movies, "The Quiet Harbor (2021)")).FullName, "The.Quiet.Harbor.2021.720p.WEB-DL.H.264-OLD.mkv");
        await File.WriteAllBytesAsync(mine, FakeFilm.Matroska(118, ["eng"]));
        using (var film = File.OpenWrite(mine)) film.SetLength(900_000_000);
        await h.Until(async () => (await h.Nora.Send("GET", "/api/titles/m-101").Json()).GetProperty("standing").Text("kind") == "here");
        System.Text.Json.JsonElement better = default;
        await h.Until(async () => (better = await h.Nora.Send("GET", "/api/requests/title/m-101/better?kind=picture").Json()).GetProperty("offers").GetArrayLength() > 0);
        var id = (await h.Nora.Send("POST", "/api/requests/title/m-101/better", new { offerId = better.GetProperty("offers")[0].Text("id"), season = (int?)null, kind = "picture", old = better.GetProperty("old") }).Json()).Text("requestId")!;
        File.SetLastWriteTimeUtc(mine, DateTime.UtcNow.AddDays(-1));
        await h.Until(id, "ready");
        await h.Until(async () => (await h.Nora.Send("GET", $"/api/requests/{id}").Json()).Text("both") is not null);
        Assert.True(File.Exists(mine));
        await h.Until(async () => (await h.Nora.Send("GET", "/api/notes").Json()).GetProperty("notes").EnumerateArray().Any(n => n.Text("text") == "Two copies of The Quiet Harbor are here. Should the old one go?"));

        using (var no = await h.Nora.Send("POST", $"/api/requests/{id}/old", new { delete = better.GetProperty("old") })) Assert.Equal(422, (int)no.StatusCode);
        Assert.True(File.Exists(mine));
        await h.Nora.Send("POST", $"/api/requests/{id}/old", new { delete = (await h.Nora.Send("GET", $"/api/requests/{id}").Json()).GetProperty("old") }).Json();
        Assert.False(File.Exists(mine));
        Assert.Single(h.InLibrary, f => f.EndsWith(".mkv", StringComparison.Ordinal));
        Assert.Null((await h.Nora.Send("GET", $"/api/requests/{id}").Json()).Text("both"));
    }
}
