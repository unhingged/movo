using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using static Movo.Tests.World;

namespace Movo.Tests;

/// <summary>Sites that run NexusPHP, TBDev, XBTIT or Gazelle: the address and an account are enough.</summary>
public class ProgramTests
{
    static readonly TitleInfo Arrival = PastLives with { Id = "m-329865", Name = "Arrival", OriginalName = "Arrival", Year = 2016, ImdbId = "tt2543164", OtherNames = [] };

    static string At(string site) => $"http://localhost/programs/{site}";
    static Task<SiteLooked> Look(World w, string address, string? program = null) => w.Nora.Send("POST", "/api/sites/look", new SiteLook(address, program)).Read<SiteLooked>();
    static async Task<Problem> NoLook(World w, string address) { var p = await w.Nora.Send("POST", "/api/sites/look", new SiteLook(address)).Problem(); return new(p.Code, p.Message, p.Field); }

    /// <summary>What movo writes down for such a site, without the pause between two pages.</summary>
    static string File(string site) => $"site: Localhost\naddress: {At(site)}\nprogram: {(site.Split('-')[0] switch { "nexus" => "NexusPHP", "xbtit" => "XBTIT", "gazelle" => "Gazelle", _ => "TBDev" })}\nwait: 0 seconds\n";

    static Task<TestResult> Enter(World w, string site, string password = OtherPrograms.Password, string? code = null, string? cookie = null) =>
        w.Try(cookie is null ? Draft("file", file: File(site), user: "norab", password: password, code: code) : Draft("file", file: File(site), cookie: cookie));

    static async Task<IndexerView> Added(World w, string site) => (await Enter(w, site)) is { Indexer: { } i } ? i : throw new InvalidOperationException("It wasn't added");
    static async Task<List<string>> Names(World w, Wanted what) => [.. (await w.Releases.Search(what)).Offers.Select(o => o.Name)];

    // ---------- Seeing what runs there ----------

    [Theory]
    [InlineData("nexus", "NexusPHP")]
    [InlineData("nexus-look", "NexusPHP")]
    [InlineData("nexus-soft", "NexusPHP")]
    [InlineData("tbdev", "TBDev")]
    [InlineData("uteam", "TBDev")]
    [InlineData("xbtit", "XBTIT")]
    [InlineData("gazelle", "Gazelle")]
    public async Task Sees_what_runs_there_and_sends_nothing_along(string site, string program)
    {
        await using var w = await Start();
        var seen = await Look(w, $"{At(site)}/login.php?returnto=x");
        Assert.Equal((program, SiteHow.BuiltIn, SiteWay.Login, At(site)), (seen.Runs, seen.Site.How, seen.Site.Way, seen.Site.Address));
        Assert.All(w.Programs.Asked, a => Assert.StartsWith($"{site} GET ", a));
    }

    [Fact]
    public async Task Leads_to_the_key_where_a_site_has_one()
    {
        await using var w = await Start();
        var seen = await Look(w, "http://localhost/unit3d/harbor");
        Assert.Equal(("UNIT3D", null, SiteWay.Key), (seen.Runs, seen.File, seen.Site.Way));
    }

