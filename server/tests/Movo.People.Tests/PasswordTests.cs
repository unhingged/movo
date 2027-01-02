using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;
using Movo.People;

namespace Movo.Tests;

public class PasswordTests
{
    const string New = "seven wild geese";

    static Task<string> Forgot(HttpClient at, string name) => at.Send("POST", "/api/password/forgot", new ForgotForm(name)).Read<string>();
    static Task<PasswordLinkOffer> Open(HttpClient at, string secret) => at.Send("POST", "/api/password/open", new SecretForm(secret)).Read<PasswordLinkOffer>();
    static Task<HttpResponseMessage> Code(HttpClient at, string? name, string code) => at.Send("POST", "/api/password/code", new PasswordCodeForm(name, code));
    static async Task<string> Refused(HttpClient at, string? name, string code) => (await Code(at, name, code).Problem()).Code;
    static Task<HttpResponseMessage> Choose(HttpClient at, string secret, string password = New) => at.Send("POST", "/api/password", new NewPasswordForm(secret, password));
    static Task<HttpResponseMessage> SignIn(HttpClient at, string name, string password) => at.Send("POST", "/api/session", new SignInForm(name, password));
    static Task<PasswordLink> Make(HttpClient by, string id) => by.Send("POST", $"/api/people/{id}/password").Read<PasswordLink>();
    static string Secret(string link) => link.Split("/new-password#")[1];
    /// <summary>Six digits that aren't this code.</summary>
    static string Not(string code, int n = 1) => ((int.Parse(code) + n) % 1_000_000).ToString("D6");

    /// <summary>Asks for a new password and waits for the letter.</summary>
    static async Task<Letter> Letter(Home home, string name)
    {
        var before = home.Notify.Written.Count;
        await Forgot(home.From(), name);
        await Home.Until(() => home.Notify.Written.Count > before);
        return home.Notify.Written.Last();
    }

    [Fact]
    public async Task The_code_from_the_email_chooses_a_new_password_once()
    {
        await using var home = await Home.Open();
        var (lili, _) = await home.Join(await home.Owner(), "Lili", email: "lili@example.com");
        var letter = await Letter(home, "lili");
        Assert.Equal((LetterKind.NewPassword, "lili@example.com", "Lili", home.Clock.Now.AddMinutes(30)), (letter.Kind, letter.Email, letter.Name, letter.EndsAt!.Value));
        Assert.Matches("^[0-9]{6}$", letter.Code);

        var phone = home.From();
        var ticket = (await Code(phone, "Lili", $"{letter.Code![..3]} {letter.Code[3..]}").Read<PasswordTicket>()).Secret;
        Assert.Equal(new(PasswordLinkState.Open, "Lili"), await Open(phone, ticket));
        Assert.Equal(("short", "password"), await Choose(phone, ticket, "short").Problem() is var p ? (p.Code, p.Field) : default);
        var done = await (await Home.SignedIn(phone, Choose(phone, ticket))).Content.ReadAsStringAsync();
        Assert.Contains("\"signedOut\":1", done);
        Assert.Equal("Lili", (await phone.Send("GET", "/api/me").Read<Me>()).Person!.Name);
        Assert.Equal("signed-out", (await lili.Send("GET", "/api/account").Problem()).Code);
        Assert.Equal("wrong", (await SignIn(home.From(), "Lili", Home.Good).Problem()).Code);
        Assert.True((await SignIn(home.From(), "Lili", New)).IsSuccessStatusCode);

        // Neither the code, nor the link next to it, nor what the code gave works again
        Assert.Equal("used", await Refused(home.From(), "Lili", letter.Code));
        foreach (var secret in new[] { Secret(letter.Link), ticket })
        {
            Assert.Equal(new(PasswordLinkState.Used, null), await Open(home.From(), secret));
            Assert.Equal("link", (await Choose(home.From(), secret, "another good one").Problem()).Code);
        }

        await Home.Until(() => home.Notify.Written.Count == 2);
        Assert.Equal((LetterKind.PasswordChanged, null), (home.Notify.Written.Last().Kind, home.Notify.Written.Last().Code));
        Assert.EndsWith("/forgot", home.Notify.Written.Last().Link);
    }

