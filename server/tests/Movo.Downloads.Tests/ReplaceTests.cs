using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>
/// "Replace it with this" deletes a file that isn't movo's. Every test here is an attack: something is different from what the person saw, and then their film has to be there, byte for byte.
/// The power cuts are in CutTests, and who may press at all is in Movo.Requests.
/// </summary>
public sealed class ReplaceTests
{
    const string Title = "m-666277", New = "Past.Lives.2023.1080p.WEB-DL.x265-ONE", File_ = "Past Lives (2023)/Past.Lives.2023.DVDRip.avi", Stem = "Movies/Past Lives (2023)/";
    static readonly byte[] Film = FakeFilm.Matroska(106, ["eng"], ["hun"]), Mine = [.. Enumerable.Range(0, 200_000).Select(n => (byte)(n * 7))];
    static Dictionary<string, byte[]> Whole => new() { [$"{New}.mkv"] = Film };

    static OldFilmSettled Settled(Home home) => Assert.Single(home.Said.OfType<OldFilmSettled>());

    /// <summary>Both are here, whole, and movo says why.</summary>
    static async Task Both(Home home, string mine, string why, byte[]? content = null)
    {
        Assert.Equal(content ?? Mine, await File.ReadAllBytesAsync(mine));
        Assert.Contains($"{Stem}Past Lives (2023).mkv", home.InLibrary);
        Assert.Contains(why, Settled(home).Stays);
        Assert.Contains(home.Library.Holdings[Title].Files, f => f.Path.EndsWith("Past Lives (2023).mkv", StringComparison.Ordinal));
        Assert.True((await home.Jobs()).Last(j => j.Old is not null).Old is { Over: true, Told: true });
    }

    /// <summary>Nora saw the film and pressed. Then something happens, right after the new one is in its place.</summary>
    static async Task<string> Press(Home home, Action<string> then, Dictionary<string, byte[]>? files = null)
    {
        var mine = await home.Had(Title, File_, Mine);
        var seen = await home.Seen(Title);
        Assert.Equal((mine, Mine.Length, new DateTimeOffset(2020, 1, 1, 0, 0, 0, TimeSpan.Zero)), (seen.Path, seen.Size, seen.ChangedAt));
        home.Between.Cut = s => { if (s == "placed") then(mine); };
        await home.Arrives(Title, New, files ?? Whole, old: seen);
        home.Between.Cut = null;
        return mine;
    }

    [Fact]
    public async Task Only_the_one_file_goes_and_what_lies_beside_it_stays()
    {
        await using var home = await Home.Open();
        var note = Path.Combine(home.Movies, "Past Lives (2023)", "note.txt");
        var mine = await Press(home, m => { Assert.Equal(Mine, File.ReadAllBytes(m)); File.WriteAllText(note, "mine"); });
        Assert.False(File.Exists(mine));
        Assert.Equal([$"{Stem}Past Lives (2023).mkv", $"{Stem}Past.Lives.2023.DVDRip.en.srt", $"{Stem}note.txt"], home.InLibrary);
        Assert.Equal((mine, "Nora", null), (Settled(home).Film.Path, Settled(home).Film.By, Settled(home).Stays));
        Assert.EndsWith("Past Lives (2023).mkv", Assert.Single(home.Library.Holdings[Title].Files).Path);
        Assert.True(File.Exists(Path.Combine(home.Finished, $"{New}.mkv")));
    }

    // ---------- 1. It is another file by now ----------

    [Theory]
    [InlineData("size")]
    [InlineData("time")]
    [InlineData("content")]
    public async Task One_that_changed_since_the_page_was_open_stays(string what)
    {
        await using var home = await Home.Open();
        var other = Mine.Select(b => (byte)(b + 1)).ToArray();
        var mine = await Press(home, m =>
        {
            var at = File.GetLastWriteTimeUtc(m);
            if (what == "size") { File.AppendAllText(m, "x"); File.SetLastWriteTimeUtc(m, at); }
            if (what == "time") File.SetLastWriteTimeUtc(m, at.AddSeconds(1));
            if (what == "content") { File.WriteAllBytes(m, other); File.SetLastWriteTimeUtc(m, at); }
        });
        await Both(home, mine, "same file", what switch { "size" => [.. Mine, (byte)'x'], "content" => other, _ => Mine });
    }

    // ---------- 2. The new one isn't whole in its place ----------

