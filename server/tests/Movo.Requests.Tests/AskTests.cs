using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

public sealed class AskTests
{
    static Task<AskAnswer> Ask(HttpClient who, string id, int[]? seasons = null, EpisodeRef[]? episodes = null, string? quality = null) => who.Send("POST", "/api/requests", new AskFor(id, seasons, episodes, quality)).Read<AskAnswer>();
    static Task Limit(House h, string person, int n, LimitPer per = LimitPer.Week, bool skips = false) => h.Db(async db =>
    {
        var p = (await db.People.FindAsync(person))!;
        (p.Limit, p.SkipsApproval) = (n == 0 ? null : new(n, per), skips);
        return await db.SaveChangesAsync();
    });

    [Fact]
    public async Task Two_presses_at_once_make_one_request()
    {
        await using var h = await House.Open();
        var all = await Task.WhenAll(Enumerable.Range(0, 12).Select(i => Ask(i % 2 == 0 ? h.Aron : h.Lili, "m-666277")));
        var id = Assert.Single(all.Select(a => a.RequestId).Distinct());
        Assert.Equal(1, all.Count(a => a.Outcome is AskOutcome.Asked));
        Assert.Equal(1, all.Count(a => a.Outcome is AskOutcome.Joined));
        Assert.Equal(["aron", "lili"], (await h.Request(id)).Askers.Select(a => a.PersonId).Order());
        await h.Settle();
        Assert.Single(h.Told(NoteKind.Asked));
    }

    [Fact]
    public async Task The_one_who_runs_movo_and_the_one_who_skips_approval_get_a_yes_at_once()
    {
        await using var h = await House.Open();
        await Limit(h, "lili", 0, skips: true);
        Assert.Equal(AskOutcome.Started, (await Ask(h.Nora, "m-666277", quality: "best")).Outcome);
        Assert.Equal(AskOutcome.Started, (await Ask(h.Lili, "m-496243", quality: "best")).Outcome);
        await h.Settle();
        Assert.Empty(h.Told(NoteKind.Asked));
        Assert.Empty(h.Told(NoteKind.Approved));
        var all = await h.Db(db => db.Set<Request>().ToListAsync());
        // Quality is not for somebody who doesn't run movo to choose here
        Assert.Equal(("best", null), (all.Single(r => r.TitleId == "m-666277").Wish.QualityId, all.Single(r => r.TitleId == "m-496243").Wish.QualityId));
    }

    [Fact]
    public async Task A_viewer_cant_ask_or_join()
    {
        await using var h = await House.Open();
        Assert.Equal("not-allowed", (await h.Mate.Send("POST", "/api/requests", new AskFor("m-666277", null, null, null)).Problem()).Code);
        await Ask(h.Aron, "m-666277");
        Assert.Equal("not-allowed", (await h.Mate.Send("POST", "/api/requests", new AskFor("m-666277", null, null, null)).Problem()).Code);
        Assert.False((await h.Mate.Send("GET", "/api/requests/title/m-666277").Read<TitleAsk>()).MayAsk);
    }

    [Fact]
    public async Task What_is_here_isnt_asked_for_again()
    {
        await using var h = await House.Open();
        h.Library.Holdings["m-666277"] = new("m-666277", [House.File("/media/a.mkv", 8)]);
        h.Library.Holdings["s-95480"] = new("s-95480", [House.File("/media/s1.mkv", 8, House.Season(1)), House.File("/media/s2.mkv", 4, House.Season(2, 1, 4))]);
        Assert.Equal("Past Lives is in the library already.", (await h.Aron.Send("POST", "/api/requests", new AskFor("m-666277", null, null, null)).Problem()).Message);
        Assert.Equal("Season 1 is in the library already.", (await h.Aron.Send("POST", "/api/requests", new AskFor("s-95480", [1], null, null)).Problem()).Message);
        // The whole series is what isn't here: two episodes of season 2, and seasons 3 and 4
        var r = await h.Request((await Ask(h.Aron, "s-95480")).RequestId);
        Assert.Equal([3, 4], r.Wish.Seasons);
        Assert.Equal([new(2, 5), new(2, 6)], r.Wish.Episodes);
        Assert.Equal(14, r.Pieces.Count);
    }