    [Fact]
    public async Task The_button_in_the_email_does_the_same_and_ends_the_code()
    {
        await using var home = await Home.Open();
        await home.Join(await home.Owner(), "Lili", email: "lili@example.com");
        var letter = await Letter(home, "Lili");
        Assert.True((await Choose(home.From(), Secret(letter.Link))).IsSuccessStatusCode);
        Assert.Equal("used", await Refused(home.From(), "Lili", letter.Code!));
    }

    [Fact]
    public async Task After_five_wrong_codes_the_right_one_is_worth_nothing()
    {
        await using var home = await Home.Open();
        await home.Join(await home.Owner(), "Lili", email: "lili@example.com");
        var letter = await Letter(home, "Lili");
        // From five places, and with both her name and her address: it is still one code
        for (var i = 1; i <= 4; i++) Assert.Equal("wrong", await Refused(home.From($"203.0.113.{i}"), i % 2 == 0 ? "lili@example.com" : "Lili", Not(letter.Code!, i)));
        Assert.Equal("wrong", await Refused(home.From("203.0.113.5"), "Lili", Not(letter.Code!, 5)));
        Assert.Equal("many", await Refused(home.From("203.0.113.6"), "Lili", letter.Code!));
        Assert.Equal("wrong", (await SignIn(home.From(), "Lili", New).Problem()).Code);

        // Another email brings another code, and five new tries
        var next = await Letter(home, "Lili");
        Assert.Equal("used", await Refused(home.From(), "Lili", letter.Code!));
        Assert.NotEmpty((await Code(home.From(), "Lili", next.Code!).Read<PasswordTicket>()).Secret);
    }

    [Fact]
    public async Task A_hundred_guesses_at_the_same_moment_are_still_only_five()
    {
        await using var home = await Home.Open();
        var (_, lili) = await home.Join(await home.Owner(), "Lili", email: "lili@example.com");
        var letter = await Letter(home, "Lili");
        var answers = await Task.WhenAll(Enumerable.Range(1, 100).Select(i => Task.Run(() => Refused(home.From($"203.0.{i}.9"), "Lili", Not(letter.Code!, i)))));
        Assert.All(answers, a => Assert.Contains(a, new[] { "wrong", "many" }));
        Assert.Equal(5, await home.App.With(s => s.GetRequiredService<Db>().Set<PasswordReset>().Where(r => r.PersonId == lili.Id).Select(r => r.Wrong).SingleAsync()));
    }

    [Fact]
    public async Task A_code_lasts_thirty_minutes_and_a_newer_one_ends_it()
    {
        await using var home = await Home.Open();
        await home.Join(await home.Owner(), "Lili", email: "lili@example.com");
        var one = await Letter(home, "Lili");
        var two = await Letter(home, "Lili");
        Assert.Equal("used", await Refused(home.From(), "Lili", one.Code!));
        Assert.Equal(PasswordLinkState.Used, (await Open(home.From(), Secret(one.Link))).State);

        var ticket = (await Code(home.From(), "Lili", two.Code!).Read<PasswordTicket>()).Secret;
        home.Clock.Now += TimeSpan.FromMinutes(31);
        Assert.Equal("late", await Refused(home.From(), "Lili", two.Code!));
        // The page the code opened doesn't outlive it either
        foreach (var secret in new[] { Secret(two.Link), ticket })
        {
            Assert.Equal(PasswordLinkState.Ended, (await Open(home.From(), secret)).State);
            Assert.Equal("link", (await Choose(home.From(), secret).Problem()).Code);
        }

        Assert.Equal(PasswordLinkState.Gone, (await Open(home.From(), "made up")).State);
    }