    [Theory]
    [InlineData("gone")]
    [InlineData("short")]
    [InlineData("other")]
    public async Task Without_a_whole_new_one_the_old_one_stays(string what)
    {
        await using var home = await Home.Open();
        await home.Set<Places>(p => p.After = AfterDownload.Copy);
        var mine = await Press(home, m =>
        {
            var to = Path.Combine(Path.GetDirectoryName(m)!, "Past Lives (2023).mkv");
            if (what == "gone") File.Delete(to);
            if (what == "short") using (var file = File.OpenWrite(to)) file.SetLength(100);
            if (what == "other") File.WriteAllBytes(to, new byte[Film.Length]);
        });
        Assert.Equal(Mine, await File.ReadAllBytesAsync(mine));
        Assert.Contains("isn't complete", Settled(home).Stays);
    }

    // ---------- 3. The disk is full, or movo isn't allowed ----------

    [Fact]
    public async Task While_the_new_one_cannot_be_put_there_the_old_one_stays()
    {
        if (OperatingSystem.IsWindows()) return;
        await using var home = await Home.Open();
        var mine = await home.Had(Title, File_, Mine);
        var (seen, folder) = (await home.Seen(Title), Path.GetDirectoryName(mine)!);
        File.SetUnixFileMode(folder, UnixFileMode.UserRead | UnixFileMode.UserExecute);
        try
        {
            var id = await home.Arrives(Title, New, Whole, old: seen);
            await home.Round();
            Assert.Equal(Mine, await File.ReadAllBytesAsync(mine));
            Assert.NotNull((await home.Job(id)).Stuck);
            Assert.Empty(home.Said.OfType<OldFilmSettled>());
        }
        finally { File.SetUnixFileMode(folder, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute); }

        await home.Round();
        Assert.False(File.Exists(mine));
        Assert.Contains($"{Stem}Past Lives (2023).mkv", home.InLibrary);
    }

    [Fact]
    public async Task A_disk_that_gets_full_at_any_step_leaves_a_whole_film()
    {
        var steps = new List<string>();
        Assert.False(File.Exists((await Tell(steps.Add)).Mine));
        Assert.Contains("old film goes", steps);
        for (var at = 0; at < steps.Count; at++)
        {
            var n = 0;
            // 28 is "no space left on device"
            var (mine, whole) = await Tell(_ => { if (n++ == at) throw new IOException("No space left on device", 28); });
            Assert.True(whole, steps[at]);
        }

        static async Task<(string Mine, bool Whole)> Tell(Action<string> step)
        {
            await using var home = await Home.Open();
            await home.Set<Places>(p => p.After = AfterDownload.Copy);
            var mine = await home.Had(Title, File_, Mine);
            var id = await home.Start(Title, New, old: await home.Seen(Title));
            home.Torrents.Finish((await home.Job(id)).AppId!, Whole);
            home.Between.Cut = step;
            for (var i = 0; i < 5; i++) try { await home.Round(); } catch (IOException) { }
            var to = Path.Combine(Path.GetDirectoryName(mine)!, "Past Lives (2023).mkv");
            return (mine, File.Exists(mine) && File.ReadAllBytes(mine).SequenceEqual(Mine) || File.Exists(to) && File.ReadAllBytes(to).SequenceEqual(Film));
        }
    }

    // ---------- 4. A link leads out of the library ----------

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_link_is_never_followed(bool folder)
    {
        await using var home = await Home.Open();
        var outside = Directory.CreateDirectory(Path.Combine(home.Root, "Elsewhere")).FullName;
        var real = Path.Combine(outside, "Past.Lives.2023.DVDRip.avi");
        var mine = await Press(home, m =>
        {
            // The same file, moved away, and a link where it was
            File.Move(m, real);
            if (!folder) { File.CreateSymbolicLink(m, real); return; }
            var at = Path.GetDirectoryName(m)!;
            foreach (var f in Directory.GetFiles(at)) File.Move(f, Path.Combine(outside, Path.GetFileName(f)));
            Directory.Delete(at);
            Directory.CreateSymbolicLink(at, outside);
        });
        Assert.Equal(Mine, await File.ReadAllBytesAsync(real));
        Assert.Contains("through a link", Settled(home).Stays);
        Assert.True(Path.Exists(mine));
        Assert.Null(await home.With<IDownloads, OldFilm?>(d => d.FromBefore(Title)));
    }

