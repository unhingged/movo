using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>"Folder and tags" on the page of a title: files that movo may never have seen before go to another folder. Nothing may be lost, whatever happens.</summary>
public sealed class MoveTests
{
    const string Id = "m-354912", Show = "s-95480";

    static async Task<Home> Open()
    {
        var home = await Home.Open(folders: (library, root) =>
        {
            foreach (var (id, kind) in new[] { ("Kids", TitleKind.Movie), ("Late", TitleKind.Series) }) library.All.Add(new(id, Directory.CreateDirectory(Path.Combine(root, id)).FullName, kind, null, id == "Kids" ? "kids" : "documentary"));
        });
        return home;
    }

    /// <summary>A title the owner put there themselves. What a file says is its own name.</summary>
    static async Task Has(Home home, string id, params string[] files)
    {
        var held = new List<HeldFile>();
        foreach (var f in files)
        {
            var path = Path.Combine(home.Root, f);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllTextAsync(path, f);
            if (f.EndsWith(".mkv", StringComparison.Ordinal)) held.Add(new(path, f.Length, new Names().Read(Path.GetFileName(f)), new Names().Read(Path.GetFileNameWithoutExtension(f)) is { Seasons: [var s], Episodes: var e } ? [.. e.Select(n => new EpisodeRef(s, n))] : []));
        }

        await home.Library.Add(id, held, []);
    }

    static string[] All(Home home) => [.. new[] { "Movies", "Series", "Kids", "Late" }.SelectMany(f => home.Files(Path.Combine(home.Root, f)))];
    static string Says(Home home, string path) => File.ReadAllText(Path.Combine(home.Root, path));
    static Task<string?> To(Home home, string id, string folder) => home.With<Desk, string?>(d => d.Fix(id, new(null, null, folder), default));

    [Theory, InlineData(false), InlineData(true)]
    public async Task Everything_of_the_title_moves_and_nothing_else(bool apart)
    {
        await using var home = await Open();
        await Has(home, Id, "Movies/Coco (2017)/Coco (2017).mkv", "Movies/Coco (2017)/Coco (2017).hu.srt", "Movies/Coco (2017)/poster.jpg", "Movies/Coco (2017)/tax return.pdf");
        await Has(home, "m-438631", "Movies/Dune (2021)/Dune (2021).mkv");
        if (apart) Disk.OtherDisk.Value = Path.Combine(home.Root, "Kids");
        await To(home, Id, "Kids");
        await home.Round();
        Assert.Equal(["Movies/Coco (2017)/tax return.pdf", "Movies/Dune (2021)/Dune (2021).mkv", "Kids/Coco (2017)/Coco (2017).hu.srt", "Kids/Coco (2017)/Coco (2017).mkv", "Kids/Coco (2017)/poster.jpg"], All(home));
        Assert.Equal("Movies/Coco (2017)/Coco (2017).mkv", Says(home, "Kids/Coco (2017)/Coco (2017).mkv"));
        Assert.Equal(Path.Combine(home.Root, "Kids/Coco (2017)/Coco (2017).mkv"), Assert.Single(home.Library.Holdings[Id].Files).Path);
        // It is still the owner's file, so movo never takes it away for a better one
        Assert.Empty(await home.With<Db, List<Filed>>(db => Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(db.Set<Filed>())));
    }

    [Fact]
    public async Task Films_without_a_folder_of_their_own_take_only_what_is_called_like_them()
    {
        await using var home = await Open();
        await Has(home, Id, "Movies/Coco.mkv", "Movies/Coco.hu.srt", "Movies/Coco-poster.jpg", "Movies/Coco Before Chanel.mkv", "Movies/Coco Before Chanel.srt", "Movies/notes.nfo");
        home.Library.Holdings[Id] = home.Library.Holdings[Id] with { Files = [.. home.Library.Holdings[Id].Files.Where(f => f.Path.EndsWith("Coco.mkv", StringComparison.Ordinal))] };
        await To(home, Id, "Kids");
        await home.Round();
        Assert.Equal(["Movies/Coco Before Chanel.mkv", "Movies/Coco Before Chanel.srt", "Movies/notes.nfo", "Kids/Coco (2017)/Coco-poster.jpg", "Kids/Coco (2017)/Coco.hu.srt", "Kids/Coco (2017)/Coco.mkv"], All(home));
    }

