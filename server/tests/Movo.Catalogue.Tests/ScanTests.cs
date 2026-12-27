using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

public class ScanTests
{
    [Fact]
    public async Task Finds_films_whatever_their_files_are_called()
    {
        await using var home = await Home.Start();
        (string Path, string Title)[] all =
        [
            (home.Movie("The.Quiet.Harbor.2021.1080p.BluRay.x264-GRP.mkv"), "m-101"), (home.Movie("The Quiet Harbor (1994)/movie.mkv"), "m-102"), (home.Movie("Station 2049 (2017)/Station.2049.2017.2160p.WEB-DL.mkv"), "m-105"),
            (home.Movie("2061.2019.1080p.mkv"), "m-106"), (home.Movie("Kőház 2020 1080p.mkv"), "m-107"), (home.Movie("Drama/House of Stone/x.avi"), "m-107"), (home.Movie("Sivatagi királyok (2021).mkv"), "m-115"),
            (home.Movie("Whatever {tmdb-110}/a.mkv"), "m-110"), (home.Movie("Something [imdbid-tt9000111].mkv"), "m-111"), (home.Movie("Glass.Orchard.1080p.mkv"), "m-103"), (home.Movie("Bright Water (2016) Disc/BDMV/STREAM/00001.m2ts"), "m-112"),
        ];
        await home.Both();
        foreach (var (path, title) in all) Assert.Equal((path, title), (path, await home.TitleOf(path.Contains("BDMV") ? Path.Combine(home.Movies, "Bright Water (2016) Disc", "BDMV") : path)));
    }

    [Fact]
    public async Task Finds_the_episodes_of_series()
    {
        await using var home = await Home.Start();
        (string Path, string Title, string Episodes)[] all =
        [
            (home.Episode("Low Tide/Season 01/Low.Tide.S01E01E02.1080p.mkv"), "s-201", "1x1 1x2"), (home.Episode("Low Tide/Season 01/03 - Salt.mkv"), "s-201", "1x3"), (home.Episode("Low Tide/Specials/01.mkv"), "s-201", "0x1"),
            (home.Episode("Sky Courier/[Team] Sky Courier - 14 [720p].mkv"), "s-206", "2x2"), (home.Episode("Night Shift/Night.Shift.S05E03.mkv"), "s-205", "5x3"), (home.Episode("The Cut S02E01-E03.mkv"), "s-202", "2x1 2x2 2x3"),
            (home.Episode("The Late Table/the.late.table.2023.01.10.mkv"), "s-208", "1x2"), (home.Episode("The Extras/S01/E01.mkv"), "s-209", "1x1"),
        ];
        await home.Both();
        foreach (var (path, title, episodes) in all) Assert.Equal((path, title, episodes), (path, await home.TitleOf(path), await home.EpisodesOf(path)));
    }

    [Fact]
    public async Task Leaves_out_what_is_not_a_film_and_reads_subtitles()
    {
        await using var home = await Home.Start();
        var film = home.Movie("Paper Lions (2015)/Paper.Lions.2015.1080p.mkv");
        home.Movie("Paper Lions (2015)/Paper.Lions.2015-sample.mkv", .05);
        home.Movie("Paper Lions (2015)/Extras/Making of.mkv");
        home.Movie("Paper Lions (2015)/.hidden.mkv");
        home.Movie("Paper Lions (2015)/readme.txt", .001);
        home.Movie("Paper Lions (2015)/Paper.Lions.2015.1080p.hu.srt", .001);
        home.Movie("Paper Lions (2015)/Subs/2_English.srt", .001);
        home.Movie("@eaDir/thumb.mkv");
        await home.Both();
        var row = Assert.Single(await home.Rows());
        Assert.Equal(film, row.Path);
        Assert.Equal(["English", "Hungarian"], row.Subtitles);
    }