    // ---------- 5. A folder ----------

    [Fact]
    public async Task A_folder_or_a_copied_disc_never_goes()
    {
        await using var home = await Home.Open();
        var mine = await Press(home, m =>
        {
            File.Delete(m);
            Directory.CreateDirectory(m);
            File.WriteAllText(Path.Combine(m, "wedding.avi"), "mine");
        });
        Assert.Equal("mine", await File.ReadAllTextAsync(Path.Combine(mine, "wedding.avi")));
        Assert.Contains("a folder", Settled(home).Stays);

        var disc = Directory.CreateDirectory(Path.Combine(home.Movies, "Dune (2021)", "BDMV")).FullName;
        await home.Library.Add("m-438631", [new(disc, 5, new Names().Read("Dune.2021.1080p"), [])], []);
        Assert.Null(await home.With<IDownloads, OldFilm?>(d => d.FromBefore("m-438631")));
    }

    // ---------- 6. Another film's file ----------

    [Fact]
    public async Task A_file_that_belongs_to_another_film_by_now_stays()
    {
        await using var home = await Home.Open();
        var mine = await Press(home, m =>
        {
            // Somebody said in the meantime that this file is really Coco
            home.Library.Holdings["m-354912"] = home.Library.Holdings[Title] with { TitleId = "m-354912" };
            home.Library.Holdings.TryRemove(Title, out _);
        });
        await Both(home, mine, "another title");
        Assert.Single(home.Library.Holdings["m-354912"].Files);
    }

    [Fact]
    public async Task Another_film_in_the_same_folder_stays_and_so_does_one_with_nearly_the_same_name()
    {
        await using var home = await Home.Open();
        string[] others = ["Past Lives (2023)/Coco.2017.avi", "Past Lives (2023)/Past.Lives.2023.DVDRip.avi.bak", "Past Lives (2023)/Past.Lives.2023.DVDRip.2.avi", "Past.Lives.2023.DVDRip.avi"];
        await Press(home, m => { foreach (var o in others) { File.WriteAllBytes(Path.Combine(home.Movies, o), Mine); File.SetLastWriteTimeUtc(Path.Combine(home.Movies, o), File.GetLastWriteTimeUtc(m)); } });
        Assert.Null(Settled(home).Stays);
        Assert.All(others, o => Assert.Equal(Mine, File.ReadAllBytes(Path.Combine(home.Movies, o))));
        Assert.DoesNotContain($"Movies/{File_}", home.InLibrary);
    }

    /// <summary>What came was another film after all, and somebody said so. The yes was for the film that didn't come.</summary>
    [Fact]
    public async Task When_another_film_came_the_old_one_stays()
    {
        await using var home = await Home.Open();
        var mine = await home.Had(Title, File_, Mine);
        var id = await home.Arrives(Title, New, new() { [$"{New}.mkv"] = FakeFilm.Matroska(20, ["eng"]) }, old: await home.Seen(Title));
        Assert.Equal(Stage.Checking, (await home.Job(id)).Stage);
        await home.Do<Desk>(d => d.Yes(id, false, new("nora", "Nora", Role.Owner, "s"), default, change: new("m-354912", null, null, null)));
        await home.Settled();
        Assert.Equal(Stage.Landed, (await home.Job(id)).Stage);
        Assert.Equal(Mine, await File.ReadAllBytesAsync(mine));
        Assert.Contains("Something else came", Settled(home).Stays);
    }

    // ---------- 7. Outside the library folders ----------

    [Fact]
    public async Task What_is_in_no_library_folder_any_more_stays()
    {
        await using var home = await Home.Open(folders: (shelf, root) => shelf.All.Add(new("old", Directory.CreateDirectory(Path.Combine(root, "Old")).FullName, TitleKind.Movie, null, "kids")));
        var path = Path.Combine(home.Root, "Old", "Past.Lives.2023.avi");
        await File.WriteAllBytesAsync(path, Mine);
        await home.Library.Add(Title, [new(path, Mine.Length, new Names().Read("Past.Lives.2023"), [])], []);
        var seen = await home.Seen(Title);
        home.Between.Cut = s => { if (s == "placed") home.Library.All.RemoveAll(f => f.Id == "old"); };
        await home.Arrives(Title, New, Whole, old: seen);
        await Both(home, path, "library folder");

        // An address that somebody made up, or that climbs out of a folder of movo
        foreach (var bad in new[] { "/etc/hosts", Path.Combine(home.Movies, "..", "Old", "Past.Lives.2023.avi"), home.Movies })
        {
            home.Library.Holdings["m-841"] = new("m-841", [new(bad, 1, new Names().Read("Dune"), [])]);
            Assert.Null(await home.With<IDownloads, OldFilm?>(d => d.FromBefore("m-841")));
        }
    }

