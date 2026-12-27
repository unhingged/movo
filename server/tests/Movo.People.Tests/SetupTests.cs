using Movo.Contracts;
using Movo.Fakes;
using Movo.People;

namespace Movo.Tests;

public class SetupTests
{
    static OwnerForm Form(string name = "Nóra", string? code = null, string password = Home.Good) => new(name, password, null, "The house", code);

    [Fact]
    public async Task The_owner_is_made_on_movos_own_computer_without_a_code()
    {
        await using var home = await Home.Open();
        var nora = home.From("here");
        Assert.Equal(new(false, false, null, null, [], null), await nora.Send("GET", "/api/setup").Read<SetupView>() with { Skipped = [] });
        await Home.SignedIn(nora, nora.Send("POST", "/api/setup/owner", Form()));

        var me = await nora.Send("GET", "/api/me").Read<Me>();
        Assert.Equal(("Nóra", Role.Owner, true, "The house", false), (me.Person!.Name, me.Person.Role, me.Person.SkipsApproval, me.ServerName, me.SetupDone));
        Assert.True((await nora.Send("GET", "/api/setup").Read<SetupView>()).HasOwner);
        Assert.Equal("taken", (await home.From("here").Send("POST", "/api/setup/owner", Form("Eve")).Problem()).Code);
        Assert.Empty(home.Window.Said);
    }

    [Theory]
    [InlineData("192.168.1.30", "localhost:6686", null, null)]
    [InlineData("127.0.0.1", "movo.example.com", null, null)]
    [InlineData("127.0.0.1", "localhost:6686", "https://movo.example.com", null)]
    [InlineData("127.0.0.1", "localhost:6686", null, "X-Forwarded-For")]
    [InlineData("127.0.0.1", "localhost:6686", null, "Forwarded")]
    [InlineData("172.18.0.5", "localhost:6686", null, "X-Forwarded-For")]
    public async Task From_anywhere_else_it_takes_the_code_in_the_window(string address, string host, string? origin, string? passedOn)
    {
        await using var home = await Home.Open();
        var browser = home.From(address, host);
        if (origin is not null) browser.DefaultRequestHeaders.Add("Origin", origin);
        if (passedOn is not null) browser.DefaultRequestHeaders.Add(passedOn, "for=203.0.113.9");

        // On is what movo runs on, so the page can say where to look for the code
        Assert.True(await browser.Send("GET", "/api/setup").Read<SetupView>() is { NeedsCode: true, On: not null });
        Assert.Equal(("code", "code"), await browser.Send("POST", "/api/setup/owner", Form()).Problem() is var p ? (p.Code, p.Field) : default);
        Assert.Equal("code", (await browser.Send("POST", "/api/setup/owner", Form(code: "AAAA-AAAA")).Problem()).Code);

        // It is shown once, not with every wrong try, and it may be typed as people type
        var code = Assert.Single(home.Window.Said).Split(": ")[1];
        await Home.SignedIn(browser, browser.Send("POST", "/api/setup/owner", Form(code: $" {code.ToLowerInvariant().Replace("-", " ")}")));
        Assert.Equal(Role.Owner, (await browser.Send("GET", "/api/me").Read<Me>()).Person!.Role);
    }

    [Fact]
    public async Task Guessing_the_code_ends_after_ten_tries()
    {
        await using var home = await Home.Open();
        var eve = home.From();
        for (var i = 0; i < 10; i++) Assert.Equal("code", (await eve.Send("POST", "/api/setup/owner", Form(code: $"WRONG{i}AA")).Problem()).Code);
        Assert.Equal("wait", (await eve.Send("POST", "/api/setup/owner", Form(code: "WRONGAAA")).Problem()).Code);
        home.Clock.Now += TimeSpan.FromMinutes(16);
        Assert.Equal("code", (await eve.Send("POST", "/api/setup/owner", Form(code: "WRONGAAA")).Problem()).Code);
        Assert.Equal(2, home.Window.Said.Count);
    }

