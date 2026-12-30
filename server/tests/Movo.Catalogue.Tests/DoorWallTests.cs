using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>The posters beside the sign-in are read by people who aren't in yet, so they tell nothing about the household and cost nothing.</summary>
public class DoorWallTests
{
    static DoorWall Wall(Home home) => home.App.Services.GetRequiredService<DoorWall>();
    static async Task<IReadOnlyList<PosterView>> Seen(Home home) => await home.App.Browser().Send("GET", "/api/art/door").Read<List<PosterView>>();
    static async Task<HttpStatusCode> Open(Home home, string at) { using var answer = await home.App.Browser().Send("GET", at); return answer.StatusCode; }

    [Fact]
    public async Task Shows_a_stranger_what_is_popular_and_opens_only_those_pictures()
    {
        await using var home = await Home.Start();
        home.Movie("Salt Road (1978)/Salt.Road.mkv");
        await home.Both();
        // The household looked at everything, and none of it opens by itself for a stranger
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.Empty(await Seen(home));
        await Wall(home).Hang(default);

        var wall = await Seen(home);
        Assert.Equal(12, wall.Count);
        // Exactly what TMDB says the world watches this week, in its order
        var trending = (await home.App.Services.GetRequiredService<Tmdb>().Trending(default)).Value.Results!.Select(i => i.Known(null)).OfType<Known>().Where(k => k.Poster is not null).Select(k => k.Id);
        Assert.Equal(trending.Take(12), wall.Select(p => p.Id));

        // From here on TMDB isn't there, so whatever opens was kept
        home.Tmdb.Asked.Clear();
        home.Tmdb.Down = true;
        foreach (var p in wall) Assert.Equal(HttpStatusCode.OK, await Open(home, $"/api/art/{p.Id}/poster"));
        var (held, other) = ("m-127", (await home.Data(db => Task.FromResult(db.Set<Known>().Where(k => k.Poster != null).Select(k => k.Id).ToList()))).First(id => id != "m-127" && wall.All(p => p.Id != id)));
        Assert.DoesNotContain(wall, p => p.Id == held);
        await nora.Send("GET", $"/api/art/{held}/poster");
        foreach (var id in new[] { held, other, "m-424242", "nonsense" }) Assert.Equal(HttpStatusCode.Unauthorized, await Open(home, $"/api/art/{id}/poster"));
        foreach (var at in new[] { $"/api/art/{wall[0].Id}/backdrop", $"/api/art/{wall[0].Id}/1/1", $"/api/titles/{wall[0].Id}", "/api/discover" }) Assert.Equal(HttpStatusCode.Unauthorized, await Open(home, at));
        Assert.Empty(home.Tmdb.Asked);
    }

    /// <summary>The empty pages show the same covers. They open even when TMDB isn't there, and no other title does, also not one that movo has.</summary>
    [Fact]
    public async Task Gives_an_empty_page_only_what_is_kept_and_asks_nobody_for_it()
    {
        await using var home = await Home.Start();
        home.Movie("Salt Road (1978)/Salt.Road.mkv");
        await home.Both();
        await Wall(home).Hang(default);
        var wall = await Seen(home);
        var lili = await home.App.SignIn("Lili", Role.Member);
        async Task<HttpStatusCode> Cover(string id) { using var answer = await lili.Send("GET", $"/api/art/door/{id}"); return answer.StatusCode; }

        home.Tmdb.Asked.Clear();
        home.Tmdb.Down = true;
        foreach (var p in wall) Assert.Equal(HttpStatusCode.OK, await Cover(p.Id));
        Assert.DoesNotContain(wall, p => p.Id == "m-127");
        foreach (var id in new[] { "m-127", "m-424242", "nonsense" }) Assert.Equal(HttpStatusCode.NotFound, await Cover(id));
        Assert.Equal(HttpStatusCode.Unauthorized, await Open(home, $"/api/art/door/{wall[0].Id}"));
        Assert.Empty(home.Tmdb.Asked);
    }

