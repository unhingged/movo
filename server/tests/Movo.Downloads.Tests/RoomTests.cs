using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>"Make room" deletes titles for good. Only what somebody saw and chose, only where it helps, and the answer says what really happened.</summary>
public sealed class RoomTests
{
    const string Film = "m-354912", Other = "m-666277", Show = "s-95480";

    static async Task Has(Home home, string id, params string[] files)
    {
        var held = new List<HeldFile>();
        foreach (var f in files)
        {
            var path = Path.Combine(home.Root, f);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllTextAsync(path, f);
            held.Add(new(path, f.Length, new Names().Read(Path.GetFileName(f)), []));
        }

        await home.Library.Add(id, held, []);
    }

    static Task<RoomView> Look(Home home) => home.With<MakeRoom, RoomView>(r => r.Look(default));
    static Task<RoomDone> Take(Home home, params RoomTitle[] picks) => home.With<MakeRoom, RoomDone>(r => r.Take([.. picks.Select(p => new RoomPick(p.Title.Id, p.Seen))], default));

    [Fact]
    public async Task What_was_chosen_goes_and_the_rest_stays()
    {
        await using var home = await Home.Open();
        await Has(home, Film, "Movies/Coco (2017)/Coco (2017) 1080p.mkv");
        await Has(home, Other, "Movies/Past Lives (2023)/Past Lives (2023).mkv");
        var room = await Look(home);
        // The largest comes first
        Assert.Equal([Other, Film], room.Titles.Select(t => t.Title.Id));
        Assert.All(room.Titles, t => Assert.Null(t.Why));

        var done = await Take(home, room.Titles[1]);
        Assert.Equal(["Coco"], done.Gone);
        Assert.Empty(done.Kept);
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.Files(home.Movies));
        Assert.Null(await home.Library.Of(Film));
        // Requests that waited for room hear it
        Assert.Single(home.Said.OfType<DownloadFreed>());
    }

    [Fact]
    public async Task A_title_on_two_disks_stays_whole()
    {
        await using var home = await Home.Open();
        await Has(home, Show, "Series/Slow Horses (2022)/Season 01/Slow Horses - S01E01.mkv", "Series/Slow Horses (2022)/Season 02/Slow Horses - S02E01.mkv");
        Disk.OtherDisk.Value = Path.Combine(home.Series, "Slow Horses (2022)", "Season 02");
        var title = Assert.Single((await Look(home)).Titles);
        Assert.Equal((0, "Part of it is on another disk. Delete it on its own page"), (title.Frees, title.Why));

        var done = await Take(home, title);
        Assert.Empty(done.Gone);
        Assert.StartsWith("Part of it is on another disk.", Assert.Single(done.Kept).Why, StringComparison.Ordinal);
        Assert.Equal(2, home.Files(home.Series).Count());
        Assert.Empty(home.Said.OfType<DownloadFreed>());
    }

    [Theory, InlineData("size"), InlineData("same size"), InlineData("gone")]
    public async Task What_changed_since_the_list_was_shown_stays(string way)
    {
        await using var home = await Home.Open();
        await Has(home, Film, "Movies/Coco (2017)/Coco (2017) 1080p.mkv");
        var seen = Assert.Single((await Look(home)).Titles);
        var path = Path.Combine(home.Movies, "Coco (2017)", "Coco (2017) 1080p.mkv");
        if (way == "size") { await home.Library.Add(Film, [new(path, 900, new Names().Read("Coco.2017.2160p"), [])], []); await File.WriteAllTextAsync(path, new string('x', 900)); }
        else if (way == "same size") { File.Delete(path); await File.WriteAllTextAsync(path, new string('x', (int)seen.Size)); File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddMinutes(1)); }
        else { File.Delete(path); home.Library.Holdings.Clear(); }

        var done = await Take(home, seen);
        Assert.Empty(done.Gone);
        Assert.StartsWith(way == "gone" ? "It isn't in the library any more." : "It changed since you opened this list", Assert.Single(done.Kept).Why, StringComparison.Ordinal);
        Assert.Equal(way != "gone", File.Exists(path));
    }

    [Fact]
    public async Task When_a_file_cannot_go_the_answer_names_it_and_the_next_title_still_goes()
    {
        await using var home = await Home.Open();
        await Has(home, Film, "Movies/Coco (2017)/Coco (2017) 1080p.mkv");
        await Has(home, Other, "Movies/Past Lives (2023)/Past Lives (2023).mkv");
        home.Library.Stuck.Add(Path.Combine(home.Movies, "Coco (2017)", "Coco (2017) 1080p.mkv"));

        var done = await Take(home, [.. (await Look(home)).Titles]);
        Assert.Equal(["Past Lives"], done.Gone);
        Assert.Equal(new("Coco", "Coco (2017) 1080p.mkv: movo isn't allowed to delete it."), Assert.Single(done.Kept));
        Assert.Equal(["Movies/Coco (2017)/Coco (2017) 1080p.mkv"], home.Files(home.Movies));
    }

    [Fact]
    public async Task What_a_download_app_still_shares_promises_no_room()
    {
        await using var home = await Home.Open();
        await Has(home, Film, "Movies/Coco (2017)/Coco (2017) 1080p.mkv");
        home.Library.Shared.Add(Path.Combine(home.Movies, "Coco (2017)", "Coco (2017) 1080p.mkv"));
        var title = Assert.Single((await Look(home)).Titles);
        Assert.Equal((0, "Deleting it frees nothing, because a download app still shares the same file"), (title.Frees, title.Why));
    }

    [Fact]
    public async Task A_title_that_is_being_filed_stays()
    {
        await using var home = await Home.Open();
        await Has(home, Other, "Movies/Past Lives (2023)/Past Lives (2023) 720p.mkv");
        var seen = Assert.Single((await Look(home)).Titles);
        var id = await home.Start(Other, "Past.Lives.2023");
        await home.With<Db, int>(async db => { (await db.Set<Job>().FindAsync(id))!.Stage = Stage.Placing; return await db.SaveChangesAsync(); });

        Assert.Equal("movo is putting files of it in place right now", Assert.Single((await Look(home)).Titles).Why);
        Assert.StartsWith("movo is putting files of it in place", Assert.Single((await Take(home, seen)).Kept).Why, StringComparison.Ordinal);
        Assert.Single(home.Files(home.Movies));
    }

    [Fact]
    public async Task Two_people_press_at_the_same_moment()
    {
        await using var home = await Home.Open();
        await Has(home, Film, "Movies/Coco (2017)/Coco (2017) 1080p.mkv");
        await Has(home, Other, "Movies/Past Lives (2023)/Past Lives (2023).mkv");
        var seen = (await Look(home)).Titles.Single(t => t.Title.Id == Film);
        var both = await Task.WhenAll(Take(home, seen), Take(home, seen));
        Assert.Equal(["Coco"], both.SelectMany(d => d.Gone));
        Assert.Equal("It isn't in the library any more.", Assert.Single(both.SelectMany(d => d.Kept)).Why);
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.Files(home.Movies));
    }

    [Theory, InlineData(Role.Owner, 200), InlineData(Role.Admin, 200), InlineData(Role.Member, 403), InlineData(Role.Viewer, 403)]
    public async Task Only_owners_and_admins_may_delete(Role role, int status)
    {
        await using var home = await Home.Open();
        await Has(home, Film, "Movies/Coco (2017)/Coco (2017) 1080p.mkv");
        var seen = Assert.Single((await Look(home)).Titles);
        var one = await home.App.SignIn("Somebody", role);
        Assert.Equal(status, (int)(await one.Send("GET", "/api/files/room")).StatusCode);
        Assert.Equal(status, (int)(await one.Send("POST", "/api/files/room", new RoomPress([new(Film, seen.Seen)]))).StatusCode);
        Assert.Equal(status == 200 ? 0 : 1, home.Files(home.Movies).Count());
    }
}
