using System.Collections.Concurrent;
using System.Net;
using Microsoft.AspNetCore.Http.Connections;
using Microsoft.AspNetCore.SignalR.Client;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>The drawing somebody has for a face. The apps know what it looks like, and movo looks after who has which: one picture, one person.</summary>
public class PictureTests
{
    /// <summary>What movo gives to somebody new. The same ids are in the web and in the apps.</summary>
    static readonly string[] Twelve = ["cat", "owl", "ghost", "dog", "popcorn", "moon", "ticket", "curtain", "sofa", "mug", "reel", "lolly"];

    static Task<List<PersonView>> People(HttpClient who) => who.Send("GET", "/api/people").Read<List<PersonView>>();
    static async Task<string[]> Taken(HttpClient who) => [.. (await who.Send("GET", "/api/account/pictures").Read<TakenPictures>()).Taken.Select(t => $"{t.Picture} {t.Person.Name}")];
    static async Task Refused(HttpClient who, string picture, string has)
    {
        using var answer = await who.Send("PUT", "/api/account/picture", new PictureForm(picture));
        Assert.Equal(HttpStatusCode.Conflict, answer.StatusCode);
        Assert.Equal(new("picture-taken", $"{has} has this picture already. Choose another one.", "picture"), await Task.FromResult(answer).Problem());
    }
    static async Task Choose(HttpClient who, string? picture) => await who.Send("PUT", "/api/account/picture", new PictureForm(picture)).Read<string>();
    /// <summary>What movo gave them is a matter of luck. Before a test says who has which, nobody has one.</summary>
    static async Task Letters(params HttpClient[] all) { foreach (var who in all) await Choose(who, null); }
    static async Task<PersonView> Me(HttpClient who) => (await who.Send("GET", "/api/me").Read<Me>()).Person!;
    static Task<InviteLink> Invite(Home home, HttpClient by, Role role = Role.Member, int times = 1) => by.Send("POST", "/api/invites", new InviteForm(role, null, false, times, home.Clock.Now.AddDays(7))).Read<InviteLink>();
    static Task<InviteOffer> Offer(Home home, string secret) => home.From().Send("POST", "/api/invites/open", new SecretForm(secret)).Read<InviteOffer>();

