using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>Filing, the scan and people work on the same titles at the same moment.</summary>
public class CrossingTests
{
    static readonly TimeSpan Soon = TimeSpan.FromSeconds(20);

    /// <summary>Holds back the first question that fits. Reached says that movo waits for it now, Go lets it through.</summary>
    static (Task Reached, Action Go) HoldBack(Home home, string question)
    {
        TaskCompletionSource reached = new(TaskCreationOptions.RunContinuationsAsynchronously), go = new(TaskCreationOptions.RunContinuationsAsynchronously);
        home.Tmdb.Before = q => q.StartsWith(question, StringComparison.Ordinal) && reached.TrySetResult() ? go.Task : Task.CompletedTask;
        return (reached.Task, () => go.TrySetResult());
    }

    [Fact]
    public async Task A_count_that_waits_for_TMDB_holds_up_nobody_and_counts_what_is_there_in_the_end()
    {
        await using var home = await Home.Start();
        var first = home.Movie("The Quiet Harbor (2021)/The.Quiet.Harbor.2021.1080p.mkv", 2);
        home.Episode("Low Tide/Season 1/Low.Tide.S01E01.mkv");
        await home.Both();
        var film = await home.TitleOf(first);
        await home.Data(db => db.Set<HeldTitle>().Where(t => t.TitleId == film).ExecuteDeleteAsync());
        home.Clock.Ahead += TimeSpan.FromDays(60);

        var (reached, go) = HoldBack(home, "tv/201");
        var slow = Task.Run(() => home.Library.Count(["s-201", film!], default));
        await reached.WaitAsync(Soon);
        var second = home.Movie("The Quiet Harbor (2021)/The.Quiet.Harbor.2021.2160p.mkv", 5);
        await home.Library.Add(film!, [new(second, 5_000_000_000, (await home.Rows()).Single(r => r.Path == first).Facts with { Resolution = 2160 }, [])], []).WaitAsync(Soon);
        Assert.False(slow.IsCompleted);
        go();
        await slow.WaitAsync(Soon);

        var held = await home.Data(db => db.Set<HeldTitle>().SingleAsync(t => t.TitleId == film));
        Assert.Equal((7_000_000_000, 2160), (held.Size, held.Resolution));
    }

    [Fact]
    public async Task The_scan_never_writes_over_what_a_person_said_meanwhile()
    {
        await using var home = await Home.Start();
        var odd = home.Movie("holiday 2019 kids beach.mkv", 1);
        await home.Both();
        var set = (await home.Rows()).Single().SetId;
        await home.Scan.Answer(set, null, default);
        await home.Scan.TakeBack(set, default);
        Assert.Equal(FileState.New, (await home.Rows()).Single().State);
        home.Clock.Ahead += TimeSpan.FromDays(60);

        var (reached, go) = HoldBack(home, "search");
        var look = Task.Run(home.Look);
        await reached.WaitAsync(Soon);
        await home.Scan.Answer(set, "m-102", default).WaitAsync(Soon);
        go();
        await look.WaitAsync(Soon);

        Assert.Equal((FileState.Held, "m-102"), ((await home.Rows()).Single().State, await home.TitleOf(odd)));
        Assert.NotNull(await home.Library.Of("m-102"));
    }

    [Fact]
    public async Task The_same_thing_said_several_times_at_once_is_done_once()
    {
        await using var home = await Home.Start();
        var harbor = home.Movie("the quiet harbor.mkv", 2);
        await home.Both();
        var (nora, row) = (await home.App.SignIn("Nora", Role.Owner), (await home.Rows()).Single());
        var extra = Path.Combine(Path.GetDirectoryName(home.Movies)!, "Extra");
        for (var i = 0; i < 12; i++)
        {
            await home.Data(db => db.Set<FileSet>().ExecuteDeleteAsync());
            await home.Data(db => db.Set<HeldTitle>().ExecuteDeleteAsync());
            var said = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Task.Run(() => nora.Send("PUT", $"/api/library/unsure/{row.SetId}", new UnsureAnswer("m-102")))));
            Assert.All(said, s => Assert.True(s.IsSuccessStatusCode, $"{(int)s.StatusCode}"));

            await home.Data(db => db.Set<HeldRow>().ExecuteDeleteAsync());
            await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Task.Run(() => home.Library.Add("m-102", [new(harbor, 2_000_000_000, row.Facts, [])], []))));
            Assert.Equal("m-102", await home.TitleOf(harbor));

            Directory.CreateDirectory($"{extra} {i}");
            var added = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Task.Run(() => nora.Send("POST", "/api/library/folders?read=false", new LibraryFolderForm($"{extra} {i}", TitleKind.Movie, null)))));
            Assert.Equal([200, 422, 422, 422, 422, 422], added.Select(a => (int)a.StatusCode).Order());
        }

        Assert.Equal(1, await home.Data(db => db.Set<HeldTitle>().CountAsync()));
    }
}
