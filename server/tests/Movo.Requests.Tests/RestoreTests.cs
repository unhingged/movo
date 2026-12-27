using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>Telling people exactly once, and finding the way again after a backup took the place of the database.</summary>
public sealed class RestoreTests
{
    /// <summary>Breaks right before or right after a note was taken, and says whether somebody held the database meanwhile.</summary>
    sealed class ShakyNotify(IDbContextFactory<Db> dbs) : INotify
    {
        public List<Note> Took { get; } = [];
        public int Breaks;
        public bool After;

        public async Task Tell(Note note, CancellationToken cancel = default)
        {
            var now = Breaks-- > 0;
            if (now && !After) throw new HttpRequestException("away");
            // With a write open around the call this would wait until it fails
            await using var db = await dbs.CreateDbContextAsync(cancel);
            db.Settings.Add(new() { Key = $"told-{Ids.New()}", Json = "{}" });
            await db.SaveChangesAsync(cancel);
            Took.Add(note);
            if (now) throw new HttpRequestException("movo stopped here");
        }

        public Task<bool> CanWrite(CancellationToken cancel = default) => Task.FromResult(false);
        public Task Write(Letter letter, CancellationToken cancel = default) => Task.CompletedTask;
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_note_is_neither_lost_nor_doubled(bool after)
    {
        await using var h = await House.Open(s => s.Replace(ServiceDescriptor.Singleton<INotify, ShakyNotify>()));
        var notify = (ShakyNotify)h.App.Services.GetRequiredService<INotify>();
        (notify.Breaks, notify.After) = (1, after);
        await h.Ask(h.Aron, "m-666277");
        await h.Settle();
        h.Restart();
        Assert.Equal(after ? 1 : 0, notify.Took.Count);
        await h.Later(TimeSpan.FromMinutes(1));
        await h.Later(TimeSpan.FromMinutes(5));
        Assert.Equal(after ? 2 : 1, notify.Took.Count);
        Assert.NotNull(Assert.Single(notify.Took.Select(n => n.Key).Distinct()));
        Assert.Equal(0, await h.Db(db => db.Set<Telling>().CountAsync()));
    }

    [Fact]
    public async Task Undo_leaves_an_older_note_that_waits_for_another_try()
    {
        await using var h = await House.Open(s => s.Replace(ServiceDescriptor.Singleton<INotify, ShakyNotify>()));
        var notify = (ShakyNotify)h.App.Services.GetRequiredService<INotify>();
        var id = await h.Ask(h.Aron, "m-666277");
        notify.Breaks = 1;
        await h.Settle();
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Nora.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        await h.Later(TimeSpan.FromMinutes(2));
        Assert.Equal(NoteKind.Asked, Assert.Single(notify.Took).Kind);
    }

    [Theory]
    [InlineData(NoteKind.Ready, 20, true)]
    [InlineData(NoteKind.Ready, 25, false)]
    [InlineData(NoteKind.Stuck, 25, false)]
    [InlineData(NoteKind.Question, 25, true)]
    [InlineData(NoteKind.Asked, 24 * 5, true)]
    [InlineData(NoteKind.Asked, 24 * 6, false)]
    public async Task After_a_long_stop_only_news_is_told(NoteKind kind, int hours, bool told)
    {
        await using var h = await House.Open();
        await h.Db(async db =>
        {
            db.Add(new Telling { At = h.Clock.Now, After = h.Clock.Now, Note = new(kind, ["aron"], "Something", Key: "k") });
            return await db.SaveChangesAsync();
        });
        await h.Later(TimeSpan.FromHours(hours));
        Assert.Equal(told ? 1 : 0, h.Told(kind).Count);
        Assert.Equal(0, await h.Db(db => db.Set<Telling>().CountAsync()));
    }

    // ---------- A backup ----------

    /// <summary>A movie on its way, and then the backup of just that moment is put back.</summary>
    static async Task<(House H, string Id, FakeDownloads.Row Row)> Restored()
    {
        var h = await House.Open();
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        var row = Assert.Single(h.Downloads.Started);
        await h.Say(new DownloadMoved(row.Id, id, 40, 10_000_000, 60, false));
        await h.Say(new DataRestored());
        h.Restart();
        return (h, id, row);
    }

