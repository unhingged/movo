using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Every place where Downloads deletes something, and whether it can ever be a file that movo didn't make or fetch itself.</summary>
public sealed class SafeTests
{
    const string Old = "Past.Lives.2023.720p.WEB-DL-OLD", New = "Past.Lives.2023.1080p.WEB-DL-ONE";

    static void Other(string path, string way, int size)
    {
        if (way != "written over") File.Delete(path);
        if (way == "a link") { File.WriteAllText(path + ".elsewhere", "the owner's"); File.CreateSymbolicLink(path, path + ".elsewhere"); }
        else if (way != "gone") File.WriteAllBytes(path, [.. Enumerable.Repeat((byte)7, way == "the same size" ? size : 11)]);
    }

    [Fact]
    public async Task The_test_file_of_a_folder_is_only_deleted_when_it_is_still_the_same_one()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        string? swapped = null;
        home.Torrents.Looking = file => { File.Delete(file); File.WriteAllText(swapped = file, "the owner's"); };
        await nora.Send("POST", "/api/clients/qbittorrent/folder", new FolderTry(new("http://qb:8080", "admin", "x", null), "/downloads", home.Finished)).Read<AppTrial>();
        Assert.Equal("the owner's", await File.ReadAllTextAsync(swapped!));

        home.Torrents.Looking = null;
        await nora.Send("POST", "/api/clients/qbittorrent/folder", new FolderTry(new("http://qb:8080", "admin", "x", null), "/downloads", home.Finished)).Read<AppTrial>();
        Assert.Equal([Path.GetFileName(swapped)], Directory.GetFiles(home.Finished).Select(Path.GetFileName));
    }

    [Theory, InlineData("another one"), InlineData("the same size"), InlineData("a link"), InlineData("gone")]
    public async Task What_somebody_put_into_the_folder_of_a_usenet_download_stays(string way)
    {
        await using var home = await Home.Open(usenet: true);
        home.Usenet.Brings = _ => new Dictionary<string, byte[]> { ["Past.Lives.2023.1080p.mkv"] = FakeFilm.Matroska(106, ["eng"]), ["read me.nfo"] = new byte[300] };
        await home.With<IDownloads, string>(d => d.Start(new(Protocol.Usenet, New, Sabnzbd.TestFile(), null, null), new("r1", Titles.Of("m-666277"), [], [])));
        string? from = null;
        // The film is in the library, and movo is about to clear the folder it came from. The power goes right then
        home.Between.Cut = s => { if (s == "landed") throw new PowerCut(); };
        for (var i = 0; i < 9 && home.Between.Cut is not null; i++)
            try { await home.Round(); }
            catch (PowerCut) { home.Between.Cut = null; from = (await home.Jobs())[0].Files.Single(f => f.FileName == "read me.nfo").Full; Other(from, way, (int)new FileInfo(from).Length); }
        for (var i = 0; i < 4; i++) await home.Round();
        Assert.False((await home.Jobs())[0].InApp);
        Assert.Equal(way != "gone", Path.Exists(from));
        if (way == "a link") Assert.Equal("the owner's", await File.ReadAllTextAsync(from! + ".elsewhere"));
        Assert.Single(home.InLibrary);
    }

    [Theory, InlineData("written over"), InlineData("another one"), InlineData("the same size"), InlineData("a link"), InlineData("gone")]
    public async Task An_older_copy_goes_only_when_it_is_the_one_movo_put_there(string way)
    {
        await using var home = await Home.Open();
        await home.Arrives("m-666277", Old, new() { [$"{Old}.mp4"] = FakeFilm.Mp4(106, ["eng"]) }, request: "r0");
        var old = Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mp4");
        home.Between.Cut = s => { if (s == "placed") throw new PowerCut(); };
        await Assert.ThrowsAsync<PowerCut>(() => home.Arrives("m-666277", New, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"]) }));
        home.Between.Cut = null;
        Other(old, way, (int)new FileInfo(old).Length);
        await home.Round();
        Assert.True(File.Exists(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv")));
        Assert.Equal(way != "gone", Path.Exists(old));
        Assert.Contains(await home.Jobs(), j => j.Name == New && j.Stage is Stage.Landed);
    }

    [Theory, InlineData("written over"), InlineData("another one"), InlineData("the same size"), InlineData("a link"), InlineData("gone")]
    public async Task Stopping_takes_back_only_what_movo_put_there(string way)
    {
        await using var home = await Home.Open();
        await home.Set<Places>(p => p.After = AfterDownload.Copy);
        home.Between.Cut = s => { if (s == "placed") throw new PowerCut(); };
        await Assert.ThrowsAsync<PowerCut>(() => home.Arrives("m-666277", New, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"]) }));
        home.Between.Cut = null;
        var there = Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv");
        Other(there, way, (int)new FileInfo(there).Length);
        var id = (await home.Jobs())[0].Id;
        await home.Do<IDownloads>(d => d.Remove(id));
        Assert.Equal(way != "gone", Path.Exists(there));
        Assert.True(File.Exists(Path.Combine(home.Finished, $"{New}.mkv")));
    }

    [Fact]
    public async Task A_new_file_at_the_old_place_is_not_taken_for_the_one_that_moved()
    {
        await using var home = await Home.Open();
        Disk.OtherDisk.Value = home.Movies;
        await home.Set<Places>(p => p.After = AfterDownload.Move);
        var from = Path.Combine(home.Finished, $"{New}.mkv");
        home.Between.Cut = s => { if (s == "renamed 0") throw new PowerCut(); };
        await Assert.ThrowsAsync<PowerCut>(() => home.Arrives("m-666277", New, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"]) }));
        home.Between.Cut = null;
        Other(from, "another one", 0);
        await home.Round();
        Assert.Equal(11, new FileInfo(from).Length);
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
    }

    [Fact]
    public async Task An_empty_folder_goes_and_a_link_to_one_stays()
    {
        await using var home = await Home.Open();
        var (empty, far) = (Directory.CreateDirectory(Path.Combine(home.Movies, "A", "B")).FullName, Directory.CreateDirectory(Path.Combine(home.Root, "far")).FullName);
        Filing.Tidy(empty, [home.Movies]);
        Assert.False(Directory.Exists(Path.Combine(home.Movies, "A")));
        Assert.True(Directory.Exists(home.Movies));
        var link = Directory.CreateSymbolicLink(Path.Combine(home.Movies, "Link"), far).FullName;
        Filing.Tidy(link, [home.Movies]);
        Assert.True(Directory.Exists(link));
        Assert.True(Directory.Exists(far));
    }

    // ---------- Somebody deletes a title while it is filed ----------

    [Fact]
    public async Task While_it_is_filed_nobody_can_delete_it()
    {
        await using var home = await Home.Open();
        var tries = new List<Removal>();
        home.Library.Holdings["m-666277"] = new("m-666277", []);
        Task<Removal> Delete() => home.Library.Remove("m-666277", home.Library.Holdings["m-666277"].Files is var f ? new(f.Count, f.Sum(x => x.Size)) : null!);
        // From the first file until the library knows about it
        home.Between.Cut = s => { if (s is "place 0" or "placed 0" or "placed" or "old gone" or "library told") tries.Add(Delete().GetAwaiter().GetResult()); };
        await home.Arrives("m-666277", New, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        Assert.Equal(5, tries.Count);
        Assert.All(tries, t => Assert.Contains("in place", Assert.Single(t.Kept).Why));
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);

        // And after it, somebody can
        Assert.Empty((await Delete()).Kept);
        Assert.Empty(home.InLibrary);
        Assert.True(File.Exists(Path.Combine(home.Finished, $"{New}.mkv")));
    }

    [Fact]
    public async Task While_it_is_deleted_filing_waits()
    {
        await using var home = await Home.Open();
        await home.Arrives("m-666277", Old, new() { [$"{Old}.mp4"] = FakeFilm.Mp4(106, ["eng"]) }, request: "r0");
        var id = await home.Start("m-666277", New);
        home.Torrents.Finish((await home.Job(id)).AppId!, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        await home.Do<Runner>(r => r.Follow(default));
        Task? filing = null;
        var early = false;
        home.Library.Deleting = _ =>
        {
            filing = Task.Run(() => home.Do<Runner>(r => r.FileAll(default)));
            Thread.Sleep(400);
            early = home.InLibrary.Any(f => f.EndsWith(".mkv", StringComparison.Ordinal));
        };
        var files = home.Library.Holdings["m-666277"].Files;
        await home.Library.Remove("m-666277", new(files.Count, files.Sum(f => f.Size)));
        await filing!;
        await home.Round();
        Assert.False(early);
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
        Assert.EndsWith(".mkv", Assert.Single(home.Library.Holdings["m-666277"].Files).Path);
    }

    [Fact]
    public async Task What_somebody_looks_at_for_a_moment_is_filed_in_the_same_round()
    {
        await using var home = await Home.Open();
        var id = await home.Start("m-666277", New);
        home.Torrents.Finish((await home.Job(id)).AppId!, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        await home.Do<Runner>(r => r.Follow(default));
        // As the other loop does it: a Yes starts both, and it can be at this one when the filing comes by
        // The filing waits a second for it. On a computer so busy that letting go takes longer than that, this shows nothing, and is done again
        for (var (late, n) = (true, 0); late && n < 10 && !home.InLibrary.Any(); n++)
        {
            var look = await home.With<Movo.Downloads.Turns, Movo.Downloads.Turns.Turn?>(t => t.Take(id));
            var began = System.Diagnostics.Stopwatch.GetTimestamp();
            var filing = home.Do<Runner>(r => r.FileAll(default));
            await Task.WhenAny(filing, Task.Delay(200));
            late = System.Diagnostics.Stopwatch.GetElapsedTime(began) > TimeSpan.FromMilliseconds(900);
            look!.Dispose();
            await filing;
        }

        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
    }

    [Fact]
    public async Task What_takes_somebody_long_keeps_nothing_else_waiting()
    {
        await using var home = await Home.Open();
        const string other = "Dune.2021.1080p.WEB-DL.x265-NORTH";
        var first = await home.Start("m-666277", New);
        var second = await home.Start("m-438631", other, request: "r2");
        home.Torrents.Finish((await home.Job(first)).AppId!, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        home.Torrents.Finish((await home.Job(second)).AppId!, new() { [$"{other}.mkv"] = FakeFilm.Matroska(155, ["eng"]) });
        await home.Do<Runner>(r => r.Follow(default));
        using (await home.With<Movo.Downloads.Turns, Movo.Downloads.Turns.Turn?>(t => t.Take(first)))
        {
            await home.Do<Runner>(r => r.FileAll(default));
            Assert.Equal(["Movies/Dune (2021)/Dune (2021).mkv"], home.InLibrary);
        }

        await home.Round();
        Assert.Equal(["Movies/Dune (2021)/Dune (2021).mkv", "Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
    }

    // ---------- A better copy ----------

    static Dictionary<string, byte[]> Copy(string name, string says, params string[] texts) => texts.ToDictionary(t => $"{name}/{t}.srt", _ => System.Text.Encoding.UTF8.GetBytes(says)).Append(new($"{name}/{name}.mkv", FakeFilm.Matroska(106, ["eng"]))).ToDictionary();
    static string Text(Home home, string file) => File.ReadAllText(Path.Combine(home.Movies, "Past Lives (2023)", file));

    [Theory, InlineData(false), InlineData(true)]
    public async Task New_subtitles_take_the_place_of_the_old_ones(bool apart)
    {
        await using var home = await Home.Open();
        if (apart) Disk.OtherDisk.Value = home.Movies;
        const string one = "Past.Lives.2023.720p.WEB-DL-ONE", two = "Past.Lives.2023.1080p.WEB-DL-TWO";
        await home.Arrives("m-666277", one, Copy(one, "old", "English", "Hungarian"), request: "r0");
        await home.Arrives("m-666277", two, Copy(two, "new", "English"));
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).en.srt", "Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
        Assert.Equal("new", Text(home, "Past Lives (2023).en.srt"));
        Assert.Equal(5, home.Files(home.Finished).Count());
    }

    [Fact]
    public async Task Subtitles_somebody_changed_or_brought_stay()
    {
        await using var home = await Home.Open();
        const string one = "Past.Lives.2023.720p.WEB-DL-ONE", two = "Past.Lives.2023.1080p.WEB-DL-TWO";
        await home.Arrives("m-666277", one, Copy(one, "old", "English"), request: "r0");
        var folder = Path.Combine(home.Movies, "Past Lives (2023)");
        File.Delete(Path.Combine(folder, "Past Lives (2023).en.srt"));
        await File.WriteAllTextAsync(Path.Combine(folder, "Past Lives (2023).en.srt"), "corrected by hand");
        await File.WriteAllTextAsync(Path.Combine(folder, "Past Lives (2023).hu.srt"), "from somewhere else");
        await home.Arrives("m-666277", two, Copy(two, "new", "English", "Hungarian"));
        Assert.Equal(["Past Lives (2023).2.en.srt", "Past Lives (2023).2.hu.srt", "Past Lives (2023).en.srt", "Past Lives (2023).hu.srt", "Past Lives (2023).mkv"], Directory.GetFiles(folder).Select(Path.GetFileName).Order(StringComparer.Ordinal));
        Assert.Equal(("corrected by hand", "from somewhere else", "new"), (Text(home, "Past Lives (2023).en.srt"), Text(home, "Past Lives (2023).hu.srt"), Text(home, "Past Lives (2023).2.en.srt")));
    }

    [Fact]
    public async Task A_film_somebody_changed_keeps_its_subtitles()
    {
        await using var home = await Home.Open();
        const string one = "Past.Lives.2023.720p.WEB-DL-ONE", two = "Past.Lives.2023.1080p.WEB-DL-TWO";
        await home.Arrives("m-666277", one, Copy(one, "old", "English"), request: "r0");
        var film = Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv");
        File.Delete(film);
        await File.WriteAllTextAsync(film, "the owner's own cut");
        await home.Arrives("m-666277", two, Copy(two, "new", "English"));
        Assert.Equal(["Past Lives (2023) - 1080p.en.srt", "Past Lives (2023) - 1080p.mkv", "Past Lives (2023).en.srt", "Past Lives (2023).mkv"], Directory.GetFiles(Path.GetDirectoryName(film)!).Select(Path.GetFileName).Order(StringComparer.Ordinal));
        Assert.Equal(("the owner's own cut", "old", "new"), (await File.ReadAllTextAsync(film), Text(home, "Past Lives (2023).en.srt"), Text(home, "Past Lives (2023) - 1080p.en.srt")));
    }

    [Fact]
    public async Task A_better_episode_brings_its_own_subtitles()
    {
        await using var home = await Home.Open();
        const string one = "Slow.Horses.S01.720p.WEB-DL-ONE", two = "Slow.Horses.S01.1080p.WEB-DL-TWO";
        static Dictionary<string, byte[]> Season(string name, string says) => Enumerable.Range(1, 6).SelectMany(n => new KeyValuePair<string, byte[]>[] { new($"{name}/Slow.Horses.S01E0{n}.mkv", FakeFilm.Matroska(50, ["eng"])), new($"{name}/Slow.Horses.S01E0{n}.en.srt", System.Text.Encoding.UTF8.GetBytes(says)) }).ToDictionary();
        await home.Arrives("s-95480", one, Season(one, "old"), request: "r0", seasons: [1]);
        await home.Arrives("s-95480", two, Season(two, "new"), seasons: [1]);
        Assert.Equal(Enumerable.Range(1, 6).SelectMany(n => new[] { $"Series/Slow Horses (2022)/Season 01/Slow Horses S01E0{n}.en.srt", $"Series/Slow Horses (2022)/Season 01/Slow Horses S01E0{n}.mkv" }), home.InLibrary);
        Assert.All(home.InLibrary.Where(f => f.EndsWith(".srt", StringComparison.Ordinal)), f => Assert.Equal("new", File.ReadAllText(Path.Combine(home.Root, f))));
    }
}
