using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

public class NotesTests
{
    static Task<NotesView> Of(HttpClient who) => who.Send("GET", "/api/notes").Read<NotesView>();

    [Fact]
    public async Task Nobody_sees_or_reads_the_notes_of_somebody_else()
    {
        await using var home = await Home.Start();
        var (lili, aron, nora) = (await home.App.SignIn("Lili"), await home.App.SignIn("Aron"), await home.App.SignIn("Nora", Role.Owner));
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "Parasite is ready to watch", "m-496243", "r1")));
        await home.Do(n => n.Tell(new(NoteKind.Approved, ["aron", "gone"], "Past Lives is approved", "m-666277", "r2")));

        var note = Assert.Single((await Of(lili)).Notes);
        Assert.Equal((NewsKind.Ready, "Parasite is ready to watch", "m-496243", "/title/m-496243", false), (note.Kind, note.Text, note.TitleId, note.Link, note.Read));
        Assert.Empty((await Of(nora)).Notes);

        // Aron knows its id, and it still stays unread for Lili
        await aron.Send("POST", "/api/notes/read", new ReadNotes([note.Id]));
        Assert.Equal((1, 1), ((await Of(lili)).Unread, (await Of(aron)).Unread));
        await lili.Send("POST", "/api/notes/read", new ReadNotes([note.Id]));
        Assert.Equal((0, 1), ((await Of(lili)).Unread, (await Of(aron)).Unread));
        await aron.Send("POST", "/api/notes/read", new ReadNotes(null));
        Assert.Equal(0, (await Of(aron)).Unread);
        Assert.Equal("signed-out", (await home.App.Browser().Send("GET", "/api/notes").Problem()).Code);
    }

    [Fact]
    public async Task A_note_told_again_after_a_crash_reaches_nobody_twice()
    {
        await using var home = await Home.Start();
        var lili = await home.App.SignIn("Lili");
        Note Ready(string? key) => new(NoteKind.Ready, ["lili"], "Parasite is ready to watch", "m-496243", "r1", Key: key);

        await home.Do(n => n.Tell(Ready("a")));
        await home.Do(n => n.Tell(Ready("a")));
        await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => home.Do(n => n.Tell(Ready("b")))));
        Assert.Equal(2, (await Of(lili)).Notes.Count);

        // Without a key every note counts, and an old key is forgotten
        await home.Do(n => n.Tell(Ready(null)));
        await home.Do(n => n.Tell(Ready(null)));
        Assert.Equal(4, (await Of(lili)).Notes.Count);
        home.Clock.Now += TimeSpan.FromDays(8);
        await home.Do(n => n.Tell(Ready("c")));
        Assert.Equal("c", await home.App.With(s => s.GetRequiredService<Db>().Set<ToldKey>().Select(t => t.Key).SingleAsync()));
    }

    [Theory]
    [InlineData("/people/lili", "/people/lili")]
    [InlineData("http://jellyfin.home/web", "http://jellyfin.home/web")]
    [InlineData("//evil.example", "/title/m-1")]
    [InlineData("javascript:alert(1)", "/title/m-1")]
    public async Task A_link_leads_to_a_page_or_a_web_address_and_nowhere_else(string link, string becomes)
    {
        await using var home = await Home.Start();
        var lili = await home.App.SignIn("Lili");
        await home.Do(n => n.Tell(new(NoteKind.System, ["lili"], "Look", "m-1", null, link)));
        Assert.Equal(becomes, Assert.Single((await Of(lili)).Notes).Link);
    }

    [Fact]
    public async Task Each_person_chooses_what_reaches_them_and_how()
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        var lili = await home.App.SignIn("Lili");
        await home.Mail("lili", "lili@example.com");
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "One")));
        await home.Run<Outbox>();
        Assert.Equal(["One"], home.Resend.Inbox.Select(m => m.Subject));

        var mine = await lili.Send("GET", "/api/notify/mine").Read<MyNews>();
        Assert.Equal([NewsTopic.Approved, NewsTopic.Ready, NewsTopic.SignIn, NewsTopic.Password], mine.Choices.Select(c => c.Topic));
        Assert.Equal((null, false, null), (mine.Phones, mine.PhoneOn, mine.Topic));

        await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(null, [new(NewsTopic.Ready, false, false, false), new(NewsTopic.Approved, true, false, false), new(NewsTopic.Password, false, false, false)])).Read<MyNews>();
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "Two")));
        await home.Do(n => n.Tell(new(NoteKind.Declined, ["lili"], "Three")));
        await home.Run<Outbox>();
        Assert.Single(home.Resend.Inbox);
        Assert.Equal(["Three", "One"], (await Of(lili)).Notes.Select(n => n.Text));

        // One box of a line leaves the other one as the server has it, whatever the page showed
        await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(null, [new(NewsTopic.SignIn, Phone: false)]));
        await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(null, [new(NewsTopic.SignIn, Email: false)]));
        Assert.Equal(new(NewsTopic.SignIn, true, false, false, false), (await lili.Send("GET", "/api/notify/mine").Read<MyNews>()).Choices.Single(c => c.Topic is NewsTopic.SignIn));

        // That the password changed always arrives
        var password = (await lili.Send("GET", "/api/notify/mine").Read<MyNews>()).Choices.Single(c => c.Topic is NewsTopic.Password);
        Assert.Equal(new(NewsTopic.Password, false, false, true, true), password);
        await home.Do(n => n.Write(new(LetterKind.PasswordChanged, "lili@example.com", "Lili", "http://movo.home/account")));
        await home.Run<Outbox>();
        Assert.Equal("Your movo password was changed", home.Resend.Inbox.Last().Subject);
    }

    [Fact]
    public async Task A_new_device_is_told_and_a_known_one_is_not()
    {
        await using var home = await Home.Start();
        var lili = await home.App.SignIn("Lili");
        async Task Open(string device) { await home.App.With(async s => await s.GetRequiredService<Sessions>().Start("lili", device)); await home.Run<SignIns>(); }

        await home.Run<SignIns>();
        Assert.Empty((await Of(lili)).Notes);
        await Open("Safari on iPhone");
        await Open("Safari on iPhone");
        Assert.Equal("New sign-in: Safari on iPhone", Assert.Single((await Of(lili)).Notes).Text);
        await home.App.With(async s => await s.GetRequiredService<Db>().Sessions.Where(x => x.Device != "Test").ExecuteDeleteAsync());
        await Open("Safari on iPhone");
        Assert.Single((await Of(lili)).Notes);
    }

    [Fact]
    public async Task Nothing_is_kept_about_somebody_who_left()
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        var lili = await home.App.SignIn("Lili");
        await home.Mail("lili", "lili@example.com");
        await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(null, []));
        await home.Run<SignIns>();
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "One")));
        await home.App.With(async s => { await s.GetRequiredService<Bus>().Say(new PersonLeft("lili")); return 0; });
        Assert.Equal(0, await home.App.With(async s =>
        {
            var db = s.GetRequiredService<Db>();
            return await db.Set<NoteRow>().CountAsync() + await db.Set<Reaches>().CountAsync() + await db.Set<Outgoing>().CountAsync() + await db.Set<KnownDevice>().CountAsync(d => d.PersonId == "lili");
        }));
    }
}