    [Fact]
    public async Task Says_what_it_can_read_when_something_else_runs_there()
    {
        await using var w = await Start();
        var no = await NoLook(w, "http://localhost/tidepool");
        Assert.Equal(("unknown", "address"), (no.Code, no.Field));
        Assert.Contains("Gazelle, NexusPHP, TBDev, XBTIT or UNIT3D", no.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_site_that_wants_a_real_browser_is_named_by_a_person_and_entered_with_a_cookie()
    {
        await using var w = await Start();
        Assert.Equal("wall", (await NoLook(w, At("nexus-shut"))).Code);
        var seen = await Look(w, At("nexus-shut"), "NexusPHP");
        Assert.True(seen.Site.Checks);
        var r = await w.Try(Draft("file", file: seen.File + "wait: 0 seconds\n", cookie: "pass=from-my-browser", agent: "Mozilla/5.0 (Macintosh)"));
        Assert.Equal((null, "Localhost"), (r.Problem, r.Indexer?.Name));
    }

    [Fact]
    public async Task Only_who_may_add_an_indexer_can_make_movo_look()
    {
        await using var w = await Start();
        foreach (var role in new[] { Role.Member, Role.Viewer })
        {
            var other = await w.App.SignIn($"Somebody {role}", role);
            Assert.Equal(System.Net.HttpStatusCode.Forbidden, (await other.Send("POST", "/api/sites/look", new SiteLook(At("nexus")))).StatusCode);
        }

        Assert.Empty(w.Programs.Asked);
        Assert.Empty(w.To("/programs/"));
    }

    [Fact]
    public async Task The_key_door_leads_to_the_account_when_the_site_has_no_key()
    {
        await using var w = await Start();
        var r = await w.Try(Draft("torznab", At("nexus"), "some-key-somebody-typed"));
        Assert.Equal((FixKind.Account, "address"), (r.Problem!.Fix!.Kind, r.Problem.Field));
        Assert.Contains("NexusPHP", r.Problem.Text, StringComparison.Ordinal);
    }

    // ---------- Signing in ----------

    [Fact]
    public async Task Proves_the_password_without_sending_it()
    {
        await using var w = await Start();
        var r = await Enter(w, "nexus");
        Assert.Null(r.Problem);
        Assert.Equal([("Reach the address", StepState.Ok), ("Sign in as norab", StepState.Ok), ("Search for something", StepState.Ok)], r.Steps.Select(s => (s.Title, s.State)));
        Assert.Equal(("3 results for Arrival", SiteHow.BuiltIn), (r.Steps[2].Text, r.Indexer!.Site.How));
        Assert.Empty(w.Programs.Passwords);
        Assert.Contains(w.Programs.Asked, a => a.StartsWith("nexus POST takelogin.php ", StringComparison.Ordinal) && a.Contains("response") && !a.Contains("password"));
        Assert.Equal("twice", (await w.Nora.Send("POST", "/api/indexers", Draft("file", file: (await Look(w, At("nexus"))).File, user: "norab", password: "x")).Problem()).Code);
    }

    [Theory]
    [InlineData("nexus-plain")]
    [InlineData("tbdev")]
    [InlineData("uteam")]
    [InlineData("xbtit")]
    [InlineData("gazelle")]
    public async Task Signs_in_with_the_form_of_the_site(string site)
    {
        await using var w = await Start();
        Assert.Null((await Enter(w, site)).Problem);
        Assert.Equal([OtherPrograms.Password], w.Programs.Passwords);
    }

    [Theory]
    [InlineData("nexus")]
    [InlineData("nexus-plain")]
    [InlineData("tbdev")]
    [InlineData("xbtit")]
    [InlineData("gazelle")]
    public async Task Stops_after_three_refusals(string site)
    {
        await using var w = await Start();
        for (var i = 1; i <= 3; i++)
        {
            var r = await Enter(w, site, $"wrong-{i}");
            Assert.Equal(i == 3 ? "locked" : "signin", r.Problem!.Code);
        }

        int Sent() => w.Programs.Asked.Count(a => a.Contains(" POST ") && !a.Contains("api/challenge"));
        Assert.Equal(3, Sent());
        Assert.Equal("locked", (await Enter(w, site)).Problem!.Code);
        Assert.Equal(3, Sent());
    }

    [Theory]
    [InlineData("nexus-picture")]
    [InlineData("uteam-picture")]
    public async Task Leaves_a_test_for_people_to_people(string site)
    {
        await using var w = await Start();
        var r = await Enter(w, site);
        Assert.Equal(FixKind.Cookie, r.Problem!.Fix!.Kind);
        Assert.DoesNotContain(w.Programs.Asked, a => a.Contains(" POST "));
        Assert.Null((await Enter(w, site, cookie: "pass=from-my-browser")).Problem);
        Assert.Equal("cookie", (await Enter(w, $"{site}-too", cookie: "pass=old")).Problem!.Field);
    }

    [Fact]
    public async Task Says_that_a_code_may_be_missing_and_takes_it_in_the_same_form()
    {
        await using var w = await Start();
        var r = await Enter(w, "nexus-code");
        Assert.Contains("If you type a code there too, it needs that as well.", r.Problem!.Text, StringComparison.Ordinal);
        Assert.Null((await Enter(w, "nexus-code", code: OtherPrograms.Code)).Problem);
    }

    // ---------- Searching ----------

    [Theory]
    [InlineData("nexus")]
    [InlineData("nexus-look")]
    [InlineData("tbdev")]
    [InlineData("uteam")]
    [InlineData("xbtit")]
    [InlineData("gazelle")]
    [InlineData("gazelle-alone")]
    public async Task Reads_name_size_sharing_and_day_whatever_it_looks_like(string site)
    {
        await using var w = await Start();
        await Added(w, site);
        var found = (await w.Releases.Search(Want(Arrival))).Offers;
        Assert.Equal(["Arrival 2016 1080p BluRay x265 DTS-HD MA 7.1-HARBOR", "Arrival 2016 2160p UHD BluRay REMUX HDR HEVC Atmos-HARBOR"], found.Select(o => o.Name).Order());
        var one = found.Single(o => o.Name.Contains("1080p", StringComparison.Ordinal));
        Assert.Equal((7.26, 112), (Math.Round(one.Size / 1e9, 2), one.Seeds));
        Assert.Equal(new DateOnly(2026, 12, 19), DateOnly.FromDateTime(one.PublishedAt!.Value.UtcDateTime));
        Assert.Equal(["Slow Horses S01E02 1080p ATVP WEB-DL DDP5.1 Atmos H.264-PIER"], (await Names(w, Want(SlowHorses, new EpisodeRef(1, 2)))).Where(n => n.Contains("S01E02")));
        Assert.Contains("Slow Horses S01 1080p ATVP WEB-DL DDP5.1 Atmos H.264-PIER", await Names(w, Want(SlowHorses, 1)));
        Assert.Contains("Past Lives 2023 1080p WEB-DL H.264-PIER", await Names(w, Want(PastLives)));
    }

    [Theory]
    [InlineData("nexus")]
    [InlineData("tbdev")]
    [InlineData("uteam")]
    [InlineData("xbtit")]
    [InlineData("gazelle")]
    public async Task Nobody_sharing_is_a_nought_and_not_unknown(string site)
    {
        await using var w = await Start();
        await Added(w, site);
        w.Programs.Things.RemoveAll(t => t.Name.Contains("2160p", StringComparison.Ordinal));
        w.Programs.Things.Add(new("Arrival 2016 720p BluRay x264-ALONE", "tt2543164", 4.1, 0, new(2020, 1, 2, 3, 4, 5, DateTimeKind.Utc)));
        Assert.Equal(0, (await w.Releases.Search(Want(Arrival))).Offers.Single(o => o.Name.EndsWith("ALONE", StringComparison.Ordinal)).Seeds);
    }

    [Fact]
    public async Task NexusPHP_searches_by_number_first()
    {
        await using var w = await Start();
        await Added(w, "nexus");
        w.Programs.Asked.Clear();
        await Names(w, Want(Arrival));
        Assert.Contains("search_area=4", Assert.Single(w.Programs.Asked, a => a.Contains("torrents.php")), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("nexus")]
    [InlineData("tbdev")]
    [InlineData("xbtit")]
    [InlineData("gazelle")]
    public async Task Nothing_found_is_not_trouble(string site)
    {
        await using var w = await Start();
        var i = await Added(w, site);
        w.Programs.Things.Clear();
        Assert.Empty(await Names(w, Want(Arrival)));
        Assert.Null((await w.Nora.Send("GET", $"/api/indexers/{i.Id}").Read<IndexerPage>()).Indexer.Trouble);
    }

    [Fact]
    public async Task Says_so_when_it_cannot_read_the_list()
    {
        await using var w = await Start();
        var r = await Enter(w, "nexus-torn");
        Assert.Equal(("page", "Localhost answers, but movo can't read what it finds"), (r.Problem!.Code, r.Problem.Title));
        Assert.DoesNotContain("site file", r.Problem.Text, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Signs_in_again_by_itself_when_the_session_is_over()
    {
        await using var w = await Start();
        await Added(w, "tbdev");
        w.Programs.End();
        Assert.NotEmpty(await Names(w, Want(Arrival)));
        Assert.Equal(2, w.Programs.Passwords.Count);
    }

    // ---------- Gazelle, which answers in JSON ----------

    [Fact]
    public async Task Gazelle_asks_for_the_code_on_a_page_of_its_own_and_stays_signed_in()
    {
        await using var w = await Start();
        Assert.Equal("code", (await Enter(w, "gazelle-code")).Problem!.Code);
        Assert.Equal("code", (await Enter(w, "gazelle-code", code: "000000")).Problem!.Field);
        Assert.Null((await Enter(w, "gazelle-code", code: OtherPrograms.Code)).Problem);
        Assert.Contains(w.Programs.Asked, a => a.StartsWith("gazelle-code POST login.php ", StringComparison.Ordinal) && a.Contains("keeplogged"));
    }

    [Fact]
    public async Task Gazelle_searches_by_number_first_and_signs_in_again()
    {
        await using var w = await Start();
        await Added(w, "gazelle");
        w.Programs.End();
        w.Programs.Asked.Clear();
        Assert.Equal(2, (await Names(w, Want(Arrival))).Count);
        Assert.All(w.Programs.Asked.Where(a => a.StartsWith("gazelle GET ajax.php", StringComparison.Ordinal)), a => Assert.EndsWith("searchstr=tt2543164", a, StringComparison.Ordinal));
        Assert.Equal(2, w.Programs.Passwords.Count);
    }

    [Fact]
    public async Task Gazelle_says_when_it_wants_a_break()
    {
        await using var w = await Start();
        var r = await Enter(w, "gazelle-busy");
        Assert.Equal(("limit", "Localhost asks for a break", FixKind.AnyWay), (r.Problem!.Code, r.Problem.Title, r.Problem.Fix!.Kind));
    }

    [Fact]
    public async Task Gazelle_may_send_nonsense()
    {
        await using var w = await Start();
        await Added(w, "gazelle-bad");
        var one = Assert.Single((await w.Releases.Search(Want(Arrival))).Offers);
        Assert.Equal(("Arrival 2016", 0, null, null), (one.Name, one.Size, one.Seeds, one.PublishedAt));
    }

    [Fact]
    public void Gazelle_makes_a_name_where_there_is_none()
    {
        static string Name(string group, string torrent) => Gazelle.Read(null!, new(new("https://quay.example/ajax.php"), System.Net.HttpStatusCode.OK, "application/json", null, System.Text.Encoding.UTF8.GetBytes($$$"""{"status":"success","response":{"results":[{{{{group}}},"torrents":[{"torrentId":7,{{{torrent}}}}]}]}}""")), new("https://quay.example/")).Single().Name;
        Assert.Equal("Arrival & Co 2016 1080p Blu-ray Remux H.264 MKV-PIER", Name("\"groupName\":\"Arrival &amp; Co\",\"groupYear\":2016", "\"fileName\":\"00001.m2ts\",\"resolution\":\"1080p\",\"source\":\"Blu-ray\",\"processing\":\"Remux\",\"codec\":\"H.264\",\"container\":\"MKV\",\"releaseGroup\":\"PIER\""));
        Assert.Equal("Arrival.2016.1080p.WEB-DL.mkv", Name("\"groupName\":\"Arrival\"", "\"fileName\":\"Arrival.2016.1080p.WEB-DL.mkv\""));
    }

    // ---------- The file ----------

    [Theory]
    [InlineData("nexus")]
    [InlineData("tbdev")]
    [InlineData("uteam")]
    [InlineData("xbtit")]
    [InlineData("gazelle")]
    public async Task Fetches_the_file_also_when_the_session_ended_meanwhile(string site)
    {
        await using var w = await Start();
        await Added(w, site);
        var offer = (await w.Releases.Search(Want(Arrival))).Offers[0];
        Assert.NotEmpty((await w.Releases.Fetch(offer.Id)).File!);
        w.Programs.End();
        Assert.NotEmpty((await w.Releases.Fetch(offer.Id)).File!);
    }

    [Fact]
    public async Task Says_what_to_do_when_a_page_comes_before_the_file()
    {
        await using var w = await Start();
        var i = await Added(w, "nexus-notice");
        var offer = (await w.Releases.Search(Want(Arrival))).Offers[0];
        var e = await Assert.ThrowsAnyAsync<Exception>(() => w.Releases.Fetch(offer.Id));
        Assert.Contains("Open this download there once in your browser", e.Message, StringComparison.Ordinal);
        Assert.Null((await w.Nora.Send("GET", $"/api/indexers/{i.Id}").Read<IndexerPage>()).Indexer.Trouble);
    }

    // ---------- In a site file ----------

    [Fact]
    public void A_site_file_needs_only_the_name_the_address_and_the_program()
    {
        var s = SiteText.Read("site: Quay\naddress: https://quay.example\nprogram: NexusPHP\n");
        Assert.Equal((SiteWay.Login, "NexusPHP", "login.php"), (s.Way, s.Program, s.SignIn!.Page));
        var cookie = SiteText.Read("site: Quay\naddress: https://quay.example\nlets-in: cookie\nprogram: tbdev\nwait: 3 seconds\n");
        Assert.Equal((SiteWay.Cookie, null, TimeSpan.FromSeconds(3)), (cookie.Way, cookie.SignIn, cookie.Wait));
        Assert.Contains("movo doesn't know this program. It knows Gazelle, NexusPHP, TBDev, XBTIT.", Assert.Throws<Problem>(() => SiteText.Read("site: Quay\naddress: https://quay.example\nprogram: Other\n")).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_description_that_comes_with_movo_can_be_read() => Assert.All(Programs.Names, n => SiteText.Read($"site: Quay\naddress: https://quay.example\nprogram: {n}\n"));
}
