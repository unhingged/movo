using System.Net;
using AngleSharp.Html.Parser;
using Movo.Indexers;
using Movo.Fakes;

namespace Movo.Tests;

public class NCoreTests
{
    /// <summary>The form as nCore's public sign-in page had it on 27 December 2026.</summary>
    static string Form(bool code = false, string extra = "") => $"""
        <html><body><form method="post" action="login.php" name="login" id="loginform">
        <input type="hidden" name="set_lang" value="hu"><input type="hidden" name="submitted" value="1">
        <input type="text" id="nev" name="nev"><input type="password" name="pass">{(code ? "<input name='2factor' type='text'>" : "")}{extra}
        <input name="ne_leptessen_ki" type="checkbox" value="1"></form></body></html>
        """;

    const string Home = "<html><body><a href='profile.php?id=77'>Nora77</a><a href='/torrents.php'>Torrentek</a></body></html>";

    static Fake Site(bool twoSteps = false, string? torrents = null) => new((request, body) =>
    {
        var at = request.RequestUri!.PathAndQuery;
        if (request.Method == HttpMethod.Post)
            return !body.Contains("nev=Nora77") || !body.Contains("pass=right") ? Fake.Go("login.php?problema=1") : !twoSteps || body.Contains("2factor=123456") ? Fake.Go("index.php") : Fake.Go("login.php?2fa");
        return at switch
        {
            "/login.php?2fa" => Fake.Say(Form(true)),
            "/index.php" => Fake.Say(Home),
            "/torrents.php" => Fake.Say(torrents ?? "<html><body>list</body></html>"),
            _ => Fake.Say(Form()),
        };
    });

    static NCore Open(Fake site) => new(site, TimeSpan.Zero);

    static async Task<string> Refusal(Func<Task> run) => (await Assert.ThrowsAsync<Problem>(run)).Code;

    [Fact]
    public async Task Signs_in_with_every_field_the_form_has()
    {
        var site = Site();
        using var ncore = Open(site);
        Assert.Equal(SignInResult.SignedIn, await ncore.SignIn(" Nora77 ", "right", null));
        Assert.True(ncore.SignedIn);
        Assert.Equal("set_lang=hu&submitted=1&nev=Nora77&pass=right", Assert.Single(site.Asked, a => a.Method == "POST").Body);
    }

    [Fact]
    public async Task Asks_for_the_code_and_takes_it()
    {
        using var ncore = Open(Site(twoSteps: true));
        Assert.Equal(SignInResult.NeedsCode, await ncore.SignIn("Nora77", "right", null));
        Assert.False(ncore.SignedIn);
        Assert.Equal("refused", await Refusal(() => ncore.SignIn("Nora77", "right", "000000")));
        Assert.Equal(1, ncore.Left);
        Assert.Equal(SignInResult.SignedIn, await ncore.SignIn("Nora77", "right", "123 456"));
        Assert.Equal(3, ncore.Left);
    }

    [Fact]
    public async Task Stops_too_when_a_wrong_password_looks_like_a_question_for_a_code()
    {
        var site = new Fake((r, _) => r.Method == HttpMethod.Post ? Fake.Go("login.php?2fa") : Fake.Say(Form(r.RequestUri!.Query == "?2fa")));
        using var ncore = Open(site);
        Assert.Equal(SignInResult.NeedsCode, await ncore.SignIn("Nora77", "no", null));
        Assert.Equal(2, ncore.Left);
        Assert.Equal(SignInResult.NeedsCode, await ncore.SignIn("Nora77", "neither", null));
        Assert.Equal("refused", await Refusal(() => ncore.SignIn("Nora77", "nor this", null)));
        Assert.Equal("stopped", await Refusal(() => ncore.SignIn("Nora77", "right", null)));
        Assert.Equal("stopped", await Refusal(() => ncore.SignIn("Nora77", "right", "123456")));
        Assert.Equal(3, site.Asked.Count(a => a.Method == "POST"));
    }

