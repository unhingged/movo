using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>movo stops at the worst moment. Whatever that is, a download never starts twice, nobody hears anything twice, and the request still arrives.</summary>
public sealed class CrashTests
{
    /// <summary>Breaks one save: right before it, or right after it.</summary>
    sealed class Crash : SaveChangesInterceptor
    {
        public int Saves, At = -1;
        public bool After, Happened;

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData e, InterceptionResult<int> result, CancellationToken cancel = default) => ++Saves == At && !After ? throw Now() : ValueTask.FromResult(result);
        public override ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData e, int result, CancellationToken cancel = default) => Saves == At && After && !Happened ? throw Now() : ValueTask.FromResult(result);

        Exception Now()
        {
            Happened = true;
            return new InvalidOperationException("movo stopped here");
        }
    }

    static async Task<(House, Crash)> Open()
    {
        var crash = new Crash();
        var h = await House.Open(s => s.ConfigureDbContext<Db>(o => o.AddInterceptors(crash)));
        return (h, crash);
    }

    /// <summary>The engine until all is quiet, with a restart whenever it broke, or after every single round.</summary>
    static async Task Work(House h, Crash crash, bool always)
    {
        for (var i = 0; i < 60; i++)
        {
            var before = crash.Happened;
            try { await h.Step(); }
            catch (InvalidOperationException) when (crash.Happened) { }

            if (always || crash.Happened != before) h.Restart();
            var now = h.Clock.Now;
            if (!await h.Db(db => db.Set<Request>().AnyAsync(r => r.DueAt <= now)) && !await h.Db(db => db.Set<Telling>().AnyAsync(t => t.After <= now))) return;
        }

        Assert.Fail("It never comes to rest.");
    }

    /// <summary>Downloads says each thing at least once: after a crash it says it again.</summary>
    static async Task Say<T>(House h, Crash crash, T what) where T : notnull
    {
        var before = crash.Happened;
        await h.Say(what);
        if (crash.Happened == before) return;
        h.Restart();
        await h.Say(what);
    }

    static async Task Story(House h, Crash crash, bool always, string id, Func<FakeDownloads.Row, IReadOnlyList<EpisodeRef>> brings)
    {
        h.Clock.Now += Course.UndoTime;
        await Work(h, crash, always);
        foreach (var d in h.Downloads.Rows.Values.OrderBy(d => d.Id).ToList())
        {
            await Say(h, crash, new DownloadMoved(d.Id, id, 50, 10_000_000, 60, false));
            await Say(h, crash, new DownloadFinished(d.Id, id));
            await Say(h, crash, new CheckNeeded(d.Id, id, "c1", "It is shorter than it should be."));
            await Say(h, crash, new DownloadLanded(d.Id, id, d.Order.Title.Id, [House.File($"/media/{d.Name}.mkv", 8, [.. brings(d)])]));
            await Work(h, crash, always);
        }

        await Work(h, crash, always);
        await h.Run();
    }

    static async Task Check(House h, string id, int downloads, string about)
    {
        Assert.True(await h.State(id) is RequestState.Ready, $"{about}: {await h.State(id)}");
        Assert.True(h.Downloads.Started.Count == downloads, $"{about}: {h.Downloads.Started.Count} downloads were started");
        Assert.True(h.Told(NoteKind.Ready).Count == 1, $"{about}: told {h.Told(NoteKind.Ready).Count} times that it is ready");
        Assert.True(h.Told(NoteKind.Check).Count == downloads, $"{about}: asked for {h.Told(NoteKind.Check).Count} checks");
        Assert.True(h.Told(NoteKind.Approved).Count == 1, about);
        Assert.Empty(h.Downloads.Said);
    }

    static async Task<string> Movie(House h)
    {
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        return id;
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_movie_survives_a_crash_at_every_save(bool after)
    {
        var saves = 0;
        foreach (var always in new[] { true, false })
        {
            var (h, crash) = await Open();
            await using var _ = h;
            var id = await Movie(h);
            crash.Saves = 0;
            await Story(h, crash, always, id, _ => []);
            await Check(h, id, 1, $"without a crash, a restart after every step: {always}");
            Assert.Single(h.Told(NoteKind.Ready));
            Assert.Single(h.Told(NoteKind.Check));
            saves = crash.Saves;
            Assert.InRange(saves, 10, 60);
        }

        await Parallel.ForEachAsync(Enumerable.Range(1, saves), new ParallelOptions { MaxDegreeOfParallelism = 6 }, async (n, _) =>
        {
            var (h, crash) = await Open();
            await using var _h = h;
            var id = await Movie(h);
            (crash.Saves, crash.At, crash.After) = (0, n, after);
            await Story(h, crash, false, id, _ => []);
            Assert.True(crash.Happened, $"No save {n} of {saves}");
            await Check(h, id, 1, $"a crash {(after ? "after" : "before")} save {n}");
        });
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Two_seasons_in_two_downloads_survive_a_crash_at_every_save(bool after)
    {
        static async Task<string> Ask(House h)
        {
            var id = await h.Ask(h.Aron, "s-95480", [1, 2]);
            await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
            return id;
        }

        static IReadOnlyList<EpisodeRef> Brings(FakeDownloads.Row d) => House.Season(d.Name.Contains("S01") ? 1 : 2);
        var saves = 0;
        foreach (var always in new[] { true, false })
        {
            var (h, crash) = await Open();
            await using var _ = h;
            var id = await Ask(h);
            crash.Saves = 0;
            await Story(h, crash, always, id, Brings);
            await Check(h, id, 2, $"without a crash, a restart after every step: {always}");
            saves = crash.Saves;
        }

        await Parallel.ForEachAsync(Enumerable.Range(1, saves), new ParallelOptions { MaxDegreeOfParallelism = 6 }, async (n, _) =>
        {
            var (h, crash) = await Open();
            await using var _h = h;
            var id = await Ask(h);
            (crash.Saves, crash.At, crash.After) = (0, n, after);
            await Story(h, crash, false, id, Brings);
            Assert.True(crash.Happened, $"No save {n} of {saves}");
            await Check(h, id, 2, $"a crash {(after ? "after" : "before")} save {n}");
        });
    }

    [Fact]
    public async Task The_answer_of_the_download_app_is_lost()
    {
        await using var h = await House.Open();
        var id = await Movie(h);
        h.Downloads.LosesAnswer = true;
        await h.Settle();
        h.Restart();
        h.Downloads.LosesAnswer = false;
        // While nobody can say what became of it, movo waits
        h.Downloads.Silent = true;
        await h.Later(TimeSpan.FromMinutes(2));
        Assert.Equal(FetchState.Handing, Assert.Single((await h.Request(id)).Fetches).State);
        h.Downloads.Silent = false;
        await h.Later(TimeSpan.FromMinutes(3));
        Assert.Equal("d1", Assert.Single((await h.Request(id)).Fetches).DownloadId);
        Assert.Single(h.Downloads.Started);
    }

    [Fact]
    public async Task An_event_is_quicker_than_the_answer()
    {
        await using var h = await House.Open();
        var id = await Movie(h);
        h.Downloads.OnStart = async d =>
        {
            await h.Say(new DownloadMoved(d.Id, id, 12, 1_000_000, 60, false));
            await h.Say(new DownloadFinished(d.Id, id));
        };
        await h.Settle();
        var f = Assert.Single((await h.Request(id)).Fetches);
        Assert.Equal((FetchState.Importing, "d1"), (f.State, f.DownloadId));
        Assert.Single((await h.Request(id)).Steps, s => s.Text == "The download started");
    }

    [Fact]
    public async Task Cancelled_in_the_moment_it_is_handed_over()
    {
        await using var h = await House.Open();
        var id = await Movie(h);
        h.Downloads.OnStart = async _ => await h.Nora.Send("POST", $"/api/requests/{id}/cancel").Read<string>();
        await h.Settle();
        await h.Settle();
        Assert.Equal(["remove d1"], h.Downloads.Said);
        Assert.Empty((await h.Request(id)).Fetches);
    }
}
