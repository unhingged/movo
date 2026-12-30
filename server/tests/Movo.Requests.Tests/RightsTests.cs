using System.Data.Common;
using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>Who may do what, at every address this part has. A new address that isn't in the table makes the first test fail.</summary>
public sealed class RightsTests
{
    enum Who { Owner, Admin, Asker, OtherMember, Viewer, Nobody }

    const string R = "/api/requests/{id}", T = "/api/requests/title/m-666277", S = "/api/requests/title/s-95480";
    /// <summary>What a person gets who may not: 403, or 404 for a request that isn't theirs, as if it never was.</summary>
    static readonly (string Method, string Path, object? Body, string Runs, string Asker, string Other, string Viewer)[] Table =
    [
        ("GET", "/api/overview", null, "yes", "403", "403", "403"),
        ("GET", "/api/overview/needs", null, "yes", "403", "403", "403"),
        ("GET", "/api/requests/person/{aron}", null, "yes", "yes", "403", "403"),
        ("GET", "/api/requests", null, "yes", "yes", "yes", "yes"),
        ("GET", "/api/requests/progress", null, "yes", "yes", "yes", "yes"),
        ("GET", "/api/requests/counts", null, "yes", "403", "403", "403"),
        ("POST", "/api/requests", new AskFor("m-496243", null, null, null), "yes", "yes", "yes", "403"),
        ("GET", T, null, "yes", "yes", "yes", "yes"),
        ("GET", S + "/episodes/1", null, "yes", "yes", "yes", "yes"),
        ("GET", T + "/better", null, "may", "403", "403", "403"),
        ("POST", T + "/better", new SwapCopy(null, null, null), "may", "403", "403", "403"),
        ("GET", S + "/follow", null, "yes", "yes", "yes", "yes"),
        ("PUT", S + "/follow", new FollowChange(true, null), "yes", "403", "403", "403"),
        ("PUT", S + "/follow", new FollowChange(null, true), "yes", "yes", "yes", "yes"),
        ("GET", R, null, "yes", "yes", "404", "404"),
        ("PATCH", R, new RequestChange(null, null, "small", null, null, null, null), "yes", "yes", "404", "404"),
        ("PATCH", R, new RequestChange(null, null, null, null, StartWhen.Tonight, null, null), "yes", "403", "404", "404"),
        ("PATCH", R, new RequestChange(null, null, null, null, null, null, "movies"), "yes", "403", "404", "404"),
        ("PUT", R + "/note", new NoteRequest("Please"), "403", "yes", "404", "404"),
        ("POST", R + "/answer", new AnswerRequest(true), "403", "yes", "404", "404"),
        ("POST", R + "/cancel", null, "yes", "yes", "404", "404"),
        ("POST", R + "/undo", null, "404", "yes", "404", "404"),
        ("POST", R + "/approve", null, "yes", "403", "403", "403"),
        ("POST", R + "/decline", new DeclineRequest("No"), "yes", "403", "403", "403"),
        ("POST", R + "/reset", null, "yes", "403", "403", "403"),
        ("POST", R + "/ask", new AskPerson(QuestionKind.StillWanted), "may", "403", "403", "403"),
        ("POST", R + "/start", null, "may", "403", "403", "403"),
        ("POST", R + "/pause", null, "may", "403", "403", "403"),
        ("POST", R + "/resume", null, "may", "403", "403", "403"),
        ("POST", R + "/next", null, "may", "403", "403", "403"),
        ("POST", R + "/wait", null, "may", "403", "403", "403"),
        ("POST", R + "/again", null, "may", "403", "403", "403"),
        ("POST", R + "/test", null, "yes", "403", "403", "403"),
        ("POST", R + "/look", null, "yes", "403", "403", "403"),
        ("POST", R + "/take", new TakeRelease("x", true), "may", "403", "403", "403"),
        ("POST", R + "/old", new OldChoice(null), "may", "403", "403", "403"),
        ("POST", R + "/link", new TakeLink("magnet:?dn=Past.Lives.2023.1080p-X"), "yes", "403", "403", "403"),
        ("GET", R + "/files", null, "yes", "403", "403", "403"),
        ("POST", R + "/file", new TakeFile("/media/downloads/Past.Lives.2023.1080p-X.mkv"), "yes", "403", "403", "403"),
        ("GET", "/api/wrong/m-335984", null, "yes", "yes", "yes", "yes"),
        ("POST", "/api/wrong", new ReportWrong("m-335984", WrongKind.Picture), "yes", "yes", "yes", "yes"),
        ("POST", "/api/wrong/m-335984/fine", null, "yes", "403", "403", "403"),
        ("POST", "/api/wrong/m-335984/not-fine", null, "yes", "403", "403", "403"),
    ];

