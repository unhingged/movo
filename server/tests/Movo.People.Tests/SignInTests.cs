using System.Net;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

public class SignInTests
{
    static Task<HttpResponseMessage> SignIn(HttpClient at, string name, string password) => at.Send("POST", "/api/session", new SignInForm(name, password));

    [Theory]
    [InlineData("Nóra")]
    [InlineData("nora")]
    [InlineData(" NORA@example.com ")]
    public async Task With_a_name_or_an_address(string typed)
    {
        await using var home = await Home.Open();
        await home.Owner();
        var phone = home.From();
        phone.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1");
        var answer = await Home.SignedIn(phone, SignIn(phone, typed, Home.Good));
        Assert.Contains("httponly", answer.Headers.GetValues("Set-Cookie").Single(), StringComparison.OrdinalIgnoreCase);
        var account = await phone.Send("GET", "/api/account").Read<AccountView>();
        Assert.Equal(("Nóra", true, "Safari on iPhone"), (account.Person.Name, account.HasPassword, account.Devices.Single(d => d.Here).Name));
        Assert.Equal(2, account.Devices.Count);
    }

    /// <summary>What movo's own apps send, and what their web pages would: a browser's name says nothing about an app.</summary>
    [Theory]
    [InlineData("movo/0.1.0 (iPhone)", "movo on iPhone")]
    [InlineData("movo/0.1.0 (iPad)", "movo on iPad")]
    [InlineData("movo/0.1.0 (Android; Mobile)", "movo on Android phone")]
    [InlineData("movo/0.1.0 (Android)", "movo on Android tablet")]
    [InlineData("movo/0.1.0 (Apple TV)", "movo on Apple TV")]
    [InlineData("movo/0.1.0 (Android TV)", "movo on Android TV")]
    [InlineData("Mozilla/5.0 (Linux; Android 14; Android TV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", "Chrome on Android TV")]
    [InlineData("Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", "Chrome on Android phone")]
    public async Task A_device_is_called_what_people_call_it(string agent, string name)
    {
        await using var home = await Home.Open();
        await home.Owner();
        var device = home.From();
        device.DefaultRequestHeaders.UserAgent.ParseAdd(agent);
        await Home.SignedIn(device, SignIn(device, "Nora", Home.Good));
        Assert.Equal(name, (await device.Send("GET", "/api/account").Read<AccountView>()).Devices.Single(d => d.Here).Name);
    }

    [Fact]
    public async Task Wrong_is_the_same_whoever_it_is()
    {
        await using var home = await Home.Open();
        await home.Join(await home.Owner(), "Lili");
        var eve = home.From();
        foreach (var jellyfin in new[] { true, false })
        {
            home.Player.IsConnected = jellyfin;
            home.Clock.Waited.Clear();
            var known = await SignIn(eve, "Lili", "not this one").Problem();
            Assert.Equal(known, await SignIn(eve, "Nobody", "not this one").Problem());
            Assert.Equal(known, await SignIn(eve, "", "").Problem());
            Assert.Equal("wrong", known.Code);
            // Time stands still in here, so every refusal asked to wait for the whole second
            Assert.Equal(3, home.Clock.Waited.Count(w => w == TimeSpan.FromSeconds(1)));
        }
    }