    [Fact]
    public async Task Somebody_elses_code_opens_nothing_under_your_name()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, lili) = await home.Join(nora, "Lili", email: "lili@example.com");
        await home.Join(nora, "Eve", email: "eve@example.com");
        var eves = await Letter(home, "Eve");
        await Letter(home, "Lili");
        Assert.Equal("wrong", await Refused(home.From(), "Lili", eves.Code!));
        Assert.Equal("wrong", await Refused(home.From(), "Nora", eves.Code!));
        var ticket = (await Code(home.From(), "Eve", eves.Code!).Read<PasswordTicket>()).Secret;
        Assert.Equal("Eve", (await Open(home.From(), ticket)).Name);
        Assert.Equal(1, await home.App.With(s => s.GetRequiredService<Db>().Set<PasswordReset>().Where(r => r.PersonId == lili.Id).Select(r => r.Wrong).SingleAsync()));
    }

    [Fact]
    public async Task Every_answer_is_the_same_for_a_name_nobody_has()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await home.Join(nora, "Lili");
        async Task<List<string>> Walk(string name, string from)
        {
            var (at, seen) = (home.From(from), new List<string>());
            async Task Say(Task<HttpResponseMessage> sent)
            {
                var answer = await sent;
                seen.Add($"{(int)answer.StatusCode} {await answer.Content.ReadAsStringAsync()}");
            }

            await Say(at.Send("POST", "/api/password/forgot", new ForgotForm(name)));
            for (var i = 0; i < 6; i++) await Say(Code(at, name, $"00000{i}"));
            await Say(at.Send("POST", "/api/password/forgot", new ForgotForm(name)));
            await Say(Code(at, name, "000009"));
            return seen;
        }

        // Somebody with an address, a name nobody has, an address nobody has, and somebody without an address
        var walks = new List<List<string>>();
        foreach (var (name, i) in new[] { "nora", "nobody", "nobody@example.com", "Lili" }.Select((n, i) => (n, i))) walks.Add(await Walk(name, $"203.0.113.{i}"));
        Assert.All(walks, w => Assert.Equal(walks[0], w));
        Assert.Contains("many", walks[0][5]);
        Assert.Equal((8, 28), (home.Clock.Waited.Count(w => w == TimeSpan.FromMilliseconds(500)), home.Clock.Waited.Count(w => w == TimeSpan.FromMilliseconds(300))));
        await Home.Until(() => home.Notify.Written.Count == 2);
        Assert.All(home.Notify.Written, l => Assert.Equal("nora@example.com", l.Email));
    }

    [Fact]
    public async Task Without_a_name_five_wrong_codes_stop_that_address()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, lili) = await home.Join(nora, "Lili");
        var made = await Make(nora, lili.Id);
        var eve = home.From("203.0.113.1");
        for (var i = 1; i <= 4; i++) Assert.Equal("wrong", await Refused(eve, null, Not(made.Code, i)));
        Assert.Equal("many", await Refused(eve, null, Not(made.Code, 5)));
        Assert.Equal("many", await Refused(eve, null, made.Code));
        // Lili sits somewhere else, so she still gets in
        Assert.NotEmpty((await Code(home.From(), null, made.Code).Read<PasswordTicket>()).Secret);

        // Many addresses together stop as well
        for (var i = 0; i < 25; i++) Assert.Equal("wrong", await Refused(home.From($"198.51.100.{i}"), null, Not(made.Code, i + 6)));
        Assert.Equal("wait", await Refused(home.From("198.51.100.99"), null, made.Code));
        Assert.NotEmpty((await Code(home.From("198.51.100.99"), "Lili", made.Code).Read<PasswordTicket>()).Secret);
    }

    [Fact]
    public async Task A_code_from_an_email_needs_the_name_it_was_asked_for_with()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, lili) = await home.Join(nora, "Lili", email: "lili@example.com");
        var letter = await Letter(home, "Lili");
        // Not even that these digits are somebody's
        Assert.Equal("wrong", await Refused(home.From(), null, letter.Code!));
        Assert.NotEmpty((await Code(home.From(), "Lili", letter.Code!).Read<PasswordTicket>()).Secret);

        // Handed over, it works both ways, also when it went by email in the end
        var made = await Make(nora, lili.Id);
        await nora.Send("POST", $"/api/people/{lili.Id}/password/letter", new PasswordLetterForm(Secret(made.Link), made.Code)).Read<string>();
        foreach (var name in new[] { null, "Lili" }) Assert.NotEmpty((await Code(home.From(), name, made.Code).Read<PasswordTicket>()).Secret);
    }

    [Fact]
    public async Task A_hundred_guesses_without_a_name_at_the_same_moment_are_thirty()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, lili) = await home.Join(nora, "Lili");
        var made = await Make(nora, lili.Id);
        var answers = await Task.WhenAll(Enumerable.Range(1, 100).Select(i => Task.Run(() => Refused(home.From($"203.0.{i}.9"), null, Not(made.Code, i)))));
        Assert.Equal((30, 70), (answers.Count(a => a == "wrong"), answers.Count(a => a == "wait")));
    }

    [Fact]
    public async Task Only_a_code_that_opens_gives_its_try_back()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, lili) = await home.Join(nora, "Lili");
        var (old, now) = (await Make(nora, lili.Id), await Make(nora, lili.Id));
        var eve = home.From("203.0.113.1");
        for (var i = 0; i < 9; i++) Assert.NotEmpty((await Code(eve, null, now.Code).Read<PasswordTicket>()).Secret);
        for (var i = 0; i < 5; i++) Assert.Equal("used", await Refused(eve, null, old.Code));
        Assert.Equal("many", await Refused(eve, null, now.Code));
        for (var i = 0; i < 25; i++) Assert.Equal("used", await Refused(home.From($"198.51.100.{i}"), null, old.Code));
        Assert.Equal("wait", await Refused(home.From(), null, now.Code));
    }

    [Fact]
    public async Task After_fifteen_wrong_codes_in_a_day_only_the_button_works_and_a_restart_forgets_nothing()
    {
        var folder = Directory.CreateTempSubdirectory("movo-people-").FullName;
        try
        {
            Letter letter;
            var clock = new Clock();
            void Same(Microsoft.Extensions.DependencyInjection.IServiceCollection s) => s.AddSingleton<TimeProvider>(clock);
            await using (var before = await Home.Open(Same, "--data", folder))
            {
                await before.Join(await before.Owner(), "Lili", email: "lili@example.com");
                letter = await Letter(before, "Lili");
                for (var i = 1; i <= 3; i++) Assert.Equal("wrong", await Refused(before.From(), "Lili", Not(letter.Code!, i)));
            }

            // Three before it and two after it are five
            await using (var after = await Home.Open(Same, "--data", folder))
            {
                for (var i = 4; i <= 5; i++) Assert.Equal("wrong", await Refused(after.From(), "Lili", Not(letter.Code!, i)));
                Assert.Equal("many", await Refused(after.From(), "Lili", letter.Code!));
                Assert.NotEmpty((await Open(after.From(), Secret(letter.Link))).Name!);
                for (var round = 0; round < 2; round++)
                {
                    clock.Now += TimeSpan.FromMinutes(16);
                    letter = await Letter(after, "Lili");
                    for (var i = 1; i <= 5; i++) await Refused(after.From(), "Lili", Not(letter.Code!, i));
                }
            }

            await using var later = await Home.Open(Same, "--data", folder);
            clock.Now += TimeSpan.FromMinutes(16);
            letter = await Letter(later, "Lili");
            // The page hears nothing special: it is what somebody hears who typed it wrong
            Assert.Equal("wrong", await Refused(later.From(), "Lili", letter.Code!));
            Assert.Equal(PasswordLinkState.Open, (await Open(later.From(), Secret(letter.Link))).State);
            // The owner's code still helps
            var owner = later.From();
            await Home.SignedIn(owner, SignIn(owner, "Nora", Home.Good));
            var lili = (await owner.Send("GET", "/api/people").Read<List<PersonView>>()).Single(p => p.Name == "Lili");
            Assert.NotEmpty((await Code(later.From(), "Lili", (await Make(owner, lili.Id)).Code).Read<PasswordTicket>()).Secret);

            clock.Now += TimeSpan.FromHours(25);
            letter = await Letter(later, "Lili");
            Assert.NotEmpty((await Code(later.From(), "Lili", letter.Code!).Read<PasswordTicket>()).Secret);
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public async Task Neither_code_nor_link_is_in_the_database()
    {
        await using var home = await Home.Open();
        await home.Join(await home.Owner(), "Lili", email: "lili@example.com");
        var letter = await Letter(home, "Lili");
        var row = await home.App.With(s => s.GetRequiredService<Db>().Set<PasswordReset>().SingleAsync());
        Assert.Equal(Ids.Hash(Secret(letter.Link)), row.SecretHash);
        // A plain hash of six digits would be as good as the digits
        Assert.DoesNotContain(Enumerable.Range(0, 1_000_000), n => Ids.Hash(n.ToString("D6")) == row.CodeHash);
        var key = await home.App.With(async s => (await s.GetRequiredService<Settings>().Get<CodeKey>()).Locked);
        Assert.NotEqual(Ids.Hash($"{key} {letter.Code}"), row.CodeHash);
    }

    [Fact]
    public async Task A_letter_never_leads_to_an_address_a_stranger_typed()
    {
        await using var home = await Home.Open();
        await home.Owner();
        var eve = home.From(host: "evil.example.com");
        eve.DefaultRequestHeaders.Add("Origin", "https://evil.example.com");
        await Forgot(eve, "Nora");
        await Home.Until(() => home.Notify.Written.Count == 1);
        Assert.StartsWith("http://localhost:6686/new-password#", home.Notify.Written.Single().Link);
    }

    [Fact]
    public async Task Nobodys_inbox_is_flooded()
    {
        await using var home = await Home.Open();
        await home.Owner();
        for (var i = 0; i < 9; i++) await Forgot(home.From($"203.0.113.{i}"), "Nora");
        await Home.Until(() => home.Notify.Written.Count == 3);
        await Task.Delay(100);
        Assert.Equal(3, home.Notify.Written.Count);
        for (var i = 0; i < 10; i++) await Forgot(home.From(), $"Name {i}");
        Assert.Equal("wait", (await home.From().Send("POST", "/api/password/forgot", new ForgotForm("Nora")).Problem()).Code);

        // Somebody who goes on all day gets ten codes to guess at, not three every quarter of an hour
        for (var i = 0; i < 20; i++)
        {
            home.Clock.Now += TimeSpan.FromMinutes(16);
            await Forgot(home.From(), "Nora");
        }

        await Home.Until(() => home.Notify.Written.Count >= 10);
        await Task.Delay(100);
        Assert.Equal(10, home.Notify.Written.Count);
    }

    [Fact]
    public async Task A_link_by_hand_has_a_code_and_can_go_by_email()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, lili) = await home.Join(nora, "Lili");
        var (_, dora) = await home.Join(nora, "Dora", email: "dora@example.com");
        Assert.Null((await Make(nora, lili.Id)).Email);
        var made = await Make(nora, dora.Id);
        Assert.Equal((home.Clock.Now.AddMinutes(30), "dora@example.com"), (made.EndsAt, made.Email));

        Task<HttpResponseMessage> Mail(string id, string secret, string code) => nora.Send("POST", $"/api/people/{id}/password/letter", new PasswordLetterForm(secret, code));
        await Mail(dora.Id, Secret(made.Link), made.Code).Read<string>();
        Assert.Equal(new(LetterKind.NewPassword, "dora@example.com", "Dora", made.Link, EndsAt: made.EndsAt, Code: made.Code), Assert.Single(home.Notify.Written));
        // movo writes only what it made for this person itself
        Assert.Equal("link", (await Mail(dora.Id, Secret(made.Link), Not(made.Code)).Problem()).Code);
        Assert.Equal("link", (await Mail(dora.Id, "made up", made.Code).Problem()).Code);
        Assert.Equal("email", (await Mail(lili.Id, Secret(made.Link), made.Code).Problem()).Code);
        home.Notify.HasEmail = false;
        Assert.Equal("email", (await Mail(dora.Id, Secret(made.Link), made.Code).Problem()).Code);
        Assert.Equal("email", (await home.From().Send("POST", "/api/password/forgot", new ForgotForm("Dora")).Problem()).Code);
        Assert.Single(home.Notify.Written);

        var invite = await nora.Send("POST", "/api/invites", new InviteForm(Role.Member, null, false, 1, home.Clock.Now.AddDays(1))).Read<InviteLink>();
        var aron = (await home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, true, "Aron", "right", null)).Read<JoinedView>()).Person;
        Assert.Equal("jellyfin", (await nora.Send("POST", $"/api/people/{aron.Id}/password").Problem()).Code);
    }

    [Fact]
    public async Task On_a_day_without_emails_left_nobody_learns_who_has_an_account()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, dora) = await home.Join(nora, "Dora", email: "dora@example.com");
        home.Notify.IsFull = true;
        // Email is set up, so the page asks for a name as on any other day, and says the same whoever it is
        Assert.True((await home.From().Send("GET", "/api/session").Read<DoorView>()).Email);
        foreach (var name in new[] { "Dora", "dora@example.com", "Nobody" }) Assert.True((await home.From().Send("POST", "/api/password/forgot", new ForgotForm(name))).IsSuccessStatusCode);
        Assert.Empty(home.Notify.Helped);

        // Whoever runs movo makes a link, and Notify stops asking for one
        Assert.Null((await Make(nora, dora.Id)).Email);
        Assert.Equal([dora.Id], home.Notify.Helped);
    }

    [Fact]
    public async Task Ten_presses_on_one_link_change_the_password_once()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (_, lili) = await home.Join(nora, "Lili");
        var link = await Make(nora, lili.Id);
        var answers = await Task.WhenAll(Enumerable.Range(0, 10).Select(i => Task.Run(() => Choose(home.From(), Secret(link.Link), $"good choice {i}"))));
        Assert.Single(answers, a => a.IsSuccessStatusCode);
    }

    [Fact]
    public async Task An_owner_who_is_locked_out_gets_a_link_and_a_code_at_movos_computer()
    {
        await using var home = await Home.Open();
        Task<(string Link, string Code)> Key() => home.App.With(s => s.GetRequiredService<IPeople>().OwnerKey("http://localhost:6686/"));
        await Assert.ThrowsAsync<Problem>(Key);
        await home.Owner();
        home.Notify.HasEmail = false;
        // No address does this, so only somebody who can start a program there gets one
        Assert.False((await home.From("here").Send("POST", "/api/password/owner")).IsSuccessStatusCode);

        var one = await home.App.With(s => s.GetRequiredService<IPeople>().OwnerLink("http://localhost:6686"));
        Assert.StartsWith("http://localhost:6686/new-password#", one);
        var (link, code) = await Key();
        Assert.StartsWith("http://localhost:6686/new-password#", link);
        Assert.Equal(PasswordLinkState.Used, (await Open(home.From(), Secret(one))).State);
        Assert.Equal("Nóra", (await Open(home.From(), Secret(link))).Name);
        // Nine characters are enough for a member, not for the owner
        Assert.Equal("short", (await Choose(home.From(), Secret(link), "nine long").Problem()).Code);
        var ticket = (await Code(home.From(), null, code).Read<PasswordTicket>()).Secret;
        Assert.True((await Choose(home.From(), ticket)).IsSuccessStatusCode);
        Assert.Equal(PasswordLinkState.Used, (await Open(home.From(), Secret(link))).State);
        Assert.True((await SignIn(home.From(), "Nora", New)).IsSuccessStatusCode);
    }

    sealed class SlowBackups : IBackups
    {
        public ConcurrentQueue<(string, string)> Heard { get; } = new();
        /// <summary>One more of them gets done.</summary>
        public SemaphoreSlim Done { get; } = new(0);
        public Task Make(string why, CancellationToken cancel = default) => Task.CompletedTask;

        public async Task OwnerSaid(string personId, string password, CancellationToken cancel = default)
        {
            await Done.WaitAsync(cancel);
            Heard.Enqueue((personId, password));
        }
    }

    [Fact]
    public async Task The_backups_hear_the_owners_password_and_nobody_waits_for_them()
    {
        var backups = new SlowBackups();
        await using var home = await Home.Open(s => s.AddSingleton<IBackups>(backups));
        var nora = await home.Owner();
        var id = (await nora.Send("GET", "/api/me").Read<Me>()).Person!.Id;
        await home.Join(nora, "Lili");
        await SignIn(home.From(), "Lili", Home.Good);
        await SignIn(home.From(), "Nora", "not hers at all");
        backups.Done.Release();
        await Home.Until(() => backups.Heard.Count == 1);

        Assert.True((await SignIn(home.From(), "Nora", Home.Good).WaitAsync(TimeSpan.FromSeconds(60))).IsSuccessStatusCode);
        Assert.Single(backups.Heard);
        backups.Done.Release();
        await Home.Until(() => backups.Heard.Count == 2);
        await nora.Send("PUT", "/api/account/password", new PasswordForm(Home.Good, New)).Read<string>().WaitAsync(TimeSpan.FromSeconds(60));
        Assert.Equal(2, backups.Heard.Count);
        backups.Done.Release();
        await Home.Until(() => backups.Heard.Count == 3);
        Assert.Equal([(id, Home.Good), (id, Home.Good), (id, New)], backups.Heard);
    }

    [Fact]
    public async Task Changing_it_yourself_takes_the_old_one()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var other = home.From();
        await Home.SignedIn(other, SignIn(other, "Nora", Home.Good));
        Assert.Equal(("wrong", "current"), await nora.Send("PUT", "/api/account/password", new PasswordForm("nope", New)).Problem() is var p ? (p.Code, p.Field) : default);
        await nora.Send("PUT", "/api/account/password", new PasswordForm(Home.Good, New)).Read<string>();
        Assert.Single((await nora.Send("GET", "/api/account").Read<AccountView>()).Devices);
        Assert.Equal("signed-out", (await other.Send("GET", "/api/account").Problem()).Code);
        await Home.Until(() => home.Notify.Written.Count == 1);
        Assert.Equal(LetterKind.PasswordChanged, home.Notify.Written.Single().Kind);
    }
}