    [Fact]
    public async Task What_is_there_already_is_never_overwritten()
    {
        await using var home = await Open();
        await Has(home, Id, "Movies/Coco (2017)/Coco (2017).mkv");
        Directory.CreateDirectory(Path.Combine(home.Root, "Kids", "Coco (2017)"));
        await File.WriteAllTextAsync(Path.Combine(home.Root, "Kids", "Coco (2017)", "Coco (2017).mkv"), "the owner's");
        Assert.Equal("there", (await Assert.ThrowsAsync<Problem>(() => To(home, Id, "Kids"))).Code);
        Assert.Equal("the owner's", Says(home, "Kids/Coco (2017)/Coco (2017).mkv"));

        // It comes between the press and the move
        File.Delete(Path.Combine(home.Root, "Kids", "Coco (2017)", "Coco (2017).mkv"));
        await To(home, Id, "Kids");
        Directory.CreateDirectory(Path.Combine(home.Root, "Kids", "Coco (2017)"));
        await File.WriteAllTextAsync(Path.Combine(home.Root, "Kids", "Coco (2017)", "Coco (2017).mkv"), "the owner's");
        await home.Round();
        Assert.Equal("the owner's", Says(home, "Kids/Coco (2017)/Coco (2017).mkv"));
        Assert.Equal("Movies/Coco (2017)/Coco (2017).mkv", Says(home, "Movies/Coco (2017)/Coco (2017).mkv"));
        Assert.Contains("Nothing was moved", (await home.Jobs())[0].Stayed);
    }

    [Theory, InlineData("folder"), InlineData("file")]
    public async Task What_is_reached_through_a_link_stays(string way)
    {
        await using var home = await Open();
        await Has(home, Id, "far/Coco (2017)/Coco (2017).mkv");
        var link = Path.Combine(home.Movies, "Coco (2017)");
        if (way == "folder") Directory.CreateSymbolicLink(link, Path.Combine(home.Root, "far", "Coco (2017)"));
        else File.CreateSymbolicLink(Path.Combine(Directory.CreateDirectory(link).FullName, "Coco (2017).mkv"), Path.Combine(home.Root, "far", "Coco (2017)", "Coco (2017).mkv"));
        home.Library.Holdings[Id] = new(Id, [home.Library.Holdings[Id].Files[0] with { Path = Path.Combine(link, "Coco (2017).mkv") }]);
        Assert.Equal("linked", (await Assert.ThrowsAsync<Problem>(() => To(home, Id, "Kids"))).Code);
        Assert.True(File.Exists(Path.Combine(home.Root, "far", "Coco (2017)", "Coco (2017).mkv")));
        Assert.Empty(home.Files(Path.Combine(home.Root, "Kids")));
    }

