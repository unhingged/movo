using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>What movo asks about the files in the library: one question for files that belong together, one press for the answer, and everything goes back with Undo.</summary>
public class AskTests
{
    static Task<AsksView> Asks(HttpClient nora, string with = "take=30") => nora.Send("GET", $"/api/library/asks?{with}").Read<AsksView>();
    static async Task<AskView> Only(HttpClient nora) => Assert.Single((await Asks(nora)).Items);
    static Task<AskDone> Say(HttpClient nora, params FileAnswer[] all) => nora.Send("POST", "/api/library/asks/answers", new FileAnswers(all)).Read<AskDone>();
    static Task<string> Undo(HttpClient nora, AskDone done) => nora.Send("POST", $"/api/library/asks/undo/{done.Undo}").Read<string>();
    static Task<LeftView> Left(HttpClient nora) => nora.Send("GET", "/api/library/left").Read<LeftView>();
    static Task<AskDone> Again(HttpClient nora, string id) => nora.Send("DELETE", $"/api/library/left/{id}").Read<AskDone>();
    static FileAnswer Is(AskView q, string? title, string? was = null) => new(q.Sets, title, was);

    /// <summary>A film that says how long it runs. movo asks about a small one, because a name alone proves little.</summary>
    static string Film(Home home, string name, int minutes, double gb = .09)
    {
        var path = home.Movie(name, gb);
        home.Lengths.All[path] = minutes;
        return path;
    }

    /// <summary>What is on the disk, down to the last byte that counts.</summary>
    static List<string> Disk(Home home) => [.. new[] { home.Movies, home.Series }.SelectMany(f => new DirectoryInfo(f).EnumerateFileSystemInfos("*", SearchOption.AllDirectories)).Select(f => $"{f.FullName} {(f is FileInfo one ? one.Length : 0)} {f.LastWriteTimeUtc:O}").Order(StringComparer.Ordinal)];

    /// <summary>Everything movo knows about the files, the questions and the titles.</summary>
    static Task<List<string>> Known(Home home) => home.Data(async db => new[]
    {
        (await db.Set<HeldRow>().AsNoTracking().ToListAsync()).Select(r => $"file {r.Id} {r.Path} {r.SetId} {r.State} {r.TitleId} {string.Join(' ', r.Episodes)}"),
        (await db.Set<FileSet>().AsNoTracking().ToListAsync()).Select(s => $"set {s.Id} {s.Said} {s.TitleId} {s.Read} {string.Join(' ', s.Guesses)}"),
        (await db.Set<HeldTitle>().AsNoTracking().Where(t => t.GoneAt == null).ToListAsync()).Select(t => $"title {t.TitleId} {t.Size} {t.SeasonsHere} {t.SeasonsMissing} {t.EpisodesMissing}"),
        [System.Text.Json.JsonSerializer.Serialize((await new Settings(db).Get<LeftOut>()).Folders)],
    }.SelectMany(l => l).Order(StringComparer.Ordinal).ToList());

    // ---------- The question ----------

