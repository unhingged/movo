using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>The way of a download, from the first word to the library, and what a power cut does to it.</summary>
public class WayTests
{
    const string PastLives = "Past.Lives.2023.1080p.WEB-DL.x265-ONE";
    static readonly byte[] Film = FakeFilm.Matroska(106, ["eng"], ["hun"]);
    static Dictionary<string, byte[]> Movie(string name = PastLives) => new() { [$"{name}/{name}.mkv"] = Film, [$"{name}/Hungarian.srt"] = "1"u8.ToArray(), [$"{name}/{name}.nfo"] = "x"u8.ToArray() };

    [Fact]
    public async Task Room_names_the_library_or_the_folder_that_is_too_full()
    {
        await using var home = await Home.Open();
        Task<Room> For(long size) => home.With<IDownloads, Room>(d => d.RoomFor(TitleKind.Movie, size));
        Assert.Equal((home.Movies, true), await For(1) is var room ? (room.Folder, room.Enough) : default);
        Assert.False((await For(long.MaxValue)).Enough);
    }

    [Fact]
    public async Task A_film_is_linked_into_the_library_and_keeps_being_shared()
    {
        await using var home = await Home.Open();
        var id = await home.Arrives("m-666277", PastLives, Movie());

        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).hu.srt", "Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
        Assert.True(Disk.SameFile(Path.Combine(home.Finished, PastLives, $"{PastLives}.mkv"), Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv")));
        Assert.Equal(["DownloadFinished", "DownloadLanded"], home.Said.Where(s => s is not Reachable).Select(s => s.GetType().Name));
        var landed = Assert.IsType<DownloadLanded>(home.Said.Last());
        Assert.Equal(("m-666277", id), (landed.TitleId, landed.DownloadId));
        Assert.Equal(["English"], Assert.Single(landed.Files).Facts.Languages);
        await home.Round();
        Assert.Single(home.Torrents.All);
    }

    [Fact]
    public async Task A_lost_answer_is_not_a_second_download()
    {
        await using var home = await Home.Open();
        home.Torrents.LosesAnswer = true;
        var id = await home.Start("m-666277", PastLives);
        Assert.Equal(id, await home.With<IDownloads, string?>(d => d.Find("r1", PastLives)));
        Assert.Equal(id, await home.Start("m-666277", PastLives));
        (home.Torrents.LosesAnswer, home.Torrents.Away) = (false, false);
        await home.Round();
        Assert.Equal(Stage.Downloading, (await home.Job(id)).Stage);
        Assert.Single(home.Torrents.Added);
    }

    [Fact]
    public async Task An_app_that_is_away_from_the_start_leaves_nothing_behind()
    {
        await using var home = await Home.Open();
        home.Torrents.Away = true;
        Assert.Equal("client", (await Assert.ThrowsAsync<Problem>(() => home.Start("m-666277", PastLives))).Code);
        Assert.Empty(await home.Jobs());
        Assert.Null(await home.With<IDownloads, string?>(d => d.Find("r1", PastLives)));
    }

    [Fact]
    public async Task Without_a_download_app_the_answer_says_that_none_is_connected()
    {
        await using var home = await Home.Open();
        await home.Set<SavedApps>(a => a.All.Clear());
        Assert.Equal("no-client", (await Assert.ThrowsAsync<Problem>(() => home.Start("m-666277", PastLives))).Code);
        Assert.Empty(await home.Jobs());
    }

    /// <summary>Requests that wait for a download app go on when they hear this. So it has to come once for each time, and never while nothing answers.</summary>
    [Fact]
    public async Task Everybody_hears_that_a_download_app_is_there_again()
    {
        await using var home = await Home.Open();
        int Heard() => home.Said.OfType<Reachable>().Count(r => r.Kind is ReachableKind.DownloadApp);
        await home.Round();
        await home.Round();
        Assert.Equal(1, Heard());

        home.Torrents.Away = true;
        await home.Round();
        await home.Round();
        Assert.Equal(1, Heard());
        home.Torrents.Away = false;
        await home.Round();
        await home.Round();
        Assert.Equal(2, Heard());

        // Somebody presses Test, and that question is the first one it answers
        home.Torrents.Away = true;
        await home.Round();
        home.Torrents.Away = false;
        Assert.True(await home.With<Apps, bool>(async a => await a.Test((await home.With<Where, SavedApps>(w => w.Apps(default))).All.Single(), default)));
        await home.Round();
        Assert.Equal(3, Heard());

        // Connected again with something changed
        await home.Do<Apps>(a => { a.Forget(AppKind.QBittorrent); return Task.CompletedTask; });
        await home.Round();
        await home.Round();
        Assert.Equal(4, Heard());

        await home.Set<SavedApps>(a => a.All.Clear());
        await home.Do<Apps>(a => { a.Forget(AppKind.QBittorrent); return Task.CompletedTask; });
        await home.Round();
        Assert.Equal(4, Heard());
    }

    [Theory, InlineData(false), InlineData(true)]
    public async Task A_finished_film_waits_for_its_library_folder_and_goes_on_when_it_is_there(bool disk)
    {
        await using var home = await Home.Open();
        var folder = home.Library.All.Single(f => f.Kind is TitleKind.Movie);
        var away = home.Movies + "-away";
        if (disk) Directory.Move(home.Movies, away);
        else home.Library.All.Remove(folder);
        var id = await home.Arrives("m-666277", PastLives, new() { [$"{PastLives}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Equal(Stage.Finished, (await home.Job(id)).Stage);
        Assert.Empty(home.Said.OfType<DownloadFreed>());
        Assert.Contains(disk ? "isn't there. Connect its disk again" : "There is no folder for movies yet", Assert.Single(home.Said.OfType<DownloadStuck>()).Text);
        Assert.False(Directory.Exists(home.Movies) && home.Files(home.Movies).Any());

        if (disk) Directory.Move(away, home.Movies);
        else home.Library.All.Add(folder);
        await home.Do<Bus>(b => b.Say(new Reachable(ReachableKind.Folder)));
        await home.Round();
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
        Assert.Single(home.Said.OfType<DownloadFreed>());
        Assert.Single(home.Said.OfType<DownloadLanded>());
    }

    [Fact]
    public async Task Two_presses_at_once_make_one_download()
    {
        await using var home = await Home.Open();
        var ids = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => home.Start("m-666277", PastLives)));
        Assert.Single(ids.Distinct());
        Assert.Single(home.Torrents.Added);
    }

    /// <summary>qBittorrent 4.6.7 says the same number for as long as nothing happens to the download, so movo counts on from there, and only what it saw.</summary>
    [Fact]
    public async Task Sharing_ends_on_time_when_the_app_says_the_same_number_again_and_again()
    {
        await using var home = await Home.Open();
        var id = await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { ["Past.Lives.2023.1080p.mkv"] = FakeFilm.Matroska(106, ["eng"]) }, sharing: new(null, TimeSpan.FromMinutes(5)));
        var app = (await home.Job(id)).AppId!;
        home.Torrents.Now(app, d => d with { Shared = TimeSpan.FromSeconds(51) });
        async Task Pass(int minutes) { for (var i = 0; i < minutes; i++) { home.Clock.Now += TimeSpan.FromMinutes(1); await home.Round(); } }
        async Task<bool> Shares() => (await home.Job(id)).InApp;
        await home.Round();
        await Pass(3);
        Assert.True(await Shares());

        // Stopped for a while, an app that is away, one that waits its turn, and a computer that slept: nothing of that is sharing
        home.Torrents.Now(app, d => d with { Shares = false });
        await Pass(10);
        home.Torrents.Now(app, d => d with { Shares = true });
        await home.Round();
        home.Torrents.Away = true;
        await Pass(10);
        home.Torrents.Away = false;
        await home.Round();
        home.Clock.Now += TimeSpan.FromHours(8);
        await home.Round();
        Assert.True(await Shares());

        // The app says a new number. It knows better, so it counts from there
        home.Torrents.Now(app, d => d with { Shared = TimeSpan.FromMinutes(3) });
        await home.Round();
        await Pass(1);
        Assert.True(await Shares());
        await Pass(1);
        Assert.False(await Shares());
        Assert.Equal([$"remove {app} with files"], home.Torrents.Did.Where(d => d.StartsWith("remove", StringComparison.Ordinal)));
        Assert.Single(home.InLibrary);
    }

    [Theory, InlineData(.5, 0, false), InlineData(1, 0, true), InlineData(.2, 72, true)]
    public async Task Sharing_ends_when_the_site_says_so_and_not_before(double ratio, int hours, bool ends)
    {
        await using var home = await Home.Open();
        var id = await home.Arrives("m-666277", PastLives, Movie(), new(1, TimeSpan.FromHours(72)));
        var app = (await home.Job(id)).AppId!;
        Assert.True(Assert.Single(home.Torrents.Added).MovoEndsSharing);
        home.Torrents.Now(app, d => d with { Ratio = ratio, Shared = TimeSpan.FromHours(hours), Stopped = true });
        await home.Round();
        Assert.Equal(!ends, home.Torrents.All.ContainsKey(app));
        Assert.Equal(2, home.InLibrary.Count());
        Assert.Equal(!ends, File.Exists(Path.Combine(home.Finished, PastLives, $"{PastLives}.mkv")));
    }

    [Fact]
    public async Task With_a_rule_of_the_site_nothing_is_moved_even_when_the_owner_chose_it()
    {
        await using var home = await Home.Open();
        await home.Set<Places>(p => p.After = AfterDownload.Move);
        var id = await home.Arrives("m-666277", PastLives, Movie(), new(1, null));
        Assert.All((await home.Job(id)).Plan, p => Assert.Equal(How.Link, p.How));
        Assert.Single(home.Torrents.All);
    }

    [Fact]
    public async Task Without_a_rule_it_is_shared_until_the_app_stops_it()
    {
        await using var home = await Home.Open();
        var id = await home.Arrives("m-666277", PastLives, Movie());
        var app = (await home.Job(id)).AppId!;
        Assert.False(Assert.Single(home.Torrents.Added).MovoEndsSharing);
        await home.Round();
        Assert.True(home.Torrents.All.ContainsKey(app));
        home.Torrents.Now(app, d => d with { Stopped = true });
        await home.Round();
        Assert.False(home.Torrents.All.ContainsKey(app));
    }

    [Fact]
    public async Task A_removed_download_is_still_shared_for_as_long_as_the_site_asks()
    {
        await using var home = await Home.Open();
        var id = await home.Arrives("m-438631", "Dune.2021.1080p", new() { ["Dune.Part.One.2021.1080p.mkv"] = Film }, new(1, null));
        var app = (await home.Job(id)).AppId!;
        await home.Do<IDownloads>(d => d.Remove(id));
        await home.Round();
        Assert.True(home.Torrents.All.ContainsKey(app));
        home.Torrents.Now(app, d => d with { Ratio = 1.1 });
        await home.Round();
        Assert.False(home.Torrents.All.ContainsKey(app));
        Assert.Empty(home.InLibrary);
    }

    [Fact]
    public async Task Says_what_is_stuck_and_when_it_moves_again()
    {
        await using var home = await Home.Open();
        var id = await home.Start("m-666277", PastLives);
        var app = (await home.Job(id)).AppId!;
        home.Torrents.Now(app, d => d with { Alone = true });
        await home.Round();
        home.Clock.Now += TimeSpan.FromMinutes(16);
        await home.Round();
        await home.Round();
        Assert.Equal(StuckCode.Stalled, Assert.Single(home.Said.OfType<DownloadStuck>()).Code);
        home.Torrents.Now(app, d => d with { State = "getting", Speed = 1000, Progress = .3, SecondsLeft = 60 });
        await home.Round();
        Assert.Single(home.Said.OfType<DownloadFreed>());
        Assert.Equal(30, home.Said.OfType<DownloadMoved>().Last().Percent);

        home.Torrents.Now(app, d => d with { State = "failed", Full = true, Speed = 0, Detail = "The disk with /downloads is full" });
        await home.Round();
        Assert.Equal(StuckCode.Space, home.Said.OfType<DownloadStuck>().Last().Code);

        home.Torrents.Away = true;
        await home.Round();
        home.Clock.Now += TimeSpan.FromMinutes(2);
        await home.Round();
        Assert.Equal(StuckCode.Client, home.Said.OfType<DownloadStuck>().Last().Code);
        Assert.Contains("doesn't answer", home.Said.OfType<DownloadStuck>().Last().Text);
    }

    [Fact]
    public async Task A_download_somebody_took_out_of_the_app_fails_after_a_while()
    {
        await using var home = await Home.Open();
        var id = await home.Start("m-666277", PastLives);
        home.Torrents.All.Clear();
        await home.Round();
        Assert.Empty(home.Said.OfType<DownloadFailed>());
        home.Clock.Now += TimeSpan.FromMinutes(3);
        await home.Round();
        Assert.Single(home.Said.OfType<DownloadFailed>());
        Assert.Null(await home.With<IDownloads, string?>(d => d.Find("r1", PastLives)));
        Assert.Equal(Stage.Failed, (await home.Job(id)).Stage);
    }

    [Fact]
    public async Task What_usenet_cannot_put_together_fails_with_the_reason()
    {
        await using var home = await Home.Open(usenet: true);
        await home.With<IDownloads, string>(d => d.Start(new(Protocol.Usenet, "Past.Lives.2023.FAIL", Sabnzbd.TestFile(), null, null), new("r1", Titles.Of("m-666277"), [], [])));
        for (var i = 0; i < 5; i++) await home.Round();
        Assert.Contains("not enough repair blocks", Assert.Single(home.Said.OfType<DownloadFailed>()).Text);
        Assert.Empty(home.Usenet.Jobs);
    }

    [Fact]
    public async Task Pauses_and_resumes_in_the_app()
    {
        await using var home = await Home.Open();
        var id = await home.Start("m-666277", PastLives);
        await home.Do<IDownloads>(d => d.Pause(id));
        await home.Round();
        Assert.True((await home.Job(id)).Paused);
        await home.Do<IDownloads>(d => d.Resume(id));
        await home.Round();
        Assert.False((await home.Job(id)).Paused);
        Assert.Equal(["pause", "resume"], home.Torrents.Did.Select(d => d.Split(' ')[0]));
    }

    [Fact]
    public async Task A_full_temporary_folder_waits_or_is_skipped()
    {
        await using var home = await Home.Open();
        await home.Set<Places>(p => (p.Temp, p.Unfinished, p.TheirUnfinished) = (true, Path.Combine(home.Root, "not-there"), "/unfinished"));
        var id = await home.Start("m-666277", PastLives);
        Assert.Equal((Stage.Sending, StuckCode.Space), ((await home.Job(id)).Stage, (await home.Job(id)).Stuck));
        Assert.Empty(home.Torrents.Added);
        await home.Do<Desk>(d => d.Direct(id, default));
        await home.Round();
        Assert.Null(Assert.Single(home.Torrents.Added).Unfinished);
        Assert.Single(home.Said.OfType<DownloadFreed>());

        await home.Set<Places>(p => p.SkipFull = true);
        await home.Start("m-438631", "Dune.2021.1080p", request: "r2");
        Assert.Null(home.Torrents.Added.Last().Unfinished);
        Directory.CreateDirectory(Path.Combine(home.Root, "not-there"));
        await home.Start("m-841", "Dune.1984.1080p", request: "r3");
        Assert.Equal("/unfinished", home.Torrents.Added.Last().Unfinished);
    }

    [Fact]
    public async Task Never_touches_a_file_it_did_not_put_there()
    {
        await using var home = await Home.Open();
        var theirs = Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv");
        Directory.CreateDirectory(Path.GetDirectoryName(theirs)!);
        await File.WriteAllTextAsync(theirs, "somebody else's");
        await home.Arrives("m-666277", PastLives, Movie());
        Assert.Equal("somebody else's", await File.ReadAllTextAsync(theirs));
        Assert.Contains("Movies/Past Lives (2023)/Past Lives (2023) - 1080p.mkv", home.InLibrary);
        Assert.Contains("Movies/Past Lives (2023)/Past Lives (2023) - 1080p.hu.srt", home.InLibrary);
    }

    [Fact]
    public async Task An_older_copy_somebody_changed_since_stays()
    {
        await using var home = await Home.Open();
        await home.Arrives("m-666277", "Past.Lives.2023.720p-OLD", new() { ["Past.Lives.2023.720p-OLD.mkv"] = FakeFilm.Matroska(106, ["eng"], padding: 10) });
        var path = Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv");
        File.Delete(path);
        await File.WriteAllTextAsync(path, "my own cut");
        await home.Arrives("m-666277", PastLives, Movie(), request: "r2");
        await home.Round();
        Assert.Equal("my own cut", await File.ReadAllTextAsync(path));
    }

    [Fact]
    public async Task A_library_disk_that_is_not_connected_is_never_written_to()
    {
        await using var home = await Home.Open();
        Directory.Delete(home.Movies);
        await home.Arrives("m-666277", PastLives, Movie());
        Assert.False(Directory.Exists(home.Movies));
        Assert.Contains("isn't there", home.Said.OfType<DownloadStuck>().Single().Text);
        Directory.CreateDirectory(home.Movies);
        await home.Round();
        Assert.Equal(2, home.InLibrary.Count());
        Assert.Single(home.Said.OfType<DownloadFreed>());
    }

    [Fact]
    public async Task A_file_on_the_disk_is_linked_and_stays_where_it_is()
    {
        await using var home = await Home.Open();
        var mine = Path.Combine(home.Finished, "Past Lives 2023 1080p.mkv");
        await File.WriteAllBytesAsync(mine, Film);
        Assert.Equal(mine, Assert.Single(await home.With<IDownloads, IReadOnlyList<LooseFile>>(d => d.Loose())).Path);
        var id = await home.With<IDownloads, string>(d => d.Use(mine, new("r1", Titles.Of("m-666277"), [], [])));
        Assert.Equal(id, await home.With<IDownloads, string?>(d => d.Find("r1", mine)));
        await home.Round();
        Assert.True(Disk.SameFile(mine, Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv")));
        Assert.Empty(await Loose(home));
        Assert.Equal("file", await Refused(home, mine));
    }

    static Task<IReadOnlyList<LooseFile>> Loose(Home home) => home.With<IDownloads, IReadOnlyList<LooseFile>>(d => d.Loose());
    static async Task<string> Refused(Home home, string path) => (await Assert.ThrowsAsync<Problem>(() => home.With<IDownloads, string>(d => d.Use(path, new("r9", Titles.Of("m-666277"), [], []))))).Code;

    [Fact]
    public async Task Only_a_file_that_really_lies_in_the_finished_folder_can_be_used()
    {
        await using var home = await Home.Open();
        var secret = Path.Combine(home.Root, "secret.mkv");
        await File.WriteAllBytesAsync(secret, Film);
        Directory.CreateDirectory(Path.Combine(home.Root, "outside"));
        await File.WriteAllBytesAsync(Path.Combine(home.Root, "outside", "film.mkv"), Film);
        await File.WriteAllBytesAsync(Path.Combine(home.Finished, "good.mkv"), Film);
        File.CreateSymbolicLink(Path.Combine(home.Finished, "link.mkv"), secret);
        Directory.CreateSymbolicLink(Path.Combine(home.Finished, "door"), Path.Combine(home.Root, "outside"));

        Assert.Equal([Path.Combine(home.Finished, "good.mkv")], (await Loose(home)).Select(f => f.Path));
        foreach (var path in new[] { secret, $"{home.Finished}/../secret.mkv", $"{home.Finished}/door/../good.mkv", $"{home.Finished}/link.mkv", $"{home.Finished}/door", $"{home.Finished}/door/film.mkv", $"{home.Finished}/gone.mkv", home.Finished, $"{home.Finished}/", "good.mkv", "", "/etc/passwd", Path.Combine(home.Movies, "x.mkv") })
            Assert.Equal("file", await Refused(home, path));
        Assert.Empty(await home.Jobs());
    }

    [Theory, InlineData(false), InlineData(true)]
    public async Task A_chosen_file_that_goes_away_or_turns_into_a_link_ends_the_attempt(bool link)
    {
        await using var home = await Home.Open();
        var (mine, secret) = (Path.Combine(home.Finished, "Past.Lives.2023.mkv"), Path.Combine(home.Root, "secret.mkv"));
        await File.WriteAllBytesAsync(mine, Film);
        await home.With<IDownloads, string>(d => d.Use(mine, new("r1", Titles.Of("m-666277"), [], [])));
        File.Move(mine, secret);
        if (link) File.CreateSymbolicLink(mine, secret);
        await home.Round();
        Assert.Equal("r1", Assert.Single(home.Said.OfType<DownloadFailed>()).RequestId);
        Assert.Empty(home.InLibrary);
        Assert.True(File.Exists(secret));
    }

    [Fact]
    public async Task What_is_not_whole_or_belongs_to_somebody_is_not_offered()
    {
        await using var home = await Home.Open();
        async Task Put(string name) { Directory.CreateDirectory(Path.Combine(home.Finished, name)); await File.WriteAllBytesAsync(Path.Combine(home.Finished, name, "film.mkv"), Film); }
        void Other(string id, string name, double progress) => home.Torrents.All[id] = new(id, name, progress, 1, 0, null, progress < 1 ? "getting" : "done", "") { Category = "somebody", Folder = "/downloads" };

        // One is movo's own and under way, two belong to somebody else, one is being unpacked, and only what is whole and free is left
        await home.Start("m-438631", "Dune.2021.1080p");
        await Put("Dune.2021.1080p");
        await Put("Half.Of.It");
        Other("h", "Half.Of.It", .4);
        await Put("Whole.And.Shared");
        Other("w", "Whole.And.Shared", 1);
        await Put("_UNPACK_Something");
        await Put("free");
        Directory.CreateDirectory(Path.Combine(home.Finished, "empty"));
        await File.WriteAllTextAsync(Path.Combine(home.Finished, "list.txt"), "x");
        Assert.Equal(["Whole.And.Shared", "free"], (await Loose(home)).Select(f => Path.GetFileName(f.Path)).Order(StringComparer.Ordinal));
        foreach (var name in new[] { "Dune.2021.1080p", "Half.Of.It", "Half.Of.It/film.mkv", "_UNPACK_Something" }) Assert.Equal("file", await Refused(home, Path.Combine(home.Finished, name)));

        // Taken a moment ago, and not looked at yet
        await home.With<IDownloads, string>(d => d.Use(Path.Combine(home.Finished, "free"), new("r1", Titles.Of("m-666277"), [], [])));
        Assert.Equal(["Whole.And.Shared"], (await Loose(home)).Select(f => Path.GetFileName(f.Path)));

        // Nobody can tell what is whole while the app is away
        home.Torrents.Away = true;
        Assert.Empty(await Loose(home));
        Assert.Equal("client", await Refused(home, Path.Combine(home.Finished, "Whole.And.Shared")));
    }

    [Fact]
    public async Task Thousands_of_entries_are_no_problem()
    {
        await using var home = await Home.Open();
        for (var i = 0; i < 4000; i++)
        {
            Directory.CreateDirectory(Path.Combine(home.Finished, $"Film {i}"));
            await File.WriteAllBytesAsync(Path.Combine(home.Finished, $"Film {i}", "film.mkv"), [1]);
        }

        var took = await Quickest.Of(TimeSpan.FromSeconds(3), async () => Assert.Equal(1000, (await Loose(home)).Count));
        Assert.True(took < TimeSpan.FromSeconds(3), $"It took {took}");
    }

    [Fact]
    public async Task Removing_while_it_is_filed_takes_back_what_was_placed()
    {
        await using var home = await Home.Open();
        home.Between.Cut = s => { if (s == "saved 0") throw new PowerCut(); };
        var id = await home.Start("m-666277", PastLives);
        home.Torrents.Finish((await home.Job(id)).AppId!, Movie());
        await Assert.ThrowsAsync<PowerCut>(home.Round);
        Assert.Single(home.InLibrary);
        home.Between.Cut = null;
        await home.Do<IDownloads>(d => d.Remove(id));
        await home.Round();
        Assert.Empty(home.InLibrary);
        Assert.Empty(home.Torrents.All);
        Assert.Empty(home.Library.Holdings);
    }

    [Fact]
    public async Task The_copy_is_checked_and_a_bad_one_goes_away()
    {
        var folder = Directory.CreateTempSubdirectory("movo-copy-").FullName;
        var (from, to) = (Path.Combine(folder, "a"), Path.Combine(folder, "b"));
        await File.WriteAllBytesAsync(from, new byte[3 << 20]);
        // The file changes while movo copies it, so half of the copy is old and half is new
        await Assert.ThrowsAsync<IOException>(() => Disk.Copy(from, to, (_, _) => { File.WriteAllText(from, "changed"); return default; }));
        Assert.False(File.Exists(to));
        await Disk.Copy(from, to);
        Assert.Equal("changed", await File.ReadAllTextAsync(to));
        await Assert.ThrowsAsync<IOException>(() => Disk.Copy(from, to));
        Assert.Equal("changed", await File.ReadAllTextAsync(to));
        Directory.Delete(folder, true);
    }
}