    static Task<HttpResponseMessage> Code(HttpClient at, string code) => at.Send("POST", "/api/setup/code", new SetupCodeForm(code));

    [Fact]
    public async Task One_code_opens_everything_that_can_take_a_new_server()
    {
        await using var home = await Home.Open();
        await Code(home.From("here"), "").Read<string>();

        var browser = home.From();
        Assert.Equal(("code", "code", "Type the code that movo shows in its own window."), await Code(browser, " ").Problem() is var p ? (p.Code, p.Field, p.Message) : default);
        Assert.Equal("code", (await Code(browser, "AAAA-AAAA").Problem()).Code);
        var code = Assert.Single(home.Window.Said).Split(": ")[1];
        // Asked for every step of a restore, a right code never runs out
        for (var i = 0; i < 25; i++) await Code(browser, code).Read<string>();

        await home.Owner();
        foreach (var late in new[] { browser, home.From("here"), home.From() }) Assert.Equal("taken", (await Code(late, code).Problem()).Code);
    }

    [Fact]
    public async Task Wrong_codes_are_counted_together_wherever_they_are_typed()
    {
        await using var home = await Home.Open();
        var eve = home.From();
        for (var i = 0; i < 5; i++) Assert.Equal("code", (await Code(eve, $"WRONG{i}AA").Problem()).Code);
        for (var i = 0; i < 5; i++) Assert.Equal("code", (await eve.Send("POST", "/api/setup/owner", Form(code: $"WRONG{i}BB")).Problem()).Code);
        var code = Assert.Single(home.Window.Said).Split(": ")[1];
        // Even the right one has to wait now, and only for her
        Assert.Equal(("wait", 429), await Code(eve, code) is var no ? ((await Task.FromResult(no).Problem()).Code, (int)no.StatusCode) : default);
        await Code(home.From("192.168.1.31"), code).Read<string>();
    }

    [Fact]
    public async Task A_stranger_behind_a_proxy_on_movos_computer_cant_say_they_sit_at_it()
    {
        await using var home = await Home.Open();
        var eve = home.From("127.0.0.1", "localhost:6686");
        // The proxy passes her own header on as it is, and movo believes a proxy on this computer
        eve.DefaultRequestHeaders.Add("X-Forwarded-For", "127.0.0.1");
        Assert.True((await eve.Send("GET", "/api/setup").Read<SetupView>()).NeedsCode);
        Assert.Equal("code", (await Code(eve, "").Problem()).Code);
    }

    [Theory]
    [InlineData("any", 1)]
    [InlineData(null, 0)]
    public async Task A_new_movo_that_others_can_reach_says_to_finish_the_setup_first(string? listen, int said)
    {
        await using var home = await Home.Open(null, listen is null ? [] : ["--listen", listen]);
        await home.App.With(async s =>
        {
            var tidy = new Tidy(s.GetRequiredService<IServiceScopeFactory>(), s.GetRequiredService<Microsoft.Extensions.Logging.ILogger<Tidy>>());
            await tidy.Once(s, default);
            await tidy.Once(s, default);
            return 0;
        });
        Assert.Equal(said, home.Window.Said.Count(w => w.Contains("Finish the setup before you open movo to the internet")));
    }

    [Fact]
    public async Task Twenty_people_pressing_at_once_make_one_owner()
    {
        await using var home = await Home.Open();
        var answers = await Task.WhenAll(Enumerable.Range(0, 20).Select(i => Task.Run(() => home.From("here").Send("POST", "/api/setup/owner", Form($"Person {i}")))));
        Assert.Single(answers, a => a.IsSuccessStatusCode);
        Assert.All(answers.Where(a => !a.IsSuccessStatusCode), a => Assert.Equal(422, (int)a.StatusCode));
        var owner = await home.App.SignIn("Test", Role.Admin);
        Assert.Equal(2, (await owner.Send("GET", "/api/people").Read<List<PersonView>>()).Count);
    }

