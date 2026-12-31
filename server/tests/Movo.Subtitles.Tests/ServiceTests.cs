using System.Net;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Subtitles.Tests;

/// <summary>The account and its limit, and a service that is away, says nonsense, or isn't who it should be.</summary>
public class ServiceTests
{
    [Fact]
    public async Task Try_it_says_what_works_and_keeps_nothing()
    {
        await using var h = await Home.Open(signIn: false);
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Home: ["hu"])).Read<SubtitleSettings>();
        h.Film(Home.Rain, "Rain (2019)");
        h.Offer(1, Home.Rain);
        h.Offer(2, Home.Rain);
        await h.Round();
        var tried = await h.Try();
        Assert.Equal(["OpenSubtitles answers", "The key is right", "The name and password are right", "You get 20 a day", "It has Hungarian ones", "movo can save next to your films"], tried.Trial.Steps.Select(s => s.Text));
        Assert.Equal(["movo counts along and never asks for more", "Tried with Parasite. 2 found, nothing taken", $"In {h.Movies} and {h.Series}"], tried.Trial.Steps.Skip(3).Select(s => s.Say));
        Assert.True(tried.Trial.Steps.All(s => s.Ok));
        Assert.Equal((null, 20), (tried.Trial.Problem, tried.Most));
        Assert.Equal(SubtitleService.Off, (await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>()).Service);
        Assert.Empty(h.Site.Counted);
        Assert.Empty(h.Site.Faults);
    }

    [Fact]
    public async Task A_wrong_password_is_tried_once_and_never_again_by_itself()
    {
        await using var h = await Home.Open(signIn: false);
        var tried = await h.Try(password: "wrong one");
        Assert.Equal((null, "refused", "password"), (tried.Ticket, tried.Trial.Problem!.Code, tried.Trial.Problem.Field));
        Assert.Equal(["OpenSubtitles answers", "The key is right", "The name or the password is wrong"], tried.Trial.Steps.Select(s => s.Text));
        Assert.Single(h.Site.Asked, "POST login");

        // It was right once, and then somebody changed it there
        await h.Start();
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Home: ["hu"])).Read<SubtitleSettings>();
        h.Clock.Ahead += TimeSpan.FromMinutes(1);
        h.Offer(1, print: h.Film());
        h.Site.Refuses = true;
        h.Site.Asked.Clear();
        await h.After(TimeSpan.FromHours(2), 10);
        Assert.Single(h.Site.Asked, "POST login");
        var now = await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>();
        Assert.Equal((SubtitleService.Refused, false), (now.Service, now.KeyRefused));
        Assert.NotNull(now.Since);
        Assert.Equal(SubtitleNeedKind.SignIn, Assert.Single(await h.Nora.Send("GET", "/api/subtitles/needs").Read<List<SubtitleNeed>>()).Kind);
        var line = Assert.Single(await h.App.Services.GetServices<IHealth>().Single(x => x is Health).Look());
        Assert.Equal((HealthLevel.Broken, "OpenSubtitles.com doesn't accept the sign-in"), (line.Level, line.Title));
        // Another one works, and what waited goes on
        await h.Start(password: "nine green umbrellas");
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal(SubtitleService.Fine, (await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>()).Service);
    }

    // ---------- The key ----------

    [Theory]
    [InlineData(403)]
    [InlineData(401)]
    public async Task A_wrong_key_is_named_and_the_password_never_goes_out(int status)
    {
        await using var h = await Home.Open(signIn: false);
        h.Site.KeyStatus = status;
        var tried = await h.Try(key: "a-wrong-key");
        Assert.Equal((null, "key", "key"), (tried.Ticket, tried.Trial.Problem!.Code, tried.Trial.Problem.Field));
        Assert.Equal(["OpenSubtitles answers", "The key is wrong"], tried.Trial.Steps.Select(s => s.Text));
        Assert.False(tried.Trial.Steps[^1].Ok);
        Assert.Equal(["GET infos/formats"], h.Site.Asked);
        Assert.Null((await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>()).Key);
        Assert.NotNull((await h.Try()).Ticket);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("two words")]
    [InlineData("one\nline more")]
    [InlineData("tab\there")]
    [InlineData("kulcs-őű")]
    [InlineData("long")]
    public async Task What_cant_be_a_key_is_said_at_its_field_and_goes_nowhere(string? key)
    {
        await using var h = await Home.Open(signIn: false);
        var no = await h.Nora.Send("POST", "/api/subtitles/site/try", new SubtitleSignIn("home", Home.Password, key is "long" ? new string('k', 201) : key)).Problem();
        Assert.Equal(("key", "key"), (no.Code, no.Field));
        Assert.Empty(h.Site.Asked);
    }

    [Fact]
    public async Task A_key_that_is_taken_back_is_said_and_tried_again_by_itself_and_the_password_is_not()
    {
        await using var h = await Home.Open();
        h.Clock.Ahead += TimeSpan.FromMinutes(1);
        h.Offer(1, print: h.Film());
        h.Site.RefusesKey = true;
        h.Site.Asked.Clear();
        await h.After(TimeSpan.FromMinutes(10), 12);
        var now = await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>();
        Assert.Equal((SubtitleService.Refused, true), (now.Service, now.KeyRefused));
        Assert.NotNull(now.Since);
        var settings = await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>();
        Assert.Equal((true, "••••••••3f7a", false), (settings.KeyRefused, settings.Key, settings.KeyFixed));
        Assert.Equal(SubtitleNeedKind.Key, Assert.Single(await h.Nora.Send("GET", "/api/subtitles/needs").Read<List<SubtitleNeed>>()).Kind);
        var line = Assert.Single(await h.App.Services.GetServices<IHealth>().Single(x => x is Health).Look());
        Assert.Equal((HealthLevel.Broken, "OpenSubtitles.com doesn't accept the key", "Change the key"), (line.Level, line.Title, line.Act!.Label));
        Assert.DoesNotContain("POST login", h.Site.Asked);

        // Two hours with one no, and then one more question about the key every six hours
        var asked = h.Site.Asked.Count;
        await h.After(TimeSpan.FromHours(1), 13);
        Assert.Equal(["GET infos/formats", "GET infos/formats"], h.Site.Asked.Skip(asked));
        // It was their mistake
        h.Site.RefusesKey = false;
        await h.After(TimeSpan.FromHours(3), 3);
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal((SubtitleService.Fine, false), (await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>() is var on ? (on.Service, on.KeyRefused) : default));
        Assert.Empty(h.Site.Faults);
    }

    [Fact]
    public async Task Another_key_goes_in_with_the_next_sign_in_and_without_one_the_saved_one_counts()
    {
        await using var h = await Home.Open();
        h.Site.RefusesKey = true;
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        Assert.Equal("key", (await h.Try()).Trial.Problem!.Code);
        Assert.Equal((SubtitleService.Fine, "••••••••9c21"), (await h.Start(key: "another-key-of-this-home-9c21") is var s ? (s.Service, s.Key) : default));
        // Only the password is new
        var tried = await h.Nora.Send("POST", "/api/subtitles/site/try", new SubtitleSignIn("home", "nine green umbrellas")).Read<SubtitleTrial>();
        Assert.Equal((SubtitleService.Fine, "••••••••9c21"), (await h.Nora.Send("PUT", "/api/subtitles/site", new SubtitleStart(tried.Ticket!)).Read<SubtitleSettings>() is var t ? (t.Service, t.Key) : default));
        Assert.Equal("another-key-of-this-home-9c21", h.Site.LastKey);
    }

    [Fact]
    public async Task A_no_that_is_not_about_the_key_doesnt_blame_it()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        h.Site.Instead = async (c, what) => { if (what != "subtitles") return false; c.Response.StatusCode = 403; await c.Response.WriteAsync("{}"); return true; };
        await h.Round();
        Assert.Equal((SubtitleService.Away, false), (await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>() is var now ? (now.Service, now.KeyRefused) : default));
    }

    [Fact]
    public async Task A_key_from_the_start_wins_and_then_nobody_is_asked_for_one()
    {
        await using var h = await Home.Open(signIn: false, given: true);
        var before = await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>();
        Assert.Equal((true, null), (before.KeyFixed, before.Key));
        var no = await h.Nora.Send("POST", "/api/subtitles/site/try", new SubtitleSignIn("home", Home.Password, "another")).Problem();
        Assert.Equal(("fixed", "key"), (no.Code, no.Field));
        var tried = await h.Try();
        Assert.DoesNotContain("The key is right", tried.Trial.Steps.Select(s => s.Text));
        await h.Start();
        Assert.Equal(Home.Given, h.Site.LastKey);

        // It is taken back, and nobody here can change that
        h.Site.RefusesKey = true;
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        var line = Assert.Single(await h.App.Services.GetServices<IHealth>().Single(x => x is Health).Look());
        Assert.Equal(("OpenSubtitles.com doesn't accept the key", null), (line.Title, line.Act));
        // An update brings another one, and that is all it takes
        await h.Restart($"--{OpenSubtitles.Setting}=the-next-key-of-movo");
        await h.Round();
        Assert.Equal((SubtitleService.Fine, "the-next-key-of-movo"), ((await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>()).Service, h.Site.LastKey));
    }

    [Fact]
    public async Task A_key_somebody_put_in_stays_when_movo_brings_its_own_and_goes_with_the_sign_in()
    {
        await using var h = await Home.Open();
        await h.Restart($"--{OpenSubtitles.Setting}={Home.Given}");
        await h.Start(password: "nine green umbrellas");
        Assert.Equal(Home.Given, h.Site.LastKey);
        await h.Restart($"--{OpenSubtitles.Setting}=");
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        Assert.Equal((SubtitleService.Fine, Home.Key), (await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>() is var now ? (now.Service, h.Site.LastKey) : default));

        // Whoever signs out has ten minutes to take that back. Then the key is gone, too
        await h.Nora.Send("DELETE", "/api/subtitles/site").Read<SubtitleSettings>();
        Assert.Equal((SubtitleService.Fine, "••••••••3f7a"), (await h.Nora.Send("POST", "/api/subtitles/site/undo").Read<SubtitleSettings>() is var on ? (on.Service, on.Key) : default));
        await h.Nora.Send("DELETE", "/api/subtitles/site").Read<SubtitleSettings>();
        await h.After(TimeSpan.FromHours(7), 2);
        Assert.Equal((SubtitleService.Off, null), (await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>() is var gone ? (gone.Service, gone.Key) : default));
        Assert.DoesNotContain(await h.Rows(db => db.Database.SqlQueryRaw<string>("SELECT \"Json\" AS \"Value\" FROM \"Settings\"").ToListAsync()), s => s.Contains("\"key\":\"", StringComparison.Ordinal));
    }

    /// <summary>What 0.2.0 saved has no key in it: it only looked for subtitles when it was started with one.</summary>
    [Fact]
    public async Task What_an_earlier_movo_saved_goes_on_with_its_key_and_asks_for_one_without_it()
    {
        await using var h = await Home.Open(signIn: false, given: true);
        var locked = h.App.Services.GetRequiredService<Secrets>().Lock(Home.Password);
        var json = $$"""{"user":"home","password":"{{locked}}","token":null,"at":null,"left":12,"most":20,"goesOnAt":null,"refusedAt":null}""";
        await h.Rows(db => db.Database.ExecuteSqlAsync($"INSERT INTO Settings (Key, Json) VALUES ('OpenSubtitlesAccount', {json})"));
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        Assert.Equal((SubtitleService.Fine, "home"), (await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>() is var s ? (s.Service, s.User) : default));

        await h.Restart($"--{OpenSubtitles.Setting}=");
        Assert.Equal((SubtitleService.Refused, true, "home", null), (await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>() is var t ? (t.Service, t.KeyRefused, t.User, t.Key) : default));
        var asked = h.Site.Asked.Count;
        await h.After(TimeSpan.FromHours(7), 2);
        Assert.Equal(asked, h.Site.Asked.Count);
        Assert.Equal((SubtitleService.Fine, "••••••••3f7a"), (await h.Start() is var u ? (u.Service, u.Key) : default));
        Assert.Empty(h.Site.Faults);
    }

    [Fact]
    public async Task When_the_sign_in_runs_out_it_signs_in_again_once_and_goes_on()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        h.Site.SignOut();
        h.Site.Asked.Clear();
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Single(h.Site.Asked, "POST login");
    }

    [Fact]
    public async Task The_password_and_the_key_are_only_on_the_disk_locked_and_in_no_answer_and_no_log()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        h.Site.SignOut();
        await h.Round();
        var said = new List<string>();
        foreach (var path in new[] { "", "/settings", "/needs", "/history", $"/titles/{Home.Dune}", $"/titles/{Home.Dune}/hu", "/mine" }) said.Add(await h.Nora.Send("GET", $"/api/subtitles{path}").Read<string>());
        said.Add(string.Join('\n', h.Log.Lines));
        said.AddRange(await h.Rows(db => db.Database.SqlQueryRaw<string>("SELECT \"Json\" AS \"Value\" FROM \"Settings\"").ToListAsync()));
        Assert.All(said, s => { Assert.DoesNotContain(Home.Password, s); Assert.DoesNotContain(Home.Key, s); Assert.DoesNotContain("made-up.", s); });
        Assert.Contains(said, s => s.Contains("\"user\":\"home\"", StringComparison.Ordinal));
        foreach (var file in Directory.EnumerateFiles(h.Data, "*", SearchOption.AllDirectories))
        {
            using var open = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var read = new StreamReader(open, System.Text.Encoding.Latin1);
            var all = await read.ReadToEndAsync();
            Assert.DoesNotContain(Home.Password, all);
            Assert.DoesNotContain(Home.Key, all);
        }
    }

    [Fact]
    public async Task It_stops_at_the_limit_goes_on_when_the_service_says_and_counts_nothing_twice()
    {
        await using var h = await Home.Open();
        h.Site.Most = 5;
        h.Site.Used = 3;
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        var films = h.Season(episodes: 4);
        for (var n = 1; n <= 4; n++) h.Offer(n, Home.Horses, print: films[n - 1], season: 1, episode: n, minutes: 50);
        await h.Round();
        Assert.Equal([1, 2], h.Site.Counted);
        var now = await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>();
        Assert.Equal((SubtitleService.UsedUp, 0, 5), (now.Service, now.Left, now.Most));
        Assert.Equal(new(13, 3, 0), now.GoesOnAt!.Value.UtcDateTime.TimeOfDay);
        Assert.Equal([SubtitleState.Here, SubtitleState.Here, SubtitleState.UsedUp, SubtitleState.UsedUp], (await h.Title(Home.Horses)).Languages.Single().Pieces.Select(p => p.State));
        // Not one question more today
        var asked = h.Site.Asked.Count;
        for (var i = 0; i < 5; i++) await h.Round();
        Assert.Equal(asked, h.Site.Asked.Count);
        Assert.Equal("used-up", (await h.Nora.Send("GET", $"/api/subtitles/titles/{Home.Horses}/hu/offers?season=1&episode=4").Read<SubtitleOffers>().ContinueWith(async t =>
            await h.Nora.Send("POST", $"/api/subtitles/titles/{Home.Horses}/hu/offers/{(await t).Offers[0].Id}").Problem()).Unwrap()).Code);
        h.Clock.Ahead += now.GoesOnAt.Value - h.Clock.GetUtcNow() + TimeSpan.FromSeconds(10);
        await h.Round();
        await h.Round();
        Assert.Equal([1, 2, 3, 4], h.Site.Counted);
        Assert.DoesNotContain(h.Site.Asked, a => a == "POST download" && h.Site.Used > h.Site.Most);
    }

    [Fact]
    public async Task With_nothing_left_not_even_the_question_goes_out()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        (h.Site.Most, h.Site.Used) = (5, 5);
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        var no = await Assert.ThrowsAsync<SiteTrouble>(() => h.App.Services.GetRequiredService<ISite>().Take("opensubtitles:1", default));
        Assert.Equal(SubtitleService.UsedUp, no.Why);
        Assert.DoesNotContain("POST download", h.Site.Asked);
    }

    [Fact]
    public async Task Somebody_else_used_the_account_in_the_middle_and_movo_believes_the_service()
    {
        await using var h = await Home.Open();
        var films = h.Season(episodes: 3);
        for (var n = 1; n <= 3; n++) h.Offer(n, Home.Horses, print: films[n - 1], season: 1, episode: n, minutes: 50);
        h.Site.Before = what => { if (what == "download" && h.Site.Counted.Count == 1) h.Site.Used = 20; return Task.CompletedTask; };
        await h.Round();
        Assert.Equal([1], h.Site.Counted);
        Assert.Equal(2, h.Site.Asked.Count(a => a == "POST download"));
        Assert.Equal((SubtitleService.UsedUp, 0), ((await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>()).Service, (await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>()).Left!.Value));
    }

    [Fact]
    public async Task A_download_that_breaks_off_is_asked_for_again_and_counted_once()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        h.Site.Instead = (c, what) => { if (what == "file") c.Response.StatusCode = 503; return Task.FromResult(what == "file"); };
        await h.Round();
        Assert.Empty(h.Files);
        Assert.Equal(SubtitleState.Away, (await h.Piece()).State);
        h.Site.Instead = null;
        await h.After(TimeSpan.FromMinutes(31));
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal([1], h.Site.Counted);
    }

    [Fact]
    public async Task While_the_service_is_away_it_asks_every_half_hour_and_nothing_is_lost()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        h.Site.Down = true;
        h.Site.Asked.Clear();
        await h.After(TimeSpan.FromMinutes(1), 65);
        Assert.InRange(h.Site.Asked.Count, 2, 6);
        var piece = await h.Piece();
        Assert.Equal((SubtitleState.Away, 0), (piece.State, piece.Tries));
        Assert.Equal(SubtitleService.Away, (await h.Nora.Send("GET", "/api/subtitles").Read<SubtitlesView>()).Service);
        h.Site.Down = false;
        Assert.Equal(SubtitleService.Fine, (await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>()).Service);
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
    }

    [Theory]
    [InlineData("<html>Wait</html>")]
    [InlineData("[1,2")]
    [InlineData("{\"data\":\"none\"}")]
    [InlineData("null")]
    [InlineData("large")]
    public async Task An_answer_that_is_nonsense_is_no_answer(string said)
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        var sent = 0;
        h.Site.Instead = async (c, what) =>
        {
            if (what != "subtitles") return false;
            c.Response.ContentType = "application/json";
            if (said != "large") { await c.Response.WriteAsync(said); return true; }
            // It doesn't say how long it is, and movo hangs up long before the end
            try
            {
                for (var i = 0; i < 20_000; i++)
                {
                    await c.Response.Body.WriteAsync(new byte[10_000], c.RequestAborted);
                    // Once nobody listens, writing takes no time at all. Without a rest all of it is "sent" before this side hears that movo has hung up
                    if (Interlocked.Increment(ref sent) % 100 == 0) await Task.Delay(5, c.RequestAborted);
                }
            }
            catch (Exception e) when (e is IOException or OperationCanceledException) { }
            return true;
        };
        await h.Round();
        Assert.Empty(h.Files);
        Assert.Equal((SubtitleState.Away, 0), ((await h.Piece()).State, (await h.Piece()).Tries));
        Assert.InRange(sent, 0, 5_000);
        h.Site.Instead = null;
        await h.After(TimeSpan.FromMinutes(31));
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
    }

    [Fact]
    public async Task One_odd_line_in_an_answer_doesnt_hide_the_others()
    {
        await using var h = await Home.Open();
        h.Film();
        h.Offer(7);
        h.Site.Instead = async (c, what) =>
        {
            if (what != "subtitles") return false;
            await c.Response.WriteAsJsonAsync(new
            {
                data = new object?[]
                {
                    null, 5, new { }, new { attributes = 3 }, new { attributes = new { language = "hu" } }, new { attributes = new { language = "hu", files = new object[] { 1 } } }, new { attributes = new { language = "hu", files = new[] { new { file_id = -4 } } } },
                    new { attributes = new { language = "xx", files = new[] { new { file_id = 9 } } } },
                    new { attributes = new { language = "HU", ratings = "9.5", votes = "12", fps = "NaN", download_count = 1e300, release = "A\u202eB\n" + new string('x', 5000), files = new[] { new { file_id = 7, file_name = "../../../etc/passwd" } } } },
                },
            });
            return true;
        };
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
    }

    // ---------- Without it ----------

    [Fact]
    public async Task A_server_without_this_part_says_so_and_nothing_else()
    {
        await using var app = await TestApp.Start([]);
        var said = await (await app.SignIn("Nora", Role.Owner)).Send("GET", "/api/subtitles").Read<SubtitlesView>();
        Assert.Equal((SubtitleService.Off, null, 0), (said.Service, said.Credit, said.Home.Count + said.Mine.Count));
    }

    // ---------- Who gets the key ----------

    /// <summary>The true addresses, and nobody there: what movo would have asked is written down.</summary>
    sealed class Recorder : HttpMessageHandler
    {
        public List<(string At, bool Key, bool SignedIn)> Asked { get; } = [];
        public List<TimeSpan> When { get; } = [];
        readonly System.Diagnostics.Stopwatch since = System.Diagnostics.Stopwatch.StartNew();
        public Func<string, HttpResponseMessage?> Say { get; set; } = _ => null;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage ask, CancellationToken cancel)
        {
            When.Add(since.Elapsed);
            Asked.Add((ask.RequestUri!.AbsoluteUri, ask.Headers.Contains("Api-Key"), ask.Headers.Authorization is not null));
            var path = ask.RequestUri.AbsolutePath;
            return Task.FromResult(Say(ask.RequestUri.AbsoluteUri) ?? (path.EndsWith("/infos/user", StringComparison.Ordinal) ? Json("""{"data":{"allowed_downloads":20,"remaining_downloads":20}}""") : new(HttpStatusCode.OK) { Content = new StringContent("words") }));
        }

        public static HttpResponseMessage Json(string text) => new(HttpStatusCode.OK) { Content = new StringContent(text) };
    }

    static async Task<Recorder> True(string home, string link = "https://www.opensubtitles.com/download/x", string? to = null, string? moved = null, double apart = 0)
    {
        var there = new Recorder();
        there.Say = at => at.EndsWith("/infos/formats", StringComparison.Ordinal) ? Recorder.Json("""{"data":{}}""") : at.EndsWith("/login", StringComparison.Ordinal) ? Recorder.Json($$$"""{"token":"t","base_url":"{{{home}}}","user":{"allowed_downloads":20}}""") : at.EndsWith("/download", StringComparison.Ordinal) ? Recorder.Json($$"""{"link":"{{link}}","remaining":19}""")
            : moved is not null && at == "https://api.opensubtitles.com/api/v1/infos/user" ? new(HttpStatusCode.MovedPermanently) { Headers = { Location = new(moved, UriKind.RelativeOrAbsolute) } }
            : to is not null && at == link ? new(HttpStatusCode.Found) { Headers = { Location = new(to, UriKind.RelativeOrAbsolute) } } : null;
        await using var app = await TestApp.Start([new SubtitlesModule()], s => s.AddSingleton<ITracks, Downloads.Tracks>().AddHttpClient(OpenSubtitles.Client).ConfigurePrimaryHttpMessageHandler(() => there), $"--{OpenSubtitles.Setting}=made-up");
        var site = (OpenSubtitles)app.Services.GetRequiredService<ISite>();
        Assert.InRange(site.Apart, TimeSpan.FromMilliseconds(200), TimeSpan.FromSeconds(1));
        site.Apart = TimeSpan.FromMilliseconds(apart);
        var (ticket, _, _) = await site.SignIn("home", "a password", null, default);
        if (ticket is not null) await site.Keep(ticket, default);
        try { await site.Take("opensubtitles:5", default); }
        catch (Exception e) when (e is Problem or SiteTrouble) { }
        return there;
    }

    [Theory]
    [InlineData("vip-api.opensubtitles.com", "vip-api.opensubtitles.com")]
    [InlineData("api.opensubtitles.com", "api.opensubtitles.com")]
    [InlineData("https://vip-api.opensubtitles.com/api/v1", "vip-api.opensubtitles.com")]
    [InlineData("opensubtitles.com.example.org", "api.opensubtitles.com")]
    [InlineData("evilopensubtitles.com", "api.opensubtitles.com")]
    [InlineData("api.opensubtitles.com@example.org", "api.opensubtitles.com")]
    [InlineData("api.opensubtitles.com:8443", "api.opensubtitles.com")]
    [InlineData("http://api.opensubtitles.com", "api.opensubtitles.com")]
    [InlineData("example.org/.opensubtitles.com", "api.opensubtitles.com")]
    [InlineData("127.0.0.1", "api.opensubtitles.com")]
    [InlineData("", "api.opensubtitles.com")]
    public async Task Only_their_own_address_gets_the_key_after_a_sign_in(string named, string used)
    {
        var there = await True(named);
        Assert.Equal(("https://api.opensubtitles.com/api/v1/infos/formats", true, false), there.Asked[0]);
        Assert.Equal("https://api.opensubtitles.com/api/v1/login", there.Asked[1].At);
        Assert.All(there.Asked.Skip(2).Where(a => a.Key), a => Assert.StartsWith($"https://{used}/api/v1/", a.At));
        Assert.Contains(there.Asked, a => a.At == $"https://{used}/api/v1/infos/user" && a.SignedIn);
    }

    [Theory]
    [InlineData("https://www.opensubtitles.com/download/x", null, 1)]
    [InlineData("https://dl.opensubtitles.com/x", "/y", 2)]
    [InlineData("https://www.opensubtitles.com/download/x", "https://example.org/x", 1)]
    [InlineData("https://www.opensubtitles.com/download/x", "http://192.168.1.1/", 1)]
    [InlineData("https://example.org/x", null, 0)]
    [InlineData("http://www.opensubtitles.com/x", null, 0)]
    [InlineData("file:///etc/passwd", null, 0)]
    public async Task A_file_only_comes_from_their_own_addresses_and_without_the_key(string link, string? to, int asked)
    {
        var there = await True("api.opensubtitles.com", link, to);
        var files = there.Asked.Where(a => !a.At.StartsWith("https://api.opensubtitles.com/", StringComparison.Ordinal)).ToList();
        Assert.Equal(asked, files.Count);
        Assert.All(files, f => Assert.Equal((false, false), (f.Key, f.SignedIn)));
        Assert.DoesNotContain(files, f => !new Uri(f.At).Host.EndsWith(".opensubtitles.com", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("https://vip-api.opensubtitles.com/api/v1/infos/user", true)]
    [InlineData("/api/v1/infos/user/", true)]
    [InlineData("https://www.opensubtitles.com/api/v1/infos/user", false)]
    [InlineData("https://example.org/api/v1/infos/user", false)]
    [InlineData("http://api.opensubtitles.com/api/v1/infos/user", false)]
    [InlineData("https://api.opensubtitles.com.example.org/", false)]
    public async Task When_they_move_the_key_only_goes_to_their_server_for_programs(string moved, bool follows)
    {
        var there = await True("api.opensubtitles.com", moved: moved);
        var at = new Uri(new Uri("https://api.opensubtitles.com/"), moved).AbsoluteUri;
        Assert.Equal(follows, there.Asked.Any(a => a.At == at));
        Assert.All(there.Asked.Where(a => a.Key || a.SignedIn), a => Assert.True(new Uri(a.At) is { Scheme: "https", Host: "api.opensubtitles.com" or "vip-api.opensubtitles.com" }, a.At));
    }

    [Fact]
    public async Task Questions_keep_their_distance()
    {
        var there = await True("api.opensubtitles.com", apart: 150);
        Assert.True(there.When.Count >= 4);
        Assert.All(there.When.Zip(there.When.Skip(1)), t => Assert.InRange((t.Second - t.First).TotalMilliseconds, 140, 60_000));
    }

    // ---------- Taking it out again ----------

    [Fact]
    public async Task The_sign_in_can_be_taken_out_and_put_back_for_ten_minutes()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        await h.Round();
        Assert.Equal((SubtitleService.Off, null), (await h.Nora.Send("DELETE", "/api/subtitles/site").Read<SubtitleSettings>() is var off ? (off.Service, off.User) : default));
        Assert.Single(h.Site.Asked, "DELETE logout");
        // What is here stays
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        h.Film(Home.Rain, "Rain (2019)");
        await h.Round();
        Assert.Equal((SubtitleState.Here, SubtitleState.Off), ((await h.Piece()).State, (await h.Piece(Home.Rain)).State));
        Assert.Empty(await h.App.Services.GetServices<IHealth>().Single(x => x is Health).Look());
        Assert.Equal((SubtitleService.Fine, "home"), (await h.Nora.Send("POST", "/api/subtitles/site/undo").Read<SubtitleSettings>() is var on ? (on.Service, on.User) : default));
        await h.Nora.Send("DELETE", "/api/subtitles/site").Read<SubtitleSettings>();
        h.Clock.Ahead += TimeSpan.FromMinutes(11);
        Assert.Equal("late", (await h.Nora.Send("POST", "/api/subtitles/site/undo").Problem()).Code);
        h.Clock.Ahead += TimeSpan.FromHours(7);
        await h.Round();
        Assert.DoesNotContain(await h.Rows(db => db.Database.SqlQueryRaw<string>("SELECT \"Json\" AS \"Value\" FROM \"Settings\"").ToListAsync()), s => s.Contains("\"user\":\"home\"", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_ticket_is_good_for_an_hour()
    {
        await using var h = await Home.Open(signIn: false);
        var ticket = (await h.Try()).Ticket!;
        h.Clock.Ahead += TimeSpan.FromMinutes(61);
        Assert.Equal("late", (await h.Nora.Send("PUT", "/api/subtitles/site", new SubtitleStart(ticket)).Problem()).Code);
        Assert.Equal("late", (await h.Nora.Send("PUT", "/api/subtitles/site", new SubtitleStart("made-up")).Problem()).Code);
    }
}
