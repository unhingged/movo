using System.Text.Json;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>A folder with a quality of its own, with every part real: from the folder's page to the release movo takes.</summary>
public sealed class FolderQualityTests
{
    static async Task<string> MoviesOf(Whole h) => (await h.Nora.Send("GET", "/api/library/folders").Json()).EnumerateArray().Single(f => f.Text("kind") == "movie").Text("id")!;
    static Task Folder(Whole h, string id, string quality) => h.Nora.Send("PUT", $"/api/library/folders/{id}?read=false", new { path = h.Movies, kind = "movie", qualityId = quality }).Json();
    static async Task<(string? Default, string? Folder)> Counts(Whole h, string request) => (await h.Request(request)).GetProperty("choices") is var c ? (c.Text("default"), c.Text("folder")) : default;

    [Fact]
    public async Task This_title_its_folder_and_the_household()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var aron = await h.Join("Aron");
        var id = (await aron.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        Assert.Equal(("tv", null), await Counts(h, id));
        var folder = await MoviesOf(h);
        await Folder(h, folder, "small");
        Assert.Equal(("small", h.Movies), await Counts(h, id));
        // The one on the title itself comes first, and the page still says what its folder would take
        await h.Nora.Send("PATCH", $"/api/requests/{id}", new { qualityId = "best" }).Json();
        Assert.Equal("best", (await h.Request(id)).GetProperty("wish").Text("qualityId"));
        Assert.Equal(("small", h.Movies), await Counts(h, id));
        await Folder(h, folder, "");
        Assert.Equal(("tv", null), await Counts(h, id));
    }

    [Fact]
    public async Task One_of_your_own_that_a_folder_uses_stays()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var own = (await h.Nora.Send("POST", "/api/quality/own", new { name = "Only 4K", resolutions = new[] { 2160 }, wantsHdr = true, movieBest = 20, movieMost = 35, episodeBest = 5.5, episodeMost = 12 }).Json()).Text("id")!;
        var folder = await MoviesOf(h);
        await Folder(h, folder, own);
        using var refused = await h.Nora.Send("DELETE", $"/api/quality/own/{own}");
        var why = JsonDocument.Parse(await refused.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(("in-use", $"{h.Movies} uses it. Choose another one there first."), (why.Text("code"), why.Text("message")));
        await Folder(h, folder, "");
        await h.Nora.Send("DELETE", $"/api/quality/own/{own}").Json();
    }

    /// <summary>0.1.1 had the column and never used it. Whoever updates gets what the household chose, as before, whatever stands there.</summary>
    [Theory]
    [InlineData(null)]
    [InlineData("left over from somewhere")]
    public async Task The_folders_of_an_older_movo_go_on_as_before(string? left)
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        await h.Restart(() =>
        {
            using var file = new SqliteConnection($"Data Source={Path.Combine(h.Data, "movo.db")};Pooling=False");
            file.Open();
            using var set = file.CreateCommand();
            set.CommandText = "UPDATE CatalogueFolders SET QualityId = $q";
            set.Parameters.AddWithValue("$q", (object?)left ?? DBNull.Value);
            Assert.Equal(2, set.ExecuteNonQuery());
        });
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        Assert.Equal(("tv", null), await Counts(h, id));
        await h.Until(id, "ready");
        await Folder(h, await MoviesOf(h), "small");
        Assert.Equal("small", (await h.Nora.Send("GET", "/api/library/folders").Json()).EnumerateArray().Single(f => f.Text("kind") == "movie").Text("qualityId"));
    }

    [Theory]
    [InlineData("0.1.1")]
    public void A_whole_older_database_grows_and_keeps_its_folders(string version)
    {
        var at = Directory.CreateTempSubdirectory("movo-folder-").FullName;
        try
        {
            var path = Path.Combine(at, "movo.db");
            Stored.Fill(path, version);
            var before = Stored.Rows(version)["CatalogueFolders"].Select(r => (string)r["Id"]!).Order().ToList();
            using var db = Stored.Open(path);
            db.Database.OpenConnection();
            Growth.Run(db);
            Assert.Equal(before, db.Set<Catalogue.Folder>().Select(f => f.Id).AsEnumerable().Order());
        }
        finally { Directory.Delete(at, true); }
    }
}
