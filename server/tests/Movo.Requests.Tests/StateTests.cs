using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>Every event in every state. Each is said twice, because Downloads says things at least once.</summary>
public sealed class StateTests
{
    public enum Where { Asked, Searching, Nothing, Held, Handing, Downloading, Stalled, Paused, NoClient, Importing, Checking, Ready, Declined, Cancelled, Leaving }
    public enum Event { Moved, Finished, Stalled, NoClient, NoSpace, Freed, Failed, Check, Landed, LandedElsewhere }

    static async Task<(string Id, string Download)> Bring(House h, Where to)
    {
        var id = await h.Ask(h.Aron, "m-666277");
        if (to is Where.Asked) { await h.Settle(); return (id, "d1"); }
        if (to is Where.Nothing) h.Releases.Has.RemoveAll(x => !x.Name.Contains("720p"));
        if (to is Where.Handing) h.Downloads.LosesAnswer = true;
        if (to is Where.Held) h.Downloads.Free = 1;
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        h.Clock.Now += Course.UndoTime;
        if (to is Where.Searching) { await h.Step(); return (id, "d1"); }
        await h.Run();
        h.Downloads.LosesAnswer = false;
        if (to is Where.Nothing or Where.Held or Where.Handing) return (id, "d1");

        await h.Say(new DownloadMoved("d1", id, 40, 5_000_000, 900, false));
        if (to is Where.Stalled) await h.Say(new DownloadStuck("d1", id, StuckCode.Stalled, "Nobody shares it."));
        if (to is Where.Paused) { await h.Nora.Send("POST", $"/api/requests/{id}/pause").Read<string>(); await h.Run(); }
        if (to is Where.NoClient) await h.Say(new DownloadStuck("d1", id, StuckCode.Client, "qBittorrent doesn't answer."));
        if (to is Where.Importing or Where.Checking or Where.Ready) await h.Say(new DownloadFinished("d1", id));
        if (to is Where.Checking) await h.Say(new CheckNeeded("d1", id, "c1", "It is too short."));
        if (to is Where.Ready) await h.Say(new DownloadLanded("d1", id, "m-666277", [House.File("/media/a.mkv", 8)]));
        if (to is Where.Declined) await h.Nora.Send("POST", $"/api/requests/{id}/decline", new DeclineRequest(null)).Read<string>();
        if (to is Where.Cancelled) await h.Nora.Send("POST", $"/api/requests/{id}/cancel").Read<string>();
        if (to is Where.Leaving) { h.Downloads.Silent = true; await h.Nora.Send("POST", $"/api/requests/{id}/decline", new DeclineRequest(null)).Read<string>(); }
        if (to is Where.Leaving) await h.Settle();
        else if (to is not (Where.Declined or Where.Cancelled)) await h.Run();
        return (id, "d1");
    }

    /// <summary>Copying a large film can take an hour. Until it begins, and for an older app, it says what it said before.</summary>
    [Fact]
    public async Task While_it_is_copied_everybody_who_waits_sees_how_far_it_is()
    {
        await using var h = await House.Open();
        var (id, _) = await Bring(h, Where.Importing);
        Assert.Empty(await h.Aron.Send("GET", "/api/requests/progress").Read<RequestProgress[]>());
        h.Downloads.Copies["d1"] = new(40, 2);
        foreach (var (who, sees) in new[] { (h.Aron, id), (h.Nora, id), (h.Lili, "") })
            Assert.Equal((sees, new CopyingView(40, 2)), Assert.Single(await who.Send("GET", "/api/requests/progress").Read<RequestProgress[]>()) is var p ? (p.Id, p.Copy) : default);
        Assert.Equal((RequestState.Importing, new CopyingView(40, 2)), (await h.Aron.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).Request is var r ? (r.State, r.Copy) : default);
        Assert.Equal(new(40, 2), Assert.Single((await h.Aron.Send("GET", "/api/requests").Read<RequestLists>()).Moving.Lines).Copy);

        await h.Say(new DownloadLanded("d1", id, "m-666277", [House.File("/media/a.mkv", 8)]));
        await h.Run();
        Assert.Empty(await h.Aron.Send("GET", "/api/requests/progress").Read<RequestProgress[]>());
    }