public class AccountTests
{
    [Fact]
    public async Task Name_and_address_stay_everybodys_own()
    {
        await using var home = await Home.Open();
        var (lili, _) = await home.Join(await home.Owner(), "Lili");
        await lili.Send("PUT", "/api/account", new AccountForm("Lilla", "lilla@example.com")).Read<string>();
        Assert.Equal(("Lilla", "lilla@example.com"), (await lili.Send("GET", "/api/me").Read<Me>()).Person is var p ? (p!.Name, p.Email) : default);
        await lili.Send("PUT", "/api/account", new AccountForm("lilla", null)).Read<string>();
        // A page that only asks for the email leaves the name alone. An empty one is still no name
        await lili.Send("PUT", "/api/account", new AccountForm(null, "lilla@example.com")).Read<string>();
        Assert.Equal(("lilla", "lilla@example.com"), (await lili.Send("GET", "/api/account").Read<AccountView>()).Person is var kept ? (kept.Name, kept.Email) : default);
        Assert.Equal("name", (await lili.Send("PUT", "/api/account", new AccountForm("", null)).Problem()).Field);
        await lili.Send("PUT", "/api/account", new AccountForm(null, null)).Read<string>();
        Assert.Equal("name", (await lili.Send("PUT", "/api/account", new AccountForm("Nora", null)).Problem()).Field);
        Assert.Equal("email", (await lili.Send("PUT", "/api/account", new AccountForm("Lilla", "nora@example.com")).Problem()).Field);
    }

