using System.Text;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>When movo asks, what it says, and what an answer does.</summary>
public class CheckTests
{
    static byte[] Film(double minutes = 106, params string[] sound) => FakeFilm.Matroska(minutes, sound.Length == 0 ? ["eng"] : sound);
    static Dictionary<string, byte[]> Episodes(string name, params int[] numbers) => numbers.ToDictionary(n => $"{name}/{name.Replace(".S01.", $".S01E{n:00}.")}.mkv", _ => Film(50));

    static async Task<CheckView> Only(HttpClient nora) => Assert.Single(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());

    [Theory]
    [InlineData("m-438631", "Dune.2021.1080p", "Dune.Part.One.2021.1080p.mkv", 155, "eng", "name", "The file is called \"Dune Part One\".")]
    [InlineData("m-438631", "Dune.1984.1080p", "Dune.1984.1080p.mkv", 155, "eng", "name", "The year doesn't fit: the file says 1984, the film is from 2021.")]
    [InlineData("m-666277", "Past.Lives.2023.1080p", "Past.Lives.2023.1080p.mkv", 40, "eng", "length", "It runs 40 min, but the film is 1 h 46 min long.")]
    [InlineData("m-666277", "Past.Lives.2023.1080p", "Past.Lives.2023.1080p.mkv", 106, "ger", "lang", "The sound is only in German.")]
    [InlineData("m-666277", "Past.Lives.2023.HUN.1080p", "Past.Lives.2023.HUN.1080p.mkv", 106, "eng", "lang", "The name says Hungarian, but the sound is only in English.")]
    [InlineData("m-666277", "Past.Lives.2023.GERMAN.1080p", "Past.Lives.2023.GERMAN.1080p.mkv", 106, "und", "lang", "The name says it is in German.")]
    public async Task Asks_when_a_film_does_not_fit(string title, string release, string file, int minutes, string sound, string code, string why)
    {
        await using var home = await Home.Open();
        var id = await home.Arrives(title, release, new() { [file] = Film(minutes, sound) });
        var job = await home.Job(id);
        Assert.Equal((Stage.Checking, code, why), (job.Stage, job.Doubt?.Code, job.Doubt?.Why));
        Assert.Equal(why, Assert.Single(home.Said.OfType<CheckNeeded>()).Text);
        Assert.Empty(home.InLibrary);
        await home.Round();
        Assert.Single(home.Said.OfType<CheckNeeded>());
    }

    [Theory]
    [InlineData("Past.Lives.2023.1080p", "Past.Lives.2023.1080p.mkv", 106, "eng")]
    [InlineData("Past.Lives.2023.1080p", "a8f7e2c901.mkv", 106, "und")]
    [InlineData("Past.Lives.2023.Extended.1080p", "past.lives.2023.1080p.mkv", 128, "hun")]
    [InlineData("Past.Lives.2024.1080p", "Past.Lives.2024.1080p.mkv", 104, "eng")]
    public async Task Does_not_ask_when_it_fits(string release, string file, int minutes, string sound)
    {
        await using var home = await Home.Open();
        await home.Arrives("m-666277", release, new() { [file] = Film(minutes, sound) });
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
        Assert.Empty(home.Said.OfType<CheckNeeded>());
    }

    [Fact]
    public async Task A_film_under_its_original_name_is_not_a_question()
    {
        await using var home = await Home.Open();
        await home.Arrives("m-496243", "Élősködők.2019.HUN.1080p", new() { ["Élősködők.2019.HUN.1080p.mkv"] = Film(133, "hun", "kor") });
        Assert.Equal(["Movies/Parasite (2019)/Parasite (2019).mkv"], home.InLibrary);
        Assert.Equal(["movie", "1080p", "hungarian", "korean"], (await home.Jobs())[0].Tags);
    }