    [Theory]
    [InlineData("short1", "short")]
    [InlineData("password123", "easy")]
    [InlineData("jelszo2026!", "easy")]
    [InlineData("1234567890", "easy")]
    [InlineData("aaaaaaaaaaaa", "easy")]
    [InlineData("i am NORA of movo", "easy")]
    public async Task A_weak_password_is_refused(string password, string code)
    {
        await using var home = await Home.Open();
        Assert.Equal((code, "password"), await home.From("here").Send("POST", "/api/setup/owner", Form(password: password)).Problem() is var p ? (p.Code, p.Field) : default);
    }

    [Fact]
    public async Task The_guide_goes_on_where_it_stopped_after_a_restart()
    {
        var folder = Directory.CreateTempSubdirectory("movo-people-").FullName;
        try
        {
            await using (var before = await Home.Open(null, "--data", folder))
            {
                var nora = await before.Owner();
                await nora.Send("PUT", "/api/setup/place", new SetupPlace("indexers", "clients", ["quality"])).Read<string>();
            }

            await using var after = await Home.Open(null, "--data", folder);
            var again = after.From();
            var seen = await again.Send("GET", "/api/setup").Read<SetupView>();
            Assert.Equal((true, false, null, null), (seen.HasOwner, seen.NeedsCode, seen.At, seen.Far));
            await Home.SignedIn(again, again.Send("POST", "/api/session", new SignInForm("nora", Home.Good)));
            seen = await again.Send("GET", "/api/setup").Read<SetupView>();
            Assert.Equal(("indexers", "clients"), (seen.At, seen.Far));
            Assert.Equal(["quality"], seen.Skipped);
            Assert.False((await again.Send("GET", "/api/me").Read<Me>()).SetupDone);
            await again.Send("PUT", "/api/setup/name", new ServerNameForm("Our place")).Read<string>();
            await again.Send("POST", "/api/setup/done").Read<string>();
            Assert.Equal((true, "Our place"), await again.Send("GET", "/api/me").Read<Me>() is var me ? (me.SetupDone, me.ServerName) : default);
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public async Task Only_the_owner_steers_setup()
    {
        await using var home = await Home.Open();
        await home.Owner();
        foreach (var browser in new[] { await home.App.SignIn("Adam", Role.Admin), await home.App.SignIn("Lili") })
        {
            Assert.Equal("not-allowed", (await browser.Send("PUT", "/api/setup/place", new SetupPlace("x", "x", [])).Problem()).Code);
            Assert.Equal("not-allowed", (await browser.Send("PUT", "/api/setup/name", new ServerNameForm("Mine")).Problem()).Code);
            Assert.Equal("not-allowed", (await browser.Send("POST", "/api/setup/done").Problem()).Code);
        }
    }

    [Fact]
    public async Task Somebody_who_joins_before_setup_is_finished_waits_for_the_owner()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        foreach (var (name, role) in new[] { ("Lili", Role.Member), ("Adam", Role.Admin) })
        {
            var (browser, _) = await home.Join(nora, name, role);
            Assert.False((await browser.Send("GET", "/api/me").Read<Me>()).SetupDone);
            // They learn nothing about where the owner stopped, and steer nothing
            Assert.Equal((true, false, null, 0), await browser.Send("GET", "/api/setup").Read<SetupView>() is var s ? (s.HasOwner, s.NeedsCode, s.At, s.Skipped.Count) : default);
            Assert.Equal("taken", (await browser.Send("POST", "/api/setup/owner", new OwnerForm("Second", Home.Good, null, "Home", null)).Problem()).Code);
            Assert.Equal("not-allowed", (await browser.Send("PUT", "/api/setup/place", new SetupPlace("done", "done", [])).Problem()).Code);
            Assert.Equal("not-allowed", (await browser.Send("PUT", "/api/setup/name", new ServerNameForm("Mine")).Problem()).Code);
            Assert.Equal("not-allowed", (await browser.Send("POST", "/api/setup/done").Problem()).Code);
        }

        await nora.Send("POST", "/api/setup/done").Read<string>();
        Assert.True((await nora.Send("GET", "/api/me").Read<Me>()).SetupDone);
    }
}