    [Fact]
    public async Task Limits_count_what_somebody_asked_first()
    {
        await using var h = await House.Open();
        await Limit(h, "aron", 2);
        await Ask(h.Lili, "m-335984");
        await Ask(h.Aron, "m-335984");
        var first = (await Ask(h.Aron, "m-666277")).RequestId;
        h.Clock.Now += TimeSpan.FromDays(2);
        await Ask(h.Aron, "s-95480", [1]);
        // More of the same request is the same ask
        Assert.Equal(AskOutcome.Added, (await Ask(h.Aron, "s-95480", [2])).Outcome);
        var no = await h.Aron.Send("POST", "/api/requests", new AskFor("m-496243", null, null, null)).Problem();
        Assert.Equal(("limit", "No requests left this week. The next one frees up on Sunday."), (no.Code, no.Message));
        var left = (await h.Aron.Send("GET", "/api/requests/title/m-496243").Read<TitleAsk>()).Left;
        Assert.Equal((0, h.Clock.Now.AddDays(5)), (left.Count, left.FreesAt));
        // Joining works without one
        await Ask(h.Lili, "s-95396", [1]);
        Assert.Equal(AskOutcome.Joined, (await Ask(h.Aron, "s-95396", [1])).Outcome);
        // A declined one is given back
        await h.Nora.Send("POST", $"/api/requests/{first}/decline", new DeclineRequest(null)).Read<string>();
        await Ask(h.Aron, "m-496243");
        h.Clock.Now += TimeSpan.FromDays(5.1);
        Assert.Equal(0, (await h.Aron.Send("GET", "/api/requests?mine=true").Read<RequestLists>()).Left.Count);
        h.Clock.Now += TimeSpan.FromDays(2);
        Assert.Equal(2, (await h.Aron.Send("GET", "/api/requests?mine=true").Read<RequestLists>()).Left.Count);
    }