    [Fact]
    public async Task When_one_of_several_files_cannot_go_the_page_says_which_are_where()
    {
        if (OperatingSystem.IsWindows()) return;
        await using var home = await Open();
        await Has(home, Show, [.. Enumerable.Range(1, 3).Select(n => $"Series/Slow Horses/Season 01/Slow.Horses.S01E0{n}.mkv")]);
        var second = Path.Combine(home.Series, "Slow Horses", "Season 01", "Slow.Horses.S01E02.mkv");
        // It has to be copied to another disk, and movo may not read this one
        Disk.OtherDisk.Value = Path.Combine(home.Root, "Late");
        File.SetUnixFileMode(second, UnixFileMode.None);
        var id = await To(home, Show, "Late");
        await home.Round();
        File.SetUnixFileMode(second, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        Assert.Equal(["Series/Slow Horses/Season 01/Slow.Horses.S01E02.mkv", "Late/Slow Horses/Season 01/Slow.Horses.S01E01.mkv", "Late/Slow Horses/Season 01/Slow.Horses.S01E03.mkv"], All(home));
        Assert.Equal(All(home).Order(), home.Library.Holdings[Show].Files.Select(f => Path.GetRelativePath(home.Root, f.Path)).Order());
        var said = (await home.Job(id!)).Stayed!;
        Assert.Contains("2 of 3 files are in", said);
        Assert.Contains("Slow.Horses.S01E02.mkv stayed in", said);
    }

    [Fact]
    public async Task What_a_download_app_shares_right_there_stays()
    {
        await using var home = await Open();
        await Has(home, Id, "Movies/Coco (2017)/Coco (2017).mkv");
        await home.Set<SavedApps>(a => a.All[0] = a.All[0] with { Theirs = "/media", Ours = home.Root });
        home.Torrents.All["x"] = new("x", "Coco (2017)", 1, 1, 0, null, "done", "") { Category = "films", Folder = "/media/Movies" };
        Assert.Equal("shared", (await Assert.ThrowsAsync<Problem>(() => To(home, Id, "Kids"))).Code);
        home.Torrents.Away = true;
        Assert.Equal("client", (await Assert.ThrowsAsync<Problem>(() => To(home, Id, "Kids"))).Code);
        Assert.Equal(["Movies/Coco (2017)/Coco (2017).mkv"], All(home));
    }

    [Fact]
    public async Task A_download_that_is_still_shared_keeps_its_own_file()
    {
        await using var home = await Open();
        await home.Arrives(Id, "Coco.2017.1080p", new() { ["Coco.2017.1080p.mkv"] = FakeFilm.Matroska(105, ["eng"]) }, new(2, null), folder: "movies");
        Assert.Equal(["Movies/Coco (2017)/Coco (2017).mkv"], All(home));
        await To(home, Id, "Kids");
        await home.Round();
        Assert.Equal(["Kids/Coco (2017)/Coco (2017).mkv"], All(home));
        Assert.True(Disk.SameFile(Path.Combine(home.Finished, "Coco.2017.1080p.mkv"), Path.Combine(home.Root, "Kids/Coco (2017)/Coco (2017).mkv")));
        Assert.Equal("done", Assert.Single(home.Torrents.All.Values).State);
        Assert.DoesNotContain(home.Torrents.Did, d => d.StartsWith("remove", StringComparison.Ordinal) || d.StartsWith("pause", StringComparison.Ordinal));
    }

    /// <summary>What the page of a title says under "Folder and tags".</summary>
    [Fact]
    public async Task Languages_are_a_tag_of_what_movo_filed_and_of_what_somebody_said()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Task<FixView> Now(params string[] tags) => nora.Send("POST", $"/api/downloads/{Id}/fix/preview", new FixChange(null, tags.Length > 0 ? tags : null, null)).Read<FixView>();

        // It was there before movo. The page shows its sound further up
        await Has(home, Id, "Movies/Coco (2017)/Coco (2017) 1080p.mkv");
        var there = home.Library.Holdings[Id];
        home.Library.Holdings[Id] = there with { Files = [there.Files[0] with { Facts = there.Files[0].Facts with { Languages = ["English", "German", "Hungarian"] } }] };
        var view = await Now();
        Assert.Equal(("Movie, Kids, Animation, 1080p", false), (view.Says, view.Changed));
        Assert.Equal(["Kids", "Animation", "Hungarian", "1080p"], view.Tags.Where(t => t.On).Select(t => t.Name));

        // The switches come back without the languages, and that alone is no change
        Assert.False((await Now([.. view.Tags.Where(t => t.On).Select(t => t.Tag)])).Changed);
        await nora.Send("POST", $"/api/downloads/{Id}/fix", new FixChange(null, ["animation", "hungarian", "1080p"], "movies")).Read<Settled>();
        Assert.Equal("Movie, Animation, 1080p", (await Now()).Says);

        // This one movo filed
        await home.Arrives("m-438631", "Dune.2021.1080p.Hungarian.English", new() { ["Dune.2021.1080p.mkv"] = FakeFilm.Matroska(155, ["eng", "hun"]) }, request: "r2");
        Assert.Equal("Movie, 1080p, English, Hungarian", (await nora.Send("POST", "/api/downloads/m-438631/fix/preview", new FixChange(null, null, null)).Read<FixView>()).Says);
    }

