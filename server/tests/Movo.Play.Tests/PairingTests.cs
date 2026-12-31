using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Play.Tests;

/// <summary>Signing in on a TV with a code.</summary>
public sealed class PairingTests
{
    const string Tv = "192.168.1.50";

    static Task<PairStart> Ask(HttpClient tv, string name = "Living room", ScreenKind kind = ScreenKind.AppleTv) => tv.Send("POST", "/api/pair", new PairForm(kind, name)).Read<PairStart>();
    static Task<PairView> Look(HttpClient tv, PairStart start) => tv.GetAsync($"/api/pair/{start.Ticket}").Read<PairView>();
    static HttpClient With(Theatre home, string token)
    {
        var tv = home.App.Browser();
        tv.DefaultRequestHeaders.Authorization = new("Bearer", token);
        return tv;
    }

    [Fact]
    public async Task A_tv_signs_in_and_stands_in_the_list_of_devices_until_it_is_signed_out()
    {
        await using var home = await Theatre.Open();
        var (tv, nora) = (home.From(Tv), await home.App.SignIn("Nora"));
        var start = await Ask(tv);
        Assert.Matches("^[2346789CDFGHJKMNPQRTVWXY]{6}$", start.Code);
        Assert.Equal(home.Clock.Now.AddMinutes(10), start.Until);
        Assert.Equal(new PairView(PairState.Waiting, null), await Look(tv, start));

        // Seen before anybody says yes, and looking changes nothing
        Assert.Equal(new PairAsk("Living room", ScreenKind.AppleTv), await nora.GetAsync($"/api/pair/code/{start.Code}").Read<PairAsk>());
        Assert.Equal(PairState.Waiting, (await Look(tv, start)).State);
        await Theatre.Fine(nora.Send("POST", $"/api/pair/code/{start.Code}"));

        var yes = await Look(tv, start);
        Assert.Equal(PairState.Yes, yes.State);
        var signedIn = With(home, yes.Token!);
        await home.Watch(signedIn, Theatre.Film, 1800);
        Assert.Equal(1800, (await Theatre.Title(nora, Theatre.Film)).At);

        var device = (await nora.GetAsync("/api/account").Read<AccountView>()).Devices.Single(d => d.Name == "Living room, Apple TV");
        await Theatre.Went(nora.Send("DELETE", $"/api/account/devices/{device.Id}"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await signedIn.GetAsync("/api/play/carry-on")).StatusCode);
    }

    /// <summary>"Who is watching?" on one TV: everybody has a sign-in of their own there, side by side.</summary>
    [Fact]
    public async Task Two_people_sign_in_on_one_tv_and_each_has_their_own_places()
    {
        await using var home = await Theatre.Open();
        var tv = home.From(Tv);
        var tokens = new List<string>();
        foreach (var name in new[] { "Nora", "Bela" })
        {
            var start = await Ask(tv);
            await Theatre.Fine((await home.App.SignIn(name)).Send("POST", $"/api/pair/code/{start.Code}"));
            tokens.Add((await Look(tv, start)).Token!);
        }

        var (nora, bela) = (With(home, tokens[0]), With(home, tokens[1]));
        await home.Watch(nora, Theatre.Film, 1800);
        await home.Watch(bela, Theatre.Film, 600);
        Assert.Equal((1800d, 600d), ((await Theatre.Title(nora, Theatre.Film)).At, (await Theatre.Title(bela, Theatre.Film)).At));
        foreach (var who in new[] { nora, bela }) Assert.Equal("Living room, Apple TV", (await who.GetAsync("/api/account").Read<AccountView>()).Devices.Single(d => d.Here).Name);

        // One of them signs out there, and the other one stays
        await Theatre.Went(nora.Send("DELETE", "/api/session"));
        Assert.Equal((HttpStatusCode.Unauthorized, HttpStatusCode.OK), ((await nora.GetAsync("/api/play/carry-on")).StatusCode, (await bela.GetAsync("/api/play/carry-on")).StatusCode));
    }