    [Fact]
    public async Task Everybody_chooses_their_own_and_takes_it_away_again()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, null);
        foreach (var role in new[] { Role.Admin, Role.Member, Role.Viewer })
        {
            var (browser, person) = await home.Join(nora, $"{role}", role, $"{role}@example.com");
            await Choose(browser, null);
            Assert.Equal(person with { Picture = null }, await Me(browser) with { SeenAt = person.SeenAt });
            await Choose(browser, "night-train");
            Assert.Equal(person with { Picture = "night-train" }, await Me(browser) with { SeenAt = person.SeenAt });
            Assert.Equal("night-train", (await browser.Send("GET", "/api/account").Read<AccountView>()).Person.Picture);
            // Whoever runs movo sees it on the page of that person and in the list, and nobody else has got one
            Assert.Equal("night-train", (await nora.Send("GET", $"/api/people/{person.Id}").Read<PersonPage>()).Person.Picture);
            Assert.Equal([person.Id], (await People(nora)).Where(p => p.Picture is not null).Select(p => p.Id));

            await Choose(browser, "cat");
            Assert.Equal("cat", (await Me(browser)).Picture);
            await Choose(browser, null);
            Assert.Equal(person with { Picture = null }, await Me(browser) with { SeenAt = person.SeenAt });
        }
    }

    [Fact]
    public async Task The_name_and_the_address_know_nothing_of_it()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, null);
        var (lili, _) = await home.Join(nora, "Lili", email: "lili@example.com");
        await Choose(lili, "cat");
        // What an app from before pictures sends
        await lili.Send("PUT", "/api/account", new { name = "Lilla", email = "lilla@example.com" }).Read<string>();
        Assert.Equal(("Lilla", "lilla@example.com", "cat"), await Me(lili) is var p ? (p.Name, p.Email, p.Picture) : default);
        await Choose(lili, "fox");
        Assert.Equal(("Lilla", "lilla@example.com", "fox"), await Me(lili) is var q ? (q.Name, q.Email, q.Picture) : default);
    }

    public static TheoryData<string> Good => ["cat", "night-train", "7", "a", "off-centre-2", new string('x', 40)];

    [Theory]
    [MemberData(nameof(Good))]
    public async Task An_id_is_short_and_plain_and_movo_does_not_ask_whether_it_exists(string id)
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, id);
        Assert.Equal(id, (await Me(nora)).Picture);
    }

    public static TheoryData<string> Bad => ["", " ", "Cat", "night train", "night_train", " cat", "cat\n", "cat.png", "../cat", "https://example.com/cat", "kígyó", "кот", "<b>", "cat\0", new string('x', 41), new string('x', 60_000)];

    [Theory]
    [MemberData(nameof(Bad))]
    public async Task Anything_else_is_refused_and_the_one_from_before_stays(string id)
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, "cat");
        using var answer = await nora.Send("PUT", "/api/account/picture", new PictureForm(id));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, answer.StatusCode);
        Assert.Equal(new("picture", "movo can't use this picture. Its id may only have small letters, digits and hyphens, 40 at most.", "picture"), await Task.FromResult(answer).Problem());
        Assert.Equal("cat", (await Me(nora)).Picture);

        // At the door it is the same, and the invite is still good
        var invite = await Invite(home, nora);
        Assert.Equal(("picture", "picture"), await home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, false, "Lili", Home.Good, null, Picture: id)).Problem() is var p ? (p.Code, p.Field) : default);
        Assert.Equal(InviteState.Open, (await Offer(home, invite.Secret)).State);
        Assert.Single(await People(nora));
    }

    [Theory]
    [InlineData("""{ "picture": 7 }""")]
    [InlineData("""{ "picture": ["cat"] }""")]
    [InlineData("cat")]
    public async Task Nonsense_changes_nothing(string body)
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, "cat");
        using var answer = await nora.PutAsync("/api/account/picture", new StringContent(body, System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, answer.StatusCode);
        Assert.Equal("cat", (await Me(nora)).Picture);
    }

    [Fact]
    public async Task Nobody_chooses_one_for_somebody_else()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, null);
        var (lili, person) = await home.Join(nora, "Lili");
        await Choose(lili, "cat");
        Assert.Equal("signed-out", (await home.From().Send("PUT", "/api/account/picture", new PictureForm("fox")).Problem()).Code);
        // There is no such address, and what else is in the form doesn't count
        Assert.Equal("missing", (await nora.Send("PUT", $"/api/people/{person.Id}/picture", new PictureForm("fox")).Problem()).Code);
        await nora.Send("PUT", $"/api/people/{person.Id}/role", new { role = "viewer", picture = "fox" }).Read<string>();
        await nora.Send("PUT", "/api/account/picture", new { picture = "fox", id = person.Id, personId = person.Id }).Read<string>();
        await nora.Send("POST", "/api/invites", new { role = "member", limit = (object?)null, skipsApproval = false, times = 1, endsAt = home.Clock.Now.AddDays(7), picture = "fox" }).Read<InviteLink>();
        Assert.Equal(("fox", "cat"), ((await Me(nora)).Picture, (await Me(lili)).Picture));
        Assert.Equal((2, 1), (await People(nora)) is var all ? (all.Count, all.Count(p => p.Picture == "fox")) : default);
    }

    [Fact]
    public async Task An_invite_is_accepted_with_one()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, null);
        var invite = await Invite(home, nora, times: 10);
        Task<JoinedView> Join(JoinForm form) => home.From().Send("POST", "/api/invites/join", form).Read<JoinedView>();
        var tv = new AppDevice(ScreenKind.AppleTv, "Living room");

        Assert.Equal("cat", (await Join(new(invite.Secret, false, "Lili", Home.Good, null, Picture: "cat"))).Person.Picture);
        Assert.Equal("fox", (await Join(new(invite.Secret, false, "Dora", Home.Good, null, tv, "fox"))).Person.Picture);
        // What a page or an app from before pictures sends
        var mates = (await home.From().Send("POST", "/api/invites/join", new { secret = invite.Secret, jellyfin = false, name = "Máté", password = Home.Good, email = (string?)null }).Read<JoinedView>()).Person.Picture;
        Assert.Contains(mates, Twelve.Except(["cat", "fox"]));

        var aron = await Join(new(invite.Secret, true, "Aron", "right", null, tv, "night-train"));
        Assert.Equal((true, "night-train"), (aron.New, aron.Person.Picture));
        // Somebody who has a place already only signs in, and keeps what they have
        var again = await Join(new(invite.Secret, true, "Aron", "right", null, tv, "cat"));
        Assert.Equal((false, "night-train"), (again.New, again.Person.Picture));
        Assert.Equal([null, "cat", "fox", mates, "night-train"], (await People(nora)).OrderBy(p => p.Name switch { "Nóra" => 0, "Lili" => 1, "Dora" => 2, "Máté" => 3, _ => 4 }).Select(p => p.Picture));
    }

    [Fact]
    public async Task Somebody_new_has_one_that_nobody_here_has_from_the_first_minute()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        Assert.Contains((await Me(nora)).Picture, Twelve);
        var all = new List<HttpClient>();
        for (var i = 1; i < 12; i++) all.Add((await home.Join(nora, $"Guest {(char)('A' + i)}", i % 2 == 0 ? Role.Viewer : Role.Member)).Browser);
        Assert.Equal(Twelve.Order(), (await People(nora)).Select(p => p.Picture!).Order());

        // All twelve are given away, and a thirteenth begins with the letter
        var (late, _) = await home.Join(nora, "Late");
        Assert.Null((await Me(late)).Picture);
        // Nobody's face changes by itself, also when one is free again
        var freed = (await Me(all[3])).Picture!;
        await Choose(all[3], null);
        Assert.Null((await Me(late)).Picture);

        var invite = await Invite(home, nora);
        var aron = await home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, true, "Aron", "right", null, new(ScreenKind.AppleTv, "Living room"))).Read<JoinedView>();
        Assert.Equal((true, freed), (aron.New, aron.Person.Picture));
    }

    [Fact]
    public async Task Which_one_it_is_changes_from_home_to_home()
    {
        var first = new HashSet<string?>();
        // The same one ten times in a row would come once in five thousand million runs
        for (var i = 0; i < 10; i++)
        {
            await using var home = await Home.Open();
            first.Add((await Me(await home.Owner())).Picture);
        }

        Assert.True(first.Count > 1);
        Assert.Subset(Twelve.ToHashSet<string?>(), first);
    }

    [Fact]
    public async Task One_picture_belongs_to_one_person()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var ((lili, person), (dora, _)) = (await home.Join(nora, "Lili"), await home.Join(nora, "Dóra"));
        foreach (var id in new[] { "cat", "from-a-newer-app" })
        {
            await Letters(nora, lili, dora);
            await Choose(lili, id);
            await Refused(nora, id, "Lili");
            await Refused(dora, id, "Lili");
            Assert.Equal((null, id, null), ((await Me(nora)).Picture, (await Me(lili)).Picture, (await Me(dora)).Picture));
            // Pressing the one that somebody has already is no mistake
            await Choose(lili, id);
        }

        // The sentence has the name of now
        await lili.Send("PUT", "/api/account", new AccountForm("Lilla", null)).Read<string>();
        await Refused(dora, "from-a-newer-app", "Lilla");

        // Another one, the letter, and leaving: each frees it at once
        await Choose(lili, "owl");
        await Choose(dora, "from-a-newer-app");
        await Choose(dora, null);
        await Choose(nora, "from-a-newer-app");
        await Refused(dora, "owl", "Lilla");
        await nora.Send("DELETE", $"/api/people/{person.Id}").Read<string>();
        await Choose(dora, "owl");
        await dora.Send("DELETE", "/api/account").Read<string>();
        await Choose(nora, "owl");
    }

    [Fact]
    public async Task Everybody_sees_who_has_which_one()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        // In the order in which they came
        home.Clock.Now += TimeSpan.FromMinutes(1);
        var ((lili, person), (dora, _)) = (await home.Join(nora, "Lili", email: "lili@example.com"), await home.Join(nora, "Dóra", Role.Viewer));
        await Letters(nora, lili, dora);
        await Choose(nora, "owl");
        await Choose(lili, "cat");
        // Exactly this, and nothing else about anybody: a viewer never gets the page of a person
        var json = (await dora.Send("GET", "/api/account/pictures").Read<string>()).Replace("\\u00F3", "ó", StringComparison.Ordinal);
        Assert.Equal($$$"""{"taken":[{"picture":"owl","person":{"id":"{{{(await Me(nora)).Id}}}","name":"Nóra"}},{"picture":"cat","person":{"id":"{{{person.Id}}}","name":"Lili"}}]}""", json);
        // My own isn't among them: I may keep it
        Assert.Equal(["owl Nóra"], await Taken(lili));
        Assert.Equal(["cat Lili"], await Taken(nora));
        Assert.Equal("signed-out", (await home.From().Send("GET", "/api/account/pictures").Problem()).Code);

        await Choose(lili, null);
        Assert.Empty(await Taken(nora));
        await Choose(lili, "sofa");
        Assert.Equal(["sofa Lili"], await Taken(nora));
        await nora.Send("DELETE", $"/api/people/{person.Id}").Read<string>();
        Assert.Empty(await Taken(nora));
    }

    [Fact]
    public async Task Two_who_choose_in_the_same_second_never_have_the_same_one()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var all = new List<HttpClient> { nora };
        for (var i = 1; i < 6; i++) all.Add((await home.Join(nora, $"Guest {(char)('A' + i)}")).Browser);
        for (var round = 0; round < 15; round++)
        {
            var id = $"round-{round}";
            var said = await Task.WhenAll(all.Select(who => Task.Run(async () =>
            {
                using var answer = await who.Send("PUT", "/api/account/picture", new PictureForm(id));
                return answer.StatusCode;
            })));
            Assert.Equal((1, 5), (said.Count(s => s is HttpStatusCode.OK), said.Count(s => s is HttpStatusCode.Conflict)));
            Assert.Single(await People(nora), p => p.Picture == id);
        }
    }

    [Theory]
    [InlineData(null)]
    [InlineData("cat")]
    public async Task Two_who_join_in_the_same_second_never_get_the_same_one(string? wish)
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, "owl");
        var invite = await Invite(home, nora, times: 20);
        // One more than there are pictures
        var joined = await Task.WhenAll(Enumerable.Range(0, 12).Select(i => Task.Run(() =>
            home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, false, $"Guest {(char)('A' + i)}", Home.Good, null, Picture: wish)).Read<JoinedView>())));
        Assert.All(joined, j => Assert.True(j.New));
        Assert.Equal([null, .. Twelve.Except(["owl"]).Order()], joined.Select(j => j.Person.Picture).Order());
        Assert.Equal(Twelve.Order(), (await People(nora)).Where(p => p.Picture is not null).Select(p => p.Picture!).Order());
    }

    [Fact]
    public async Task A_wish_that_is_taken_by_then_is_no_reason_to_stay_outside()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, "cat");
        var invite = await Invite(home, nora, times: 5);
        Task<JoinedView> Join(string name, string? wish, bool jellyfin = false) => home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, jellyfin, name, jellyfin ? "right" : Home.Good, null, Picture: wish)).Read<JoinedView>();
        var lili = await Join("Lili", "cat");
        Assert.Contains(lili.Person.Picture, Twelve.Except(["cat"]));
        var aron = await Join("Aron", "cat", jellyfin: true);
        Assert.Contains(aron.Person.Picture, Twelve.Except(["cat", lili.Person.Picture]));
        Assert.Equal("cat", (await Me(nora)).Picture);
        // Free again, and the next one gets what they wish for
        await Choose(nora, null);
        Assert.Equal("cat", (await Join("Dora", "cat")).Person.Picture);
    }

    [Fact]
    public async Task The_next_owner_of_an_empty_house_gets_one_too()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, "cat");
        await nora.Send("DELETE", "/api/account").Read<string>();
        Assert.Contains((await Me(await home.Owner())).Picture, Twelve);
    }

    [Fact]
    public async Task Whoever_comes_in_gets_it_with_their_name()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await Choose(nora, null);
        var (_, lili) = await home.Join(nora, "Lili");
        var token = (await home.From().Send("POST", "/api/session", new SignInForm("Lili", Home.Good, new(ScreenKind.AndroidTv, "Bedroom"))).Read<SignedInView>()).Token;
        var tv = home.From();
        tv.DefaultRequestHeaders.Authorization = new("Bearer", token);
        await Choose(tv, "cat");
        Assert.Equal((lili.Id, "cat"), await Me(tv) is var p ? (p.Id, p.Picture) : default);
        Assert.Equal("cat", (await home.From().Send("POST", "/api/session", new SignInForm("Lili", Home.Good, new(ScreenKind.AndroidTv, "Kitchen"))).Read<SignedInView>()).Person.Picture);
        Assert.Equal("cat", (await home.From().Send("POST", "/api/session", new SignInForm("Lili", Home.Good)).Read<PersonView>()).Picture);
    }

    [Fact]
    public async Task An_invite_shows_the_face_of_whoever_made_it_while_it_works()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (adam, person) = await home.Join(nora, "Adam", Role.Admin);
        var made = await Invite(home, adam);
        Assert.Equal(new PersonRef(person.Id, "Adam", person.Picture), made.Invite.By);
        await Letters(adam, nora);
        Assert.Equal(("Adam", null), await Offer(home, made.Secret) is var o ? (o.By, o.ByPicture) : default);

        await Choose(adam, "cat");
        await Choose(nora, "fox");
        var face = new PersonRef(person.Id, "Adam", "cat");
        Assert.Equal(("Adam", "cat"), await Offer(home, made.Secret) is var p ? (p.By, p.ByPicture) : default);
        Assert.Equal(face, Assert.Single(await nora.Send("GET", "/api/invites").Read<List<InviteView>>()).By);
        // Nora looks at an invite that Adam made, and it stays Adam's
        Assert.Equal(face, (await nora.Send("GET", $"/api/invites/{made.Invite.Id}/link").Read<InviteLink>()).Invite.By);
        Assert.Equal(face, (await nora.Send("POST", $"/api/invites/{made.Invite.Id}/letter", new InviteLetterForm("dora@example.com")).Read<InviteView>()).By);

        await nora.Send("DELETE", $"/api/invites/{made.Invite.Id}").Read<InviteLink>();
        Assert.Equal((InviteState.Gone, null, null), await Offer(home, made.Secret) is var q ? (q.State, q.By, q.ByPicture) : default);
    }

    [Fact]
    public async Task Somebody_who_is_not_signed_in_sees_none()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (lilis, lili) = await home.Join(nora, "Lili");
        await Choose(nora, "night-train");
        Assert.Equal(["night-train Nóra"], await Taken(lilis));
        var (over, link) = (await Invite(home, nora), await nora.Send("POST", $"/api/people/{lili.Id}/password").Read<PasswordLink>());
        await nora.Send("DELETE", $"/api/invites/{over.Invite.Id}").Read<InviteLink>();
        foreach (var (method, path, body) in new (string, string, object?)[]
        {
            ("GET", "/api/me", null), ("GET", "/api/setup", null), ("GET", "/api/session", null), ("GET", "/api/account", null), ("GET", "/api/account/pictures", null), ("GET", "/api/people", null), ("GET", $"/api/people/{lili.Id}", null),
            ("POST", "/api/invites/open", new SecretForm(over.Secret)), ("POST", "/api/password/open", new SecretForm(link.Link.Split('#')[1])), ("POST", "/api/session", new SignInForm("Nora", "not this one")),
        })
        {
            using var answer = await home.From().Send(method, path, body);
            Assert.DoesNotContain("night-train", await answer.Content.ReadAsStringAsync());
        }
    }

    [Fact]
    public async Task Every_open_screen_hears_of_it_as_of_a_new_name()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (lili, _) = await home.Join(nora, "Lili");
        await Letters(lili, nora);
        await Choose(nora, "owl");
        var heard = new ConcurrentQueue<string>();
        await using var screen = new HubConnectionBuilder().WithUrl("http://localhost/live", o => { o.HttpMessageHandlerFactory = _ => home.App.Handler(); o.Transports = HttpTransportType.LongPolling; o.Headers["Cookie"] = nora.DefaultRequestHeaders.GetValues("Cookie").Single(); }).Build();
        screen.On<string[]>("changed", topics => heard.Enqueue(string.Join(',', topics)));
        await screen.StartAsync();

        await Choose(lili, "cat");
        await Home.Until(() => heard.Count == 1);
        await lili.Send("PUT", "/api/account", new AccountForm("Lilla", null)).Read<string>();
        await Home.Until(() => heard.Count == 2);
        Assert.Equal(["people,me", "people,me"], heard);
        // One that is refused is no change
        await lili.Send("PUT", "/api/account/picture", new PictureForm("A cat")).Problem();
        await Refused(lili, "owl", "Nóra");
        await Choose(lili, null);
        await Home.Until(() => heard.Count >= 3);
        Assert.Equal(3, heard.Count);
    }
}
