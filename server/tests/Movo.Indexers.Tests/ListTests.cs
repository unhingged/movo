using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using static Movo.Tests.World;

namespace Movo.Tests;

/// <summary>A list of sites in movo's own form, made up with the sites of the prototype. The public one is in <see cref="PublicListTests"/>.</summary>
public class ListTests
{
    static async Task<World> Made() { var w = await Start(made: true); await Refresh(w); return w; }
    static Task<ListRefreshed> Refresh(World w) => w.Nora.Send("POST", "/api/sites/refresh").Read<ListRefreshed>();
    static Task<SitesView> Sites(World w) => w.Nora.Send("GET", "/api/sites").Read<SitesView>();
    static Task<TestResult> Test(World w, string id, object? draft = null) => w.Nora.Send("POST", $"/api/indexers/{id}/test", draft ?? new { }).Read<TestResult>();
    static async Task<IndexerTrouble> Trouble(World w, string id) => (await w.See(id)).Trouble!;
    static string Words(TestResult r) => string.Join(" | ", r.Steps.Select(s => $"{s.Title}: {s.Text}"));

    static IndexerDraft Right(MadeUpSite s) => s switch
    {
        { Checks: true } => Draft(s.Id, cookie: "visit=abc", agent: "Mozilla/5.0 (made up)"),
        { Way: "key" } => Draft(s.Id, key: $"{s.Id}-key-1"),
        { Way: "login" } => Draft(s.Id, user: "nora_b", password: "a-password", code: s.Code ? "123456" : null),
        { Way: "cookie" } => Draft(s.Id, cookie: "session=abc"),
        _ => Draft(s.Id),
    };

    [Fact]
    public async Task Hungarian_sound_that_only_the_indexer_knows_of_is_found()
    {
        await using var w = await Made();
        await w.Add(Draft("northlight", key: "north-key-3c4d"));
        await w.Add(Draft("harbor", key: "harbor-key-1a2b"));
        var found = await w.Releases.Search(Want(PastLives, null, null, "Hungarian"));
        var disc = found.Offers.Where(o => o.Facts.Source is "BluRay" or "Remux").ToList();
        Assert.Equal(2, disc.Count);
        Assert.All(disc, o => Assert.Equal((2, 2), (o.Facts.Languages.Count, o.Facts.Subtitles.Count)));
        Assert.Contains("Hungarian sound", found.Offers[0].Why);
        Assert.All(found.Offers.Except(disc), o => Assert.Contains(o.WhyNot, y => y is "No Hungarian sound"));
    }

    [Fact]
    public async Task A_feed_of_a_site_on_the_list_is_named_after_it()
    {
        await using var w = await Made();
        var feed = await w.Add(Draft("feed", "https://patient.example/rss?key=4f1c9a"));
        Assert.Equal("Patient Reel feed", feed.Name);
        // The test was a search too, and found something
        var today = (await w.Nora.Send("GET", $"/api/indexers/{feed.Id}").Read<IndexerPage>()).Days[^1];
        Assert.Equal(1, today.Asked);
        Assert.True(today.Found > 0);
    }

    [Fact]
    public void What_does_not_fit_stays_in_the_order_it_came()
    {
        OfferView One(string id, bool fits, int score, int? seeds = null) => new(id, id, "a", "A", Protocol.Torrent, 1, seeds, null, ReleaseName.Read(id), fits, score, [], []);
        Assert.Equal(["best", "second", "first no", "next no"], Judge.Order([One("first no", false, 0), One("second", true, 5), One("next no", false, 0, 900), One("best", true, 9)]).Select(o => o.Id));
    }

    [Fact]
    public async Task Turned_off_there_is_no_list_and_nothing_is_said_about_one()
    {
        await using var w = await Start();
        var all = await Sites(w);
        Assert.Null(all.List);
        Assert.Equal(["ncore", "archive", .. BuiltIn.All.Select(b => b.View.Id)], all.Sites.Select(s => s.Id));
        await w.Round();
        Assert.Empty(w.Asked);
        Assert.Equal("missing", (await w.Nora.Send("POST", "/api/sites/refresh").Problem()).Code);
    }