    [Fact]
    public async Task Signing_out_another_device_of_yours_and_nobody_elses()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (lili, _) = await home.Join(nora, "Lili");
        var norasDevice = (await nora.Send("GET", "/api/account").Read<AccountView>()).Devices.Single().Id;
        await lili.Send("DELETE", $"/api/account/devices/{norasDevice}").Read<string>();
        await nora.Send("GET", "/api/account").Read<AccountView>();

        var tablet = home.From();
        await Home.SignedIn(tablet, tablet.Send("POST", "/api/session", new SignInForm("Lili", Home.Good)));
        var devices = (await lili.Send("GET", "/api/account").Read<AccountView>()).Devices;
        Assert.True(devices[0].Here);
        await lili.Send("DELETE", $"/api/account/devices/{devices.Single(d => !d.Here).Id}").Read<string>();
        Assert.Equal("signed-out", (await tablet.Send("GET", "/api/account").Problem()).Code);
    }

    [Fact]
    public async Task Undo_lets_a_device_in_again_and_only_for_a_moment()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (lili, person) = await home.Join(nora, "Lili");
        var tablet = home.From();
        await Home.SignedIn(tablet, tablet.Send("POST", "/api/session", new SignInForm("Lili", Home.Good)));
        var id = (await lili.Send("GET", "/api/account").Read<AccountView>()).Devices.Single(d => !d.Here).Id;
        Task Out() => lili.Send("DELETE", $"/api/account/devices/{id}").Read<string>();
        async Task<string> In(HttpClient by, string path) => (await by.Send("POST", path)) is { IsSuccessStatusCode: true } ? "in" : "out";
        async Task<bool> Works() => (await tablet.Send("GET", "/api/account")).IsSuccessStatusCode;

        await Out();
        Assert.False(await Works());
        // Nobody else's undo, not even the owner's under their own account
        Assert.Equal("out", await In(nora, $"/api/account/devices/{id}/undo"));
        Assert.False(await Works());

        await Home.SignedIn(tablet, tablet.Send("POST", "/api/session", new SignInForm("Lili", Home.Good)));
        id = (await lili.Send("GET", "/api/account").Read<AccountView>()).Devices.Single(d => !d.Here).Id;
        await Out();
        Assert.Equal("in", await In(lili, $"/api/account/devices/{id}/undo"));
        Assert.True(await Works());
        Assert.Equal("out", await In(lili, $"/api/account/devices/{id}/undo"));

        await nora.Send("DELETE", $"/api/people/{person.Id}/devices/{id}").Read<string>();
        Assert.False(await Works());
        Assert.Equal("in", await In(nora, $"/api/people/{person.Id}/devices/{id}/undo"));
        Assert.True(await Works());

        await Out();
        home.Clock.Now += TimeSpan.FromMinutes(3);
        Assert.Equal("out", await In(lili, $"/api/account/devices/{id}/undo"));
    }

    [Fact]
    public async Task Undo_never_brings_back_a_device_from_before_a_new_password()
    {
        await using var home = await Home.Open();
        var (lili, _) = await home.Join(await home.Owner(), "Lili");
        var thief = home.From();
        await Home.SignedIn(thief, thief.Send("POST", "/api/session", new SignInForm("Lili", Home.Good)));
        var id = (await lili.Send("GET", "/api/account").Read<AccountView>()).Devices.Single(d => !d.Here).Id;
        await lili.Send("DELETE", $"/api/account/devices/{id}").Read<string>();
        await lili.Send("PUT", "/api/account/password", new PasswordForm(Home.Good, "seven wild geese")).Read<string>();
        Assert.Equal("late", (await lili.Send("POST", $"/api/account/devices/{id}/undo").Problem()).Code);
        Assert.Equal("signed-out", (await thief.Send("GET", "/api/account").Problem()).Code);
    }

    [Fact]
    public async Task Deleting_your_own_account_unless_movo_would_be_left_without_an_owner()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        await nora.Send("POST", "/api/setup/done").Read<string>();
        var (lili, _) = await home.Join(nora, "Lili");
        Assert.False((await nora.Send("GET", "/api/account").Read<AccountView>()).MayLeave);
        Assert.Equal("owner", (await nora.Send("DELETE", "/api/account").Problem()).Code);
        Assert.True((await lili.Send("GET", "/api/account").Read<AccountView>()).MayLeave);
        await lili.Send("DELETE", "/api/account").Read<string>();
        Assert.Equal("signed-out", (await lili.Send("GET", "/api/account").Problem()).Code);

        // The last one in the house may go. Then movo is new again, and a stranger still needs the code
        Assert.True((await nora.Send("GET", "/api/account").Read<AccountView>()).MayLeave);
        await nora.Send("DELETE", "/api/account").Read<string>();
        Assert.False((await home.From().Send("GET", "/api/me").Read<Me>()).SetupDone);
        Assert.Equal((false, true), await home.From().Send("GET", "/api/setup").Read<SetupView>() is var s ? (s.HasOwner, s.NeedsCode) : default);
        await home.Owner();
    }
}
