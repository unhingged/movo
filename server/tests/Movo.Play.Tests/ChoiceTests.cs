using System.Net;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>Which copy, which sound and which subtitles, and what a film says about its intro.</summary>
public sealed class ChoiceTests
{
    const string Big = "/media/Movies/big.mkv", Small = "/media/Movies/small.mkv";

    static readonly IReadOnlyList<PlaySound> Three =
        [new("a1", "English", "English", "eac3", 6, true), new("a2", "Hungarian", "Hungarian, commentary", "aac", 2, false), new("a3", "Hungarian", "Hungarian", "aac", 2, false)];
    static readonly IReadOnlyList<PlaySubtitle> Texts =
    [
        new("s1", "English", "English", false, false, false, "/x"), new("s2", "Hungarian", "Hungarian, pictures", false, false, true, null), new("s3", "Hungarian", "Hungarian, for the hard of hearing", false, true, false, "/x"),
        new("s4", "Hungarian", "Hungarian", false, false, false, "/x"), new("s5", "English", "English, forced", true, false, false, "/x"), new("s6", "Hungarian", "Hungarian, forced", true, false, false, "/x"),
    ];

    static async Task<(Theatre, HttpClient)> Two()
    {
        var home = await Open();
        home.Has(Film, [new HeldFile(Small, 4_000_000_000, Facts(), []), new HeldFile(Big, 24_000_000_000, Facts(2160), [])]);
        return (home, await home.App.SignIn("Nora"));
    }

    static string Path(Theatre home, PlayStart start) => home.Engine.Open[start.Id].Path;

    /// <summary>Apps that are older than this field neither send it nor hear of it.</summary>
    [Fact]
    public async Task A_screen_can_say_that_it_makes_normal_colours_by_itself()
    {
        var (home, nora) = await Two();
        await using var _ = home;
        async Task<string> Ask(string more)
        {
            var ask = $$"""{"titleId":"{{Film}}","screen":{"kind":"appleTv","containers":["mp4"],"video":[{"codec":"hevc","bits":10,"height":2160}],"hdr":[],"sound":[{"codec":"eac3","channels":8}]{{more}} } }""";
            using var answer = await nora.PostAsync("/api/play", new StringContent(ask, System.Text.Encoding.UTF8, "application/json"));
            Assert.Equal(HttpStatusCode.OK, answer.StatusCode);
            return await answer.Content.ReadAsStringAsync();
        }

        Assert.DoesNotContain("oneSound", await Ask(""), StringComparison.Ordinal);
        Assert.False(home.Engine.Screen!.Calms);
        Assert.Contains("\"oneSound\":true", await Ask(",\"calms\":true"), StringComparison.Ordinal);
        Assert.True(home.Engine.Screen!.Calms);
    }

    [Fact]
    public async Task The_copy_with_the_least_work_plays_and_the_best_picture_among_those()
    {
        var (home, nora) = await Two();
        await using var _ = home;
        Assert.Equal(Big, Path(home, await home.Start(nora, Film)));
        home.Engine.Work[Big] = PlayHow.Convert;
        home.Engine.Work[Small] = PlayHow.Repack;
        Assert.Equal(Small, Path(home, await home.Start(nora, Film)));
        home.Engine.Work[Small] = null;
        Assert.Equal(Big, Path(home, await home.Start(nora, Film)));
    }