    [Fact]
    public async Task A_disk_that_is_away_right_then_changes_nothing()
    {
        await using var home = await Home.Open(folders: (shelf, root) => shelf.All.Add(new("old", Directory.CreateDirectory(Path.Combine(root, "Old")).FullName, TitleKind.Movie, null, "kids")));
        var (path, away) = (Path.Combine(home.Root, "Old", "Past.Lives.2023.avi"), Path.Combine(home.Root, "Away"));
        await File.WriteAllBytesAsync(path, Mine);
        await home.Library.Add(Title, [new(path, Mine.Length, new Names().Read("Past.Lives.2023"), [])], []);
        var seen = await home.Seen(Title);
        home.Between.Cut = s => { if (s == "placed") Directory.Move(Path.Combine(home.Root, "Old"), away); };
        await home.Arrives(Title, New, Whole, old: seen);
        Assert.Equal(Mine, await File.ReadAllBytesAsync(Path.Combine(away, "Past.Lives.2023.avi")));
        Assert.Contains("isn't there right now", Settled(home).Stays);
        Assert.Contains(home.Library.Holdings[Title].Files, f => f.Path == path);
    }

    // ---------- 8. A series ----------

    [Fact]
    public async Task Episodes_never_go_whatever_somebody_sends()
    {
        await using var home = await Home.Open();
        var path = Path.Combine(home.Series, "Slow Horses", "Slow.Horses.S01E01.avi");
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        await File.WriteAllBytesAsync(path, Mine);
        await home.Library.Add("s-95480", [new(path, Mine.Length, new Names().Read("Slow.Horses.S01E01"), [new(1, 1)])], []);
        Assert.Null(await home.With<IDownloads, OldFilm?>(d => d.FromBefore("s-95480")));
        await home.Arrives("s-95480", "Slow.Horses.S01.1080p.WEB-DL-ONE", Enumerable.Range(1, 6).ToDictionary(n => $"Slow.Horses.S01E0{n}.1080p.WEB-DL-ONE.mkv", _ => FakeFilm.Matroska(50, ["eng"])), seasons: [1],
            old: new(path, Mine.Length, File.GetLastWriteTimeUtc(path), Disk.Stamp(path)!, "Nora"));
        Assert.Equal(Mine, await File.ReadAllBytesAsync(path));
        Assert.NotNull(Settled(home).Stays);
    }

    // ---------- 9. The download app uses it ----------

    [Theory]
    [InlineData("known")]
    [InlineData("elsewhere")]
    [InlineData("away")]
    public async Task What_a_download_app_shares_right_there_stays(string how)
    {
        await using var home = await Home.Open();
        // It could be deleted a moment ago. Then somebody lets qBittorrent share it, or qBittorrent stops answering
        var mine = await Press(home, m =>
        {
            if (how == "away") { home.Torrents.Away = true; return; }
            var folder = how == "known" ? Path.GetDirectoryName(m)! : "/films";
            home.Torrents.All["other"] = new("other", "Past Lives", 1, Mine.Length, 0, null, "done", "") { Category = "films", Folder = folder };
            home.Torrents.Inside["other"] = new() { [Path.GetFileName(m)] = Mine };
        });
        home.Torrents.Away = false;
        await Both(home, mine, how == "away" ? "doesn't answer" : "uses it right where it is");
        home.Torrents.All["other"] = new("other", "Past Lives", 1, Mine.Length, 0, null, "done", "") { Category = "films", Folder = Path.GetDirectoryName(mine)! };
        home.Torrents.Inside["other"] = new() { [Path.GetFileName(mine)] = Mine };
        Assert.Null(await home.With<IDownloads, OldFilm?>(d => d.FromBefore(Title)));
    }