    static Task Say(House h, Event e, string id, string download) => e switch
    {
        Event.Moved => h.Say(new DownloadMoved(download, id, 55, 9_000_000, 300, false)),
        Event.Finished => h.Say(new DownloadFinished(download, id)),
        Event.Stalled => h.Say(new DownloadStuck(download, id, StuckCode.Stalled, "Nobody shares it.")),
        Event.NoClient => h.Say(new DownloadStuck(download, id, StuckCode.Client, "qBittorrent doesn't answer.")),
        Event.NoSpace => h.Say(new DownloadStuck(download, id, StuckCode.Space, "The disk is full.")),
        Event.Freed => h.Say(new DownloadFreed(download, id)),
        Event.Failed => h.Say(new DownloadFailed(download, id, "The archive is broken.")),
        Event.Check => h.Say(new CheckNeeded(download, id, "c1", "It is too short.")),
        Event.Landed => h.Say(new DownloadLanded(download, id, "m-666277", [House.File("/media/a.mkv", 8)])),
        _ => h.Say(new DownloadLanded(download, id, "m-496243", [House.File("/media/b.mkv", 8)])),
    };

    /// <summary>What a page shows afterwards. Null: nothing changed at all.</summary>
    static (RequestState State, StuckCode? Stuck)? Then(Where w, Event e)
    {
        // Nothing is on its way, or it is over
        if (w is Where.Asked or Where.Searching or Where.Nothing or Where.Held or Where.Ready) return null;
        // Out of sight, but heard, so Undo goes back to what is true
        if (w is Where.Declined or Where.Leaving) return (RequestState.Declined, null);
        // Downloads knows it, so it is the one that was handed over
        var importing = w is Where.Importing or Where.Checking;
        var was = w switch { Where.Stalled => StuckCode.Stalled, Where.NoClient => StuckCode.Client, Where.Checking => StuckCode.Check, _ => (StuckCode?)null };
        return e switch
        {
            Event.Moved => importing ? null : (RequestState.Downloading, null),
            Event.Finished => importing ? null : (RequestState.Importing, null),
            Event.Stalled => importing ? null : (RequestState.Downloading, StuckCode.Stalled),
            Event.NoClient => (importing ? RequestState.Importing : RequestState.Downloading, StuckCode.Client),
            // It never began, so nothing is downloading
            Event.NoSpace => (importing ? RequestState.Importing : w is Where.Handing ? RequestState.Found : RequestState.Downloading, StuckCode.Space),
            Event.Freed => (importing ? RequestState.Importing : RequestState.Downloading, null),
            Event.Failed or Event.LandedElsewhere => (RequestState.Approved, null),
            Event.Check => (RequestState.Importing, StuckCode.Check),
            _ => (RequestState.Ready, null),
        };
    }

    static async Task<string> Picture(House h, string id)
    {
        var r = await h.Request(id);
        return JsonSerializer.Serialize(new { r.State, r.Stuck, r.Looking, r.LookAt, r.Paused, Pieces = r.Pieces.Count, Steps = r.Steps.Count, r.DoneAt, Fetches = r.Fetches.OrderBy(f => f.At).Select(f => new { f.Id, f.State, f.Percent, f.Stuck, f.CheckId, f.StalledAt, Leaves = f.LeaveAt, f.DownloadId, f.Paused }) }, Json.Options);
    }

    /// <summary>How many classes share the states. Tests in one class wait for each other, and classes don't.</summary>
    const int Parts = 4;

    /// <summary>Every event in the states of one part. All parts together are every state.</summary>
    public static TheoryData<Where, Event> Part(int part)
    {
        var some = new TheoryData<Where, Event>();
        foreach (var w in Enum.GetValues<Where>().Where(w => (int)w % Parts == part)) foreach (var e in Enum.GetValues<Event>()) some.Add(w, e);
        return some;
    }