    [Fact]
    public async Task Is_hung_up_at_once_after_a_backup_came_back()
    {
        await using var home = await Home.Start();
        var asked = 0;
        Wall(home).Soon = () => asked++;
        await home.App.Services.GetRequiredService<Bus>().Say(new DataRestored());
        Assert.Equal(1, asked);
    }

    [Fact]
    public async Task Is_hung_up_once_a_day_and_stays_while_tmdb_is_away()
    {
        await using var home = await Home.Start();
        await Wall(home).Hang(default);
        var first = await Seen(home);
        Assert.NotEmpty(first);
        home.Tmdb.Asked.Clear();
        home.Clock.Ahead += TimeSpan.FromHours(23);
        await Wall(home).Hang(default);
        for (var n = 0; n < 5; n++) await Seen(home);
        Assert.Empty(home.Tmdb.Asked);
        home.Clock.Ahead += TimeSpan.FromHours(2);
        await Wall(home).Hang(default);
        await Wall(home).Hang(default);
        Assert.Single(home.Tmdb.Asked);

        home.Clock.Ahead += TimeSpan.FromDays(3);
        home.Tmdb.Down = true;
        await Wall(home).Hang(default);
        Assert.Equal(first.Select(p => p.Id), (await Seen(home)).Select(p => p.Id));
        await home.Restart();
        Assert.Equal(first.Count, (await Seen(home)).Count);
    }

    /// <summary>A page that got its list just before the change still loads those covers, until the next change. No other title opens for it.</summary>
    [Fact]
    public async Task Yesterdays_covers_still_open_until_the_next_change()
    {
        await using var home = await Home.Start();
        await Wall(home).Hang(default);
        var first = await Seen(home);
        async Task Tomorrow() { home.Clock.Ahead += TimeSpan.FromHours(25); home.Tmdb.Over += 3; await Wall(home).Hang(default); }

        await Tomorrow();
        var second = await Seen(home);
        var gone = first.Where(p => second.All(q => q.Id != p.Id)).Select(p => p.Id).ToList();
        Assert.Equal(3, gone.Count);
        foreach (var p in first.Concat(second)) Assert.Equal(HttpStatusCode.OK, await Open(home, $"/api/art/{p.Id}/poster"));
        Assert.Equal(HttpStatusCode.Unauthorized, await Open(home, "/api/art/m-424242/poster"));

        await Tomorrow();
        foreach (var id in gone) Assert.Equal(HttpStatusCode.Unauthorized, await Open(home, $"/api/art/{id}/poster"));
        foreach (var p in second) Assert.Equal(HttpStatusCode.OK, await Open(home, $"/api/art/{p.Id}/poster"));
    }

    /// <summary>A backup brings the list back but no pictures, and on the same day nobody hung them up again.</summary>
    [Fact]
    public async Task Is_hung_up_again_the_same_day_when_the_pictures_are_gone()
    {
        await using var home = await Home.Start();
        await Wall(home).Hang(default);
        var before = await Seen(home);
        foreach (var file in Directory.GetFiles(home.App.Services.GetRequiredService<DataFolder>().In("art")).Skip(2)) File.Delete(file);
        // Two of twelve would stay two for whoever has the page open
        Assert.Empty(await Seen(home));

        await Wall(home).Hang(default);
        Assert.Equal(before.Select(p => p.Id), (await Seen(home)).Select(p => p.Id));
        foreach (var p in before) Assert.Equal(HttpStatusCode.OK, await Open(home, $"/api/art/{p.Id}/poster"));
    }

    [Fact]
    public async Task Is_empty_without_a_key()
    {
        await using var home = await Home.Start(key: false);
        await Wall(home).Hang(default);
        Assert.Empty(await Seen(home));
        Assert.Empty(home.Tmdb.Asked);
        Assert.Equal(HttpStatusCode.Unauthorized, await Open(home, "/api/art/m-127/poster"));
    }
}
