using System.Net;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>Series: what is next, what is missing, and marking by hand.</summary>
public sealed class SeriesTests
{
    static (int, int)? At(PlayNext? n) => n is null ? null : (n.Season, n.Episode);

    [Fact]
    public async Task A_series_goes_on_with_its_next_episode_by_itself()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        Assert.Equal((1, 1), At((await Title(nora, Horses)).Next));
        var start = await home.Watch(nora, Horses, 5900);
        Assert.Equal((1, 1, "Episode 1"), (start.Season, start.Episode, start.EpisodeName));
        Assert.Equal((1, 2), At(start.Next));
        var row = Assert.Single(await Row(nora));
        Assert.Equal((1, 2, "Episode 2", 0d), (row.Season, row.Episode, row.EpisodeName, row.At));
        // The stand-in for the movie database has pictures of the odd ones
        Assert.Equal((false, false), (start.Next!.HasStill, row.HasStill));
        await home.Watch(nora, Horses, 5900, 1, 2);
        Assert.Equal((true, true), (Assert.Single(await Row(nora)).HasStill, (await Title(nora, Horses)).Next!.HasStill));
        await Mark(nora, Horses, false);
        await home.Watch(nora, Horses, 5900, 1, 1);
        Assert.Equal((1, 2), (await home.Start(nora, Horses)) is var s ? (s.Season, s.Episode) : default);
    }

    [Fact]
    public async Task Before_anybody_opened_an_episode_the_movie_database_says_how_long_it_is()
    {
        await using var home = await Open();
        foreach (var f in Season(1, 1, 6)) home.Engine.NotSeen.Add(f.Path);
        var nora = await home.App.SignIn("Nora");
        Assert.Equal(3000, (await Title(nora, Horses)).Next!.Length);
    }

    [Fact]
    public async Task It_goes_on_over_the_end_of_a_season()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var last = await home.Watch(nora, Horses, 5900, 1, 6);
        Assert.Equal((2, 1), At(last.Next));
        Assert.Equal((2, 1), At((await Title(nora, Horses)).Next));
    }

    [Fact]
    public async Task One_that_is_not_here_yet_is_named_and_the_row_waits_for_it()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var last = await home.Watch(nora, Horses, 5900, 2, 6);
        Assert.Null(last.Next);
        Assert.Equal(new EpisodeRef(3, 1), last.Waits);
        var title = await Title(nora, Horses);
        Assert.Null(title.Next);
        Assert.Equal(new EpisodeRef(3, 1), title.Waits);
        Assert.Empty(await Row(nora));
        Assert.Equal("episode", (await nora.Send("POST", "/api/play", new PlayAsk(Horses, Theatre.Screen)).Problem()).Code);
        home.Has(Horses, Season(1, 1, 6), Season(2, 1, 6), Season(3, 1, 1));
        Assert.Equal((3, 1), Assert.Single(await Row(nora)) is var r ? (r.Season, r.Episode) : default);
    }

    [Fact]
    public async Task Two_episodes_in_one_file_are_watched_together()
    {
        await using var home = await Open();
        home.Has(Horses, [Episode(1, 1, 2), Episode(1, 3)]);
        var nora = await home.App.SignIn("Nora");
        var start = await home.Watch(nora, Horses, 5900, 1, 1);
        Assert.Equal((1, 3), At(start.Next));
        var seen = (await Title(nora, Horses)).Episodes.Where(e => e.Watched).Select(e => e.Episode);
        Assert.Equal([1, 2], seen);
    }

    [Fact]
    public async Task The_list_says_for_each_episode_whether_it_is_here_and_seen()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Horses, 5900, 1, 1);
        await home.Watch(nora, Horses, 700, 1, 2);
        var episodes = (await Title(nora, Horses)).Episodes;
        Assert.Equal(24, episodes.Count);
        Assert.Equal(12, episodes.Count(e => e.Here));
        Assert.Equal((true, null, true), (episodes[0].Watched, episodes[0].At, episodes[0].Here));
        Assert.Equal((false, 700d), (episodes[1].Watched, episodes[1].At));
        Assert.False(episodes[^1].Here);
    }

    [Fact]
    public async Task An_episode_a_season_and_a_series_can_be_marked()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        Assert.Equal((1, 2), At((await Mark(nora, Horses, true, 1, 1)).Next));
        Assert.Equal((2, 1), At((await Mark(nora, Horses, true, 1)).Next));
        var all = await Mark(nora, Horses, true);
        Assert.True(all.Watched);
        // The whole series is out already, so nothing is left that isn't here either
        Assert.Equal((24, null, null), (all.Episodes.Count(e => e.Watched), At(all.Next), all.Waits));
        Assert.Empty(await Row(nora));
        var none = await Mark(nora, Horses, false);
        Assert.Equal((0, (1, 1)), (none.Episodes.Count(e => e.Watched), At(none.Next)));
    }

    [Fact]
    public async Task What_has_not_been_on_yet_is_not_marked_with_the_rest()
    {
        await using var home = await Open();
        home.Clock.Now = new(2024, 1, 20, 0, 0, 0, TimeSpan.Zero);
        var nora = await home.App.SignIn("Nora");
        var all = await Mark(nora, Horses, true);
        // Season 4 began on 10 January 2024, so two of it were on
        Assert.Equal([1, 2], all.Episodes.Where(e => e.Season == 4 && e.Watched).Select(e => e.Episode));
        Assert.Equal(new EpisodeRef(4, 3), all.Waits);
    }

    [Fact]
    public async Task A_film_can_be_marked_and_unmarked()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 700);
        var on = await Mark(nora, Film, true);
        Assert.Equal((true, null), (on.Watched, on.At));
        Assert.Empty(await Row(nora));
        Assert.False((await Mark(nora, Film, false)).Watched);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await nora.Send("PUT", $"/api/play/titles/{Film}/watched", new WatchedForm(true, 1))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await nora.Send("PUT", $"/api/play/titles/{Horses}/watched", new WatchedForm(true, 9, 1))).StatusCode);
    }

    [Fact]
    public async Task Half_an_episode_is_no_episode()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        Assert.Equal("episode", (await nora.Send("POST", "/api/play", new PlayAsk(Horses, Theatre.Screen, 1)).Problem()).Code);
        Assert.Equal(HttpStatusCode.NotFound, (await nora.Send("POST", "/api/play", new PlayAsk(Horses, Theatre.Screen, 3, 1))).StatusCode);
    }

    [Fact]
    public async Task Without_the_catalogue_a_series_still_plays()
    {
        await using var home = await Open();
        const string unknown = "s-1";
        home.Has(unknown, Season(1, 1, 3));
        var nora = await home.App.SignIn("Nora");
        var start = await home.Watch(nora, unknown, 5900);
        Assert.Equal((1, 1, null), (start.Season, start.Episode, start.EpisodeName));
        Assert.Equal((1, 2), At((await Title(nora, unknown)).Next));
    }
}
