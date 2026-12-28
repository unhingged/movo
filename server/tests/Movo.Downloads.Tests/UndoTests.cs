using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>"Undo" in the message after a press. For a few seconds everything can go back to how it was, and nothing that can't be undone happens before.</summary>
public sealed class UndoTests
{
    static async Task<string?> Late(HttpClient nora, params string[] ids) => (await nora.Send("POST", "/api/downloads/undo", new UndoPress(ids)).Problem()).Code;

    static async Task<string> Asks(Home home) => await home.Arrives("m-666277", "Past.Lives.2022.1080p", new() { ["Past.Lives.2022.1080p.mkv"] = FakeFilm.Matroska(20, ["fre"]) });

    [Fact]
    public async Task An_answer_can_be_taken_back_until_it_counts()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await Asks(home);
        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(true)).Read<Settled>();
        await home.Round();
        Assert.Single(home.InLibrary);
        Assert.Empty(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());
        // Nobody hears that it is ready while it can still go back
        Assert.Empty(home.Said.OfType<DownloadLanded>());

        await nora.Send("POST", "/api/downloads/undo", new UndoPress([id])).Read<string>();
        Assert.Empty(home.InLibrary);
        Assert.Equal(id, Assert.Single(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>()).Id);
        Assert.Equal("late", await Late(nora, id));

        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false)).Read<Settled>();
        await home.Settled();
        Assert.Single(home.Said.OfType<DownloadLanded>());
        Assert.Equal("late", await Late(nora, id));
        Assert.Single(home.InLibrary);
    }

    [Fact]
    public async Task Leaving_it_to_the_app_can_be_taken_back()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        home.Torrents.All["aa"] = new("aa", "Past.Lives.2023.1080p", 0, 1, 0, null, "waiting", "") { Category = "movo", Folder = "/downloads" };
        home.Torrents.Finish("aa", new() { ["Past.Lives.2023.1080p.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        await home.Round();
        await home.Round();
        var id = Assert.Single(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>()).Id;
        // The page offers to take it back, so it has to know what
        Assert.Equal([id], (await nora.Send("POST", $"/api/checks/{id}/leave").Read<Settled>()).Undo);
        await home.Round();
        Assert.Empty(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());
        await nora.Send("POST", "/api/downloads/undo", new UndoPress([id])).Read<string>();
        await home.Round();
        Assert.Equal(id, Assert.Single(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>()).Id);
        Assert.True(home.Torrents.All.ContainsKey("aa"));
    }

    [Fact]
    public async Task Corrected_tags_and_the_folder_go_back_together()
    {
        await using var home = await Home.Open(folders: (library, root) => library.All.Add(new("kids", Directory.CreateDirectory(Path.Combine(root, "Kids")).FullName, TitleKind.Movie, null, "kids")));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-346648", "Paddington.2.2017.1080p", new() { ["Paddington.2.2017.1080p.mkv"] = FakeFilm.Matroska(103, ["eng"]) });
        var before = (await home.Jobs())[0];
        await nora.Send("POST", $"/api/downloads/{id}/fix", new FixChange(null, ["1080p", "english"], null)).Read<Settled>();
        await home.Round();
        Assert.Equal(["Movies/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.InLibrary);
        await nora.Send("POST", "/api/downloads/undo", new UndoPress([id])).Read<string>();
        await home.Settled();
        Assert.Empty(home.InLibrary);
        Assert.Equal(["Kids/Paddington 2 (2017)/Paddington 2 (2017).mkv"], home.Files(Path.Combine(home.Root, "Kids")));
        var after = (await home.Jobs())[0];
        Assert.Equal(before.Tags, after.Tags);
        Assert.Equal((Stage.Landed, before.EndedAt), (after.Stage, after.EndedAt));

        // The rule counts again for the next copy, because the correction is gone too
        await home.Arrives("m-346648", "Paddington.2.2017.2160p", new() { ["Paddington.2.2017.2160p.mkv"] = FakeFilm.Matroska(103, ["eng"], width: 3840, height: 1600) }, request: "r2");
        Assert.Empty(home.InLibrary);
    }

    [Fact]
    public async Task Something_new_at_the_old_place_is_never_overwritten()
    {
        await using var home = await Home.Open(folders: (library, root) => library.All.Add(new("kids", Directory.CreateDirectory(Path.Combine(root, "Kids")).FullName, TitleKind.Movie, null, "kids")));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { ["Past.Lives.2023.1080p.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        await nora.Send("POST", $"/api/downloads/{id}/fix", new FixChange(null, null, "kids")).Read<Settled>();
        await home.Round();
        var old = Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv");
        Directory.CreateDirectory(Path.GetDirectoryName(old)!);
        await File.WriteAllTextAsync(old, "the owner's");
        Assert.Equal("half", await Late(nora, id));
        Assert.Equal("the owner's", await File.ReadAllTextAsync(old));
        Assert.Single(home.Files(Path.Combine(home.Root, "Kids")));
    }

    [Fact]
    public async Task The_next_press_settles_the_one_before()
    {
        await using var home = await Home.Open(folders: (library, root) => library.All.Add(new("kids", Directory.CreateDirectory(Path.Combine(root, "Kids")).FullName, TitleKind.Movie, null, "kids")));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await Asks(home);
        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false)).Read<Settled>();
        await home.Round();
        await nora.Send("POST", $"/api/downloads/{id}/fix", new FixChange(null, null, "kids")).Read<Settled>();
        await home.Round();
        Assert.Single(home.Files(Path.Combine(home.Root, "Kids")));
        Assert.Single(home.Said.OfType<DownloadLanded>());
        // Only the last one goes back
        await nora.Send("POST", "/api/downloads/undo", new UndoPress([id])).Read<string>();
        Assert.Single(home.InLibrary);
    }

    // ---------- One press with a change in it ----------

    static async Task<string> Now(HttpClient nora) => await (await nora.Send("GET", "/api/checks")).Content.ReadAsStringAsync();

    [Fact]
    public async Task Another_title_in_the_same_press_goes_back_with_it()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-438631", "Dune.1984.1080p", new() { ["Dune.1984.1080p.mkv"] = FakeFilm.Matroska(137, ["eng"]) });
        static string Said(Job j) => System.Text.Json.JsonSerializer.Serialize(new { j.Instead, j.Tags, j.Files, j.FolderId, j.Film, j.Doubt, j.Stage }, Json.Options);
        var (asked, was) = (await Now(nora), Said(await home.Job(id)));
        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false, new("m-841", null, null, null))).Read<Settled>();
        await home.Round();
        Assert.Equal(["Movies/Dune (1984)/Dune (1984).mkv"], home.InLibrary);
        await nora.Send("POST", "/api/downloads/undo", new UndoPress([id])).Read<string>();
        await home.Round();
        Assert.Empty(home.InLibrary);
        Assert.Equal(asked, await Now(nora));
        Assert.Equal(was, Said(await home.Job(id)));
        Assert.Empty(home.Said.OfType<DownloadFailed>());
        Assert.Empty(home.Library.Holdings.GetValueOrDefault("m-841")?.Files ?? []);
    }

    [Fact]
    public async Task The_other_film_and_the_other_folder_go_back_too()
    {
        await using var home = await Home.Open(folders: (library, root) =>
        {
            foreach (var f in new[] { "Kids", "Animation" }) Directory.CreateDirectory(Path.Combine(root, f));
            library.All.AddRange([new("kids", Path.Combine(root, "Kids"), TitleKind.Movie, null, "kids"), new("anim", Path.Combine(root, "Animation"), TitleKind.Movie, null, "animation")]);
        });
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Arrives("m-354912", "Coco.2017.1080p", new() { ["Coco.2017.1080p.mkv"] = FakeFilm.Matroska(105, ["eng"]) });
        var asked = await Now(nora);
        await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(true, new(null, null, "anim", null))).Read<Settled>();
        await home.Round();
        Assert.Equal(["Animation/Coco (2017)/Coco (2017).mkv"], home.Files(Path.Combine(home.Root, "Animation")));
        await nora.Send("POST", "/api/downloads/undo", new UndoPress([id])).Read<string>();
        Assert.Empty(home.Files(Path.Combine(home.Root, "Animation")));
        Assert.Equal(asked, await Now(nora));
        Assert.False((await nora.Send("GET", "/api/tags").Read<TagsView>()).UpperWins);

        var two = await home.Arrives("m-346648", "Paddington.Collection.1080p", new() { ["Paddington.2014.1080p.mkv"] = FakeFilm.Matroska(95, ["eng"], padding: 5000), ["Paddington.2.2017.1080p.mkv"] = FakeFilm.Matroska(103, ["eng"]) }, request: "r2");
        asked = await Now(nora);
        await nora.Send("POST", $"/api/checks/{two}/yes", new CheckAnswer(false, new(null, null, null, "Paddington.2014.1080p.mkv"))).Read<Settled>();
        await home.Round();
        Assert.EndsWith("Paddington.2014.1080p.mkv", Assert.Single((await home.Job(two)).Plan).From);
        await nora.Send("POST", "/api/downloads/undo", new UndoPress([two])).Read<string>();
        Assert.Equal(asked, await Now(nora));
    }

    [Fact]
    public async Task A_press_that_cant_be_done_changes_nothing()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await Asks(home);
        var asked = await Now(nora);
        foreach (var change in new CheckChange[] { new("m-0", null, null, null), new(null, null, null, "nothing.mkv") })
            await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false, change)).Problem();
        await home.Round();
        Assert.Equal(asked, await Now(nora));
        Assert.Empty(home.InLibrary);
    }

    [Fact]
    public async Task Looking_at_one_after_the_other_files_moves_and_removes_nothing()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await Asks(home);
        await home.Arrives("m-438631", "Dune.1984.1080p", new() { ["Dune.1984.1080p.mkv"] = FakeFilm.Matroska(137, ["eng"]) }, request: "r2");
        string[] Disk() => [.. new DirectoryInfo(home.Root).EnumerateFiles("*", SearchOption.AllDirectories).Where(f => !f.FullName.Contains("/data/")).Select(f => $"{f.FullName} {f.Length} {f.LastWriteTimeUtc:O}").Order(StringComparer.Ordinal)];
        var (disk, asked) = (Disk(), await Now(nora));

        // The newest leads, unless somebody comes for another one. A skipped one is only left out of the next look
        async Task<string[]> Look(string with) => [.. (await nora.Send("GET", $"/api/checks?{with}").Read<IReadOnlyList<CheckView>>()).Select(c => c.Id)];
        var all = await Look("");
        Assert.Equal(2, all.Length);
        var (second, first) = (all[0], all[1]);
        Assert.Equal([second], await Look("take=1"));
        Assert.Equal([first], await Look($"take=1&first={first}"));
        Assert.Equal([first], await Look($"take=1&without={second}"));
        Assert.Empty(await Look($"take=5&without={second}&without={first}"));
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Equal(disk, Disk());
        Assert.Equal(asked, await Now(nora));
        Assert.Empty(home.InLibrary);
        Assert.Equal(2, home.Torrents.All.Count);
        Assert.Empty(home.Said.OfType<DownloadFailed>());
    }

    [Fact]
    public async Task The_length_of_a_video_is_known_to_the_other_parts()
    {
        await using var home = await Home.Open();
        var file = Path.Combine(home.Root, "film.mkv");
        await File.WriteAllBytesAsync(file, FakeFilm.Matroska(95.6, ["eng"]));
        Assert.Equal(96, new Lengths().Minutes(file));
        await File.WriteAllTextAsync(file, "no film");
        Assert.Null(new Lengths().Minutes(file));
        Assert.Null(new Lengths().Minutes(Path.Combine(home.Root, "gone.mkv")));
    }
}
