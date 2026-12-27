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
}
