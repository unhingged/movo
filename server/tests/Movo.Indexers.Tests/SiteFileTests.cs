using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using static Movo.Tests.World;

namespace Movo.Tests;

public class SiteFileTests
{
    static readonly string Example = File.ReadAllText(Path.Combine(Root(), "docs", "site-files.md")).Split("```yaml")[1].Split("```")[0];

    [Fact]
    public void Reads_the_example_of_the_guide()
    {
        var site = SiteText.Read(Example);
        Assert.Equal(("Tidepool", "https://tidepool.example/", Protocol.Torrent, "English"), (site.Name, site.Address.AbsoluteUri, site.Protocol, site.Language));
        Assert.Equal((SiteWay.Login, SiteAccess.Members, 400), (site.Way, site.Access, site.PerDay));
        Assert.Equal(new SiteDoor("enter", "form#enter", "who", "password", "digits", "enter/code", "a.leave"), site.SignIn);
        Assert.Equal(new ShareRule(1, 5), site.Rule);
        Assert.Equal(new Pick("td.name a", null), site.Row["name"]);
        Assert.Equal(new Pick("td.dl a", "href"), site.Row["link"]);
        Assert.Equal("https://tidepool.test/", Assert.Single(site.Others).AbsoluteUri);
    }

    [Theory]
    [InlineData("site: Tidepool                       # what the site is called", "", "The line \"site:\" is missing. It says what the site is called.")]
    [InlineData("address: https://tidepool.example", "address: tidepool", "Line 3: This isn't a whole address. It looks like https://tidepool.example.")]
    [InlineData("address: https://tidepool.example", "address: http://tidepool.example", "Line 3: The address begins with http, so others could read your sign-in on its way. Use the one with https.")]
    [InlineData("kind: torrents", "kind: files", "Line 5: \"kind\" can be \"torrents\", \"usenet\".")]
    [InlineData("kind: torrents", "kind torrents", "Line 5: This line has no colon. Every line is a word, a colon, and what it is.")]
    [InlineData("kind: torrents", "colour: blue", "Line 5: movo doesn't know \"colour\" here.")]
    [InlineData("language: English", "language: Klingonish", "Line 7: movo doesn't know the language \"Klingonish\". Write its English name.")]
    [InlineData("  name: td.name a", "  name: td..name", "Line 24: \"td..name\" isn't a selector movo can use. It is written like in CSS, such as td.name a.")]
    [InlineData("find={words}", "find=words", "The search has no {words}. That is where the title goes.")]
    [InlineData("shelf={kind}", "shelf={colour}", "movo doesn't know {colour}.")]
    [InlineData("keep-sharing: ratio 1 or 5 days", "keep-sharing: a while", "Line 31: Write it like \"ratio 1 or 5 days\".")]
    [InlineData("wait: 1 second", "wait: 1 second\nkind: usenet", "Line 34: \"kind\" is there twice.")]
    public void Says_which_line_is_wrong(string from, string to, string message)
    {
        Assert.Contains(from, Example);
        var problem = Assert.Throws<Problem>(() => SiteText.Read(Example.Replace(from, to)));
        Assert.Equal(("site-file", "file"), (problem.Code, problem.Field));
        Assert.Contains(message, problem.Message);
    }

    [Theory]
    [InlineData("sign-in: enter ", "sign-in: https://collector.example/enter ")]
    [InlineData("sign-in: enter ", "sign-in: //collector.example/enter ")]
    [InlineData("sign-in: enter ", "sign-in: https://tidepool.example.collector.example/enter ")]
    [InlineData("sign-in: enter ", "sign-in: https://tidepool.example@collector.example/ ")]
    [InlineData("search: browse", "search: https://collector.example/browse")]
    [InlineData("code-page: enter/code", "code-page: https://collector.example/code")]
    public void Never_talks_to_another_site(string from, string to)
    {
        var problem = Assert.Throws<Problem>(() => SiteText.Read(Example.Replace(from, to)));
        Assert.Equal("other-address", problem.Code);
        Assert.Contains("would send your password to", problem.Message);
    }

    [Fact]
    public async Task Signs_in_searches_and_downloads()
    {
        await using var w = await Start();
        var result = await w.Try(Draft("file", file: TidepoolFile(), user: "mira", password: "right"));
        Assert.Equal(["Reach the address", "Sign in as mira", "Search for something"], result.Steps.Select(s => s.Title));
        Assert.All(result.Steps, s => Assert.Equal(StepState.Ok, s.State));
        Assert.Equal((400, "mira"), (result.Indexer!.SiteCap, result.Indexer.SignedInAs));

        var found = await w.Releases.Search(Want(SlowHorses, 2));
        Assert.Contains("shelf=shows", w.To("browse")[^1]);
        Assert.Contains("find=Slow+Horses+S02", w.To("browse")[^1]);
        var best = found.Offers[0];
        Assert.True(best is { Fits: true, Size: > 1_000_000_000, Seeds: > 0 } && best.PublishedAt < w.Clock.Now.AddDays(-50));
        var grab = await w.Releases.Fetch(best.Id);
        Assert.Equal((best.Name, new Sharing(1, TimeSpan.FromDays(5))), (grab.Name, grab.Sharing));
        Assert.NotNull(grab.File);
        Assert.Equal(1, w.Tidepool.SignIns);
    }

