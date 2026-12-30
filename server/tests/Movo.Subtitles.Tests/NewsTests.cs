using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Subtitles.Tests;

/// <summary>Who hears what: once with the film, and once more when they come later.</summary>
public class NewsTests
{
    static async Task<IReadOnlyDictionary<string, string>?> Behind(Home h, string id, bool now, params string[] people) => await h.App.Services.GetRequiredService<ISubtitles>().Behind(id, people, now);
    static IReadOnlyList<(string Text, string To)> Told(Home h) => [.. h.Notify.Told.Select(n => (n.Text, string.Join(' ', n.To.Order())))];

    [Fact]
    public async Task The_message_waits_until_movo_knows_and_then_says_it()
    {
        await using var h = await Home.Open();
        var aron = await h.App.SignIn("Aron");
        h.Requests.By[Home.Dune] = ["aron"];
        h.Offer(1, print: h.Film(say: false));
        Assert.Null(await Behind(h, Home.Dune, false, "aron"));
        await h.Round();
        Assert.Equal(", with Hungarian subtitles", (await Behind(h, Home.Dune, false, "aron"))!["aron"]);
        await h.After(TimeSpan.FromMinutes(5), 2);
        Assert.Empty(h.Notify.Told);
    }

    [Fact]
    public async Task What_comes_later_is_told_once_and_only_to_whoever_asked()
    {
        await using var h = await Home.Open();
        var (aron, mate, lili) = (await h.App.SignIn("Aron"), await h.App.SignIn("Mate"), await h.App.SignIn("Lili"));
        await mate.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["en"], false)).Read<MySubtitles>();
        h.Requests.By[Home.Dune] = ["aron", "mate"];
        var film = h.Film();
        await h.Round();
        var said = (await Behind(h, Home.Dune, false, "aron", "mate"))!;
        Assert.Equal(". Hungarian subtitles come later", Assert.Single(said).Value);
        Assert.True((await h.Title(who: aron)).Languages.Single().Told);
        Assert.False((await h.Title(who: lili)).Languages.Single().Told);
        h.Offer(1, print: film);
        await h.After(TimeSpan.FromDays(1.1));
        Assert.Empty(h.Notify.Told);
        await h.After(TimeSpan.FromMinutes(3), 5);
        Assert.Equal(("Past Lives: Hungarian subtitles are here now", "aron"), Assert.Single(Told(h)));
    }

    [Fact]
    public async Task Somebody_who_doesnt_want_to_hear_it_doesnt_and_somebody_who_does_does()
    {
        await using var h = await Home.Open();
        var (aron, lili) = (await h.App.SignIn("Aron"), await h.App.SignIn("Lili"));
        h.Requests.By[Home.Dune] = ["aron"];
        var film = h.Film();
        await h.Round();
        await Behind(h, Home.Dune, false, "aron");
        const string at = $"/api/subtitles/titles/{Home.Dune}/hu/tell";
        Assert.False((await aron.Send("PUT", at, new SubtitleTell(false)).Read<TitleSubtitles>()).Languages.Single().Told);
        Assert.True((await lili.Send("PUT", at, new SubtitleTell(true)).Read<TitleSubtitles>()).Languages.Single().Told);
        h.Offer(1, print: film);
        await h.After(TimeSpan.FromDays(1.1));
        await h.After(TimeSpan.FromMinutes(3), 2);
        Assert.Equal("lili", Assert.Single(Told(h)).To);
    }

    [Fact]
    public async Task Ten_episodes_are_one_message()
    {
        await using var h = await Home.Open();
        await h.App.SignIn("Aron");
        h.Requests.By[Home.Horses] = ["aron"];
        var films = h.Season(episodes: 10);
        for (var n = 1; n <= 4; n++) h.Offer(n, Home.Horses, print: films[n - 1], season: 1, episode: n, minutes: 50);
        await h.Round();
        Assert.Equal(". Hungarian subtitles for 6 episodes come later", (await Behind(h, Home.Horses, false, "aron"))!["aron"]);
        for (var n = 5; n <= 10; n++) h.Offer(n, Home.Horses, print: films[n - 1], season: 1, episode: n, minutes: 50);
        await h.After(TimeSpan.FromDays(1.1));
        await h.After(TimeSpan.FromMinutes(3), 3);
        Assert.Equal(("Slow Horses: Hungarian subtitles for 6 episodes are here now", "aron"), Assert.Single(Told(h)));
        Assert.Equal(["Hungarian subtitles found for 4 episodes", "Hungarian subtitles found for 6 episodes"], h.Requests.Lines.Select(l => l.Plain));
    }

    [Fact]
    public async Task A_film_that_speaks_their_language_says_that_and_english_is_no_news()
    {
        await using var h = await Home.Open();
        await h.App.SignIn("Aron");
        await (await h.App.SignIn("Mate")).Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["en"], false)).Read<MySubtitles>();
        h.Film(sound: ["hun", "eng"]);
        await h.Round();
        Assert.Equal([("aron", ", in Hungarian")], (await Behind(h, Home.Dune, false, "aron", "mate"))!.Select(s => (s.Key, s.Value)));
    }

    [Theory]
    [InlineData("away")]
    [InlineData("used up")]
    [InlineData("slow")]
    public async Task When_movo_cant_ask_now_the_film_is_told_all_the_same(string why)
    {
        await using var h = await Home.Open();
        await h.App.SignIn("Aron");
        h.Requests.By[Home.Dune] = ["aron"];
        var film = h.Film();
        h.Offer(1, print: film);
        if (why == "away") h.Site.Down = true;
        if (why == "used up") { h.Site.Used = 20; await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>(); }
        if (why == "slow") await h.App.Services.GetRequiredService<Survey>().Go(default); else await h.Round();
        Assert.Equal(why == "slow", await Behind(h, Home.Dune, false, "aron") is null);
        Assert.Equal(". Hungarian subtitles come later", (await Behind(h, Home.Dune, true, "aron"))!["aron"]);
        (h.Site.Down, h.Site.Used) = (false, 0);
        await h.After(TimeSpan.FromDays(1.1));
        await h.After(TimeSpan.FromMinutes(3), 2);
        Assert.Single(h.Notify.Told);
    }

    [Fact]
    public async Task Whoever_leaves_takes_their_languages_along()
    {
        await using var h = await Home.Open();
        var aron = await h.App.SignIn("Aron");
        await aron.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["de"], false)).Read<MySubtitles>();
        h.Requests.By[Home.Dune] = ["aron"];
        var film = h.Film();
        await h.Round();
        await Behind(h, Home.Dune, false, "aron");
        Assert.Equal(2, (await h.Title()).Languages.Count);
        h.Requests.By.Clear();
        await h.App.Services.GetRequiredService<Bus>().Say(new PersonLeft("aron"));
        h.Offer(1, language: "de", print: film);
        await h.After(TimeSpan.FromDays(1.1));
        await h.After(TimeSpan.FromMinutes(3), 2);
        Assert.Equal(["Hungarian"], (await h.Title()).Languages.Select(l => l.Language.Name));
        Assert.Empty(h.Files);
        Assert.Empty(h.Notify.Told);
        Assert.Equal(0, await h.Rows(db => db.Set<TellRow>().CountAsync(t => t.PersonId == "aron")) + await h.Rows(db => db.Set<ReaderRow>().CountAsync()));
    }

    [Fact]
    public async Task After_a_backup_was_put_back_it_looks_at_everything_again()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        await h.Rows(db => db.Set<PieceRow>().ExecuteDeleteAsync());
        await h.Rows(db => db.Set<FileRow>().ExecuteDeleteAsync());
        await h.App.Services.GetRequiredService<Bus>().Say(new DataRestored());
        await h.Round();
        Assert.Equal((SubtitleState.Here, SubtitleFrom.Film), ((await h.Piece()).State, (await h.Piece()).From));
        Assert.Equal([1], h.Site.Counted);
    }
}