    [Fact]
    public async Task Changes_nothing_on_the_disk()
    {
        await using var home = await Home.Start();
        home.Movie("The Quiet Harbor (2021)/a.mkv");
        home.Movie("nobody knows this one.mkv");
        home.Episode("Low Tide/S01E01.mkv");
        string[] All() => [.. new DirectoryInfo(home.Movies).Parent!.EnumerateFileSystemInfos("*", SearchOption.AllDirectories).Where(f => !f.FullName.Contains("data")).Select(f => $"{f.FullName} {f.LastWriteTimeUtc.Ticks} {(f as FileInfo)?.Length}").Order()];
        var before = All();
        await home.Both();
        await home.Look();
        Assert.Equal(before, All());
    }

    [Fact]
    public async Task Survives_links_in_a_circle_and_links_to_nowhere()
    {
        await using var home = await Home.Start();
        var film = home.Movie("The Quiet Harbor (2021)/a.mkv");
        Directory.CreateSymbolicLink(Path.Combine(home.Movies, "The Quiet Harbor (2021)", "again"), home.Movies);
        Directory.CreateSymbolicLink(Path.Combine(home.Movies, "self"), Path.Combine(home.Movies, "self"));
        File.CreateSymbolicLink(Path.Combine(home.Movies, "gone.mkv"), "/nowhere/gone.mkv");
        await home.Both();
        Assert.Equal(film, Assert.Single(await home.Rows()).Path);
    }