    [Fact]
    public async Task Remembers_its_tries_when_movo_starts_again()
    {
        var folder = Directory.CreateTempSubdirectory("movo-ncore-");
        var (kept, clock) = (Path.Combine(folder.FullName, NCore.Kept), new HandClock());
        try
        {
            // It is saved before anything goes out, so movo may even end in the middle of it
            var savedFirst = false;
            var site = new Fake((r, _) => { if (r.Method == HttpMethod.Post) savedFirst = File.Exists(kept); return Fake.Say(Form()); });
            NCore Again() => new(site, TimeSpan.Zero, kept: kept, clock: clock);
            for (var i = 2; i >= 0; i--)
            {
                using var ncore = Again();
                Assert.Equal("refused", await Refusal(() => ncore.SignIn("Nora77", "no", null)));
                Assert.Equal((i, true), (ncore.Left, savedFirst));
            }

            using (var ncore = Again()) Assert.Equal("stopped", await Refusal(() => ncore.SignIn("Nora77", "right", null)));
            Assert.Equal(3, site.Asked.Count(a => a.Method == "POST"));
            Assert.DoesNotContain("Nora77", File.ReadAllText(kept));

            clock.Now += TimeSpan.FromDays(1);
            using (var ncore = Again())
            {
                Assert.Equal(3, ncore.Left);
                await Refusal(() => ncore.SignIn("Nora77", "no", null));
                Assert.Equal(2, ncore.Left);
            }

            // Nobody knows what a broken file said
            File.WriteAllText(kept, "{\"tim");
            File.SetLastWriteTimeUtc(kept, clock.Now.UtcDateTime);
            using (var ncore = Again()) Assert.Equal(0, ncore.Left);
        }
        finally { folder.Delete(true); }
    }

    [Fact]
    public async Task Stops_after_wrong_codes_as_well()
    {
        var site = Site(twoSteps: true);
        using var ncore = Open(site);
        Assert.Equal(SignInResult.NeedsCode, await ncore.SignIn("Nora77", "right", null));
        for (var i = 0; i < 2; i++) Assert.Equal("refused", await Refusal(() => ncore.SignIn("Nora77", "right", "000000")));
        Assert.Equal("stopped", await Refusal(() => ncore.SignIn("Nora77", "right", "123456")));
        Assert.Equal(3, site.Asked.Count(a => a.Method == "POST"));
    }

    [Fact]
    public async Task A_field_for_the_code_that_is_always_there_says_nothing()
    {
        var site = new Fake((r, body) => r.Method != HttpMethod.Post ? Fake.Say(r.RequestUri!.AbsolutePath == "/index.php" ? Home : Form(true)) : Fake.Go(body.Contains("nev=Aron77") ? "login.php?2fa" : body.Contains("pass=right") ? "index.php" : "login.php?problema=1"));
        using var ncore = Open(site);
        Assert.Equal("refused", await Refusal(() => ncore.SignIn("Nora77", "no", null)));
        Assert.Equal(SignInResult.NeedsCode, await ncore.SignIn("Aron77", "right", null));
        Assert.Equal(SignInResult.SignedIn, await ncore.SignIn("Nora77", "right", null));
    }

    [Theory, InlineData(503, "site-down"), InlineData(429, "busy"), InlineData(200, "unclear")]
    public async Task What_was_sent_counts_even_when_nobody_knows_how_it_ended(int status, string code)
    {
        using var ncore = Open(new Fake((r, _) => r.Method == HttpMethod.Post ? new((HttpStatusCode)status) { Content = new StringContent("<html></html>") } : Fake.Say(Form())));
        Assert.Equal(code, await Refusal(() => ncore.SignIn("Nora77", "right", null)));
        Assert.Equal(2, ncore.Left);
    }

    [Fact]
    public async Task A_cookie_that_works_lets_movo_try_a_password_again()
    {
        using var ncore = Open(Site());
        for (var i = 0; i < 3; i++) await Refusal(() => ncore.SignIn("Nora77", "no", null));
        Assert.Equal(0, ncore.Left);
        await ncore.Borrow("nick=abc");
        Assert.Equal(SignInResult.SignedIn, await ncore.SignIn("Nora77", "right", null));
    }

    [Fact]
    public async Task Stops_after_three_refusals()
    {
        var site = Site();
        using var ncore = Open(site);
        for (var i = 0; i < 3; i++) Assert.Equal("refused", await Refusal(() => ncore.SignIn("Nora77", "no", null)));
        Assert.Equal("stopped", await Refusal(() => ncore.SignIn("Nora77", "right", null)));
        Assert.Equal(3, site.Asked.Count(a => a.Method == "POST"));
    }