    internal static async Task AnyEvent(Where w, Event e)
    {
        await using var h = await House.Open();
        var (id, d) = await Bring(h, w);
        var before = await Picture(h, id);
        await Say(h, e, id, d);
        var after = await Picture(h, id);
        var r = await h.Request(id);
        if (Then(w, e) is not { } want) Assert.Equal(before, after);
        else if (w is Where.Cancelled) Assert.NotNull(r.GoneAt);
        else Assert.Equal(want, (r.State, r.Trouble()?.Code));

        // A second time changes nothing, and tells nobody
        var notes = await h.Db(db => db.Set<Telling>().CountAsync());
        await Say(h, e, id, d);
        Assert.Equal(after, await Picture(h, id));
        Assert.Equal(notes, await h.Db(db => db.Set<Telling>().CountAsync()));

        // Whatever happened, nothing is standing still without a reason, and no release was started twice
        h.Downloads.Silent = false;
        h.Downloads.Free = 1_000_000_000_000;
        await h.Later(TimeSpan.FromMinutes(15));
        await Say(h, e, id, d);
        await h.Run();
        Assert.Equal(h.Downloads.Started.Count, h.Downloads.Started.Select(x => x.Name).Distinct().Count());
        r = await h.Request(id);
        if (w is Where.Asked) Assert.Equal(RequestState.Asked, r.State);
        else if (w is Where.Declined or Where.Leaving) Assert.Equal((RequestState.Declined, 0), (r.State, r.Fetches.Count(f => f.State is not FetchState.Landed)));
        else if (w is Where.Cancelled) Assert.DoesNotContain(r.Fetches, f => f.State is not FetchState.Landed);
        else if (w is Where.Nothing) Assert.Equal(RequestState.Nothing, r.State);
        else if (w is Where.Paused && e is Event.Failed or Event.LandedElsewhere)
        {
            // The next best is ready to go, and waits like the first one did
            Assert.Equal((RequestState.Found, true, 1), (r.State, r.IsPaused(), h.Downloads.Started.Count));
            await h.Nora.Send("POST", $"/api/requests/{id}/resume").Read<string>();
            await h.Run();
            Assert.Equal((RequestState.Downloading, 2), (await h.State(id), h.Downloads.Started.Count));
        }
        else if (e is Event.NoSpace && r.State is RequestState.Found) Assert.True(r.Trouble() is { Unfinished: true });
        else Assert.True(r.State is RequestState.Downloading or RequestState.Importing or RequestState.Ready, $"{r.State} after {e} in {w}");
        Assert.True(h.Told(NoteKind.Ready).Count <= 1 && h.Told(NoteKind.Check).Count <= 1);
    }

    internal static async Task UnknownEvent(Where w, Event e)
    {
        await using var h = await House.Open();
        var (id, d) = await Bring(h, w);
        var before = await Picture(h, id);
        await Say(h, e, id, "never-heard-of");
        await Say(h, e, "no-such-request", d);
        await Say(h, e, "", d);
        Assert.Equal(before, await Picture(h, id));
    }

    [Theory]
    [InlineData(Event.Moved, RequestState.Downloading)]
    [InlineData(Event.Finished, RequestState.Importing)]
    [InlineData(Event.Check, RequestState.Importing)]
    [InlineData(Event.Landed, RequestState.Ready)]
    public async Task Undo_goes_back_to_what_is_true_by_now(Event e, RequestState then)
    {
        foreach (var how in new[] { "cancel", "decline" })
        {
            await using var h = await House.Open();
            var (id, d) = await Bring(h, Where.Downloading);
            await h.Nora.Send("POST", $"/api/requests/{id}/{how}", new DeclineRequest(null)).Read<string>();
            await Say(h, e, id, d);
            await h.Run();
            Assert.Empty(h.Downloads.Said);
            await h.Nora.Send("POST", $"/api/requests/{id}/undo").Read<string>();
            await h.Run();
            Assert.Equal(then, await h.State(id));
            Assert.Equal(then is RequestState.Ready ? 1 : 0, h.Told(NoteKind.Ready).Count);
            Assert.Empty(h.Told(NoteKind.Declined));
            Assert.Empty(h.Downloads.Said);
        }
    }