    [Fact]
    public async Task Every_address_is_in_the_table()
    {
        await using var h = await House.Open();
        static string Bare(string p) => System.Text.RegularExpressions.Regex.Replace(p.TrimEnd('/'), @"/(m-\d+|s-\d+|\{[^}]*\})", "/*").Replace("/episodes/1", "/episodes/*");
        var there = h.App.Services.GetServices<Microsoft.AspNetCore.Routing.EndpointDataSource>().SelectMany(s => s.Endpoints).OfType<Microsoft.AspNetCore.Routing.RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText is { } t && (t.StartsWith("/api/requests", StringComparison.Ordinal) || t.StartsWith("/api/overview", StringComparison.Ordinal) || t.StartsWith("/api/wrong", StringComparison.Ordinal)))
            .SelectMany(e => e.Metadata.GetMetadata<Microsoft.AspNetCore.Routing.HttpMethodMetadata>()!.HttpMethods.Select(m => $"{m} {Bare(e.RoutePattern.RawText!)}")).Distinct().Order().ToList();
        Assert.Equal(there, Table.Select(t => $"{t.Method} {Bare(t.Path)}").Distinct().Order());
    }

    [Fact]
    public async Task Each_role_at_every_address()
    {
        List<string> wrong = [];
        await Parallel.ForEachAsync(Table, new ParallelOptions { MaxDegreeOfParallelism = 6 }, async (a, _) =>
        {
            foreach (var who in Enum.GetValues<Who>())
            {
                await using var h = await House.Open();
                h.Library.Holdings["m-335984"] = new("m-335984", [House.File("/media/b.mkv", 8)]);
                h.Downloads.Files.Add(new("/media/downloads/Past.Lives.2023.1080p-X.mkv", 8_000_000_000));
                var id = await h.Ask(h.Aron, "m-666277");
                if (a.Path.EndsWith("/answer", StringComparison.Ordinal)) { await h.Nora.Send("POST", $"/api/requests/{id}/ask", new AskPerson(QuestionKind.StillWanted)).Read<string>(); }
                var client = who switch { Who.Owner => h.Nora, Who.Admin => await h.App.SignIn("Zita", Role.Admin), Who.Asker => h.Aron, Who.OtherMember => h.Lili, Who.Viewer => h.Mate, _ => h.App.Browser() };
                var want = who switch { Who.Owner or Who.Admin => a.Runs, Who.Asker => a.Asker, Who.OtherMember => a.Other, Who.Viewer => a.Viewer, _ => "401" };
                using var said = await client.Send(a.Method, a.Path.Replace("{id}", id).Replace("{aron}", "aron"), a.Body);
                // "may": allowed, though the request isn't in the right state for it
                var ok = want switch { "yes" => said.IsSuccessStatusCode, "may" => said.IsSuccessStatusCode || said.StatusCode == HttpStatusCode.UnprocessableEntity, _ => (int)said.StatusCode == int.Parse(want) };
                var text = await said.Content.ReadAsStringAsync();
                if (!ok) lock (wrong) wrong.Add($"{who} {a.Method} {a.Path}: {(int)said.StatusCode} instead of {want}. {text}");
            }
        });
        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    /// <summary>Names of releases, indexers, folders, files and download apps are for people who run movo.</summary>
    [Theory]
    [InlineData("asked")]
    [InlineData("downloading")]
    [InlineData("client")]
    [InlineData("space")]
    [InlineData("sites")]
    [InlineData("nothing")]
    [InlineData("check")]
    [InlineData("ready")]
    public async Task A_member_never_sees_what_the_server_is_made_of(string state)
    {
        await using var h = await House.Open();
        if (state == "client") h.Downloads.Refuses = new Problem("client", "qBittorrent doesn't answer at 192.168.1.20.");
        if (state == "space") h.Downloads.Free = 1000;
        if (state == "sites") h.Releases.Silent = true;
        if (state == "nothing") h.Releases.Has.RemoveAll(x => !x.Name.Contains("720p"));
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Ask(h.Lili, "m-496243");
        await h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange(null, null, null, null, null, null, "movies")).Read<string>();
        await h.Aron.Send("GET", $"/api/requests/{id}").Read<string>();
        await h.Settle();
        if (state != "asked") await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        if (state is "check" or "ready") await h.Say(new DownloadFinished("d1", id));
        if (state is "check") await h.Say(new CheckNeeded("d1", id, "check-7", "The file Past.Lives.2023.1080p.WEB-DL-ONE.mkv is short."));
        if (state is "ready") await h.Say(new DownloadLanded("d1", id, "m-666277", [House.File("/media/Movies/a.mkv", 8)]));
        await h.Run();

        string[] secret = ["WEB-DL-ONE", "BluRay-TWO", "THREE", "orthlight", "/media", "qBittorrent", "192.168", "check-7", "Lili", "lili", "folderId\":\"m"];
        foreach (var (who, path) in new[] { (h.Aron, $"/api/requests/{id}"), (h.Aron, "/api/requests"), (h.Aron, "/api/requests/progress"), (h.Aron, "/api/requests/title/m-666277"), (h.Lili, "/api/requests/title/m-666277"), (h.Mate, "/api/requests/title/m-666277"), (h.Aron, "/api/wrong/m-666277") })
        {
            var text = await who.Send("GET", path).Read<string>();
            foreach (var s in secret) if (!(who == h.Lili && s is "Lili" or "lili")) Assert.False(text.Contains(s), $"{path} says {s} in {state}: {text}");
        }

        var open = JsonSerializer.Serialize(await h.App.With(s => ((IRequests)s.GetService(typeof(IRequests))!).Open(["m-666277"])), Json.Options);
        foreach (var s in secret) Assert.DoesNotContain(s, open);
    }

    [Fact]
    public async Task A_button_answers_only_what_its_message_named()
    {
        await using var h = await House.Open();
        var requests = h.App.Services.GetRequiredService<IRequests>();
        async Task<string> Press(string id, bool yes, string about) { try { await requests.Decide(id, "nora", yes, about); return "done"; } catch (Problem p) { return p.Code; } }
        async Task<Note> Newest() { h.Clock.Now += TimeSpan.FromMinutes(2); await h.Run(); return h.Told(NoteKind.Asked).Last(); }
        const string Horses = "s-95480";

        // A second person adds a season while the first message still lies on a phone
        var id = await h.Ask(h.Aron, Horses, [1]);
        var one = await Newest();
        Assert.Equal("s1", one.About);
        await h.Lili.Send("POST", "/api/requests", new AskFor(Horses, [2], null, null)).Read<AskAnswer>();
        foreach (var yes in new[] { true, false }) Assert.Equal("changed", await Press(id, yes, one.About!));
        Assert.Equal(RequestState.Asked, await h.State(id));
        // Joining alone changes nothing about it, and taking the season back makes the message true again
        await h.Lili.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        Assert.Equal("done", await Press(id, true, one.About!));
        await h.Settle();
        Assert.Equal([1], h.Downloads.Started.SelectMany(d => d.Order.Seasons).Distinct());

        // It is on its way, and more is asked for twice. The newest message names both seasons, and the one before it no longer counts
        await h.Lili.Send("POST", "/api/requests", new AskFor(Horses, [2], null, null)).Read<AskAnswer>();
        var two = await Newest();
        await h.Aron.Send("POST", "/api/requests", new AskFor(Horses, [3], null, null)).Read<AskAnswer>();
        var three = await Newest();
        Assert.Equal(("s2", "Series, 2022, season 2"), (two.About, two.Short));
        Assert.Equal(("s2 s3", "Lili and Aron ask for seasons 2 and 3 of Slow Horses", "Series, 2022, seasons 2 and 3"), (three.About, three.Text, three.Short));
        Assert.Equal("changed", await Press(id, true, one.About!));
        Assert.Equal("changed", await Press(id, true, two.About!));
        Assert.Equal("done", await Press(id, true, three.About!));
        Assert.Equal("answered", await Press(id, true, three.About!));

        // A movie is always the same
        var film = await h.Ask(h.Aron, "m-666277");
        Assert.Equal("", (await Newest()).About);
        Assert.Equal("done", await Press(film, true, ""));
    }

    [Fact]
    public async Task Approve_and_Decline_in_a_message_follow_the_same_rules_as_the_page()
    {
        await using var h = await House.Open();
        var requests = h.App.Services.GetRequiredService<IRequests>();
        await h.App.SignIn("Eva", Role.Admin);
        async Task<string> Press(string who, string id, bool yes, string about = "") { try { await requests.Decide(id, who, yes, about); return "done"; } catch (Problem p) { return p.Status is 403 ? "403" : p.Message; } }

        // Only somebody who runs movo at that moment, whatever they were when the message went out
        var past = await h.Ask(h.Aron, "m-666277");
        foreach (var who in new[] { "aron", "lili", "mate", "nobody", "" }) foreach (var yes in new[] { true, false }) Assert.Equal("403", await Press(who, past, yes));
        await h.Db(async db => { (await db.People.FirstAsync(p => p.Id == "eva")).Role = Role.Member; return await db.SaveChangesAsync(); });
        Assert.Equal("403", await Press("eva", past, true));
        await h.Db(async db => { (await db.People.FirstAsync(p => p.Id == "eva")).Role = Role.Admin; return await db.SaveChangesAsync(); });
        Assert.Equal(RequestState.Asked, await h.State(past));
        Assert.Empty(h.Told(NoteKind.Approved));

        // Both of them press at once: one counts, and one download comes of it
        var both = await Task.WhenAll(Press("nora", past, true), Press("eva", past, true), Press("nora", past, true));
        Assert.Equal(["Past Lives was approved already.", "Past Lives was approved already.", "done"], both.Order(StringComparer.Ordinal));
        Assert.Equal("Past Lives was approved already.", await Press("eva", past, false));
        await h.Settle();
        Assert.Single(h.Downloads.Started);
        Assert.Equal("aron", Assert.Single(Assert.Single(h.Told(NoteKind.Approved)).To));
        await h.Land(h.Downloads.Started.Single());
        await h.Run();
        foreach (var yes in new[] { true, false }) Assert.Equal("Past Lives is ready to watch already.", await Press("nora", past, yes));

        // A no stays a no, although the page can open it again
        var runner = await h.Ask(h.Aron, "m-335984");
        Assert.Equal("done", await Press("eva", runner, false));
        foreach (var yes in new[] { true, false }) Assert.Equal("Blade Runner 2049 was declined already.", await Press("nora", runner, yes));
        // The message goes out once the time for Undo is over
        h.Clock.Now += TimeSpan.FromMinutes(2);
        await h.Run();
        Assert.Equal((RequestState.Declined, "Blade Runner 2049 was declined", null, "Declined"), (await h.State(runner), h.Told(NoteKind.Declined).Single().Text, h.Told(NoteKind.Declined).Single().More, h.Told(NoteKind.Declined).Single().Short));

        // More of a series that is on its way
        var horses = await h.Ask(h.Aron, "s-95480", [1]);
        Assert.Equal("done", await Press("nora", horses, true, "s1"));
        await h.Lili.Send("POST", "/api/requests", new AskFor("s-95480", [2], null, null)).Read<AskAnswer>();
        Assert.Equal("done", await Press("eva", horses, true, "s2"));
        Assert.Equal([1, 2], (await h.Request(horses)).Wish.Seasons);
        Assert.Equal("Slow Horses was approved already.", await Press("eva", horses, false));

        // Gone meanwhile, or never there
        var dune = await h.Ask(h.Aron, "m-496243");
        await h.Aron.Send("POST", $"/api/requests/{dune}/cancel").Read<string>();
        foreach (var id in new[] { dune, "nothing" }) Assert.Equal("This request is gone. It was cancelled or removed.", await Press("nora", id, true));
    }

    [Fact]
    public async Task A_member_sees_only_their_own_and_others_only_as_the_state_of_a_title()
    {
        await using var h = await House.Open();
        var aron = await h.Ask(h.Aron, "m-666277");
        var lili = await h.Ask(h.Lili, "m-496243");
        Assert.Equal([lili], (await h.Lili.Send("GET", "/api/requests").Read<RequestLists>()).Waiting.Lines.Select(l => l.Id));
        Assert.Empty((await h.Lili.Send("GET", "/api/requests?who=aron").Read<RequestLists>()).Waiting.Lines);
        Assert.Equal([aron], (await h.Nora.Send("GET", "/api/requests?who=aron").Read<RequestLists>()).Waiting.Lines.Select(l => l.Id));
        var t = await h.Lili.Send("GET", "/api/requests/title/m-666277").Read<TitleAsk>();
        Assert.Equal((null, RequestState.Asked, false), (t.Request!.Id, t.Request.State, t.Mine));
        await h.Ask(h.Lili, "m-666277");
        Assert.Equal(aron, (await h.Lili.Send("GET", "/api/requests/title/m-666277").Read<TitleAsk>()).Request!.Id);
    }

    [Fact]
    public async Task A_member_changes_a_request_only_until_somebody_decides()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, "s-95480", [1, 2]);
        await h.Aron.Send("PATCH", $"/api/requests/{id}", new RequestChange([2], null, "small", ["English"], null, null, null)).Read<string>();
        Assert.Equal([2], (await h.Request(id)).Wish.Seasons);
        Assert.Null((await h.Request(id)).Was);
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        foreach (var (m, path, body) in new (string, string, object?)[] { ("PATCH", "", new RequestChange([1], null, null, null, null, null, null)), ("PUT", "/note", new NoteRequest("x")), ("POST", "/cancel", null) })
            Assert.Equal("late", (await h.Aron.Send(m, $"/api/requests/{id}{path}", body).Problem()).Code);
    }

    [Fact]
    public async Task Somebody_leaves_the_household()
    {
        await using var h = await House.Open();
        var alone = await h.Ask(h.Aron, "m-666277");
        var both = await h.Ask(h.Aron, "m-496243");
        await h.Ask(h.Lili, "m-496243");
        var running = await h.Ask(h.Aron, "s-95480", [1]);
        await h.Nora.Send("POST", $"/api/requests/{running}/approve").Read<string>();
        await h.Settle();
        await h.Aron.Send("PUT", S + "/follow", new FollowChange(null, true)).Read<string>();
        await h.Say(new PersonLeft("aron"));
        await h.Say(new PersonLeft("aron"));
        Assert.NotNull((await h.Request(alone)).GoneAt);
        Assert.Equal("lili", Assert.Single((await h.Request(both)).Askers).PersonId);
        Assert.Equal((RequestState.Downloading, 0), ((await h.Request(running)).State, (await h.Request(running)).Askers.Count));
        Assert.DoesNotContain("aron", JsonSerializer.Serialize(await h.Db(db => db.Set<Follow>().ToListAsync())));
        // It still arrives, and nobody who is gone is told
        var before = h.Notify.Told.Count;
        await h.Land(h.Downloads.Started.Single(d => d.RequestId == running), House.Season(1));
        await h.Run();
        Assert.DoesNotContain(h.Notify.Told.Skip(before), n => n.To.Contains("aron"));
        Assert.Equal(RequestState.Ready, await h.State(running));
    }

    /// <summary>How often the database is asked, and how many rows it gives. That says how quick a page is on every computer.</summary>
    sealed class Count : DbCommandInterceptor
    {
        int asked, rows;
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData e, InterceptionResult<DbDataReader> result, CancellationToken cancel = default) { Interlocked.Increment(ref asked); return ValueTask.FromResult(result); }
        public override ValueTask<InterceptionResult> DataReaderClosingAsync(DbCommand command, DataReaderClosingEventData e, InterceptionResult result) { Interlocked.Add(ref rows, e.ReadCount); return ValueTask.FromResult(result); }
        public (int Asked, int Rows) Take() => (Interlocked.Exchange(ref asked, 0), Interlocked.Exchange(ref rows, 0));
    }

    [Fact]
    public async Task Thousands_of_requests_stay_quick()
    {
        var count = new Count();
        await using var h = await House.Open(s => s.ConfigureDbContext<Db>(o => o.AddInterceptors(count)));
        var offer = (await h.Releases.Search(new(StandInCatalogue.Titles[0], [], [], null, []))).Offers[0];
        await h.Db(async db =>
        {
            for (var i = 0; i < 5000; i++)
            {
                var r = new Request { Id = $"r{i}", TitleId = $"m-{i}", Kind = TitleKind.Movie, TitleName = $"Film {i}", AskedAt = h.Clock.Now.AddHours(-i), Wish = Looker.Usual, Pieces = [Planner.Movie], State = i < 60 ? RequestState.Asked : i < 90 ? RequestState.Downloading : RequestState.Ready, OpenFor = i < 90 ? $"m-{i}" : null, DoneAt = i < 90 ? null : h.Clock.Now.AddHours(-i) };
                r.Askers.Add(new() { RequestId = r.Id, PersonId = i % 2 == 0 ? "aron" : "lili", At = r.AskedAt });
                if (i >= 60) r.Fetches.Add(new() { Id = $"f{i}", RequestId = r.Id, Offer = offer, Brings = [Planner.Movie], State = i < 90 ? FetchState.Downloading : FetchState.Landed, DownloadId = $"d{i}", Percent = i });
                db.Add(r);
            }

            return await db.SaveChangesAsync();
        });
        count.Take();
        var l = await h.Nora.Send("GET", "/api/requests").Read<RequestLists>();
        var all = count.Take();
        Assert.Equal((50, 60, 30, 50, 4910), (l.Waiting.Lines.Count, l.Waiting.Count, l.Moving.Count, l.Ready.Lines.Count, l.Ready.Count));
        await h.Aron.Send("GET", "/api/requests").Read<RequestLists>();
        var mine = count.Take();
        await h.Nora.Send("GET", "/api/requests/counts").Read<RequestCounts>();
        var numbers = count.Take();
        await h.Nora.Send("GET", "/api/requests/progress").Read<RequestProgress[]>();
        var progress = count.Take();
        await h.Nora.Send("GET", "/api/overview").Read<OverviewView>();
        var overview = count.Take();
        // Of 5,000 requests
        foreach (var (what, (asked, rows)) in new[] { ("list", all), ("own list", mine), ("numbers", numbers), ("progress", progress), ("overview", overview) })
            Assert.True(asked <= 25 && rows <= 250, $"The {what} asks the database {asked} times for {rows} rows");
    }
}