    /// <summary>The TV asks who it is with each sign-in that it got. The code itself says nothing about anybody.</summary>
    [Fact]
    public async Task The_tv_gets_the_picture_of_everybody_who_let_it_in()
    {
        await using var home = await Theatre.Open();
        var tv = home.From(Tv);
        var faces = new List<string?>();
        foreach (var (name, picture) in new[] { ("Nora", "night-train"), ("Bela", null) })
        {
            var (who, start) = (await home.App.SignIn(name), await Ask(tv));
            await Theatre.Went(who.Send("PUT", "/api/account/picture", new PictureForm(picture)));
            await Theatre.Fine(who.Send("POST", $"/api/pair/code/{start.Code}"));
            var said = await tv.GetAsync($"/api/pair/{start.Ticket}").Read<string>();
            Assert.DoesNotContain("night-train", said);
            var token = System.Text.Json.JsonSerializer.Deserialize<PairView>(said, Json.Options)!.Token!;
            faces.Add((await With(home, token).GetAsync("/api/me").Read<Me>()).Person is { } me ? $"{me.Name} {me.Picture}" : null);
        }

        Assert.Equal(["Nora night-train", "Bela "], faces);
    }

    [Fact]
    public async Task A_code_opens_one_device_once()
    {
        await using var home = await Theatre.Open();
        var (tv, nora, bela) = (home.From(Tv), await home.App.SignIn("Nora"), await home.App.SignIn("Bela"));
        var start = await Ask(tv);
        await Theatre.Fine(nora.Send("POST", $"/api/pair/code/{start.Code}"));
        // Somebody else can't take it over
        Assert.Equal("code", (await bela.Send("POST", $"/api/pair/code/{start.Code}").Problem()).Code);
        Assert.NotNull((await Look(tv, start)).Token);
        Assert.Equal(new PairView(PairState.Late, null), await Look(tv, start));
        Assert.Equal("code", (await nora.Send("POST", $"/api/pair/code/{start.Code}").Problem()).Code);
    }

    [Fact]
    public async Task The_code_alone_opens_nothing()
    {
        await using var home = await Theatre.Open();
        var (tv, nora) = (home.From(Tv), await home.App.SignIn("Nora"));
        var start = await Ask(tv);
        await Theatre.Fine(nora.Send("POST", $"/api/pair/code/{start.Code}"));
        Assert.Equal(new PairView(PairState.Late, null), await home.App.Browser().GetAsync($"/api/pair/{start.Code}").Read<PairView>());
        Assert.Equal(HttpStatusCode.Unauthorized, (await home.App.Browser().Send("POST", $"/api/pair/code/{start.Code}")).StatusCode);
    }

    [Fact]
    public async Task After_ten_minutes_it_is_over()
    {
        await using var home = await Theatre.Open();
        var (tv, nora) = (home.From(Tv), await home.App.SignIn("Nora"));
        var (first, second) = (await Ask(tv), await Ask(tv));
        await Theatre.Fine(nora.Send("POST", $"/api/pair/code/{second.Code}"));
        home.Later(600);
        Assert.Equal("code", (await nora.GetAsync($"/api/pair/code/{first.Code}").Problem()).Code);
        Assert.Equal(PairState.Late, (await Look(tv, first)).State);
        Assert.Equal(new PairView(PairState.Late, null), await Look(tv, second));
    }

    [Fact]
    public async Task However_it_is_typed_it_is_the_same_code()
    {
        await using var home = await Theatre.Open();
        var nora = await home.App.SignIn("Nora");
        var code = (await Ask(home.From(Tv))).Code;
        var typed = $" {code[..3].ToLowerInvariant()} - {code[3..]} ";
        foreach (var way in new[] { typed, code.Replace('8', 'B').Replace('2', 'Z').Replace('V', 'u') })
            Assert.Equal("Living room", (await nora.GetAsync($"/api/pair/code/{Uri.EscapeDataString(way)}").Read<PairAsk>()).Name);
    }