    [Fact]
    public async Task A_failed_release_is_never_taken_again()
    {
        await using var h = await House.Open();
        var (id, _) = await Bring(h, Where.Downloading);
        await h.Say(new DownloadFailed("d1", id, "The archive is broken."));
        await h.Run();
        Assert.Equal(["Past.Lives.2023.1080p.WEB-DL-ONE", "Past.Lives.2023.1080p.BluRay-TWO"], h.Downloads.Started.Select(d => d.Name));
        Assert.Equal(["remove d1"], h.Downloads.Said);
        await h.Say(new DownloadFailed("d1", id, "The archive is broken."));
        await h.Say(new DownloadFailed("d2", id, "This one too."));
        await h.Run();
        var r = await h.Request(id);
        Assert.Equal((RequestState.Nothing, 2), (r.State, h.Downloads.Started.Count));
        // Nor by a later request
        await h.Nora.Send("POST", $"/api/requests/{id}/cancel").Read<string>();
        await h.Settle();
        await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        Assert.Equal(2, h.Downloads.Started.Count);
    }

    [Fact]
    public async Task Six_hours_without_progress_and_the_next_best_takes_its_place()
    {
        await using var h = await House.Open();
        var (id, _) = await Bring(h, Where.Downloading);
        await h.Say(new DownloadStuck("d1", id, StuckCode.Stalled, "Nobody shares it."));
        await h.Later(TimeSpan.FromHours(5));
        await h.Say(new DownloadStuck("d1", id, StuckCode.Stalled, "Nobody shares it."));
        Assert.Equal("No progress for 5 hours. At 6 hours movo takes the next best release by itself.", (await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).Request.Stuck!.Text);
        Assert.Single(h.Downloads.Started);
        h.Restart();
        await h.Later(TimeSpan.FromHours(1));
        Assert.Equal(2, h.Downloads.Started.Count);
        Assert.Contains((await h.Request(id)).Steps, s => s.Text == "No progress for 6 hours. movo takes the next best release" && s.Plain == "That copy got stuck, so movo took another one");
        Assert.Equal(["remove d1"], h.Downloads.Said);
    }

    [Fact]
    public async Task It_moves_again_and_the_six_hours_start_anew()
    {
        await using var h = await House.Open();
        var (id, _) = await Bring(h, Where.Stalled);
        await h.Later(TimeSpan.FromHours(5));
        await h.Say(new DownloadMoved("d1", id, 41, 1000, null, false));
        await h.Say(new DownloadStuck("d1", id, StuckCode.Stalled, "Nobody shares it."));
        await h.Later(TimeSpan.FromHours(5));
        Assert.Single(h.Downloads.Started);
        await h.Later(TimeSpan.FromHours(1.1));
        Assert.Equal(2, h.Downloads.Started.Count);
    }

    [Fact]
    public async Task The_download_app_is_away_and_the_release_waits_for_it()
    {
        await using var h = await House.Open();
        h.Downloads.Refuses = new Problem("client", "qBittorrent doesn't answer. Check that it is running.");
        var a = await h.Ask(h.Nora, "m-666277");
        var b = await h.Ask(h.Nora, "m-496243");
        await h.Settle();
        var r = await h.Request(a);
        Assert.Equal((RequestState.Found, StuckCode.Client), (r.State, r.Trouble()!.Code));
        Assert.Equal("qBittorrent doesn't answer. movo keeps the release and sends it when it's back.", r.Trouble()!.Text);
        Assert.Equal("qBittorrent doesn't answer", Assert.Single(h.Told(NoteKind.Stuck)).Text);
        for (var i = 0; i < 6; i++) await h.Later(TimeSpan.FromMinutes(10));
        Assert.Single(h.Told(NoteKind.Stuck));
        Assert.Equal(2, h.Releases.Fetched.Count);
        h.Downloads.Refuses = null;
        await h.Later(TimeSpan.FromMinutes(10));
        Assert.Equal([RequestState.Downloading, RequestState.Downloading], [await h.State(a), await h.State(b)]);
        Assert.Equal(2, h.Downloads.Started.Count);
        Assert.Equal(2, h.Releases.Fetched.Count);
    }

