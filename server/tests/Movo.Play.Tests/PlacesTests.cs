using System.Net;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>Where somebody stopped, and "Carry on".</summary>
public sealed class PlacesTests
{
    [Fact]
    public async Task A_film_goes_on_ten_seconds_before_the_place()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        Assert.Equal(0, (await home.Watch(nora, Film, 1800)).From);
        Assert.Equal(1800, (await Title(nora, Film)).At);
        Assert.Equal(1790, (await home.Start(nora, Film)).From);
        Assert.Equal(0, (await home.Start(nora, Film, from: 0)).From);
        var row = Assert.Single(await Row(nora));
        Assert.Equal((Film, "Past Lives", TitleKind.Movie, 1800d, 6000d), (row.TitleId, row.Name, row.Kind, row.At, row.Length));
        Assert.Null(row.Season);
    }

    [Fact]
    public async Task A_look_of_less_than_a_minute_is_forgotten()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 59);
        Assert.Empty(await Row(nora));
        Assert.Null((await Title(nora, Film)).At);
        await home.Watch(nora, Film, 60);
        Assert.Equal(60, (await Title(nora, Film)).At);
    }

    [Fact]
    public async Task Going_back_to_the_beginning_takes_the_place_away()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var start = await home.Start(nora, Film);
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(900, true)));
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(5, true)));
        Assert.Null((await Title(nora, Film)).At);
        Assert.Empty(await Row(nora));
    }

    [Theory]
    [InlineData(5519, false)]
    [InlineData(5520, true)]
    public async Task At_92_percent_it_is_watched(double at, bool watched)
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, at);
        var title = await Title(nora, Film);
        Assert.Equal((watched, watched ? null : at), (title.Watched, title.At));
        Assert.Equal(watched ? 0 : 1, (await Row(nora)).Length);
    }

    [Fact]
    public async Task At_the_credits_it_is_watched_too()
    {
        await using var home = await Open();
        home.Engine.Looks["/media/Movies/m-666277.mkv"] = FakeEngine.Look(FakeEngine.Long, null, new(0, "Opening Credits"), new(100, "One"), new(5000, "End credits"));
        var nora = await home.App.SignIn("Nora");
        Assert.Equal(5000, (await home.Watch(nora, Film, 4999)).Credits);
        Assert.False((await Title(nora, Film)).Watched);
        await home.Watch(nora, Film, 5000);
        Assert.True((await Title(nora, Film)).Watched);
    }

    [Fact]
    public async Task Whoever_goes_back_from_the_end_has_not_finished_it()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var start = await home.Start(nora, Film);
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(5900, true)));
        Assert.True((await Title(nora, Film)).Watched);
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(2000, true)));
        var title = await Title(nora, Film);
        Assert.Equal((false, 2000d), (title.Watched, title.At));
    }

    [Fact]
    public async Task Seeing_it_again_leaves_it_watched_and_keeps_the_new_place()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 5900);
        await home.Watch(nora, Film, 1200);
        var title = await Title(nora, Film);
        Assert.Equal((true, 1200d), (title.Watched, title.At));
        Assert.Single(await Row(nora));
    }

    [Fact]
    public async Task The_newest_stands_first_and_each_title_once()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 600);
        await home.Watch(nora, Horses, 600, 1, 1);
        await home.Watch(nora, Horses, 700, 1, 2);
        await home.Watch(nora, Other, 600);
        Assert.Equal([Other, Horses, Film], (await Row(nora)).Select(r => r.TitleId));
        await home.Watch(nora, Film, 800);
        Assert.Equal([Film, Other, Horses], (await Row(nora)).Select(r => r.TitleId));
    }

    [Fact]
    public async Task What_left_the_library_leaves_the_row_and_comes_back_with_its_place()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 600);
        home.Library.Holdings.TryRemove(Film, out var was);
        Assert.Empty(await Row(nora));
        Assert.Equal(HttpStatusCode.NotFound, (await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen))).StatusCode);
        home.Library.Holdings[Film] = was!;
        Assert.Equal(600, Assert.Single(await Row(nora)).At);
    }

    [Fact]
    public async Task Taking_it_out_forgets_the_place_and_undo_brings_it_back()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 600);
        home.Later();
        await Fine(nora.Send("DELETE", $"/api/play/carry-on/{Film}"));
        Assert.Empty(await Row(nora));
        Assert.Null((await Title(nora, Film)).At);
        Assert.Equal(0, (await home.Start(nora, Film)).From);
        await Fine(nora.Send("POST", $"/api/play/carry-on/{Film}/undo"));
        Assert.Equal(600, Assert.Single(await Row(nora)).At);

        await Fine(nora.Send("DELETE", $"/api/play/carry-on/{Film}"));
        await home.Watch(nora, Film, 300);
        Assert.Equal(300, Assert.Single(await Row(nora)).At);
    }

    [Fact]
    public async Task A_series_taken_out_stays_out_when_an_episode_arrives_or_one_is_marked()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Horses, 5900, 1, 1);
        home.Later();
        await Fine(nora.Send("DELETE", $"/api/play/carry-on/{Horses}"));
        home.Later();
        home.Has(Horses, Season(1, 1, 6), Season(2, 1, 6), Season(3, 1, 6));
        await Mark(nora, Horses, true, 1, 2);
        Assert.Empty(await Row(nora));
        await home.Watch(nora, Horses, 600, 1, 3);
        Assert.Equal((1, 3), (Assert.Single(await Row(nora)) is var r ? (r.Season, r.Episode) : default));
    }

    [Fact]
    public async Task The_old_place_of_an_episode_stays_forgotten_when_the_series_comes_back()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Horses, 700, 1, 2);
        await Fine(nora.Send("DELETE", $"/api/play/carry-on/{Horses}"));
        await home.Watch(nora, Horses, 5900, 1, 1);
        Assert.Equal((1, 2, 0d), Assert.Single(await Row(nora)) is var r ? (r.Season, r.Episode, r.At) : default);
        Assert.Null((await Title(nora, Horses)).At);
    }

    [Fact]
    public async Task Taking_out_what_was_never_there_does_no_harm()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await Fine(nora.Send("DELETE", $"/api/play/carry-on/{Film}"));
        await Fine(nora.Send("POST", $"/api/play/carry-on/{Film}/undo"));
        await home.Watch(nora, Film, 600);
        Assert.Single(await Row(nora));
    }

    [Fact]
    public async Task A_place_that_comes_late_only_counts_when_nothing_newer_is_known()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 1000);
        var now = home.Clock.Now;
        await Fine(nora.Send("PUT", $"/api/play/titles/{Film}/place", new PlayLate(3000, 6000, now.AddHours(-1))));
        Assert.Equal(1000, (await Title(nora, Film)).At);
        home.Later(3600);
        await Fine(nora.Send("PUT", $"/api/play/titles/{Film}/place", new PlayLate(3000, 6000, now.AddMinutes(30))));
        Assert.Equal((3000d, now.AddMinutes(30)), (Assert.Single(await Row(nora)) is var r ? (r.At, r.WatchedAt) : default));
        // A device whose clock runs ahead can't lock a title for the future
        await Fine(nora.Send("PUT", $"/api/play/titles/{Film}/place", new PlayLate(4000, 6000, now.AddYears(3))));
        await home.Watch(nora, Film, 4500);
        Assert.Equal(4500, (await Title(nora, Film)).At);
        await Fine(nora.Send("PUT", $"/api/play/titles/{Horses}/place", new PlayLate(5900, 6000, home.Clock.Now, 1, 1)));
        Assert.Equal((1, 2), (await Title(nora, Horses)).Next is { } n ? (n.Season, n.Episode) : default);
        foreach (var wrong in new[] { new PlayLate(1, 6000, now, 1, 1), new PlayLate(1, 0, now), new PlayLate(1, 6000, now, 1) })
            Assert.Equal(HttpStatusCode.UnprocessableEntity, (await nora.Send("PUT", $"/api/play/titles/{Film}/place", wrong)).StatusCode);
    }

    [Theory]
    [InlineData("nonsense")]
    [InlineData("m-")]
    [InlineData("x-12")]
    [InlineData("m-12345678901234567890")]
    [InlineData("..%2F..%2Fetc%2Fpasswd")]
    public async Task What_is_no_title_is_unknown(string id)
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        Assert.Equal(HttpStatusCode.NotFound, (await nora.GetAsync($"/api/play/titles/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await nora.Send("DELETE", $"/api/play/carry-on/{id}")).StatusCode);
    }

    [Fact]
    public async Task A_place_outside_the_film_is_brought_inside()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var start = await home.Start(nora, Film, from: 99999);
        Assert.Equal(5995, start.From);
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(-50, true)));
        Assert.Null((await Title(nora, Film)).At);
        await Fine(nora.Send("DELETE", $"/api/play/{start.Id}?at=99999"));
        Assert.True((await Title(nora, Film)).Watched);
    }

    [Fact]
    public async Task The_sounds_and_subtitles_are_of_the_film_or_of_the_episode_that_comes_next()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        static PlayTracks Tracks(string name) => new([new("English", name, 2, false, false, false)], [new(null, name, true, false)]);
        Assert.Null((await Title(nora, Film)).Tracks);
        home.Engine.Looks[$"/media/Movies/{Film}.mkv"] = FakeEngine.Look() with { Tracks = Tracks("film") };
        Assert.Equal("film film", (await Title(nora, Film)).Tracks is { } film ? $"{film.Sounds.Single().Name} {film.Subtitles.Single().Name}" : "");
        var files = (await home.App.Services.GetRequiredService<ILibrary>().Of(Horses))!.Files;
        for (var i = 0; i < 2; i++) home.Engine.Looks[files[i].Path] = FakeEngine.Look() with { Tracks = Tracks($"episode {i + 1}") };
        Assert.Equal("episode 1", (await Title(nora, Horses)).Tracks!.Sounds.Single().Name);
        Assert.Equal("episode 2", (await nora.Send("PUT", $"/api/play/titles/{Horses}/watched", new WatchedForm(true, 1, 1)).Read<PlayTitle>()).Tracks!.Sounds.Single().Name);
    }

    /// <summary>The stand-in for the library has all five titles.</summary>
    static async Task<string[]> Unseen(HttpClient who, string more = "") => [.. (await who.GetAsync($"/api/play/unseen{more}").Read<TitleCard[]>()).Select(t => t.Id)];

    [Fact]
    public async Task What_somebody_has_not_seen_is_only_about_themselves()
    {
        await using var home = await Open();
        var (nora, aron) = (await home.App.SignIn("Nora"), await home.App.SignIn("Aron", Role.Viewer));
        string[] all = [Film, Other, Third, Horses, Severance];
        Assert.Equal(all, await Unseen(nora));
        // The best rated first, and a word movo doesn't know is no error
        Assert.Equal([Severance, Horses], await Unseen(nora, "?order=best&take=2"));
        Assert.Equal(all, await Unseen(nora, "?order=nonsense"));

        // A look of a few seconds isn't watching. A minute is, one episode of a series as well, and so is saying it
        await home.Watch(nora, Other, 20);
        Assert.Equal(all, await Unseen(nora));
        await home.Watch(nora, Film, 1200);
        await home.Watch(nora, Horses, 5900, 1, 1);
        await Mark(nora, Third, true);
        Assert.Equal([Other, Severance], await Unseen(nora));
        Assert.Equal(all, await Unseen(aron));

        // Off the row "Carry on" doesn't mean that they never saw it. Saying that they haven't does
        await Fine(nora.Send("DELETE", $"/api/play/carry-on/{Film}"));
        await Mark(nora, Third, false);
        Assert.Equal([Other, Third, Severance], await Unseen(nora));
        Assert.Equal([Other], await Unseen(nora, "?take=1"));
        foreach (var odd in new[] { 0, -5 }) Assert.Single(await Unseen(nora, $"?take={odd}"));
    }

    /// <summary>The page of a title asks for this whether movo can play or not.</summary>
    [Fact]
    public async Task Without_ffmpeg_movo_still_knows_how_far_somebody_got()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 1200);
        home.Engine.Absent = true;
        var title = await Title(nora, Film);
        Assert.Equal((1200d, false, 0), (title.At, title.Watched, title.Sound.Count));
        Assert.Equal(Film, Assert.Single(await Row(nora)).TitleId);
        await Mark(nora, Film, true);
        Assert.True((await Title(nora, Film)).Watched);
        await Mark(nora, Horses, true, 1, 1);
        Assert.Equal((1, 2), ((await Title(nora, Horses)).Next!.Season, (await Title(nora, Horses)).Next!.Episode));
        // Only playing needs it, and says so
        Assert.Equal("ffmpeg", (await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen)).Problem()).Code);
    }
}
