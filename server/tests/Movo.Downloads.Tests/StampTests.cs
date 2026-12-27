using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>
/// Docker Desktop forgets a file when its memory gets tight, and gives it another number at the next look. movo knows its own files all the same, and never takes a file somebody else put there
/// for one of them. Here, and in the stories of CutTests, every look gives another number.
/// </summary>
public sealed class StampTests
{
    const string Film = "m-666277", Mine = "m-354912", Old = "Past.Lives.2023.720p.WEB-DL-OLD", New = "Past.Lives.2023.1080p.WEB-DL-NEW", Coco = "Coco (2017)/Coco (2017).mkv";
    static readonly byte[] Bytes = FakeFilm.Matroska(106, ["eng"]);

    static async Task<Home> Open(Action<Shelf, string>? folders = null)
    {
        var home = await Home.Open(folders: folders);
        Assert.NotNull(Disk.Forgets.Value);
        return home;
    }

    public StampTests() => Disk.Forgets.Value = new(0);

    /// <summary>movo starts again. On some disks the times are a little different afterwards.</summary>
    static void Again(Home home, bool rounds = true)
    {
        if (rounds) foreach (var f in new[] { home.Movies, home.Finished }.SelectMany(d => Directory.GetFiles(d, "*", SearchOption.AllDirectories))) File.SetLastWriteTimeUtc(f, new(File.GetLastWriteTimeUtc(f).Ticks / 20_000_000 * 20_000_000, DateTimeKind.Utc));
    }

    static byte[] Big(byte fill, int size = 3 << 20) { var b = new byte[size]; new Random(fill).NextBytes(b); return b; }

