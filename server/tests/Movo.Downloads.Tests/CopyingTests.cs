using System.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>While a large film is copied: what the page says, what goes past it, and who it waits for.</summary>
public sealed class CopyingTests
{
    const string Large = "m-666277", Small = "m-354912", LargeName = "Past.Lives.2023.2160p.WEB-DL-LARGE", SmallName = "Coco.2017.1080p.WEB-DL-SMALL";
    static byte[] Film(int minutes, int more = 0) => [.. FakeFilm.Matroska(minutes, ["eng"]), .. new byte[more]];

    static async Task Until(Func<Task<bool>> there, string what)
    {
        for (var began = Stopwatch.GetTimestamp(); !await there(); await Task.Delay(20)) Assert.True(Stopwatch.GetElapsedTime(began) < TimeSpan.FromSeconds(20), what);
    }

    static async Task<(string Id, Task Copies)> Begun(Home home)
    {
        var id = await home.Start(Large, LargeName);
        home.Torrents.Finish((await home.Job(id)).AppId!, new() { [$"{LargeName}.mkv"] = Film(106, 48 << 20) });
        await home.Do<Runner>(r => r.Follow(default));
        // Somebody waits for their film, so the copy stands still after its first piece
        (home.Watched.Now, home.Watched.Waits) = (true, true);
        var copies = home.Do<Runner>(r => r.FileAll(default));
        await Until(async () => (await View(home, id)).Copy is { Percent: > 0 }, "the copy began");
        return (id, copies);
    }

    static async Task<DownloadView> View(Home home, string id) => (await home.With<Screens, DownloadsView>(s => s.Downloads(default))).Now.Single(d => d.Id == id);

    static async Task<string> Comes(Home home, string title, string name, byte[] film, string request)
    {
        var id = await home.Start(title, name, TorrentFile.Make(name, [4, 5, 6], "x"), request: request);
        home.Torrents.Finish((await home.Job(id)).AppId!, new() { [$"{name}.mkv"] = film });
        await home.Do<Runner>(r => r.Follow(default));
        return id;
    }

    [Fact]
    public async Task A_small_film_goes_past_a_large_one_and_the_page_says_what_happens()
    {
        await using var home = await Home.Open();
        Disk.OtherDisk.Value = home.Movies;
        var (large, copies) = await Begun(home);
        var small = await Comes(home, Small, SmallName, Film(105), "r2");
        var (first, second) = (await View(home, large), await View(home, small));
        Assert.Equal((DownloadState.Filing, $"Copying, {first.Copy!.Percent}%"), (first.State, first.Detail));
        Assert.InRange(first.Copy.Percent, 1, 60);
        Assert.Equal((null, "Waiting for another copy"), (second.Copy, second.Detail));
        Assert.Equal(first.Copy.Percent, (await home.With<IDownloads, CopyingView?>(d => Task.FromResult(d.Copying(large))))!.Percent);

        // The large one stands still until the small one is at it, or didn't get there
        var past = home.Do<Runner>(r => r.FilePast(default));
        await Until(async () => past.IsCompleted || await home.With<IDownloads, CopyingView?>(d => Task.FromResult(d.Copying(small))) is not null, "the small one began");
        (home.Watched.Now, home.Watched.Waits) = (false, false);
        await past;
        Assert.Equal(Stage.Landed, (await home.Job(small)).Stage);
        await copies;
        Assert.Equal(Stage.Landed, (await home.Job(large)).Stage);
        Assert.Equal([small, large], home.Said.OfType<DownloadLanded>().Select(l => l.DownloadId));
        Assert.Equal(2, home.InLibrary.Count());
    }

    [Fact]
    public async Task What_takes_longer_or_is_the_same_title_does_not_go_past_it()
    {
        await using var home = await Home.Open();
        Disk.OtherDisk.Value = home.Movies;
        var (large, copies) = await Begun(home);
        var larger = await Comes(home, Small, SmallName, Film(105, 64 << 20), "r2");
        var same = await Comes(home, Large, "Past.Lives.2023.1080p.WEB-DL-OTHER", Film(106), "r3");
        await home.Do<Runner>(r => r.FilePast(default)).WaitAsync(TimeSpan.FromSeconds(30));
        // It was looked at already, so a question about it doesn't wait for the large one
        Assert.Equal((Stage.Placing, Stage.Finished), ((await home.Job(larger)).Stage, (await home.Job(same)).Stage));
        (home.Watched.Now, home.Watched.Waits) = (false, false);
        await copies;
        await home.Round();
        Assert.All(await home.Jobs(), j => Assert.Equal(Stage.Landed, j.Stage));
        Assert.Equal(large, (await home.Jobs())[0].Id);
    }