    [Fact]
    public async Task Everybody_who_may_ask_sees_what_is_coming_but_not_from_where()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, "m-666277");
        async Task<(TitleAsk Page, string Text)> Look(HttpClient who)
        {
            await who.Send("GET", "/api/requests/title/m-666277?look=true");
            await h.Run();
            var text = await (await who.Send("GET", "/api/requests/title/m-666277?look=true")).Content.ReadAsStringAsync();
            return (System.Text.Json.JsonSerializer.Deserialize<TitleAsk>(text, Json.Options)!, text);
        }

        // It waits for a yes: what movo would take. Then: what it took
        foreach (var step in new[] { "asked", "downloading" })
        {
            if (step is "downloading") { await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>(); await h.Settle(); }
            var best = (await Look(h.Nora)).Page.Forecast!;
            Assert.Equal("Past.Lives.2023.1080p.WEB-DL-ONE", best.Offer!.Name);
            foreach (var who in new[] { h.Aron, h.Lili })
            {
                var (p, text) = await Look(who);
                Assert.Equal((1080, best.Size), (p.Forecast!.Offer!.Facts.Resolution, p.Forecast.Size));
                Assert.DoesNotContain(best.Offer.Name, text);
                Assert.DoesNotContain("Northlight", text);
            }

            Assert.Null((await Look(h.Mate)).Page.Forecast);
        }
    }

    [Fact]
    public async Task The_list_of_people_says_how_many_each_may_still_ask_for()
    {
        await using var h = await House.Open();
        var requests = h.App.Services.GetRequiredService<IRequests>();
        await Limit(h, "aron", 2);
        await Limit(h, "lili", 3, LimitPer.Month);
        await Ask(h.Lili, "m-335984");
        var id = (await Ask(h.Aron, "m-666277")).RequestId;
        // Joining isn't asking
        await Ask(h.Aron, "m-335984");
        async Task<string> Left(params string[] ids) => string.Join(", ", (await requests.Left(ids)).OrderBy(x => x.Key).Select(x => $"{x.Key} {x.Value}"));
        Assert.Equal("aron 1, lili 2", await Left("nora", "aron", "lili", "mate", "nobody"));
        Assert.Equal("lili 2", await Left("lili"));
        h.Clock.Now += TimeSpan.FromDays(8);
        Assert.Equal("aron 2, lili 2", await Left("aron", "lili"));
        h.Clock.Now -= TimeSpan.FromDays(8);
        await h.Nora.Send("POST", $"/api/requests/{id}/decline", new DeclineRequest(null)).Read<string>();
        Assert.Equal("aron 2", await Left("aron"));
        // The same number the person sees themselves
        Assert.Equal(2, (await h.Aron.Send("GET", "/api/requests?mine=true").Read<RequestLists>()).Left.Count);
    }

    [Fact]
    public async Task The_page_of_a_person_shows_the_newest_four_whatever_became_of_them()
    {
        await using var h = await House.Open();
        List<string> ids = [];
        foreach (var t in new[] { "m-666277", "m-496243", "s-95480", "m-335984", "s-95396" })
        {
            h.Clock.Now += TimeSpan.FromMinutes(1);
            ids.Add((await Ask(h.Aron, t)).RequestId);
        }

        await Ask(h.Lili, "m-666277");
        await h.Nora.Send("POST", $"/api/requests/{ids[4]}/decline", new DeclineRequest(null)).Read<string>();
        ids.Reverse();
        foreach (var who in new[] { h.Nora, h.Aron }) Assert.Equal(ids.Take(4), (await who.Send("GET", "/api/requests/person/aron").Read<List<RequestLine>>()).Select(r => r.Id));
        Assert.Equal([ids[4]], (await h.Lili.Send("GET", "/api/requests/person/lili").Read<List<RequestLine>>()).Select(r => r.Id));
        Assert.Empty(await h.Mate.Send("GET", "/api/requests/person/mate").Read<List<RequestLine>>());
    }

    [Fact]
    public async Task What_a_letter_and_a_phone_say_about_asking()
    {
        await using var h = await House.Open();
        var id = (await Ask(h.Aron, "s-95480", [1, 2])).RequestId;
        var film = (await Ask(h.Aron, "m-666277")).RequestId;
        foreach (var x in new[] { id, film }) await h.Nora.Send("POST", $"/api/requests/{x}/approve").Read<string>();
        h.Clock.Now += TimeSpan.FromMinutes(2);
        await h.Run();
        string[] Said(NoteKind kind) => [.. h.Told(kind).OrderBy(n => n.RequestId == film).Select(n => $"{n.Text} | {n.More} | {n.Short}")];
        Assert.Equal(["Aron asks for Slow Horses | Seasons 1 and 2 | Series, 2022, seasons 1 and 2", "Aron asks for Past Lives |  | Movie, 2023"], Said(NoteKind.Asked));
        Assert.Equal(["Slow Horses is approved | Seasons 1 and 2 | Approved. movo is looking for it", "Past Lives is approved |  | Approved. movo is looking for it"], Said(NoteKind.Approved));
        // More of one that is on its way
        await Ask(h.Lili, "s-95480", [3]);
        await h.Nora.Send("POST", $"/api/requests/{id}/decline", new DeclineRequest("Later")).Read<string>();
        h.Clock.Now += TimeSpan.FromMinutes(2);
        await h.Run();
        Assert.Equal("Lili asks for season 3 of Slow Horses |  | Series, 2022, season 3", Said(NoteKind.Asked)[1]);
        Assert.Equal(["Season 3 of Slow Horses was declined | Nora wrote: \"Later\" | Season 3 declined: Later"], Said(NoteKind.Declined));
    }

    [Fact]
    public async Task A_month_has_thirty_days()
    {
        await using var h = await House.Open();
        await Limit(h, "aron", 1, LimitPer.Month);
        await Ask(h.Aron, "m-666277");
        h.Clock.Now += TimeSpan.FromDays(29);
        Assert.Equal("No requests left this month. The next one frees up tomorrow.", (await h.Aron.Send("POST", "/api/requests", new AskFor("m-496243", null, null, null)).Problem()).Message);
        h.Clock.Now += TimeSpan.FromDays(1.01);
        await Ask(h.Aron, "m-496243");
    }

    [Fact]
    public async Task New_seasons_join_a_request_that_waits_and_need_a_yes_when_it_runs()
    {
        await using var h = await House.Open();
        var id = (await Ask(h.Aron, "s-95480", [1])).RequestId;
        Assert.Equal(AskOutcome.Joined, (await Ask(h.Lili, "s-95480", [1, 2])).Outcome);
        Assert.Equal([1, 2], (await h.Request(id)).Wish.Seasons);
        Assert.Equal(AskOutcome.Already, (await Ask(h.Lili, "s-95480", [2])).Outcome);
        await h.Settle();
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Equal(2, h.Downloads.Started.Count);

        // Somebody who needs a yes can't get more by adding it to what has one
        Assert.Equal(AskOutcome.Added, (await Ask(h.Aron, "s-95480", [3])).Outcome);
        Assert.Equal(AskOutcome.Already, (await Ask(h.Aron, "s-95480", [3])).Outcome);
        await h.Settle();
        var r = await h.Request(id);
        Assert.Equal([1, 2], r.Wish.Seasons);
        Assert.Equal([3], r.More!.Seasons);
        Assert.Equal(2, h.Downloads.Started.Count);
        Assert.Contains(h.Told(NoteKind.Asked), n => n.Text == "Aron asks for season 3 of Slow Horses");
        Assert.Equal(1, (await h.Nora.Send("GET", "/api/requests/counts").Read<RequestCounts>()).Waiting);
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Equal(["Slow.Horses.S01.1080p-ONE", "Slow.Horses.S02.1080p-ONE", "Slow.Horses.S03.1080p-ONE"], h.Downloads.Started.Select(d => d.Name).Order());
        Assert.Equal("Season 3 of Slow Horses is approved", h.Told(NoteKind.Approved).Last().Text);

        // And a no to more leaves the rest alone
        await Ask(h.Lili, "s-95480", [4]);
        await h.Nora.Send("POST", $"/api/requests/{id}/decline", new DeclineRequest("Later")).Read<string>();
        await h.Settle();
        Assert.Equal((RequestState.Downloading, null), ((await h.Request(id)).State, (await h.Request(id)).More));
        Assert.Equal(("Season 4 of Slow Horses was declined", "Nora wrote: \"Later\"", "lili"), (h.Told(NoteKind.Declined).Single().Text, h.Told(NoteKind.Declined).Single().More, h.Told(NoteKind.Declined).Single().To.Single()));
    }

    [Fact]
    public async Task Several_downloads_are_one_request_with_one_honest_progress()
    {
        await using var h = await House.Open();
        h.Releases.Has.RemoveAll(x => x.Name.StartsWith("Slow", StringComparison.Ordinal));
        h.Releases.Has.AddRange([("Slow.Horses.S01.1080p-ONE", 10), ("Slow.Horses.S02.1080p-ONE", 30)]);
        var id = (await Ask(h.Nora, "s-95480", [1, 2, 3])).RequestId;
        await h.Settle();
        var (one, two) = (h.Downloads.Started.Single(d => d.Name.Contains("S01")), h.Downloads.Started.Single(d => d.Name.Contains("S02")));
        await h.Say(new DownloadMoved(one.Id, id, 100, 10_000_000, 0, false));
        await h.Say(new DownloadMoved(two.Id, id, 50, 10_000_000, 1500, false));
        // 10 and 15 of 40 GB, and season 3 is worth another 20 that nobody has yet
        Assert.Equal(41.7, (await h.Request(id)).Progress());
        Assert.Null((await h.Request(id)).Minutes());
        await h.Land(one, House.Season(1));
        await h.Land(two, House.Season(2));
        await h.Run();
        var r = await h.Request(id);
        Assert.Equal((RequestState.Nothing, "Nothing good enough for season 3. movo looks again every few hours."), (r.State, r.Stuck!.Text));
        Assert.Empty(h.Told(NoteKind.Ready));
        h.Releases.Has.Add(("Slow.Horses.S03.1080p-ONE", 20));
        await h.Later(TimeSpan.FromHours(2));
        await h.Land(h.Downloads.Started.Last(), House.Season(3));
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(id));
        Assert.Single(h.Told(NoteKind.Ready));
    }

    [Fact]
    public async Task A_pack_that_lacks_an_episode_sends_movo_looking_for_it()
    {
        await using var h = await House.Open();
        h.Releases.Has.Add(("Slow.Horses.S01E06.1080p-ONE", 2));
        var id = (await Ask(h.Nora, "s-95480", [1])).RequestId;
        await h.Settle();
        await h.Land(h.Downloads.Started.Single(), House.Season(1, 1, 5));
        await h.Run();
        Assert.Equal("Slow.Horses.S01E06.1080p-ONE", h.Downloads.Started.Last().Name);
        Assert.Equal(new(1, 6), Assert.Single(h.Downloads.Started.Last().Order.Episodes));
        await h.Land(h.Downloads.Started.Last(), new EpisodeRef(1, 6));
        await h.Run();
        Assert.Equal((RequestState.Ready, 2), (await h.State(id), h.Downloads.Started.Count));
    }

    [Fact]
    public async Task Single_episodes()
    {
        await using var h = await House.Open();
        h.Releases.Has.Add(("Slow.Horses.S02E03.1080p-ONE", 2));
        var id = (await Ask(h.Nora, "s-95480", episodes: [new(2, 3)])).RequestId;
        await h.Settle();
        Assert.Equal("Slow.Horses.S02E03.1080p-ONE", h.Downloads.Started.Single().Name);
        Assert.Equal([new(2, 3)], h.Releases.Searches.First().Episodes);
        Assert.Equal("seasons", (await h.Aron.Send("POST", "/api/requests", new AskFor("s-95480", [9], null, null)).Problem()).Code);
        Assert.Equal("missing", (await h.Aron.Send("POST", "/api/requests", new AskFor("m-1", null, null, null)).Problem()).Code);
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    // ---------- Undo ----------

    [Fact]
    public async Task Undo_an_approval_before_anybody_hears_of_it()
    {
        await using var h = await House.Open();
        var id = (await Ask(h.Aron, "m-666277")).RequestId;
        await h.Settle();
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Later(TimeSpan.FromSeconds(5));
        // movo looks around, and nothing has left it
        Assert.Empty(h.Downloads.Started);
        Assert.Empty(h.Told(NoteKind.Approved));
        Assert.Empty(h.Releases.Fetched);
        await h.Nora.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        await h.Settle();
        var r = await h.Request(id);
        Assert.Equal((RequestState.Asked, 1, 0), (r.State, r.Steps.Count, r.Fetches.Count));
        Assert.Empty(h.Told(NoteKind.Approved));
        Assert.Equal("late", (await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>().ContinueWith(_ => { h.Clock.Now += TimeSpan.FromSeconds(9); return h.Nora.Send("POST", $"/api/requests/{id}/undo").Problem(); }).Unwrap()).Code);
    }

    [Fact]
    public async Task Undo_belongs_to_the_one_who_pressed()
    {
        await using var h = await House.Open();
        var id = (await Ask(h.Aron, "m-666277")).RequestId;
        Assert.Equal("missing", (await h.Nora.Send("POST", $"/api/requests/{id}/undo").Problem()).Code);
        await h.Aron.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        Assert.Equal("missing", (await h.Aron.Send("GET", $"/api/requests/{id}").Problem()).Code);
        await h.Settle();
        Assert.Empty(h.Told(NoteKind.Asked));
        await Ask(h.Aron, "m-666277");
    }

    [Fact]
    public async Task Undo_a_withdrawal_when_somebody_else_asked_since()
    {
        await using var h = await House.Open();
        var id = (await Ask(h.Aron, "m-666277")).RequestId;
        await h.Aron.Send("POST", $"/api/requests/{id}/cancel").Read<string>();
        await Ask(h.Lili, "m-666277");
        Assert.Equal("open", (await h.Aron.Send("POST", $"/api/requests/{id}/undo").Problem()).Code);
        Assert.Equal(1, await h.Db(db => db.Set<Request>().CountAsync(r => r.OpenFor != null)));
    }

    [Fact]
    public async Task One_of_two_leaves_and_comes_back()
    {
        await using var h = await House.Open();
        var id = (await Ask(h.Aron, "m-666277")).RequestId;
        await Ask(h.Lili, "m-666277");
        await h.Aron.Send("POST", $"/api/requests/{id}/cancel").Read<string>();
        Assert.Equal(["lili"], (await h.Request(id)).Askers.Select(a => a.PersonId));
        await h.Aron.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        Assert.Equal(["aron", "lili"], (await h.Request(id)).Askers.Select(a => a.PersonId).Order());
    }
}