    [Fact]
    public async Task Reads_the_whole_list_once_a_day()
    {
        await using var w = await Start(made: true);
        Assert.Null((await Sites(w)).List!.At);
        await w.Round();
        var all = await Sites(w);
        Assert.Equal((61, w.Clock.Now), (all.Sites.Count, all.List!.At));
        var kinotar = all.Sites.Single(s => s.Id == "kinotar");
        Assert.Equal(("Kinotár", SiteHow.BuiltIn, SiteWay.Login, SiteAccess.Members, "Hungarian", true, new ShareRule(1, 2)), (kinotar.Name, kinotar.How, kinotar.Way, kinotar.Access, kinotar.Language, kinotar.AsksCode, kinotar.Rule));
        Assert.Equal((SiteHow.Newznab, Protocol.Usenet, "Older titles"), all.Sites.Single(s => s.Id == "lantern") is var l ? (l.How, l.Protocol, l.Text) : default);
        Assert.Equal((true, false, "30 days"), (all.Sites.Single(s => s.Id == "sombra").Checks, all.Sites.Single(s => s.Id == "commons").Checks, all.Sites.Single(s => s.Id == "matinee").Lasts));
        Assert.All(MadeUpList.All.Where(s => !s.Standard), s => Assert.Equal(MadeUpList.All.Count(o => !o.Standard && o.Program == s.Program) - 1, all.Sites.Single(x => x.Id == s.Id).Alike));
        // Nothing is sent along that would say who asks, and what for
        Assert.Equal("http://localhost/sites/sites.movo.example/list.json", Assert.Single(w.Asked).At);
        w.Clock.Now += TimeSpan.FromHours(23);
        await w.Round();
        Assert.Single(w.Asked);
        w.Clock.Now += TimeSpan.FromHours(2);
        await w.Round();
        Assert.Equal(2, w.Asked.Count);

        await using var again = await Start(w, made: true);
        Assert.Equal(61, (await Sites(again)).Sites.Count);
    }

    [Fact]
    public async Task Every_site_of_it_can_be_added_and_searched()
    {
        await using var w = await Made();
        var added = await Task.WhenAll(MadeUpList.All.Select(async s => (s, i: await w.Add(Right(s)))));
        var film = await w.Releases.Round(Want(PastLives), null, true, default);
        Assert.Equal(added.Count(a => a.s.Movies), film.Asked.Count);
        Assert.Equal(added.Where(a => !a.s.Movies).Select(a => $"{a.s.Name}: only for series").Order(), film.NotAsked.Select(n => $"{n.Name}: {n.Why}").Order());
        // Seven releases, dealt out among all of them, and none of the sites was in trouble
        Assert.Equal(7, film.Offers.Count);
        Assert.All((await w.Nora.Send("GET", "/api/indexers").Read<List<IndexerView>>()), i => Assert.Null(i.Trouble));
        foreach (var offer in film.Offers) Assert.NotNull((await w.Releases.Fetch(offer.Id)).File);
        Assert.Equal(7, (await w.Releases.Search(Want(SlowHorses, 2))).Offers.Count);
    }

    [Fact]
    public async Task An_address_the_list_knows_gets_its_name_and_its_rule()
    {
        await using var w = await Made();
        var result = await w.Try(Draft("newznab", "https://api.nzbharbor.example", "wrong-key-48213"));
        Assert.Equal(("key", "key"), (result.Problem!.Code, result.Problem.Field));
        var i = await w.Add(Draft("newznab", "https://api.nzbharbor.example", "another-key-1"));
        Assert.Equal(("NZB Harbor", "harbor", 1000), (i.Name, i.Site.Id, i.SiteCap));
        Assert.Equal("NZB Harbor is already there.", (await w.Nora.Send("POST", "/api/indexers", Draft("harbor", key: "another-key-1")).Problem()).Message);
    }

    [Fact]
    public async Task Counts_what_others_used_with_the_same_account()
    {
        await using var w = await Start();
        var i = await w.Newznab("shared");
        Assert.Equal(400, i.AskedToday);
        w.Clock.Now += TimeSpan.FromDays(1);
        Assert.Equal(0, (await w.See(i.Id)).AskedToday);
    }

    // ---------- What can go wrong, and how it is put right ----------