    [Theory]
    [InlineData("setup.exe", "MZ", "program")]
    [InlineData("Past.Lives.2023.1080p.mkv", "MZ", "program")]
    [InlineData("past.lives.rar", "Rar!", "archive")]
    [InlineData("Past.Lives.2023.1080p.mkv", "PK\u0003\u0004", "archive")]
    [InlineData("BDMV/STREAM/00001.m2ts", "x", "archive")]
    [InlineData("readme.txt", "x", "empty")]
    public async Task A_program_or_an_archive_is_never_filed(string file, string starts, string code)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Set<TagRules>(r => r.Ask = CheckWhen.Never);
        var id = await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { [file] = Encoding.ASCII.GetBytes(starts + new string('x', 50)) });
        var check = await Only(nora);
        Assert.Equal((code, false), (check.Code, check.CanFile));
        Assert.Equal("empty", (await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false)).Problem()).Code);
        await nora.Send("POST", $"/api/checks/{id}/no").Read<string>();
        Assert.Equal((id, "r1"), Assert.Single(home.Said.OfType<DownloadFailed>()) is var f ? (f.DownloadId, f.RequestId) : default);
        await home.Round();
        Assert.Empty(home.InLibrary);
        Assert.Empty(home.Torrents.All);
    }

    [Fact]
    public async Task A_file_that_ends_too_early_is_broken()
    {
        await using var home = await Home.Open();
        await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { ["Past.Lives.2023.1080p.mkv"] = Film()[..^500] });
        Assert.Equal("broken", (await home.Jobs())[0].Doubt?.Code);
    }

    [Fact]
    public async Task Two_films_and_the_right_one_is_suggested()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-346648", "Paddington.Collection.1080p", new() { ["Paddington.2014.1080p.mkv"] = FakeFilm.Matroska(95, ["eng"], padding: 5000), ["Paddington.2.2017.1080p.mkv"] = Film(103), ["Paddington.2.2017.1080p.en.srt"] = [1], ["Paddington.2014.1080p.en.srt"] = [1] });
        var check = await Only(nora);
        Assert.Equal(("two", "There are two films inside.", true), (check.Code, check.Why, check.CanFile));
        Assert.Equal("Paddington.2.2017.1080p.mkv", Assert.Single(check.Files, f => f.Chosen).Path);
        Assert.Contains(check.Clues, c => c is { Ok: true, Text: "One of them has the right name and year" });
        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false)).Read<string>();
        await home.Settled();
        Assert.Equal(["Movies/Paddington 2 (2017)/Paddington 2 (2017).en.srt", "Movies/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.InLibrary);

        // The other film stays in the download folder, even when sharing is over
        home.Torrents.Now((await home.Job(id)).AppId!, d => d with { Stopped = true });
        await home.Round();
        Assert.Empty(home.Torrents.All);
        Assert.True(File.Exists(Path.Combine(home.Finished, "Paddington.2014.1080p.mkv")));
    }

    [Fact]
    public async Task Another_title_is_filed_and_the_request_goes_on()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-438631", "Dune.1984.1080p", new() { ["Dune.1984.1080p.mkv"] = Film(137) });
        await nora.Send("PATCH", $"/api/checks/{id}", new CheckChange("m-841", null, null, null)).Read<string>();
        var check = await Only(nora);
        Assert.Equal(("m-841", "m-438631"), (check.Title.Id, check.Asked.Id));
        Assert.EndsWith("Dune (1984)", check.Goes);
        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false)).Read<string>();
        await home.Settled();
        Assert.Equal(["Movies/Dune (1984)/Dune (1984).mkv"], home.InLibrary);
        Assert.Equal("It was Dune, not Dune.", Assert.Single(home.Said.OfType<DownloadFailed>()).Text);
        Assert.Empty(home.Said.OfType<DownloadLanded>());
        Assert.True(home.Library.Holdings.ContainsKey("m-841"));
        Assert.Null(await home.With<IDownloads, string?>(d => d.Find("r1", "Dune.1984.1080p")));
        Assert.Equal("late", (await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false)).Problem()).Code);
    }

    [Fact]
    public async Task A_season_with_a_missing_episode_and_one_with_an_extra()
    {
        await using var home = await Home.Open();
        const string name = "Slow.Horses.S01.1080p.WEB-DL-ONE";
        var id = await home.Arrives("s-95480", name, Episodes(name, 1, 2, 3, 4, 6), seasons: [1]);
        Assert.Equal(("missing", "Episode 5 of season 1 isn't inside."), (await home.Job(id)).Doubt is { } d ? (d.Code, d.Why) : default);
        Assert.Equal("Episode 5 of season 1 isn't inside.", Assert.Single(home.Said.OfType<CheckNeeded>()).Text);

        const string two = "Slow.Horses.S01.720p.WEB-DL-TWO";
        id = await home.Arrives("s-95480", two, new(Episodes(two, 1, 2, 3, 4, 5, 6)) { [$"{two}/Making.of.Slow.Horses.720p.mkv"] = Film(12) }, seasons: [1], request: "r2");
        var doubt = (await home.Job(id)).Doubt!;
        Assert.Equal(("extra", true), (doubt.Code, doubt.Sure));
        // The two lines of the prototype, with a name people can read
        Assert.Equal([(false, "One file isn't an episode: \"Making of Slow Horses\""), (true, "All 6 episodes are there")], doubt.Clues.Select(c => (c.Ok, c.Text)));
    }

    [Fact]
    public async Task Two_checks_of_one_request_say_which_season_they_are()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        foreach (var season in new[] { 1, 2 })
            await home.Arrives("s-95480", $"Slow.Horses.S0{season}.1080p.WEB-DL-ONE", new() { [$"Slow.Horses.S0{season}.exe"] = "MZ"u8.ToArray() }, seasons: [season]);
        await home.Arrives("s-95480", "Slow.Horses.S03E02.1080p.WEB-DL-ONE", new() { ["Slow.Horses.S03E02.exe"] = "MZ"u8.ToArray() }, episodes: [new(3, 2)]);
        string[] expected = ["Season 1: ", "Season 2: ", "Season 3, episode 2: "];
        Assert.All(expected, (e, i) => Assert.StartsWith(e, home.Said.OfType<CheckNeeded>().ElementAt(i).Text));
        Assert.Equal(expected, (await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>()).Select(c => c.Why[..(c.Why.IndexOf(':') + 2)]).Order());
        Assert.DoesNotContain(await home.With<IHealth, IReadOnlyList<HealthLine>>(h => h.Look()), l => l.Path == "/checks");
    }

    [Fact]
    public async Task Episodes_that_have_not_aired_are_not_missing()
    {
        await using var home = await Home.Open();
        const string name = "Still.Airing.S01.1080p";
        await home.Arrives("s-1", name, new() { ["Still.Airing.S01E01-E02.1080p.mkv"] = Film(100), ["Still.Airing.S01E03.1080p.mkv"] = Film(50) }, seasons: [1]);
        Assert.Equal(["Series/Still Airing (2026)/Season 01/Still Airing S01E01-E02.mkv", "Series/Still Airing (2026)/Season 01/Still Airing S01E03.mkv"], home.InLibrary);
    }

    [Fact]
    public async Task A_rule_decides_the_folder_and_two_rules_are_a_question()
    {
        await using var home = await Home.Open(folders: (library, root) =>
        {
            foreach (var f in new[] { "Kids", "Animation" }) Directory.CreateDirectory(Path.Combine(root, f));
            library.All.AddRange([new("kids", Path.Combine(root, "Kids"), TitleKind.Movie, null, "kids"), new("anim", Path.Combine(root, "Animation"), TitleKind.Movie, null, "animation")]);
        });
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Arrives("m-346648", "Paddington.2.2017.1080p", new() { ["Paddington.2.2017.1080p.mkv"] = Film(103) });
        Assert.Equal(["Kids/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.Files(Path.Combine(home.Root, "Kids")));

        var id = await home.Arrives("m-354912", "Coco.2017.1080p", new() { ["Coco.2017.1080p.mkv"] = Film(105) }, request: "r2");
        var check = await Only(nora);
        Assert.Equal(("rules", "Kids movies and animated movies both have a folder.", true, 2, "kids"), (check.Code, check.Why, check.Sure, check.Rules.Count, check.RuleId));
        await nora.Send("PATCH", $"/api/checks/{id}", new CheckChange(null, null, "anim", null)).Read<string>();
        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(true)).Read<string>();
        await home.Settled();
        Assert.Equal(["Animation/Coco (2017)/Coco (2017).mkv"], home.Files(Path.Combine(home.Root, "Animation")));
        var tags = await nora.Send("GET", "/api/tags").Read<TagsView>();
        Assert.True(tags.UpperWins);
        Assert.Equal(["anim", "kids"], tags.Rules.Select(r => r.FolderId));
    }

    [Fact]
    public async Task A_corrected_tag_counts_for_this_title_from_then_on()
    {
        await using var home = await Home.Open(folders: (library, root) => { Directory.CreateDirectory(Path.Combine(root, "Kids")); library.All.Add(new("kids", Path.Combine(root, "Kids"), TitleKind.Movie, null, "kids")); });
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-346648", "Paddington.2.2017.1080p", new() { ["Paddington.2.2017.1080p.mkv"] = Film(103) });
        var look = await nora.Send("POST", $"/api/downloads/{id}/fix/preview", new FixChange(null, ["1080p", "english"], null)).Read<FixView>();
        Assert.True(look is { Moves: true, Changed: true, OneDisk: true });
        Assert.EndsWith("Movies/Paddington 2 (2017)", look.Goes);
        Assert.Equal(["Kids/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.Files(Path.Combine(home.Root, "Kids")));

        await nora.Send("POST", $"/api/downloads/{id}/fix", new FixChange(null, ["1080p", "english"], null)).Read<string>();
        await home.Settled();
        Assert.Empty(home.Files(Path.Combine(home.Root, "Kids")));
        Assert.False(Directory.Exists(Path.Combine(home.Root, "Kids", "Paddington 2 (2017)")));
        Assert.Equal(["Movies/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.InLibrary);
        Assert.Single(home.Library.Holdings["m-346648"].Files);
        Assert.Single(home.Said.OfType<DownloadLanded>());

        await home.Arrives("m-346648", "Paddington.2.2017.2160p", new() { ["Paddington.2.2017.2160p.mkv"] = FakeFilm.Matroska(103, ["eng"], width: 3840, height: 1600) }, request: "r2");
        Assert.Equal(["Movies/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.InLibrary);
        Assert.Contains("4k", (await home.Jobs())[1].Tags);
    }

    [Fact]
    public async Task A_quality_somebody_took_off_does_not_bring_the_rule_back()
    {
        await using var home = await Home.Open(folders: (library, root) => { Directory.CreateDirectory(Path.Combine(root, "4K")); library.All.Add(new("4k", Path.Combine(root, "4K"), TitleKind.Movie, null, "4k")); });
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-346648", "Paddington.2.2017.2160p", new() { ["Paddington.2.2017.2160p.mkv"] = FakeFilm.Matroska(103, ["eng"], width: 3840, height: 1600) });
        Assert.Equal(1, Assert.Single((await nora.Send("GET", "/api/tags").Read<TagsView>()).Rules).Fits);

        await nora.Send("POST", $"/api/downloads/{id}/fix", new FixChange(null, ["english"], null)).Read<string>();
        await home.Settled();
        Assert.Equal(["Movies/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.InLibrary);
        var rule = Assert.Single((await nora.Send("GET", "/api/tags").Read<TagsView>()).Rules);
        Assert.Equal((0, 0), (rule.Fits, rule.Elsewhere));
        Assert.True(await nora.Send("POST", "/api/tags/4k/move").Read<Settled>() is { Here: 0, Coming: 0, Undo.Count: 0, Stayed: null });
    }

    [Theory]
    [InlineData("case")]
    [InlineData("folder")]
    [InlineData("file")]
    public async Task A_file_that_two_paths_lead_to_is_never_deleted(string way)
    {
        await using var home = await Home.Open();
        var from = Path.Combine(home.Movies, "Coco (2017)", "Coco (2017).mkv");
        Directory.CreateDirectory(Path.GetDirectoryName(from)!);
        await File.WriteAllTextAsync(from, "the only one");
        var to = Path.Combine(home.Movies, "COCO (2017)", "Coco (2017).mkv");
        if (way == "folder") to = Path.Combine(Directory.CreateSymbolicLink(Path.Combine(home.Root, "Films"), home.Movies).FullName, "Coco (2017)", "Coco (2017).mkv");
        if (way == "file") File.CreateSymbolicLink(to = Path.Combine(home.Movies, "Coco.mkv"), from);
        // On Linux upper and lower case are two folders
        if (!File.Exists(to)) return;
        await Moves(home, from, to);
        Assert.Equal("the only one", await File.ReadAllTextAsync(from));
        Assert.Equal("the only one", await File.ReadAllTextAsync(to));
    }

    [Fact]
    public async Task A_power_cut_while_the_old_name_is_set_aside_leaves_one_file()
    {
        await using var home = await Home.Open();
        var (old, now) = (Path.Combine(home.Movies, "Old"), Path.Combine(home.Movies, "Coco (2017)"));
        Directory.CreateDirectory(old);
        Directory.CreateDirectory(now);
        await File.WriteAllTextAsync(Path.Combine(old, ".movo-j1-0.aside"), "the only one");
        Assert.True(Disk.Link(Path.Combine(old, ".movo-j1-0.aside"), Path.Combine(now, "Coco (2017).mkv")));
        await Moves(home, Path.Combine(old, "Coco.mkv"), Path.Combine(now, "Coco (2017).mkv"));
        Assert.Equal(["Movies/Coco (2017)/Coco (2017).mkv"], home.InLibrary);
    }

    static async Task Moves(Home home, string from, string to)
    {
        var title = Titles.Of("m-354912");
        await home.Do<Db>(async db =>
        {
            db.Add(new Job
            {
                Id = "j1", RequestId = "", Name = title.Name, Title = title, Before = title.Id, FolderId = home.Library.All[0].Id, Stage = Stage.Placing, At = home.Clock.Now, MovedAt = home.Clock.Now, Percent = 100, Size = 12,
                Plan = [new(from, to, How.Move, 12, InsideKind.Video, [], new Names().Read("Coco.2017.1080p"))], Tags = [], Detail = "Moving",
            });
            await db.SaveChangesAsync();
        });
        await home.Round();
    }

    [Fact]
    public async Task Old_titles_move_only_when_somebody_says_so()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var folder = Path.Combine(home.Movies, "Coco (2017)");
        Directory.CreateDirectory(folder);
        foreach (var f in new[] { "Coco (2017).mkv", "Coco (2017).en.srt", "poster.jpg" }) await File.WriteAllTextAsync(Path.Combine(folder, f), f);
        await home.Library.Add("m-354912", [new(Path.Combine(folder, "Coco (2017).mkv"), 15, new Names().Read("Coco.2017.1080p"), [])], []);
        Directory.CreateDirectory(Path.Combine(home.Root, "Kids"));
        home.Library.All.Add(new("kids", Path.Combine(home.Root, "Kids"), TitleKind.Movie, null, "kids"));

        var rule = Assert.Single((await nora.Send("GET", "/api/tags").Read<TagsView>()).Rules);
        Assert.Equal(("Kids movies", 1, 1), (rule.Says, rule.Fits, rule.Elsewhere));
        await home.Round();
        Assert.Equal(3, home.InLibrary.Count());
        Assert.Equal("Coco", Assert.Single((await nora.Send("GET", "/api/tags/kids/strays").Read<StraysView>()).First).Title.Name);
        Assert.True(await nora.Send("POST", "/api/tags/kids/move").Read<Settled>() is { Coming: 1, Undo.Count: 1, Stayed: null });
        await home.Settled();
        Assert.Equal(["Kids/Coco (2017)/Coco (2017).en.srt", "Kids/Coco (2017)/Coco (2017).mkv", "Kids/Coco (2017)/poster.jpg"], home.Files(Path.Combine(home.Root, "Kids")));
        Assert.Empty(home.InLibrary);
        Assert.Equal(Path.Combine(home.Root, "Kids", "Coco (2017)", "Coco (2017).mkv"), Assert.Single(home.Library.Holdings["m-354912"].Files).Path);
        Assert.Equal(0, Assert.Single((await nora.Send("GET", "/api/tags").Read<TagsView>()).Rules).Elsewhere);
    }

    [Fact]
    public async Task A_rule_shows_what_it_fits_before_it_is_made_and_a_former_one_does_not_take_over()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Library.Add("m-354912", [new(Path.Combine(home.Movies, "Coco (2017)", "Coco (2017).mkv"), 15, new Names().Read("Coco.2017.1080p"), [])], []);
        Task<FitsView> Fits(string tag, string but = "") => nora.Send("GET", $"/api/tags/fits?kind=movie&tag={tag}&but={but}").Read<FitsView>();
        Assert.Equal((1, 0), await Fits("kids") is var kids ? (kids.Count, kids.Shared) : default);
        Assert.Equal(0, (await Fits("4k")).Count);

        // Older than the folder for everything else, and a rule until just now
        Directory.CreateDirectory(Path.Combine(home.Root, "Kids"));
        home.Library.All.Insert(0, new("old", Path.Combine(home.Root, "Kids"), TitleKind.Movie, null, "kids"));
        Assert.Equal((1, 0), await Fits("animation", "old") is var alone ? (alone.Count, alone.Shared) : default);
        Assert.Equal(1, (await Fits("animation")).Shared);
        await nora.Send("PATCH", "/api/tags", new TagsChange(null, null, ["old"])).Read<string>();
        home.Library.All[0] = home.Library.All[0] with { Tag = null };
        await home.Arrives("m-346648", "Paddington.2.2017.1080p", new() { ["Paddington.2.2017.1080p.mkv"] = Film(103) });
        Assert.Equal(["Movies/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.InLibrary);
    }

    [Fact]
    public async Task A_torrent_added_by_hand_that_no_title_fits_says_so()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        home.Torrents.All["aa"] = new("aa", "holiday-video", 0, 1, 0, null, "waiting", "") { Category = "movo", Folder = "/downloads" };
        home.Torrents.Finish("aa", new() { ["holiday-video.mkv"] = Film() });
        await home.Round();
        await home.Round();
        var check = await Only(nora);
        Assert.False(check.CanFile);
        Assert.Contains(check.Clues, c => c is { Ok: false, Text: "movo can't tell which title it is" });
        Assert.DoesNotContain(check.Clues, c => c.Ok);

        await nora.Send("PATCH", $"/api/checks/{check.Id}", new CheckChange("s-95480", null, null, null)).Read<string>();
        check = await Only(nora);
        Assert.False(check.CanFile);
        Assert.StartsWith("No file has the number of an episode", check.HowText);
    }

    [Fact]
    public async Task What_somebody_added_by_hand_is_filed_or_left_alone()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        void Hand(string hash, string name, string category)
        {
            home.Torrents.All[hash] = new(hash, name, 0, 1, 0, null, "waiting", "") { Category = category, Folder = "/downloads" };
            home.Torrents.Finish(hash, new() { [$"{name}.mkv"] = Film() });
        }

        Hand("aa", "Past.Lives.2023.1080p", "movo");
        Hand("bb", "Private.Things.2020", "");
        await home.Round();
        var check = await Only(nora);
        Assert.Equal(("hand", true, "m-666277", true), (check.Code, check.ByHand, check.Title.Id, check.Sure));
        Assert.DoesNotContain(home.Said, s => s is not Reachable);
        await nora.Send("POST", $"/api/checks/{check.Id}/leave").Read<Settled>();
        await home.Round();
        Assert.Empty(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());
        Assert.Equal(2, home.Torrents.All.Count);
        Assert.Empty(home.Torrents.Did);

        Hand("cc", "Coco.2017.1080p", "movo");
        await home.Round();
        await nora.Send("POST", $"/api/checks/{(await Only(nora)).Id}/yes", new CheckAnswer(false)).Read<string>();
        await home.Round();
        Assert.Equal(["Movies/Coco (2017)/Coco (2017).mkv"], home.InLibrary);
    }

    [Fact]
    public async Task Asks_about_everything_or_about_nothing_when_the_owner_wants_it()
    {
        await using var home = await Home.Open();
        await home.Set<TagRules>(r => r.Ask = CheckWhen.Always);
        var id = await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { ["Past.Lives.2023.1080p.mkv"] = Film() });
        Assert.Equal("always", (await home.Job(id)).Doubt?.Code);
        await home.Set<TagRules>(r => r.Ask = CheckWhen.Never);
        await home.Arrives("m-438631", "Dune.2021.1080p", new() { ["Dune.Part.One.2021.1080p.mkv"] = Film(155) }, request: "r2");
        Assert.Equal(["Movies/Dune (2021)/Dune (2021).mkv"], home.InLibrary);
    }

    [Fact]
    public async Task Tells_the_people_who_run_movo()
    {
        await using var home = await Home.Open();
        await home.App.SignIn("Nora", Role.Owner);
        await home.App.SignIn("Aron");
        // For a request, Requests tells them, because it hears CheckNeeded
        await home.Arrives("m-438631", "Dune.2021.1080p", new() { ["Dune.2021.exe"] = "MZ"u8.ToArray() });
        Assert.Single(home.Said.OfType<CheckNeeded>());
        Assert.Empty(home.Notify.Told);

        home.Torrents.All["aa"] = new("aa", "Past.Lives.2023.1080p", 0, 1, 0, null, "waiting", "") { Category = "movo", Folder = "/downloads" };
        home.Torrents.Finish("aa", new() { ["Past.Lives.2023.1080p.mkv"] = Film() });
        await home.Round();
        await home.Round();
        var id = (await home.Jobs()).Single(j => j.RequestId.Length == 0).Id;
        var note = Assert.Single(home.Notify.Told);
        Assert.Equal((NoteKind.Check, "nora", "movo asks about Past Lives", $"/checks?id={id}"), (note.Kind, Assert.Single(note.To), note.Text, note.Link));
    }

    [Theory]
    [InlineData("GET", "/api/clients"), InlineData("POST", "/api/clients/qBittorrent/try"), InlineData("PUT", "/api/clients/qBittorrent"), InlineData("DELETE", "/api/clients/qBittorrent"), InlineData("POST", "/api/clients/qBittorrent/look")]
    [InlineData("GET", "/api/files/places"), InlineData("PATCH", "/api/files/places"), InlineData("POST", "/api/files/places/try"), InlineData("GET", "/api/tags"), InlineData("PATCH", "/api/tags"), InlineData("POST", "/api/tags/x/move")]
    [InlineData("GET", "/api/downloads"), InlineData("POST", "/api/downloads/x/pause"), InlineData("POST", "/api/downloads/x/remove"), InlineData("POST", "/api/downloads/x/fix"), InlineData("GET", "/api/checks"), InlineData("POST", "/api/checks/x/yes"), InlineData("PATCH", "/api/checks/x")]
    [InlineData("GET", "/api/player"), InlineData("POST", "/api/player/try"), InlineData("POST", "/api/player/quick"), InlineData("DELETE", "/api/player")]
    public async Task Only_people_who_run_movo_get_in(string method, string path)
    {
        await using var home = await Home.Open();
        var body = method is "GET" or "DELETE" ? null : new { };
        Assert.Equal(403, (int)(await (await home.App.SignIn("Aron")).Send(method, path, body)).StatusCode);
        Assert.Equal(401, (int)(await home.App.Browser().Send(method, path, body)).StatusCode);
        Assert.NotEqual(403, (int)(await (await home.App.SignIn("Lili", Role.Admin)).Send(method, path, body)).StatusCode);
    }
}