    /// <summary>Its page only looks, so it shows the tags. Whoever wants to change something hears why that can't be.</summary>
    [Fact]
    public async Task A_title_in_a_folder_movo_may_not_write_to_still_shows_its_tags()
    {
        if (OperatingSystem.IsWindows()) return;
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Arrives("m-438631", "Dune.2021.1080p.Hungarian.English", new() { ["Dune.2021.1080p.mkv"] = FakeFilm.Matroska(155, ["eng", "hun"]) }, request: "r2");
        Task<HttpResponseMessage> Look(FixChange change) => nora.Send("POST", "/api/downloads/m-438631/fix/preview", change);
        var before = await Look(new(null, null, null)).Read<FixView>();
        var movies = before.Folders.First(f => f.Tag is null).Path;
        var mode = File.GetUnixFileMode(movies);
        File.SetUnixFileMode(movies, UnixFileMode.UserRead | UnixFileMode.UserExecute);
        try
        {
            var locked = await Look(new(null, null, null)).Read<FixView>();
            Assert.Equal((before.Says, before.Path, false, false, false), (locked.Says, locked.Path, locked.Moves, locked.Changed, locked.Busy));
            Assert.Equal(before.Tags, locked.Tags);
            Assert.Equal(422, (int)(await Look(new(null, null, "movies"))).StatusCode);
        }
        finally { File.SetUnixFileMode(movies, mode); }
    }

    /// <summary>The page of a series is open while movo adds an episode to it.</summary>
    [Fact]
    public async Task While_movo_works_on_a_title_its_page_says_so_and_nothing_can_be_changed()
    {
        await using var home = await Open();
        await Has(home, Show, "Series/Slow Horses (2022)/Season 01/Slow Horses - S01E01 1080p.mkv");
        var (during, late) = (new List<FixView>(), new List<string>());
        Task<FixView> Ask(string id, string? folder = null) => home.With<Screens, FixView>(s => s.Fix(id, new(null, null, folder), default));
        home.Between.Cut = step =>
        {
            if (step is not ("place 0" or "library told")) return;
            var row = home.Jobs().GetAwaiter().GetResult().Single().Id;
            during.AddRange([Ask(Show).GetAwaiter().GetResult(), Ask(Show, "Late").GetAwaiter().GetResult(), Ask(row).GetAwaiter().GetResult()]);
            try { To(home, Show, "Late").GetAwaiter().GetResult(); } catch (Problem p) { late.Add(p.Code); }
        };
        await home.Arrives(Show, "Slow.Horses.S01E02.1080p", new() { ["Slow.Horses.S01E02.1080p.mkv"] = FakeFilm.Matroska(50, ["eng"]) }, episodes: [new(1, 2)]);

        Assert.Equal(6, during.Count);
        Assert.All(during, v => Assert.Equal((true, false, false, Path.Combine(home.Series, "Slow Horses (2022)")), (v.Busy, v.Moves, v.Changed, v.Path)));
        // The new episode is one movo filed, so its language counts once it is there
        Assert.Equal([.. Enumerable.Repeat("Series, 1080p", 3), .. Enumerable.Repeat("Series, 1080p, English", 3)], during.Select(v => v.Says));
        Assert.Equal(["late", "late"], late);
        Assert.Equal(2, home.Files(home.Series).Count());

        home.Between.Cut = null;
        Assert.Equal((false, true), await Ask(Show, "Late") is var after ? (after.Busy, after.Moves) : default);
    }

    [Theory, InlineData(false), InlineData(true)]
    public async Task What_others_put_next_to_a_download_goes_along(bool apart)
    {
        await using var home = await Open();
        await home.Arrives(Id, "Coco.2017.1080p", new() { ["Coco.2017.1080p.mkv"] = FakeFilm.Matroska(105, ["eng"]) }, new(2, null), folder: "movies");
        // Jellyfin's picture, and subtitles from somewhere else
        await Has(home, Id, "Movies/Coco (2017)/poster.jpg", "Movies/Coco (2017)/Coco (2017).hu.srt", "Movies/Coco (2017)/tax return.pdf");
        if (apart) Disk.OtherDisk.Value = Path.Combine(home.Root, "Kids");
        await To(home, Id, "Kids");
        await home.Round();
        Assert.Equal(["Movies/Coco (2017)/tax return.pdf", "Kids/Coco (2017)/Coco (2017).hu.srt", "Kids/Coco (2017)/Coco (2017).mkv", "Kids/Coco (2017)/poster.jpg"], All(home));
        Assert.Single(await home.Jobs());
        // Only the film is movo's own
        Assert.Equal(Path.Combine(home.Root, "Kids/Coco (2017)/Coco (2017).mkv"), Assert.Single(await home.With<Db, List<Filed>>(db => Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(db.Set<Filed>()))).Path);

        // And it was another film all along
        Disk.OtherDisk.Value = null;
        await home.With<Desk, string?>(d => d.Fix(Id, new("m-438631", null, "movies"), default));
        await home.Round();
        Assert.Equal(["Movies/Coco (2017)/tax return.pdf", "Movies/Dune (2021)/Dune (2021).hu.srt", "Movies/Dune (2021)/Dune (2021).mkv", "Kids/Coco (2017)/poster.jpg"], All(home));
    }

