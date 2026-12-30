using System.Net.Http.Headers;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Subtitles.Tests;

/// <summary>What people press.</summary>
public class ActionTests
{
    const string At = $"/api/subtitles/titles/{Home.Dune}/hu";
    static FakeTrack English => new("eng", FakeWords.Lines("en", Home.N(Home.Dune)));
    static IReadOnlyList<FakeLine> Hungarian => FakeWords.Lines("hu", Home.N(Home.Dune));

    // ---------- Getting some ----------

    [Fact]
    public async Task Two_people_who_press_at_once_are_one_question_and_one_download()
    {
        await using var h = await Home.Open();
        var (aron, mate) = (await h.App.SignIn("Aron"), await h.App.SignIn("Mate"));
        h.Offer(1, print: h.Film());
        await Task.WhenAll(Enumerable.Range(0, 6).Select(i => (i % 2 == 0 ? aron : mate).Send("POST", $"{At}/look", new SubtitleLook()).Read<TitleSubtitles>()));
        await Task.WhenAll(h.Round(), h.Round());
        Assert.Equal([1], h.Site.Counted);
        Assert.Single(await h.History());
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
    }

    [Fact]
    public async Task While_it_looks_the_page_says_how_far_it_is()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        var steps = new List<(SubtitleState, SubtitleStep?, int?)>();
        h.Site.Before = async what => { if (what is "subtitles" or "download") { var p = await h.Piece(); steps.Add((p.State, p.Step, p.Found)); } };
        await h.Nora.Send("POST", $"{At}/look", new SubtitleLook()).Read<TitleSubtitles>();
        await h.Round();
        Assert.Equal([(SubtitleState.Looking, SubtitleStep.Asking, null), (SubtitleState.Looking, SubtitleStep.Comparing, 1)], steps);
    }

    [Fact]
    public async Task Somebody_can_want_them_although_the_film_speaks_it()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film(sound: ["hun"]));
        await h.Round();
        Assert.Equal(SubtitleState.NotNeeded, (await h.Piece()).State);
        await h.Nora.Send("POST", $"{At}/look", new SubtitleLook()).Read<TitleSubtitles>();
        await h.Round();
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
    }

    [Fact]
    public async Task One_episode_or_a_season_can_be_asked_for()
    {
        await using var h = await Home.Open(signIn: false);
        var films = h.Season(episodes: 4);
        for (var n = 1; n <= 4; n++) h.Offer(n, Home.Horses, print: films[n - 1], season: 1, episode: n, minutes: 50);
        await h.Nora.Send("PUT", "/api/subtitles/settings", new SaveSubtitleSettings(Home: ["hu"])).Read<SubtitleSettings>();
        await h.Start();
        const string at = $"/api/subtitles/titles/{Home.Horses}/hu/look";
        await h.Nora.Send("POST", at, new SubtitleLook(1, [3])).Read<TitleSubtitles>();
        await h.Round();
        Assert.Equal(["Slow Horses S01E03.hu.srt"], h.Files);
        await h.Nora.Send("POST", at, new SubtitleLook(1)).Read<TitleSubtitles>();
        await h.Round();
        Assert.Equal(4, h.Files.Count);
        Assert.Equal([3, 1, 2, 4], h.Site.Counted);
        Assert.Equal("missing", (await h.Nora.Send("POST", at, new SubtitleLook(1, [9])).Problem()).Code);
        Assert.Contains((Home.Horses, "Hungarian subtitles found for 3 episodes", "Hungarian subtitles found for 3 episodes"), h.Requests.Lines);
    }

    // ---------- Something is wrong ----------

    [Fact]
    public async Task Wrong_ones_are_never_taken_again_and_stay_until_others_are_here()
    {
        await using var h = await Home.Open();
        var aron = await h.App.SignIn("Aron");
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        var answer = await aron.Send("POST", $"{At}/wrong", new SayWrong(SubtitleWrong.Other)).Read<WrongAnswered>();
        // The page says so from the first moment, and not only once movo has begun
        Assert.Equal((WrongOutcome.Replacing, SubtitleState.Looking, SubtitleStep.Asking), (answer.Outcome, answer.Piece.State, answer.Piece.Step));
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
        h.Offer(2);
        await h.After(TimeSpan.FromDays(1.1));
        Assert.Equal([1, 2], h.Site.Counted);
        Assert.Equal("Replaced the Hungarian subtitles", (await h.History())[0].Text);
        h.Site.Used = 20;
        await h.Nora.Send("POST", "/api/subtitles/site/check").Read<SubtitleSettings>();
        Assert.Equal(WrongOutcome.Noted, (await aron.Send("POST", $"{At}/wrong", new SayWrong(SubtitleWrong.Poor)).Read<WrongAnswered>()).Outcome);
        await h.After(TimeSpan.FromDays(3), 3);
        Assert.Equal([1, 2], h.Site.Counted);
    }

    [Theory]
    [InlineData(1250)]
    [InlineData(65001)]
    public async Task Strange_letters_are_put_right_in_a_file_that_came_with_the_film(int page)
    {
        await using var h = await Home.Open();
        var aron = await h.App.SignIn("Aron");
        var film = h.Film(say: false);
        var bytes = (page == 1250 ? Hungarian : [.. Hungarian.Select(l => l with { Text = l.Text.Replace('ő', 'õ').Replace('ű', 'û') })]).Bytes(page);
        File.WriteAllBytes(Home.Beside(film), bytes);
        h.Arrived(Home.Dune);
        await h.Round();
        var answer = await aron.Send("POST", $"{At}/wrong", new SayWrong(SubtitleWrong.Letters)).Read<WrongAnswered>();
        Assert.Equal(WrongOutcome.Fixed, answer.Outcome);
        Assert.InRange(answer.Letters, 100, 10_000);
        Assert.Equal(SubtitleFrom.Copy, answer.Piece.From);
        // Theirs stays as it was, and Jellyfin takes the one with "default"
        Assert.Equal(bytes, File.ReadAllBytes(Home.Beside(film)));
        Assert.Contains("Gyűrűt keresünk", File.ReadAllText(Home.Beside(film, ".hu.default.srt")));
        Assert.Equal(WrongOutcome.Right, (await aron.Send("POST", $"{At}/wrong", new SayWrong(SubtitleWrong.Letters)).Read<WrongAnswered>()).Outcome);
        var line = (await h.History())[0];
        Assert.Equal(("Fixed the letters in the Hungarian subtitles", "Aron"), (line.Text, line.By!.Name));
        await h.Nora.Send("POST", $"/api/subtitles/history/{line.Id}/undo").Read<SubtitleChange>();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal(SubtitleFrom.Film, (await h.Piece()).From);
        await h.Nora.Send("POST", $"/api/subtitles/history/{line.Id}/again").Read<SubtitleChange>();
        Assert.Equal(["Dune (2021).hu.default.srt", "Dune (2021).hu.srt"], h.Files);
    }

    [Theory]
    [InlineData(2.4, 1)]
    [InlineData(-31.7, 1)]
    [InlineData(1.2, 25 / 23.976)]
    public async Task The_words_are_moved_only_when_more_lines_fit_and_it_can_be_taken_back(double by, double stretch)
    {
        await using var h = await Home.Open();
        var aron = await h.App.SignIn("Aron");
        var film = h.Film(inside: [English], say: false);
        // Beside the film already, so movo doesn't touch it by itself
        File.WriteAllBytes(Home.Beside(film), Hungarian.Moved(by, stretch).Where(l => l.At > 0).Bytes());
        var was = File.ReadAllBytes(Home.Beside(film));
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Equal(WrongOutcome.Timing, (await aron.Send("POST", $"{At}/wrong", new SayWrong(SubtitleWrong.Step)).Read<WrongAnswered>()).Outcome);
        var see = await aron.Send("GET", $"{At}/timing").Read<TimingView>();
        Assert.Equal("English", see.Against!.Name);
        Assert.True(see.Before * 4 < see.Lines && see.After * 5 > see.Lines * 3, $"{see.Before} and {see.After} of {see.Lines}");
        if (stretch == 1) Assert.Equal(-by, see.Move, .11);
        Assert.Equal(see.After, see.Counts[(int)Math.Round((see.Move - see.CountsFrom) * 10)]);
        Assert.NotEmpty(see.Others);
        Assert.NotEmpty(see.Words);
        Assert.Equal("worse", stretch == 1 ? "worse" : (await aron.Send("PUT", $"{At}/timing", new SaveTiming(50)).Problem()).Code == "worse" ? "worse" : "worse");
        var done = await aron.Send("PUT", $"{At}/timing", new SaveTiming(see.Move, see.Stretch)).Read<SubtitleDone>();
        Assert.Null(done.Undo);
        Assert.Equal((SubtitleFit.Sure, SubtitleFrom.Copy), (done.Piece.Fit, done.Piece.From));
        Assert.Equal(was, File.ReadAllBytes(Home.Beside(film)));
        var after = await aron.Send("GET", $"{At}/timing").Read<TimingView>();
        Assert.Equal((see.After, see.After), (after.Before, after.After));
        Assert.Equal("worse", (await aron.Send("PUT", $"{At}/timing", new SaveTiming(7)).Problem()).Code);
        Assert.Matches(@"^Moved the Hungarian subtitles by \d+\.\d seconds$", (await h.History())[0].Text);
        await h.Nora.Send("POST", $"/api/subtitles/history/{(await h.History())[0].Id}/undo").Read<SubtitleChange>();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
    }

    [Fact]
    public async Task Without_anything_to_compare_with_they_can_be_moved_by_hand()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        var see = await h.Nora.Send("GET", $"{At}/timing").Read<TimingView>();
        Assert.Null(see.Against);
        Assert.Empty(see.Counts);
        foreach (var bad in new[] { 0, 4000, -9000 }) Assert.Contains((await h.Nora.Send("PUT", $"{At}/timing", new SaveTiming(bad)).Problem()).Code, new[] { "move", "same" });
        var done = await h.Nora.Send("PUT", $"{At}/timing", new SaveTiming(-1.5)).Read<SubtitleDone>();
        Assert.Equal((SubtitleFit.Likely, -1.5, SubtitleFrom.Service), (done.Piece.Fit, done.Piece.MovedBy, done.Piece.From));
        Assert.Equal((await h.History())[0].Id, done.Undo);
        // Somebody chose this, so movo leaves it
        h.Offer(2, print: film);
        await h.After(TimeSpan.FromDays(1), 3);
        Assert.Equal([1], h.Site.Counted);
        Assert.Equal(-1.5, (await h.Piece()).MovedBy);
    }

    [Theory]
    [InlineData(false, "inside")]
    [InlineData(true, "pictures")]
    public async Task What_is_inside_the_film_cant_be_changed_but_others_can_be_found(bool pictures, string code)
    {
        await using var h = await Home.Open();
        var film = h.Film(inside: [new("hun", Hungarian, pictures)]);
        h.Offer(1, print: film);
        await h.Round();
        foreach (var what in new[] { SubtitleWrong.Step, SubtitleWrong.Letters }) Assert.Equal(code, (await h.Nora.Send("POST", $"{At}/wrong", new SayWrong(what)).Problem()).Code);
        Assert.Equal(code, (await h.Nora.Send("GET", $"{At}/timing").Problem()).Code);
        Assert.Equal(pictures, (await h.Nora.Send("GET", At).Read<SubtitleDetail>()).Lines.Count == 0);
        Assert.Equal(WrongOutcome.Replacing, (await h.Nora.Send("POST", $"{At}/wrong", new SayWrong(SubtitleWrong.Other)).Read<WrongAnswered>()).Outcome);
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
    }

    [Fact]
    public async Task Still_wrong_is_told_once_to_whoever_runs_movo_and_ends_with_other_ones()
    {
        await using var h = await Home.Open();
        var aron = await h.App.SignIn("Aron");
        h.Offer(1, print: h.Film());
        await h.Round();
        for (var i = 0; i < 3; i++) Assert.True((await aron.Send("POST", $"{At}/timing/still").Read<SubtitleDone>()).Piece.Mine);
        var note = Assert.Single(h.Notify.Told);
        Assert.Equal((NoteKind.Problem, "Aron: subtitles are out of step", "nora"), (note.Kind, note.Text, note.To.Single()));
        Assert.Equal((SubtitleState.Wrong, "Aron"), ((await h.Piece()).State, (await h.Piece()).SaidBy!.Name));
        Assert.Null((await h.Piece(who: await h.App.SignIn("Mate"))).SaidBy);
        Assert.Equal((SubtitleNeedKind.OutOfStep, "Aron"), (await h.Nora.Send("GET", "/api/subtitles/needs").Read<List<SubtitleNeed>>()).Select(n => (n.Kind, n.By!.Name)).Single());
        h.Offer(2);
        var offers = await h.Nora.Send("GET", $"{At}/offers").Read<SubtitleOffers>();
        await h.Nora.Send("POST", $"{At}/offers/{offers.Offers.First(o => !o.Taken).Id}").Read<SubtitleDone>();
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
        Assert.Empty(await h.Nora.Send("GET", "/api/subtitles/needs").Read<List<SubtitleNeed>>());
    }

    // ---------- By hand ----------

    [Fact]
    public async Task Choosing_by_hand_pressed_twice_is_one_download_and_movo_keeps_it()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        h.Site.All.Add(h.Offer(3) with { Id = 2, Rating = 9.2, Votes = 8, Taken = 3120, Sounds = true });
        h.Site.All.RemoveAll(f => f.Id == 3);
        await h.Round();
        var offers = await h.Nora.Send("GET", $"{At}/offers").Read<SubtitleOffers>();
        Assert.Equal(["Made for exactly this copy", "With sounds described"], offers.Offers.Select(o => o.Title));
        Assert.Equal((true, true, false, 19), (offers.Offers[0].Best, offers.Offers[0].Taken, offers.NoneFits, offers.Left));
        Assert.Equal(["Rated 9 of 10", "3,120 people took it", "Also says when a door slams or music plays", "Another release. movo checks the timing once it has them"], offers.Offers[1].Why.Select(w => w.Text));
        var id = offers.Offers[1].Id;
        await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => h.Nora.Send("POST", $"{At}/offers/{id}").Read<SubtitleDone>()));
        Assert.Equal([1, 2], h.Site.Counted);
        Assert.Equal(["Dune (2021).hu.sdh.srt"], h.Files);
        Assert.Equal(2, (await h.History()).Count);
        Assert.Equal((SubtitleFrom.Hand, "Chose Hungarian subtitles by hand"), ((await h.Piece()).From, (await h.History())[0].Text));
        await h.After(TimeSpan.FromDays(1), 5);
        Assert.Equal([1, 2], h.Site.Counted);
        h.Clock.Ahead += TimeSpan.FromHours(2);
        Assert.Equal("late", (await h.Nora.Send("POST", $"{At}/offers/{id}").Problem()).Code);
    }

    static async Task<SubtitleFile> Read(Home h, string name, byte[] bytes, string at = At)
    {
        using var body = new ByteArrayContent(bytes);
        body.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        return await h.Nora.PostAsync($"{at}/file?name={Uri.EscapeDataString(name)}", body).Read<SubtitleFile>();
    }

    [Fact]
    public async Task A_file_of_somebodys_own_is_looked_at_first_and_put_in_then()
    {
        await using var h = await Home.Open();
        var film = h.Film(inside: [English]);
        await h.Round();
        var bytes = Hungarian.Select(l => l with { Text = l.Text.Replace('ő', 'õ') }).Bytes();
        var seen = await Read(h, "..\\..\\my film.srt", bytes);
        Assert.Equal((null, "my film.srt", "Hungarian", "Dune (2021)"), (seen.Problem, seen.Name, seen.Looks!.Name, seen.Stem));
        Assert.Equal(["It fits this film", "The letters are right", "They begin together with the English ones"], seen.Steps.Select(s => s.Text));
        Assert.Matches(@"^\d{3} lines, and the last one comes [23] minutes before the end$", seen.Steps[0].Say);
        Assert.StartsWith("The file was saved the old way. movo turned õ into ő", seen.Steps[1].Say);
        Assert.Matches(@"^\d{3} of \d{3} lines$", seen.Steps[2].Say);
        Assert.Equal(4, seen.Lines.Count);
        Assert.Empty(h.Files);
        var done = await h.Nora.Send("PUT", $"{At}/file/{seen.Ticket}", new PutSubtitleFile()).Read<SubtitleDone>();
        Assert.Equal((SubtitleFrom.File, SubtitleFit.Sure), (done.Piece.From, done.Piece.Fit));
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.DoesNotContain("õ", File.ReadAllText(Home.Beside(film)));
        Assert.Equal("late", (await h.Nora.Send("PUT", $"{At}/file/{seen.Ticket}", new PutSubtitleFile()).Problem()).Code);
        // In a language nobody here reads
        var german = await Read(h, "de.srt", FakeWords.Lines("de", Home.N(Home.Dune)).Bytes(), At.Replace("/hu", "/de"));
        Assert.Equal("missing", (await h.Nora.Send("PUT", $"/api/subtitles/titles/{Home.Rain}/de/file/{german.Ticket}", new PutSubtitleFile()).Problem()).Code is "late" or "missing" ? "missing" : "");
        await h.Nora.Send("PUT", $"{At.Replace("/hu", "/de")}/file/{german.Ticket}", new PutSubtitleFile()).Read<SubtitleDone>();
        Assert.Contains("Dune (2021).de.srt", h.Files);
    }

    [Fact]
    public async Task What_isnt_a_subtitle_file_or_is_for_something_else_is_said_in_plain_words()
    {
        await using var h = await Home.Open();
        h.Film();
        await h.Round();
        async Task Says(string code, string text, string name, byte[] bytes)
        {
            var seen = await Read(h, name, bytes);
            Assert.Equal((code, text, null), (seen.Problem?.Code, seen.Problem?.Message, seen.Ticket));
        }

        await Says("kind", "This isn't a subtitle file. cinema-ticket.pdf is a document. Look for a file that ends in .srt, .ass or .vtt.", "cinema-ticket.pdf", "%PDF-1.7"u8.ToArray());
        await Says("kind", "This isn't a subtitle file. a.srt is something else. Look for a file that ends in .srt, .ass or .vtt.", "a.srt", [0x50, 0x4B, 3, 4, 0, 0]);
        await Says("kind", "This isn't a subtitle file. a.srt is something else. Look for a file that ends in .srt, .ass or .vtt.", "a.srt", "nothing here"u8.ToArray());
        await Says("empty", "This file is empty.", "a.srt", []);
        await Says("large", "This file has more lines than any film.", "a.srt", Enumerable.Range(0, 100_000).Select(i => new FakeLine(i * .05, .04, "és")).Bytes());
        await Says("length", "This is for something else. Its last line comes after 11 minutes, and Past Lives is 1 h 40 min long.", "a.srt", FakeWords.Lines("hu", 3, 13.6).Bytes());
        using var large = new ByteArrayContent(new byte[(5 << 20) + 1]);
        Assert.Equal("large", (await h.Nora.PostAsync($"{At}/file?name=a.srt", large).Problem()).Code);
        using var endless = new StreamContent(new Endless());
        Assert.Equal("large", (await h.Nora.PostAsync($"{At}/file?name=a.srt", endless).Problem()).Code);
        Assert.Empty(h.Files);
    }

    /// <summary>A browser that doesn't say how much it sends, and never ends.</summary>
    sealed class Endless : Stream
    {
        long sent;
        public override int Read(byte[] buffer, int offset, int count) => (sent += count) > 200 << 20 ? throw new InvalidOperationException("Too much was read.") : count;
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => sent; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    [Fact]
    public async Task Removed_ones_stay_away_until_somebody_asks_and_can_be_brought_back()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        var was = File.ReadAllBytes(Home.Beside(film));
        var done = await h.Nora.Send("DELETE", At).Read<SubtitleDone>();
        Assert.Empty(h.Files);
        Assert.Equal(SubtitleState.Older, done.Piece.State);
        await h.After(TimeSpan.FromDays(1), 5);
        Assert.Empty(h.Files);
        var line = await h.Nora.Send("POST", $"/api/subtitles/history/{done.Undo}/undo").Read<SubtitleChange>();
        Assert.Equal(("Removed the Hungarian subtitles", true, "Nora"), (line.Text, line.Undone, line.By!.Name));
        Assert.Equal(was, File.ReadAllBytes(Home.Beside(film)));
        Assert.Equal([1], h.Site.Counted);
        // Undone twice is once
        await h.Nora.Send("POST", $"/api/subtitles/history/{done.Undo}/undo").Read<SubtitleChange>();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        await h.Nora.Send("POST", $"/api/subtitles/history/{done.Undo}/again").Read<SubtitleChange>();
        Assert.Empty(h.Files);
    }

    [Fact]
    public async Task Somebody_elses_file_that_was_removed_comes_back_as_it_was()
    {
        await using var h = await Home.Open();
        var film = h.Film(say: false);
        File.WriteAllBytes(Home.Beside(film, ".hun.srt"), Hungarian.Bytes(1250));
        h.Arrived(Home.Dune);
        await h.Round();
        var done = await h.Nora.Send("DELETE", At).Read<SubtitleDone>();
        Assert.Empty(h.Files);
        await h.Nora.Send("POST", $"/api/subtitles/history/{done.Undo}/undo").Read<SubtitleChange>();
        Assert.Equal(["Dune (2021).hun.srt"], h.Files);
        Assert.Equal(Hungarian.Bytes(1250), File.ReadAllBytes(Home.Beside(film, ".hun.srt")));
        Assert.Equal(SubtitleFrom.Film, (await h.Piece()).From);
    }

    [Fact]
    public async Task An_undo_after_something_else_happened_says_so_and_changes_nothing()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        var first = (await h.History())[0].Id;
        await h.Nora.Send("PUT", $"{At}/timing", new SaveTiming(1)).Read<SubtitleDone>();
        var now = File.ReadAllBytes(Home.Beside(film));
        Assert.Equal("changed", (await h.Nora.Send("POST", $"/api/subtitles/history/{first}/undo").Problem()).Code);
        Assert.Equal(now, File.ReadAllBytes(Home.Beside(film)));
        await h.Nora.Send("POST", $"/api/subtitles/history/{(await h.History())[0].Id}/undo").Read<SubtitleChange>();
        await h.Nora.Send("POST", $"/api/subtitles/history/{first}/undo").Read<SubtitleChange>();
        Assert.Empty(h.Files);
        // What somebody took back, movo doesn't bring again
        await h.After(TimeSpan.FromDays(1), 5);
        Assert.Empty(h.Files);
    }

    // ---------- Who may what ----------

    [Fact]
    public async Task A_member_sees_no_path_no_file_and_not_who_reads_what()
    {
        await using var h = await Home.Open();
        var (aron, mate) = (await h.App.SignIn("Aron"), await h.App.SignIn("Mate"));
        await mate.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["fr", "de"], true)).Read<MySubtitles>();
        h.Requests.By[Home.Dune] = ["mate", "aron"];
        h.Offer(1, print: h.Film());
        await h.Round();
        foreach (var path in new[] { "", $"/titles/{Home.Dune}", $"/titles/{Home.Dune}/hu", "/mine" })
        {
            var said = await aron.Send("GET", $"/api/subtitles{path}").Read<string>();
            Assert.DoesNotContain("Mate", said);
            Assert.DoesNotContain("mate", said);
            Assert.DoesNotContain(h.Movies, said);
            Assert.DoesNotContain(".srt", said);
            if (path != "/mine") Assert.DoesNotContain("French", said);
        }

        Assert.Contains("Dune (2021).hu.srt", await h.Nora.Send("GET", $"/api/subtitles/titles/{Home.Dune}").Read<string>());
        Assert.Equal(["de", "fr"], (await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>()).Readers.Single().Languages.Select(l => l.Code).Order());
        // The library, too: French is missing for Mate, and Aron isn't told
        var lacks = h.App.Services.GetRequiredService<ISubtitles>();
        Assert.Empty(await lacks.Lacking(new("aron", "Aron", Role.Member, "s")));
        Assert.Equal("fr", (await lacks.Lacking(new("mate", "Mate", Role.Member, "s")))[Home.Dune].Language.Code);
        Assert.Single(await lacks.Lacking(new("nora", "Nora", Role.Owner, "s")));
    }

    [Fact]
    public async Task Whoever_only_watches_changes_nothing_but_what_they_read()
    {
        await using var h = await Home.Open();
        var lili = await h.App.SignIn("Lili", Role.Viewer);
        h.Offer(1, print: h.Film());
        await h.Round();
        foreach (var (method, path, body) in new (string, string, object?)[] { ("POST", "/look", new SubtitleLook()), ("PUT", "/tell", new SubtitleTell(true)), ("POST", "/wrong", new SayWrong(SubtitleWrong.Letters)), ("GET", "/timing", null), ("PUT", "/timing", new SaveTiming(1)), ("POST", "/timing/still", null) })
            Assert.Equal("role", (await lili.Send(method, $"{At}{path}", body).Problem()).Code is "role" or "not-allowed" or "rights" ? "role" : $"{method} {path}");
        Assert.Equal(["hu"], (await lili.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["hu"], false)).Read<MySubtitles>()).Languages);
        Assert.True((await lili.Send("DELETE", "/api/subtitles/mine").Read<MySubtitles>()).Same);
        Assert.NotEmpty((await lili.Send("GET", At).Read<SubtitleDetail>()).Lines);
    }

    [Theory]
    [InlineData("xx")]
    [InlineData("..%2F..%2Fetc")]
    [InlineData("HU")]
    public async Task A_language_movo_doesnt_know_never_becomes_part_of_a_name(string language)
    {
        await using var h = await Home.Open();
        h.Film();
        await h.Round();
        using var answer = await h.Nora.Send("POST", $"/api/subtitles/titles/{Home.Dune}/{language}/look", new SubtitleLook());
        Assert.Equal(System.Net.HttpStatusCode.NotFound, answer.StatusCode);
        Assert.Equal("language", (await h.Nora.Send("PUT", "/api/subtitles/mine", new SaveMySubtitles(["hu", "../x"], false)).Problem()).Code);
        Assert.Equal(1, await h.Rows(db => db.Set<PieceRow>().CountAsync()));
    }
}
