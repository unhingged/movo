using System.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>The page that says what takes the room. Its numbers have to be right, and it never waits for a disk that is slow.</summary>
public sealed class StorageTests
{
    const string Film = "m-354912", Other = "m-666277", Show = "s-95480";
    const long GB = 1_000_000_000;

    /// <summary>A file that says it is this large. Nothing is written, so it takes no room on the computer that runs the test.</summary>
    static HeldFile Made(string path, long size, DateTime? at = null)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using (var f = File.Create(path)) f.SetLength(size);
        File.SetLastWriteTimeUtc(path, at ?? new DateTime(2026, 1, 2, 3, 4, 5, DateTimeKind.Utc).AddSeconds(path.Length));
        return new(path, size, new Names().Read(Path.GetFileName(path)), []);
    }

    static Task<StorageView> View(Home home) => home.With<Storage, StorageView>(s => s.View(default));
    static Task<StoragePage> Titles(Home home, TitleKind? kind = null, string? sort = null, int skip = 0, int take = 60) => home.With<Storage, StoragePage>(s => s.Titles(kind, sort, skip, take, default));
    static void Room(Home home, Func<string, (long, long)?> room) => home.App.Services.GetRequiredService<Spots>().Room = room;

    [Fact]
    public async Task Every_part_of_a_disk_has_its_number_and_together_they_are_the_disk()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco 2160p.mkv"), 50 * GB)], []);
        await home.Library.Add(Other, [Made(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives 1080p.mkv"), 10 * GB)], []);
        await home.Library.Add(Show, [Made(Path.Combine(home.Series, "Slow Horses (2022)", "S01E01 1080p.mkv"), 2 * GB), Made(Path.Combine(home.Series, "Slow Horses (2022)", "S01E02 720p.mkv"), 1 * GB)], []);
        var load = await home.Start(Other, "Past.Lives.2023.2160p");
        await home.With<Db, int>(async db => { var j = (await db.Set<Job>().FindAsync(load))!; (j.Stage, j.Size, j.Percent) = (Stage.Downloading, 40 * GB, 25); return await db.SaveChangesAsync(); });
        Room(home, _ => (100 * GB, 200 * GB));

        var view = await View(home);
        var disk = Assert.Single(view.Disks);
        Assert.Equal((DiskState.Fine, 100 * GB, 200 * GB), (disk.State, disk.Free, disk.Total));
        Assert.Equal((60 * GB, 3 * GB, 0, 10 * GB, 27 * GB), (disk.Movies, disk.Series, disk.Unnamed, disk.Downloads, disk.Other));
        Assert.Equal(disk.Total, disk.Free + disk.Movies + disk.Series + disk.Unnamed + disk.Downloads + disk.Other);
        Assert.Equal((3, 2, 1, 63 * GB, 3), (view.Titles, view.Movies, view.Series, view.Size, disk.Titles));
        Assert.Equal([(home.Movies, StorageUse.Movies, 2, 60 * GB), (home.Series, StorageUse.Series, 1, 3 * GB), (home.Finished, StorageUse.Finished, 0, 10 * GB)], disk.Folders.Select(f => (f.Path, f.Use, f.Titles, f.Size)));
        // A series with two qualities counts in both, and the sizes still add up to the whole
        Assert.Equal([(2160, 1, 50 * GB), (1080, 2, 12 * GB), (720, 1, 1 * GB)], view.Qualities.Select(q => (q.Resolution ?? 0, q.Titles, q.Size)));
        Assert.Equal(view.Size, view.Qualities.Sum(q => q.Size));
    }

    [Fact]
    public async Task A_title_on_two_disks_counts_on_each_with_its_part()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Show, [Made(Path.Combine(home.Series, "Slow Horses (2022)", "Season 01", "S01E01.mkv"), 5 * GB), Made(Path.Combine(home.Series, "Slow Horses (2022)", "Season 02", "S02E01.mkv"), 3 * GB)], []);
        Disk.OtherDisk.Value = Path.Combine(home.Series, "Slow Horses (2022)", "Season 02");
        Room(home, p => Disk.Inside(p, Disk.OtherDisk.Value!) ? (1 * GB, 10 * GB) : (90 * GB, 100 * GB));

        var view = await View(home);
        Assert.Equal((1, 8 * GB), (view.Titles, view.Size));
        Assert.Equal([(5 * GB, 1, 100 * GB), (3 * GB, 1, 10 * GB)], view.Disks.Select(d => (d.Series, d.Titles, d.Total!.Value)));
        var title = Assert.Single((await Titles(home)).Titles);
        Assert.Equal((8 * GB, 5 * GB, 3 * GB), (title.Size, title.Parts[0].Size, title.Parts[1].Size));
    }

    [Fact]
    public async Task A_file_with_two_names_counts_once_and_a_real_copy_twice()
    {
        await using var home = await Home.Open();
        var at = new DateTime(2025, 5, 5, 5, 5, 5, DateTimeKind.Utc);
        var film = Made(Path.Combine(home.Movies, "Coco (2017)", "Coco.mkv"), 7 * GB, at);
        var second = film with { Path = Path.Combine(home.Movies, "Kids", "Coco.mkv") };
        Directory.CreateDirectory(Path.GetDirectoryName(second.Path)!);
        Assert.True(Disk.Link(film.Path, second.Path));
        await home.Library.Add(Film, [film, second], []);
        // The same size and the same time, and still another file
        await home.Library.Add(Other, [Made(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives.mkv"), 7 * GB, at)], []);
        Room(home, _ => (100 * GB, 200 * GB));

        var view = await View(home);
        Assert.Equal((14 * GB, 14 * GB, 86 * GB), (view.Size, view.Disks[0].Movies, view.Disks[0].Other));
        var list = await Titles(home);
        Assert.Equal((2, 14 * GB), (list.Total, list.Size));
        Assert.All(list.Titles, t => Assert.Equal(7 * GB, t.Size));
    }

    [Fact]
    public async Task A_disk_that_does_not_say_how_large_it_is_is_still_there()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco.mkv"), 7 * GB)], []);
        Room(home, _ => null);
        var disk = Assert.Single((await View(home)).Disks);
        Assert.Equal((DiskState.Unknown, null, null, null), (disk.State, disk.Free, disk.Total, disk.Other));
        Assert.Equal((7 * GB, 1), (disk.Movies, disk.Titles));
        // Making room doesn't need the number
        Assert.Single((await home.With<MakeRoom, RoomView>(r => r.Look(default))).Titles);
    }

    [Fact]
    public async Task A_folder_that_is_not_there_says_so_and_keeps_its_titles()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco.mkv"), 7 * GB)], []);
        var gone = Path.Combine(home.Root, "Gone");
        home.Library.All.Add(new("gone", gone, TitleKind.Movie, null, null));
        await home.Library.Add(Other, [new(Path.Combine(gone, "Past Lives (2023)", "Past Lives.mkv"), 9 * GB, new Names().Read("Past Lives"), [])], []);
        Room(home, _ => (100 * GB, 200 * GB));
        var view = await View(home);
        Assert.Equal([DiskState.Gone, DiskState.Fine], view.Disks.Select(d => d.State));
        Assert.Equal((9 * GB, gone), (view.Disks[0].Movies, Assert.Single(view.Disks[0].Folders).Path));
        Assert.Equal(16 * GB, view.Size);
    }

    [Fact]
    public async Task A_disk_that_sleeps_holds_up_nobody()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco.mkv"), 7 * GB)], []);
        using var wakes = new ManualResetEventSlim();
        var spots = home.App.Services.GetRequiredService<Spots>();
        (spots.Patience, spots.Room) = (TimeSpan.FromMilliseconds(200), p => { if (Disk.Inside(p, home.Series)) wakes.Wait(); return (100 * GB, 200 * GB); });
        var watch = Stopwatch.StartNew();
        var view = await View(home);
        Assert.InRange(watch.ElapsedMilliseconds, 0, 3000);
        Assert.Equal([DiskState.Fine, DiskState.Silent], view.Disks.Select(d => d.State));
        wakes.Set();
        // It is awake now, and what was silent is the same disk as the other
        for (var i = 0; i < 50 && view.Disks.Count > 1; i++) { await Task.Delay(20); view = await View(home); }
        Assert.Equal(DiskState.Fine, Assert.Single(view.Disks).State);
    }

    [Fact]
    public async Task What_came_lately_is_what_came_in_thirty_days()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco.mkv"), 7 * GB, home.Clock.Now.UtcDateTime.AddDays(-29))], []);
        await home.Library.Add(Other, [Made(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives.mkv"), 9 * GB, home.Clock.Now.UtcDateTime.AddDays(-31))], []);
        Room(home, _ => (100 * GB, 200 * GB));
        var disk = Assert.Single((await View(home)).Disks);
        Assert.Equal((7 * GB, 1), (disk.Lately, disk.LatelyTitles));
    }

    [Fact]
    public async Task The_list_comes_in_parts_and_in_every_order()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco 1080p.mkv"), 7 * GB, new(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc))], []);
        await home.Library.Add(Other, [Made(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives.mkv"), 9 * GB, new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc))], []);
        await home.Library.Add(Show, [Made(Path.Combine(home.Series, "Slow Horses (2022)", "S01E01.mkv"), 8 * GB, new(2026, 2, 1, 0, 0, 0, DateTimeKind.Utc))], []);
        async Task<string[]> In(string? sort, TitleKind? kind = null) => [.. (await Titles(home, kind, sort)).Titles.Select(t => t.Title.Id)];
        Assert.Equal([Other, Show, Film], await In(null));
        Assert.Equal([Film, Show, Other], await In("added"));
        Assert.Equal([Other, Show, Film], await In("oldest"));
        Assert.Equal([Film, Other, Show], await In("name"));
        Assert.Equal([Other, Film], await In("size", TitleKind.Movie));
        var part = await Titles(home, skip: 1, take: 1);
        Assert.Equal((Show, 3, 24 * GB), (Assert.Single(part.Titles).Title.Id, part.Total, part.Size));
        Assert.Equal((2, 16 * GB), ((await Titles(home, TitleKind.Movie, take: 1)).Total, (await Titles(home, TitleKind.Movie, take: 1)).Size));
        Assert.Empty((await Titles(home, skip: 30)).Titles);
    }

    [Fact]
    public async Task Make_room_goes_on_after_the_first_twelve_and_says_how_many_there_are()
    {
        await using var home = await Home.Open();
        for (var i = 0; i < 20; i++) await home.Library.Add($"m-90{i:00}", [Made(Path.Combine(home.Movies, $"Film {i} (2000)", $"Film {i}.mkv"), (i + 1) * GB)], []);
        Room(home, _ => (100 * GB, 900 * GB));
        var first = await home.With<MakeRoom, RoomView>(r => r.Look(default));
        Assert.Equal((12, 20, 210 * GB), (first.Titles.Count, first.Total, first.Size));
        var next = await home.With<MakeRoom, RoomView>(r => r.Look(default, 12, 12));
        Assert.Equal(20, first.Titles.Concat(next.Titles).Select(t => t.Title.Id).Distinct().Count());
        Assert.True(next.Titles[0].Size < first.Titles[^1].Size);
        // A title the movie database doesn't know is called like its folder, and isn't left out
        Assert.Equal("Film 19 (2000)", first.Titles[0].Title.Name);
        var many = await Assert.ThrowsAsync<Problem>(() => home.With<MakeRoom, RoomDone>(r => r.Take([.. Enumerable.Range(0, 61).Select(i => new RoomPick($"m-{i}", "x"))], default)));
        Assert.Equal("many", many.Code);
        Assert.Equal(20, home.Files(home.Movies).Count());
    }

    [Fact]
    public async Task A_disk_that_is_too_slow_says_so_and_nothing_can_be_chosen_blindly()
    {
        await using var home = await Home.Open();
        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco.mkv"), 7 * GB)], []);
        home.Library.Slow = TimeSpan.FromSeconds(5);
        // The disk itself answers here, and gets enough time for it on a busy computer. Only what it is asked about the title takes too long
        home.App.Services.GetRequiredService<Spots>().Patience = TimeSpan.FromSeconds(1);
        var title = Assert.Single((await home.With<MakeRoom, RoomView>(r => r.Look(default))).Titles);
        Assert.StartsWith("The disk didn't answer in time", title.Why, StringComparison.Ordinal);
        Assert.Equal((0, ""), (title.Frees, title.Seen));
    }

    [Fact]
    public async Task A_disk_that_is_asleep_or_gone_is_not_an_empty_library()
    {
        await using var home = await Home.Open();
        var spots = home.App.Services.GetRequiredService<Spots>();
        // Nothing in the library yet: nothing can go, and that is true
        spots.Patience = TimeSpan.FromMilliseconds(200);
        using var asleep = new ManualResetEventSlim();
        var room = spots.Room;
        spots.Room = path => { asleep.Wait(TimeSpan.FromSeconds(30)); return room(path); };
        Assert.Empty((await home.With<MakeRoom, RoomView>(r => r.Look(default))).Titles);

        await home.Library.Add(Film, [Made(Path.Combine(home.Movies, "Coco (2017)", "Coco.mkv"), 7 * GB)], []);
        var silent = await Assert.ThrowsAsync<Problem>(() => home.With<MakeRoom, RoomView>(r => r.Look(default)));
        Assert.Equal((503, "The disk with your library didn't answer in time. It may have been asleep. Try again in a moment."), (silent.Status, silent.Message));
        var kept = Assert.Single((await home.With<MakeRoom, RoomDone>(r => r.Take([new(Film, "whatever")], default))).Kept);
        Assert.StartsWith("The disk with your library didn't answer in time.", kept.Why, StringComparison.Ordinal);

        // Awake again, and the list is there
        asleep.Set();
        spots.Patience = TimeSpan.FromSeconds(10);
        Assert.Single((await home.With<MakeRoom, RoomView>(r => r.Look(default))).Titles);

        Directory.Delete(home.Movies, true);
        Directory.Delete(home.Series, true);
        var gone = await Assert.ThrowsAsync<Problem>(() => home.With<MakeRoom, RoomView>(r => r.Look(default)));
        Assert.Equal("movo can't find the folders of your library right now. Is the disk connected?", gone.Message);
    }
}
