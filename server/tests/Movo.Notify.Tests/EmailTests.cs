using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

public class EmailTests
{
    static Task<EmailView> Email(HttpClient who) => who.Send("GET", "/api/email").Read<EmailView>();
    static Letter Reset(string to = "lili@example.com") => new(LetterKind.NewPassword, to, "Lili", "http://movo.home/new-password/abc");

    [Fact]
    public async Task Setting_it_up_step_by_step()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal((EmailState.Off, null), ((await Email(nora)).State, (await Email(nora)).Draft));
        Assert.False(await home.App.With(s => s.GetRequiredService<INotify>().CanWrite()));
        Assert.Equal("domain", (await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, "https://example.com", null, null)).Problem()).Field);
        Assert.Equal("own-address", (await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, "resend.dev", null, null)).Problem()).Code);

        var draft = (await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(EmailStep.Domain, "Movo.Example.com", null, null)).Read<EmailView>()).Draft!;
        Assert.Equal(("movo.example.com", false), (draft.Domain, draft.Key is not null));
        Assert.Equal("key", (await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, null, "sk_123456", null)).Problem()).Field);
        Assert.Equal("draft", (await nora.Send("POST", "/api/email/test", new SendTest("nora@example.com")).Problem()).Code);
        Assert.Equal("from", (await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, null, null, "mo vo")).Problem()).Field);
        await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(EmailStep.Key, null, "re_good12345678", "movo")).Read<EmailView>();
        Assert.Equal("to", (await nora.Send("POST", "/api/email/test", new SendTest("nora")).Problem()).Field);
        Assert.Equal(HttpStatusCode.NoContent, (await nora.Send("POST", "/api/email/test", new SendTest("nora@example.com"))).StatusCode);
        Assert.Equal("movo <movo@movo.example.com>", Assert.Single(home.Resend.Inbox).From);
        // Nothing is on before the person says that it arrived
        Assert.Equal(EmailState.Off, (await Email(nora)).State);
        var on = await nora.Send("POST", "/api/email/on").Read<EmailView>();
        Assert.Equal((EmailState.Works, "movo@movo.example.com", "re_••••••••5678", 1, 100, 10, null), (on.State, on.From, on.Key, on.SentToday, on.DayLimit, on.Kept, on.Draft));
        Assert.DoesNotContain("good1234", await nora.Send("GET", "/api/email").Read<string>());
        Assert.DoesNotContain("good1234", await home.App.With(async s => string.Concat(await s.GetRequiredService<Db>().Settings.Select(x => x.Json).ToListAsync())));

        await nora.Send("DELETE", "/api/email").Read<EmailView>();
        Assert.Equal("email-off", (await Assert.ThrowsAsync<Problem>(() => home.Do(n => n.Write(Reset())))).Code);
    }

    [Theory]
    [InlineData("re_wrong123456", "movo.example.com", "key")]
    [InlineData("re_good12345678", "late.example.com", "records")]
    [InlineData("re_full12345678", "movo.example.com", "full")]
    [InlineData("re_slow12345678", "movo.example.com", "offline")]
    public async Task What_Resend_refuses_has_a_plain_reason(string key, string domain, string code)
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, domain, null, null)).Read<EmailView>();
        await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, null, key, "movo")).Read<EmailView>();
        var problem = await nora.Send("POST", "/api/email/test", new SendTest("nora@example.com")).Problem();
        Assert.Equal(code, problem.Code);
        Assert.DoesNotContain("re_", problem.Message.Replace("re_.", ""));
        Assert.Empty(home.Resend.Inbox);
    }

    [Fact]
    public async Task Only_people_who_run_movo_may_touch_it()
    {
        await using var home = await Home.Start();
        var (lili, adam) = (await home.App.SignIn("Lili"), await home.App.SignIn("Adam", Role.Admin));
        foreach (var (method, path) in new[] { ("GET", "/api/email"), ("GET", "/api/email/sent"), ("DELETE", "/api/email"), ("GET", "/api/notify"), ("DELETE", "/api/notify/ntfy"), ("GET", "/api/health"), ("GET", "/api/server"), ("DELETE", "/api/server/outside"), ("GET", "/api/backup") })
            Assert.Equal("not-allowed", (await lili.Send(method, path).Problem()).Code);
        await adam.Send("GET", "/api/email").Read<EmailView>();
        await adam.Send("GET", "/api/server").Read<ServerView>();
        Assert.Equal("not-allowed", (await adam.Send("DELETE", "/api/server/outside").Problem()).Code);
        // An admin sees which backups there are, and can do nothing with them
        await adam.Send("GET", "/api/backup").Read<BackupsView>();
        foreach (var (method, path) in new[] { ("POST", "/api/backup"), ("PUT", "/api/backup/every"), ("POST", "/api/backup/x.movo/restore"), ("GET", "/api/backup/x.movo/file") })
            Assert.Equal("not-allowed", (await adam.Send(method, path, method == "GET" ? null : new { }).Problem()).Code);
    }

    [Fact]
    public async Task The_last_ten_of_a_day_are_for_passwords_and_invites()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail();
        home.Resend.UsedToday = 88;
        for (var i = 0; i < 4; i++) await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], $"News {i}")));
        await home.Run<Outbox>();
        // Resend counts everything the account sends, so movo goes by what Resend says
        Assert.Equal(2, home.Resend.Inbox.Count);
        var full = await Email(nora);
        Assert.Equal((EmailState.Works, 90, 2), (full.State, full.SentToday, full.Waiting));

        for (var i = 0; i < 10; i++) await home.Do(n => n.Write(Reset()));
        Assert.Equal(12, home.Resend.Inbox.Count);
        Assert.Equal("full", (await Assert.ThrowsAsync<Problem>(() => home.Do(n => n.Write(Reset())))).Code);
        Assert.False(await home.App.With(s => s.GetRequiredService<INotify>().CanWrite()));
        Assert.Equal((EmailState.Full, new(2026, 12, 28, 0, 0, 0, TimeSpan.Zero)), ((await Email(nora)).State, (await Email(nora)).Again!.Value));

        (home.Clock.Now, home.Resend.UsedToday) = (new(2026, 12, 28, 0, 1, 0, TimeSpan.Zero), 0);
        await home.Run<Outbox>();
        Assert.Equal(["News 2", "News 3"], home.Resend.Inbox.TakeLast(2).Select(m => m.Subject));
        Assert.Equal((EmailState.Works, 2, 0), ((await Email(nora)).State, (await Email(nora)).SentToday, (await Email(nora)).Waiting));
    }

    [Fact]
    public async Task A_paid_plan_has_no_daily_limit()
    {
        await using var home = await Home.Start();
        home.Resend.Paid = true;
        var nora = await home.WithEmail();
        await home.Do(n => n.Write(Reset()));
        home.Resend.UsedToday = 400;
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "News")));
        await home.Run<Outbox>();
        Assert.Equal((2, null), (home.Resend.Inbox.Count, (await Email(nora)).DayLimit));
    }

    [Fact]
    public async Task Two_at_once_take_nothing_back_from_each_other()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail();
        await home.App.SignIn("Lili");
        await home.Mail("lili", "lili@example.com");
        for (var i = 0; i < 10; i++)
        {
            var on = i % 2 == 0;
            await Task.WhenAll(nora.Send("PUT", "/api/notify/titles", new ShowTitles(on)), nora.Send("PUT", "/api/notify/phones", new SavePhones(on)), nora.Send("PUT", "/api/notify/mine", new SaveMyNews(null, null, on)));
            var now = await nora.Send("GET", "/api/notify").Read<NtfyView>();
            Assert.Equal((on, on), (now.ShowTitles, now.Phones.On));
        }

        // The same person asks for a new password twice while no letter goes out, and somebody has to help once
        home.Resend.UsedToday = 100;
        await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Assert.ThrowsAsync<Problem>(() => home.Do(n => n.Write(new(LetterKind.NewPassword, "lili@example.com", "Lili", "http://192.168.1.20:6686/new-password/x", EndsAt: home.Clock.Now.AddMinutes(30), Code: "482913"))))));
        Assert.Equal("Lili", Assert.Single((await Email(nora)).Missed).Name);
    }

    [Theory]
    [InlineData(false, "again")]
    [InlineData(true, "again")]
    [InlineData(false, "test")]
    [InlineData(true, "test")]
    public async Task What_waits_goes_out_when_there_is_room_again(bool paid, string how)
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail();
        home.Resend.UsedToday = 100;
        for (var i = 0; i < 3; i++) await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], $"News {i}")));
        await home.Run<Outbox>();
        Assert.Equal((EmailState.Full, 3), ((await Email(nora)).State, (await Email(nora)).Waiting));

        // Still full: movo asks once, and says so again
        var asked = home.Resend.Asked;
        await nora.Send("POST", "/api/email/again").Read<EmailView>();
        await home.Run<Outbox>();
        Assert.Equal((EmailState.Full, 3, asked + 1), ((await Email(nora)).State, (await Email(nora)).Waiting, home.Resend.Asked));

        (home.Resend.Paid, home.Resend.UsedToday) = (paid, paid ? 100 : 5);
        (await nora.Send("POST", $"/api/email/{how}", how == "test" ? new SendTest("nora@example.com") : null)).EnsureSuccessStatusCode();
        await home.Run<Outbox>();
        Assert.Equal(3, home.Resend.Inbox.Count(m => m.Subject.StartsWith("News", StringComparison.Ordinal)));
        Assert.Equal((EmailState.Works, 0), ((await Email(nora)).State, (await Email(nora)).Waiting));
    }

    [Fact]
    public async Task Tries_again_with_growing_pauses_and_gives_up_with_a_health_line()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail("re_slow12345678");
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "News")));
        var gaps = new List<int>();
        for (var minutes = 0; minutes < 60 * 21; minutes++)
        {
            var before = home.Resend.Asked;
            await home.Run<Outbox>();
            if (home.Resend.Asked > before) gaps.Add(minutes);
            home.Clock.Now = home.Clock.Now.AddMinutes(1);
        }

        Assert.Equal([0, 1, 6, 21, 81, 261, 621, 1221], gaps);
        var lines = (await nora.Send("GET", "/api/health").Read<HealthView>()).Groups.SelectMany(g => g.Lines).ToList();
        Assert.Contains(lines, l => l is { Id: "email-lost", Level: HealthLevel.Attention, Title: "1 email couldn't be sent" });
        Assert.Equal(SentState.Failed, (await nora.Send("GET", "/api/email/sent").Read<List<SentView>>()).Single().State);

        // Put right, and tried again by hand
        await nora.Send("PUT", "/api/email/draft", new SaveEmailDraft(null, null, "re_good12345678", null)).Read<EmailView>();
        await nora.Send("POST", "/api/email/on").Read<EmailView>();
        await nora.Send("POST", "/api/email/again").Read<EmailView>();
        await home.Run<Outbox>();
        Assert.Equal("News", Assert.Single(home.Resend.Inbox).Subject);
        Assert.DoesNotContain((await nora.Send("GET", "/api/health").Read<HealthView>()).Groups.SelectMany(g => g.Lines), l => l.Id == "email-lost");
    }

    [Fact]
    public async Task One_wrong_address_does_not_hold_up_the_others()
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        await home.App.SignIn("Lili");
        await home.Mail("lili", "nobody@example.com");
        await home.Do(n => n.Tell(new(NoteKind.System, ["lili"], "To Lili")));
        await home.Do(n => n.Tell(new(NoteKind.System, ["nora"], "To Nora")));
        await home.Run<Outbox>();
        await home.Run<Outbox>();
        Assert.Equal((2, "To Nora"), (home.Resend.Asked, Assert.Single(home.Resend.Inbox).Subject));
    }

    [Fact]
    public async Task A_restart_in_the_middle_loses_nothing_and_sends_nothing_twice()
    {
        var folder = Directory.CreateTempSubdirectory("movo-shared-").FullName;
        try
        {
            FakeResend resend;
            Home first = await Home.Start(folder);
            await using (first)
            {
                await first.WithEmail();
                await first.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "Sent, but movo never heard")));
                await first.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "Still waiting")));
                // Resend takes the first one, and movo stops before the answer is there
                using var power = new CancellationTokenSource();
                first.Resend.AfterSending = async c => { power.Cancel(); await Task.Delay(Timeout.Infinite, c.RequestAborted).ContinueWith(_ => { }); };
                await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first.App.With(async s => { await s.GetRequiredService<Outbox>().Once(s, power.Token); return 0; }));
                resend = first.Resend;
                Assert.Single(resend.Inbox);
                resend.AfterSending = null;
            }

            await using var second = await Home.Start(folder, first);
            await second.Run<Outbox>();
            second.Clock.Now = second.Clock.Now.AddMinutes(3);
            await second.Run<Outbox>();
            await second.Run<Outbox>();
            Assert.Equal(["Sent, but movo never heard", "Still waiting"], resend.Inbox.Select(m => m.Subject));
            Assert.Equal(3, resend.Asked);
            Assert.Equal(2, await second.App.With(s => s.GetRequiredService<Db>().Set<Outgoing>().CountAsync(o => o.SentAt != null && o.Payload == null)));
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public async Task What_may_have_arrived_is_not_sent_again_once_Resend_has_forgotten_it()
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "News")));
        home.Resend.AfterSending = c => { c.Abort(); return Task.CompletedTask; };
        await home.Run<Outbox>();
        home.Resend.AfterSending = null;
        home.Clock.Now = home.Clock.Now.AddHours(24);
        await home.Run<Outbox>();
        Assert.Equal((1, 1), (home.Resend.Asked, home.Resend.Inbox.Count));
    }

    [Fact]
    public async Task A_letter_somebody_waits_for_fails_at_once_and_is_not_sent_later()
    {
        await using var home = await Home.Start();
        await home.WithEmail("re_slow12345678");
        var problem = await Assert.ThrowsAsync<Problem>(() => home.Do(n => n.Write(Reset())));
        Assert.Equal("offline", problem.Code);
        Assert.Equal(0, await home.App.With(s => s.GetRequiredService<Db>().Set<Outgoing>().CountAsync()));
    }

    [Fact]
    public async Task Names_are_escaped_and_the_plain_text_says_the_same()
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        await home.Do(n => n.Write(new(LetterKind.Invite, "dora@example.com", "Dora", "https://movo.example.com/join/x?a=1&b=\"2\"", "<img src=x onerror=alert(1)> & \"Áron\"\r\nBcc: all@example.com", home.Clock.Now.AddDays(7))));
        var mail = Assert.Single(home.Resend.Inbox);
        Assert.Equal("<img src=x onerror=alert(1)> & \"Áron\" Bcc: all@example.com invites you to movo", mail.Subject);
        Assert.DoesNotContain("<img", mail.Html);
        Assert.Contains("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;&#193;ron&quot;", mail.Html);
        Assert.Contains("href=\"https://movo.example.com/join/x?a=1&amp;b=%222%22\"", mail.Html);
        Assert.Contains("Create your account:\nhttps://movo.example.com/join/x?a=1&b=%222%22", mail.Text);
        Assert.Contains("The link works once, for 7 days.", mail.Text);
        Assert.DoesNotContain("only at home", mail.Text);

        await home.Do(n => n.Write(new(LetterKind.NewPassword, "lili@example.com", "Lili", "javascript:alert(1)")));
        Assert.DoesNotContain("javascript", home.Resend.Inbox.Last().Html);
        Assert.DoesNotContain("javascript", home.Resend.Inbox.Last().Text);
    }

    [Theory]
    [InlineData(LetterKind.NewPassword, 60, 1, "It works once, for 60 minutes.")]
    [InlineData(LetterKind.NewPassword, 30, 1, "It works once, for 30 minutes.")]
    [InlineData(LetterKind.NewPassword, null, 1, "It works once.")]
    [InlineData(LetterKind.Invite, 60 * 24, 1, "The link works once, for 24 hours.")]
    [InlineData(LetterKind.Invite, 60 * 24 * 30, 12, "The link works for 12 people, until 26 January 2027.")]
    [InlineData(LetterKind.Invite, null, 12, "The link works for 12 people.")]
    public async Task A_letter_says_how_long_and_how_often_its_link_works(LetterKind kind, int? minutes, int times, string says)
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        await home.Do(n => n.Write(new(kind, "dora@example.com", "Dora", "https://movo.example.com/x", "Nora", minutes is { } m ? home.Clock.Now.AddMinutes(m) : null, times)));
        var mail = Assert.Single(home.Resend.Inbox);
        Assert.Contains(says, mail.Text);
        Assert.Contains(says, mail.Html);
    }

    [Fact]
    public async Task A_new_password_comes_with_a_code_to_type()
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        await home.Do(n => n.Write(new(LetterKind.NewPassword, "lili@example.com", "Lili", "http://192.168.1.20:6686/new-password/x", EndsAt: home.Clock.Now.AddMinutes(30), Code: "482913")));
        var mail = Assert.Single(home.Resend.Inbox);
        Assert.Equal("Choose a new password for movo", mail.Subject);
        Assert.Equal("""
            Choose a new password

            Type this code where you asked for it, or use the button.

            Code: 482 913

            Choose a new password:
            http://192.168.1.20:6686/new-password/x

            Both work once, for 30 minutes. It opens movo at Nora's, so it works only at home, on the same Wi-Fi.

            --
            Somebody asked for a new password for your account. If it wasn't you, do nothing. Your password stays as it is.
            movo at Nora's
            """, mail.Text);
        Assert.Contains(">482 913</p>", mail.Html);
    }

    sealed class Shelf(string poster) : ICatalogue
    {
        public bool Away { get; set; }
        public Task<TitleInfo> Title(string id, CancellationToken cancel) => Away ? throw new Problem("offline", "made up")
            : Task.FromResult(new TitleInfo(id, id[0] == 's' ? TitleKind.Series : TitleKind.Movie, $"<{id}>", id, 2022, [], [], "en", null, null, null, null) { Overview = "Agents who made a mistake." });
        public Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel) => throw new NotSupportedException();
        public Task<IReadOnlyList<EpisodeInfo>> Episodes(string id, int season, CancellationToken cancel) => throw new NotSupportedException();
        public Task<string?> Poster(string id, CancellationToken cancel) => Away ? throw new Problem("offline", "made up") : Task.FromResult(id.EndsWith('0') ? null : poster);
    }

    sealed class Full(int titles) : ILibrary
    {
        public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel) => Task.FromResult<IReadOnlyList<LibraryFolder>>([]);
        public Task<Holding?> Of(string id, CancellationToken cancel) => Task.FromResult<Holding?>(null);
        public Task Add(string id, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel) => throw new NotSupportedException();
        public Task<IReadOnlyList<Holding>> All(CancellationToken cancel) => Task.FromResult<IReadOnlyList<Holding>>([.. Enumerable.Range(10, titles).Select(n => new Holding($"m-{n}", []))]);
    }

    [Fact]
    public async Task Posters_travel_inside_the_letter_and_it_goes_out_without_them_too()
    {
        var file = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.jpg");
        await File.WriteAllBytesAsync(file, new byte[500]);
        try
        {
            var shelf = new Shelf(file);
            await using var home = await Home.Start(change: s => s.AddSingleton<ICatalogue>(shelf).AddSingleton<ILibrary>(new Full(7)));
            await home.WithEmail();
            async Task<FakeResend.Sent> Tell(Note note)
            {
                await home.Do(n => n.Tell(note));
                await home.Run<Outbox>();
                return home.Resend.Inbox.Last();
            }

            var asked = await Tell(new(NoteKind.Asked, ["nora"], "Lili asks for Slow Horses", "s-1", "r2", More: "Seasons 1 and 2"));
            Assert.Equal("poster-1 image/jpeg 500", Assert.Single(asked.Pictures));
            Assert.Contains("src=\"cid:poster-1\"", asked.Html);
            Assert.Contains("Seasons 1 and 2. A series from 2022. Agents who made a mistake.", asked.Text);

            // No poster: one is drawn from the name. No catalogue: the letter only gets plainer
            var drawn = await Tell(new(NoteKind.Declined, ["nora"], "Coco was declined", "m-10", More: "Nora wrote: \"On the shelf\""));
            Assert.Empty(drawn.Pictures);
            Assert.Contains("&lt;m-10&gt;</td>", drawn.Html);
            Assert.DoesNotContain("<!--poster-->", drawn.Html);
            Assert.Contains("Nora wrote: \"On the shelf\"", drawn.Text);

            await home.Do(n => n.Write(new(LetterKind.Invite, "dora@example.com", "Dora", "https://movo.example.com/join/x", "Nora", home.Clock.Now.AddDays(7))));
            Assert.Equal(5, home.Resend.Inbox.Last().Pictures.Count);
            shelf.Away = true;
            await home.At("http://192.168.1.20:6686");
            var plain = await Tell(new(NoteKind.Ready, ["nora"], "Parasite is ready to watch", "m-1", "r1"));
            Assert.Equal(("Parasite is ready to watch", 0), (plain.Subject, plain.Pictures.Count));
            Assert.StartsWith("Parasite is ready\n\nIt's in the library, so you can watch it right away.\n\nWatch in movo:\nhttp://192.168.1.20:6686/title/m-1\n\nIt opens movo at Nora's, so it works only at home, on the same Wi-Fi.", plain.Text);
            await home.Do(n => n.Write(new(LetterKind.Invite, "dora@example.com", "Dora", "https://movo.example.com/join/x", "Nora", home.Clock.Now.AddDays(7))));
            Assert.DoesNotContain("cid:", home.Resend.Inbox.Last().Html);
        }
        finally { File.Delete(file); }
    }

    [Theory]
    [InlineData(NoteKind.Ready, "m-1", "r1", "Watch in movo:\nhttp://192.168.1.20:6686/title/m-1\n")]
    [InlineData(NoteKind.Ready, null, "r1", "Open in movo:\nhttp://192.168.1.20:6686/requests/r1\n")]
    [InlineData(NoteKind.Approved, "m-1", "r1", "See how far it is:\nhttp://192.168.1.20:6686/requests/r1\n")]
    public async Task What_is_ready_is_watched_on_its_page_in_movo(NoteKind kind, string? title, string? request, string button)
    {
        await using var home = await Home.Start(change: s => s.AddSingleton<ICatalogue>(new Shelf("")));
        await home.WithEmail();
        await home.At("http://192.168.1.20:6686");
        await home.Do(n => n.Tell(new(kind, ["nora"], "Parasite", title, request)));
        await home.Run<Outbox>();
        var mail = Assert.Single(home.Resend.Inbox);
        Assert.Contains(button, mail.Text);
        Assert.Contains($"href=\"{button.Split('\n')[1]}\"", mail.Html);
        Assert.DoesNotContain("Jellyfin", mail.Html);
    }

    [Fact]
    public async Task Who_got_which_letter_is_shown_but_never_what_was_in_it()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail();
        await home.App.SignIn("Lili");
        await home.Mail("lili", "lili@example.com");
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "Paddington is ready", More: "A secret present")));
        await home.Do(n => n.Write(Reset()));
        await home.Run<Outbox>();
        var sent = await nora.Send("GET", "/api/email/sent").Read<string>();
        Assert.Contains("lili@example.com", sent);
        Assert.Contains("Paddington is ready", sent);
        Assert.DoesNotContain("present", sent);
        Assert.DoesNotContain("new-password/abc", sent);
        // Not in the clear on the disk either while it waits
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "Another present")));
        Assert.DoesNotContain("present", (await home.App.With(s => s.GetRequiredService<Db>().Set<Outgoing>().Where(o => o.SentAt == null).SingleAsync())).Payload);
    }

    [Fact]
    public async Task Somebody_whose_new_password_could_not_go_out_is_shown_until_they_got_a_link()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail("re_full12345678");
        await home.App.SignIn("Lili");
        await home.Mail("lili", "lili@example.com");
        Assert.True(await home.App.With(s => s.GetRequiredService<INotify>().Writes()));
        await Assert.ThrowsAsync<Problem>(() => home.Do(n => n.Write(Reset())));
        await home.App.With(async s => { var db = s.GetRequiredService<Db>(); (await db.People.FindAsync("lili"))!.Picture = "cat"; return await db.SaveChangesAsync(); });
        Assert.Equal(new PersonRef("lili", "Lili", "cat"), Assert.Single((await nora.Send("GET", "/api/email").Read<EmailView>()).Missed));
        await home.Do(n => n.Helped("lili"));
        Assert.Empty((await nora.Send("GET", "/api/email").Read<EmailView>()).Missed);
    }
}
