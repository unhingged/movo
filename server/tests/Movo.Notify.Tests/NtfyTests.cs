using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

public class NtfyTests
{
    static async Task<HttpClient> On(Home home, bool own = false)
    {
        var nora = await home.App.SignIn("Nora", Role.Owner);
        if (!own)
        {
            await nora.Send("PUT", "/api/notify/phones", new SavePhones(true)).Read<NtfyView>();
            return nora;
        }

        await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("http://ntfy.home/ntfy/", "tk_good1234567890")).Read<NtfyView>();
        await nora.Send("POST", "/api/notify/ntfy/on").Read<NtfyView>();
        return nora;
    }

    [Fact]
    public async Task Phones_go_through_ntfy_sh_with_a_topic_nobody_can_guess()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal("phone", (await nora.Send("POST", "/api/notify/phones/test").Problem()).Code);
        var phones = (await nora.Send("PUT", "/api/notify/phones", new SavePhones(true)).Read<NtfyView>()).Phones;
        Assert.Matches("^movo-[a-z0-9]{32}$", phones.Topic);
        await nora.Send("POST", "/api/notify/phones/test");
        var test = Assert.Single(home.Ntfy.Messages.Values);
        Assert.Equal((phones.Topic, "It works", "This is how movo reaches you", null), (test.Topic, test.Title, test.Text, test.Key));
        await Task.WhenAll(new[] { NtfyStep.App, NtfyStep.Topic, NtfyStep.Test }.Select(did => nora.Send("PUT", "/api/notify/phones", new SavePhones(null, did))));
        var done = await nora.Send("GET", "/api/notify").Read<NtfyView>();
        Assert.Equal((true, 3, false), (done.Phones.On, done.Phones.Done.Count, done.On));
        Assert.Equal((phones.Topic, true, false), ((await nora.Send("GET", "/api/notify/mine").Read<MyNews>()) is var mine ? (mine.Topic, mine.PhoneOn, mine.Own) : default));
        Assert.False((await nora.Send("PUT", "/api/notify/phones", new SavePhones(false)).Read<NtfyView>()).Phones.On);
    }

    [Fact]
    public async Task Both_ways_are_on_and_each_person_hears_through_one()
    {
        await using var home = await Home.Start();
        home.Ntfy.NeedsKey = false;
        await On(home);
        var nora = await On(home, own: true);
        var lili = await home.App.SignIn("Lili");
        await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(true, null));
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["nora", "lili"], "Two")));
        await home.Run<Outbox>();
        string? KeyOf(string topic) => home.Ntfy.Messages.Values.Single(m => m.Topic == topic).Key;
        var (hers, theirs) = (await nora.Send("GET", "/api/notify/mine").Read<MyNews>(), await lili.Send("GET", "/api/notify/mine").Read<MyNews>());
        Assert.Equal(("tk_good1234567890", null), (KeyOf(hers.Topic!), KeyOf(theirs.Topic!)));
        Assert.Equal(["Nora"], (await nora.Send("GET", "/api/notify").Read<NtfyView>()).Users);

        // Disconnected by mistake: Undo puts it back, and after a minute the key is really gone
        Assert.False((await nora.Send("DELETE", "/api/notify/ntfy").Read<NtfyView>()).On);
        Assert.False((await nora.Send("GET", "/api/notify/mine").Read<MyNews>()).Own);
        Assert.True((await nora.Send("POST", "/api/notify/ntfy/undo").Read<NtfyView>()).On);
        await nora.Send("DELETE", "/api/notify/ntfy");
        home.Clock.Now = home.Clock.Now.AddMinutes(2);
        await home.Run<Outbox>();
        Assert.Equal("late", (await nora.Send("POST", "/api/notify/ntfy/undo").Problem()).Code);
    }

    [Fact]
    public async Task An_own_server_needs_a_key_that_works()
    {
        await using var home = await Home.Start();
        home.Ntfy.NeedsKey = true;
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("PUT", "/api/notify/ntfy/draft", new SaveNtfyDraft(null, "tk_wrong123456789")).Read<NtfyView>();
        Assert.Equal("address", (await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("ntfy.home", null)).Problem()).Field);
        Assert.Equal("Something answers at this address, but it isn't ntfy.", (await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("http://ntfy.home/other", null)).Problem()).Message);
        await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("http://ntfy.home/ntfy", null)).Read<NtfyView>();
        Assert.Equal("key", (await nora.Send("POST", "/api/notify/ntfy/test").Problem()).Field);
        await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("http://ntfy.home/ntfy", "tk_good1234567890")).Read<NtfyView>();
        await nora.Send("POST", "/api/notify/ntfy/test");
        Assert.Equal("tk_good1234567890", Assert.Single(home.Ntfy.Messages.Values).Key);
        Assert.DoesNotContain("tk_good", await nora.Send("GET", "/api/notify").Read<string>());
    }

    [Fact]
    public async Task A_push_says_no_more_than_show_titles_allows()
    {
        await using var home = await Home.Start();
        var nora = await On(home);
        await home.At("http://192.168.1.20:6686");
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "Lili asks for Past Lives", "m-666277", "r7")));
        await home.Run<Outbox>();
        var open = Assert.Single(home.Ntfy.Messages.Values);
        Assert.Equal(("Lili asks for Past Lives", "http://192.168.1.20:6686/requests/r7"), (open.Title, open.Click));

        // Written while titles were allowed, sent when they aren't any more
        home.Ntfy.Messages.Clear();
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["nora"], "Past Lives is ready to watch", "m-666277")));
        await nora.Send("PUT", "/api/notify/titles", new ShowTitles(false)).Read<NtfyView>();
        await home.Run<Outbox>();
        var quiet = Assert.Single(home.Ntfy.Messages.Values);
        Assert.Equal(("Something you asked for is ready", "Open movo to see what it is", "http://192.168.1.20:6686/notes"), (quiet.Title, quiet.Text, quiet.Click));
    }

    [Fact]
    public async Task Everybody_switches_it_on_for_themselves()
    {
        await using var home = await Home.Start();
        var lili = await home.App.SignIn("Lili");
        Assert.Equal("phone", (await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(true, null)).Problem()).Code);
        await On(home);
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "One")));
        await home.Run<Outbox>();
        Assert.Empty(home.Ntfy.Messages);

        var mine = await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(true, null)).Read<MyNews>();
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "Two")));
        await home.Run<Outbox>();
        Assert.Equal((mine.Topic, "Two"), (home.Ntfy.Messages.Values.Single().Topic, home.Ntfy.Messages.Values.Single().Title));

        var next = await lili.Send("POST", "/api/notify/mine/topic").Read<MyNews>();
        Assert.NotEqual(mine.Topic, next.Topic);
        await lili.Send("PUT", "/api/notify/mine", new SaveMyNews(false, null)).Read<MyNews>();
        await home.Do(n => n.Tell(new(NoteKind.Ready, ["lili"], "Three")));
        await home.Run<Outbox>();
        Assert.Single(home.Ntfy.Messages);
    }

    [Fact]
    public async Task A_second_try_takes_the_place_of_the_first()
    {
        await using var home = await Home.Start();
        var nora = await On(home);
        home.Ntfy.Answers = 429;
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "News")));
        await home.Run<Outbox>();
        Assert.Equal(HealthLevel.Broken, (await nora.Send("GET", "/api/health").Read<HealthView>()).Groups.SelectMany(g => g.Lines).Single(l => l.Id == "phones").Level);
        home.Ntfy.Answers = null;
        home.Clock.Now = home.Clock.Now.AddMinutes(1);
        await home.Run<Outbox>();
        Assert.Single(home.Ntfy.Messages);
        Assert.DoesNotContain((await nora.Send("GET", "/api/health").Read<HealthView>()).Groups.SelectMany(g => g.Lines), l => l.Id == "phones");
    }

    [Theory]
    [InlineData(NoteKind.Asked, "Lili asks for Past Lives", "Lili asks for Past Lives", "Movie, 2023", "Somebody asks for something")]
    [InlineData(NoteKind.Approved, "Past Lives is approved", "Past Lives", "Approved. movo is looking for it", "There is an answer to your request")]
    [InlineData(NoteKind.Declined, "Past Lives was declined", "Past Lives", "Declined", "There is an answer to your request")]
    [InlineData(NoteKind.Ready, "Past Lives is ready to watch", "Past Lives", "Ready to watch", "Something you asked for is ready")]
    [InlineData(NoteKind.Question, "Past Lives: which one?", "Past Lives", "which one?", "There is an answer to your request")]
    [InlineData(NoteKind.Answer, "Lili says: the first", "Past Lives", "Lili says: the first", "Somebody asks for something")]
    [InlineData(NoteKind.Problem, "Lili says it has no sound", "Past Lives", "Lili says it has no sound", "Something needs a look")]
    [InlineData(NoteKind.Stuck, "Nothing good enough for Past Lives yet", "Nothing good enough for Past Lives yet", "Past Lives", "Something needs a look")]
    [InlineData(NoteKind.Check, "movo asks about Past Lives", "movo asks about Past Lives", "Past Lives", "Something needs a look")]
    [InlineData(NoteKind.System, "The disk with Past Lives is full", "The disk with Past Lives is full", "Past Lives", "Something needs a look")]
    public async Task Every_kind_on_a_phone_with_titles_and_without(NoteKind kind, string text, string title, string under, string quiet)
    {
        await using var home = await Home.Start(change: s => s.AddSingleton<ICatalogue>(new Shelf()));
        var nora = await On(home);
        await home.At("http://192.168.1.20:6686");
        async Task<FakeNtfy.Message> Hear(string? more)
        {
            home.Ntfy.Messages.Clear();
            await home.Do(n => n.Tell(new(kind, ["nora"], text, "m-666277", "r7", More: more is null ? null : $"{more} in the letter", Short: more)));
            await home.Run<Outbox>();
            return Assert.Single(home.Ntfy.Messages.Values);
        }

        var made = await Hear(null);
        Assert.Equal((title, under), (made.Title, made.Text));
        Assert.Equal((title, "Declined: We have it on disc"), (await Hear("Declined: We have it on disc") is var said ? (said.Title, said.Text) : default));

        await nora.Send("PUT", "/api/notify/titles", new ShowTitles(false));
        var silent = await Hear("Declined: We have it on disc");
        Assert.Equal((quiet, "Open movo to see what it is", "http://192.168.1.20:6686/notes", 0), (silent.Title, silent.Text, silent.Click, silent.Buttons.Count));
    }

    [Fact]
    public async Task Somebody_who_joins_makes_no_sound()
    {
        await using var home = await Home.Start();
        await On(home);
        await home.Do(n => n.Tell(new(NoteKind.Joined, ["nora"], "Lili joined movo")));
        await home.Run<Outbox>();
        Assert.Empty(home.Ntfy.Messages);
    }

    sealed class Shelf : ICatalogue
    {
        public Task<TitleInfo> Title(string id, CancellationToken cancel) => Task.FromResult(new TitleInfo(id, TitleKind.Movie, "Past Lives", "Past Lives", 2023, [], [], "en", null, null, null, null));
        public Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel) => throw new NotSupportedException();
        public Task<IReadOnlyList<EpisodeInfo>> Episodes(string id, int season, CancellationToken cancel) => throw new NotSupportedException();
    }

    sealed class Desk : IRequests
    {
        public List<(string, string, bool)> Said { get; } = [];
        public Task<IReadOnlyDictionary<string, RequestView>> Open(IReadOnlyCollection<string> titleIds, CancellationToken cancel) => throw new NotSupportedException();
        /// <summary>What the request asks for now, and whether somebody answered it.</summary>
        public string Wants { get; set; } = "";
        public Task Decide(string request, string person, bool approve, string? about, CancellationToken cancel)
        {
            if (about != Wants) throw new Problem("changed", "This request has changed. Open movo to see what it asks for now.");
            Said.Add((request, person, approve));
            return Task.CompletedTask;
        }
    }

    static async Task<HttpClient> WithOwnServer(Home home)
    {
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.At("http://192.168.1.20:6686");
        await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("http://localhost/ntfy", "tk_abcdefghijklmnopqrstuvwxyz123"));
        Assert.True((await nora.Send("POST", "/api/notify/ntfy/test")).IsSuccessStatusCode);
        Assert.Equal(["Approve", "Decline"], Assert.Single(home.Ntfy.Messages.Values).Buttons.Select(b => b.Label));
        await nora.Send("POST", "/api/notify/ntfy/on");
        home.Ntfy.Messages.Clear();
        return nora;
    }

    [Fact]
    public async Task Approve_and_Decline_work_on_the_phone_once_and_only_through_an_own_server()
    {
        var desk = new Desk();
        await using var home = await Home.Start(change: s => s.AddSingleton<IRequests>(desk));
        var nora = await WithOwnServer(home);
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "Lili asks for Past Lives", "m-1", "r7", More: "A movie from 2023.", Short: "Movie, 2023", About: "")));
        await home.Run<Outbox>();
        var push = Assert.Single(home.Ntfy.Messages.Values);
        Assert.Equal("Movie, 2023", push.Text);
        var (yes, no) = (new Uri(push.Buttons[0].Url).AbsolutePath, new Uri(push.Buttons[1].Url).AbsolutePath);

        var phone = home.App.Browser();
        Assert.True((await phone.Send("POST", yes)).IsSuccessStatusCode);
        Assert.Equal(("r7", "nora", true), Assert.Single(desk.Said));
        foreach (var again in new[] { yes, no, "/api/once/guessed" }) Assert.Equal("used", (await phone.Send("POST", again).Problem()).Code);
        Assert.Single(desk.Said);

        // Without titles nobody would know what they approve, and through ntfy.sh others could read the buttons
        home.Ntfy.Messages.Clear();
        await nora.Send("PUT", "/api/notify/titles", new ShowTitles(false));
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "Lili asks for Past Lives", "m-1", "r7", About: "")));
        await home.Run<Outbox>();
        Assert.Empty(Assert.Single(home.Ntfy.Messages.Values).Buttons);
    }

    [Fact]
    public async Task A_button_never_answers_what_its_message_did_not_say()
    {
        var desk = new Desk { Wants = "s1 s2" };
        await using var home = await Home.Start(change: s => s.AddSingleton<IRequests>(desk));
        await WithOwnServer(home);
        var phone = home.App.Browser();
        async Task<FakeNtfy.Message> Asked(string text, string? about)
        {
            await home.Run<Outbox>();
            home.Ntfy.Messages.Clear();
            await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], text, "s-1", "r7", About: about)));
            await home.Run<Outbox>();
            return Assert.Single(home.Ntfy.Messages.Values);
        }

        async Task<string> Press(FakeNtfy.Message m, int button) => (await phone.Send("POST", new Uri(m.Buttons[button].Url).AbsolutePath).Problem()).Code;

        // Season 3 is added while it waits. The phone says why its button failed, in place of the old message, and opens the request
        var first = await Asked("Áron asks for Slow Horses", "s1 s2");
        desk.Wants = "s1 s2 s3";
        for (var i = 0; i < 2; i++) Assert.Equal("changed", await Press(first, i));
        await home.Run<Outbox>();
        var why = Assert.Single(home.Ntfy.Messages.Values);
        Assert.Equal((first.Id, "This request has changed", "Open movo to see what it asks for now.", "http://192.168.1.20:6686/requests/r7", 0), (why.Id, why.Title, why.Text, why.Click, why.Buttons.Count));

        // A newer message has its own buttons, and they leave the older ones their reason
        var second = await Asked("Lili asks for Slow Horses", "s1 s2 s3");
        Assert.Equal("changed", await Press(first, 0));
        Assert.Empty(desk.Said);
        Assert.True((await phone.Send("POST", new Uri(second.Buttons[1].Url).AbsolutePath)).IsSuccessStatusCode);
        Assert.Equal(("r7", "nora", false), Assert.Single(desk.Said));

        // Answered on the page, so every button ends
        var third = await Asked("Máté asks for Slow Horses", "s1 s2 s3");
        await home.App.With(async s => { await s.GetRequiredService<Bus>().Say(new RequestMoved("r7", "s-1", RequestState.Asked, RequestState.Approved)); return 0; });
        Assert.Equal("used", await Press(third, 0));

        // Who doesn't say what it is about gets no buttons, and one from before that approves nothing
        Assert.Empty((await Asked("Lili asks for Slow Horses", null)).Buttons);
        var old = await home.App.With(async s => (await OnceLinks.For(s.GetRequiredService<Db>(), "nora", new("", "", "", RequestId: "r7"), "old", "", home.Clock.Now, default))[0].Url);
        Assert.Equal("old", (await phone.Send("POST", old).Problem()).Code);
        Assert.Single(desk.Said);
    }

    [Fact]
    public async Task A_button_stops_working_when_the_person_no_longer_runs_movo()
    {
        var desk = new Desk();
        await using var home = await Home.Start(change: s => s.AddSingleton<IRequests>(desk));
        await home.App.SignIn("Nora", Role.Admin);
        var link = await home.App.With(async s => (await OnceLinks.For(s.GetRequiredService<Db>(), "nora", new("", "", "", RequestId: "r7", Wants: ""), "m", "", home.Clock.Now, default))[0].Url);
        await home.App.With(async s => { (await s.GetRequiredService<Db>().People.FindAsync("nora"))!.Role = Role.Member; return await s.GetRequiredService<Db>().SaveChangesAsync(); });
        Assert.Equal("not-allowed", (await home.App.Browser().Send("POST", link).Problem()).Code);
        Assert.Empty(desk.Said);
    }
}
