using System.Diagnostics;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Fakes.FakeHead;

namespace Movo.Catalogue.Tests;

/// <summary>Files that are only called like a video: source code, the disc of a program, a few kilobytes of something. None of them may ever become a title.</summary>
public class NoVideoTests
{
    public static TheoryData<string, string, bool?> Heads() => new()
    {
        { "a.ts", "stream", true }, { "a.m2ts", "blu-ray", true }, { "a.mts", "camera", true }, { "a.ts", "checksums", true }, { "a.ts", "cut", true }, { "a.m2ts", "cut blu-ray", true }, { "a.ts", "noise first", true }, { "a.ts", "header first", true },
        { "a.ts", "matroska", true }, { "a.ts", "mp4", true }, { "a.ts", "code", false }, { "a.mts", "code", false }, { "a.ts", "table", false }, { "a.ts", "zeros", null },
        { "a.iso", "film", true }, { "a.iso", "film with udf", true }, { "a.iso", "program", false }, { "a.iso", "videos", true }, { "a.iso", "zeros", true }, { "a.iso", "code", true },
    };

    [Theory]
    [MemberData(nameof(Heads))]
    public void Knows_a_video_by_what_is_in_it(string name, string what, bool? video)
    {
        var folder = Directory.CreateTempSubdirectory("movo-head-").FullName;
        try
        {
            byte[] start = what switch
            {
                "stream" => Stream(), "blu-ray" or "camera" => Stream(lead: 4), "checksums" => Stream(behind: 16), "cut" => Stream(cut: 101), "cut blu-ray" => Stream(lead: 4, cut: 190), "noise first" => Stream(noise: 3000), "header first" => [.. new byte[9000].Select(_ => (byte)1), .. Stream(80_000)],
                "matroska" => FakeFilm.Matroska(100, ["eng"]), "mp4" => FakeFilm.Mp4(100, ["eng"]), "code" => Code(6_000_000), "table" => [.. Enumerable.Repeat(Table(), 320).SelectMany(t => t)], "film" => Image(["VIDEO_TS", "AUDIO_TS"]), "film with udf" => Image(["README.TXT;1"], udf: true),
                "program" => Image(["BOOT", "SETUP.EXE;1", "README.TXT;1"]), "videos" => Image(["FILM.AVI;1"]), _ => [],
            };
            var path = Home.File(Path.Combine(folder, name), start, 6);
            Assert.Equal(video, Head.IsVideo(path, name, new FileInfo(path).Length));
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public async Task Source_code_is_no_film_and_a_recording_is_one()
    {
        await using var home = await Home.Start();
        string[] films =
        [
            Home.File(Path.Combine(home.Movies, "Salt Road (1978).ts"), Stream(cut: 77), 3000), Home.File(Path.Combine(home.Movies, "Moth Season (2024)", "Moth.Season.2024.m2ts"), Stream(lead: 4), 9000), home.Movie("app/src/The Quiet Harbor (2021).mkv"),
        ];
        var episode = Home.File(Path.Combine(home.Series, "Low Tide", "Season 1", "Low.Tide.S01E02.ts"), Stream(), 900);
        foreach (var name in new[] { "app/src/2061.ts", "app/src/Bright Water (2016).mts", "Paper Lions (2015).ts", "app/node_modules/left/Glass Orchard (2023).ts" }) Home.File(Path.Combine(home.Movies, name), Code(), .06);
        Home.File(Path.Combine(home.Movies, "app/src/Desert Kings (2021).ts"), Code(6_000_000), 6);
        Home.File(Path.Combine(home.Movies, "House of Stone (2020).iso"), Image(["BOOT", "SETUP.EXE;1"]), 700);
        home.Movie("app/node_modules/player/Garden of Rain (2004).mkv");
        Home.File(Path.Combine(home.Series, "Low Tide", "S01E03.ts"), Code(), .01);
        await home.Both();

        Assert.Equal([.. films.Append(episode).Order(StringComparer.Ordinal)], (await home.Rows()).Select(r => r.Path).Order(StringComparer.Ordinal));
        Assert.Equal(["m-101", "m-127", "m-129", "s-201"], (await home.Library.All()).Select(h => h.TitleId).Order());
        Assert.Equal("1x2", await home.EpisodesOf(episode));
        Assert.Empty(await home.Data(db => db.Set<FileSet>().ToListAsync()));
    }

    [Fact]
    public async Task A_file_that_nobody_can_read_or_that_is_still_empty_is_not_judged()
    {
        if (OperatingSystem.IsWindows() || Environment.UserName == "root") return;
        await using var home = await Home.Start();
        var known = Home.File(Path.Combine(home.Movies, "Salt Road (1978).ts"), Stream(), 3000);
        await home.Both();
        Assert.Equal("m-127", await home.TitleOf(known));

        // After a restart movo has to look into it again, and can't
        File.SetUnixFileMode(known, 0);
        var closed = Home.File(Path.Combine(home.Movies, "2061 (2019).ts"), Stream(), 3000);
        File.SetUnixFileMode(closed, 0);
        var empty = home.Movie("Moth Season (2024).ts");
        await home.Restart();
        await home.Look();
        Assert.Equal(known, Assert.Single(await home.Rows()).Path);
        Assert.NotNull(await home.Library.Of("m-127"));

        // A disk in trouble can say that a file is there, with nothing but zeros in it
        File.SetUnixFileMode(known, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        home.Movie("Salt Road (1978).ts", 3);
        await home.Restart();
        await home.Look();
        Assert.Equal("m-127", await home.TitleOf(known));

        // Now it can, and the recorder is done with the other one
        Home.File(known, Stream(), 3000);
        File.SetUnixFileMode(closed, UnixFileMode.UserRead);
        Home.File(empty, Stream(), 3000);
        await home.Look();
        Assert.Equal(["m-106", "m-127", "m-129"], (await home.Rows()).Select(r => r.TitleId).Order());
    }

    [Fact]
    public async Task Looks_into_each_file_only_once()
    {
        await using var home = await Home.Start();
        var film = Home.File(Path.Combine(home.Movies, "Salt Road (1978).ts"), Stream(), 3000);
        await home.Both();
        // The same size and time, so movo has no reason to open it. If it did, it would see code
        Home.File(film, Code(), 3000);
        await home.Look();
        Assert.Equal("m-127", await home.TitleOf(film));

        // Another time, so it looks
        File.SetLastWriteTimeUtc(film, DateTime.UtcNow);
        await home.Look();
        Assert.Empty(await home.Rows());
        Assert.False(await home.Data(db => db.Set<HeldTitle>().AnyAsync()));
    }

    // ---------- What an older movo left behind ----------

    static ReleaseFacts Facts => Sets.Nothing with { Source = "WEB-DL" };

    /// <summary>The database an older movo made from a folder of code: files that are titles, files it asks about, and what it looked up for them.</summary>
    static Task Old(Home home, Folder folder, int held, int unsure, int titles, string ending = ".ts", string inside = "code/src") => home.Data(async db =>
    {
        var facts = System.Text.Json.JsonSerializer.Serialize(Facts, Json.Options);
        FormattableString[] all =
        [
            $"INSERT INTO CatalogueFiles (FolderId, Path, SetId, Size, ChangedAt, AddedAt, State, TitleId, Facts, Episodes, Subtitles) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < {held}) SELECT {folder.Id}, {folder.Path} || '/' || {inside} || '/dir' || (i % 997) || '/held' || i || {ending}, 'held' || i, 100 + i % 40000, 1700000000000 + i, 1700000000000 + i, 'Held', 'm-' || (900000 + i % {titles}), {facts}, '[]', '[]' FROM n WHERE i <= {held}",
            $"INSERT INTO CatalogueFiles (FolderId, Path, SetId, Size, ChangedAt, AddedAt, State, TitleId, Facts, Episodes, Subtitles) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < {unsure}) SELECT {folder.Id}, {folder.Path} || '/' || {inside} || '/dir' || (i % 997) || '/unsure' || i || {ending}, 'unsure' || i, 100 + i % 40000, 1700000000000 + i, 1700000000000 + i, 'Unsure', NULL, {facts}, '[]', '[]' FROM n WHERE i <= {unsure}",
            $"INSERT INTO CatalogueSets (Id, FolderId, Guesses, Read, Said, TitleId) SELECT SetId, FolderId, '[\"m-101\"]', 'Pages', 0, NULL FROM CatalogueFiles WHERE SetId LIKE 'unsure%'",
            $"INSERT INTO CatalogueTitles (TitleId, Kind, Name, AddedAt, FoundAt, Size, Resolution, SeasonsHere, SeasonsMissing, EpisodesMissing, GoneAt) SELECT TitleId, 'Movie', 'Runtime', min(AddedAt), 1790000000000, sum(Size), NULL, 0, 0, 0, NULL FROM CatalogueFiles WHERE TitleId LIKE 'm-900%' GROUP BY TitleId",
            $"INSERT INTO CatalogueKnown (Id, Kind, Name, Year, Overview, Rating, Genres, Poster, Backdrop, At) SELECT TitleId, 'Movie', 'Runtime', 2020, '', NULL, '[]', '/p.png', NULL, 1790000000000 FROM CatalogueTitles WHERE TitleId LIKE 'm-900%'",
        ];
        foreach (var one in all) await db.Database.ExecuteSqlAsync(one);
        return true;
    });

    static Task<Folder> Folder(Home home, string path) => home.Data(db => db.Set<Folder>().AsNoTracking().SingleAsync(f => f.Path == path));
    static Task<int> Invented(Home home) => home.Data(db => db.Set<HeldTitle>().CountAsync(t => t.TitleId.StartsWith("m-900")));

    [Fact]
    public async Task A_library_full_of_code_cleans_itself_up_at_the_first_look()
    {
        await using var home = await Home.Start();
        var film = home.Movie("Salt Road (1978)/Salt.Road.1978.1080p.mkv", 6);
        var asked = home.Movie("the quiet harbor.mkv", 2);
        await home.Both();
        var folder = await Folder(home, home.Movies);
        await Old(home, folder, 5_309, 155_798, 522);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Data(async db =>
        {
            // One title has a real file too, and one was already "gone"
            await db.Database.ExecuteSqlAsync($"UPDATE CatalogueFiles SET TitleId = 'm-127' WHERE SetId IN ('held7', 'held8')");
            db.Add(new HeldTitle { TitleId = "m-900999", Kind = TitleKind.Movie, Name = "Testing", FoundAt = DateTimeOffset.UtcNow.AddDays(1), GoneAt = DateTimeOffset.UtcNow });
            for (var i = 0; i < 3000; i++) db.Add(new Answer { Key = $"search/movie?query=old{i}", Json = "{}", At = DateTimeOffset.UtcNow });
            // Somebody already left one out, and called another one a film
            await db.Database.ExecuteSqlAsync($"UPDATE CatalogueFiles SET State = 'Out' WHERE SetId = 'unsure5'");
            await db.Database.ExecuteSqlAsync($"UPDATE CatalogueSets SET Said = 1 WHERE Id = 'unsure5'");
            return await db.SaveChangesAsync();
        });
        Assert.Equal(161_109, await home.Data(db => db.Set<HeldRow>().CountAsync()));
        Assert.True((await nora.Send("GET", "/api/library").Read<LibraryView>()).Total > 500);
        home.Ears.Heard.Clear();

        // As after an update: movo starts, and somebody uses it while it looks for the first time
        await home.Restart();
        nora = await home.App.SignIn("Nora", Role.Owner);
        var clock = Stopwatch.StartNew();
        var look = Task.Run(home.Look);
        var (longest, right) = (TimeSpan.Zero, TimeSpan.Zero);
        while (!look.IsCompleted)
        {
            var one = Stopwatch.StartNew();
            var seen = await nora.Send("GET", "/api/library").Read<LibraryView>();
            // Somebody else writes to the database at the same time
            await nora.Send("PUT", "/api/library/folders/" + folder.Id + "?read=false", new LibraryFolderForm(home.Movies, TitleKind.Movie, null)).Read<LibraryFolderView>();
            if (one.Elapsed > longest) longest = one.Elapsed;
            if (right == default && seen.Total == 1) right = clock.Elapsed;
        }

        await look;
        var took = clock.Elapsed;
        Assert.Equal([film, asked], (await home.Rows()).Select(r => r.Path));
        Assert.Equal("m-127", Assert.Single(await home.Data(db => db.Set<HeldTitle>().AsNoTracking().ToListAsync())).TitleId);
        Assert.Equal(6_000_000_000, (await home.Data(db => db.Set<HeldTitle>().AsNoTracking().SingleAsync())).Size);
        Assert.Equal(asked, Assert.Single(await nora.Send("GET", "/api/library/unsure").Read<List<UnsureView>>()).File);
        Assert.Equal((await home.Rows()).Single(r => r.Path == asked).SetId, (await home.Data(db => db.Set<FileSet>().SingleAsync())).Id);
        Assert.False(await home.Data(db => db.Set<Answer>().AnyAsync(a => a.Key.StartsWith("search/movie?query=old"))));
        var library = await nora.Send("GET", "/api/library").Read<LibraryView>();
        Assert.Equal((1, "m-127"), (library.Total, library.Newest));
        var scan = await nora.Send("GET", "/api/library/scan").Read<ScanView>();
        Assert.Equal((1, 0, 1, 0), (scan.Movies, scan.Series, scan.Unsure, scan.Waiting));
        var view = (await nora.Send("GET", "/api/library/folders").Read<List<LibraryFolderView>>()).Single(f => f.Id == folder.Id);
        Assert.Equal((FolderState.Fine, 1), (view.State, view.Titles));
        // Everybody who listens hears about each title once it isn't there any more
        Assert.Equal(522, home.Ears.Heard.Distinct().Count(t => t.StartsWith("m-900", StringComparison.Ordinal)));
        Assert.True(took < TimeSpan.FromSeconds(40) && longest < TimeSpan.FromSeconds(5) && right > TimeSpan.Zero && right < TimeSpan.FromSeconds(8), $"{took} in all, the library was right after {right}, the longest answer took {longest}");
        Console.WriteLine($"161,107 files: {took} in all, the library was right after {right}, the longest answer took {longest}");
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Code_doesnt_look_like_a_disk_that_went_away_and_films_beside_it_do(bool films)
    {
        await using var home = await Home.Start();
        for (var i = 0; films && i < 12; i++) home.Movie($"Our summer {i}/film.mkv");
        if (films) home.Movie("Salt Road (1978).mkv");
        // Large ones too, which movo has to open
        for (var i = 0; i < 15; i++) Home.File(Path.Combine(home.Movies, $"code/big{i}.ts"), Code(6_000_000), 6);
        for (var i = 1; i <= 50; i++) Home.File(Path.Combine(home.Movies, $"code/src/dir{i}/held{i}.ts"), Code(300), .0003);
        await home.Both();
        var folder = await Folder(home, home.Movies);
        await Old(home, folder, 50, 40, 20);
        await home.Data(async db =>
        {
            for (var i = 0; i < 15; i++) db.Add(new HeldRow { FolderId = folder.Id, Path = Path.Combine(home.Movies, $"code/big{i}.ts"), SetId = $"big{i}", Size = 6_000_000, ChangedAt = new(2025, 1, 2, 3, 4, 5, TimeSpan.Zero), State = FileState.Held, TitleId = $"m-90000{i % 3}", Facts = Facts });
            return await db.SaveChangesAsync();
        });

        // The films are gone from one moment to the next, and the code is still there
        foreach (var d in Directory.GetDirectories(home.Movies, "Our summer*")) Directory.Delete(d, true);
        File.Delete(Path.Combine(home.Movies, "Salt Road (1978).mkv"));
        await home.Restart();
        await home.Look();
        var now = await Folder(home, home.Movies);
        Assert.Equal((films ? FolderState.Emptied : FolderState.Fine, films ? 13 : 0), (now.State, now.Vanished));
        Assert.Equal(films ? 13 : 0, (await home.Rows()).Count);
        Assert.Equal(films ? ["m-127"] : [], await home.Data(db => db.Set<HeldTitle>().Where(t => t.GoneAt == null).Select(t => t.TitleId).ToListAsync()));
        Assert.Equal(0, await Invented(home));
        await home.Look();
        Assert.Equal(films ? 13 : 0, (await home.Rows()).Count);
    }

    [Theory]
    [InlineData("gone")]
    [InlineData("empty")]
    [InlineData("other disk")]
    public async Task A_missing_disk_keeps_every_film_and_no_code(string how)
    {
        await using var home = await Home.Start();
        for (var i = 1; i <= 12; i++) home.Episode($"Harbor Court/S01E{i:00}.mkv");
        // A real recording, and one more that movo can't open while its disk is away
        Home.File(Path.Combine(home.Series, "Low Tide", "Low.Tide.S01E01.ts"), Stream(), 900);
        var folder = await home.Use(home.Series, TitleKind.Series);
        await home.Look();
        await Old(home, await Folder(home, home.Series), 300, 200, 50);

        Directory.Move(home.Series, $"{home.Series}-away");
        if (how != "gone") Directory.CreateDirectory(home.Series);
        if (how == "other disk") home.Disk.Total = 500_000_000_000;
        await home.Restart();
        await home.Look();
        Assert.Equal(how == "gone" ? FolderState.Gone : FolderState.Emptied, (await Folder(home, home.Series)).State);
        Assert.Equal((13, 0), ((await home.Rows()).Count, await Invented(home)));
        Assert.Equal((12, 1), ((await home.Library.Of("s-207"))!.Files.Count, (await home.Library.Of("s-201"))!.Files.Count));
        Assert.True(await home.Data(db => db.Set<HeldTitle>().AllAsync(t => t.GoneAt == null)));

        if (how != "gone") Directory.Delete(home.Series);
        Directory.Move($"{home.Series}-away", home.Series);
        home.Disk.Total = 4_000_000_000_000;
        await home.Look();
        Assert.Equal((FolderState.Fine, 13), ((await Folder(home, home.Series)).State, (await home.Rows()).Count));
        Assert.Equal(folder.Id, (await home.Rows())[0].FolderId);
    }

    [Fact]
    public async Task Goes_on_cleaning_after_it_was_stopped_in_the_middle()
    {
        await using var home = await Home.Start();
        home.Movie("Salt Road (1978).mkv");
        await home.Both();
        await Old(home, await Folder(home, home.Movies), 3_000, 3_000, 200);
        var (stops, left) = (0, 6_001);
        for (; await home.Data(db => db.Set<HeldRow>().CountAsync()) > 1; stops++)
        {
            // Each start gets as far as three deletions
            using var stop = new CancellationTokenSource();
            var deleted = 0;
            home.Questions.Heard = said => { if (said.Contains("DELETE FROM \"CatalogueFiles\"") && ++deleted == 3) stop.Cancel(); };
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => home.Scan.Round(stop.Token));
            home.Questions.Heard = null;
            // Nothing that was made up is on a page any more, however little is done
            Assert.Equal(0, await Invented(home));
            await home.Restart();
            Assert.True(left > (left = (await home.Rows()).Count) && stops < 5);
        }

        Assert.Equal(2, stops);
        await home.Look();
        Assert.Equal("m-127", Assert.Single(await home.Rows()).TitleId);
        Assert.Equal("m-127", (await home.Data(db => db.Set<HeldTitle>().SingleAsync())).TitleId);
    }

    [Fact]
    public async Task Looks_again_at_real_files_that_shared_a_folder_with_code()
    {
        await using var home = await Home.Start();
        var right = home.Episode("Low Tide/S01E01.mkv");
        var wrong = home.Episode("Two Rivers/S01E01.mkv");
        await home.Use(home.Series, TitleKind.Series);
        await home.Look();
        // The name of a file of code next to it decided, and it became "Harbor Court"
        await home.Data(async db =>
        {
            var rows = await db.Set<HeldRow>().ToListAsync();
            foreach (var r in rows)
            {
                if (r.Path == wrong) r.TitleId = "s-207";
                db.Add(new HeldRow { FolderId = r.FolderId, Path = $"{Path.GetDirectoryName(r.Path)}/index.ts", SetId = r.SetId, Size = 900, State = FileState.Held, TitleId = r.TitleId, Facts = Facts });
            }

            await db.SaveChangesAsync();
            return await db.Database.ExecuteSqlAsync($"UPDATE CatalogueTitles SET TitleId = 's-207' WHERE TitleId = 's-210'");
        });
        await home.Look();
        Assert.Equal([(right, "s-201"), (wrong, "s-210")], (await home.Rows()).Select(r => (r.Path, r.TitleId!)));
        Assert.Equal(["s-201", "s-210"], await home.Data(db => db.Set<HeldTitle>().Where(t => t.GoneAt == null).Select(t => t.TitleId).Order().ToListAsync()));
        Assert.False(await home.Data(db => db.Set<HeldTitle>().AnyAsync(t => t.TitleId == "s-207")));
    }

    [Fact]
    public async Task Walks_past_ten_thousands_of_files_with_code()
    {
        await using var home = await Home.Start();
        var code = Code(400);
        for (var i = 0; i < 20_000; i++)
        {
            var path = Path.Combine(home.Movies, "app", i % 2 == 0 ? "src" : "node_modules", $"part{i % 211}", $"file{i}.ts");
            if (i < 422) Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, code);
        }

        for (var i = 0; i < 200; i++) Home.File(Path.Combine(home.Movies, "app", "src", $"big{i}.ts"), Code(8192), 6);
        home.Movie("Salt Road (1978).mkv");
        await home.Use(home.Movies, TitleKind.Movie);
        var clock = Stopwatch.StartNew();
        await home.Look();
        var first = clock.Elapsed;
        clock.Restart();
        await home.Look();
        Assert.Equal("m-127", Assert.Single(await home.Rows()).TitleId);
        Assert.True(first < TimeSpan.FromSeconds(10) && clock.Elapsed < TimeSpan.FromSeconds(5), $"{first} first, {clock.Elapsed} again");
        Console.WriteLine($"20,000 files with code: {first} first, {clock.Elapsed} again");
    }

    // ---------- Names that say too little ----------

    /// <summary>What TMDB would say about a film with one common word for a name, which hardly anybody knows.</summary>
    static Task Word(Home home, string word, int id, int votes) => home.Data(async db =>
    {
        var card = $$"""{"id":{{id}},"title":"{{word}}","original_title":"{{word}}","release_date":"2014-01-01","vote_count":{{votes}},"runtime":95}""";
        db.Add(new Answer { Key = $"search/movie?language=en-US&include_adult=false&page=1&query={word}", Json = $$"""{"page":1,"results":[{{card}}]}""", At = DateTimeOffset.UtcNow });
        db.Add(new Answer { Key = Tmdb.AboutPath($"m-{id}"), Json = card, At = DateTimeOffset.UtcNow });
        db.Add(new Known { Id = $"m-{id}", Kind = TitleKind.Movie, Name = word, Year = 2014, At = DateTimeOffset.UtcNow });
        return await db.SaveChangesAsync();
    });

    [Fact]
    public async Task Asks_when_only_a_common_word_or_a_tiny_file_fits()
    {
        await using var home = await Home.Start();
        await Word(home, "Legal", 9001, 12);
        await Word(home, "Bin", 9002, 40);
        await Word(home, "Coco", 9003, 19_000);
        string[] asks =
        [
            home.Movie("site/Legal/intro.mp4", .3), home.Movie("Bin.mkv", 1.4), home.Movie("Moth Season (2024)/Moth.Season.2024.1080p.mkv", .000_006), home.Movie("site/House of Stone/hero.mp4", .02), home.Movie("site/2061/loop.webm", .002),
            home.Movie("The Quiet Harbor (2021)/clip.mp4", .03), home.Movie("Whatever {tmdb-110}/a.mkv", .000_003),
        ];
        string[] takes = [home.Movie("Coco.mkv", 1.4), home.Movie("Salt Road (1978).mkv", .15), home.Movie("Glass Orchard (2008).mkv", .02), home.Movie("Northern Line.avi", .7), home.Movie("Amandine.1080p.mkv", 4)];
        home.Movie("2061 (2019)/2061.2019.Trailer.1080p.mp4", .06);
        var hero = home.Episode("site/Corner Kitchen/hero.mp4", .012);
        var drawn = home.Episode("Sky Courier/[Team] Sky Courier - 14.mkv", .07);
        var episode = home.Episode("Low Tide/S01E01.mkv", .01);
        var stub = home.Episode("Low Tide/S01E02.mkv", .000_002);
        await home.Both();
        var rows = await home.Rows();
        Assert.Equal([.. asks.Append(hero).Append(stub).Order(StringComparer.Ordinal)], rows.Where(r => r.State is FileState.Unsure).Select(r => r.Path).Order(StringComparer.Ordinal));
        Assert.Equal([.. takes.Append(episode).Append(drawn).Order(StringComparer.Ordinal)], rows.Where(r => r.State is FileState.Held).Select(r => r.Path).Order(StringComparer.Ordinal));
        Assert.Equal(["m-104", "m-111", "m-118", "m-127", "m-9003", "s-201", "s-206"], await home.Data(db => db.Set<HeldTitle>().Select(t => t.TitleId).Order().ToListAsync()));

        // Each question comes with what movo thinks it is, and an answer settles it for good
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var unsure = await nora.Send("GET", "/api/library/unsure").Read<List<UnsureView>>();
        Assert.Equal("m-129", unsure.Single(u => u.File.Contains("Moth")).Guesses[0].Id);
        Assert.Equal("s-201", unsure.Single(u => u.File == stub).Guesses[0].Id);
        Assert.Equal("m-110", unsure.Single(u => u.File.Contains("Whatever")).Guesses[0].Id);
        await nora.Send("PUT", $"/api/library/unsure/{unsure.Single(u => u.File.Contains("Moth")).Id}", new UnsureAnswer("m-129")).Read<string>();
        await home.Look();
        await home.Restart();
        await home.Look();
        Assert.Equal("m-129", await home.TitleOf(asks[2]));
    }

    [Fact]
    public async Task A_film_that_was_still_being_copied_is_recognized_once_it_is_whole()
    {
        await using var home = await Home.Start();
        var film = home.Movie("Moth Season (2024)/Moth.Season.2024.1080p.mkv", .003);
        var episode = home.Episode("Low Tide/S01E01.mkv", .001);
        await home.Both();
        Assert.All(await home.Rows(), r => Assert.Equal(FileState.Unsure, r.State));
        Home.File(film, 5, DateTime.UtcNow);
        Home.File(episode, 1, DateTime.UtcNow);
        await home.Look();
        Assert.Equal(["m-129", "s-201"], (await home.Rows()).Select(r => r.TitleId));
        Assert.Equal("1x1", await home.EpisodesOf(episode));
    }

    [Fact]
    public async Task Looks_once_more_at_what_an_older_movo_took_too_easily()
    {
        await using var home = await Home.Start();
        await Word(home, "Legal", 9001, 12);
        await Word(home, "Bin", 9002, 40);
        var (legal, bin, real, said) = (home.Movie("site/Legal/intro.mp4", .03), home.Movie("Bin.mkv", 1.4), home.Movie("Salt Road (1978).mkv", 2), home.Movie("site/2061/loop.webm", .002));
        await home.Both();
        // As the older movo left it: all of them are titles, and somebody said so about one
        await home.Data(async db =>
        {
            foreach (var r in await db.Set<HeldRow>().ToListAsync()) (r.State, r.TitleId) = (FileState.Held, r.Path == legal ? "m-9001" : r.Path == bin ? "m-9002" : r.Path == said ? "m-106" : "m-127");
            await db.SaveChangesAsync();
            var set = (await db.Set<HeldRow>().SingleAsync(r => r.Path == said)).SetId;
            await db.Set<FileSet>().Where(s => s.Id != set).ExecuteDeleteAsync();
            await db.Set<FileSet>().Where(s => s.Id == set).ExecuteUpdateAsync(u => u.SetProperty(s => s.Said, true).SetProperty(s => s.TitleId, "m-106"));
            return await db.Settings.Where(s => s.Key == nameof(LibraryRules)).ExecuteDeleteAsync();
        });
        await home.Library.Count(["m-9001", "m-9002", "m-106"], default);
        Assert.Equal(4, await home.Data(db => db.Set<HeldTitle>().CountAsync()));

        await home.Restart();
        await home.Look();
        Assert.Equal([(bin, null), (real, "m-127"), (said, "m-106"), (legal, null)], (await home.Rows()).OrderBy(r => r.Path, StringComparer.Ordinal).Select(r => (r.Path, r.TitleId)));
        Assert.Equal(["m-106", "m-127"], await home.Data(db => db.Set<HeldTitle>().Select(t => t.TitleId).Order().ToListAsync()));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal(["m-9002", "m-9001"], (await nora.Send("GET", "/api/library/unsure").Read<List<UnsureView>>()).Select(u => u.Guesses.Single().Id));

        // Only once: what movo files by itself afterwards isn't doubted
        var filed = home.Movie("Bright Water (2016)/Bright Water (2016).mkv", .000_002);
        await home.Library.Add("m-112", [new(filed, 2000, Facts, [])], []);
        await home.Look();
        Assert.Equal("m-112", await home.TitleOf(filed));
    }
}