    [Fact]
    public async Task The_clear_ones_come_first_and_each_says_why_movo_asks()
    {
        await using var home = await Home.Start();
        home.Movie("the quiet harbor.mkv");
        home.Movie("Night Garden Of Nothing/holiday beach.mkv");
        Film(home, "2061.mkv", 109);
        home.Movie("Moth Season (2019).mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var all = await Asks(nora);
        Assert.Equal((4, 4), (all.Questions, all.Files));
        Assert.Equal(["Movies/2061.mkv", "Movies/Moth Season (2019).mkv", "Movies/the quiet harbor.mkv", "Movies/Night Garden Of Nothing/holiday beach.mkv"], all.Items.Select(q => q.File));
        Assert.Equal(["m-106", "m-129", null, null], all.Items.Select(q => q.Lead));
        Assert.Equal("The file gives no year.", all.Items[0].Why);
        Assert.Equal("The file says 2019, and this one is from 2024.", all.Items[1].Why);
        Assert.Equal("There are two films with this name, and the file gives no year.", all.Items[2].Why);
        Assert.Equal(["m-101", "m-102"], all.Items[2].Guesses.Select(g => g.Id).Order());
        Assert.StartsWith("movo knows nothing called \"", all.Items[3].Why);
        Assert.Empty(all.Items[3].Guesses);
    }

    [Fact]
    public async Task The_length_says_which_of_two_films_it_is()
    {
        await using var home = await Home.Start();
        Film(home, "the quiet harbor.mkv", 96);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var q = await Only(nora);
        Assert.Equal((96, "m-102", (string?)null), (q.Minutes, q.Same, q.Lead));
        // It says so, and leaves the answer to the person
        Assert.Null(await home.TitleOf(Path.Combine(home.Movies, "the quiet harbor.mkv")));
    }

    [Fact]
    public async Task A_clip_with_the_name_of_a_film_isnt_a_clear_one()
    {
        await using var home = await Home.Start();
        Film(home, "2061.mkv", 22);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var q = await Only(nora);
        Assert.Equal(("It runs 22 min, and the film 1 h 49 min.", "m-106", 22, 109), (q.Why, q.Lead, q.Minutes, q.Runs));
        Assert.Empty(await nora.Send("GET", "/api/library/asks/clear").Read<List<AskView>>());
    }

    [Fact]
    public async Task What_lies_next_to_it_is_shown_and_nothing_from_deeper_down()
    {
        await using var home = await Home.Start();
        Film(home, "2061.mkv", 109);
        home.Movie("Salt Road (1978).mkv");
        home.Movie("House of Stone (2020).mkv");
        home.Movie("Paper Lions (2015).mkv");
        home.Movie("Deeper/Bright Water (2016).mkv");
        await home.Both();
        var q = await Only(await home.App.SignIn("Nora", Role.Owner));
        Assert.Equal(["House of Stone (2020)", "Paper Lions (2015)"], q.Near);
        Assert.Equal((1, home.Movies), (q.NearMore, q.Folder));
    }

    [Fact]
    public async Task Files_that_belong_together_are_one_question_until_somebody_wants_them_one_by_one()
    {
        await using var home = await Home.Start();
        for (var i = 1; i <= 7; i++) home.Movie($"Clips/{(i > 4 ? "beach/" : "")}zzqx{i} vvkw.mkv", .2);
        home.Movie("2061.mkv", .05);
        home.Movie("2061/2061.avi", .05);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var all = await Asks(nora);
        Assert.Equal((2, 9), (all.Questions, all.Files));
        var clips = all.Items[1];
        Assert.Equal(("Clips", 7, "7 files in Clips, and movo knows none of their names."), (clips.Read, clips.Files, clips.Why));
        Assert.Equal((7, 7, 7), (clips.Sets.Count, clips.Inside.Count, clips.Leave!.Files));
        Assert.Equal(2, all.Items[0].Files);

        var apart = await Asks(nora, $"take=30&apart={clips.Together}");
        Assert.Equal(8, apart.Questions);
        // They stay apart while they are answered one after the other
        await Say(nora, Is(apart.Items[^1], null));
        Assert.Equal(7, (await Asks(nora, $"take=30&apart={clips.Together}")).Questions);
        Assert.Equal(2, (await Asks(nora)).Questions);

        var done = await Say(nora, Is(all.Items[0], "m-106"));
        Assert.Equal(2, done.Files);
        Assert.Equal(2, (await home.Rows()).Count(r => r.TitleId == "m-106"));
    }

    [Fact]
    public async Task Only_the_next_questions_are_sent_and_a_skipped_one_waits_at_the_end_of_the_page()
    {
        await using var home = await Home.Start();
        foreach (var n in new[] { "2061", "Amandine", "the quiet harbor" }) home.Movie($"{n}.mkv", .05);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var (disk, known) = (Disk(home), await Known(home));
        var first = await Asks(nora, "take=1");
        Assert.Equal((3, 1), (first.Questions, first.Items.Count));
        var last = (await Asks(nora)).Items[^1];
        Assert.Equal(last.Id, (await Asks(nora, $"take=1&first={last.Id}")).Items[0].Id);

        // Skipping is only leaving it out of the next look. Nothing is written, however often somebody does it
        var skipped = new List<string>();
        for (var i = 3; i > 0; i--)
        {
            var next = await Asks(nora, $"take=1&{string.Join('&', skipped.Select(s => $"without={s}"))}");
            Assert.Equal(i, next.Questions);
            skipped.Add(next.Items[0].Id);
        }

        Assert.Equal(0, (await Asks(nora, string.Join('&', skipped.Select(s => $"without={s}")))).Questions);
        await home.Look();
        Assert.Equal(disk, Disk(home));
        Assert.Equal(known, await Known(home));
        Assert.Equal(3, (await Asks(nora)).Questions);
    }

    // ---------- Answers and Undo ----------

    [Fact]
    public async Task One_press_answers_and_Undo_puts_everything_back()
    {
        await using var home = await Home.Start();
        var film = home.Movie("the quiet harbor.mkv");
        home.Episode("Low Tide/zzqx S01E01.mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var (disk, known) = (Disk(home), await Known(home));
        var q = (await Asks(nora)).Items.Single(i => i.Kind is TitleKind.Movie);

        var done = await Say(nora, Is(q, "m-102"));
        Assert.Equal((1, 0), (done.Files, done.Late));
        Assert.Equal("m-102", await home.TitleOf(film));
        Assert.NotNull(await home.Library.Of("m-102"));
        await home.Look();

        await Undo(nora, done);
        Assert.Equal(known, await Known(home));
        Assert.Equal(disk, Disk(home));
        Assert.Null(await home.Library.Of("m-102"));
        Assert.Equal(q.Id, (await Asks(nora)).Items.Single(i => i.Kind is TitleKind.Movie).Id);
        // Once is enough
        Assert.Equal("missing", (await nora.Send("POST", $"/api/library/asks/undo/{done.Undo}").Problem()).Code);
    }

    [Fact]
    public async Task A_film_with_another_year_isnt_a_clear_one()
    {
        await using var home = await Home.Start();
        Film(home, "Amandine (1999).mkv", 121);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var q = await Only(nora);
        Assert.Equal(("m-118", "The file says 1999, and this one is from 2001."), (q.Lead, q.Why));
        Assert.Empty(await nora.Send("GET", "/api/library/asks/clear").Read<List<AskView>>());
    }

    [Fact]
    public async Task Yes_to_all_the_clear_ones_goes_back_with_one_press_too()
    {
        await using var home = await Home.Start();
        Film(home, "2061.mkv", 109);
        Film(home, "Amandine.mkv", 121);
        Film(home, "the quiet harbor.mkv", 96);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var known = await Known(home);
        var clear = await nora.Send("GET", "/api/library/asks/clear").Read<List<AskView>>();
        Assert.Equal(["m-106", "m-118"], clear.Select(c => c.Lead));
        var done = await Say(nora, [.. clear.Select(c => Is(c, c.Lead))]);
        Assert.Equal(clear.Count, done.Files);
        Assert.Equal(1, (await Asks(nora)).Questions);
        await Undo(nora, done);
        Assert.Equal(known, await Known(home));
    }

    [Fact]
    public async Task Undo_leaves_alone_what_somebody_changed_since_then()
    {
        await using var home = await Home.Start();
        var film = home.Movie("the quiet harbor.mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var q = await Only(nora);
        var first = await Say(nora, Is(q, "m-101"));
        var second = await Say(nora, Is(q, "m-102", was: "m-101"));
        await Undo(nora, first);
        Assert.Equal("m-102", await home.TitleOf(film));
        await Undo(nora, second);
        Assert.Equal("m-101", await home.TitleOf(film));
    }

    [Fact]
    public async Task Two_people_answer_the_same_question_and_the_second_one_hears_it()
    {
        await using var home = await Home.Start();
        var film = home.Movie("the quiet harbor.mkv");
        home.Movie("2061.mkv", .05);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var all = (await Asks(nora)).Items;
        var harbor = all.Single(q => q.Lead is null);
        await Say(nora, Is(harbor, "m-101"));
        Assert.Equal("answered", (await nora.Send("POST", "/api/library/asks/answers", new FileAnswers([Is(harbor, "m-102")])).Problem()).Code);
        // Among several answers the late one is counted, and the others go through
        var both = await Say(nora, Is(harbor, "m-102"), Is(all.Single(q => q != harbor), "m-106"));
        Assert.Equal((1, 1), (both.Files, both.Late));
        Assert.Equal("m-101", await home.TitleOf(film));
    }

    [Fact]
    public async Task An_answer_of_the_wrong_kind_changes_nothing()
    {
        await using var home = await Home.Start();
        home.Movie("the quiet harbor.mkv");
        home.Movie("2061.mkv", .05);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var (all, known) = ((await Asks(nora)).Items, await Known(home));
        Assert.Equal("kind", (await nora.Send("POST", "/api/library/asks/answers", new FileAnswers([Is(all[0], "m-106"), Is(all[1], "s-201")])).Problem()).Code);
        Assert.Equal("many", (await nora.Send("POST", "/api/library/asks/answers", new FileAnswers([])).Problem()).Code);
        Assert.Equal(known, await Known(home));
    }

    [Fact]
    public async Task A_wrong_title_is_corrected_later_and_that_goes_back_too()
    {
        await using var home = await Home.Start();
        var film = home.Movie("Glass Orchard (2023)/Glass Orchard (2023).mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var (disk, known) = (Disk(home), await Known(home));
        Assert.Equal(0, (await Asks(nora)).Questions);
        var q = Assert.Single(await nora.Send("GET", "/api/library/asks/of/m-103").Read<List<AskView>>());
        Assert.Equal(("m-103", "Glass Orchard", 2023), (q.Was, q.Read, q.Year));
        var done = await Say(nora, Is(q, "m-104", was: "m-103"));
        Assert.Equal("m-104", await home.TitleOf(film));
        Assert.Null(await home.Library.Of("m-103"));
        // It also stays when movo looks again
        await home.Look();
        Assert.Equal("m-104", await home.TitleOf(film));
        await Undo(nora, done);
        Assert.Equal(known, await Known(home));
        Assert.Equal(disk, Disk(home));
    }

    // ---------- Left out ----------

    [Fact]
    public async Task A_folder_that_is_left_out_stays_out_with_everything_that_comes_later()
    {
        await using var home = await Home.Start();
        for (var i = 1; i <= 3; i++) home.Movie($"Clips/zzqx{i} vvkw.mkv", .2);
        var film = home.Movie("Salt Road (1978)/Salt Road (1978).mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var (disk, known) = (Disk(home), await Known(home));
        var clips = await Only(nora);
        var done = await nora.Send("POST", "/api/library/asks/leave", new AskLeave(clips.Leave!.Path)).Read<AskDone>();
        Assert.Equal(3, done.Files);
        Assert.Equal(0, (await Asks(nora)).Questions);

        // New ones, also one that movo would have taken without a question. A folder with the same beginning isn't in there
        home.Movie("Clips/zzqx9 vvkw.mkv", .2);
        home.Movie("Clips/deeper/Paper Lions (2015).mkv");
        home.Movie("Clips 2/zzqx5 vvkw.mkv", .2);
        await home.Look();
        var other = await Only(nora);
        Assert.Equal("Clips 2", other.Read);
        Assert.Equal(5, (await home.Rows()).Count(r => r.State == FileState.Out));
        Assert.Equal("m-127", await home.TitleOf(film));
        var left = Assert.Single((await Left(nora)).Folders);
        Assert.Equal((clips.Leave.Path, 5), (left.Path, left.Files));
        await home.Restart();
        await home.Look();
        nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal(1, (await Asks(nora)).Questions);

        // "Ask again" in Settings: what movo knew is asked at once, and what came since then is looked up
        var again = await Again(nora, left.Id);
        Assert.Equal(5, again.Files);
        await home.Look();
        Assert.Equal("m-110", await home.TitleOf(Path.Combine(home.Movies, "Clips/deeper/Paper Lions (2015).mkv")));
        Assert.Empty((await Left(nora)).Folders);
        Assert.Equal(2, (await Asks(nora)).Questions);

        foreach (var file in new[] { "Clips/zzqx9 vvkw.mkv", "Clips/deeper/Paper Lions (2015).mkv", "Clips 2/zzqx5 vvkw.mkv" }) File.Delete(Path.Combine(home.Movies, file));
        Directory.Delete(Path.Combine(home.Movies, "Clips/deeper"));
        Directory.Delete(Path.Combine(home.Movies, "Clips 2"));
        await home.Look();
        Assert.Equal(disk.Where(l => !l.Contains("/Clips ")), Disk(home).Where(l => !l.Contains("/Clips ")));
        Assert.Equal(known.Where(l => !l.StartsWith("set ", StringComparison.Ordinal)), (await Known(home)).Where(l => !l.StartsWith("set ", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task Leaving_a_folder_out_goes_back_with_Undo()
    {
        await using var home = await Home.Start();
        for (var i = 1; i <= 3; i++) home.Movie($"Clips/zzqx{i} vvkw.mkv", .2);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var known = await Known(home);
        var done = await nora.Send("POST", "/api/library/asks/leave", new AskLeave((await Only(nora)).Leave!.Path)).Read<AskDone>();
        await home.Look();
        await Undo(nora, done);
        Assert.Equal(known, await Known(home));

        // And asking again goes back as well
        done = await nora.Send("POST", "/api/library/asks/leave", new AskLeave((await Only(nora)).Leave!.Path)).Read<AskDone>();
        var again = await Again(nora, Assert.Single((await Left(nora)).Folders).Id);
        Assert.Equal(1, (await Asks(nora)).Questions);
        await Undo(nora, again);
        Assert.Equal(0, (await Asks(nora)).Questions);
        Assert.Single((await Left(nora)).Folders);
    }

    [Fact]
    public async Task A_folder_with_something_from_the_library_cant_be_left_out_and_neither_can_one_from_elsewhere()
    {
        await using var home = await Home.Start();
        var film = home.Movie("Mixed/Salt Road (1978).mkv");
        home.Movie("Mixed/zzqx vvkw.mkv", .2);
        home.Movie("Mixed/Clips/zzqx1 vvkw.mkv", .2);
        home.Movie("Mixed/Clips/zzqx2 vvkw.mkv", .2);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        // The offer is the largest folder that has nothing of the library in it
        var all = (await Asks(nora)).Items;
        Assert.Equal(Path.Combine(home.Movies, "Mixed/Clips"), all.Single(q => q.Files == 2).Leave!.Path);
        Assert.Null(all.Single(q => q.Files == 1).Leave);
        async Task<string?> Refused(string path) => (await nora.Send("POST", "/api/library/asks/leave", new AskLeave(path)).Problem()).Code;
        Assert.Equal("held", await Refused(Path.Combine(home.Movies, "Mixed")));
        foreach (var path in new[] { home.Movies, "/", "", "Mixed", $"{home.Movies}/../../etc", $"{home.Movies}2/Clips" }) Assert.Equal("folder", await Refused(path));
        Assert.Equal("m-127", await home.TitleOf(film));
        Assert.Empty((await Left(nora)).Folders);
    }

    [Fact]
    public async Task One_file_is_left_out_and_asked_about_again()
    {
        await using var home = await Home.Start();
        home.Movie("the quiet harbor.mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var (q, known) = (await Only(nora), await Known(home));
        await Say(nora, Is(q, null));
        await home.Look();
        Assert.Equal(0, (await Asks(nora)).Questions);
        var left = await Left(nora);
        Assert.Equal(q.Id, Assert.Single(left.Files).Id);
        var again = await Again(nora, q.Id);
        Assert.Equal(known, await Known(home));
        await Undo(nora, again);
        Assert.Equal(0, (await Asks(nora)).Questions);
        Assert.Single((await Left(nora)).Files);
        Assert.Equal("missing", (await nora.Send("DELETE", "/api/library/left/nothing").Problem()).Code);
    }

    [Fact]
    public async Task What_somebody_said_before_wins_over_a_folder_that_is_left_out()
    {
        await using var home = await Home.Start();
        var one = home.Movie("Clips/zzqx1 vvkw.mkv", .2);
        home.Movie("Clips/zzqx2 vvkw.mkv", .2);
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("POST", "/api/library/asks/leave", new AskLeave(Path.Combine(home.Movies, "Clips"))).Read<AskDone>();
        // A file in there that belongs to a title after all
        var set = (await home.Rows()).Single(r => r.Path == one).SetId;
        await nora.Send("PUT", $"/api/library/unsure/{set}", new UnsureAnswer("m-112")).Read<string>();
        await home.Data(db => db.Set<HeldRow>().ExecuteDeleteAsync());
        await home.Look();
        Assert.Equal("m-112", await home.TitleOf(one));
        Assert.Equal(0, (await Asks(nora)).Questions);
    }

    // ---------- Many ----------

    [Fact]
    public async Task Five_thousand_questions_dont_slow_it_down()
    {
        await using var home = await Home.Start();
        await home.Both();
        var folder = await home.Data(db => db.Set<Folder>().AsNoTracking().SingleAsync(f => f.Path == home.Movies));
        var facts = System.Text.Json.JsonSerializer.Serialize(Sets.Nothing, Json.Options);
        await home.Data(async db =>
        {
            await db.Database.ExecuteSqlAsync($"INSERT INTO CatalogueFiles (FolderId, Path, SetId, Size, ChangedAt, AddedAt, State, TitleId, Facts, Episodes, Subtitles) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 5000) SELECT {folder.Id}, {folder.Path} || '/dir' || (i % 97) || '/name' || i || '.mkv', 'ask' || i, 1000000000 + i, 1700000000000 + i, 1700000000000 + i, 'Unsure', NULL, {facts}, '[]', '[]' FROM n");
            await db.Database.ExecuteSqlAsync($"INSERT INTO CatalogueSets (Id, FolderId, Guesses, Read, Said, TitleId) SELECT SetId, FolderId, CASE WHEN Id % 2 THEN '[\"m-700' || Id || '\"]' ELSE '[\"m-700' || Id || '\",\"m-700' || (Id - 1) || '\"]' END, 'Name ' || SetId, 0, NULL FROM CatalogueFiles WHERE SetId LIKE 'ask%'");
            return await db.Database.ExecuteSqlAsync($"INSERT INTO CatalogueKnown (Id, Kind, Name, Year, Overview, Rating, Genres, Poster, Backdrop, At) SELECT 'm-700' || Id, 'Movie', 'Name ' || SetId, 2020, '', NULL, '[]', '/p.png', NULL, 1790000000000 FROM CatalogueFiles WHERE SetId LIKE 'ask%'");
        });
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await Asks(nora, "take=6");
        var before = home.Questions.Count;
        var all = await Asks(nora, "take=6");
        Assert.Equal((5000, 5000, 6), (all.Questions, all.Files, all.Items.Count));
        Assert.True(home.Questions.Count - before < 60, $"It asked the database {home.Questions.Count - before} times.");
        var took = await Quickest.Of(TimeSpan.FromSeconds(1), () => Asks(nora, "take=6"));
        Assert.True(took < TimeSpan.FromSeconds(1), $"It took {took.TotalMilliseconds} ms.");
        Assert.True((await nora.Send("GET", "/api/library/asks/clear").Read<List<AskView>>()).Count <= 200);
        took = await Quickest.Of(TimeSpan.FromSeconds(5), () => nora.Send("GET", "/api/library/asks/clear").Read<List<AskView>>());
        Assert.True(took < TimeSpan.FromSeconds(5), $"The clear ones took {took.TotalMilliseconds} ms.");
    }
}