    /// <summary>One film with two names: the download app shares it under the other. Then nothing would be won, and movo can't tell the two apart.</summary>
    [Fact]
    public async Task The_same_file_as_the_new_one_stays()
    {
        await using var home = await Home.Open();
        var mine = await Press(home, m =>
        {
            File.Delete(m);
            Assert.True(Disk.Link(Path.Combine(Path.GetDirectoryName(m)!, "Past Lives (2023).mkv"), m));
        });
        Assert.NotNull(Settled(home).Stays);
        Assert.Equal(Film, await File.ReadAllBytesAsync(mine));
        Assert.Equal(Film, await File.ReadAllBytesAsync(Path.Combine(home.Finished, $"{New}.mkv")));
    }

    // ---------- 10. Nobody said yes, or the yes was used ----------

    [Fact]
    public async Task Without_a_yes_a_better_copy_never_touches_it()
    {
        await using var home = await Home.Open();
        var mine = await home.Had(Title, File_, Mine);
        await home.Arrives(Title, "Past.Lives.2023.720p.WEB-DL-OLD", new() { ["Past.Lives.2023.720p.WEB-DL-OLD.mkv"] = Film }, request: "r0");
        await home.Arrives(Title, New, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"], ["hun"], padding: 900) }, request: "r1");
        Assert.Equal(Mine, await File.ReadAllBytesAsync(mine));
        Assert.Empty(home.Said.OfType<OldFilmSettled>());
        // movo's own older copy is gone, as always
        Assert.Equal(2, home.Library.Holdings[Title].Files.Count);
        Assert.Equal(mine, (await home.Seen(Title)).Path);
    }

    [Fact]
    public async Task One_yes_counts_once()
    {
        await using var home = await Home.Open();
        var mine = await Press(home, _ => { });
        Assert.False(File.Exists(mine));
        // The very same file comes back, from a backup of theirs
        await home.Had(Title, File_, Mine);
        await home.Library.Add(Title, [new(mine, Mine.Length, new Names().Read("Past.Lives.2023"), [])], []);
        for (var i = 0; i < 3; i++) await home.Round();
        var id = (await home.Jobs()).Single().Id;
        // Everything that lets the download go through its last steps again
        home.Library.All.Add(new("kids", Directory.CreateDirectory(Path.Combine(home.Root, "Kids")).FullName, TitleKind.Movie, null, "kids"));
        await home.Do<Desk>(d => d.Fix(id, new(null, null, "kids"), default));
        await home.Settled();
        await home.Do<Bus>(b => b.Say(new DataRestored()));
        await home.Settled();
        Assert.Contains(home.InLibrary.Concat(home.Files(Path.Combine(home.Root, "Kids"))), f => f.EndsWith("DVDRip.avi", StringComparison.Ordinal));
        Assert.Single(home.Said.OfType<OldFilmSettled>());
    }

    [Fact]
    public async Task Several_files_from_before_movo_all_stay()
    {
        await using var home = await Home.Open();
        var mine = await Press(home, m =>
        {
            var second = Path.Combine(Path.GetDirectoryName(m)!, "Past.Lives.cd2.avi");
            File.WriteAllBytes(second, Mine);
            home.Library.Add(Title, [new(second, Mine.Length, new Names().Read("Past.Lives.2023"), [])], []).Wait();
        });
        await Both(home, mine, "2 files");
    }

    // ---------- movo kept both and asked ----------

    [Fact]
    public async Task Asked_again_with_the_film_as_it_is_now_it_goes()
    {
        await using var home = await Home.Open();
        var mine = await Press(home, m => File.SetLastWriteTimeUtc(m, new(2021, 1, 1, 0, 0, 0, DateTimeKind.Utc)));
        await Both(home, mine, "same file");
        var (id, old) = ((await home.Jobs()).Single().Id, Settled(home).Film);

        // With what the page showed the first time: still no
        var no = await Assert.ThrowsAsync<Problem>(() => home.Do<IDownloads>(d => d.LetGo(id, old)));
        Assert.Contains("same file", no.Message);
        Assert.Equal(Mine, await File.ReadAllBytesAsync(mine));

        await home.Do<IDownloads>(async d => await d.LetGo(id, (await home.Seen(Title))));
        Assert.False(File.Exists(mine));
        Assert.Null(home.Said.OfType<OldFilmSettled>().Last().Stays);
        Assert.EndsWith("Past Lives (2023).mkv", Assert.Single(home.Library.Holdings[Title].Files).Path);
        Assert.Equal(Stage.Landed, (await home.Job(id)).Stage);
        await Assert.ThrowsAsync<Problem>(() => home.Do<IDownloads>(d => d.LetGo("nothing", old)));
    }
}