    [Fact]
    public async Task A_key_that_was_refused_is_replaced()
    {
        await using var w = await Made();
        var i = await w.Add(Draft("northlight", key: "the-first-key"));
        w.Clock.Now = new(2026, 12, 27, 8, 10, 0, TimeSpan.Zero);
        w.Sites.Set("northlight.example", new(Wrong: true));
        await w.Releases.Search(Want(PastLives));
        var t = await Trouble(w, i.Id);
        Assert.Equal((TroubleKind.Key, "Northlight refuses the key", "The key was refused since this morning. Copy the current one from your profile page there. A new key replaces the old one.", "Paste a new key"), (t.Kind, t.Title, t.Text, t.Act));
        Assert.Equal("the key was refused", Assert.Single((await w.Releases.Round(Want(PastLives), null, true, default)).NotAsked).Why);
        w.Clock.Now += TimeSpan.FromDays(1);
        Assert.StartsWith("The key was refused since yesterday.", (await Trouble(w, i.Id)).Text);
        Assert.Null((await Test(w, i.Id, Draft("northlight", key: "the-new-key"))).Indexer!.Trouble);
        Assert.Contains(w.Sites.Seen("northlight.example"), v => v.Key == "the-new-key");
    }

    [Fact]
    public async Task A_cookie_runs_out()
    {
        await using var w = await Made();
        var i = await w.Add(Draft("matinee", cookie: "Cookie: session=abc; member=41"));
        w.Clock.Now += TimeSpan.FromDays(31);
        w.Sites.Set("matinee.example", new(Wrong: true));
        await w.Releases.Search(Want(PastLives));
        var t = await Trouble(w, i.Id);
        Assert.Equal((TroubleKind.Cookie, "The cookie for Velour Matinee has run out", "It lasted 31 days. Sign in there once more and copy a new one.", "Paste a new cookie"), (t.Kind, t.Title, t.Text, t.Act));
        Assert.Null((await Test(w, i.Id, Draft("matinee", cookie: "session=def"))).Indexer!.Trouble);
    }

