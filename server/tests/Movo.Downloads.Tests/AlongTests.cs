using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>A download brings more than somebody asked for. Nothing goes into the library that nobody wanted, and the request doesn't wait for the answer.</summary>
public sealed class AlongTests
{
    const string Horses = "s-95480", Name = "Slow.Horses.S01.1080p.WEB-DL-ONE";

    static Dictionary<string, byte[]> Episodes(params (int Season, int Number)[] all) => all.ToDictionary(e => $"Slow.Horses.S0{e.Season}E0{e.Number}.1080p.WEB-DL-ONE.mkv", _ => FakeFilm.Matroska(50, ["eng"]));
    static (int, int)[] Season(int season) => [.. Enumerable.Range(1, 6).Select(n => (season, n))];
    static Dictionary<string, byte[]> Both => Episodes([.. Season(1), .. Season(2)]);

    static int Filed(Home home, int season) => home.InLibrary.Count(f => f.Contains($"Season 0{season}/", StringComparison.Ordinal));
    static async Task<CheckView> Only(HttpClient who) => Assert.Single(await who.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());

    [Fact]
    public async Task The_season_that_was_asked_for_is_ready_and_the_other_one_is_a_question()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Arrives(Horses, Name, Both, sharing: new(1, null), seasons: [1]);
        await home.Round();
        Assert.Equal((6, 0), (Filed(home, 1), Filed(home, 2)));
        Assert.Equal(6, Assert.Single(home.Said.OfType<DownloadLanded>()).Files.Count);
        Assert.Empty(home.Said.OfType<CheckNeeded>());
        Assert.Equal("Slow Horses: season 2 is in there too", Assert.Single(home.Notify.Told).Text);

        var check = await Only(nora);
        Assert.Equal(("more", "Season 2 is in there too.", false, true, false, "Series, season 2"), (check.Code, check.Why, check.Sure, check.CanFile, check.ByHand, check.What));
        Assert.Equal(["Season 2 is in there too, and nobody asked for it", "What was asked for is in the library"], check.Clues.Select(c => c.Text));
        Assert.Equal(6, check.Files.Count);
        Assert.All(check.Files, f => Assert.Contains("S02", f.Name));
        Assert.Null(check.RequestId);

        // Sharing is over, but nobody has said yet whether season 2 stays
        var hash = home.Torrents.All.Keys.Single();
        home.Torrents.Now(hash, d => d with { Ratio = 2 });
        await home.Round();
        Assert.Contains(hash, home.Torrents.All.Keys);

