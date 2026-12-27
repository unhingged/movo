using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

public sealed class ChangeTests
{
    static RequestChange To(int[]? seasons = null, EpisodeRef[]? episodes = null, string? quality = null, string[]? languages = null, StartWhen? start = null, DateTimeOffset? at = null, string? folder = null) => new(seasons, episodes, quality, languages, start, at, folder);
    static Task<RequestPage> Page(House h, HttpClient who, string id) => who.Send("GET", $"/api/requests/{id}").Read<RequestPage>();
    static Task<string> Post(HttpClient who, string id, string what, object? body = null) => who.Send("POST", $"/api/requests/{id}/{what}", body).Read<string>();

    /// <summary>Somebody asked, and somebody who runs movo has the page open, so movo has looked.</summary>
    static async Task<string> Asked(House h, string title = "m-666277", int[]? seasons = null)
    {
        var id = await h.Ask(h.Aron, title, seasons);
        await h.Settle();
        await Page(h, h.Nora, id);
        await h.Run();
        return id;
    }

    [Fact]
    public async Task Every_choice_says_what_it_would_get_without_another_search()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        Assert.Single(h.Releases.Searches);
        var p = await Page(h, h.Nora, id);
        Assert.Equal(("Past.Lives.2023.1080p.WEB-DL-ONE", 8_000_000_000), (p.Gets!.Offer!.Name, p.Gets.Size));
        Assert.Equal([("small", 2_000_000_000), ("tv", 8_000_000_000), ("best", 0)], p.Qualities.Select(q => (q.QualityId, q.Forecast.Size)));
        Assert.Equal([(null, 8_000_000_000), ("English", 8_000_000_000), ("Hungarian", 0)], p.Languages.Select(l => (l.Language, l.Forecast.Size)));
        Assert.Equal(("/media/Movies", 1_840_000_000_000), (p.Goes, p.Free));
        Assert.Null(p.Gets.Minutes);

        await h.Nora.Send("PATCH", $"/api/requests/{id}", To(quality: "best")).Read<string>();
        p = await Page(h, h.Nora, id);
        Assert.Null(p.Gets!.Offer);
        Assert.Equal(["small", "tv"], p.Fixes.Select(f => f.QualityId));
        Assert.Equal((null, 8_000_000_000), (p.Was!.QualityId, p.AsAsked!.Size));
        await Post(h.Nora, id, "reset");
        Assert.Null((await Page(h, h.Nora, id)).Was);

