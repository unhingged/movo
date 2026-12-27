using Movo.Contracts;
using Movo.Downloads;

namespace Movo.Tests;

/// <summary>"Pause downloads" in the menu: everything movo started, and what it starts later, until somebody presses "Resume downloads".</summary>
public sealed class PauseTests
{
    static async Task<string> State(Home home, string id) => home.Torrents.All[(await home.Job(id)).AppId!].State;

    [Fact]
    public async Task Pauses_what_movo_started_and_starts_later_and_nothing_else()
    {
        await using var home = await Home.Open();
        home.Torrents.All["mine"] = new("mine", "holiday-video", 0, 1, 5, null, "getting", "") { Category = "", Folder = "/downloads" };
        home.Torrents.All["theirs"] = new("theirs", "Added.By.Hand", 0, 1, 5, null, "getting", "") { Category = "movo", Folder = "/downloads" };
        var (runs, alone) = (await home.Start("m-666277", "Past.Lives.2023"), await home.Start("m-354912", "Coco.2017", request: "r2"));
        await home.Do<IDownloads>(d => d.Pause(alone));
        Assert.False(await home.With<IDownloads, bool>(d => d.AllPaused()));

        await home.Do<IDownloads>(d => d.PauseAll(true));
        Assert.True(await home.With<IDownloads, bool>(d => d.AllPaused()));
        var later = await home.Start("m-438631", "Dune.2021", request: "r3");
        await home.Round();
        foreach (var id in new[] { runs, alone, later }) Assert.Equal("paused", await State(home, id));
        Assert.True(home.Torrents.Added[^1].Paused);
        Assert.Equal(("getting", "getting"), (home.Torrents.All["mine"].State, home.Torrents.All["theirs"].State));

        // However long it takes, nothing looks stuck
        home.Clock.Now += TimeSpan.FromDays(3);
        await home.Round();
        Assert.All(await home.Jobs(), j => Assert.Null(j.Stuck));
        Assert.Empty(home.Said.OfType<DownloadStuck>());

        await home.Do<IDownloads>(d => d.PauseAll(false));
        await home.Round();
        Assert.Equal(("waiting", "waiting"), (await State(home, runs), await State(home, later)));
        // Somebody had paused this one on its own
        Assert.Equal("paused", await State(home, alone));
        await home.Do<IDownloads>(d => d.Resume(alone));
        Assert.Equal("waiting", await State(home, alone));
        Assert.All(await home.Jobs(), j => Assert.Null(j.Stuck));
    }

    [Fact]
    public async Task Somebody_lets_one_go_on_while_the_others_wait()
    {
        await using var home = await Home.Open();
        var (one, two) = (await home.Start("m-666277", "Past.Lives.2023"), await home.Start("m-354912", "Coco.2017", request: "r2"));
        await home.Do<IDownloads>(d => d.PauseAll(true));
        await home.Do<IDownloads>(d => d.Resume(one));
        await home.Round();
        await home.Round();
        Assert.Equal(("waiting", "paused"), (await State(home, one), await State(home, two)));
        // Pressing it again means all of them again
        await home.Do<IDownloads>(d => d.PauseAll(true));
        Assert.Equal("paused", await State(home, one));
    }

    [Theory, InlineData("all or nothing"), InlineData("pause for all saved")]
    public async Task A_power_cut_or_an_app_that_is_away_changes_nothing(string step)
    {
        await using var home = await Home.Open();
        var (one, two) = (await home.Start("m-666277", "Past.Lives.2023"), await home.Start("m-354912", "Coco.2017", request: "r2"));
        home.Torrents.Away = true;
        await home.Do<IDownloads>(d => d.PauseAll(true));
        Assert.Equal("waiting", await State(home, one));
        home.Torrents.Away = false;
        await home.Round();
        Assert.Equal(("paused", "paused"), (await State(home, one), await State(home, two)));

        home.Between.Cut = s => { if (s == step) throw new PowerCut(); };
        await Assert.ThrowsAsync<PowerCut>(() => home.Do<IDownloads>(d => d.PauseAll(false)));
        home.Between.Cut = null;
        await home.Round();
        Assert.Equal(("waiting", "waiting"), (await State(home, one), await State(home, two)));
        Assert.All(await home.Jobs(), j => Assert.Null(j.Held));
    }
}