        await nora.Send("POST", $"/api/checks/{check.Id}/yes", new CheckAnswer(false)).Read<Settled>();
        await home.Settled();
        await home.Round();
        Assert.Equal((6, 6), (Filed(home, 1), Filed(home, 2)));
        Assert.Equal(12, home.Library.Holdings[Horses].Files.Count);
        Assert.Single(home.Said.OfType<DownloadLanded>());
        Assert.Empty(home.Torrents.All);
        Assert.Contains(home.Torrents.Did, d => d == $"remove {hash} with files");
    }

    [Fact]
    public async Task What_is_left_out_is_shared_as_long_as_the_rule_asks_and_only_then_goes()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Arrives(Horses, Name, Both, sharing: new(1, null), seasons: [1]);
        await home.Round();
        var id = (await Only(nora)).Id;

        // Out, back again, and out
        await nora.Send("POST", $"/api/checks/{id}/leave").Read<Settled>();
        home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = 2 });
        await home.Round();
        await nora.Send("POST", "/api/downloads/undo", new UndoPress([id])).Read<string>();
        Assert.Equal(id, (await Only(nora)).Id);
        home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = .5 });
        await nora.Send("POST", $"/api/checks/{id}/leave").Read<Settled>();
        await home.Settled();
        Assert.Equal(12, home.Files(home.Finished).Count());
        Assert.Single(home.Torrents.All);

        home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = 1.1 });
        await home.Round();
        Assert.Empty(home.Torrents.All);
        Assert.Empty(home.Files(home.Finished));
        Assert.Equal((6, 0), (Filed(home, 1), Filed(home, 2)));
        Assert.Empty(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());
    }

    /// <summary>Moving ends the sharing, so no app cleans up later. movo doesn't delete it by itself, and says where it stays.</summary>
    [Theory, InlineData(AfterDownload.Move), InlineData(AfterDownload.Auto)]
    public async Task The_question_says_where_the_files_stay_when_nobody_cleans_them_up(AfterDownload after)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Set<Places>(p => p.After = after);
        await home.Arrives(Horses, Name, Both, seasons: [1]);
        for (var i = 0; i < 3; i++) await home.Round();
        var check = await Only(nora);
        Assert.Equal(after is AfterDownload.Move ? home.Finished : null, check.Stays);
        Assert.True(check.CanFile);
        await nora.Send("POST", $"/api/checks/{check.Id}/leave").Read<Settled>();
        await home.Settled();
        await home.Round();
        Assert.Equal(after is AfterDownload.Move ? 6 : 12, home.Files(home.Finished).Count());
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task On_Usenet_the_rest_waits_in_the_finished_folder_until_somebody_decides(bool keep)
    {
        await using var home = await Home.Open(usenet: true);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        home.Usenet.Brings = _ => Both;
        await home.With<IDownloads, string>(d => d.Start(new(Protocol.Usenet, Name, Sabnzbd.TestFile(), null, null), new("r1", Titles.Of(Horses), [1], [])));
        for (var i = 0; i < 12; i++) await home.Round();
        Assert.Equal((6, 0), (Filed(home, 1), Filed(home, 2)));
        var finished = Path.Combine(home.Root, "sab", "finished", "movo");
        Assert.Equal(6, home.Files(finished).Count());
        Assert.Single(home.Usenet.Jobs);

        await nora.Send("POST", $"/api/checks/{(await Only(nora)).Id}/{(keep ? "yes" : "leave")}", new CheckAnswer(false)).Read<Settled>();
        await home.Settled();
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Equal((6, keep ? 6 : 0), (Filed(home, 1), Filed(home, 2)));
        Assert.Empty(home.Files(finished));
        Assert.Empty(home.Usenet.Jobs);
    }

    [Fact]
    public async Task Whatever_somebody_agreed_to_is_filed_without_a_question()
    {
        // The order names both
        await using (var home = await Home.Open())
        {
            await home.Arrives(Horses, Name, Both, seasons: [1, 2]);
            await home.Round();
            Assert.Equal((6, 6), (Filed(home, 1), Filed(home, 2)));
            Assert.Single(await home.Jobs());
        }

        // Another part of the same request looks for season 2. While that still waits for a yes, nobody agreed
        foreach (var state in new[] { RequestState.Searching, RequestState.Asked })
        {
            await using var home = await Home.Open();
            home.Requests.All[Horses] = new("r1", Horses, TitleKind.Series, "Slow Horses", 2022, [], default, state, 0, null, null, null, false, [1, 2], [], null, [], null, null, []);
            await home.Arrives(Horses, Name, Both, seasons: [1]);
            await home.Round();
            Assert.Equal((6, state is RequestState.Searching ? 6 : 0), (Filed(home, 1), Filed(home, 2)));
        }
    }

    [Fact]
    public async Task The_name_of_a_release_is_what_somebody_saw_when_they_chose_it()
    {
        static ReleaseFacts Facts(int[] seasons, int[] episodes) => new Names().Read("x") with { Seasons = seasons, Episodes = episodes };
        async Task<string> Agreed(ReleaseFacts name, int[] seasons, EpisodeRef[] episodes) =>
            await new Asked(new Says(name), new StandInRequests()).Of(new() { Id = "a", RequestId = "r", Name = "n", App = AppKind.QBittorrent, Title = Titles.Of(Horses), Seasons = seasons, Episodes = episodes }, default) is var fits ? $"{fits(new(1, 3))} {fits(new(1, 4))} {fits(new(2, 1))}" : "";

        Assert.Equal("True True False", await Agreed(Facts([1], []), [1], []));
        Assert.Equal("True True True", await Agreed(Facts([1, 2], []), [1], []));
        // One episode was missing, and only the whole season could be found
        Assert.Equal("True True False", await Agreed(Facts([1], []), [], [new(1, 3)]));
        Assert.Equal("True False False", await Agreed(Facts([1], [3]), [], [new(1, 3)]));
        Assert.Equal("True True False", await Agreed(Facts([], [3, 4]), [], [new(1, 3)]));
        // It doesn't say, so nobody knew
        Assert.Equal("True True False", await Agreed(Facts([], []), [1], []));
        // All of the series
        Assert.Equal("True True True", await Agreed(Facts([1], []), [], []));
    }

    sealed class Says(ReleaseFacts what) : IReleases
    {
        public ReleaseFacts Read(string name) => what;
        public Task<Found> Search(Wanted wanted, CancellationToken cancel = default) => throw new NotSupportedException();
        public IReadOnlyList<OfferView> Judge(IReadOnlyList<OfferView> offers, Wanted wanted) => offers;
        public Task<Grab> Fetch(string offerId, CancellationToken cancel = default) => throw new NotSupportedException();
        public Task<OfferView> FromLink(string link, Wanted wanted, CancellationToken cancel = default) => throw new NotSupportedException();
    }

    [Fact]
    public async Task One_episode_was_asked_for_and_the_whole_season_is_inside()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Arrives(Horses, "Slow.Horses.S01E03.1080p.WEB-DL-ONE", Episodes(Season(1)), episodes: [new(1, 3)]);
        await home.Round();
        Assert.Equal(["Series/Slow Horses (2022)/Season 01/Slow Horses S01E03.mkv"], home.InLibrary);
        Assert.Equal("Episodes 1, 2, 4, 5 and 6 of season 1 are in there too.", (await Only(nora)).Why);
    }

    [Fact]
    public async Task What_the_library_has_already_is_no_question()
    {
        await using var home = await Home.Open();
        await home.Arrives(Horses, "Slow.Horses.S02.720p.WEB-DL-OLD", Episodes(Season(2)), seasons: [2], request: "r0");
        var old = home.InLibrary.ToDictionary(f => f, f => File.ReadAllBytes(Path.Combine(home.Root, f)));
        await home.Arrives(Horses, Name, Both, seasons: [1]);
        await home.Round();
        Assert.Equal((6, 6), (Filed(home, 1), Filed(home, 2)));
        Assert.DoesNotContain(await home.Jobs(), j => j.From is not null);
        Assert.All(old, f => Assert.Equal(f.Value, File.ReadAllBytes(Path.Combine(home.Root, f.Key))));
    }

    [Fact]
    public async Task Nobody_has_to_answer_once_the_season_came_another_way()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Arrives(Horses, Name, Both, seasons: [1]);
        await home.Round();
        Assert.Equal("more", (await Only(nora)).Code);
        await home.Arrives(Horses, "Slow.Horses.S02.1080p.WEB-DL-TWO", Episodes(Season(2)), seasons: [2], request: "r2");
        await home.Do<Bus>(b => b.Say(new LibraryChanged([Horses])));
        Assert.Empty(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());
        Assert.Equal((6, 6), (Filed(home, 1), Filed(home, 2)));
    }

    [Fact]
    public async Task The_same_torrent_for_the_other_season_answers_the_question()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var torrent = TorrentFile.Make(Name, [1, 2, 3], "x");
        var first = await home.Start(Horses, Name, torrent, seasons: [1]);
        home.Torrents.Finish((await home.Job(first)).AppId!, Both);
        await home.Round();
        await home.Round();
        Assert.Equal("more", (await Only(nora)).Code);
        await home.Start(Horses, Name, torrent, seasons: [2], request: "r2");
        await home.Round();
        await home.Round();
        Assert.Empty(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());
        Assert.Equal((6, 6), (Filed(home, 1), Filed(home, 2)));
        Assert.Equal(["r1", "r2"], home.Said.OfType<DownloadLanded>().Select(l => l.RequestId));
    }

    [Theory, InlineData(CheckWhen.Unsure), InlineData(CheckWhen.Never)]
    public async Task Another_season_than_the_one_that_was_asked_for_is_never_filed_by_itself(CheckWhen when)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Set<TagRules>(r => r.Ask = when);
        await home.Arrives(Horses, Name, Episodes(Season(2)), seasons: [1]);
        var check = await Only(nora);
        Assert.Equal(("other", "Season 1 isn't inside.", false, true), (check.Code, check.Why, check.Sure, check.CanFile));
        Assert.Contains(check.Clues, c => c is { Ok: false, Text: "Season 2 is in there instead" });
        Assert.Equal(6, check.Files.Count);
        Assert.Empty(home.InLibrary);

        await nora.Send("POST", $"/api/checks/{check.Id}/yes", new CheckAnswer(false)).Read<Settled>();
        await home.Settled();
        Assert.Equal((0, 6), (Filed(home, 1), Filed(home, 2)));
        Assert.Single(await home.Jobs());
    }

    [Fact]
    public async Task Without_questions_the_rest_is_left_out_and_nothing_of_it_is_deleted()
    {
        await using var home = await Home.Open();
        await home.Set<TagRules>(r => r.Ask = CheckWhen.Never);
        await home.Arrives(Horses, Name, Both, sharing: new(1, null), seasons: [1]);
        await home.Round();
        Assert.Equal((6, 0), (Filed(home, 1), Filed(home, 2)));
        Assert.Single(await home.Jobs());
        home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = 2 });
        await home.Round();
        Assert.Empty(home.Torrents.All);
        Assert.Equal(12, home.Files(home.Finished).Count());
    }

    [Fact]
    public async Task When_something_is_missing_as_well_movo_asks_about_that_first()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Arrives(Horses, Name, Episodes([.. Season(1).Where(e => e.Item2 != 5), .. Season(2)]), seasons: [1]);
        var check = await Only(nora);
        Assert.Equal(("missing", "Episode 5 of season 1 isn't inside."), (check.Code, check.Why));
        Assert.Contains(check.Clues, c => c.Text == "The other 5 fit. movo keeps looking for the missing one");
        Assert.Contains(check.Clues, c => c.Text == "Season 2 is in there too. movo asks about that afterwards");
        Assert.All(check.Files, f => Assert.Contains("S01", f.Name));

        await nora.Send("POST", $"/api/checks/{check.Id}/yes", new CheckAnswer(false)).Read<Settled>();
        await home.Settled();
        await home.Round();
        Assert.Equal((5, 0), (Filed(home, 1), Filed(home, 2)));
        Assert.Equal("Season 2 is in there too.", (await Only(nora)).Why);
    }
}