    [Theory, InlineData("<div class='g-recaptcha' data-sitekey='x'></div>", "person"), InlineData(null, "changed")]
    public async Task Sends_nothing_when_the_page_is_not_as_expected(string? extra, string code)
    {
        var site = new Fake((_, _) => Fake.Say(extra is null ? "<html><form id='loginform'><input name='user'></form></html>" : Form(extra: extra)));
        using var ncore = Open(site);
        Assert.Equal(code, await Refusal(() => ncore.SignIn("Nora77", "right", null)));
        Assert.DoesNotContain(site.Asked, a => a.Method == "POST");
    }

    [Theory, InlineData("https://elsewhere.example/"), InlineData("http://ncore.pro/index.php")]
    public async Task Never_follows_to_another_address(string to)
    {
        var site = new Fake((r, _) => r.Method == HttpMethod.Post ? Fake.Go(to) : Fake.Say(Form()));
        using var ncore = Open(site);
        Assert.Equal("elsewhere", await Refusal(() => ncore.SignIn("Nora77", "right", null)));
        Assert.All(site.Asked, a => Assert.Equal("https://ncore.pro", a.At.GetLeftPart(UriPartial.Authority)));
    }

    [Fact]
    public async Task A_notice_is_not_the_same_as_being_signed_in()
    {
        using var ncore = Open(new Fake((r, _) => Fake.Say(r.Method == HttpMethod.Post ? "<html><body>Karbantartás</body></html>" : Form())));
        Assert.Equal("unclear", await Refusal(() => ncore.SignIn("Nora77", "right", null)));
        Assert.False(ncore.SignedIn);
    }

    [Fact]
    public async Task Says_when_the_session_has_ended()
    {
        using var ncore = Open(Site(torrents: Form()));
        Assert.Equal("signed-out", await Refusal(() => ncore.SearchPage()));
        await ncore.SignIn("Nora77", "right", null);
        Assert.Equal("signed-out", await Refusal(() => ncore.SearchPage()));
        Assert.False(ncore.SignedIn);
    }

    /// <summary>A made-up page with every private thing we could think of. The real one may hold more, so a person reads the copy too.</summary>
    [Fact]
    public void A_copy_holds_the_list_and_nothing_private()
    {
        const string key = "0123456789abcdef0123456789abcdef";
        var rows = string.Concat(Enumerable.Range(501, 5).Select(i => $"<div class='row'><a href='torrents.php?action=details&id={i}' title='Some.Film.2024.1080p.WEB-DL.x264-GRP{i}'>Some.Film.2024.1080p.WEB-DL.x264-GRP{i}</a><a href='torrents.php?action=download&id={i}&key={key}'>get</a><span class='size'>7.2 GiB</span><a href='profile.php?id=9{i}'>Uploader{i}</a></div>"));
        var page = new HtmlParser().ParseDocument($"""
            <html><head><script>var user = "Nora77", k = "{key}";</script><link rel="alternate" href="/rss.php?key={key}"></head><body data-user="Nora77"><!-- Nora77 -->
            <div id="top">Szia <a href="profile.php?id=77">Nora77</a>! Ratio 1.234 <b title="Nora77 mail">2 new messages</b> from Bela <a href="/rss.php?key={key}">RSS</a> 84.1.2.3</div>
            <form action="torrents.php?uid=77" method="get"><input type="text" name="mire" value="secret search"><input type="hidden" name="token" value="{key}"><select name="tipus"><option value="hdser_hun">Sorozat</option></select><p>nora@example.com nora77</p></form>
            <div id="list">{rows}</div></body></html>
            """);
        var copy = PageCopy.Of(page, "Nora77");
        foreach (var secret in new[] { "Nora77", "nora77", key, "secret search", "example.com", "84.1.2.3", "1.234", "Bela", "messages", "Uploader50", "id=77", "id=9501", "<script", "<!--" })
            Assert.DoesNotContain(secret, copy.Html);
        foreach (var useful in new[] { "Some.Film.2024.1080p.WEB-DL.x264-GRP501", "action=details", "id=501", "7.2 GiB", "name=\"mire\"", "value=\"hdser_hun\"", "Sorozat", "class=\"size\"" })
            Assert.Contains(useful, copy.Html);
        Assert.Equal(5, copy.Results);
    }
}
