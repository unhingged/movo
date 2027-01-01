using System.Net;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>A row of Home opened as a page, all of "More like this", what could upset somebody, and the best rated that somebody hasn't seen.</summary>
public sealed class RowsTests
{
    static Task<TitlePage> Row(HttpClient who, string key, string more = "") => who.Send("GET", $"/api/discover/rows/{key}{more}").Read<TitlePage>();
    static string[] Ids(IEnumerable<TitleCard> some) => [.. some.Select(t => t.Id)];

    // ---------- Rows ----------

    [Fact]
    public async Task Popular_now_opens_from_number_one()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var view = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        var page = await Row(aron, "trending");
        // Home leaves out what stands at its top. The page has everything, in the order of the week
        Assert.Equal(Ids(view.Popular), Ids(page.Titles));
        Assert.NotEqual(view.Rows.Single(r => r.Key == "trending").Titles[0].Id, page.Titles[0].Id);
        Assert.Equal((1, true), (page.Page, view.Rows.Single(r => r.Key == "trending").More));
        // Home asked for it already
        var asked = home.Tmdb.Asked.Count;
        await Row(aron, "trending");
        Assert.Equal(asked, home.Tmdb.Asked.Count);
    }

    [Theory]
    [InlineData("trending")]
    [InlineData("movies")]
    public async Task A_row_goes_on_page_after_page(string key)
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var first = await Row(aron, key);
        Assert.True(first.Pages > 1);
        List<string> all = [];
        for (var i = 1; i <= first.Pages; i++) all.AddRange(Ids((await Row(aron, key, $"?page={i}")).Titles));
        Assert.Equal(all.Distinct(), all);
        // Some have no poster, and those aren't shown
        Assert.InRange(all.Count, 21, first.Total);
        Assert.Empty((await Row(aron, key, $"?page={first.Pages + 1}")).Titles);
        foreach (var odd in new[] { 0, -7 }) Assert.Equal(Ids(first.Titles), Ids((await Row(aron, key, $"?page={odd}")).Titles));
        if (key == "movies") Assert.All(first.Titles, t => Assert.Equal(TitleKind.Movie, t.Kind));
    }

    [Fact]
    public async Task Coming_soon_is_one_page_by_day_without_what_is_here()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var row = (await aron.Send("GET", "/api/discover").Read<DiscoverView>()).Rows.Single(r => r.Key == "soon");
        var page = await Row(aron, "soon");
        Assert.Equal(["m-131", "m-132", "m-133"], Ids(page.Titles));
        Assert.Equal((1, 1, 3, false), (page.Page, page.Pages, page.Total, row.More));
        Assert.All(page.Titles, t => Assert.NotNull(t.Comes));
        Assert.Empty((await Row(aron, "soon", "?page=2")).Titles);
        await home.Data(async db => { db.Add(new HeldTitle { TitleId = "m-132", Kind = TitleKind.Movie, Name = "Early", AddedAt = DateTimeOffset.UtcNow, FoundAt = DateTimeOffset.UtcNow }); return await db.SaveChangesAsync(); });
        Assert.Equal(["m-131", "m-133"], Ids((await Row(aron, "soon")).Titles));
    }

    /// <summary>Titles of the library that nobody has to look for: each one a day older than the one before.</summary>
    static Task<int> Hold(Home home, int from, int count, Func<int, double?>? rating = null) => home.Data(async db =>
    {
        for (var i = 0; i < count; i++)
        {
            var (id, at) = ($"m-{from + i}", DateTimeOffset.UtcNow.AddDays(-i));
            db.Add(new Known { Id = id, Kind = TitleKind.Movie, Name = $"Number {i}", Year = 2000, Rating = rating is null ? 5 : rating(i), Poster = "/p.jpg", At = at });
            db.Add(new HeldTitle { TitleId = id, Kind = TitleKind.Movie, Name = $"Number {i}", AddedAt = at, FoundAt = at });
        }

        return await db.SaveChangesAsync();
    });

    [Fact]
    public async Task New_in_the_library_opens_as_the_whole_library_the_newest_first()
    {
        await using var home = await Home.Start();
        await Hold(home, 5000, 12);
        var aron = await home.App.SignIn("Aron");
        async Task<DiscoverRow> New() => (await aron.Send("GET", "/api/discover").Read<DiscoverView>()).Rows.Single(r => r.Key == "new");
        Assert.Equal((12, false), await New() is var few ? (few.Titles.Count, few.More) : default);
        await Hold(home, 6000, 73);
        Assert.Equal((12, true), await New() is var row ? (row.Titles.Count, row.More) : default);

        var pages = new[] { await Row(aron, "new"), await Row(aron, "new", "?page=2"), await Row(aron, "new", "?page=3") };
        Assert.Equal([40, 40, 5], pages.Select(p => p.Titles.Count));
        Assert.All(pages, p => Assert.Equal((3, 85), (p.Pages, p.Total)));
        var all = Ids(pages.SelectMany(p => p.Titles));
        Assert.Equal(all.Distinct(), all);
        Assert.Equal(row.Titles.Select(t => t.Id), all[..12]);
        Assert.Empty((await Row(aron, "new", "?page=4")).Titles);
        // It is their own library, so it needs nobody else
        home.Tmdb.Down = true;
        Assert.Equal(40, (await Row(aron, "new")).Titles.Count);
    }

    [Fact]
    public async Task There_are_only_these_rows()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        foreach (var key in new[] { "nonsense", "Trending", "popular" }) Assert.Equal("missing", (await aron.Send("GET", $"/api/discover/rows/{key}").Problem()).Code);
        Assert.Equal(HttpStatusCode.Unauthorized, (await home.App.Browser().GetAsync("/api/discover/rows/trending")).StatusCode);
        home.Tmdb.Down = true;
        foreach (var key in new[] { "trending", "movies", "series", "soon" }) Assert.Equal("away", (await aron.Send("GET", $"/api/discover/rows/{key}").Problem()).Code);
    }

    // ---------- More like this ----------

    [Theory]
    [InlineData("m-101")]
    [InlineData("s-201")]
    public async Task All_similar_titles_begin_with_the_eight_of_the_row(string id)
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var row = await aron.Send("GET", $"/api/titles/{id}/like").Read<List<TitleCard>>();
        var asked = home.Tmdb.Asked.Count;
        var page = await aron.Send("GET", $"/api/titles/{id}/alike").Read<TitlePage>();
        Assert.Equal(Ids(row), Ids(page.Titles)[..8]);
        Assert.InRange(page.Titles.Count, 9, 40);
        Assert.Equal((1, page.Titles.Count, 1), (page.Page, page.Total, page.Pages));
        Assert.Equal(asked, home.Tmdb.Asked.Count);
        Assert.Empty((await aron.Send("GET", $"/api/titles/{id}/alike?page=2").Read<TitlePage>()).Titles);
        Assert.True((await aron.Send("GET", $"/api/titles/{id}").Read<TitleView>()).Alike);
        Assert.Equal("missing", (await aron.Send("GET", "/api/titles/m-999999/alike").Problem()).Code);
    }

    // ---------- The age and what could upset somebody ----------

    [Fact]
    public async Task What_leads_Home_says_for_what_age_it_is()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var view = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.All(view.Lead, t => Assert.NotNull(t.Age));
        var first = view.Lead[0];
        Assert.Equal((await aron.Send("GET", $"/api/titles/{first.Id}").Read<TitleView>()).Age, first.Age);
        Assert.All(view.Rows.SelectMany(r => r.Titles), t => Assert.Null(t.Age));
    }

    [Fact]
    public async Task What_is_new_in_the_library_says_for_what_age_it_is_as_far_as_movo_knows()
    {
        await using var home = await Home.Start();
        home.Movie("Glass Orchard (2023)/Glass Orchard (2023).mkv");
        home.Episode("Low Tide/Low Tide S01E01.mkv");
        await home.Both();
        // Nobody has asked about this one yet, and Home doesn't either
        await Hold(home, 5000, 1);
        var aron = await home.App.SignIn("Aron");
        foreach (var t in new[] { "m-103", "s-201" }) await aron.Send("GET", $"/api/titles/{t}").Read<TitleView>();
        var asked = home.Tmdb.Asked.Count(a => a.Contains("5000"));
        var view = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        var fresh = view.Rows.Single(r => r.Key == "new").Titles.ToDictionary(t => t.Id);
        foreach (var t in new[] { "m-103", "s-201" }) Assert.Equal((await aron.Send("GET", $"/api/titles/{t}").Read<TitleView>()).Age, Assert.IsType<AgeRating>(fresh[t].Age));
        Assert.Null(fresh["m-5000"].Age);
        Assert.Equal(asked, home.Tmdb.Asked.Count(a => a.Contains("5000")));
        // The other rows say nothing about it, and there isn't even an empty field
        var soon = (await aron.Send("GET", "/api/discover").Read<System.Text.Json.JsonElement>()).GetProperty("rows").EnumerateArray().Single(r => r.GetProperty("key").GetString() == "soon");
        Assert.DoesNotContain("\"age\"", soon.GetRawText(), StringComparison.Ordinal);
        Assert.DoesNotContain("\"awards\"", soon.GetRawText(), StringComparison.Ordinal);
    }

    [Theory]
    // In words, once each, and what is no word is left out
    [InlineData("m-115", "Violence|Strong language")]
    // The letters of American television
    [InlineData("s-201", "Violence|Strong language")]
    // Only in Hungarian, on a page that is in English
    [InlineData("m-107", "")]
    // No list at all, nothing, and a number in it
    [InlineData("m-109", "")]
    [InlineData("m-105", "")]
    [InlineData("m-103", "Nudity")]
    [InlineData("m-101", "")]
    [InlineData("m-130", "")]
    public async Task What_could_upset_somebody_is_said_in_words(string id, string says)
    {
        await using var fair = await Fair.Start();
        var page = await fair.Page(id);
        Assert.Equal(says, string.Join('|', page.Warnings));
        // It was said once, and "nothing" is an answer too
        await fair.Page(id);
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith(id[0] == 'm' ? $"movie/{id[2..]}?" : $"tv/{id[2..]}?", StringComparison.Ordinal));
    }

    [Fact]
    public async Task An_answer_of_an_older_movo_is_asked_for_once_more()
    {
        await using var fair = await Fair.Start();
        await fair.Page("m-115");
        Assert.Equal(1, await fair.Rows(async db =>
        {
            var row = await db.Set<Answer>().SingleAsync(a => a.Key.StartsWith("movie/115?"));
            var older = System.Text.RegularExpressions.Regex.Replace(row.Json, ",\"warnings\":\\[[^\\]]*\\]", "");
            Assert.NotEqual(row.Json, older);
            row.Json = older;
            return await db.SaveChangesAsync();
        }));
        fair.Tmdb.Asked.Clear();
        // Nobody answers: the page is there as before
        fair.Tmdb.Down = true;
        var page = await fair.Page("m-115");
        Assert.Equal((0, 6), (page.Warnings.Count, page.Cast.Count is > 0 ? 6 : 0));
        fair.Tmdb.Down = false;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        Assert.Equal(["Violence", "Strong language"], (await fair.Page("m-115")).Warnings);
        await fair.Page("m-115");
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("movie/115?", StringComparison.Ordinal));
    }

    // ---------- What else there is to watch, and pictures for it ----------

    [Fact]
    public async Task Trailers_come_first_and_then_a_few_of_each_kind()
    {
        await using var fair = await Fair.Start();
        var page = await fair.Page("m-103");
        // Nobody who asks in English gets a French one, at most three are of one kind, and eight are enough
        Assert.Equal(["Trailer fake-103xyz", "Trailer early-103xyz", "Trailer magyar-103", "Teaser tease-103", "Clip clip-103-a", "Clip clip-103-b", "Clip clip-103-c", "Featurette feature-103"], page.Videos.Select(v => $"{v.Kind} {v.Key}"));
        Assert.Equal(page.Trailers.Select(t => (t.Key, t.Name, t.Language, t.Official)), page.Videos.Take(3).Select(v => (v.Key, v.Name, v.Language, v.Official)));
        Assert.Equal(("The fog", "Featurette"), (page.Videos[4].Name, page.Videos[7].Name));
        var hungarian = await fair.Page("m-103", "hu");
        Assert.Equal("clip-103-hu", hungarian.Videos.First(v => v.Kind is VideoKind.Clip).Key);
        Assert.Equal(["Trailer", "Trailer", "Trailer", "Teaser"], (await fair.Page("m-115")).Videos.Select(v => v.Kind.ToString()));
        // A second look needs nobody
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("movie/103?", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Up_to_four_more_wide_pictures_without_words_on_them()
    {
        await using var fair = await Fair.Start();
        var aron = await fair.App.SignIn("Aron");
        Assert.Equal((4, 2, 0), ((await fair.Page("m-101")).Scenes, (await fair.Page("m-115")).Scenes, (await fair.Page("m-130")).Scenes));
        fair.Tmdb.Pictures.Clear();
        async Task<HttpStatusCode> Look(string id, int n) { using var got = await aron.GetAsync($"/api/art/{id}/scene/{n}"); return got.StatusCode; }
        for (var n = 1; n <= 4; n++) Assert.Equal(HttpStatusCode.OK, await Look("m-101", n));
        // The best liked first. Not the one at the top, and not the one with words
        Assert.Equal(["w1280/b-101-7.png", "w1280/b-101-6.png", "w1280/b-101-5.png", "w1280/b-101-4.png"], fair.Tmdb.Pictures);
        foreach (var (id, n) in new[] { ("m-101", 5), ("m-101", 0), ("m-101", -1), ("m-115", 3), ("m-130", 1) }) Assert.Equal(HttpStatusCode.NotFound, await Look(id, n));
        Assert.Equal(HttpStatusCode.Unauthorized, (await fair.App.Browser().GetAsync("/api/art/m-101/scene/1")).StatusCode);
    }

    // ---------- The best rated ----------

    [Fact]
    public async Task The_best_rated_come_first_and_a_ten_from_three_people_does_not()
    {
        await using var home = await Home.Start();
        // m-104 has 5.1 from three people. Nobody has heard of the others, so nobody rated them
        foreach (var file in new[] { "The Quiet Harbor (2021)", "The Quiet Harbor (1994)", "Glass Orchard (2023)", "Glass Orchard (2008)", "House of Stone (2020)" }) home.Movie($"{file}/{file}.mkv");
        await home.Both();
        await Hold(home, 5000, 3, i => i == 0 ? null : 10 - i);
        var aron = await home.App.SignIn("Aron");
        var catalogue = home.App.Services.GetRequiredService<ICatalogue>();
        var who = new Caller("aron", "Aron", Role.Member, "");
        var best = await catalogue.Best(60, [], who);
        Assert.Equal(["m-107", "m-103", "m-101", "m-102", "m-5001", "m-5002", "m-104", "m-5000"], Ids(best));
        Assert.Equal(["m-103", "m-101"], Ids(await catalogue.Best(2, ["m-107"], who)));
        // What movo knows it says at once, and it asks nobody
        await aron.Send("GET", "/api/titles/m-103").Read<TitleView>();
        var asked = home.Tmdb.Asked.Count;
        best = await catalogue.Best(60, [], who);
        Assert.Equal((131, true), (best[1].Minutes, best[1].HasLettering));
        Assert.Equal((null, false), (best[4].Minutes, best[4].HasLettering));
        Assert.Equal(asked, home.Tmdb.Asked.Count);
    }
}
