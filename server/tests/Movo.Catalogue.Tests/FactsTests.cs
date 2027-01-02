using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>What else the page of a title says, from the one question to TMDB that is asked anyway.</summary>
public sealed class FactsTests
{
    [Fact]
    public async Task The_page_has_the_facts_for_the_country_of_the_home()
    {
        await using var fair = await Fair.Start();
        var nora = await fair.Nora();
        await nora.Send("PUT", "/api/catalogue/region", new CatalogueRegion("HU")).Read<CatalogueView>();
        fair.Tmdb.Asked.Clear();
        var film = await fair.Page("m-115");
        Assert.Equal(("Nobody told them about Desert Kings.", TitleStatus.Released, new AgeRating("16", "HU"), new CollectionPart("Desert Kings", 1, 2)), (film.Tagline, film.Status, film.Age, film.Collection));
        Assert.Equal(["United States of America"], film.Countries);
        Assert.Equal(["Lantern Pictures", "Two Doors Film"], film.Studios);
        Assert.Empty(film.Networks);
        // Renting it isn't streaming
        Assert.Equal(("HU", "JustWatch"), (film.Streaming!.Country, film.Streaming.Credit));
        Assert.Equal([new Choice("14", "Reel One")], film.Streaming.Services);
        Assert.Equal(1, fair.Tmdb.Asked.Count(a => a.StartsWith("movie/115?", StringComparison.Ordinal)));

        var series = await fair.Page("s-201");
        Assert.Equal((TitleStatus.Returning, new AgeRating("16", "HU"), (CollectionPart?)null), (series.Status, series.Age, series.Collection));
        Assert.Equal(["Channel Nine"], series.Networks);
        // Hungary has printed nothing on this one, so it says whose word it is
        Assert.Equal(new AgeRating("PG-13", "US"), (await fair.Page("m-108")).Age);
        var bare = await fair.Page("m-130");
        Assert.Equal((null, "Nobody told them about Untitled Lake Film."), (bare.Age, bare.Tagline));
        Assert.Null((await fair.Page("m-111")).Tagline);

        // Another country: the page asks once more, and nothing else does
        await nora.Send("PUT", "/api/catalogue/region", new CatalogueRegion("US")).Read<CatalogueView>();
        fair.Tmdb.Asked.Clear();
        film = await fair.Page("m-115");
        Assert.Equal(new AgeRating("PG-13", "US"), film.Age);
        // What the subscription has comes before what has ads
        Assert.Equal(["Lantern", "Home Cinema Club", "Popcorn Plus"], film.Streaming!.Services.Select(s => s.Name));
        await fair.Page("m-115");
        Assert.Single(fair.Tmdb.Asked);
        await nora.Send("PUT", "/api/catalogue/region", new CatalogueRegion("NZ")).Read<CatalogueView>();
        film = await fair.Page("m-115");
        Assert.Equal((new AgeRating("PG-13", "US"), null), (film.Age, film.Streaming));
    }

    [Fact]
    public async Task Trailers_are_in_the_language_of_the_browser_first_and_never_more_than_three()
    {
        await using var fair = await Fair.Start();
        TrailerView official = new("fake-115xyz", "Official Trailer", "en", true), early = new("early-115xyz", "By somebody", "en", false), hungarian = new("magyar-115", "Magyar előzetes", "hu", true);
        Assert.Equal([official, early, hungarian], (await fair.Page("m-115")).Trailers);
        var page = await fair.Page("m-115", "hu-HU,hu;q=0.9,en;q=0.5");
        Assert.Equal([hungarian, official, early], page.Trailers);
        // The page as it is today has its one link, and that stays English
        Assert.Equal("https://www.youtube.com/watch?v=fake-115xyz", page.Trailer);
        Assert.Equal(2, (await fair.Page("m-111")).Trailers.Count);
    }