    [Fact]
    public async Task A_copy_waits_for_whoever_watches_but_never_for_good()
    {
        await using var home = await Home.Open();
        Disk.OtherDisk.Value = home.Movies;
        var (large, copies) = await Begun(home);
        var at = (await View(home, large)).Copy!.Percent;
        await Task.Delay(1000);
        Assert.Equal(at, (await View(home, large)).Copy!.Percent);
        await Until(async () => (await View(home, large)).Copy is { } c && c.Percent > at, "it went on all the same");
        (home.Watched.Now, home.Watched.Waits) = (false, false);
        await copies;
    }

    [Theory, InlineData(0, null, "Copying, 0%"), InlineData(40, 2, "Copying, 40%, about 2 minutes"), InlineData(99, 1, "Copying, 99%, about a minute"), InlineData(3, 89, "Copying, 3%, about 89 minutes"), InlineData(3, 130, "Copying, 3%, about 2 hours")]
    public void It_says_how_far_it_is_in_plain_words(int percent, int? minutes, string says) => Assert.Equal(says, Screens.Says(new(percent, minutes)));

    // ---------- The download app is slow, because its disk has so much to do ----------

    sealed class Counting(IApp app) : AppDoor
    {
        public int Opened { get; private set; }
        public override Task<(IApp, AppFacts)> Open(AppKind kind, string address, string? user, string? password, string? key, CancellationToken cancel)
        {
            Opened++;
            return Task.FromResult((app, new AppFacts(address, "v5.3.2", "/downloads", null, true)));
        }
    }

    [Theory, InlineData(Apps.Slow, 1), InlineData("Nothing answers at this address.", 2)]
    public async Task One_that_is_only_slow_is_not_signed_in_to_again(string why, int opened)
    {
        await using var home = await Home.Open();
        var (door, saved) = (new Counting(home.Torrents), (await home.With<Where, SavedApps>(w => w.Apps())).All[0]);
        using var apps = new Apps(door, home.App.Services.GetRequiredService<Secrets>(), home.Clock);
        await apps.Open(saved);
        await Assert.ThrowsAsync<Problem>(() => apps.Try<bool>(saved, () => throw new Problem("no-answer", why)));
        Assert.Equal(why, apps.Silent(saved.Kind)?.Why.Message);
        await apps.Open(saved);
        Assert.Equal(opened, door.Opened);
    }

    [Fact]
    public async Task A_finished_film_is_not_stuck_because_the_app_is_silent_for_a_moment()
    {
        await using var home = await Home.Open();
        var id = await home.Start(Large, LargeName);
        home.Torrents.Finish((await home.Job(id)).AppId!, new() { [$"{LargeName}.mkv"] = Film(106) });
        await home.Do<Runner>(r => r.Follow(default));
        home.Torrents.Away = true;
        await home.Round();
        Assert.Null((await home.Job(id)).Stuck);
        home.Clock.Now += TimeSpan.FromSeconds(70);
        await home.Round();
        Assert.Equal(StuckCode.Client, (await home.Job(id)).Stuck);
        home.Torrents.Away = false;
        await home.Round();
        Assert.Equal(Stage.Landed, (await home.Job(id)).Stage);
    }

    sealed class Ticks : TimeProvider
    {
        public long At { get; set; } = 1;
        public override long TimestampFrequency => 1;
        public override long GetTimestamp() => At;
    }

    [Fact]
    public async Task The_time_left_comes_from_how_fast_it_really_goes()
    {
        await using var home = await Home.Open();
        await home.Start(Large, LargeName);
        var clock = new Ticks();
        using var copy = new Copies(home.App.Services.GetRequiredService<Live>(), clock).Begin((await home.Jobs())[0], 1000);
        await copy.Step(10, default);
        Assert.Equal(new(1, null), copy.View);
        clock.At += 10;
        await copy.Step(90, default);
        // 90 of 1000 in 10 seconds, so the other 900 take 100
        Assert.Equal(new(10, 2), copy.View);
        // It stood still for a minute
        clock.At += 60;
        await copy.Step(0, default);
        Assert.Equal(new(10, 3), copy.View);
        await copy.Step(900, default);
        Assert.Equal(99, copy.View.Percent);
    }
}