        // The yes uses what movo knows already
        await Post(h.Nora, id, "approve");
        await h.Settle();
        Assert.Single(h.Releases.Searches);
        Assert.Single(h.Downloads.Started);
    }

    [Fact]
    public async Task Speed_is_learned_from_downloads_that_finished()
    {
        await using var h = await House.Open();
        var first = await h.Ask(h.Nora, "m-496243");
        await h.Settle();
        await h.Say(new DownloadMoved("d1", first, 90, 40_000_000, 60, false));
        await h.Say(new DownloadFinished("d1", first));
        var p = await Page(h, h.Nora, await Asked(h));
        Assert.Equal((40_000_000, 3), (p.Speed, p.Gets!.Minutes));
    }

    [Fact]
    public async Task Seasons_quality_and_sound_shape_the_download()
    {
        await using var h = await House.Open();
        h.Releases.Has.Add(("Slow.Horses.S01.1080p.HUN-TWO", 14));
        var id = await Asked(h, "s-95480", [1, 2]);
        await h.Nora.Send("PATCH", $"/api/requests/{id}", To(seasons: [1], languages: ["Hungarian"], folder: "series")).Read<string>();
        Assert.Equal("seasons", (await h.Nora.Send("PATCH", $"/api/requests/{id}", To(seasons: [])).Problem()).Code);
        Assert.Equal("languages", (await h.Nora.Send("PATCH", $"/api/requests/{id}", To(languages: ["Klingon"])).Problem()).Field);
        Assert.Equal("qualityId", (await h.Nora.Send("PATCH", $"/api/requests/{id}", To(quality: "nope")).Problem()).Field);
        Assert.Equal("folderId", (await h.Nora.Send("PATCH", $"/api/requests/{id}", To(folder: "movies")).Problem()).Field);
        await Post(h.Nora, id, "approve");
        await h.Settle();
        var d = Assert.Single(h.Downloads.Started);
        Assert.Equal(("Slow.Horses.S01.1080p.HUN-TWO", "series"), (d.Name, d.Order.FolderId));
        Assert.Equal([1], d.Order.Seasons);
        Assert.Equal("late", (await h.Nora.Send("PATCH", $"/api/requests/{id}", To(seasons: [2])).Problem()).Code);
    }

    [Fact]
    public async Task Tonight_and_at_a_time()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        await h.Nora.Send("PATCH", $"/api/requests/{id}", To(start: StartWhen.Tonight)).Read<string>();
        await Post(h.Nora, id, "approve");
        await h.Settle();
        // 21:40 at home, so the next one o'clock is 23:00 in UTC
        var one = new DateTimeOffset(2026, 12, 27, 23, 0, 0, TimeSpan.Zero);
        Assert.Equal((one, 0), ((await Page(h, h.Nora, id)).Request.HoldUntil, h.Downloads.Started.Count));
        Assert.Contains((await h.Request(id)).Steps, s => s.Text == "Waits until 1:00");
        h.Restart();
        h.Clock.Now = one;
        await h.Run();
        Assert.Single(h.Downloads.Started);

        var other = await h.Ask(h.Nora, "m-496243");
        var at = h.Clock.Now.AddHours(30);
        await h.Nora.Send("PATCH", $"/api/requests/{other}", To(start: StartWhen.At, at: at)).Read<string>();
        Assert.Equal("startAt", (await h.Nora.Send("PATCH", $"/api/requests/{other}", To(start: StartWhen.At, at: h.Clock.Now.AddHours(-1))).Problem()).Field);
        await h.Settle();
        Assert.Single(h.Downloads.Started);
        await Post(h.Nora, other, "start");
        await h.Run();
        Assert.Equal(2, h.Downloads.Started.Count);
    }

    [Fact]
    public async Task A_release_by_hand_and_one_that_movo_refused()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        var p = await Page(h, h.Nora, id);
        var bad = p.Offers.Single(o => !o.Fits);
        Assert.Equal(("refused", "movo wouldn't take this one by itself: 720p isn't in \"Good on a TV\"."), (await h.Nora.Send("POST", $"/api/requests/{id}/take", new TakeRelease(bad.Id, false)).Problem()) is var no ? (no.Code, no.Message) : default);
        await Post(h.Nora, id, "take", new TakeRelease(bad.Id, true));
        await h.Settle();
        Assert.Equal(bad.Name, Assert.Single(h.Downloads.Started).Name);
        Assert.Single(h.Told(NoteKind.Approved));

        // Another one instead: the first goes, the second comes
        var other = p.Offers.Single(o => o.Name.Contains("TWO"));
        await Post(h.Nora, id, "take", new TakeRelease(other.Id, false));
        Assert.Empty(h.Downloads.Said);
        await h.Settle();
        Assert.Equal(["remove d1"], h.Downloads.Said);
        Assert.Equal(2, h.Downloads.Started.Count);
        await h.Land(h.Downloads.Started.Last());
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(id));
        Assert.Equal("offer", (await h.Nora.Send("POST", $"/api/requests/{id}/take", new TakeRelease("gone#9", false)).Problem()).Code);
    }

    [Fact]
    public async Task Swapping_can_be_undone_and_the_first_download_goes_on()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        await Post(h.Nora, id, "approve");
        await h.Settle();
        var other = (await Page(h, h.Nora, id)).Offers.Single(o => o.Name.Contains("TWO"));
        await Post(h.Nora, id, "take", new TakeRelease(other.Id, false));
        await h.Say(new DownloadMoved("d1", id, 77, 1_000_000, 60, false));
        await Post(h.Nora, id, "undo");
        await h.Settle();
        var r = await h.Request(id);
        Assert.Equal((RequestState.Downloading, 77, 1), (r.State, r.Progress(), h.Downloads.Started.Count));
        Assert.Empty(h.Downloads.Said);
    }

    [Fact]
    public async Task What_looks_odd_about_a_link_is_shown_first()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        var odd = new TakeLink("magnet:?xt=urn:btih:aa&dn=Something.Else.2020.1080p-X");
        var said = await h.Nora.Send("POST", $"/api/requests/{id}/link", odd).Read<LinkAnswer>();
        Assert.Equal(["Its name doesn't say Past Lives"], said.Doubt!.WhyNot);
        await h.Settle();
        Assert.Equal(RequestState.Asked, await h.State(id));
        Assert.Empty(h.Downloads.Started);
        Assert.Null((await h.Nora.Send("POST", $"/api/requests/{id}/link", odd with { Anyway = true }).Read<LinkAnswer>()).Doubt);
        await h.Settle();
        Assert.Equal("Something.Else.2020.1080p-X", Assert.Single(h.Downloads.Started).Name);
    }

    [Fact]
    public async Task A_link_and_a_file_that_is_here()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        Assert.Equal("link", (await h.Nora.Send("POST", $"/api/requests/{id}/link", new TakeLink("https://example.org/page")).Problem()).Field);
        Assert.Equal("link", (await h.Nora.Send("POST", $"/api/requests/{id}/link", new TakeLink(" ")).Problem()).Field);
        await Post(h.Nora, id, "link", new TakeLink("magnet:?xt=urn:btih:aa&dn=Past.Lives.2023.1080p-MINE"));
        await h.Settle();
        Assert.Equal("Past.Lives.2023.1080p-MINE", Assert.Single(h.Downloads.Started).Name);

        var other = await Asked(h, "m-496243");
        h.Downloads.Files.AddRange([new("/media/downloads/holiday.mkv", 3_000_000_000), new("/media/downloads/Parasite.2019.1080p-X.mkv", 7_000_000_000)]);
        var files = await h.Nora.Send("GET", $"/api/requests/{other}/files").Read<LooseFileView[]>();
        Assert.Equal([("Parasite.2019.1080p-X.mkv", true), ("holiday.mkv", false)], files.Select(f => (f.Name, f.Fits)));
        await Post(h.Nora, other, "file", new TakeFile(files[0].Path));
        await h.Settle();
        Assert.Equal((RequestState.Importing, "/media/downloads/Parasite.2019.1080p-X.mkv"), (await h.State(other), h.Downloads.Started.Last().Name));
        await h.Land(h.Downloads.Started.Last());
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(other));
    }

    [Fact]
    public async Task A_file_that_cant_be_used_says_why()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        const string path = "/media/downloads/Past.Lives.2023.1080p-X.mkv";
        // Nobody can tell what is whole while the download app is silent: nothing changes, not even a yes
        var no = await h.Nora.Send("POST", $"/api/requests/{id}/file", new TakeFile(path)).Problem();
        Assert.Equal(("client", "path"), (no.Code, no.Field));
        h.Downloads.Files.Add(new("/media/downloads/other.mkv", 1_000_000_000));
        no = await h.Nora.Send("POST", $"/api/requests/{id}/file", new TakeFile(path)).Problem();
        Assert.Equal(("file", "path"), (no.Code, no.Field));
        Assert.Equal(RequestState.Asked, await h.State(id));

        // Taken, and the app goes silent before movo files it: the choice stays
        h.Downloads.Files.Add(new(path, 7_000_000_000));
        h.Downloads.RefusesFile = new("client", "qBittorrent doesn't answer, so movo can't tell whether this is complete. Try again when it's back.");
        await Post(h.Nora, id, "file", new TakeFile(path));
        await h.Settle();
        Assert.Equal("qBittorrent doesn't answer, so movo can't tell whether this is complete. movo keeps your choice and files it when it's back.", (await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).Request.Stuck!.Text);

        // It is gone by then: the page says so in the same words, only to those who run movo, and movo looks for a release
        h.Downloads.RefusesFile = new("file", $"{path} isn't there any more. Choose another file.", "path");
        await Post(h.Nora, id, "again");
        await h.Run();
        Assert.Equal($"{path} isn't there any more. Choose another file.", (await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).FileProblem);
        Assert.Null((await h.Aron.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).FileProblem);
        Assert.Equal(RequestState.Downloading, await h.State(id));

        // Another file is another try
        h.Downloads.RefusesFile = null;
        await Post(h.Nora, id, "file", new TakeFile(path));
        await h.Settle();
        Assert.Null((await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).FileProblem);
        Assert.Equal(RequestState.Importing, await h.State(id));

        // And one that goes away while it waits to be filed
        await h.Say(new DownloadFailed(h.Downloads.Started.Last().Id, id, "The file isn't there any more."));
        await h.Run();
        Assert.Equal("The file isn't there any more.", (await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).FileProblem);
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task A_link_to_another_season_is_refused()
    {
        await using var h = await House.Open();
        var id = await Asked(h, "s-95480", [2]);
        Assert.Equal("This one doesn't bring any of what was asked for. The name says season 4.", (await h.Nora.Send("POST", $"/api/requests/{id}/link", new TakeLink("magnet:?xt=urn:btih:aa&dn=Slow.Horses.S04.1080p-X")).Problem()).Message);
    }

    [Fact]
    public async Task Nothing_fits_and_choices_wait_for_the_button()
    {
        await using var h = await House.Open();
        h.Releases.Has.RemoveAll(x => !x.Name.Contains("720p"));
        var id = await Asked(h);
        await Post(h.Nora, id, "approve");
        await h.Settle();
        await h.Nora.Send("PATCH", $"/api/requests/{id}", To(quality: "small")).Read<string>();
        await h.Settle();
        Assert.Equal((RequestState.Nothing, 0), (await h.State(id), h.Downloads.Started.Count));
        var p = await Page(h, h.Nora, id);
        await Post(h.Nora, id, "take", new TakeRelease(p.Gets!.Offer!.Id, false));
        await h.Settle();
        Assert.Equal((RequestState.Downloading, 1), (await h.State(id), h.Downloads.Started.Count));
    }

    [Fact]
    public async Task The_next_best_and_keep_waiting()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        await Post(h.Nora, id, "approve");
        await h.Settle();
        await h.Say(new DownloadStuck("d1", id, StuckCode.Stalled, "Nobody shares it."));
        await h.Later(TimeSpan.FromHours(4));
        await Post(h.Nora, id, "wait");
        Assert.Null((await h.Request(id)).Trouble());
        await h.Say(new DownloadStuck("d1", id, StuckCode.Stalled, "Nobody shares it."));
        await h.Later(TimeSpan.FromHours(4));
        Assert.Single(h.Downloads.Started);
        await Post(h.Nora, id, "next");
        await h.Run();
        Assert.Equal((2, "Past.Lives.2023.1080p.BluRay-TWO"), (h.Downloads.Started.Count, h.Downloads.Started.Last().Name));
    }

    [Fact]
    public async Task A_question_and_its_answer_change_the_request()
    {
        await using var h = await House.Open();
        var id = await Asked(h, "s-95480", [1, 2]);
        var p = await Page(h, h.Nora, id);
        Assert.Equal(["Is season 1 enough to start with?", "Is a smaller file fine for you?", "Is English sound fine for you?", "Do you still want to see it?"], p.Questions.Select(q => q.Text));
        await Post(h.Nora, id, "ask", new AskPerson(QuestionKind.FirstSeason));
        Assert.Equal("waiting", (await h.Nora.Send("POST", $"/api/requests/{id}/ask", new AskPerson(QuestionKind.StillWanted)).Problem()).Code);
        await h.Run();
        Assert.Equal(("Slow Horses: Is season 1 enough to start with?", "aron"), (h.Told(NoteKind.Question).Single().Text, h.Told(NoteKind.Question).Single().To.Single()));
        Assert.Equal("not-allowed", (await h.Nora.Send("POST", $"/api/requests/{id}/answer", new AnswerRequest(true)).Problem()).Code);
        await Post(h.Aron, id, "answer", new AnswerRequest(true));
        Assert.Equal("answered", (await h.Aron.Send("POST", $"/api/requests/{id}/answer", new AnswerRequest(true)).Problem()).Code);
        await h.Run();
        Assert.Equal("Aron, about Slow Horses: Season 1 is enough", h.Told(NoteKind.Answer).Single().Text);
        var r = await h.Request(id);
        Assert.Equal([1], r.Wish.Seasons);
        Assert.Equal(6, r.Pieces.Count);
        await Post(h.Nora, id, "ask", new AskPerson(QuestionKind.English));
        await Post(h.Aron, id, "answer", new AnswerRequest(false));
        Assert.Empty((await h.Request(id)).Wish.Languages);
    }

    [Fact]
    public async Task Declined_with_a_reason_and_approved_after_all()
    {
        await using var h = await House.Open();
        var id = await Asked(h);
        await Post(h.Nora, id, "decline", new DeclineRequest("There isn't enough space right now"));
        await h.Settle();
        Assert.Equal(("Past Lives was declined", "Nora wrote: \"There isn't enough space right now\"", "Declined: There isn't enough space right now"), (h.Told(NoteKind.Declined).Single().Text, h.Told(NoteKind.Declined).Single().More, h.Told(NoteKind.Declined).Single().Short));
        var t = await h.Aron.Send("GET", "/api/requests/title/m-666277").Read<TitleAsk>();
        Assert.Equal((true, "There isn't enough space right now", true), (t.WasDeclined, t.DeclinedBecause, t.Request is null));
        var again = await h.Ask(h.Aron, "m-666277");
        Assert.Equal("open", (await h.Nora.Send("POST", $"/api/requests/{id}/approve").Problem()).Code);
        await h.Aron.Send("POST", $"/api/requests/{again}/cancel").Read<string>();
        await Post(h.Nora, id, "approve");
        await h.Settle();
        Assert.Equal((RequestState.Downloading, null), ((await h.Request(id)).State, (await h.Request(id)).DeclinedBecause));
    }

    // ---------- What isn't out yet, and what comes later ----------

    [Fact]
    public async Task A_movie_that_isnt_out_waits_for_its_day()
    {
        await using var h = await House.Open();
        h.Clock.Now = new(2023, 5, 20, 12, 0, 0, TimeSpan.Zero);
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        var p = await Page(h, h.Nora, id);
        Assert.Equal((RequestState.Approved, new DateTimeOffset(2023, 6, 1, 22, 0, 0, TimeSpan.Zero)), (p.Request.State, p.Request.HoldUntil));
        Assert.Contains(p.Request.Steps, s => s.Text == "Waits for its release on 2 June");
        Assert.Empty(h.Releases.Searches);
        h.Restart();
        h.Clock.Now = new(2023, 6, 2, 8, 0, 0, TimeSpan.Zero);
        await h.Run();
        Assert.Equal(RequestState.Downloading, await h.State(id));
    }

    [Fact]
    public async Task Seasons_nobody_looked_for_are_looked_for_at_once()
    {
        await using var h = await House.Open();
        h.Releases.Has.RemoveAll(x => x.Name.StartsWith("Slow", StringComparison.Ordinal));
        h.Releases.Has.AddRange(Enumerable.Range(1, 3).Select(n => ($"Slow.Horses.S0{n}.1080p-ONE", 10.0)));
        var id = await h.Ask(h.Aron, "s-95480", [1, 2]);
        await Page(h, h.Nora, id);
        await h.Run();
        Assert.Equal((20_000_000_000, false), ((await Page(h, h.Nora, id)).Gets!.Size, (await Page(h, h.Nora, id)).Look.Looking));
        var before = h.Releases.Searches.Count;

        // The same minute. Until the answer is here the page says that movo is looking, and not that nothing fits
        await h.Nora.Send("PATCH", $"/api/requests/{id}", To([1, 2, 3])).Read<string>();
        var p = await Page(h, h.Nora, id);
        Assert.Equal((true, null), (p.Look.Looking, p.Gets));
        await h.Run();
        Assert.Equal(30_000_000_000, (await Page(h, h.Nora, id)).Gets!.Size);
        // Only the new one was asked for, and going back and forth asks nothing
        Assert.Equal([3], h.Releases.Searches.Skip(before).SelectMany(w => w.Seasons).Distinct());
        var after = h.Releases.Searches.Count;
        foreach (var s in new int[][] { [1], [1, 2, 3], [2] }) { await h.Nora.Send("PATCH", $"/api/requests/{id}", To(s)).Read<string>(); await Page(h, h.Nora, id); await h.Run(); }
        Assert.Equal(after, h.Releases.Searches.Count);
    }

    [Fact]
    public void A_look_that_ends_doesnt_take_a_newer_wish_with_it()
    {
        var clock = new Clock();
        var eyes = new Eyes(clock);
        IReadOnlyList<EpisodeRef> one = House.Season(1), two = House.Season(2), both = [.. House.Season(1), .. House.Season(2)];
        Assert.True(eyes.Want("s", one, Looker.Usual));
        Assert.True(eyes.Want("s", both, Looker.Usual));
        eyes.Done("s", one, false);
        Assert.True(eyes.Looking("s"));
        eyes.Done("s", both, false);
        Assert.False(eyes.Looking("s"));
        foreach (var p in new[] { one, two, both }) Assert.False(eyes.Want("s", p, Looker.Usual));
        clock.Now += TimeSpan.FromMinutes(11);
        Assert.True(eyes.Want("s", two, Looker.Usual));
    }

    sealed class Announced(bool running) : ICatalogue
    {
        readonly StandInCatalogue own = new();
        public async Task<TitleInfo> Title(string titleId, CancellationToken cancel = default) => await own.Title(titleId, cancel) with { Running = running };
        public Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel = default) => own.Guess(name, year, kind, cancel);
        public Task<IReadOnlyList<EpisodeInfo>> Episodes(string titleId, int season, CancellationToken cancel = default) => own.Episodes(titleId, season, cancel);
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task A_series_that_goes_on_without_a_date_can_be_followed_and_one_that_ended_cant(bool running)
    {
        await using var h = await House.Open(s => s.AddSingleton<ICatalogue>(new Announced(running)));
        Task<FollowView> Follow() => h.Aron.Send("GET", "/api/requests/title/s-95396/follow").Read<FollowView>();
        // Nothing to follow before it is in the library
        Assert.False((await Follow()).Running);
        h.Library.Holdings["s-95396"] = new("s-95396", [House.File("/media/s1.mkv", 20, House.Season(1, 1, 9))]);
        var f = await Follow();
        Assert.Equal((running, null, null), (f.Running, f.Next, f.NextAirs));
    }

    [Fact]
    public async Task A_season_that_is_running_comes_so_far_and_then_week_by_week()
    {
        await using var h = await House.Open();
        // Season 2 airs from 10 January 2025, one a week, ten of them. Three are out
        h.Clock.Now = new(2025, 1, 25, 12, 0, 0, TimeSpan.Zero);
        h.Releases.Has.AddRange(Enumerable.Range(1, 5).Select(n => ($"Severance.S02E0{n}.1080p-ONE", 2.0)));
        var id = await h.Ask(h.Aron, "s-95396", [2]);
        await Post(h.Nora, id, "approve");
        await h.Settle();
        Assert.Equal([1, 2, 3], h.Downloads.Started.SelectMany(d => d.Order.Episodes).Select(e => e.Number).Order());
        foreach (var d in h.Downloads.Started.ToList())
        {
            h.Library.Holdings.AddOrUpdate("s-95396", _ => new("s-95396", [House.File($"/{d.Name}", 2, [.. d.Order.Episodes])]), (_, o) => o with { Files = [.. o.Files, House.File($"/{d.Name}", 2, [.. d.Order.Episodes])] });
            await h.Land(d, [.. d.Order.Episodes]);
        }

        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(id));
        var f = await h.Aron.Send("GET", "/api/requests/title/s-95396/follow").Read<FollowView>();
        Assert.Equal((true, true, true, new EpisodeRef(2, 4), new DateOnly(2025, 1, 31)), (f.Running, f.Get, f.Tell, f.Next, f.NextAirs));

        for (var i = 0; i < 6; i++) { h.Restart(); await h.Later(TimeSpan.FromDays(1)); }
        Assert.Equal(4, h.Downloads.Started.Count);
        var four = h.Downloads.Started.Last();
        Assert.Equal(new(2, 4), Assert.Single(four.Order.Episodes));
        h.Library.Holdings["s-95396"] = h.Library.Holdings["s-95396"] with { Files = [.. h.Library.Holdings["s-95396"].Files, House.File("/4", 2, new EpisodeRef(2, 4))] };
        await h.Land(four, new EpisodeRef(2, 4));
        await h.Run();
        Assert.Equal(("Episode 4 of season 2 of Severance is ready to watch", "aron"), (h.Told(NoteKind.Ready).Last().Text, h.Told(NoteKind.Ready).Last().To.Single()));
        await h.Nora.Send("PUT", "/api/requests/title/s-95396/follow", new FollowChange(false, null)).Read<string>();
        await h.Later(TimeSpan.FromDays(8));
        Assert.Equal(4, h.Downloads.Started.Count);
    }

    [Fact]
    public async Task Something_that_arrived_some_other_way()
    {
        await using var h = await House.Open();
        h.Releases.Has.Clear();
        var id = await h.Ask(h.Nora, "m-666277");
        await h.Settle();
        Assert.Equal(RequestState.Nothing, await h.State(id));
        h.Library.Holdings["m-666277"] = new("m-666277", [House.File("/media/a.mkv", 8)]);
        await h.Say(new LibraryChanged(["m-666277"]));
        await h.Run();
        Assert.Equal((RequestState.Ready, 1), (await h.State(id), h.Told(NoteKind.Ready).Count));
    }

    // ---------- Something is wrong with it ----------

    [Fact]
    public async Task Trying_choices_after_nothing_was_found_starts_nothing()
    {
        await using var h = await House.Open();
        h.Releases.Has.RemoveAll(x => x.Name.StartsWith("Past", StringComparison.Ordinal));
        h.Releases.Has.Add(("Past.Lives.2023.720p.WEB-DL-THREE", 2));
        var id = await h.Ask(h.Aron, "m-666277");
        await Post(h.Nora, id, "approve");
        await h.Settle();
        Assert.Equal(RequestState.Nothing, await h.State(id));
        async Task Set(string? quality, StartWhen? start) { await h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange(null, null, quality, null, start, null, null)).Read<string>(); await Page(h, h.Nora, id); await h.Later(TimeSpan.FromSeconds(20)); }
        foreach (var (quality, start) in new (string?, StartWhen?)[] { ("small", null), ("tv", null), ("small", null), (null, StartWhen.Tonight), (null, StartWhen.Now), (null, StartWhen.Tonight) })
        {
            await Set(quality, start);
            Assert.Equal((RequestState.Nothing, 0), (await h.State(id), h.Downloads.Started.Count));
        }

        // With Tonight chosen, Right away on the page is this
        await Post(h.Nora, id, "start");
        await h.Later(TimeSpan.FromSeconds(20));
        Assert.Equal((RequestState.Nothing, 0, StartWhen.Now), (await h.State(id), h.Downloads.Started.Count, (await h.Request(id)).Wish.Start));

        // Only the button does
        var offer = Assert.Single((await Page(h, h.Nora, id)).Offers, o => o.Fits);
        await h.Nora.Send("POST", $"/api/requests/{id}/take", new TakeRelease(offer.Id, false)).Read<string>();
        await h.Settle();
        Assert.Single(h.Downloads.Started);
    }

    sealed class Diary : IHandle<Happened>
    {
        public System.Collections.Concurrent.ConcurrentQueue<Happened> All { get; } = new();
        public Task Handle(Happened happened, CancellationToken cancel) { All.Enqueue(happened); return Task.CompletedTask; }
    }

    [Theory, InlineData(2, null), InlineData(45, "No indexer answered for 45 minutes"), InlineData(200, "No indexer answered for 3 hours")]
    public async Task The_history_says_how_long_no_indexer_answered(int minutes, string? title)
    {
        var diary = new Diary();
        await using var h = await House.Open(s => s.AddSingleton<IHandle<Happened>>(diary));
        h.Releases.Silent = true;
        await Post(h.Nora, await h.Ask(h.Aron, "m-666277"), "approve");
        h.Clock.Now += TimeSpan.FromSeconds(10);
        await h.Run();
        Assert.Empty(diary.All);
        h.Releases.Silent = false;
        h.Clock.Now += TimeSpan.FromMinutes(minutes);
        // Somebody else's search is the first that gets an answer. The ones after it say nothing new
        foreach (var id in new[] { "m-496243", "s-95480" }) { await Post(h.Nora, await h.Ask(h.Aron, id, id[0] == 's' ? [1] : null), "approve"); h.Clock.Now += TimeSpan.FromSeconds(10); await h.Run(); }
        if (title is null) Assert.Empty(diary.All);
        else Assert.Equal((title, true), Assert.Single(diary.All) is var d ? (d.Title, d.Problem) : default);
    }

    [Fact]
    public async Task A_copy_nobody_has_yet_is_looked_for_again_every_few_hours_as_the_page_says()
    {
        await using var h = await House.Open();
        h.Library.Holdings["m-666277"] = new("m-666277", [House.File("/media/a.mkv", 8)]);
        Task<BetterCopies> Better() => h.Nora.Send("GET", "/api/requests/title/m-666277/better?kind=language").Read<BetterCopies>();
        Assert.True((await Better()).Looking);
        await h.Run();
        var b = await Better();
        Assert.Equal(("Hungarian", 0, false), (b.Language, b.Offers.Count, b.Looking));
        var before = h.Releases.Searches.Count;
        await h.Later(TimeSpan.FromHours(3));
        Assert.Equal(before, h.Releases.Searches.Count);
        await h.Later(TimeSpan.FromHours(1.1));
        Assert.Equal(before + 1, h.Releases.Searches.Count);

        // Also after a restart, and nobody has to open the page for it
        h.Restart();
        h.Releases.Has.Add(("Past.Lives.2023.1080p.HUN-FOUR", 9));
        await h.Later(TimeSpan.FromHours(4.1));
        Assert.Equal(before + 2, h.Releases.Searches.Count);
        Assert.Equal("Past.Lives.2023.1080p.HUN-FOUR", Assert.Single((await Better()).Offers).Name);
        // Found, so that was the last time
        await h.Later(TimeSpan.FromHours(9));
        Assert.Equal(before + 2, h.Releases.Searches.Count);
    }

    [Fact]
    public async Task A_look_for_another_copy_ends_after_a_month_or_with_the_file()
    {
        await using var h = await House.Open();
        h.Library.Holdings["m-666277"] = new("m-666277", [House.File("/media/a.mkv", 8)]);
        h.Library.Holdings["m-496243"] = new("m-496243", [House.File("/media/b.mkv", 8)]);
        foreach (var id in new[] { "m-666277", "m-496243", "m-666277", "m-496243" }) { await h.Nora.Send("GET", $"/api/requests/title/{id}/better?kind=language").Read<BetterCopies>(); await h.Run(); }
        h.Library.Holdings.TryRemove("m-496243", out _);
        var before = h.Releases.Searches.Count;
        await h.Later(TimeSpan.FromHours(4.1));
        Assert.Equal(before + 1, h.Releases.Searches.Count);
        h.Clock.Now += TimeSpan.FromDays(31);
        await h.Run();
        await h.Later(TimeSpan.FromHours(5));
        Assert.Equal(before + 1, h.Releases.Searches.Count);
    }

    [Fact]
    public async Task Somebody_says_the_language_is_wrong_and_gets_another_copy()
    {
        await using var h = await House.Open();
        h.Releases.Has.Add(("Past.Lives.2023.1080p.HUN-FOUR", 9));
        var id = await h.Ask(h.Aron, "m-666277");
        await Post(h.Nora, id, "approve");
        await h.Settle();
        var first = h.Downloads.Started.Single();
        h.Library.Holdings["m-666277"] = new("m-666277", [House.File("/media/a.mkv", 8)]);
        await h.Land(first);
        await h.Run();
        // A viewer can say it too
        await h.Mate.Send("POST", "/api/wrong", new ReportWrong("m-666277", WrongKind.Language)).Read<string>();
        await h.Mate.Send("POST", "/api/wrong", new ReportWrong("m-666277", WrongKind.Language)).Read<string>();
        await h.Run();
        Assert.Equal(("Mate, about Past Lives: the language is wrong", "nora"), (h.Told(NoteKind.Problem).Single().Text, h.Told(NoteKind.Problem).Single().To.Single()));
        Assert.True((await h.Mate.Send("GET", "/api/wrong/m-666277").Read<WrongPage>()).Mine);
        Assert.Equal(("Past Lives", WrongKind.Language, "Mate"), Assert.Single((await h.Nora.Send("GET", "/api/overview/needs").Read<RequestNeeds>()).Wrong) is var w ? (w.TitleName, w.Kind, w.By.Name) : default);

        // The one that is here isn't another one, whatever is wrong with it
        Assert.DoesNotContain((await h.Nora.Send("GET", "/api/requests/title/m-666277/better?kind=picture").Read<BetterCopies>()).Offers, o => o.Name == first.Name);
        var b = await h.Nora.Send("GET", "/api/requests/title/m-666277/better?kind=language").Read<BetterCopies>();
        Assert.Equal(("Hungarian", "Past.Lives.2023.1080p.HUN-FOUR"), (b.Language, Assert.Single(b.Offers).Name));
        async Task<(int Admin, int Overview, bool Mine)> Said() => ((await h.Nora.Send("GET", "/api/wrong/m-666277").Read<WrongPage>()).Reports.Count, (await h.Nora.Send("GET", "/api/overview/needs").Read<RequestNeeds>()).Wrong.Count, (await h.Mate.Send("GET", "/api/wrong/m-666277").Read<WrongPage>()).Mine);
        Assert.Equal((1, 1, true), await Said());
        var swap = await h.Nora.Send("POST", "/api/requests/title/m-666277/better", new SwapCopy(b.Offers[0].Id, null, WrongKind.Language)).Read<AskAnswer>();
        // Gone while another copy is on its way, and back when that one never comes
        Assert.Equal((0, 0, false), await Said());
        await h.Settle();
        Assert.Equal((0, 0, false), await Said());
        // That one is broken, and there is no other: the overview says so in its place, and for the one who said it nothing is solved
        await h.Say(new DownloadFailed(h.Downloads.Started.Last().Id, swap.RequestId, "The archive is broken."));
        await h.Settle();
        Assert.Equal(RequestState.Nothing, await h.State(swap.RequestId));
        Assert.Equal((0, 0, true), await Said());
        Assert.Equal(swap.RequestId, Assert.Single((await h.Nora.Send("GET", "/api/overview/needs").Read<RequestNeeds>()).Stuck).Id);
        await Post(h.Nora, swap.RequestId, "cancel");
        await h.Settle();
        Assert.Equal((1, 1, true), await Said());
        h.Clock.Now += TimeSpan.FromMinutes(1);
        swap = await h.Nora.Send("POST", "/api/requests/title/m-666277/better", new SwapCopy(b.Offers[0].Id, null, WrongKind.Language)).Read<AskAnswer>();
        await h.Settle();
        Assert.Equal((0, 0, false), await Said());
        // What somebody says after that is about something else
        h.Clock.Now += TimeSpan.FromMinutes(1);
        await h.Lili.Send("POST", "/api/wrong", new ReportWrong("m-666277", WrongKind.Picture)).Read<string>();
        Assert.Equal((1, 1, false), await Said());
        Assert.Equal("Past.Lives.2023.1080p.HUN-FOUR", h.Downloads.Started.Last().Name);
        await h.Land(h.Downloads.Started.Last());
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(swap.RequestId));
        Assert.Contains(h.Told(NoteKind.Ready), n => n.Text == "Another copy of Past Lives is here" && n.To.Order(StringComparer.Ordinal).SequenceEqual(["lili", "mate"]));
        Assert.Empty((await h.Nora.Send("GET", "/api/wrong/m-666277").Read<WrongPage>()).Reports);
    }

    /// <summary>Quick presses go out one after the other, and each of them only knows the page as it was before the others.</summary>
    [Fact]
    public async Task One_season_after_the_other_never_undoes_the_one_before()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, "s-95480", [1, 2]);
        Task<HttpResponseMessage> Send(params SeasonPick[] picks) => h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange(null, null, null, null, null, null, null, picks));
        Task<string> Pick(params SeasonPick[] picks) => Send(picks).Read<string>();
        async Task<(string Seasons, string Episodes)> Now()
        {
            var w = (await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>()).Wish;
            return (string.Join(" ", w.Seasons), string.Join(" ", w.Episodes.Select(e => $"{e.Season}x{e.Number}")));
        }

        foreach (var season in new[] { 3, 4, 3 }) await Pick(new SeasonPick(season, null));
        Assert.Equal(("1 2 3 4", ""), await Now());
        await Pick(new SeasonPick(2, []));
        await Pick(new SeasonPick(1, [3, 2]));
        Assert.Equal(("3 4", "1x2 1x3"), (await Now()) is var (a, b) ? (a, string.Join(" ", b.Split(' ').Order(StringComparer.Ordinal))) : default);
        // The other choices leave the seasons alone, and all of a season takes the place of some of it
        await h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange(null, null, "small", null, null, null, null)).Read<string>();
        await Pick(new SeasonPick(1, null), new SeasonPick(4, []));
        Assert.Equal(("1 3", ""), await Now());
        Assert.Equal("small", (await h.Request(id)).Wish.QualityId);

        Assert.Contains("has no season 19", await PackTests.Refused(Send(new SeasonPick(19, null))), StringComparison.Ordinal);
        Assert.Contains("at least one season", await PackTests.Refused(Send(new SeasonPick(1, []), new SeasonPick(3, []))), StringComparison.Ordinal);
        Assert.Equal(("1 3", ""), await Now());
    }

    /// <summary>movo never deletes a file it didn't put there, so it doesn't promise that either.</summary>
    [Fact]
    public async Task The_sheet_says_when_the_old_file_stays()
    {
        await using var h = await House.Open();
        h.Library.Holdings["m-666277"] = new("m-666277", [House.File("/media/Movies/old.mkv", 4)]);
        h.Library.Holdings["s-95480"] = new("s-95480", [House.File("/media/Series/s1.mkv", 20, House.Season(1)), House.File("/media/Series/s2.mkv", 20, House.Season(2))]);
        async Task<bool> Stays(string title) => (await h.Nora.Send("GET", $"/api/requests/title/{title}/better?kind=picture{(title[0] == 's' ? "&season=1" : "")}").Read<BetterCopies>()).Stays;
        Assert.Equal((false, false), (await Stays("m-666277"), await Stays("s-95480")));
        h.Downloads.Older.UnionWith(["/media/Movies/old.mkv", "/media/Series/s2.mkv"]);
        // Season 2 is no reason to say it about season 1
        Assert.Equal((true, false), (await Stays("m-666277"), await Stays("s-95480")));
        h.Downloads.Older.Add("/media/Series/s1.mkv");
        Assert.True(await Stays("s-95480"));
    }
}
