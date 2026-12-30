using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

/// <summary>A request asks for more by now. The new message takes the place of the one before, wherever that one is.</summary>
public sealed class InsteadTests
{
    static async Task<DateTimeOffset> Tell(Home home, string text, string wants, DateTimeOffset? since = null, string request = "r7", params string[] to)
    {
        var at = home.Clock.Now;
        await home.Do(n => n.Tell(new(NoteKind.Asked, to.Length == 0 ? ["nora"] : to, text, "s-1", request, Key: Ids.New(), Short: $"Series, {wants}", About: wants) { Since = since }));
        return at;
    }

    static async Task<string[]> Inbox(HttpClient who) => [.. (await who.Send("GET", "/api/notes").Read<NotesView>()).Notes.Select(n => n.Text)];

    static async Task<HttpClient> WithOwnServer(Home home)
    {
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.At("http://192.168.1.20:6686");
        await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("http://localhost/ntfy", "tk_abcdefghijklmnopqrstuvwxyz123"));
        await nora.Send("POST", "/api/notify/ntfy/test");
        await nora.Send("POST", "/api/notify/ntfy/on");
        home.Ntfy.Messages.Clear();
        return nora;
    }

    [Fact]
    public async Task In_movo_and_on_a_phone_there_is_one_message()
    {
        await using var home = await Home.Start();
        var nora = await WithOwnServer(home);
        await Tell(home, "Aron asks for Coco", "", request: "r1");
        var since = await Tell(home, "Aron asks for Slow Horses", "s1");
        await home.Run<Outbox>();
        var first = home.Ntfy.Messages.Values.Single(m => m.Title.Contains("Horses"));
        Assert.Equal(2, home.Ntfy.Messages.Count);

        await nora.Send("POST", "/api/notes/read", new ReadNotes(null)).Read<string>();
        home.Clock.Now += TimeSpan.FromMinutes(5);
        await Tell(home, "Aron and Lili ask for seasons 1 and 2 of Slow Horses", "s1 s2", since);
        await home.Run<Outbox>();
        Assert.Equal(["Aron and Lili ask for seasons 1 and 2 of Slow Horses", "Aron asks for Coco"], await Inbox(nora));
        Assert.False((await nora.Send("GET", "/api/notes").Read<NotesView>()).Notes[0].Read);
        // The same number, so the phone puts it where the old one was. Its buttons are new ones
        Assert.Equal(2, home.Ntfy.Messages.Count);
        var now = home.Ntfy.Messages[first.Id];
        Assert.Equal("Aron and Lili ask for seasons 1 and 2 of Slow Horses", now.Title);
        Assert.Empty(now.Buttons.Select(b => b.Url).Intersect(first.Buttons.Select(b => b.Url)));
    }

    [Fact]
    public async Task What_has_not_gone_out_never_does()
    {
        await using var home = await Home.Start();
        var nora = await WithOwnServer(home);
        home.Ntfy.Answers = 429;
        var since = await Tell(home, "Aron asks for Slow Horses", "s1");
        await home.Run<Outbox>();
        Assert.Empty(home.Ntfy.Messages);
        await Tell(home, "Aron asks for seasons 1 and 2 of Slow Horses", "s1 s2", since);
        home.Ntfy.Answers = null;
        home.Clock.Now += TimeSpan.FromHours(1);
        await home.Run<Outbox>();
        Assert.Equal("Aron asks for seasons 1 and 2 of Slow Horses", Assert.Single(home.Ntfy.Messages.Values).Title);
        Assert.Single(await Inbox(nora));
        Assert.Equal(1, await home.App.With(s => s.GetRequiredService<Db>().Set<Outgoing>().CountAsync(o => o.About != null)));
    }

    /// <summary>The old one is on its way at the very moment in which the new one is written.</summary>
    [Fact]
    public async Task One_that_is_being_sent_is_overtaken_and_nothing_breaks()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail();
        var since = await Tell(home, "Aron asks for Slow Horses", "s1");
        home.Resend.AfterSending = async _ =>
        {
            home.Resend.AfterSending = null;
            await Tell(home, "Aron asks for seasons 1 and 2 of Slow Horses", "s1 s2", since);
        };
        await home.Run<Outbox>();
        await home.Run<Outbox>();
        Assert.Equal(2, home.Resend.Inbox.Count);
        // It counts: this was the one more
        await Tell(home, "Aron asks for seasons 1 to 3 of Slow Horses", "s1 s2 s3", since);
        await home.Run<Outbox>();
        Assert.Equal(2, home.Resend.Inbox.Count);
        Assert.Single(await Inbox(nora));
    }

    [Fact]
    public async Task By_email_at_most_one_more_however_long_it_waits()
    {
        await using var home = await Home.Start();
        await home.WithEmail();
        await home.App.SignIn("Zita", Role.Admin);
        await home.Mail("zita", "zita@example.com");
        var since = await Tell(home, "Aron asks for Slow Horses", "s1", to: ["nora", "zita"]);
        await home.Run<Outbox>();
        for (var i = 2; i < 8; i++)
        {
            home.Clock.Now += TimeSpan.FromDays(3);
            // Zita added one of them, so nobody told Zita
            await Tell(home, $"Now it is {i}", $"s1 s{i}", since, to: i == 2 ? ["nora"] : ["nora", "zita"]);
            await home.Run<Outbox>();
        }

        Assert.Equal(["Aron asks for Slow Horses", "Now it is 2"], home.Resend.Inbox.Where(m => m.To.Contains("nora")).Select(m => m.Subject));
        Assert.Equal(["Aron asks for Slow Horses", "Now it is 3"], home.Resend.Inbox.Where(m => m.To.Contains("zita")).Select(m => m.Subject));
        // Another request has its own
        await Tell(home, "Lili asks for Coco", "", request: "r8");
        await home.Run<Outbox>();
        Assert.Equal("Lili asks for Coco", home.Resend.Inbox.Last().Subject);
    }

    /// <summary>What was answered before the new wish came stays in the inbox, and so does what others were told.</summary>
    [Fact]
    public async Task Only_what_is_about_this_wish_goes()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var zita = await home.App.SignIn("Zita", Role.Admin);
        await Tell(home, "Aron asks for season 1 of Slow Horses", "s1", to: ["nora", "zita"]);
        await home.Do(n => n.Tell(new(NoteKind.Problem, ["nora"], "Something about it", "s-1", "r7")));
        home.Clock.Now += TimeSpan.FromHours(1);
        var since = await Tell(home, "Lili asks for season 2 of Slow Horses", "s2", to: ["nora", "zita"]);
        home.Clock.Now += TimeSpan.FromHours(1);
        await Tell(home, "Lili asks for seasons 2 and 3 of Slow Horses", "s2 s3", since, to: ["nora"]);
        Assert.Equal(["Lili asks for seasons 2 and 3 of Slow Horses", "Something about it", "Aron asks for season 1 of Slow Horses"], await Inbox(nora));
        Assert.Equal(["Lili asks for season 2 of Slow Horses", "Aron asks for season 1 of Slow Horses"], await Inbox(zita));
    }
}
