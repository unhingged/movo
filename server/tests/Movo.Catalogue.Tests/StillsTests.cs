using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using static Movo.Catalogue.Tests.SmallerTests;

namespace Movo.Catalogue.Tests;

/// <summary>Pictures of episodes get sharp while somebody looks at them, one after the other. Nobody waits for it, and nothing is fetched that nobody looks at.</summary>
public class StillsTests
{
    static Stills All(Home home) => home.App.Services.GetRequiredService<Stills>();
    static string[] Large(Home home) => [.. home.Tmdb.Pictures.Where(p => p.StartsWith("original/s-", StringComparison.Ordinal))];
    static string Made(int number) => $"w300-s-201-1-{number}.png.avif";
    static Task<(HttpStatusCode Code, string? Type, string? Tag)> Sharp(HttpClient who, int number) => Ask(who, $"s-201/1/{number}/sharp", Chrome);

    [Fact]
    public async Task The_small_one_is_shown_until_the_sharp_one_is_there()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var small = await Ask(aron, "s-201/1/2", OlderApp);
        Assert.Equal((HttpStatusCode.OK, "image/png", "w300-s-201-1-2.png"), small);
        await All(home).Work(default);
        Assert.Empty(Large(home));

        Assert.Equal(HttpStatusCode.NotFound, (await Sharp(aron, 2)).Code);
        Assert.Equal(HttpStatusCode.NotFound, (await Sharp(aron, 2)).Code);
        Assert.Equal(small, await Ask(aron, "s-201/1/2", Chrome));
        await All(home).Work(default);
        Assert.Equal(["original/s-201-1-2.png"], Large(home));
        Assert.Equal((Made(2), Stills.Wide), (Assert.Single(home.Press.Asked), home.Press.Most));
        Assert.Equal((HttpStatusCode.OK, "image/avif", Made(2)), await Sharp(aron, 2));
        Assert.Equal((HttpStatusCode.OK, "image/avif", Made(2)), await Ask(aron, "s-201/1/2", Chrome));
        // Whoever can't open it keeps the small one, and TMDB's large one never stays
        Assert.Equal(small, await Ask(aron, "s-201/1/2", OlderApp));
        Assert.Equal([small.Tag!, Made(2)], Lies(home));
        Assert.Empty(Directory.GetDirectories(Folder(home)));