    /// <summary>Somebody asks first and connects the rest afterwards.</summary>
    [Fact]
    public async Task What_waits_for_a_download_app_starts_as_soon_as_one_is_connected()
    {
        await using var h = await House.Open();
        h.Downloads.Refuses = new Problem("no-client", "No download app for torrents is connected. Connect qBittorrent under Settings, Download apps.");
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        // The third try is five minutes away by now
        for (var i = 0; i < 2; i++) await h.Later(TimeSpan.FromMinutes(2));
        var stuck = (await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).Request.Stuck!;
        Assert.Equal((StuckCode.Client, "No download app for torrents is connected. movo keeps the release and sends it once one is connected.", true), (stuck.Code, stuck.Text, stuck.Missing));
        Assert.Equal("There is no download app on the server yet. Nora can see it, and movo carries on once there is one.", (await h.Aron.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).Request.Stuck!.Text);
        h.Downloads.Refuses = null;
        // Something else is no reason to try again
        await h.Say(new Reachable(ReachableKind.Folder));
        await h.Say(new Reachable(ReachableKind.Indexer));
        await h.Settle();
        Assert.Empty(h.Downloads.Started);
        await h.Say(new Reachable(ReachableKind.DownloadApp));
        await h.Settle();
        Assert.Equal(RequestState.Downloading, await h.State(id));
        // Said twice, it starts nothing twice
        await h.Say(new Reachable(ReachableKind.DownloadApp));
        await h.Settle();
        Assert.Single(h.Downloads.Started);
        Assert.Single(h.Releases.Fetched);
    }