    [Fact]
    public async Task The_films_of_a_collection_come_in_order_with_where_each_one_stands()
    {
        await using var fair = await Fair.Start();
        var aron = await fair.App.SignIn("Aron");
        var all = await aron.Send("GET", "/api/titles/m-116/collection").Read<CollectionView>();
        Assert.Equal(("Desert Kings", "m-115 m-116 m-9900"), (all.Name, string.Join(' ', all.Titles.Select(t => t.Id))));
        Assert.All(all.Titles, t => Assert.Equal(StandingKind.None, t.Standing.Kind));
        await aron.Send("GET", "/api/titles/m-115/collection").Read<CollectionView>();
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("collection/900", StringComparison.Ordinal));
        Assert.Equal("missing", (await aron.Send("GET", "/api/titles/m-101/collection").Problem()).Code);
        Assert.Equal("missing", (await aron.Send("GET", "/api/titles/s-201/collection").Problem()).Code);
        Assert.Equal("missing", (await aron.Send("GET", "/api/titles/nonsense/collection").Problem()).Code);
        Assert.Equal("signed-out", (await fair.App.Browser().Send("GET", "/api/titles/m-116/collection").Problem()).Code);
    }

    [Fact]
    public async Task A_page_says_which_part_of_a_collection_it_is_and_does_not_wait_long_for_that()
    {
        await using var fair = await Fair.Start();
        // The question about the collection hangs
        var release = new TaskCompletionSource();
        fair.Tmdb.Before = path => path.StartsWith("collection/", StringComparison.Ordinal) ? release.Task : Task.CompletedTask;
        var clock = System.Diagnostics.Stopwatch.StartNew();
        Assert.Equal(new CollectionPart("Desert Kings", null, null), (await fair.Page("m-116")).Collection);
        // movo itself gives up on TMDB after 12 seconds
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(10), $"{clock.ElapsedMilliseconds} ms");
        // It went on without the page, so the next one has it
        release.SetResult();
        for (var i = 0; i < 100 && await fair.Rows(db => db.Set<Answer>().CountAsync(a => a.Key.StartsWith("collection/"))) == 0; i++) await Task.Delay(50);
        Assert.Equal(new CollectionPart("Desert Kings", 2, 2), (await fair.Page("m-116")).Collection);
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("collection/900", StringComparison.Ordinal));
        Assert.Null((await fair.Page("m-101")).Collection);
    }

    [Fact]
    public async Task The_page_knows_whether_there_is_a_wide_picture_and_lettering()
    {
        await using var fair = await Fair.Start();
        var aron = await fair.App.SignIn("Aron");
        // Every seventh title has no lettering, and the last one nothing at all
        foreach (var (id, wide, lettering) in new[] { ("m-101", true, true), ("m-104", true, true), ("m-112", true, false), ("m-130", false, false) })
        {
            var page = await fair.Page(id);
            Assert.Equal((wide, lettering), (page.HasBackdrop, page.HasLettering));
            foreach (var (which, there) in new[] { ("backdrop", page.HasBackdrop), ("lettering", page.HasLettering) })
                using (var picture = await aron.GetAsync($"/api/art/{id}/{which}")) Assert.True(there == picture.IsSuccessStatusCode, $"{id} {which}: {(int)picture.StatusCode}");
        }
    }

    /// <summary>What a movo of version 0.1.1 has written down about a film: under the same key, without what it didn't ask for.</summary>
    [Fact]
    public async Task An_answer_from_before_is_still_good_and_only_the_page_asks_for_the_rest()
    {
        await using var fair = await Fair.Start();
        const string before = """{"id":101,"title":"The Quiet Harbor","original_title":"The Quiet Harbor","original_language":"en","overview":"From before.","release_date":"2021-09-03","runtime":118,"vote_average":7.8,"vote_count":6200,"status":"Released","videos":{"results":[{"site":"YouTube","type":"Trailer","key":"from-before","official":true}]},"external_ids":{"imdb_id":"tt9000101"}}""";
        await fair.Rows(async db =>
        {
            db.Add(new Answer { Key = "movie/101?language=en-US&append_to_response=credits,videos,external_ids,alternative_titles,translations,images&include_image_language=" + string.Join(',', Pages.Languages.Keys) + ",null", Json = before, At = fair.Clock.Now.AddDays(-2) });
            return await db.SaveChangesAsync();
        });
        Assert.Equal("From before.", (await fair.App.With(async s => await ((ICatalogue)s.GetService(typeof(ICatalogue))!).Title("m-101"))).Overview);
        Assert.Empty(fair.Tmdb.Asked);

        // TMDB is away: the page has what there was
        fair.Tmdb.Down = true;
        var page = await fair.Page("m-101");
        Assert.Equal(("From before.", "https://www.youtube.com/watch?v=from-before", null, null), (page.Overview, page.Trailer, page.Age, page.Streaming));
        Assert.Equal(new TrailerView("from-before", "Trailer", null, true), Assert.Single(page.Trailers));
        await fair.Look();
        Assert.Contains((await fair.Page("m-101")).Scores, s => s.From is ScoreFrom.Imdb);

        fair.Tmdb.Down = false;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        page = await fair.Page("m-101");
        Assert.Equal((new AgeRating("PG-13", "US"), "fake-101xyz", null), (page.Age, page.Trailers[0].Key, page.OldSince));
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("movie/101?", StringComparison.Ordinal));
        // One answer, not two
        Assert.Equal(1, await fair.Rows(db => db.Set<Answer>().CountAsync(a => a.Key.StartsWith("movie/101?"))));
    }
}
