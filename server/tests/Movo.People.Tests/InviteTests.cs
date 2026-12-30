using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;
using Movo.People;

namespace Movo.Tests;

public class InviteTests
{
    static InviteForm Form(Clock clock, Role role = Role.Member, int times = 1, int days = 7, Limit? limit = null, bool skips = false) => new(role, limit, skips, times, clock.Now.AddDays(days));
    static JoinForm Joining(string secret, string name, string password = Home.Good, string? email = null) => new(secret, false, name, password, email);
    static Task<InviteLink> Make(HttpClient by, InviteForm form) => by.Send("POST", "/api/invites", form).Read<InviteLink>();
    static Task<InviteOffer> Open(HttpClient at, string secret) => at.Send("POST", "/api/invites/open", new SecretForm(secret)).Read<InviteOffer>();
    static async Task<(string, string?)> Refused(Task<HttpResponseMessage> sent) => await sent.Problem() is var p ? (p.Code, p.Field) : default;

    [Fact]
    public async Task An_invite_carries_its_role_limit_and_approval_into_the_account()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var made = await Make(nora, Form(home.Clock, limit: new(3, LimitPer.Week), skips: true));
        Assert.EndsWith($"/join/{made.Invite.Code}#{made.Secret}", made.Link);
        Assert.Matches("^[A-Z2-9]{6}$", made.Invite.Code);
        Assert.Equal((InviteState.Open, "Nóra", Role.Member, new Limit(3, LimitPer.Week), true), await Open(home.From(), made.Secret) is var o ? (o.State, o.By, o.Role, o.Limit, o.SkipsApproval) : default);