        // After a day only the sharp one is left, and nobody fetches anything again
        Rest(home, small.Tag!, 1.1);
        await Round(home);
        Assert.Equal([Made(2)], Lies(home));
        await Sharp(aron, 2);
        await All(home).Work(default);
        Assert.Single(Large(home));
        Assert.Equal("image/png", (await Ask(aron, "s-201/1/2", OlderApp)).Type);
    }

    /// <summary>A browser asks once for each picture, and keeps what it got for a day. Not this one.</summary>
    [Fact]
    public async Task A_browser_gets_the_sharp_one_when_it_comes_back()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        async Task<string> Keeps(string? opens)
        {
            using var ask = new HttpRequestMessage(HttpMethod.Get, "/api/art/s-201/1/2") { Headers = { { "Accept", opens } } };
            using var got = await aron.SendAsync(ask);
            return $"{got.Content.Headers.ContentType} {got.Headers.CacheControl}";
        }

        Assert.StartsWith("image/png max-age=86400", await Keeps(OlderApp));
        Assert.Equal("image/png no-cache, private", await Keeps(Chrome));
        await All(home).Work(default);
        Assert.StartsWith("image/avif max-age=86400", await Keeps(Chrome));
        Assert.Single(Large(home));
    }

    /// <summary>A long list with small pictures shows a whole season at once. TMDB's are enough there.</summary>
    [Fact]
    public async Task A_small_place_asks_for_no_sharp_one()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal((HttpStatusCode.OK, "image/png", "w300-s-201-1-2.png"), await Ask(aron, "s-201/1/2?size=small", Chrome));
        await All(home).Work(default);
        Assert.Empty(Large(home));

        // Once the sharp one is here, it is the one movo keeps, and it fits everywhere
        await Sharp(aron, 2);
        await All(home).Work(default);
        Assert.Equal((HttpStatusCode.OK, "image/avif", Made(2)), await Ask(aron, "s-201/1/2?size=small", Chrome));
    }

    [Fact]
    public async Task Only_what_is_on_the_screen_is_fetched_and_in_its_order()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        for (var n = 1; n <= 5; n++) await Sharp(aron, n);
        // They went on to the end of the season
        home.Clock.Ahead += TimeSpan.FromSeconds(12);
        await Sharp(aron, 4);
        await Sharp(aron, 3);
        home.Clock.Ahead += TimeSpan.FromSeconds(8);
        await All(home).Work(default);
        Assert.Equal([Made(3), Made(4)], home.Press.Asked);

        // And then they left
        await Sharp(aron, 5);
        home.Clock.Ahead += TimeSpan.FromSeconds(20);
        await All(home).Work(default);
        Assert.Equal(2, Large(home).Length);
    }

    [Fact]
    public async Task Nothing_is_fetched_beside_a_film_and_what_came_already_is_not_fetched_twice()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        home.Press.Busy = true;
        await Sharp(aron, 1);
        var work = All(home).Work(default);
        await Task.Delay(1300);
        Assert.False(work.IsCompleted);
        Assert.Empty(Large(home));

        // It is over, but another one begins as soon as the large one is here
        (home.Press.Busy, home.Press.Says) = (false, Pressed.Later);
        while (home.Press.Asked.Count < 2) await Task.Delay(20);
        home.Press.Says = Pressed.Made;
        await work;
        Assert.Single(Large(home));
        Assert.Equal("image/avif", (await Sharp(aron, 1)).Type);
        Assert.Empty(Directory.GetDirectories(Folder(home)));
    }

    [Fact]
    public async Task What_does_not_work_out_is_not_tried_with_every_question()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        home.Press.Says = Pressed.Same;
        await Sharp(aron, 1);
        await All(home).Work(default);
        home.Press.Says = Pressed.Made;
        await Sharp(aron, 1);
        await All(home).Work(default);
        Assert.Equal((1, 1), (home.Press.Asked.Count, Large(home).Length));

        // TMDB doesn't answer. After that it rests for longer, and a test doesn't
        home.Tmdb.Down = true;
        async Task Try()
        {
            await Sharp(aron, 2);
            using var enough = new CancellationTokenSource(1500);
            try { await All(home).Work(enough.Token); }
            catch (OperationCanceledException) { }
        }

        await Try();
        await Try();
        Assert.Equal(2, Large(home).Length);
        home.Tmdb.Down = false;
        home.Clock.Ahead += TimeSpan.FromHours(2);
        await Sharp(aron, 2);
        await All(home).Work(default);
        Assert.Equal("image/avif", (await Sharp(aron, 2)).Type);
    }

    [Fact]
    public async Task The_setting_and_an_older_app_leave_it_at_the_small_one()
    {
        await using (var home = await Home.Start(true, "--Pictures:Smaller=false"))
        {
            var aron = await home.App.SignIn("Aron");
            Assert.Equal(HttpStatusCode.NotFound, (await Sharp(aron, 1)).Code);
            await All(home).Work(default);
            Assert.Equal("image/png", (await Ask(aron, "s-201/1/1", Chrome)).Type);
            Assert.Equal(["w300/s-201-1-1.png"], home.Tmdb.Pictures);
        }

        await using var other = await Home.Start();
        var nora = await other.App.SignIn("Nora");
        Assert.Equal(HttpStatusCode.NotFound, (await Ask(nora, "s-201/1/1/sharp", OlderApp)).Code);
        // An episode that TMDB doesn't have, and nobody at all
        Assert.Equal(HttpStatusCode.NotFound, (await Sharp(nora, 999)).Code);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Sharp(other.App.Browser(), 1)).Code);
        await All(other).Work(default);
        Assert.Empty(Large(other));
    }
}