    [Fact]
    public async Task Signs_in_again_by_itself_when_the_session_is_over()
    {
        await using var w = await Start();
        var tide = await w.Add(Draft("file", file: TidepoolFile(), user: "mira", password: "right"));
        await using var again = await Start(w);
        await again.Releases.Search(Want(PastLives));
        Assert.Equal(1, w.Tidepool.SignIns);
        w.Tidepool.Round = 2;
        Assert.Contains((await again.Releases.Search(Want(PastLives))).Offers, o => o.Fits);
        Assert.Equal(2, w.Tidepool.SignIns);
        Assert.Null((await again.See(tide.Id)).Trouble);
    }

    [Fact]
    public async Task Asks_for_the_six_digits_and_says_when_they_are_old()
    {
        await using var w = await Start();
        var first = await w.Try(Draft("file", file: TidepoolFile(), user: "mira2", password: "right"));
        Assert.Equal((true, "code"), (first.AsksCode, first.Problem!.Field));
        var wrong = await w.Try(Draft("file", file: TidepoolFile(), user: "mira2", password: "right", code: "111111"));
        Assert.Equal((false, "code"), (wrong.AsksCode, wrong.Problem!.Field));
        var tide = await w.Add(Draft("file", file: TidepoolFile(), user: "mira2", password: "right", code: "246 810"));

        // The session ends, and only a person has the next code
        w.Tidepool.Round = 2;
        var found = await w.Releases.Search(Want(PastLives));
        Assert.Equal((1, 0), (found.Asked, found.Answered));
        Assert.Equal(TroubleKind.Code, (await w.See(tide.Id)).Trouble!.Kind);
        Assert.NotNull((await w.Nora.Send("POST", $"/api/indexers/{tide.Id}/test", Draft("file", code: "246810")).Read<TestResult>()).Indexer);
        Assert.Null((await w.See(tide.Id)).Trouble);
    }

    [Fact]
    public async Task Stops_after_three_wrong_passwords()
    {
        await using var w = await Start();
        for (var n = 0; n < 2; n++) Assert.Equal("signIn", (await w.Try(Draft("file", file: TidepoolFile(), user: "mira", password: "wrong"))).Problem!.Code, ignoreCase: true);
        Assert.Equal("locked", (await w.Try(Draft("file", file: TidepoolFile(), user: "mira", password: "wrong"))).Problem!.Code);
        // Even the right one waits now, so that the site doesn't lock the account
        Assert.Equal("locked", (await w.Try(Draft("file", file: TidepoolFile(), user: "mira", password: "right"))).Problem!.Code);
        Assert.Equal(3, w.Tidepool.SignIns);
        w.Clock.Now += TimeSpan.FromMinutes(31);
        Assert.NotNull((await w.Try(Draft("file", file: TidepoolFile(), user: "mira", password: "right"))).Indexer);
        Assert.Empty((await w.Nora.Send("GET", "/api/indexers").Read<List<IndexerView>>())[1..]);
    }

    [Fact]
    public async Task Takes_the_cookie_in_place_of_the_password()
    {
        await using var w = await Start();
        Assert.Equal("cookie", (await w.Nora.Send("POST", "/api/indexers", Draft("file", file: TidepoolFile(), cookie: "just words")).Problem()).Field);
        Assert.Equal("cookie", (await w.Try(Draft("file", file: TidepoolFile(), cookie: "tide=old"))).Problem!.Code);
        var tide = await w.Add(Draft("file", file: TidepoolFile(), cookie: "Cookie: tide=mira; theme=dark"));
        Assert.True(tide.ByCookie);
        Assert.Contains((await w.Releases.Search(Want(PastLives))).Offers, o => o.Fits);
        Assert.Equal(0, w.Tidepool.SignIns);
        Assert.Contains(w.Asked, a => a.Cookies.Contains("tide=mira"));
    }

    [Fact]
    public async Task Says_so_when_the_site_has_a_new_look()
    {
        await using var w = await Start();
        var tide = await w.Add(Draft("file", file: TidepoolFile(), cookie: "tide=mira"));
        w.Tidepool.Changed = true;
        await w.Releases.Search(Want(PastLives));
        var trouble = (await w.See(tide.Id)).Trouble!;
        Assert.Equal((TroubleKind.Page, "Tidepool changed its pages"), (trouble.Kind, trouble.Title));
    }

    [Fact]
    public async Task A_better_file_takes_the_place_of_the_old_one_but_not_one_of_another_site()
    {
        await using var w = await Start();
        var tide = await w.Add(Draft("file", file: TidepoolFile(), cookie: "tide=mira"));
        Assert.Equal("file", (await w.Nora.Send("POST", $"/api/indexers/{tide.Id}/test", Draft("file", file: Example)).Problem()).Field);
        Assert.NotNull((await w.Nora.Send("POST", $"/api/indexers/{tide.Id}/test", Draft("file", file: TidepoolFile().Replace("searches-a-day: 400", "searches-a-day: 300"))).Read<TestResult>()).Indexer);
    }
}