    [Fact]
    public async Task A_site_moves_and_the_sign_in_only_follows_when_somebody_says_so()
    {
        await using var w = await Made();
        var i = await w.Add(Draft("kinotar", user: "nora_b", password: "a-password", code: "123456"));
        w.Sites.Set("kinotar.example", new(Moved: "https://kinotar.example.com"));
        await Refresh(w);
        var t = await Trouble(w, i.Id);
        Assert.Equal((TroubleKind.Moved, "Kinotár has a new address", "The list says it is now at kinotar.example.com. movo doesn't send your sign-in to a new address without asking.", "https://kinotar.example.com"), (t.Kind, t.Title, t.Text, t.MovedTo));
        await w.Releases.Search(Want(PastLives));
        await w.Round();
        Assert.Empty(w.To("kinotar.example.com"));
        Assert.Equal("address", (await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", Draft("kinotar", "https://collector.example")).Problem()).Code);
        // The session still counts there, so nobody needs a new code
        var now = (await Test(w, i.Id, Draft("kinotar", "https://kinotar.example.com"))).Indexer!;
        Assert.Equal((null, "https://kinotar.example.com"), (now.Trouble, now.Address));
        Assert.Equal(["https://kinotar.example"], now.OtherAddresses);
    }

    [Fact]
    public async Task A_changed_site_is_mended_by_the_list_alone()
    {
        await using var w = await Made();
        var (i, other) = (await w.Add(Right(MadeUpList.All.Single(s => s.Id == "lowtide"))), await w.Add(Right(MadeUpList.All.First(s => s.Program == MadeUpList.Of("lowtide.example")!.Program && s is { Way: "login", Code: false } && s.Id != "lowtide"))));
        w.Sites.Set("lowtide.example", new(Changed: true));
        await w.Releases.Search(Want(PastLives));
        var t = await Trouble(w, i.Id);
        Assert.Equal((TroubleKind.Page, "Low Tide changed its pages", "movo gets in, but can't read what the site finds any more. The list may have a repair already.", "Look for a repair", true), (t.Kind, t.Title, t.Text, t.Act, t.Repair));
        Assert.Equal("can't be read", (await w.Releases.Round(Want(PastLives), null, true, default)).NotAsked[0].Why);

        var result = await w.Nora.Send("POST", $"/api/indexers/{i.Id}/repair").Read<TestResult>();
        Assert.Equal("Get the newest list of sites: Low Tide was repaired 40 minutes ago | Read the site with it: Names, sizes and sharing are there again", Words(result));
        Assert.Null(result.Indexer!.Trouble);
        // The same program, so the same repair
        Assert.Null((await w.See(other.Id)).Trouble);
        Assert.Equal(7, (await w.Releases.Search(Want(PastLives))).Offers.Count);
    }

    [Fact]
    public async Task Says_so_when_there_is_no_repair_yet_and_which_ones_a_new_list_mended()
    {
        await using var w = await Made();
        var i = await w.Add(Right(MadeUpList.All.Single(s => s.Id == "lowtide")));
        await w.App.With(async s => { await s.GetRequiredService<Book>().Past(i.Id, new(null, null, null, null, TroubleKind.Page, null, null, null), default); return 0; });
        Assert.Equal(["Low Tide"], await Mended(w, true));

        w.Sites.Set("lowtide.example", new(Out: true));
        var result = await w.Nora.Send("POST", $"/api/indexers/{i.Id}/repair").Read<TestResult>();
        Assert.Equal(("Nothing new for Low Tide", "down"), (result.Steps[0].Text, result.Problem!.Code));

        static async Task<IReadOnlyList<string>> Mended(World w, bool changed) { w.Sites.Set("lowtide.example", new(Changed: changed)); return (await Refresh(w)).Mended; }
    }

    [Fact]
    public async Task A_password_that_was_refused_three_times_waits_for_a_new_one()
    {
        await using var w = await Made();
        var i = await w.Add(Draft("foghorn", user: "nora_b", password: "a-password"));
        w.Sites.Set("foghorn.example", new(Wrong: true));
        for (var n = 0; n < 3; n++) await Test(w, i.Id, Draft("foghorn", user: "nora_b", password: $"wrong {n}"));
        var last = await Test(w, i.Id);
        Assert.Equal(("locked", "movo stops here", FixKind.Unlock), (last.Problem!.Code, last.Problem.Title, last.Problem.Fix!.Kind));
        var t = await Trouble(w, i.Id);
        Assert.Equal((TroubleKind.Locked, "movo stopped signing in at Foghorn Nine", "Sign in again"), (t.Kind, t.Title, t.Act));
        var sent = w.Sites.Seen("foghorn.example").Count(v => v.Password is not null);
        await w.Releases.Search(Want(PastLives));
        w.Clock.Now += TimeSpan.FromDays(2);
        await w.Round();
        Assert.Equal(sent, w.Sites.Seen("foghorn.example").Count(v => v.Password is not null));
        Assert.Null((await Test(w, i.Id, Draft("foghorn", user: "nora_b", password: "the new one"))).Indexer!.Trouble);
    }

    [Fact]
    public async Task No_searches_are_left_until_the_site_says_so()
    {
        await using var w = await Made();
        var i = await w.Add(Draft("harbor", key: "harbor-key-1"));
        w.Clock.Now = new(2026, 12, 27, 19, 40, 0, TimeSpan.Zero);
        w.Sites.Set("api.nzbharbor.example", new(Used: 1000, Until: new(2026, 12, 27, 23, 10, 0, TimeSpan.Zero)));
        await w.Releases.Search(Want(PastLives));
        var t = await Trouble(w, i.Id);
        Assert.Equal((TroubleKind.Limit, "NZB Harbor has no searches left today", "1,000 were allowed and all are used. movo asks it again tonight at 23:10, and the others until then.", null), (t.Kind, t.Title, t.Text, t.Act));
        w.Clock.Now = new(2026, 12, 27, 23, 11, 0, TimeSpan.Zero);
        Assert.Null((await w.See(i.Id)).Trouble);
    }

    // ---------- A site that wants to see a browser ----------

    [Fact]
    public async Task A_visit_of_your_own_opens_a_site_that_tests_browsers()
    {
        await using var w = await Made();
        // Many let movo in all the same, so it just tries
        var shut = (await w.Try(Draft("marmalade"))).Problem!;
        Assert.Equal(("cookie", "Marmalade Index wants to see a real browser", "It turned movo away. Show it your own visit, or let a helper program open it.", null), (shut.Code, shut.Title, shut.Text, shut.Field));
        Assert.Equal((FixKind.Cookie, "Use your own visit"), (shut.Fix!.Kind, shut.Fix.Label));
        var no = await w.Try(Draft("marmalade", cookie: "visit=refused", agent: "Mozilla/5.0 (this one)"));
        Assert.Equal(("Marmalade Index turned movo away", null), (no.Problem!.Title, no.Problem.Field));
        var i = await w.Add(Draft("marmalade", cookie: "visit=abc", agent: "Mozilla/5.0 (this one)"));
        Assert.True(i.ByCookie);
        // A visit only counts from the browser it began in, so movo says it is that one. Only there
        Assert.All(w.Sites.Seen("marmalade.example").Where(v => v.Cookie is not null), v => Assert.Equal("Mozilla/5.0 (this one)", v.Agent));
        var other = await w.Add(Draft("openframe"));
        Assert.DoesNotContain(w.Sites.Seen("openframe.example"), v => v.Agent?.Contains("this one") == true);
        Assert.NotEqual(i.Id, other.Id);
    }

    [Fact]
    public async Task A_helper_program_opens_it_and_movo_uses_that_visit()
    {
        await using var w = await Made();
        Assert.Equal("address", (await w.Try(Draft("marmalade", helper: "http://192.168.1.77:8191"))).Problem!.Field is "helper" ? "address" : "?");
        var i = await w.Add(Draft("marmalade", helper: "http://192.168.1.20:8191/v1/"));
        Assert.Equal(("http://192.168.1.20:8191", false), (i.Helper, i.ByCookie));
        Assert.Contains(w.Sites.Seen("marmalade.example"), v => v.Cookie?.StartsWith("visit=v", StringComparison.Ordinal) == true && v.Agent!.Contains("helper"));
        Assert.NotEmpty((await w.Releases.Search(Want(PastLives))).Offers);
        Assert.Equal("helper", (await w.Nora.Send("POST", "/api/indexers", Draft("openframe", helper: "http://192.168.1.20:8191")).Problem()).Code);
    }

    // ---------- A proxy ----------

    [Fact]
    public async Task One_site_goes_through_a_proxy_of_either_kind()
    {
        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k => k.Listen(IPAddress.Loopback, 0));
        await using var outside = builder.Build();
        var sites = new FakeSites { Quick = true };
        // What a proxy is asked for is a whole address. The made-up sites answer it themselves
        outside.UseRouting();
        sites.Map(outside.MapGroup("/sites"));
        await outside.StartAsync();
        var at = outside.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        await using var socks = new Socks();

        await using var app = await TestApp.Start([new IndexersModule()], null, "--Outside:Sites", $"{at}/sites/", "--SiteList", $"https://{FakeSites.ListHost}/list.json");
        using var nora = await app.SignIn("Nora", Role.Owner);
        await nora.Send("POST", "/api/sites/refresh").Read<ListRefreshed>();
        var i = (await nora.Send("POST", "/api/indexers", Draft("northlight", key: "northlight-1")).Read<TestResult>()).Indexer!;
        Task<TestResult> Proxy(object draft) => nora.Send("POST", $"/api/indexers/{i.Id}/proxy", draft).Read<TestResult>();

        Assert.Equal("address", (await nora.Send("POST", $"/api/indexers/{i.Id}/proxy", new { kind = "http", address = "http://" }).Problem()).Field);
        var nobody = await Proxy(new { kind = "http", address = "offline.example:1080" });
        Assert.Equal(("Nothing answers at offline.example:1080", "Check the address and the number after the colon.", "address"), (nobody.Problem!.Title, nobody.Problem.Text, nobody.Problem.Field));

        var http = await Proxy(new { kind = "http", address = "192.168.1.30:3128" });
        Assert.Equal("Reach the proxy: It answers | Open Northlight through it: The site answers", Words(http));
        Assert.Equal(new ProxyView(ProxyKind.Http, "192.168.1.30:3128", null), http.Indexer!.Proxy);
        Assert.True(sites.Seen("northlight.example")[^1].Proxied);
        Assert.False(sites.Seen("northlight.example")[0].Proxied);

        var before = socks.Opened;
        var five = await Proxy(new { kind = "socks5", address = socks.At, user = "nora", password = "for the proxy" });
        Assert.Null(five.Problem);
        Assert.True(socks.Opened > before);
        Assert.Equal(("nora", "for the proxy"), socks.Who);
        Assert.DoesNotContain("for the proxy", JsonSerializer.Serialize(five, Json.Options));
        // The password stays as long as the name does
        await Proxy(new { kind = "socks5", address = socks.At, user = "nora" });
        Assert.Equal(("nora", "for the proxy"), socks.Who);

        Assert.Null((await Proxy(new { })).Indexer!.Proxy);
        await nora.Send("POST", $"/api/indexers/{i.Id}/test", new { }).Read<TestResult>();
        Assert.False(sites.Seen("northlight.example")[^1].Proxied);
    }

    /// <summary>A small SOCKS5 server on this computer. It asks for a name and a password.</summary>
    sealed class Socks : IAsyncDisposable
    {
        readonly TcpListener door = new(IPAddress.Loopback, 0);
        public int Opened;
        public (string, string) Who { get; private set; }
        public string At => door.LocalEndpoint.ToString()!;

        public Socks() { door.Start(); _ = Serve(); }

        async Task Serve()
        {
            try { while (true) _ = One(await door.AcceptTcpClientAsync()); }
            catch (Exception e) when (e is SocketException or ObjectDisposedException) { }
        }

        async Task One(TcpClient from)
        {
            using (from)
                try
                {
                    var s = from.GetStream();
                    async Task<byte[]> Read(int n) { var b = new byte[n]; await s.ReadExactlyAsync(b); return b; }
                    await Read((await Read(2))[1]);
                    await s.WriteAsync(new byte[] { 5, 2 });
                    var name = Encoding.UTF8.GetString(await Read((await Read(2))[1]));
                    Who = (name, Encoding.UTF8.GetString(await Read((await Read(1))[0])));
                    await s.WriteAsync(new byte[] { 1, 0 });
                    var kind = (await Read(4))[3];
                    var host = kind == 1 ? new IPAddress(await Read(4)).ToString() : kind == 4 ? new IPAddress(await Read(16)).ToString() : Encoding.UTF8.GetString(await Read((await Read(1))[0]));
                    var port = await Read(2);
                    using var to = new TcpClient();
                    await to.ConnectAsync(host, port[0] * 256 + port[1]);
                    Interlocked.Increment(ref Opened);
                    await s.WriteAsync(new byte[] { 5, 0, 0, 1, 0, 0, 0, 0, 0, 0 });
                    await Task.WhenAny(s.CopyToAsync(to.GetStream()), to.GetStream().CopyToAsync(s));
                }
                catch (Exception e) when (e is IOException or EndOfStreamException or SocketException) { }
        }

        public ValueTask DisposeAsync() { door.Stop(); return ValueTask.CompletedTask; }
    }

    // ---------- While it runs, and what was before ----------

    [Fact]
    public async Task Tells_each_step_while_it_runs()
    {
        await using var w = await Made();
        using var ask = new HttpRequestMessage(HttpMethod.Post, "/api/indexers") { Content = new StringContent(JsonSerializer.Serialize(Draft("lowtide", user: "nora_b", password: "a-password"), Json.Options), Encoding.UTF8, "application/json") };
        ask.Headers.Add("X-Movo", "1");
        ask.Headers.Add("Accept", "application/x-ndjson");
        using var answer = await w.Nora.SendAsync(ask);
        Assert.Equal("application/x-ndjson", answer.Content.Headers.ContentType!.MediaType);
        var lines = (await answer.Content.ReadAsStringAsync()).Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => JsonSerializer.Deserialize<TestResult>(l, Json.Options)!).ToList();
        Assert.Equal(["Reach the address", "Sign in as nora_b", "Search for something"], lines[0].Steps.Select(s => s.Title));
        Assert.Equal([StepState.Run, StepState.Wait, StepState.Wait], lines[0].Steps.Select(s => s.State));
        Assert.All(lines[..^1], l => Assert.True(l is { Indexer: null, Problem: null }));
        Assert.Equal("Low Tide", lines[^1].Indexer!.Name);
        Assert.Equal([StepState.Ok, StepState.Ok, StepState.Ok], lines[^1].Steps.Select(s => s.State));

        // A draft with a mistake is an ordinary answer, not a stream
        using var bad = new HttpRequestMessage(HttpMethod.Post, "/api/indexers") { Content = new StringContent("{\"site\":\"lowtide\"}", Encoding.UTF8, "application/json") };
        bad.Headers.Add("X-Movo", "1");
        bad.Headers.Add("Accept", "application/x-ndjson");
        using var no = await w.Nora.SendAsync(bad);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, no.StatusCode);
    }

    [Fact]
    public async Task NCore_only_needs_a_new_code_until_movo_stops()
    {
        await using var w = await Made();
        var i = await w.Add(Draft("ncore", user: "nora_b", password: "a-password", code: "123456"));
        w.MadeNCore.Round++;
        await w.Releases.Search(Want(PastLives));
        Assert.Equal((TroubleKind.Code, "nCore signed movo out", "Type a new code"), await Trouble(w, i.Id) is var t ? (t.Kind, t.Title, t.Act) : default);
        Assert.Null((await Test(w, i.Id, Draft("ncore", code: "654321"))).Indexer!.Trouble);
        // A wrong code changes nothing about what is saved
        Assert.Equal("code", (await Test(w, i.Id, Draft("ncore", password: "a-password", code: "000000"))).Problem!.Field);
        // A cookie works too, and it is still there after a restart
        Assert.True((await Test(w, i.Id, Draft("ncore", cookie: "nick=abc"))).Indexer!.ByCookie);
        await using var again = await Start(w, made: true);
        Assert.NotEmpty((await again.Releases.Search(Want(PastLives))).Offers);
        Assert.Null((await again.See(i.Id)).Trouble);
    }

    [Theory]
    [InlineData(null, 3, null)]
    [InlineData("fresh", 0, null)]
    [InlineData("co-add", 1, null)]
    [InlineData("co-down", 3, "The key was refused since this morning")]
    [InlineData("si-expired", 4, "The cookie ran out this morning")]
    [InlineData("si-code", 4, "It wants a new six digit code")]
    [InlineData("si-moved", 4, "It has a new address")]
    [InlineData("si-limit", 3, "Starts again tonight at 23:10, movo asks the others")]
    [InlineData("si-changed", 4, "movo can't read its pages any more")]
    [InlineData("si-locked", 4, "The password was refused 3 times")]
    public async Task Fills_a_movo_like_the_prototype(string? what, int count, string? note)
    {
        await using var w = await Start(made: true);
        w.Clock.Now = new(2026, 12, 27, 19, 40, 0, TimeSpan.Zero);
        using var fakes = w.Outside();
        fakes.BaseAddress = new("http://localhost/sites/");
        w.Nora.BaseAddress = new(w.Nora.BaseAddress!, "/api/");
        await FillSites.Fill(what, w.Nora, fakes, w.Clock.Now);
        var all = await w.Nora.Send("GET", "/api/indexers").Read<List<IndexerView>>();
        Assert.Equal((count, note), (all.Count, all.Select(i => i.Trouble?.Note).SingleOrDefault(n => n is not null)));
        Assert.Equal(w.Clock.Now.AddMinutes(-312), (await Sites(w)).List!.At);
        if (count < 3) return;
        Assert.Equal(["Internet Archive", "NZB Harbor", "Northlight"], all.Take(3).Select(i => i.Name));
        Assert.Equal([(410, 38, null), (180, what == "si-limit" ? 1000 : 212, 1000), (260, 64, 300)], all.Take(3).Select(i => (i.Milliseconds!.Value, i.AskedToday, i.SiteCap)));
        var week = (await w.Nora.Send("GET", $"/api/indexers/{all[2].Id}").Read<IndexerPage>()).Days;
        Assert.Equal((7, 64, new DateOnly(2026, 12, 27)), (week.Count, week[^1].Asked, week[^1].Day));
    }
}