        var lili = home.From();
        await Home.SignedIn(lili, lili.Send("POST", "/api/invites/join", Joining(made.Secret, "  Lili   K ", email: "lili@example.com")));
        var me = (await lili.Send("GET", "/api/me").Read<Me>()).Person!;
        Assert.Equal(("Lili K", "lili@example.com", Role.Member, true, new Limit(3, LimitPer.Week), "movo"), (me.Name, me.Email, me.Role, me.SkipsApproval, me.Limit, me.Via));
        var note = Assert.Single(home.Notify.Told);
        Assert.Equal((NoteKind.Joined, "Lili K joined with the invite you made"), (note.Kind, note.Text));
    }

    [Fact]
    public async Task The_secret_is_never_in_the_open_in_the_database()
    {
        await using var home = await Home.Open();
        var made = await Make(await home.Owner(), Form(home.Clock));
        var row = await home.App.With(s => s.GetRequiredService<Db>().Set<Invite>().SingleAsync());
        Assert.Equal((Ids.Hash(made.Secret), made.Secret), (row.SecretHash, await home.App.With(s => Task.FromResult(s.GetRequiredService<Secrets>().Open(row.Locked!)))));
        foreach (var file in Directory.GetFiles(Path.Combine(home.App.Folder, "data"), "movo.db*"))
        {
            await using var open = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            Assert.DoesNotContain(made.Secret, await new StreamReader(open, System.Text.Encoding.Latin1).ReadToEndAsync());
        }
    }

    [Fact]
    public async Task Once_is_once_even_for_ten_people_at_the_same_moment()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var made = await Make(nora, Form(home.Clock));
        var answers = await Task.WhenAll(Enumerable.Range(0, 10).Select(i => Task.Run(() => home.From().Send("POST", "/api/invites/join", Joining(made.Secret, $"Guest {i}")))));
        Assert.Single(answers, a => a.IsSuccessStatusCode);
        Assert.Equal((InviteState.Used, null), await Open(home.From(), made.Secret) is var used ? (used.State, used.By) : default);
        Assert.Empty(await nora.Send("GET", "/api/invites").Read<List<InviteView>>());

        var several = await Make(nora, Form(home.Clock, times: 2));
        foreach (var name in new[] { "Adam", "Bori" }) await home.From().Send("POST", "/api/invites/join", Joining(several.Secret, name)).Read<JoinedView>();
        Assert.Equal("invite", (await Refused(home.From().Send("POST", "/api/invites/join", Joining(several.Secret, "Cili")))).Item1);
    }

    [Fact]
    public async Task It_ends_on_its_day()
    {
        await using var home = await Home.Open();
        var made = await Make(await home.Owner(), Form(home.Clock, days: 1));
        home.Clock.Now += TimeSpan.FromHours(25);
        Assert.Equal((InviteState.Ended, null), await Open(home.From(), made.Secret) is var o ? (o.State, o.By) : default);
        Assert.Equal("invite", (await Refused(home.From().Send("POST", "/api/invites/join", Joining(made.Secret, "Late")))).Item1);
    }

    [Fact]
    public async Task While_it_works_it_says_which_names_are_free()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var made = await Make(nora, Form(home.Clock));
        Task<HttpResponseMessage> Ask(string name, string? email, string? secret = null) => home.From().Send("POST", "/api/invites/free", new NameForm(secret ?? made.Secret, name, email));
        Assert.Equal(new(false, true), await Ask(" nora ", null).Read<NameIsFree>());
        Assert.Equal(new(true, false), await Ask("Lili", "NORA@example.com").Read<NameIsFree>());
        Assert.Equal(new(true, true), await Ask("Lili", "nora").Read<NameIsFree>());
        // An address in place of a name tells nothing
        Assert.Equal(new(true, true), await Ask("nora@example.com", null).Read<NameIsFree>());

        Assert.Equal("invite", (await Refused(Ask("Nóra", null, "made up"))).Item1);
        await nora.Send("DELETE", $"/api/invites/{made.Invite.Id}").Read<InviteLink>();
        Assert.Equal("invite", (await Refused(Ask("Nóra", null))).Item1);
    }

    static Task<string?> Kept(Home home, InviteLink invite) => home.App.With(s => s.GetRequiredService<Db>().Set<Invite>().Where(i => i.Id == invite.Invite.Id).Select(i => i.Locked).SingleAsync());

    [Fact]
    public async Task Withdrawing_and_changing_your_mind()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var made = await Make(nora, Form(home.Clock));
        var gone = await nora.Send("DELETE", $"/api/invites/{made.Invite.Id}").Read<InviteLink>();
        Assert.Equal((InviteState.Gone, null), await Open(home.From(), made.Secret) is var o ? (o.State, o.By) : default);
        Assert.Null(await Kept(home, made));
        Assert.Equal("invite", (await Refused(nora.Send("GET", $"/api/invites/{made.Invite.Id}/link"))).Item1);

        Assert.Equal("invite", (await Refused(nora.Send("POST", $"/api/invites/{made.Invite.Id}/undo", new SecretForm("made up")))).Item1);
        await nora.Send("POST", $"/api/invites/{made.Invite.Id}/undo", new SecretForm(gone.Secret)).Read<string>();
        Assert.Equal(InviteState.Open, (await Open(home.From(), made.Secret)).State);
        Assert.Equal(made.Link, (await nora.Send("GET", $"/api/invites/{made.Invite.Id}/link").Read<InviteLink>()).Link);
        Assert.Equal(InviteState.Gone, (await Open(home.From(), "made up")).State);
    }

    [Fact]
    public async Task The_link_can_be_shown_again_by_people_who_may_invite_until_it_is_over()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (forMember, forAdmin) = (await Make(nora, Form(home.Clock, times: 2)), await Make(nora, Form(home.Clock, Role.Admin)));
        var (adam, _) = await home.Join(nora, "Adam", Role.Admin);
        var (lili, _) = await home.Join(nora, "Lili");
        Task<HttpResponseMessage> Show(HttpClient by, InviteLink invite) => by.Send("GET", $"/api/invites/{invite.Invite.Id}/link");

        Assert.Equal(forMember.Link, (await Show(nora, forMember).Read<InviteLink>()).Link);
        Assert.Equal(forMember.Secret, (await Show(adam, forMember).Read<InviteLink>()).Secret);
        Assert.Equal(forAdmin.Secret, (await Show(nora, forAdmin).Read<InviteLink>()).Secret);
        Assert.Equal("not-allowed", (await Refused(Show(adam, forAdmin))).Item1);
        Assert.Equal("not-allowed", (await Refused(Show(lili, forMember))).Item1);
        Assert.Equal("signed-out", (await Refused(Show(home.From(), forMember))).Item1);
        // The list never has it
        Assert.DoesNotContain(forMember.Secret, await (await nora.Send("GET", "/api/invites")).Content.ReadAsStringAsync());

        foreach (var name in new[] { "Bori", "Cili" })
        {
            Assert.NotNull(await Kept(home, forMember));
            await home.From().Send("POST", "/api/invites/join", Joining(forMember.Secret, name)).Read<JoinedView>();
        }

        Assert.Null(await Kept(home, forMember));
        Assert.Equal("invite", (await Refused(Show(nora, forMember))).Item1);

        home.Clock.Now += TimeSpan.FromDays(8);
        Assert.Equal("invite", (await Refused(Show(nora, forAdmin))).Item1);
        await home.App.With(async s => { await new Tidy(s.GetRequiredService<IServiceScopeFactory>(), s.GetRequiredService<Microsoft.Extensions.Logging.ILogger<Tidy>>()).Once(s, default); return 0; });
        Assert.Null(await Kept(home, forAdmin));
    }

    [Fact]
    public async Task An_admin_who_stops_being_one_leaves_no_links_behind()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (adam, person) = await home.Join(nora, "Adam", Role.Admin);
        var made = await Make(adam, Form(home.Clock));
        await nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(Role.Member)).Read<string>();
        Assert.Null(await Kept(home, made));
        Assert.Equal("invite", (await Refused(nora.Send("GET", $"/api/invites/{made.Invite.Id}/link"))).Item1);
        Assert.Equal("invite", (await Refused(nora.Send("POST", $"/api/invites/{made.Invite.Id}/undo", new SecretForm(made.Secret)))).Item1);
    }

    [Fact]
    public async Task What_an_invite_cannot_be()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        Assert.Equal(("role", null), await Refused(nora.Send("POST", "/api/invites", Form(home.Clock, Role.Owner))));
        Assert.Equal(("times", "times"), await Refused(nora.Send("POST", "/api/invites", Form(home.Clock, times: 0))));
        Assert.Equal(("times", "times"), await Refused(nora.Send("POST", "/api/invites", Form(home.Clock, times: 101))));
        Assert.Equal(("ends", "endsAt"), await Refused(nora.Send("POST", "/api/invites", Form(home.Clock, days: 0))));
        Assert.Equal(("ends", "endsAt"), await Refused(nora.Send("POST", "/api/invites", Form(home.Clock, days: 400))));
        Assert.Equal(("limit", "limit"), await Refused(nora.Send("POST", "/api/invites", Form(home.Clock, limit: new(0, LimitPer.Week)))));

        // An admin doesn't make admins, not with somebody else's invite either
        var forAdmin = await Make(nora, Form(home.Clock, Role.Admin));
        var (adam, _) = await home.Join(nora, "Adam", Role.Admin);
        Assert.Equal("not-allowed", (await Refused(adam.Send("POST", "/api/invites", Form(home.Clock, Role.Admin)))).Item1);
        Assert.Equal("not-allowed", (await Refused(adam.Send("GET", $"/api/invites/{forAdmin.Invite.Id}/link"))).Item1);
        Assert.Equal("not-allowed", (await Refused(adam.Send("DELETE", $"/api/invites/{forAdmin.Invite.Id}"))).Item1);
        Assert.False((await adam.Send("GET", "/api/invites").Read<List<InviteView>>()).Single(i => i.Id == forAdmin.Invite.Id).May);
        await Make(adam, Form(home.Clock));
    }

    [Theory]
    [InlineData("", Home.Good, null, "name")]
    [InlineData("nora", Home.Good, null, "name")]
    [InlineData("NÓRA", Home.Good, null, "name")]
    [InlineData("nora@example.com", Home.Good, null, "name")]
    [InlineData("Lili", "short", null, "password")]
    [InlineData("Lili", "password1", null, "password")]
    [InlineData("Lili", "lili likes films", null, "password")]
    [InlineData("Lili", Home.Good, "lili@example", "email")]
    [InlineData("Lili", Home.Good, "NORA@example.com", "email")]
    public async Task What_somebody_who_joins_cannot_choose(string name, string password, string? email, string field)
    {
        await using var home = await Home.Open();
        var made = await Make(await home.Owner(), Form(home.Clock));
        Assert.Equal(field, (await Refused(home.From().Send("POST", "/api/invites/join", Joining(made.Secret, name, password, email)))).Item2);
        Assert.Equal(InviteState.Open, (await Open(home.From(), made.Secret)).State);
    }

    [Fact]
    public async Task By_email_when_movo_can_write()
    {
        await using var home = await Home.Open(null, "--listen", "any");
        var nora = await home.Owner();
        await home.App.With(async s => { await s.GetRequiredService<Settings>().Save(new ServerInfo { Name = "Home", Address = "https://movo.example.com/" }); return 0; });
        var made = await Make(nora, Form(home.Clock));
        Assert.Equal(($"https://movo.example.com/join/{made.Invite.Code}#{made.Secret}", Reach.Anywhere), (made.Link, made.Reach));

        var sent = await nora.Send("POST", $"/api/invites/{made.Invite.Id}/letter", new InviteLetterForm("dora@example.com")).Read<InviteView>();
        Assert.Equal("dora@example.com", sent.SentTo);
        Assert.Equal(new(LetterKind.Invite, "dora@example.com", "dora@example.com", made.Link, "Nóra", made.Invite.EndsAt), Assert.Single(home.Notify.Written));
        Assert.Equal("dora@example.com", (await Open(home.From(), made.Secret)).Email);
        Assert.Equal(("email", "email"), await Refused(nora.Send("POST", $"/api/invites/{made.Invite.Id}/letter", new InviteLetterForm("dora"))));
        home.Notify.HasEmail = false;
        Assert.Equal(("email", "email"), await Refused(nora.Send("POST", $"/api/invites/{made.Invite.Id}/letter", new InviteLetterForm("dora@example.com"))));
    }

    [Theory]
    [InlineData("192.168.1.20:6686", null, "http://192.168.1.20:6686", Reach.Home)]
    [InlineData("movo.local:6686", null, "http://movo.local:6686", Reach.Home)]
    [InlineData("movo.example.com", "https://movo.example.com", "https://movo.example.com", Reach.Anywhere)]
    public async Task A_link_leads_to_where_the_page_is_open(string host, string? origin, string address, Reach reach)
    {
        await using var home = await Home.Open();
        var token = (await home.Owner()).DefaultRequestHeaders.GetValues("Cookie").Single()["movo=".Length..];
        var nora = home.From(host: host, token: token);
        if (origin is not null) nora.DefaultRequestHeaders.Add("Origin", origin);
        var made = await Make(nora, Form(home.Clock));
        Assert.Equal(($"{address}/join/{made.Invite.Code}#{made.Secret}", reach), (made.Link, made.Reach));
        Assert.Equal(new(address, reach), await nora.Send("GET", "/api/account/address").Read<MovoAddress>());
    }

    [Fact]
    public async Task A_link_from_movos_own_computer_says_that_it_works_nowhere_else()
    {
        await using var home = await Home.Open();
        Assert.Equal(Reach.Here, (await Make(await home.Owner(), Form(home.Clock))).Reach);
    }

    [Fact]
    public async Task A_second_Aron_from_Jellyfin_gets_a_name_of_their_own()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await home.Join(nora, "Áron");
        var made = await Make(nora, Form(home.Clock));
        Assert.Equal("Aron (Jellyfin)", (await home.From().Send("POST", "/api/invites/join", new JoinForm(made.Secret, true, "Aron", "right", null)).Read<JoinedView>()).Person.Name);
        Assert.Equal("Aron (Jellyfin)", (await home.From().Send("POST", "/api/session", new SignInForm("Aron", "right")).Read<PersonView>()).Name);
        Assert.Equal("Áron", (await home.From().Send("POST", "/api/session", new SignInForm("Aron", Home.Good)).Read<PersonView>()).Name);
    }

    [Fact]
    public async Task Links_and_sessions_outlive_a_restart_and_stay_used()
    {
        var folder = Directory.CreateTempSubdirectory("movo-people-").FullName;
        try
        {
            string invite, used, reset, session;
            await using (var before = await Home.Open(null, "--data", folder))
            {
                var nora = await before.Owner();
                session = nora.DefaultRequestHeaders.GetValues("Cookie").Single()["movo=".Length..];
                (invite, used) = ((await Make(nora, Form(before.Clock, times: 2))).Secret, (await Make(nora, Form(before.Clock))).Secret);
                await before.From().Send("POST", "/api/invites/join", Joining(invite, "Lili")).Read<JoinedView>();
                var dora = (await before.From().Send("POST", "/api/invites/join", Joining(used, "Dora")).Read<JoinedView>()).Person;
                reset = (await nora.Send("POST", $"/api/people/{dora.Id}/password").Read<PasswordLink>()).Link.Split('#')[1];
            }

            await using var after = await Home.Open(null, "--data", folder);
            Assert.Equal(3, (await after.From(token: session).Send("GET", "/api/people").Read<List<PersonView>>()).Count);
            Assert.Equal(InviteState.Used, (await Open(after.From(), used)).State);
            await after.From().Send("POST", "/api/invites/join", Joining(invite, "Adam")).Read<JoinedView>();
            Assert.Equal("invite", (await Refused(after.From().Send("POST", "/api/invites/join", Joining(invite, "Bori")))).Item1);
            Assert.Equal("Dora", (await after.From().Send("POST", "/api/password", new NewPasswordForm(reset, "seven wild geese")).Read<NewPasswordDone>()).Person.Name);
        }
        finally { Directory.Delete(folder, true); }
    }
}
