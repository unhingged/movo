using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Subtitles.Tests;

/// <summary>What somebody who watches a film can have movo look for, without starting again.</summary>
public class WatchTests
{
    static string At(string code) => $"/api/subtitles/titles/{Home.Dune}/{code}/look";

    static async Task<IReadOnlyList<PlayFind>?> Finds(Home h, string who, Role role, string title = Home.Dune, int? season = null, int? episode = null) =>
        await h.App.Services.GetRequiredService<ISubtitles>().Finds(title, season, episode, new Caller(who, who, role, ""));

    static async Task<PlayFind> One(Home h, string code) => (await Finds(h, "nora", Role.Owner))!.Single(f => f.Language.Code == code);

    [Fact]
    public async Task What_they_read_comes_first_and_what_is_there_is_not_offered()
    {
        await using var h = await Home.Open();
        h.Film();
        await h.Round();
        var all = (await Finds(h, "nora", Role.Owner))!;
        Assert.Equal(("hu", true), (all[0].Language.Code, all[0].Reads));
        Assert.All(all.Skip(1), f => Assert.False(f.Reads));
        // The film speaks English, and somebody may want to read it as well. What lies inside the film, the player leaves out by itself
        Assert.Equal(["en", "de", "fr", "es"], all.Skip(1).Take(4).Select(f => f.Language.Code));
        Assert.Equal(all.Count, all.Select(f => f.Language.Code).Distinct().Count());

        h.Offer(1);
        await h.After(TimeSpan.FromDays(8), 2);
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
        Assert.DoesNotContain((await Finds(h, "nora", Role.Owner))!, f => f.Language.Code == "hu");
    }

    [Fact]
    public async Task A_viewer_and_a_home_without_the_service_are_offered_nothing()
    {
        await using var h = await Home.Open();
        h.Film();
        await h.Round();
        Assert.Null(await Finds(h, "vera", Role.Viewer));
        var vera = await h.App.SignIn("Vera", Role.Viewer);
        Assert.Equal(System.Net.HttpStatusCode.Forbidden, (await vera.Send("POST", At("de"), new SubtitleLook())).StatusCode);

        await using var off = await Home.Open(signIn: false);
        off.Film();
        await off.Round();
        Assert.Null(await Finds(off, "nora", Role.Owner));
    }

    [Fact]
    public async Task A_language_nobody_here_reads_is_found_while_somebody_watches()
    {
        await using var h = await Home.Open();
        h.Offer(1, language: "de", print: h.Film());
        await h.Round();
        Assert.Equal((FindState.Missing, null), await One(h, "de") is var before ? (before.State, before.Why) : default);

        h.Looked.Titles.Clear();
        var aron = await h.App.SignIn("Aron");
        await aron.Send("POST", At("de"), new SubtitleLook()).Read<TitleSubtitles>();
        Assert.Equal(FindState.Looking, (await One(h, "de")).State);
        Assert.Empty(h.Looked.Titles);
        await h.Round();
        Assert.DoesNotContain((await Finds(h, "nora", Role.Owner))!, f => f.Language.Code == "de");
        Assert.Contains("Dune (2021).de.srt", h.Files);
        Assert.Contains(Home.Dune, h.Looked.Titles);
    }

    [Fact]
    public async Task When_there_are_none_it_says_so_and_when_it_looks_again()
    {
        await using var h = await Home.Open();
        h.Film();
        await h.Round();
        h.Looked.Titles.Clear();
        await h.Nora.Send("POST", At("de"), new SubtitleLook()).Read<TitleSubtitles>();
        await h.Round();
        var none = await One(h, "de");
        Assert.Equal(FindState.None, none.State);
        Assert.Matches(@"^Nothing fits this copy yet\. movo looks again (later|today|tomorrow|in \d days|in a week|in \d+ weeks)\.$", none.Why);
        Assert.Equal([Home.Dune], h.Looked.Titles.Distinct());
    }

    [Fact]
    public async Task What_waits_says_why()
    {
        await using var h = await Home.Open();
        h.Film();
        await h.Round();
        (h.Site.Most, h.Site.Used) = (5, 5);
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        await h.Nora.Send("POST", At("de"), new SubtitleLook()).Read<TitleSubtitles>();
        await h.Round();
        Assert.Matches(@"^The subtitles for today are used up\. movo goes on (today|tomorrow) at \d\d:\d\d\.$", await One(h, "de") is { State: FindState.Waits } used ? used.Why : "");
        // Nobody asked for French yet, so there is nothing to explain
        Assert.Equal((FindState.Missing, null), await One(h, "fr") is var fr ? (fr.State, fr.Why) : default);
    }

    [Fact]
    public async Task An_episode_is_asked_for_by_itself()
    {
        await using var h = await Home.Open();
        var films = h.Season(episodes: 3);
        h.Offer(7, Home.Horses, "de", print: films[1], season: 1, episode: 2, minutes: 50);
        await h.Round();
        await h.Nora.Send("POST", $"/api/subtitles/titles/{Home.Horses}/de/look", new SubtitleLook(1, [2])).Read<TitleSubtitles>();
        async Task<FindState?> State(int n) => (await Finds(h, "nora", Role.Owner, Home.Horses, 1, n))!.SingleOrDefault(f => f.Language.Code == "de")?.State;
        Assert.Equal((FindState.Missing, FindState.Looking), (await State(1), await State(2)));
        await h.Round();
        Assert.Equal((FindState.Missing, null), (await State(1), await State(2)));
        Assert.Contains("Slow Horses S01E02.de.srt", h.Files);
    }
}
