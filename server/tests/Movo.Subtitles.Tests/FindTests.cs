using System.Text;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Subtitles.Tests;

/// <summary>From "a film arrives" to "the subtitles are there".</summary>
public class FindTests
{
    static FakeTrack Inside(string language, string id = Home.Dune, bool pictures = false, bool forced = false, bool packed = false) => new(language, FakeWords.Lines(language[..2] == "hu" ? "hu" : "en", Home.N(id)), pictures, forced, Packed: packed);

    [Fact]
    public async Task Ones_made_for_this_copy_are_taken_first_and_lie_beside_the_film()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1);
        h.Offer(2, print: film);
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        var piece = await h.Piece();
        Assert.Equal((SubtitleState.Here, SubtitleFrom.Service, SubtitleFit.Sure), (piece.State, piece.From, piece.Fit));
        Assert.Equal([2], h.Site.Counted);
        var text = File.ReadAllText(Home.Beside(film), new UTF8Encoding(false, true));
        Assert.Contains("Őrizd meg jól", text);
        Assert.StartsWith("1\r\n00:00:4", text);
        Assert.Equal("Found Hungarian subtitles made for this copy", Assert.Single(await h.History()).Text);
        Assert.Equal((Home.Dune, "Hungarian subtitles found, made for this copy"), (h.Requests.Lines.Single().Title, h.Requests.Lines.Single().Plain));
        Assert.Equal(["Dune (2021).mkv"], h.Player.Heard);
        Assert.Empty(h.Site.Faults);
        // They are here, so nobody asks again
        var asked = h.Site.Asked.Count;
        await h.After(TimeSpan.FromDays(2), 3);
        Assert.Equal(asked, h.Site.Asked.Count);
    }

    [Fact]
    public async Task Until_somebody_signs_in_nothing_is_asked_and_nothing_warns()
    {
        await using var h = await Home.Open(signIn: false);
        h.Film();
        await h.After(TimeSpan.FromHours(8), 4);
        var now = await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>();
        Assert.Equal((SubtitleService.Off, false, null), (now.Service, now.KeyRefused, now.Since));
        Assert.Equal(SubtitleState.Off, (await h.Piece()).State);
        Assert.Equal((SubtitleService.Off, null, null, false), (await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>() is var s ? (s.Service, s.User, s.Key, s.KeyFixed) : default));
        Assert.Empty(await h.Nora.Send("GET", "/api/subtitles/needs").Read<List<SubtitleNeed>>());
        Assert.Empty(await h.App.Services.GetServices<IHealth>().Single(x => x is Health).Look());
        Assert.Empty((await h.App.Services.GetRequiredService<ISubtitles>().Behind(Home.Dune, ["nora"], false))!);
        Assert.Empty(h.Notify.Told);
        Assert.Empty(h.Site.Asked);
    }

    [Theory]
    [InlineData("speaks", SubtitleState.NotNeeded)]
    [InlineData("inside", SubtitleState.Inside)]
    [InlineData("pictures", SubtitleState.Inside)]
    [InlineData("beside", SubtitleState.Here)]
    [InlineData("nameless", SubtitleState.Here)]
    public async Task What_the_film_speaks_or_has_is_never_looked_for(string what, SubtitleState state)
    {
        await using var h = await Home.Open();
        var film = h.Film(sound: what == "speaks" ? ["eng", "hun"] : null, inside: what is "inside" or "pictures" ? [Inside("hun", pictures: what == "pictures")] : null, say: false);
        if (what == "beside") File.WriteAllText(Home.Beside(film, ".hun.srt"), "anything");
        if (what == "nameless") File.WriteAllBytes(Home.Beside(film, ".srt"), FakeWords.Lines("hu", 1).Bytes(1250));
        h.Arrived(Home.Dune);
        h.Offer(1, print: film);
        await h.Round();
        Assert.Equal(state, (await h.Piece()).State);
        Assert.Equal(0, h.Searches);
        Assert.Empty(h.Site.Counted);
    }

    [Fact]
    public async Task Only_the_foreign_words_inside_are_not_enough()
    {
        await using var h = await Home.Open();
        var film = h.Film(inside: [Inside("hun", forced: true)]);
        h.Offer(1, print: film);
        await h.Round();
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
    }

    [Fact]
    public async Task Whoever_asked_gets_what_they_read_and_nobody_else_costs_a_download()
    {
        await using var h = await Home.Open();
        var (aron, mate) = (await h.App.SignIn("Aron"), await h.App.SignIn("Mate"));
        await aron.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["de"], false)).Read<MySubtitles>();
        await mate.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["fr"], false)).Read<MySubtitles>();
        h.Requests.By[Home.Dune] = ["aron"];
        var film = h.Film();
        foreach (var (id, l) in new[] { (1, "hu"), (2, "de"), (3, "fr") }) h.Offer(id, language: l, print: film);
        await h.Round();
        Assert.Equal(["Dune (2021).de.srt", "Dune (2021).hu.srt"], h.Files);
        Assert.Equal(1, h.Searches);
        Assert.Contains("languages=de,hu", h.Site.Asked.Single(a => a.StartsWith("GET subtitles", StringComparison.Ordinal)));
        // Mate reads French, and nobody with French asked. They see it and can press. For whoever runs movo it is nothing that this title lacks
        Assert.Equal(["hu", "de"], (await h.Title()).Languages.Select(l => l.Language.Code));
        Assert.Equal(SubtitleState.Older, (await h.Piece(language: "fr", who: mate)).State);
        Assert.DoesNotContain((await h.Title(who: aron)).Languages, l => l.Language.Code == "fr");
        await mate.Send("POST", $"/api/subtitles/titles/{Home.Dune}/fr/look", new SubtitleLook()).Read<TitleSubtitles>();
        await h.Round();
        Assert.Contains("Dune (2021).fr.srt", h.Files);
    }

    [Fact]
    public async Task Foreign_words_only_get_a_file_of_their_own_and_are_never_missing()
    {
        await using var h = await Home.Open();
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Foreign: true)).Read<SubtitleSettings>();
        var (film, other) = (h.Film(sound: ["hun"]), h.Film(Home.Rain, "Rain (2019)", ["hun"]));
        h.Site.All.Add(h.Offer(1, lines: [.. FakeWords.Lines("hu", 5, most: 6)], print: film) with { Id = 2, Foreign = true });
        await h.Round();
        Assert.Equal(["Dune (2021).hu.forced.srt"], h.Files);
        Assert.True((await h.Piece()).Foreign);
        Assert.Equal(SubtitleState.NotNeeded, (await h.Piece()).State);
        Assert.Empty(await h.App.Services.GetRequiredService<ISubtitles>().Lacking(new("nora", "Nora", Role.Owner, "s")));
        // There are none for the other one. movo looks three times and then leaves it
        var asked = h.Searches;
        await h.After(TimeSpan.FromDays(1), 120);
        Assert.Equal(asked + 4, h.Searches);
    }

    [Fact]
    public async Task For_people_who_dont_hear_well_the_ones_with_sounds_come_first()
    {
        await using var h = await Home.Open();
        var aron = await h.App.SignIn("Aron");
        await aron.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["hu"], true)).Read<MySubtitles>();
        h.Requests.By[Home.Dune] = ["aron"];
        var film = h.Film();
        h.Offer(1, print: film);
        h.Site.All.Add(h.Offer(3, print: film) with { Id = 2, Sounds = true });
        h.Site.All.RemoveAll(f => f.Id == 3);
        await h.Round();
        Assert.Equal(["Dune (2021).hu.sdh.srt"], h.Files);
        Assert.True((await h.Piece()).Sounds);
    }

    [Fact]
    public async Task Ones_for_another_copy_are_moved_when_they_come_too_late_and_that_is_said()
    {
        await using var h = await Home.Open();
        var film = h.Film(inside: [Inside("eng", packed: true)]);
        h.Offer(1, lines: FakeWords.Lines("hu", Home.N(Home.Dune)).Moved(2.4));
        await h.Round();
        var piece = await h.Piece();
        Assert.Equal((SubtitleFit.Sure, -2.4), (piece.Fit, piece.MovedBy));
        var (moved, right) = (Text.Read(File.ReadAllBytes(Home.Beside(film)), null).Lines, FakeWords.Lines("hu", Home.N(Home.Dune)));
        Assert.All(moved.Zip(right), p => Assert.Equal(p.Second.At, p.First.At, .06));
        Assert.DoesNotContain(await h.History(), c => c.Text.StartsWith("Moved", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Ones_that_belong_to_something_else_are_passed_over_and_never_taken_again()
    {
        await using var h = await Home.Open();
        h.Film(inside: [Inside("eng")]);
        h.Site.All.Add(h.Offer(1, lines: FakeWords.Lines("hu", 77)) with { Taken = 9000 });
        h.Site.All.RemoveAll(f => f is { Id: 1, Taken: 0 });
        h.Offer(2, lines: FakeWords.Lines("hu", 78, 140));
        h.Offer(3);
        await h.Round();
        Assert.Equal(3, h.Site.Counted.Count);
        Assert.Equal(SubtitleFit.Sure, (await h.Piece()).Fit);
        var offers = await h.Nora.Send("GET", $"/api/subtitles/titles/{Home.Dune}/hu/offers").Read<SubtitleOffers>();
        Assert.Equal([true, false, false], offers.Offers.Select(o => o.Best));
        Assert.True(offers.Offers[0].Taken);
        Assert.Contains(offers.Offers, o => o.Title == "For a longer version" && o.Why.Any(w => w is { Tone: ReasonTone.Bad } && w.Text.EndsWith("minutes longer than this film, so it can't fit", StringComparison.Ordinal)));
        Assert.Contains(offers.Offers, o => o.Why.Any(w => w is { Tone: ReasonTone.Bad, Text: "Its lines don't begin where the others in this copy do" }));
        Assert.Equal(3, h.Site.Counted.Count);
    }

    [Fact]
    public async Task A_guess_goes_on_until_one_made_for_this_copy_is_there()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1);
        await h.Round();
        Assert.Equal(SubtitleFit.Likely, (await h.Piece()).Fit);
        Assert.Equal("Found Hungarian subtitles", (await h.History())[0].Text);
        h.Offer(3);
        await h.After(TimeSpan.FromDays(1));
        Assert.Single(h.Site.Counted);
        h.Offer(2, print: film, lines: [.. FakeWords.Lines("hu", Home.N(Home.Dune)).Select(l => l with { Text = $"{l.Text} Igen." })]);
        await h.After(TimeSpan.FromDays(1));
        Assert.Equal((SubtitleFit.Sure, "Replaced with better ones, made for this copy"), ((await h.Piece()).Fit, (await h.History())[0].Text));
        Assert.Contains("Igen.", File.ReadAllText(Home.Beside(film)));
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Single(h.Requests.Lines);
    }

    [Fact]
    public async Task What_a_machine_translated_and_what_comes_in_parts_is_never_taken_by_itself()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Site.All.Add(h.Offer(1, print: film) with { Machine = true });
        h.Site.All.Add(h.Offer(1, print: film) with { Parts = 2 });
        h.Site.All.Add(h.Offer(1, print: film) with { Says = 4711 });
        h.Site.All.RemoveAll(f => f is { Machine: false, Parts: 1, Says: null });
        await h.Round();
        Assert.Empty(h.Files);
        Assert.Empty(h.Site.Counted);
        var piece = await h.Piece();
        Assert.Equal((SubtitleState.NoneYet, 1), (piece.State, piece.Tries));
        Assert.InRange(piece.NextAt!.Value - h.Clock.GetUtcNow(), TimeSpan.FromHours(23), TimeSpan.FromHours(24));
        Assert.Equal("No good Hungarian subtitles yet. movo looks again tomorrow", h.Requests.Lines.Single().Plain);
        var offers = await h.Nora.Send("GET", $"/api/subtitles/titles/{Home.Dune}/hu/offers").Read<SubtitleOffers>();
        Assert.True(offers.NoneFits);
        Assert.Contains(offers.Offers, o => o.Title == "Translated by a machine" && o.Why.Any(w => w.Text == "Sentences can be odd. movo never takes these by itself"));
    }

    [Fact]
    public async Task It_looks_again_every_day_then_every_week_then_every_month()
    {
        await using var h = await Home.Open();
        h.Film();
        await h.Round();
        var per = new List<int>();
        foreach (var days in new[] { 14, 7 * 10, 30 * 6 })
        {
            var before = h.Searches;
            await h.After(TimeSpan.FromHours(6), days * 4);
            // By fingerprint, and then by its number
            per.Add((h.Searches - before) / 2);
        }

        Assert.InRange(per[0], 13, 14);
        Assert.InRange(per[1], 9, 11);
        Assert.InRange(per[2], 5, 7);
        Assert.Empty(h.Site.Counted);
        Assert.Single(h.Requests.Lines);
    }

    [Fact]
    public async Task What_somebody_asked_for_goes_first_and_the_first_episode_before_the_second()
    {
        await using var h = await Home.Open();
        h.Site.Most = 0;
        h.Season(episodes: 3);
        h.Season(season: 2, episodes: 1);
        h.Film();
        h.Film(Home.Rain, "Rain (2019)");
        await h.Round();
        await h.Nora.Send("POST", $"/api/subtitles/titles/{Home.Rain}/hu/look", new SubtitleLook()).Read<TitleSubtitles>();
        h.Site.Most = 20;
        h.Site.Asked.Clear();
        await h.After(TimeSpan.FromDays(1));
        var order = h.Site.Asked.Where(a => a.Contains("tmdb_id", StringComparison.Ordinal)).Select(a => a.Contains("season_number=", StringComparison.Ordinal) ? $"{a.Split("season_number=")[1]}" : a.Split("tmdb_id=")[1]).ToList();
        Assert.Equal("496243", order[0]);
        Assert.Equal(6, order.Count);
        var episodes = h.Site.Asked.Where(a => a.Contains("episode_number", StringComparison.Ordinal)).Select(a => (a.Split("season_number=")[1], a.Split("episode_number=")[1].Split('&')[0])).ToList();
        Assert.Equal([("1", "1"), ("1", "2"), ("1", "3"), ("2", "1")], episodes);
        Assert.Empty(h.Site.Faults);
    }

    [Fact]
    public async Task What_somebody_asked_for_long_ago_counts_in_their_language_too()
    {
        await using var h = await Home.Open(signIn: false);
        var (aron, lili) = (await h.App.SignIn("Aron"), await h.App.SignIn("Lili"));
        await lili.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["de"], false)).Read<MySubtitles>();
        h.Requests.By[Home.Rain] = ["lili"];
        h.Film();
        h.Film(Home.Rain, "Rain (2019)");
        foreach (var name in new[] { "Dune (2021)", "Rain (2019)" }) File.WriteAllBytes(Path.Combine(h.Movies, name, $"{name}.hu.srt"), FakeWords.Lines("hu", 1, 100).Bytes());
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Home: ["hu"])).Read<SubtitleSettings>();
        var now = await h.Start();
        // Both have Hungarian ones. German is only missing where Lili asked
        Assert.Equal((false, 1, 0), (now.Old, now.OldCount, now.Waiting));
        Assert.Equal(["hu"], (await h.Title()).Languages.Select(l => l.Language.Code));
        Assert.Equal([("hu", SubtitleState.Here), ("de", SubtitleState.Older)], (await h.Title(Home.Rain)).Languages.Select(l => (l.Language.Code, l.Pieces.Single().State)));
        Assert.Equal(["hu"], (await h.Title(Home.Rain, aron)).Languages.Select(l => l.Language.Code));
        now = await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Old: true)).Read<SubtitleSettings>();
        Assert.Equal((1, 1), (now.OldCount, now.Waiting));
    }

    [Fact]
    public async Task Films_from_before_wait_until_the_owner_switches_them_on()
    {
        await using var h = await Home.Open(signIn: false);
        h.Offer(1, print: h.Film());
        h.Offer(2, Home.Rain, print: h.Film(Home.Rain, "Rain (2019)"));
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Home: ["hu"])).Read<SubtitleSettings>();
        var now = await h.Start();
        Assert.Equal((false, 2, 0, null), (now.Old, now.OldCount, now.Waiting, now.Sweep));
        h.Clock.Ahead += TimeSpan.FromMinutes(1);
        await h.Round();
        Assert.Equal(0, h.Searches - 1);
        Assert.Empty(h.Files);
        Assert.Equal(SubtitleState.Older, (await h.Piece()).State);
        // Signing in again changes nothing about that
        await h.Start();
        await h.Round();
        Assert.Empty(h.Files);
        // One of them, because somebody pressed
        await h.Nora.Send("POST", $"/api/subtitles/titles/{Home.Rain}/hu/look", new SubtitleLook()).Read<TitleSubtitles>();
        await h.Round();
        Assert.Equal(["Rain (2019).hu.srt"], h.Files);
        now = await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Old: true)).Read<SubtitleSettings>();
        Assert.Equal((1, 1, new SubtitleSweep(0, 1)), (now.OldCount, now.Waiting, now.Sweep));
        await h.Round();
        Assert.Equal(2, h.Files.Count);
        Assert.Null((await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>()).Sweep);
        // A film that comes now needs none of that
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Old: false)).Read<SubtitleSettings>();
        h.Offer(3, "m-335984", print: h.Film("m-335984", "New (2017)"));
        await h.Round();
        Assert.Equal(3, h.Files.Count);
    }

    [Theory]
    [InlineData(1250, false)]
    [InlineData(65001, true)]
    public async Task Hungarian_letters_are_right_however_the_file_was_saved(int page, bool broken)
    {
        await using var h = await Home.Open();
        var film = h.Film();
        var words = FakeWords.Lines("hu", Home.N(Home.Dune));
        var bytes = broken ? words.Select(l => l with { Text = l.Text.Replace('ő', 'õ').Replace('ű', 'û').Replace('Ő', 'Õ') }).Bytes(page) : words.Bytes(page);
        h.Site.All.Add(h.Offer(1, print: film) with { Id = 2, Words = () => bytes });
        h.Site.All.RemoveAll(f => f.Id == 1);
        await h.Round();
        var text = File.ReadAllText(Home.Beside(film), new UTF8Encoding(false, true));
        Assert.Contains("Gyűrűt keresünk", text);
        Assert.Contains("Őrizd", text);
        Assert.DoesNotContain("õ", text);
        Assert.DoesNotContain("û", text);
    }

    [Fact]
    public async Task One_film_costs_three_downloads_at_most_in_one_go()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        for (var n = 1; n <= 7; n++) h.Offer(n, print: film, lines: FakeWords.Lines("en", Home.N(Home.Dune)));
        await h.Round();
        Assert.Equal(3, h.Site.Counted.Count);
        await h.Round();
        Assert.Equal(3, h.Site.Counted.Count);
        // The others get their turn on the next days
        await h.After(TimeSpan.FromDays(1.1));
        Assert.Equal(6, h.Site.Counted.Distinct().Count());
        Assert.Empty(h.Files);
    }

    [Fact]
    public async Task One_that_says_it_is_for_another_film_is_never_taken_by_itself()
    {
        await using var h = await Home.Open();
        h.Film();
        h.Site.All.Add(h.Offer(1) with { Id = 2, Says = 603, Taken = 90_000 });
        h.Site.All.RemoveAll(f => f.Id == 1);
        await h.Round();
        Assert.Empty(h.Files);
        Assert.Empty(h.Site.Counted);
        var offer = (await h.Nora.Send("GET", $"/api/subtitles/titles/{Home.Dune}/hu/offers").Read<SubtitleOffers>()).Offers.Single();
        Assert.Equal(("For another film", ReasonTone.Bad), (offer.Title, offer.Why.Single(w => w.Text == "It says that it is for another film").Tone));
    }

    [Theory]
    [InlineData("english", "It is in English")]
    [InlineData("page", "The file can't be read")]
    [InlineData("large", "The file couldn't be taken")]
    [InlineData("lines", "The file can't be read")]
    [InlineData("zip", "The file can't be read")]
    [InlineData("nothing", "The file can't be read")]
    [InlineData("lost", "Its letters can't be read any more")]
    public async Task A_file_that_is_no_good_is_passed_over_and_the_next_one_taken(string what, string why)
    {
        await using var h = await Home.Open();
        var film = h.Film();
        byte[] bytes = what switch
        {
            "english" => FakeWords.Lines("en", Home.N(Home.Dune)).Bytes(),
            "page" => Encoding.UTF8.GetBytes("<html><body>Please wait</body></html>"),
            "large" => new byte[6 << 20],
            "lines" => Enumerable.Range(0, 100_000).Select(i => new FakeLine(i * .05, .04, "és")).Bytes(),
            "zip" => [0x50, 0x4B, 3, 4, 0, 0, 0, 0],
            "lost" => FakeWords.Lines("hu", Home.N(Home.Dune)).Select(l => l with { Text = l.Text.Replace('ő', '\ufffd').Replace('é', '\ufffd') }).ToList().Bytes(),
            _ => [],
        };
        h.Site.All.Add(h.Offer(1, print: film) with { Id = 2, Words = () => bytes, Taken = 5000 });
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Contains("Őrizd", File.ReadAllText(Home.Beside(film)));
        Assert.Equal([2, 1], h.Site.Counted);
        var offers = await h.Nora.Send("GET", $"/api/subtitles/titles/{Home.Dune}/hu/offers").Read<SubtitleOffers>();
        Assert.Contains(offers.Offers, o => o.Why.Any(w => w.Text == why));
    }
}