    [Fact]
    public async Task The_same_file_is_known_by_what_is_in_it()
    {
        await using var home = await Open();
        var (path, other) = (Path.Combine(home.Root, "a"), Path.Combine(home.Root, "b"));
        await File.WriteAllBytesAsync(path, Big(1));
        var stamp = Disk.Stamp(path);
        Assert.NotEqual(Disk.Number(path), Disk.Number(path));
        Assert.True(Disk.SameFile(path, path));
        Assert.True(Disk.Fits(path, stamp) && Disk.Fits(path, stamp, sure: true));
        File.Move(path, other);
        Assert.True(Disk.Fits(other, stamp, sure: true));
        Assert.False(Disk.Fits(path, stamp));

        // Only the time is another one: the sample decides. A year is no different from two seconds
        File.SetLastWriteTimeUtc(other, new(2025, 1, 2, 3, 4, 6, DateTimeKind.Utc));
        Assert.True(Disk.Fits(other, stamp) && Disk.Fits(other, stamp, sure: true));

        // One byte at the start, in the middle or at the end, and it is another file
        foreach (var at in new[] { 0L, 3 << 19, (3 << 20) - 1 })
        {
            await using (var f = File.OpenWrite(other)) { f.Position = at; f.WriteByte((byte)(Big(1)[at] ^ 1)); }
            Assert.False(Disk.Fits(other, stamp), $"{at}");
            await using (var f = File.OpenWrite(other)) { f.Position = at; f.WriteByte(Big(1)[at]); }
        }

        // The same time and the same size are not enough to delete something
        var time = File.GetLastWriteTimeUtc(other);
        stamp = Disk.Stamp(other);
        await File.WriteAllBytesAsync(other, Big(2));
        File.SetLastWriteTimeUtc(other, time);
        Assert.False(Disk.Delete(other, stamp));
        Assert.True(File.Exists(other));
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task After_a_restart_a_better_version_takes_the_place_of_the_old_one(bool rounds)
    {
        await using var home = await Open();
        await home.Arrives(Film, Old, new() { [$"{Old}.mkv"] = FakeFilm.Matroska(106, ["eng"], ["hun"]) });
        Again(home, rounds);
        await home.Arrives(Film, New, new() { [$"{New}.mkv"] = Bytes }, request: "r2");
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
        Assert.Equal(Bytes, await File.ReadAllBytesAsync(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv")));
    }

    [Theory, InlineData("size"), InlineData("same size"), InlineData("same size and time")]
    public async Task A_film_somebody_replaced_stays_whatever_comes(string way)
    {
        await using var home = await Open();
        await home.Arrives(Film, Old, new() { [$"{Old}.mkv"] = Bytes });
        var path = Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv");
        var (own, time) = (way == "size" ? Big(3) : [.. Bytes.Select(b => (byte)(b ^ 1))], File.GetLastWriteTimeUtc(path));
        File.Delete(path);
        await File.WriteAllBytesAsync(path, own);
        File.SetLastWriteTimeUtc(path, way == "same size and time" ? time : time.AddMinutes(3));

        await home.Arrives(Film, New, new() { [$"{New}.mkv"] = FakeFilm.Matroska(106, ["eng"], ["hun"]) }, request: "r2");
        Assert.Equal(2, home.InLibrary.Count());
        Assert.Equal(own, await File.ReadAllBytesAsync(path));
    }

    /// <summary>The owner puts a better film in the place of the one that movo is moving, while movo is off.</summary>
    [Theory, InlineData("copied 0"), InlineData("renaming 0"), InlineData("renamed 0")]
    public async Task A_film_somebody_replaced_while_movo_was_off_stays_and_no_half_copy_is_left(string step)
    {
        await using var home = await Open(folders: (library, root) => library.All.Add(new("kids", Directory.CreateDirectory(Path.Combine(root, "Kids")).FullName, TitleKind.Movie, null, "kids")));
        var (from, kids) = (Path.Combine(home.Movies, Coco), Path.Combine(home.Root, "Kids"));
        Directory.CreateDirectory(Path.GetDirectoryName(from)!);
        await File.WriteAllBytesAsync(from, Big(4));
        await home.Library.Add(Mine, [new(from, 3 << 20, new Names().Read("Coco.2017.1080p"), [])], []);
        Disk.OtherDisk.Value = kids;
        home.Between.Cut = s => { if (s == step) throw new PowerCut(); };
        await home.With<Desk, string?>(d => d.Fix(Mine, new(null, null, "kids"), default));
        await Assert.ThrowsAsync<PowerCut>(home.Round);
        home.Between.Cut = null;
        await File.WriteAllBytesAsync(from, Big(5));
        Again(home);
        for (var i = 0; i < 3; i++) await home.Round();

        Assert.Equal(Big(5), await File.ReadAllBytesAsync(from));
        Assert.Equal([$"Movies/{Coco}"], [.. home.Files(home.Movies), .. home.Files(kids)]);
        Assert.Contains("is another file now", Assert.Single(await home.Jobs()).Stayed);
        Assert.Equal(from, Assert.Single(home.Library.Holdings[Mine].Files).Path);
    }

    /// <summary>Copying takes long, so a copy that was whole and compared isn't made again.</summary>
    [Fact]
    public async Task A_whole_copy_only_gets_its_name_after_the_power_cut()
    {
        await using var home = await Open();
        await home.Set<Places>(p => p.After = AfterDownload.Copy);
        home.Between.Cut = s => { if (s == "renaming 0") throw new PowerCut(); };
        await Assert.ThrowsAsync<PowerCut>(() => home.Arrives(Film, New, new() { [$"{New}.mkv"] = Bytes }));
        var steps = new List<string>();
        home.Between.Cut = steps.Add;
        Again(home);
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Contains("renamed 0", steps);
        Assert.DoesNotContain("copied 0", steps);
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
    }

    /// <summary>The list is still open from before. When the times are other ones, movo can't tell, deletes nothing and asks to look again.</summary>
    [Theory, InlineData(false), InlineData(true)]
    public async Task Make_room_knows_the_titles_after_a_restart(bool rounds)
    {
        await using var home = await Open();
        await home.Arrives(Film, New, new() { [$"{New}.mkv"] = Bytes });
        File.SetLastWriteTimeUtc(Path.Combine(home.Root, home.InLibrary.Single()), new(2026, 1, 2, 3, 4, 5, 678, DateTimeKind.Utc));
        async Task<RoomPick> Seen() => new(Film, Assert.Single((await home.With<MakeRoom, RoomView>(r => r.Look(default))).Titles).Seen);
        var pick = await Seen();
        Again(home, rounds);
        if (rounds)
        {
            Assert.Contains("Look at it again", Assert.Single((await home.With<MakeRoom, RoomDone>(r => r.Take([pick], default))).Kept).Why);
            Assert.Single(home.InLibrary);
            pick = await Seen();
        }

        Assert.Equal(["Past Lives"], (await home.With<MakeRoom, RoomDone>(r => r.Take([pick], default))).Gone);
        Assert.Empty(home.InLibrary);
    }

    [Fact]
    public async Task A_copied_disc_is_known_after_a_restart_and_a_picture_next_to_it_changes_nothing()
    {
        await using var home = await Open();
        var disc = Directory.CreateDirectory(Path.Combine(home.Movies, "Coco (2017)", "BDMV", "STREAM")).FullName;
        await File.WriteAllBytesAsync(Path.Combine(disc, "00001.m2ts"), Big(6));
        await File.WriteAllTextAsync(Path.Combine(disc, "..", "index.bdmv"), "index");
        var (folder, moved) = (Path.Combine(home.Movies, "Coco (2017)"), Path.Combine(home.Movies, "Elsewhere"));
        var stamp = Disk.FolderStamp(folder);
        Again(home);
        await File.WriteAllTextAsync(Path.Combine(folder, "poster.jpg"), "a picture");
        Directory.Move(folder, moved);
        Assert.Equal(stamp, Disk.FolderStamp(moved));
        await File.WriteAllBytesAsync(Path.Combine(moved, "BDMV", "STREAM", "00001.m2ts"), Big(7));
        Assert.NotEqual(stamp, Disk.FolderStamp(moved));
    }

    [Fact]
    public async Task What_a_power_cut_left_behind_goes_and_nothing_else()
    {
        await using var home = await Open();
        await home.Set<Places>(p => p.After = AfterDownload.Copy);
        home.Between.Cut = s => { if (s == "renaming 0") throw new PowerCut(); };
        await Assert.ThrowsAsync<PowerCut>(() => home.Arrives(Film, New, new() { [$"{New}.mkv"] = Bytes }));
        home.Between.Cut = null;
        var claimed = Assert.Single(home.InLibrary);

        var film = Directory.CreateDirectory(Path.Combine(home.Movies, "Coco (2017)")).FullName;
        string[] goes = [Path.Combine(film, ".movo-abcdefghijkm-0.part"), Path.Combine(home.Finished, ".movo-test-abcdefghijkm"), Path.Combine(home.Series, ".movo-test-abcdefghijkm.nzb")];
        string[] stays = [Path.Combine(film, "Coco (2017).part"), Path.Combine(film, ".movo-abcdefghijkm-0.aside"), Path.Combine(film, ".movo-notes.part"), Path.Combine(film, "Coco.movo-abcdefghijkm-0.part"), Path.Combine(home.Root, ".movo-abcdefghijkm-0.part")];
        foreach (var f in goes.Concat(stays)) { await File.WriteAllTextAsync(f, "x"); File.SetLastWriteTimeUtc(f, DateTime.UtcNow.AddHours(-2)); }
        File.SetLastWriteTimeUtc(Path.Combine(home.Root, claimed), DateTime.UtcNow.AddHours(-2));
        // Behind a link, and one that somebody may be writing right now
        var away = Directory.CreateDirectory(Path.Combine(home.Root, "away")).FullName;
        await File.WriteAllTextAsync(Path.Combine(away, ".movo-abcdefghijkm-1.part"), "x");
        File.SetLastWriteTimeUtc(Path.Combine(away, ".movo-abcdefghijkm-1.part"), DateTime.UtcNow.AddHours(-2));
        Directory.CreateSymbolicLink(Path.Combine(home.Movies, "Linked"), away);
        var young = Path.Combine(home.Movies, ".movo-abcdefghijkm-2.part");
        await File.WriteAllTextAsync(young, "x");

        Assert.True(await home.With<Filing, bool>(f => f.Sweep(default)));
        Assert.All(goes, f => Assert.False(File.Exists(f), f));
        Assert.All([.. stays, young, Path.Combine(away, ".movo-abcdefghijkm-1.part"), Path.Combine(home.Root, claimed)], f => Assert.True(File.Exists(f), f));

        File.SetLastWriteTimeUtc(young, DateTime.UtcNow.AddHours(-2));
        Assert.False(await home.With<Filing, bool>(f => f.Sweep(default)));
        Assert.False(File.Exists(young));
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Contains("Movies/Past Lives (2023)/Past Lives (2023).mkv", home.InLibrary);
    }
}