    [Fact]
    public async Task Guessing_ends_after_ten_tries()
    {
        await using var home = await Theatre.Open();
        var (tv, nora) = (home.From(Tv), await home.App.SignIn("Nora"));
        var start = await Ask(tv);
        // A right one doesn't count
        for (var i = 0; i < 15; i++) await nora.GetAsync($"/api/pair/code/{start.Code}").Read<PairAsk>();
        for (var i = 0; i < 10; i++) Assert.Equal("code", (await nora.GetAsync("/api/pair/code/222222").Problem()).Code);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await nora.GetAsync($"/api/pair/code/{start.Code}")).StatusCode);
        Assert.Equal("wait", (await nora.Send("POST", $"/api/pair/code/{start.Code}").Problem()).Code);
        home.Later(900);
        var fresh = await Ask(tv);
        await nora.GetAsync($"/api/pair/code/{fresh.Code}").Read<PairAsk>();
    }

    [Fact]
    public async Task One_address_can_not_ask_without_end_and_others_still_can()
    {
        await using var home = await Theatre.Open();
        var stranger = home.From("203.0.113.9");
        for (var i = 0; i < 20; i++) await Ask(stranger);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await stranger.Send("POST", "/api/pair", new PairForm(ScreenKind.AppleTv, "TV"))).StatusCode);
        await Ask(home.From(Tv));
        // A home with a long address has many of them
        for (var i = 0; i < 20; i++) await Ask(home.From($"2001:db8:1:2::{i + 1:x}"));
        Assert.Equal(HttpStatusCode.TooManyRequests, (await home.From("2001:db8:1:2:ffff::1").Send("POST", "/api/pair", new PairForm(ScreenKind.AppleTv, "TV"))).StatusCode);
    }

    [Theory]
    [InlineData("", "Apple TV", "Apple TV")]
    [InlineData("  \u202Eevil\u0000\n ", "evil", "evil, Apple TV")]
    [InlineData("Apple TV in the kitchen", "Apple TV in the kitchen", "Apple TV in the kitchen")]
    [InlineData("0123456789012345678901234567890123456789 and more", "0123456789012345678901234567890123456789", "0123456789012345678901234567890123456789, Apple TV")]
    public async Task A_name_is_short_and_plain(string said, string shown, string kept)
    {
        await using var home = await Theatre.Open();
        var (tv, nora) = (home.From(Tv), await home.App.SignIn("Nora"));
        var start = await Ask(tv, said);
        Assert.Equal(shown, (await nora.GetAsync($"/api/pair/code/{start.Code}").Read<PairAsk>()).Name);
        await Theatre.Fine(nora.Send("POST", $"/api/pair/code/{start.Code}"));
        await Look(tv, start);
        Assert.Contains((await nora.GetAsync("/api/account").Read<AccountView>()).Devices, d => d.Name == kept);
    }

    [Fact]
    public async Task A_yes_from_somebody_who_was_removed_is_worth_nothing()
    {
        await using var home = await Theatre.Open();
        var (tv, nora, owner) = (home.From(Tv), await home.App.SignIn("Nora"), await home.App.SignIn("Olga", Role.Owner));
        var start = await Ask(tv);
        await Theatre.Fine(nora.Send("POST", $"/api/pair/code/{start.Code}"));
        await Theatre.Went(owner.Send("DELETE", "/api/people/nora"));
        Assert.Equal(new PairView(PairState.Late, null), await Look(tv, start));
    }

    [Fact]
    public async Task Two_tvs_that_look_at_the_same_time_get_one_sign_in()
    {
        await using var home = await Theatre.Open();
        var (tv, nora) = (home.From(Tv), await home.App.SignIn("Nora"));
        var start = await Ask(tv);
        await Theatre.Fine(nora.Send("POST", $"/api/pair/code/{start.Code}"));
        var all = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Look(tv, start)));
        Assert.Single(all, v => v.State == PairState.Yes);
        Assert.Equal(1, await home.App.With(s => Task.FromResult(s.GetRequiredService<Db>().Sessions.Count(x => x.Device == "Living room, Apple TV"))));
    }
}