    [Fact]
    public async Task A_disk_that_is_back_is_noticed_at_once()
    {
        await using var h = await House.Open();
        h.Downloads.Refuses = new Problem("space", "It needs 8.0 GB and /media/downloads has 4.0 GB left.");
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        for (var i = 0; i < 2; i++) await h.Later(TimeSpan.FromMinutes(2));
        Assert.Equal(StuckCode.Space, (await h.Request(id)).Trouble()!.Code);
        h.Downloads.Refuses = null;
        await h.Say(new Reachable(ReachableKind.DownloadApp));
        await h.Settle();
        Assert.Empty(h.Downloads.Started);
        await h.Say(new Reachable(ReachableKind.Folder));
        await h.Settle();
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task The_disk_is_full_until_it_isnt()
    {
        await using var h = await House.Open();
        h.Downloads.Free = 4_000_000_000;
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        Assert.Equal("It needs 8.0 GB and /media/Movies has 4.0 GB left.", (await h.Request(id)).Trouble()!.Text);
        h.Downloads.Free = 100_000_000_000;
        await h.Later(TimeSpan.FromMinutes(2));
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task A_check_says_what_movo_isnt_sure_about()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        const string why = "movo thinks it belongs with the kids' movies, but isn't sure.";
        await h.Say(new CheckNeeded(h.Downloads.Started.Single().Id, id, "c1", why));
        await h.Run();
        var n = Assert.Single(h.Told(NoteKind.Check));
        Assert.Equal(("movo asks about Past Lives", why, why, "nora"), (n.Text, n.More, n.Short, Assert.Single(n.To)));
        // Aron hears nothing yet, and then the usual words
        Assert.Empty(h.Told(NoteKind.Ready));
        await h.Land(h.Downloads.Started.Single());
        await h.Run();
        n = Assert.Single(h.Told(NoteKind.Ready));
        Assert.Equal(("Past Lives is ready to watch", null, "Ready to watch", "aron"), (n.Text, n.More, n.Short, Assert.Single(n.To)));
    }

    [Fact]
    public async Task Testing_the_download_app_again_carries_everything_on_that_waited_for_it()
    {
        await using var h = await House.Open();
        h.Downloads.Refuses = new Problem("client", "qBittorrent doesn't answer. Check that it is running.");
        var ids = new List<string>();
        foreach (var t in new[] { "m-666277", "m-496243" })
        {
            ids.Add(await h.Ask(h.Aron, t));
            await h.Nora.Send("POST", $"/api/requests/{ids[^1]}/approve").Read<string>();
        }

        await h.Settle();
        foreach (var id in ids) Assert.Equal(StuckCode.Client, (await h.Request(id)).Trouble()!.Code);
        async Task<AppTest> Press()
        {
            var said = h.Nora.Send("POST", $"/api/requests/{ids[0]}/test").Read<AppTest>();
            while (!said.IsCompleted) await h.Step();
            return await said;
        }

        Assert.Equal(new AppTest(false, 0), await Press());
        Assert.Empty(h.Downloads.Started);
        h.Downloads.Refuses = null;
        Assert.Equal(new AppTest(true, 2), await Press());
        Assert.Equal(2, h.Downloads.Started.Count);
        // Pressed once more, when nothing waits any longer
        Assert.Equal(new AppTest(true, 0), await Press());
    }

    [Fact]
    public async Task Nothing_good_enough_and_the_pauses_grow()
    {
        await using var h = await House.Open();
        h.Releases.Has.RemoveAll(x => !x.Name.Contains("720p"));
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Equal("1 found, none fits. movo looks again every few hours.", (await h.Request(id)).Stuck!.Text);
        Assert.Equal(("Nothing good enough for Past Lives yet", (await h.Request(id)).Stuck!.Text), (Assert.Single(h.Told(NoteKind.Stuck)).Text, h.Told(NoteKind.Stuck)[0].More));
        List<double> pauses = [];
        for (var i = 0; i < 6; i++)
        {
            pauses.Add(((await h.Request(id)).LookAt!.Value - h.Clock.Now).TotalHours);
            await h.Later(TimeSpan.FromHours(pauses[^1]));
        }

        Assert.Equal([2, 4, 8, 12, 24, 24], pauses);
        Assert.Equal(7, h.Releases.Searches.Count);
        Assert.Single(h.Told(NoteKind.Stuck));
        h.Releases.Has.Add(("Past.Lives.2023.1080p.WEB-DL-ONE", 8));
        await h.Later(TimeSpan.FromHours(24));
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Theory]
    [InlineData(3, "None of the indexers answers, so movo can't look for it.")]
    [InlineData(0, "There is no indexer for movies yet, so movo can't look for it.")]
    public async Task No_indexer_answers(int asked, string says)
    {
        await using var h = await House.Open();
        (h.Releases.Silent, h.Releases.Asked) = (true, asked);
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        var r = await h.Request(id);
        Assert.Equal((RequestState.Nothing, StuckCode.Sites, says), (r.State, r.Stuck!.Code, r.Stuck.Text));
        Assert.Equal(("Past Lives needs a look", says), (Assert.Single(h.Told(NoteKind.Stuck)).Text, h.Told(NoteKind.Stuck)[0].More));
        h.Releases.Silent = false;
        h.Releases.Asked = 3;
        // One is added or answers again: nobody waits for the next turn
        await h.Say(new Reachable(ReachableKind.DownloadApp));
        await h.Settle();
        Assert.Equal(RequestState.Nothing, await h.State(id));
        await h.Say(new Reachable(ReachableKind.Indexer));
        await h.Settle();
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task No_indexer_answers_and_movo_asks_again_by_itself()
    {
        await using var h = await House.Open();
        h.Releases.Silent = true;
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        h.Releases.Silent = false;
        await h.Later(TimeSpan.FromMinutes(5));
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task An_offer_that_ran_out_is_asked_for_again()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Nora, "m-666277");
        h.Releases.Expired.Add("Past.Lives.2023.1080p.WEB-DL-ONE#1");
        h.Clock.Now += Course.UndoTime;
        for (var i = 0; i < 4; i++) await h.Step();
        // The look is older than an hour by the time movo fetches it
        h.Clock.Now += TimeSpan.FromHours(2);
        await h.Run();
        Assert.Equal("Past.Lives.2023.1080p.WEB-DL-ONE", Assert.Single(h.Downloads.Started).Name);
        Assert.Equal(2, h.Releases.Searches.Count);
    }

    [Fact]
    public async Task A_site_that_is_away_keeps_its_release()
    {
        await using var h = await House.Open();
        h.Releases.Away = true;
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        // One that is away for a moment is no news
        Assert.Null((await h.Request(id)).Trouble());
        for (var i = 0; i < 4; i++) await h.Later(TimeSpan.FromMinutes(10));
        var r = await h.Request(id);
        Assert.Equal((FetchState.Picked, "Past.Lives.2023.1080p.WEB-DL-ONE"), (Assert.Single(r.Fetches).State, r.Fetches[0].Name));
        Assert.Equal(new Stuck(StuckCode.Sites, "Northlight didn't answer in time. movo keeps the release and tries again."), r.Trouble());
        Assert.Single(h.Told(NoteKind.Stuck));
        Assert.Equal(0, await h.Db(db => db.Set<Refusal>().CountAsync()));
        h.Releases.Away = false;
        await h.Later(TimeSpan.FromMinutes(10));
        Assert.Equal("Past.Lives.2023.1080p.WEB-DL-ONE", Assert.Single(h.Downloads.Started).Name);
        Assert.Null((await h.Request(id)).Trouble());
    }

    [Theory]
    [InlineData(true, 1)]
    [InlineData(false, 0)]
    public async Task A_site_that_is_away_for_an_hour_makes_room(bool listed, int refused)
    {
        await using var h = await House.Open();
        h.Releases.Away = true;
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        for (var i = 0; i < 4; i++) await h.Later(TimeSpan.FromMinutes(10));
        // The hour is over: the offer ran out, and the site has the release still in its list, or not
        h.Releases.Expired.Add("Past.Lives.2023.1080p.WEB-DL-ONE#1");
        if (!listed) h.Releases.Has.RemoveAll(x => x.Name.EndsWith("ONE", StringComparison.Ordinal) && x.Name.StartsWith("Past", StringComparison.Ordinal));
        await h.Later(TimeSpan.FromMinutes(25));
        h.Releases.Away = false;
        await h.Later(TimeSpan.FromMinutes(10));
        Assert.Equal("Past.Lives.2023.1080p.BluRay-TWO", Assert.Single(h.Downloads.Started).Name);
        Assert.Equal(refused, await h.Db(db => db.Set<Refusal>().CountAsync()));
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task An_offer_that_ran_out_while_nobody_answers_waits()
    {
        await using var h = await House.Open();
        h.Releases.Away = true;
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        h.Releases.Expired.Add("Past.Lives.2023.1080p.WEB-DL-ONE#1");
        h.Releases.Silent = true;
        for (var i = 0; i < 4; i++) await h.Later(TimeSpan.FromMinutes(10));
        var r = await h.Request(id);
        Assert.Equal(("Past.Lives.2023.1080p.WEB-DL-ONE", StuckCode.Sites), (Assert.Single(r.Fetches).Name, r.Trouble()!.Code));
        (h.Releases.Silent, h.Releases.Away) = (false, false);
        // Its trouble was the site's, so when all of it answers again the release is taken after all or makes room, but nothing starts twice
        for (var i = 0; i < 3; i++) await h.Later(TimeSpan.FromMinutes(10));
        Assert.Single(h.Downloads.Started);
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task A_quality_that_was_deleted()
    {
        await using var h = await House.Open();
        var usual = h.Releases.Own;
        h.Releases.Own = usual with { All = [.. usual.All, new("own1", "For the beach", "720p")] };
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange(null, null, "own1", null, null, null, null)).Read<string>();
        async Task<RequestPage> Page() => await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>();
        Assert.Equal((false, "own1"), ((await Page()).QualityGone, (await Page()).Wish.QualityId));
        h.Releases.Own = usual;
        Assert.Equal((true, null), ((await Page()).QualityGone, (await Page()).Wish.QualityId));
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        var r = await h.Request(id);
        Assert.Equal((RequestState.Downloading, null), (r.State, r.Wish.QualityId));
        Assert.Single(r.Steps, s => s.Text == "The quality chosen for it was deleted, so movo uses \"Good on a TV\"");
        Assert.False((await Page()).QualityGone);
    }

    [Fact]
    public async Task A_release_the_indexer_doesnt_give_makes_room_for_the_next_best()
    {
        await using var h = await House.Open();
        h.Releases.Broken.Add("Past.Lives.2023.1080p.WEB-DL-ONE");
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        for (var i = 0; i < 4; i++) await h.Later(TimeSpan.FromMinutes(10));
        Assert.Equal("Past.Lives.2023.1080p.BluRay-TWO", Assert.Single(h.Downloads.Started).Name);
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task What_the_download_app_says_right_after_pause_can_be_old()
    {
        await using var h = await House.Open();
        var (id, _) = await Bring(h, Where.Downloading);
        await h.Nora.Send("POST", $"/api/requests/{id}/pause").Read<string>();
        Assert.True((await h.Request(id)).IsPaused());
        await h.Run();
        Assert.Equal(["pause d1"], h.Downloads.Said);
        await h.Say(new DownloadMoved("d1", id, 42, 5_000_000, 900, false));
        Assert.True((await h.Request(id)).IsPaused());
        await h.Say(new DownloadMoved("d1", id, 42, 0, null, true));
        // Somebody presses resume in qBittorrent itself
        await h.Say(new DownloadMoved("d1", id, 43, 5_000_000, 900, false));
        Assert.False((await h.Request(id)).IsPaused());
    }
}

public sealed class EveryState1Tests
{
    [Theory, MemberData(nameof(StateTests.Part), 0, MemberType = typeof(StateTests))]
    public Task Any_event_in_any_state(StateTests.Where w, StateTests.Event e) => StateTests.AnyEvent(w, e);

    [Theory, MemberData(nameof(StateTests.Part), 0, MemberType = typeof(StateTests))]
    public Task An_event_about_something_unknown_changes_nothing(StateTests.Where w, StateTests.Event e) => StateTests.UnknownEvent(w, e);
}

public sealed class EveryState2Tests
{
    [Theory, MemberData(nameof(StateTests.Part), 1, MemberType = typeof(StateTests))]
    public Task Any_event_in_any_state(StateTests.Where w, StateTests.Event e) => StateTests.AnyEvent(w, e);

    [Theory, MemberData(nameof(StateTests.Part), 1, MemberType = typeof(StateTests))]
    public Task An_event_about_something_unknown_changes_nothing(StateTests.Where w, StateTests.Event e) => StateTests.UnknownEvent(w, e);
}

public sealed class EveryState3Tests
{
    [Theory, MemberData(nameof(StateTests.Part), 2, MemberType = typeof(StateTests))]
    public Task Any_event_in_any_state(StateTests.Where w, StateTests.Event e) => StateTests.AnyEvent(w, e);

    [Theory, MemberData(nameof(StateTests.Part), 2, MemberType = typeof(StateTests))]
    public Task An_event_about_something_unknown_changes_nothing(StateTests.Where w, StateTests.Event e) => StateTests.UnknownEvent(w, e);
}

public sealed class EveryState4Tests
{
    [Theory, MemberData(nameof(StateTests.Part), 3, MemberType = typeof(StateTests))]
    public Task Any_event_in_any_state(StateTests.Where w, StateTests.Event e) => StateTests.AnyEvent(w, e);

    [Theory, MemberData(nameof(StateTests.Part), 3, MemberType = typeof(StateTests))]
    public Task An_event_about_something_unknown_changes_nothing(StateTests.Where w, StateTests.Event e) => StateTests.UnknownEvent(w, e);
}
