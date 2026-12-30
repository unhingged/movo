using System.Net;
using System.Text.Json;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Signing in from an app: a token in the answer and no cookie.</summary>
public class AppTests
{
    static readonly AppDevice Phone = new(ScreenKind.Iphone, "Nora's iPhone"), Tv = new(ScreenKind.AppleTv, "Living room");

    static HttpClient With(Home home, string token)
    {
        var app = home.From();
        app.DefaultRequestHeaders.Authorization = new("Bearer", token);
        return app;
    }

    static async Task<string> Here(HttpClient app) => (await app.Send("GET", "/api/account").Read<AccountView>()).Devices.Single(d => d.Here).Name;

    [Fact]
    public async Task An_app_gets_a_token_and_no_cookie()
    {
        await using var home = await Home.Open();
        var owner = await home.Owner();
        using var answer = await home.From().Send("POST", "/api/session", new SignInForm("Nora", Home.Good, Phone));
        Assert.False(answer.Headers.Contains("Set-Cookie"));
        var signedIn = await Task.FromResult(answer).Read<SignedInView>();
        Assert.Equal("Nóra", signedIn.Person.Name);
        var app = With(home, signedIn.Token);
        Assert.Equal("Nora's iPhone", await Here(app));

        // The person finds it in the list and signs it out there
        var device = (await owner.Send("GET", "/api/account").Read<AccountView>()).Devices.Single(d => d.Name == "Nora's iPhone");
        Assert.True((await owner.Send("DELETE", $"/api/account/devices/{device.Id}")).IsSuccessStatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.Send("GET", "/api/account")).StatusCode);
    }

    [Fact]
    public async Task A_browser_gets_what_it_always_got()
    {
        await using var home = await Home.Open();
        var owner = await home.Owner();
        var browser = home.From();
        using var answer = await browser.Send("POST", "/api/session", new { name = "Nora", password = Home.Good });
        Assert.True(answer.Headers.Contains("Set-Cookie"));
        var said = JsonDocument.Parse(await answer.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal((JsonValueKind.String, false, false), (said.GetProperty("id").ValueKind, said.TryGetProperty("token", out _), said.TryGetProperty("person", out _)));

        var invite = await owner.Send("POST", "/api/invites", new InviteForm(Role.Member, null, false, 1, home.Clock.Now.AddDays(7))).Read<InviteLink>();
        using var joined = await home.From().Send("POST", "/api/invites/join", new { secret = invite.Secret, jellyfin = false, name = "Lili", password = Home.Good, email = (string?)null });
        Assert.True(joined.Headers.Contains("Set-Cookie"));
        Assert.DoesNotContain("token", await joined.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Somebody_joins_from_an_app()
    {
        await using var home = await Home.Open();
        var owner = await home.Owner();
        async Task<JoinedView> Join(bool jellyfin, string name, string password)
        {
            var invite = await owner.Send("POST", "/api/invites", new InviteForm(Role.Member, null, false, 1, home.Clock.Now.AddDays(7))).Read<InviteLink>();
            using var answer = await home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, jellyfin, name, password, null, new(ScreenKind.Android, "Pixel 9")));
            Assert.False(answer.Headers.Contains("Set-Cookie"));
            return await Task.FromResult(answer).Read<JoinedView>();
        }

        var lili = await Join(false, "Lili", Home.Good);
        Assert.True(lili.New);
        Assert.Equal("Pixel 9, Android", await Here(With(home, lili.Token!)));

        // Whoever has a place already gets in with their Jellyfin account, and it is still an app
        home.Player.IsConnected = true;
        var aron = await Join(true, "Aron", "right");
        var again = await Join(true, "Aron", "right");
        Assert.Equal((true, false, aron.Person.Id), (aron.New, again.New, again.Person.Id));
        Assert.Equal("Pixel 9, Android", await Here(With(home, again.Token!)));
    }

    [Fact]
    public async Task On_a_tv_several_people_stay_signed_in()
    {
        await using var home = await Home.Open();
        await home.Join(await home.Owner(), "Lili");
        var nora = With(home, (await home.From().Send("POST", "/api/session", new SignInForm("Nora", Home.Good, Tv)).Read<SignedInView>()).Token);
        // The TV still sends who watches now while somebody else signs in
        var lili = With(home, (await nora.Send("POST", "/api/session", new SignInForm("Lili", Home.Good, Tv)).Read<SignedInView>()).Token);
        foreach (var who in new[] { nora, lili }) Assert.Equal("Living room, Apple TV", await Here(who));
    }

    [Fact]
    public async Task A_wrong_password_gives_no_token_and_counts_like_everywhere()
    {
        await using var home = await Home.Open();
        await home.Owner();
        var eve = home.From("203.0.113.9");
        var browser = await eve.Send("POST", "/api/session", new SignInForm("Nora", "not this one")).Problem();
        for (var i = 1; i < 10; i++) Assert.Equal(browser, await eve.Send("POST", "/api/session", new SignInForm("Nora", "not this one", Phone)).Problem());
        Assert.Equal(HttpStatusCode.TooManyRequests, (await eve.Send("POST", "/api/session", new SignInForm("Nora", Home.Good, Phone))).StatusCode);
    }

    [Theory]
    [InlineData("""{ "name": "Nora", "password": "x", "device": { "kind": "toaster", "name": "Phone" } }""")]
    [InlineData("""{ "name": "Nora", "password": "x", "device": { "kind": "iphone" } }""")]
    public async Task Half_a_device_is_refused_and_not_taken_for_a_browser(string body)
    {
        await using var home = await Home.Open();
        await home.Owner();
        using var answer = await home.From().PostAsync("/api/session", new StringContent(body, System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal((HttpStatusCode.BadRequest, false), (answer.StatusCode, answer.Headers.Contains("Set-Cookie")));
    }
}
