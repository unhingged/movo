using System.Net;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>What the titles that lead Discover need: wide pictures, large ones, and their names in their own lettering.</summary>
public class FeaturedTests
{
    static async Task<byte[]> Bytes(HttpClient who, string at, string? language = null)
    {
        using var ask = new HttpRequestMessage(HttpMethod.Get, at);
        if (language is not null) ask.Headers.Add("Accept-Language", language);
        using var answer = await who.SendAsync(ask);
        Assert.Equal((HttpStatusCode.OK, "image/png"), (answer.StatusCode, answer.Content.Headers.ContentType!.MediaType));
        return await answer.Content.ReadAsByteArrayAsync();
    }

    static string Tag(HttpResponseMessage answer) { using (answer) { Assert.Equal(HttpStatusCode.OK, answer.StatusCode); return answer.Headers.ETag!.Tag.Trim('"'); } }

    static async Task<string> Tag(HttpClient who, string at, string? language = null)
    {
        using var ask = new HttpRequestMessage(HttpMethod.Get, at);
        if (language is not null) ask.Headers.Add("Accept-Language", language);
        return Tag(await who.SendAsync(ask));
    }

    [Theory]
    [InlineData("m-103", "hu-HU,hu;q=0.9,en;q=0.8", "original-l-103-en.png")]
    [InlineData("m-103", "en;q=0.5,hu", "original-l-103-en.png")]
    [InlineData("m-103", "de-DE,de", "original-l-103-en.png")]
    [InlineData("m-103", null, "original-l-103-en.png")]
    [InlineData("m-108", "ja", "original-l-108-en.png")]
    [InlineData("m-110", "en-GB", "w500-l-110-en-drawn.png")]
    public async Task Lettering_comes_in_English_whatever_the_device_speaks_and_as_a_png(string title, string? language, string mark)
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal(mark, await Tag(aron, $"/api/art/{title}/lettering", language));
        Assert.True(Art.Look(await Bytes(aron, $"/api/art/{title}/lettering", language)) is { Png: true });
    }

    [Theory]
    [InlineData("fr", "/fr.png")]
    [InlineData("de", "/en.png")]
    public void Without_the_persons_language_and_English_it_is_the_titles_own_and_then_none(string language, string first)
    {
        Lettering Of(string? l) => new($"/{l ?? "none"}.png", l, 500, 5, 1);
        var all = new Full(1) { OriginalLanguage = "ko", Images = new([Of("ko"), Of(null), Of("fr"), Of("en")]) };
        Assert.Equal(first, all.Lettering(language)!.FilePath);
        Assert.Equal("/ko.png", (all with { Images = new([Of(null), Of("ko")]) }).Lettering(language)!.FilePath);
        Assert.Equal("/none.png", (all with { Images = new([Of(null), Of("it")]) }).Lettering(language)!.FilePath);
        Assert.Null((all with { Images = new([Of("it")]) }).Lettering(language));
        Assert.Null((all with { Images = null }).Lettering(language));
    }

    [Fact]
    public void Only_the_best_lettering_of_each_language_is_kept()
    {
        var kept = new Full(1) { Images = new([new("/drawn.svg", "en", 500, 9, 9), new("/poor.png", "en", 500, 2, 9), new("/good.png", "en", 500, 6, 1), new("/only.svg", "hu", 500, 1, 1), new(null, "de", 500, 9, 9)]) }.Trim("US").Images!.Logos!;
        Assert.Equal(["/good.png", "/only.svg"], kept.Select(l => l.FilePath).Order());
    }

    [Fact]
    public async Task Discover_says_which_pictures_there_are_and_asks_for_nothing_more_than_before()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var view = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.NotEmpty(view.Lead);
        foreach (var t in view.Lead)
        {
            using var answer = await aron.GetAsync($"/api/art/{t.Id}/lettering");
            Assert.Equal(t.HasLettering ? HttpStatusCode.OK : HttpStatusCode.NotFound, answer.StatusCode);
        }

        Assert.All(view.Lead, t => Assert.True(t.HasBackdrop));
        Assert.Contains(view.Lead, t => t.HasLettering);
        Assert.All(view.Rows.SelectMany(r => r.Titles), t => Assert.False(t.HasLettering));
        // One question for each title, lettering and all, and none the second time
        var asked = home.Tmdb.Asked.Count(a => a.StartsWith("movie/1", StringComparison.Ordinal) || a.StartsWith("tv/2", StringComparison.Ordinal));
        Assert.Equal(view.Lead.Count, asked);
        await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.Equal(asked, home.Tmdb.Asked.Count(a => a.StartsWith("movie/1", StringComparison.Ordinal) || a.StartsWith("tv/2", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task A_large_picture_is_the_whole_one_and_the_smaller_one_when_that_is_too_much()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal("w1280-b-103.png", await Tag(aron, "/api/art/m-103/backdrop"));
        Assert.Equal("original-b-103.png", await Tag(aron, "/api/art/m-103/backdrop?size=large"));
        Assert.Equal("w1280-b-102.png", await Tag(aron, "/api/art/m-102/backdrop?size=large"));
        foreach (var none in new[] { "m-105/lettering", "m-130/lettering", "m-130/backdrop?size=large", "nothing/lettering" }) Assert.Equal(HttpStatusCode.NotFound, (await aron.GetAsync($"/api/art/{none}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await home.App.Browser().GetAsync("/api/art/m-103/lettering")).StatusCode);
    }

    [Fact]
    public async Task Lettering_that_doesnt_arrive_is_missing_and_the_page_still_comes()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        home.Tmdb.Down = true;
        var view = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.Contains(view.Lead, t => t.HasLettering);
        Assert.Equal(HttpStatusCode.NotFound, (await aron.GetAsync($"/api/art/{view.Lead.First(t => t.HasLettering).Id}/lettering")).StatusCode);
    }
}