    [Fact]
    public async Task Another_copy_can_be_chosen_and_the_place_belongs_to_the_film()
    {
        var (home, nora) = await Two();
        await using var _ = home;
        var files = (await Title(nora, Film)).Files;
        Assert.Equal([4_000_000_000, 24_000_000_000], files.Select(f => f.Size));
        await home.Watch(nora, Film, 1800);
        var start = await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen, FileId: files[0].Id)).Read<PlayStart>();
        Assert.Equal((Small, 1790d), (Path(home, start), start.From));
        Assert.Equal(HttpStatusCode.NotFound, (await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen, FileId: "/etc/passwd"))).StatusCode);
        Assert.Empty((await Title(nora, Other)).Files);
    }

    [Fact]
    public async Task A_film_begins_in_its_own_language_until_somebody_chooses()
    {
        await using var home = await Open();
        home.Engine.Looks["/media/Movies/m-496243.mkv"] = FakeEngine.Look(6000, [new("a1", "English", "English", "aac", 2, true), new("a2", "Korean", "Korean", "aac", 2, false)]);
        home.Engine.Looks["/media/Movies/m-666277.mkv"] = FakeEngine.Look(6000, Three);
        var nora = await home.App.SignIn("Nora");
        Assert.Equal("a2", (await home.Start(nora, Other)).Sounds.Single(s => s.On).Id);
        var film = await home.Start(nora, Film);
        Assert.Equal("a1", film.Sounds.Single(s => s.On).Id);
        var now = await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Sound: "a3")).Read<PlayStart>();
        Assert.Equal("a3", now.Sounds.Single(s => s.On).Id);
        // Remembered for this film, and the commentary isn't taken for it
        Assert.Equal("a3", (await home.Start(nora, Film)).Sounds.Single(s => s.On).Id);
        // Another person has their own
        Assert.Equal("a1", (await home.Start(await home.App.SignIn("Bela"), Film)).Sounds.Single(s => s.On).Id);
    }

    /// <summary>The file begins with the one for people who don't see the picture. Three languages, and the last has nothing else.</summary>
    static readonly IReadOnlyList<PlaySound> Told =
    [
        new("a1", "English", "English, AAC stereo, describes the picture", "aac", 2, true), new("a2", "English", "English, AAC stereo, commentary", "aac", 2, false), new("a3", "English", "English, AAC stereo", "aac", 2, false),
        new("a4", "Hungarian", "Hungarian, AAC stereo", "aac", 2, false), new("a5", "Hungarian", "Hungarian, AAC stereo, describes the picture", "aac", 2, false), new("a6", "German", "German, AAC stereo, describes the picture", "aac", 2, false),
    ];

    static string On(PlayStart start) => start.Sounds.Single(s => s.On).Id;

    [Theory]
    // In the film's own language, and in the language the file begins with when the film's own isn't there
    [InlineData(Film)]
    [InlineData(Other)]
    public async Task No_film_begins_with_the_sound_that_describes_the_picture(string id)
    {
        await using var home = await Open();
        home.Engine.Looks[$"/media/Movies/{id}.mkv"] = FakeEngine.Look(6000, Told);
        Assert.Equal("a3", On(await home.Start(await home.App.SignIn("Nora"), id)));
    }

    [Fact]
    public async Task Whoever_chose_the_sound_that_describes_the_picture_gets_it_again()
    {
        await using var home = await Open();
        foreach (var id in new[] { Film, Other }) home.Engine.Looks[$"/media/Movies/{id}.mkv"] = FakeEngine.Look(6000, Told);
        var nora = await home.App.SignIn("Nora");
        var film = await home.Start(nora, Film);
        async Task Choose(string sound) => Assert.Equal(sound, On(await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Sound: sound)).Read<PlayStart>()));
        await Choose("a1");
        // This film again, and one they never chose for
        Assert.Equal(("a1", "a1"), (On(await home.Start(nora, Film)), On(await home.Start(nora, Other))));
        await Choose("a5");
        Assert.Equal("a5", On(await home.Start(nora, Film)));
        // Subtitles say nothing about the sound
        await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Subtitle: "")).Read<PlayStart>();
        Assert.Equal("a5", On(await home.Start(nora, Film)));
        await Choose("a4");
        Assert.Equal(("a4", "a4"), (On(await home.Start(nora, Film)), On(await home.Start(nora, Other))));
        Assert.Equal("a3", On(await home.Start(await home.App.SignIn("Bela"), Film)));
        // Asked for by the screen, it is what they get
        Assert.Equal("a6", On(await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen, Sound: "a6")).Read<PlayStart>()));
    }

    [Fact]
    public async Task The_only_sound_in_a_language_is_taken_whatever_it_is()
    {
        await using var home = await Open();
        home.Engine.Looks[$"/media/Movies/{Film}.mkv"] = FakeEngine.Look(6000, [Told[0], Told[3]]);
        home.Engine.Looks[$"/media/Movies/{Other}.mkv"] = FakeEngine.Look(6000, [Told[1], Told[0]]);
        var nora = await home.App.SignIn("Nora");
        Assert.Equal("a1", On(await home.Start(nora, Film)));
        // Better than somebody talking about the film
        Assert.Equal("a1", On(await home.Start(nora, Other)));
    }

    [Fact]
    public async Task What_somebody_chose_last_counts_for_a_title_they_have_not_chosen_for()
    {
        await using var home = await Open();
        foreach (var id in new[] { Film, Other }) home.Engine.Looks[$"/media/Movies/{id}.mkv"] = FakeEngine.Look(6000, Three);
        home.Engine.Subtitles = Texts;
        var nora = await home.App.SignIn("Nora");
        var film = await home.Start(nora, Film);
        await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Sound: "a3")).Read<PlayStart>();
        await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Subtitle: "s4")).Read<PlayStart>();
        var other = await home.Start(nora, Other);
        Assert.Equal(("a3", "s4"), (other.Sounds.Single(s => s.On).Id, other.Subtitle));
        await nora.Send("PUT", $"/api/play/{other.Id}", new PlayChange(Sound: "a1", Subtitle: "s1")).Read<PlayStart>();
        film = await home.Start(nora, Film);
        Assert.Equal(("a3", "s4"), (film.Sounds.Single(s => s.On).Id, film.Subtitle));
    }

    [Fact]
    public async Task Subtitles_for_foreign_words_are_on_by_themselves_and_none_means_no_others()
    {
        await using var home = await Open();
        home.Engine.Looks["/media/Movies/m-666277.mkv"] = FakeEngine.Look(6000, Three);
        home.Engine.Subtitles = Texts;
        var nora = await home.App.SignIn("Nora");
        var film = await home.Start(nora, Film);
        Assert.Equal("s5", film.Subtitle);
        async Task<string?> Choose(string id)
        {
            Assert.Equal(id is "" ? null : id, (await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Subtitle: id)).Read<PlayStart>()).Subtitle);
            return (await home.Start(nora, Film)).Subtitle;
        }

        Assert.Equal("s4", await Choose("s4"));
        Assert.Equal("s3", await Choose("s3"));
        Assert.Equal("s5", await Choose(""));
        // Words are the screen's own business: nothing began again for them
        Assert.Equal(0, home.Engine.Changed);
    }

    [Fact]
    public async Task A_change_goes_on_from_where_the_screen_is_and_keeps_the_rest()
    {
        await using var home = await Open();
        home.Engine.Looks["/media/Movies/m-666277.mkv"] = FakeEngine.Look(6000, Three);
        var nora = await home.App.SignIn("Nora");
        var film = await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen with { Most = 8000 })).Read<PlayStart>();
        Assert.Equal(8000, home.Engine.Open[film.Id].Wish.Most);
        await Fine(nora.Send("PUT", $"/api/play/{film.Id}/place", new PlayPlace(1234, true)));
        await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Sound: "a3")).Read<PlayStart>();
        Assert.Equal(new Wish(1234, "a3", 8000), home.Engine.Open[film.Id].Wish);
        await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Most: 0, From: 50, Burn: "s2")).Read<PlayStart>();
        Assert.Equal(new Wish(50, "a3", null, "s2"), home.Engine.Open[film.Id].Wish);
        await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Burn: "")).Read<PlayStart>();
        Assert.Equal(new Wish(50, "a3"), home.Engine.Open[film.Id].Wish);
    }

    [Fact]
    public async Task The_intro_and_the_credits_come_from_the_chapters()
    {
        await using var home = await Open();
        async Task<PlayStart> With(params PlayChapter[] chapters)
        {
            home.Engine.Looks["/media/Movies/m-666277.mkv"] = FakeEngine.Look(6000, null, chapters);
            return await home.Start(await home.App.SignIn("Nora"), Film);
        }

        var film = await With(new(0, "Prologue"), new(120, "Intro"), new(210, "One"), new(5700, "Credits"));
        Assert.Equal((new PlaySpan(120, 210), 5700d), (film.Intro, film.Credits));
        // Half an hour is a part of the story, and a name alone says nothing without its end
        film = await With(new(0, "Introduction"), new(1800, "Two"));
        Assert.Equal((null, null), (film.Intro, film.Credits));
        film = await With(new(0, "Főcím"), new(60, "Egy"), new(5800, "Stáblista"));
        Assert.Equal((new PlaySpan(0, 60), 5800d), (film.Intro, film.Credits));
    }

    [Fact]
    public async Task What_the_engine_can_not_do_is_said_and_leaves_nothing_behind()
    {
        await using var home = await Open();
        var (nora, owner) = (await home.App.SignIn("Nora"), await home.App.SignIn("Olga", Role.Owner));
        home.Engine.Looks["/media/Movies/m-666277.mkv"] = null;
        Assert.Equal("file", (await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen)).Problem()).Code);
        home.Engine.Refuses = new Problem("busy", "Two films are being converted already.");
        Assert.Equal("busy", (await nora.Send("POST", "/api/play", new PlayAsk(Other, Theatre.Screen)).Problem()).Code);
        Assert.Equal(new PlayBusy(0, 0), await owner.GetAsync("/api/play/busy").Read<PlayBusy>());
    }

    [Fact]
    public async Task Everything_else_gives_way_from_the_moment_somebody_presses_watch()
    {
        var (home, nora) = await Two();
        await using var _ = home;
        await home.Start(nora, Film);
        // Before movo looks into the file, and not only when it plays. Afterwards everything goes on, also when it couldn't be played
        Assert.NotEmpty(home.Engine.LookedWhile);
        Assert.Equal(0, home.Engine.Opening);
        home.Engine.Refuses = new("busy", "Too much is being converted.");
        Assert.False((await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen))).IsSuccessStatusCode);
        Assert.Equal(0, home.Engine.Opening);
    }
}