    static Task Scanned(House h, string titleId, params EpisodeRef[] episodes) =>
        h.Library.Add(titleId, [House.File("/media/found.mkv", 8, episodes)], []);

    [Fact]
    public async Task It_still_runs()
    {
        var (h, id, row) = await Restored();
        await using var _ = h;
        await h.Later(Ears.LibraryTime);
        Assert.Equal(RequestState.Downloading, await h.State(id));
        await h.Land(row);
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(id));
        Assert.Single(h.Downloads.Started);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task It_landed_long_ago(bool said)
    {
        var (h, id, _) = await Restored();
        await using var _h = h;
        await Scanned(h, "m-666277");
        if (said) await h.Say(new LibraryChanged(["m-666277"]));
        else await h.Later(Ears.LibraryTime);
        Assert.Equal(RequestState.Ready, await h.State(id));
        await h.Later(TimeSpan.FromHours(1));
        Assert.Single(h.Downloads.Started);
        // The app may still share it, so movo leaves it there
        Assert.Empty(h.Downloads.Said);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task The_download_is_gone(bool said)
    {
        var (h, id, row) = await Restored();
        await using var _ = h;
        h.Downloads.Rows.Clear();
        if (said) await h.Say(new DownloadFailed(row.Id, id, "Somebody removed it."));
        await h.Run();
        // Not before the library was read
        Assert.Single(h.Downloads.Started);
        await h.Later(Ears.LibraryTime);
        // Being gone says nothing against the release
        Assert.Equal([row.Name, row.Name], h.Downloads.Started.Select(s => s.Name));
        Assert.Equal(0, await h.Db(db => db.Set<Refusal>().CountAsync()));
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task Downloads_cant_say_yet()
    {
        var (h, id, _) = await Restored();
        await using var _h = h;
        h.Downloads.Silent = true;
        await h.Later(Ears.LibraryTime);
        await h.Later(TimeSpan.FromMinutes(5));
        Assert.NotNull((await h.Request(id)).CompareAt);
        h.Downloads.Silent = false;
        await h.Later(TimeSpan.FromMinutes(5));
        Assert.Null((await h.Request(id)).CompareAt);
        Assert.Single(h.Downloads.Started);
    }

    [Fact]
    public async Task From_before_it_was_handed_over()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Say(new DataRestored());
        await h.Settle();
        Assert.Empty(h.Downloads.Started);
        await Scanned(h, "m-666277");
        await h.Later(Ears.LibraryTime);
        Assert.Equal(RequestState.Ready, await h.State(id));
        Assert.Empty(h.Downloads.Started);
    }

    [Fact]
    public async Task One_of_two_seasons_is_here()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Nora, "s-95480", [1, 2]);
        await h.Settle();
        await h.Say(new DataRestored());
        h.Downloads.Rows.Clear();
        await Scanned(h, "s-95480", House.Season(1));
        await h.Later(Ears.LibraryTime);
        // Only the other one is started again
        Assert.Equal(3, h.Downloads.Started.Count);
        Assert.Contains("S02", h.Downloads.Started.Last().Name);
        var row = h.Downloads.Started.Last();
        await h.Land(row, House.Season(2));
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(id));
    }

    [Fact]
    public async Task What_waits_for_a_yes_goes_on_waiting()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Say(new DataRestored());
        await h.Later(Ears.LibraryTime);
        Assert.Equal(RequestState.Asked, await h.State(id));
        Assert.Equal(0, await h.Db(db => db.Set<Telling>().CountAsync()));
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task What_is_here_already_isnt_looked_for()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Nora, "m-666277");
        await Scanned(h, "m-666277");
        await h.Settle();
        Assert.Equal(RequestState.Ready, await h.State(id));
        Assert.Empty(h.Releases.Searches);
        Assert.Empty(h.Downloads.Started);
    }

    [Fact]
    public async Task Check_again_makes_a_round()
    {
        await using var h = await House.Open();
        var health = h.App.Services.GetServices<IHealth>().OfType<RequestHealth>().Single();
        h.Clock.Now += TimeSpan.FromMinutes(6);
        Assert.Equal((HealthLevel.Broken, null), (Assert.Single(await health.Look()).Level, (await health.Look())[0].Path));
        var asked = health.Check();
        await h.Step();
        await asked;
        // While they move there is nothing to say
        Assert.Empty(await health.Look());
    }
}
