using System.Text.Json;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>The one line about a title at the top of Home, and whether it has a short piece of film.</summary>
public sealed class NewsTests
{
    static readonly TimeZoneInfo Budapest = TimeZoneInfo.FindSystemTimeZoneById("Europe/Budapest");
    // A Thursday, half past midnight in Budapest and still Wednesday in Greenwich
    static readonly DateTimeOffset Now = new(2026, 12, 30, 23, 30, 0, TimeSpan.Zero);

    static string? Added(double hoursAgo) => News.Of(Now.AddHours(-hoursAgo), null, Now, Budapest);
    static string? Airs(string day, int season = 2, int episode = 4, DateTimeOffset? added = null) => News.Of(added, new Episode(season, episode, null, day, null, null), Now, Budapest);

    [Fact]
    public void How_long_it_is_here_goes_by_the_days_of_the_place_where_movo_is()
    {
        Assert.Equal("Here since today", Added(0.4));
        Assert.Equal("Here since yesterday", Added(0.6));
        Assert.Equal("Here since yesterday", Added(24.4));
        Assert.Equal("Here since Tuesday", Added(24.6));
        Assert.Equal("Here since Friday", Added(6 * 24));
        Assert.Null(Added(7 * 24));
        // A clock that was wrong once
        Assert.Null(Added(-48));
        Assert.Null(News.Of(null, null, Now, Budapest));
    }

    [Fact]
    public void What_comes_next_is_only_said_when_the_day_is_known()
    {
        Assert.Equal("A new season starts on 15 January", Airs("2027-01-15", 3, 1));
        Assert.Equal("It starts on 15 January", Airs("2027-01-15", 1, 1));
        Assert.Equal("The next episode comes on Friday", Airs("2027-01-01"));
        Assert.Equal("The next episode comes on 7 January", Airs("2027-01-07"));
        // Today it may be out and may not be, and what is far away can still change
        foreach (var none in new[] { "2026-12-31", "2026-12-01", "2027-02-15", "", "soon" }) Assert.Null(Airs(none));
        Assert.Null(Airs("2027-06-01", 3, 1));
        // Specials belong to no season
        Assert.Null(Airs("2027-01-15", 0, 1));
        // A new season is the larger news, a next episode the smaller one
        Assert.Equal("A new season starts on 15 January", Airs("2027-01-15", 3, 1, Now));
        Assert.Equal("Here since today", Airs("2027-01-01", added: Now));
    }

    [Fact]
    public async Task Discover_says_both_and_asks_only_for_what_stands_at_the_top()
    {
        await using var home = await Home.Start();
        home.Movie("The Quiet Harbor (2021)/The Quiet Harbor (2021).mkv");
        home.Movie("The Quiet Harbor (1994)/The Quiet Harbor (1994).mkv");
        await home.Both();
        await home.Data(db => { foreach (var t in db.Set<HeldTitle>()) t.AddedAt = DateTimeOffset.UtcNow; return db.SaveChangesAsync(); });
        var aron = await home.App.SignIn("Aron");
        var before = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        var fresh = before.Rows.Single(r => r.Key == "new").Titles;
        Assert.NotEmpty(fresh);
        Assert.All(before.Lead.Concat(before.Rows.SelectMany(r => r.Titles)), t => Assert.False(t.Glimpse));
        Assert.All(fresh.Where(t => t.Id.StartsWith('m')), t => Assert.Equal("Here since today", t.News));
        // Only films of the library can have one, and none is asked for twice on one page
        Assert.Equal(fresh.Select(t => t.Id).Order(), home.Glimpses.Asked.Distinct().Order());
        Assert.Equal(home.Glimpses.Asked.Count, home.Glimpses.Asked.Distinct().Count());

        home.Glimpses.Some.Add(fresh[0].Id);
        var after = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.All(after.Lead.Concat(after.Rows.SelectMany(r => r.Titles)), t => Assert.Equal(t.Id == fresh[0].Id, t.Glimpse));
        // A title nobody has yet has no such line, unless its next season has a day
        Assert.All(after.Lead.Where(t => t.Id.StartsWith('m') && fresh.All(f => f.Id != t.Id)), t => Assert.Null(t.News));
    }

    [Fact]
    public async Task Every_card_says_whether_there_is_a_piece_wherever_it_comes_from()
    {
        await using var home = await Home.Start();
        home.Movie("The Quiet Harbor (2021)/The Quiet Harbor (2021).mkv");
        home.Movie("Glass Orchard (2023)/Glass Orchard (2023).mkv");
        await home.Both();
        // Every second title has one, whatever its page is
        for (var id = 1; id < 400; id += 2) home.Glimpses.Some.UnionWith([$"m-{id}", $"s-{id}"]);
        var nora = await home.App.SignIn("Nora");
        var haru = (await nora.Send("GET", "/api/discover/search?q=haru%20minase").Read<SearchView>()).People.Single().Id;
        string[] from =
        [
            "/api/library", "/api/library?genre=Drama", "/api/library?q=quiet", "/api/discover/find?kind=movie", "/api/discover/find?genre=Drama", "/api/discover/search?q=quiet", "/api/discover/search?q=haru",
            "/api/discover/known", $"/api/discover/people/{haru}", "/api/titles/m-101/like", "/api/titles/m-101/alike", "/api/discover/rows/trending", "/api/discover/rows/new", "/api/titles/m-116/collection", "/api/titles/m-101", "/api/titles/s-201",
        ];
        foreach (var address in from)
        {
            var cards = Cards((await nora.Send("GET", address).Read<JsonElement>())).ToList();
            Assert.True(cards.Count > 0, $"{address} has no card in it");
            Assert.All(cards, c => Assert.True(home.Glimpses.Some.Contains(c.Id) == c.Glimpse, $"{c.Id} in {address}"));
        }

        // Only the top of Home makes movo cut one next. A look at a list doesn't
        Assert.Empty(home.Glimpses.Asked);
    }

    /// <summary>Whatever looks like a title in an answer, however deep it is.</summary>
    static IEnumerable<(string Id, bool Glimpse)> Cards(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.Array => e.EnumerateArray().SelectMany(Cards),
        JsonValueKind.Object => (e.TryGetProperty("standing", out _) ? new[] { (e.GetProperty("id").GetString()!, e.TryGetProperty("glimpse", out var g) && g.GetBoolean()) } : []).Concat(e.EnumerateObject().SelectMany(p => Cards(p.Value))),
        _ => [],
    };
}