    [Fact]
    public async Task A_name_and_an_address_have_a_limit()
    {
        await using var home = await Home.Open();
        await home.Owner();
        var eve = home.From("203.0.113.9");
        for (var i = 0; i < 10; i++) Assert.Equal("wrong", (await SignIn(eve, "Nora", $"guess {i}").Problem()).Code);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await SignIn(eve, "Nora", Home.Good)).StatusCode);
        // From elsewhere too, by the other name too, and for somebody who doesn't exist just the same
        Assert.Equal("wait", (await SignIn(home.From("203.0.113.10"), "nora@example.com", Home.Good).Problem()).Code);
        for (var i = 0; i < 10; i++) Assert.Equal("wrong", (await SignIn(eve, "Nobody", $"guess {i}").Problem()).Code);
        Assert.Equal("wait", (await SignIn(eve, "Nobody", "x").Problem()).Code);

        // Forty from one address, whatever the names. The home next door still gets in
        for (var i = 0; i < 20; i++) await SignIn(eve, $"Name {i}", "x");
        Assert.Equal("wait", (await SignIn(eve, "Fresh", "x").Problem()).Code);
        home.Clock.Now += TimeSpan.FromMinutes(16);
        Assert.True((await SignIn(eve, "Nora", Home.Good)).IsSuccessStatusCode);
    }

    [Fact]
    public async Task A_hundred_guesses_at_once_count_as_a_hundred()
    {
        await using var home = await Home.Open();
        await home.Owner();
        var answers = await Task.WhenAll(Enumerable.Range(0, 30).Select(i => Task.Run(() => SignIn(home.From($"203.0.113.{i}"), "Nora", $"guess {i}"))));
        Assert.Equal(10, answers.Count(a => a.StatusCode is HttpStatusCode.UnprocessableEntity));
        Assert.Equal(20, answers.Count(a => a.StatusCode is HttpStatusCode.TooManyRequests));
    }

    [Fact]
    public async Task Getting_in_clears_the_count()
    {
        await using var home = await Home.Open();
        await home.Owner();
        for (var round = 0; round < 6; round++)
        {
            for (var i = 0; i < 6; i++) Assert.Equal("wrong", (await SignIn(home.From($"198.51.100.{round}"), "Nora", "x").Problem()).Code);
            Assert.True((await SignIn(home.From(), "Nora", Home.Good)).IsSuccessStatusCode);
        }
    }

    [Fact]
    public async Task With_a_Jellyfin_account_that_joined()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        Assert.Equal("wrong", (await SignIn(home.From(), "Aron", "right").Problem()).Code);

        var invite = await nora.Send("POST", "/api/invites", new InviteForm(Role.Member, null, false, 2, home.Clock.Now.AddDays(1))).Read<InviteLink>();
        var aron = home.From();
        Assert.Equal(("wrong", "password"), await aron.Send("POST", "/api/invites/join", new JoinForm(invite.Secret, true, "Aron", "wrong", null)).Problem() is var p ? (p.Code, p.Field) : default);
        var joined = await Home.SignedIn(aron, aron.Send("POST", "/api/invites/join", new JoinForm(invite.Secret, true, "Aron", "right", null)));
        Assert.Equal((true, "jellyfin"), await Task.FromResult(joined).Read<JoinedView>() is var j ? (j.New, j.Person.Via) : default);

        // Joining twice signs in, and leaves the invite alone
        Assert.False((await aron.Send("POST", "/api/invites/join", new JoinForm(invite.Secret, true, "Aron", "right", null)).Read<JoinedView>()).New);
        Assert.Equal(1, (await nora.Send("GET", "/api/invites").Read<List<InviteView>>()).Single().Used);
        Assert.True((await SignIn(home.From(), "aron", "right")).IsSuccessStatusCode);
        Assert.Equal("wrong", (await SignIn(home.From(), "Aron", "wrong").Problem()).Code);

        // Another name in movo changes nothing for Jellyfin
        await Home.SignedIn(aron, SignIn(aron, "Aron", "right"));
        await aron.Send("PUT", "/api/account", new AccountForm("Ari", null)).Read<string>();
        Assert.True((await SignIn(home.From(), "Ari", "right")).IsSuccessStatusCode);
        Assert.True((await SignIn(home.From(), "Aron", "right")).IsSuccessStatusCode);
        Assert.Equal("jellyfin", (await aron.Send("PUT", "/api/account/password", new PasswordForm("right", Home.Good)).Problem()).Code);
        home.Player.IsConnected = false;
        Assert.Equal("wrong", (await SignIn(home.From(), "Ari", "right").Problem()).Code);
    }

    sealed class Silent : IPlayer
    {
        public Task<bool> Connected(CancellationToken cancel = default) => Task.FromResult(true);
        public Task<JellyfinPerson?> SignIn(string name, string password, CancellationToken cancel = default) => throw new HttpRequestException("refused");
        public Task<IReadOnlyList<JellyfinPerson>> People(CancellationToken cancel = default) => throw new HttpRequestException("refused");
        public Task<string?> LinkTo(string titleId, CancellationToken cancel = default) => Task.FromResult<string?>(null);
    }

    [Fact]
    public async Task A_Jellyfin_that_is_off_says_so_to_everybody_and_keeps_nobody_else_out()
    {
        await using var home = await Home.Open(s => s.AddSingletonFor<IPlayer>(new Silent()));
        var nora = await home.Owner();
        var said = await SignIn(home.From(), "Nora", "wrong").Problem();
        Assert.Contains("Jellyfin doesn't answer", said.Message);
        Assert.Equal(said, await SignIn(home.From(), "Nobody", "wrong").Problem());
        Assert.True((await SignIn(home.From(), "Nora", Home.Good)).IsSuccessStatusCode);
        var invite = await nora.Send("POST", "/api/invites", new InviteForm(Role.Member, null, false, 1, home.Clock.Now.AddDays(1))).Read<InviteLink>();
        Assert.Equal("jellyfin", (await home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, true, "Aron", "right", null)).Problem()).Code);
    }

    [Fact]
    public async Task Signing_out_ends_the_session_and_not_only_the_cookie()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await nora.Send("DELETE", "/api/session").Read<string>();
        Assert.Equal("signed-out", (await nora.Send("GET", "/api/account").Problem()).Code);
        Assert.Null((await nora.Send("GET", "/api/me").Read<Me>()).Person);
    }

    [Fact]
    public async Task The_door_says_what_works()
    {
        await using var home = await Home.Open();
        await home.Owner();
        Assert.Equal(new DoorView(true, true, null), await Door(home));

        (home.Player.IsConnected, home.Notify.HasEmail) = (false, false);
        var door = await Door(home);
        Assert.Equal((false, false), (door.Jellyfin, door.Email));
        Assert.NotNull(door.On);
    }

    static Task<DoorView> Door(Home home) => home.From().Send("GET", "/api/session").Read<DoorView>();
}

static class Swap
{
    public static void AddSingletonFor<T>(this IServiceCollection services, T one) where T : class => services.AddSingleton(one);
}