    [Fact]
    public async Task Sees_new_deleted_and_renamed_files()
    {
        await using var home = await Home.Start();
        var one = home.Movie("The Quiet Harbor (2021)/a.mkv", 2);
        var two = home.Movie("2061 (2019).mkv", 3);
        await home.Both();
        home.Ears.Heard.Clear();

        File.Delete(two);
        var three = home.Movie("Salt Road (1978).mkv", 4);
        Directory.Move(Path.GetDirectoryName(one)!, Path.Combine(home.Movies, "zzz"));
        await home.Look();

        var rows = await home.Rows();
        Assert.Equal([three, Path.Combine(home.Movies, "zzz", "a.mkv")], rows.Select(r => r.Path));
        Assert.Equal(["m-127", "m-101"], rows.Select(r => r.TitleId));
        Assert.Contains("m-106", home.Ears.Heard);
        Assert.Contains("m-127", home.Ears.Heard);
        Assert.Null(await home.Library.Of("m-106"));
        Assert.NotNull(await home.Data(db => db.Set<HeldTitle>().Where(t => t.TitleId == "m-106").Select(t => t.GoneAt).SingleAsync()));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Films_are_as_old_as_their_files_when_movo_first_really_sees_their_disk(bool elsewhere)
    {
        await using var home = await Home.Start();
        // The place is there and empty: its disk isn't connected, or there really is nothing in it yet
        Directory.CreateDirectory(home.Movies);
        if (elsewhere) home.Disk.Total = 500_000_000_000;
        await home.Use(home.Movies, TitleKind.Movie);
        await home.Look();
        Assert.Empty(await home.Rows());

        home.Disk.Total = 4_000_000_000_000;
        var before = DateTime.UtcNow.AddDays(-300);
        home.Movie("Salt Road (1978)/Salt.Road.1978.1080p.mkv", at: before);
        home.Movie("Paper Lanterns (2019)/Paper.Lanterns.2019.mkv", at: before.AddDays(-1));
        await home.Look();
        Assert.All(await home.Rows(), r => Assert.Equal(elsewhere, r.AddedAt < DateTimeOffset.UtcNow.AddDays(-200)));

        // From now on this folder is one movo knows
        home.Movie("The Quiet Orchard (2020)/The.Quiet.Orchard.2020.mkv", at: before);
        await home.Look();
        Assert.True((await home.Rows()).Single(r => r.Path.Contains("Orchard")).AddedAt > DateTimeOffset.UtcNow.AddDays(-1));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_first_reading_that_was_interrupted_goes_on_as_one(bool late)
    {
        // Without a key movo reads the folders and asks nobody what the films are
        await using var home = await Home.Start(key: false);
        Directory.CreateDirectory(home.Movies);
        if (late) home.Disk.Total = 500_000_000_000;
        await home.Use(home.Movies, TitleKind.Movie);
        if (late) await home.Look();

        home.Disk.Total = 4_000_000_000_000;
        for (var i = 0; i < 450; i++) home.Movie($"Film {i}/Film.{i}.2001.1080p.mkv", .001, DateTime.UtcNow.AddDays(-300));
        // movo writes down 400 at a time. It stops in the middle of the rest
        using var stop = new CancellationTokenSource();
        var read = 0;
        ((Reader)(object)home.Names).Heard = () => { if (++read == 420) stop.Cancel(); };
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => home.Scan.Round(stop.Token));
        Assert.Equal(400, (await home.Rows()).Count);

        ((Reader)(object)home.Names).Heard = null;
        await home.Restart();
        await home.Look();
        var rows = await home.Rows();
        Assert.Equal(450, rows.Count);
        Assert.All(rows, r => Assert.True(r.AddedAt < DateTimeOffset.UtcNow.AddDays(-200), r.Path));
    }

    [Fact]
    public async Task A_folder_that_was_not_there_at_first_counts_as_never_read()
    {
        await using var home = await Home.Start();
        Directory.CreateDirectory(home.Movies);
        await (await home.App.SignIn("Nora", Role.Owner)).Send("POST", "/api/library/folders?read=false", new LibraryFolderForm(home.Movies, TitleKind.Movie, null)).Read<LibraryFolderView>();
        Directory.Delete(home.Movies);
        await home.Look();
        home.Movie("Salt Road (1978)/Salt.Road.1978.1080p.mkv", at: DateTime.UtcNow.AddDays(-300));
        await home.Look();
        Assert.True(Assert.Single(await home.Rows()).AddedAt < DateTimeOffset.UtcNow.AddDays(-200));
    }

    [Fact]
    public async Task A_disk_that_is_not_there_empties_nothing()
    {
        await using var home = await Home.Start();
        for (var i = 1; i <= 12; i++) home.Episode($"Harbor Court/S01E{i:00}.mkv");
        var folder = await home.Use(home.Series, TitleKind.Series);
        await home.Look();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        async Task<LibraryFolderView> Now() => (await nora.Send("GET", "/api/library/folders").Read<List<LibraryFolderView>>()).Single();

        // The disk is away and its folder too
        Directory.Move(home.Series, $"{home.Series}-away");
        await home.Look();
        Assert.Equal((FolderState.Gone, 12), ((await Now()).State, (await home.Rows()).Count));

        // The disk is away and left an empty folder behind
        Directory.CreateDirectory(home.Series);
        home.Disk.Total = 500_000_000_000;
        await home.Look();
        Assert.Equal((FolderState.Emptied, 12, 12), ((await Now()).State, (await Now()).Vanished, (await home.Rows()).Count));
        Assert.NotNull(await home.Library.Of("s-207"));

        // It is back
        Directory.Delete(home.Series);
        Directory.Move($"{home.Series}-away", home.Series);
        home.Disk.Total = 4_000_000_000_000;
        await home.Look();
        Assert.Equal((FolderState.Fine, 0), ((await Now()).State, (await Now()).Vanished));

        // Somebody really deleted everything, and says so
        Directory.Delete(home.Series, true);
        Directory.CreateDirectory(home.Series);
        await home.Look();
        Assert.Equal(12, (await home.Rows()).Count);
        await nora.Send("POST", $"/api/library/folders/{folder.Id}/gone").Read<string>();
        await home.Look();
        Assert.Empty(await home.Rows());
        Assert.Equal(FolderState.Fine, (await Now()).State);
    }

    [Fact]
    public async Task Goes_on_after_a_restart_in_the_middle()
    {
        await using var home = await Home.Start();
        home.Movie("The Quiet Harbor (2021).mkv");
        home.Movie("2061 (2019).mkv");
        home.Tmdb.Down = true;
        await home.Both();
        Assert.All(await home.Rows(), r => Assert.Equal(FileState.New, r.State));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var scan = await nora.Send("GET", "/api/library/scan").Read<ScanView>();
        Assert.Equal((2, false), (scan.Waiting, scan.Running));
        Assert.Contains("doesn't answer", scan.Problem);

        await home.Restart();
        home.Tmdb.Down = false;
        await home.Look();
        Assert.Equal(["m-106", "m-101"], (await home.Rows()).Select(r => r.TitleId));
        Assert.Null(home.Scan.Problem);
    }

    [Fact]
    public async Task Asks_a_person_when_it_is_not_sure_and_remembers_the_answer()
    {
        await using var home = await Home.Start();
        var harbor = home.Movie("the quiet harbor.mkv", 2);
        var odd = home.Movie("holiday 2019 kids beach.mkv", 1);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var unsure = await nora.Send("GET", "/api/library/unsure").Read<List<UnsureView>>();
        Assert.Equal([odd, harbor], unsure.Select(u => u.File));
        Assert.Equal(["m-101", "m-102"], unsure[1].Guesses.Select(g => g.Id).Order());

        await nora.Send("PUT", $"/api/library/unsure/{unsure[1].Id}", new UnsureAnswer("m-102")).Read<string>();
        await nora.Send("PUT", $"/api/library/unsure/{unsure[0].Id}", new UnsureAnswer(null)).Read<string>();
        Assert.Empty(await nora.Send("GET", "/api/library/unsure").Read<List<UnsureView>>());
        Assert.Equal("m-102", await home.TitleOf(harbor));

        // The disk was away for a while, and movo had to read everything again
        await home.Data(db => db.Set<HeldRow>().ExecuteDeleteAsync());
        await home.Look();
        Assert.Equal("m-102", await home.TitleOf(harbor));
        Assert.Equal(FileState.Out, (await home.Rows()).Single(r => r.Path == odd).State);

        await nora.Send("DELETE", $"/api/library/unsure/{unsure[1].Id}").Read<string>();
        await home.Look();
        Assert.Contains(await nora.Send("GET", "/api/library/unsure").Read<List<UnsureView>>(), u => u.File == harbor);
        Assert.Null(await home.Library.Of("m-102"));
        Assert.Equal("missing", (await nora.Send("PUT", "/api/library/unsure/nothing", new UnsureAnswer("m-101")).Problem()).Code);
        Assert.Equal("kind", (await nora.Send("PUT", $"/api/library/unsure/{unsure[1].Id}", new UnsureAnswer("s-201")).Problem()).Code);
    }

    [Fact]
    public async Task Counts_the_episodes_that_are_missing()
    {
        await using var home = await Home.Start();
        foreach (var n in new[] { 1, 2, 4, 5, 6 }) home.Episode($"Low Tide/S01/S01E0{n}.mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var one = Assert.Single((await nora.Send("GET", "/api/library?gaps=true").Read<LibraryView>()).Titles);
        // Seasons 2 and 3 have six each, and six of season 4 are out
        Assert.Equal([1], one.Seasons);
        // Season 1 has a hole, so it doesn't count as here
        Assert.Equal((1 + 6 + 6 + 6, StandingKind.Part, 0, 3), (one.EpisodesMissing, one.Title.Standing.Kind, one.Title.Standing.SeasonsHere, one.Title.Standing.SeasonsMissing));
        var page = await nora.Send("GET", "/api/titles/s-201").Read<TitleView>();
        Assert.Equal([EpisodeMark.Here, EpisodeMark.Here, EpisodeMark.Missing, EpisodeMark.Here, EpisodeMark.Here, EpisodeMark.Here], page.Seasons[0].Marks);
        Assert.Equal([EpisodeMark.Soon, EpisodeMark.Soon], page.Seasons[3].Marks.Skip(6));
        Assert.Equal((4, 7), (page.Next!.Season, page.Next.Number));

        home.Episode("Low Tide/S01/S01E03.mkv");
        await home.Look();
        one = Assert.Single((await nora.Send("GET", "/api/library?gaps=true").Read<LibraryView>()).Titles);
        Assert.Equal((6 + 6 + 6, 1, 3), (one.EpisodesMissing, one.Title.Standing.SeasonsHere, one.Title.Standing.SeasonsMissing));
    }

    [Fact]
    public async Task Other_parts_put_files_in_and_take_them_away()
    {
        await using var home = await Home.Start();
        await home.Both();
        var path = home.Movie("Salt Road (1978)/Salt Road.mkv", 5);
        var facts = Sets.Nothing with { Resolution = 1080 };
        await home.Library.Add("m-127", [new(path, 5_000_000_000, facts, [])], []);
        Assert.Equal(path, Assert.Single((await home.Library.Of("m-127"))!.Files).Path);
        await home.Look();
        Assert.Equal("m-127", await home.TitleOf(path));

        // A better copy
        var better = home.Movie("Salt Road (1978)/Salt Road 4K.mkv", 20);
        File.Delete(path);
        await home.Library.Add("m-127", [new(better, 20_000_000_000, facts with { Resolution = 2160 }, [])], [path]);
        Assert.Equal(better, Assert.Single(Assert.Single(await home.Library.All()).Files).Path);

        // It is another title after all: the new one gets the file, and the old one lets go of it
        home.Ears.Heard.Clear();
        await home.Library.Add("m-101", [new(better, 20_000_000_000, facts, [])], []);
        await home.Library.Add("m-127", [], [path]);
        Assert.Null(await home.Library.Of("m-127"));
        Assert.Equal(["m-101"], (await home.Library.All()).Select(h => h.TitleId));
        Assert.Contains("m-127", home.Ears.Heard);

        home.Ears.Heard.Clear();
        await home.Library.Add("m-101", [], [better]);
        Assert.Empty(await home.Library.All());
        Assert.Contains("m-101", home.Ears.Heard);
        Assert.False(await home.Data(db => db.Set<HeldTitle>().AnyAsync()));
        await Assert.ThrowsAsync<Problem>(() => home.Library.Add("m-101", [new("/elsewhere/a.mkv", 1, facts, [])], []));
    }

    [Fact]
    public async Task Reads_tens_of_thousands_of_files()
    {
        await using var home = await Home.Start();
        for (var i = 0; i < 300; i++)
            for (var n = 0; n < 100; n++)
            {
                var path = Path.Combine(home.Series, $"Harbor Court {i:000}", $"Season {n / 20 + 1}", $"S{n / 20 + 1:00}E{n % 20 + 1:00}.mkv");
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                File.WriteAllText(path, "x");
            }

        var folder = await home.Use(home.Series, TitleKind.Series);
        var row = await home.Data(db => db.Set<Folder>().AsNoTracking().SingleAsync());
        var time = Stopwatch.StartNew();
        await home.Scan.Read(row, default);
        var first = time.Elapsed;
        Assert.Equal(30_000, await home.Data(db => db.Set<HeldRow>().CountAsync()));
        time.Restart();
        await home.Scan.Read(await home.Data(db => db.Set<Folder>().AsNoTracking().SingleAsync()), default);
        Assert.True(first < TimeSpan.FromSeconds(40) && time.Elapsed < TimeSpan.FromSeconds(10), $"{first} first, {time.Elapsed} again");
        Assert.Equal(folder.Id, row.Id);
    }

    [Fact]
    public async Task Says_once_that_a_folder_can_be_used_when_it_is_added_or_back()
    {
        await using var home = await Home.Start();
        Task Check() => Task.WhenAll(home.App.Services.GetServices<IHealth>().Where(h => h.GetType().Assembly == typeof(CatalogueModule).Assembly).Select(h => h.Check()));
        home.Movie("Coco (2017)/Coco.2017.1080p.mkv");
        await home.Use(home.Movies, TitleKind.Movie);
        await home.Look();
        await home.Look();
        await Check();
        Assert.Equal(1, home.Ears.Folders);

        // Noticed by the look at the folders, and the scan after it doesn't say it again
        var away = home.Movies + " away";
        Directory.Move(home.Movies, away);
        await Check();
        Assert.Equal(1, home.Ears.Folders);
        Directory.Move(away, home.Movies);
        await Check();
        await home.Look();
        Assert.Equal(2, home.Ears.Folders);

        // Noticed by the scan itself
        Directory.Move(home.Movies, away);
        await home.Look();
        Directory.Move(away, home.Movies);
        await home.Look();
        await Check();
        Assert.Equal(3, home.Ears.Folders);
    }
}