    [Fact]
    public async Task A_copied_disc_moves_in_one_piece_or_not_at_all()
    {
        await using var home = await Open();
        await Has(home, Id, "Movies/Coco/BDMV/STREAM/00001.m2ts", "Movies/Coco/BDMV/index.bdmv", "Movies/Coco/CERTIFICATE/id.bdmv");
        home.Library.Holdings[Id] = new(Id, [new(Path.Combine(home.Movies, "Coco", "BDMV"), 90, new Names().Read("Coco"), [])]);
        Disk.OtherDisk.Value = Path.Combine(home.Root, "Kids");
        await To(home, Id, "Kids");
        await home.Round();
        Assert.Equal(3, home.InLibrary.Count());
        Assert.Contains("copied disc", (await home.Jobs())[0].Stayed);

        Disk.OtherDisk.Value = null;
        await To(home, Id, "Kids");
        await home.Round();
        Assert.Equal(["Kids/Coco/BDMV/STREAM/00001.m2ts", "Kids/Coco/BDMV/index.bdmv", "Kids/Coco/CERTIFICATE/id.bdmv"], All(home));
        Assert.Equal(Path.Combine(home.Root, "Kids", "Coco", "BDMV"), Assert.Single(home.Library.Holdings[Id].Files).Path);
    }

    [Fact]
    public async Task Two_people_press_at_the_same_moment()
    {
        await using var home = await Open();
        await Has(home, Id, "Movies/Coco (2017)/Coco (2017).mkv", "Movies/Coco (2017)/Coco (2017).hu.srt");
        var said = await Task.WhenAll(Enumerable.Range(0, 5).Select(async _ => { try { await To(home, Id, "Kids"); return "moved"; } catch (Problem p) { return p.Code; } }));
        await home.Round();
        Assert.Contains("moved", said);
        Assert.Equal(["Kids/Coco (2017)/Coco (2017).hu.srt", "Kids/Coco (2017)/Coco (2017).mkv"], All(home));
    }

    [Fact]
    public async Task It_turns_out_to_be_another_title()
    {
        await using var home = await Open();
        await Has(home, "m-841", "Movies/Dune (1984)/Dune.mkv", "Movies/Dune (1984)/Dune.en.srt");
        await Has(home, "m-116149", "Movies/Paddington (2014)/Paddington.mkv");
        Assert.Equal("here", (await Assert.ThrowsAsync<Problem>(() => home.With<Desk, string?>(d => d.Fix("m-841", new("m-116149", null, null), default)))).Code);
        await home.With<Desk, string?>(d => d.Fix("m-841", new("m-438631", null, null), default));
        await home.Round();
        Assert.Equal(["Movies/Dune (2021)/Dune (2021).en.srt", "Movies/Dune (2021)/Dune (2021).mkv", "Movies/Paddington (2014)/Paddington.mkv"], All(home));
        Assert.Empty(home.Library.Holdings["m-841"].Files);
        Assert.Equal("Movies/Dune (1984)/Dune.mkv", Says(home, "Movies/Dune (2021)/Dune (2021).mkv"));
    }

    [Fact]
    public async Task Only_tags_change_and_nothing_moves()
    {
        await using var home = await Open();
        await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { ["Past.Lives.2023.1080p.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        var job = (await home.Jobs())[0];
        Assert.Null(await home.With<Desk, string?>(d => d.Fix("m-666277", new(null, ["1080p", "english", "favourite"], null), default)));
        var now = (await home.Jobs())[0];
        Assert.Contains("favourite", now.Tags);
        Assert.Equal(job.Files.Select(f => f.Full), now.Files.Select(f => f.Full));
        Assert.Equal((Stage.Landed, null), (now.Stage, now.Before));
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], All(home));
    }
}
