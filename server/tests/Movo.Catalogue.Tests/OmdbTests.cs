using System.Diagnostics;
using System.Net;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Catalogue.Tests;

/// <summary>Rotten Tomatoes and Metacritic through OMDb, with a key of the home: when movo asks, how often, and where the key never shows up.</summary>
public sealed class OmdbTests
{
    const string Key = "a1b2c3d4e5";
    static Score? Of(TitleView t, ScoreFrom from) => t.Scores.SingleOrDefault(s => s.From == from);
    static int Fresh(int id) => FakeOmdb.Tomatoes(FakeTmdb.Titles.Single(t => t.Id == id));
    static int Critics(int id) => FakeOmdb.Critics(FakeTmdb.Titles.Single(t => t.Id == id));

    static async Task<Fair> With(string key = Key)
    {
        var fair = await Fair.Start();
        await fair.UseKey(key);
        fair.Omdb.Asked.Clear();
        return fair;
    }

    [Fact]
    public async Task Without_a_key_nobody_is_asked()
    {
        await using var fair = await Fair.Start();
        var page = await fair.Later("m-101");
        Assert.Equal([ScoreFrom.Tmdb], page.Scores.Select(s => s.From));
        Assert.Empty(fair.Omdb.Asked);
        Assert.Equal(new OmdbView(true, ScoresState.Missing, null, false, 0, 900, null), (await fair.View()).Omdb);
    }

    [Fact]
    public async Task The_page_comes_first_and_the_scores_follow()
    {
        await using var fair = await With();
        var release = new TaskCompletionSource();
        fair.Omdb.Before = () => release.Task;
        var clock = Stopwatch.StartNew();
        Assert.Null(Of(await fair.Page("m-104"), ScoreFrom.RottenTomatoes));
        // Two more people on the same page
        await Task.WhenAll(fair.Page("m-104"), fair.Page("m-104"));
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(5), $"{clock.ElapsedMilliseconds} ms");
        fair.Told.Topics.Clear();
        release.SetResult();
        await fair.Settled();
        Assert.Contains("titles", fair.Told.Topics);

        var page = await fair.Page("m-104");
        Assert.Equal([ScoreFrom.Imdb, ScoreFrom.RottenTomatoes, ScoreFrom.Metacritic], page.Scores.Select(s => s.From));
        // Until IMDb's own file is here, OMDb's word for it counts
        Assert.Equal(new Score(ScoreFrom.Imdb, 5.1, 10, 9, "https://www.imdb.com/title/tt9000104/"), page.Scores[0]);
        Assert.Equal(new Score(ScoreFrom.RottenTomatoes, Fresh(104), 100, null, "https://www.rottentomatoes.com/m/made_up_104/"), page.Scores[1]);
        Assert.Equal(new Score(ScoreFrom.Metacritic, Critics(104), 100, null, "https://www.metacritic.com/search/Glass%20Orchard/"), page.Scores[2]);
        Assert.Equal([Omdb.Credit], page.ScoreCredits);
        Assert.Equal("Won 4 Oscars", page.Awards);
        Assert.Equal("tt9000104", Assert.Single(fair.Omdb.Asked));

        // Where OMDb doesn't name the page, a search for it. And not everything is at Rotten Tomatoes
        Assert.Equal("https://www.rottentomatoes.com/search?search=The%20Quiet%20Harbor", Of(await fair.Later("m-101"), ScoreFrom.RottenTomatoes)!.Url);
        Assert.Null(Of(await fair.Later("m-105"), ScoreFrom.RottenTomatoes));
        Assert.NotNull(Of(await fair.Page("m-105"), ScoreFrom.Metacritic));

        // IMDb's own file wins, and then both have to be named
        await fair.Look();
        page = await fair.Page("m-104");
        Assert.Equal(FakeImdb.Score(FakeTmdb.Titles.Single(t => t.Id == 104), 1), Of(page, ScoreFrom.Imdb)!.Value);
        Assert.Equal([Imdb.Credit, Omdb.Credit], page.ScoreCredits);
    }

    [Fact]
    public async Task The_best_rated_say_which_prizes_they_have_as_far_as_movo_has_heard()
    {
        await using var fair = await With();
        var (catalogue, who) = (fair.App.Services.GetRequiredService<ICatalogue>(), new Caller("aron", "Aron", Role.Member, ""));
        // Somebody opened three of them, and one has won nothing. movo knows the fourth, but nobody has looked at its page
        Assert.Equal("Won 4 Oscars", (await fair.Later("m-104")).Awards);
        Assert.Equal("3 wins and 5 nominations", (await fair.Later("m-101")).Awards);
        Assert.Null((await fair.Later("m-103")).Awards);
        await catalogue.Title("m-108");
        await fair.Rows(async db =>
        {
            foreach (var id in new[] { "m-104", "m-101", "m-103", "m-108" }) db.Add(new HeldTitle { TitleId = id, Kind = TitleKind.Movie, Name = id, AddedAt = fair.Clock.Now, FoundAt = fair.Clock.Now });
            return await db.SaveChangesAsync();
        });
        fair.Omdb.Asked.Clear();
        async Task<string> Prizes() => string.Join(' ', (await catalogue.Best(60, [], who)).OrderBy(t => t.Id).Select(t => $"{t.Id}:{t.Awards}"));
        Assert.Equal("m-101:3 wins and 5 nominations m-103: m-104:Won 4 Oscars m-108:", await Prizes());
        await fair.Settled();
        Assert.Empty(fair.Omdb.Asked);
        // Turned off, movo says nothing of it, although it still has it
        var nora = await fair.Nora();
        foreach (var (on, says) in new[] { (false, "m-101: m-103: m-104: m-108:"), (true, "m-101:3 wins and 5 nominations m-103: m-104:Won 4 Oscars m-108:") })
        {
            Assert.Equal(on, (await nora.Send("PUT", "/api/catalogue/scores", new ScoresSwitch(null, on)).Read<ScoresView>()).Omdb.On);
            Assert.Equal(says, await Prizes());
        }

        // Without the key nothing of it is left
        Assert.Equal(HttpStatusCode.OK, (await (await fair.Nora()).SendAsync(new(HttpMethod.Delete, "/api/catalogue/scores/key"))).StatusCode);
        Assert.Equal("m-101: m-103: m-104: m-108:", await Prizes());
    }

    [Fact]
    public async Task Nothing_but_opening_a_page_asks()
    {
        await using var fair = await With();
        var nora = await fair.Nora();
        foreach (var path in new[] { "/api/discover", "/api/discover/search?q=quiet", "/api/discover/known", "/api/titles/m-101/like", "/api/titles/m-101/alike", "/api/discover/rows/trending", "/api/discover/rows/soon", "/api/titles/m-115/collection", "/api/titles/s-201/seasons/1", "/api/library", "/api/catalogue/scores" }) using (var answer = await nora.GetAsync(path)) Assert.True(answer.IsSuccessStatusCode, path);
        await fair.Look();
        await fair.Settled();
        Assert.Empty(fair.Omdb.Asked);
    }

    [Theory]
    [InlineData("m-101", 7)]
    [InlineData("m-112", 7)]
    public async Task Keeps_an_answer_for_a_week(string id, int days)
    {
        await using var fair = await With();
        await fair.Later(id);
        fair.Clock.Now = fair.Clock.Now.AddDays(days).AddMinutes(-1);
        await fair.Later(id);
        Assert.Single(fair.Omdb.Asked);

        // Old, so it is shown and asked for again. A page never goes back to nothing
        fair.Omdb.More = 1;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        var page = await fair.Page(id);
        Assert.Equal((Critics(int.Parse(id[2..])), (DateTimeOffset?)null), (Of(page, ScoreFrom.Metacritic)!.Value, Of(page, ScoreFrom.Metacritic)!.OldSince));
        await fair.Settled();
        Assert.Equal(Critics(int.Parse(id[2..])) + 1, Of(await fair.Page(id), ScoreFrom.Metacritic)!.Value);
        Assert.Equal(2, fair.Omdb.Asked.Count);

        // The same again changes nothing on any page
        fair.Clock.Now = fair.Clock.Now.AddDays(days);
        fair.Told.Topics.Clear();
        await fair.Later(id);
        Assert.Equal((3, 0), (fair.Omdb.Asked.Count, fair.Told.Of("titles")));

        // For a while nobody answers
        var since = fair.Clock.Now;
        fair.Omdb.Down = true;
        fair.Clock.Now = since.AddDays(days * 2);
        Assert.Equal(since, Of(await fair.Later(id), ScoreFrom.Metacritic)!.OldSince);
    }

    [Fact]
    public async Task Asks_every_day_about_a_film_of_this_year()
    {
        await using var fair = await With();
        // Film 129 is from 2024
        fair.Clock.Now = new(2024, 12, 1, 12, 0, 0, TimeSpan.Zero);
        await fair.Later("m-129");
        fair.Clock.Now = fair.Clock.Now.AddHours(23);
        await fair.Later("m-129");
        Assert.Single(fair.Omdb.Asked);
        fair.Clock.Now = fair.Clock.Now.AddHours(1);
        await fair.Later("m-129");
        Assert.Equal(2, fair.Omdb.Asked.Count);
    }

    [Fact]
    public async Task A_title_OMDb_does_not_know_is_asked_about_once_a_week_too()
    {
        await using var fair = await With();
        // Nobody has rated film 130 yet
        Assert.Empty((await fair.Later("m-130")).Scores);
        await fair.Later("m-130");
        Assert.Single(fair.Omdb.Asked);
        Assert.Equal(ScoresState.Fine, (await fair.View()).Omdb.State);
    }

    // ---------- How often ----------

    [Fact]
    public async Task Stops_at_nine_hundred_a_day_and_goes_on_the_next()
    {
        await using var fair = await With();
        Assert.Equal((1, 900), ((await fair.View()).Omdb.Asked, (await fair.View()).Omdb.Most));
        await fair.Rows(async db => { await new Settings(db).Save(new OmdbUse { Day = new(2026, 12, 28), Asked = 898 }); return 0; });
        // Many at once don't get past it either
        await Task.WhenAll(Enumerable.Range(101, 8).Select(id => fair.Page($"m-{id}")));
        await fair.Settled();
        Assert.Equal(2, fair.Omdb.Asked.Count);
        var view = (await fair.View()).Omdb;
        Assert.Equal((ScoresState.UsedUp, 900), (view.State, view.Asked));
        Assert.Contains("900", view.Says);

        // A restart doesn't begin at nothing
        await fair.Restart();
        await fair.Later("m-110");
        Assert.Equal((2, ScoresState.UsedUp), (fair.Omdb.Asked.Count, (await fair.View()).Omdb.State));
        fair.Clock.Now = new(2026, 12, 28, 23, 59, 0, TimeSpan.Zero);
        await fair.Later("m-110");
        Assert.Equal(2, fair.Omdb.Asked.Count);
        fair.Clock.Now = new(2026, 12, 29, 0, 0, 0, TimeSpan.Zero);
        Assert.NotNull(Of(await fair.Later("m-110"), ScoreFrom.Metacritic));
        Assert.Equal((ScoresState.Fine, 1), ((await fair.View()).Omdb.State, (await fair.View()).Omdb.Asked));
    }

    [Fact]
    public async Task When_the_key_has_no_questions_left_movo_waits_for_the_next_day()
    {
        await using var fair = await With();
        await fair.Later("m-101");
        fair.Omdb.Empty = true;
        await fair.Later("m-102");
        await fair.Later("m-103");
        Assert.Equal(2, fair.Omdb.Asked.Count);
        var view = (await fair.View()).Omdb;
        Assert.Equal(ScoresState.UsedUp, view.State);
        Assert.Contains("no questions left", view.Says);
        // What it knows is still there
        Assert.NotNull(Of(await fair.Page("m-101"), ScoreFrom.Metacritic));
        fair.Omdb.Empty = false;
        fair.Clock.Now = fair.Clock.Now.AddDays(1);
        Assert.NotNull(Of(await fair.Later("m-102"), ScoreFrom.Metacritic));
        Assert.Equal((ScoresState.Fine, (string?)null), ((await fair.View()).Omdb.State, (await fair.View()).Omdb.Says));
    }

    [Fact]
    public async Task A_key_that_is_refused_later_is_said_and_not_tried_for_every_page()
    {
        await using var fair = await With();
        fair.Omdb.Refuses = true;
        fair.Told.Topics.Clear();
        foreach (var id in new[] { 101, 102, 103, 104 }) await fair.Later($"m-{id}");
        Assert.Single(fair.Omdb.Asked);
        Assert.Contains("settings", fair.Told.Topics);
        var view = (await fair.View()).Omdb;
        Assert.Equal((ScoresState.Refused, "••••••••"), (view.State, view.Key));
        Assert.Contains("doesn't accept this key", view.Says);
        // Also after a restart, without asking for it
        await fair.Restart();
        Assert.Equal(ScoresState.Refused, (await fair.View()).Omdb.State);
        Assert.Single(fair.Omdb.Asked);

        fair.Omdb.Refuses = false;
        await fair.UseKey("another1key2");
        Assert.Equal((ScoresState.Fine, "••••••••key2"), ((await fair.View()).Omdb.State, (await fair.View()).Omdb.Key));
        Assert.NotNull(Of(await fair.Later("m-101"), ScoreFrom.Metacritic));
    }

    [Fact]
    public async Task Without_an_answer_it_tries_again_in_two_minutes()
    {
        await using var fair = await With();
        fair.Omdb.Down = true;
        await fair.Later("m-101");
        await fair.Later("m-102");
        Assert.Single(fair.Omdb.Asked);
        var view = (await fair.View()).Omdb;
        Assert.Equal(ScoresState.Away, view.State);
        Assert.Contains("doesn't answer", view.Says);
        fair.Omdb.Down = false;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(2);
        Assert.NotNull(Of(await fair.Later("m-102"), ScoreFrom.Metacritic));
        Assert.Equal(ScoresState.Fine, (await fair.View()).Omdb.State);
    }

    // ---------- What it may answer ----------

    [Theory]
    [InlineData("a page")]
    [InlineData("a page that says 401")]
    [InlineData("nothing")]
    [InlineData("a list")]
    [InlineData("huge")]
    [InlineData("elsewhere")]
    [InlineData("the line breaks")]
    public async Task Nonsense_is_no_answer_and_no_fault_of_the_key(string what)
    {
        await using var fair = await With();
        fair.Omdb.Instead = async c =>
        {
            switch (what)
            {
                case "a page": await c.Response.WriteAsync("<html>Checking your browser</html>"); break;
                case "a page that says 401": c.Response.StatusCode = 401; await c.Response.WriteAsync("<html>Sign in to the hotel's network</html>"); break;
                case "a list": await c.Response.WriteAsync("[1, 2, 3]"); break;
                case "huge": for (var i = 0; i < 40; i++) await c.Response.Body.WriteAsync(new byte[100_000]); break;
                case "elsewhere": c.Response.Redirect($"{fair.ElsewhereAt}?apikey={c.Request.Query["apikey"]}"); break;
                case "the line breaks": c.Response.ContentLength = 500; await c.Response.WriteAsync("{\"Response\":"); c.Abort(); break;
            }
        };
        Assert.Equal([ScoreFrom.Tmdb], (await fair.Later("m-101")).Scores.Select(s => s.From));
        Assert.Equal(ScoresState.Away, (await fair.View()).Omdb.State);
        Assert.Empty(fair.Elsewhere);
        Assert.Equal(0, await fair.Rows(db => db.Set<Answer>().CountAsync(a => a.Key.StartsWith("omdb/"))));
        Assert.DoesNotContain(fair.Log.All, l => l.Contains(Key, StringComparison.OrdinalIgnoreCase));
    }

    [Theory]
    // About another title
    [InlineData("""{"Response":"True","imdbID":"tt9999999","Metascore":"50","Ratings":[{"Source":"Rotten Tomatoes","Value":"50%"}]}""", null, null, null)]
    [InlineData("""{"Response":"True","imdbID":"tt9000101","Metascore":"N/A","imdbRating":"N/A","imdbVotes":"N/A","Ratings":[]}""", null, null, null)]
    [InlineData("""{"Response":"True","imdbID":"tt9000101","Metascore":"101","imdbRating":"11","Ratings":[null,{"Source":null},{"Source":"Rotten Tomatoes","Value":"900%"},{"Source":"Metacritic","Value":"-4/100"}]}""", null, null, null)]
    [InlineData("""{"Response":"True","imdbID":"tt9000101","Metascore":"64","Ratings":[{"Source":"Rotten Tomatoes","Value":"0%"}],"tomatoURL":"javascript:alert(1)"}""", 0, 64, "https://www.rottentomatoes.com/search?search=The%20Quiet%20Harbor")]
    [InlineData("""{"Response":"True","imdbID":"tt9000101","Ratings":[{"Source":"Rotten Tomatoes","Value":"100%"}],"tomatoURL":"https://www.rottentomatoes.com.example.org/m/x"}""", 100, null, "https://www.rottentomatoes.com/search?search=The%20Quiet%20Harbor")]
    [InlineData("""{"Response":"True","imdbID":"tt9000101","Ratings":[{"Source":"Rotten Tomatoes","Value":"77%"}],"tomatoURL":"https://somebody:x@www.rottentomatoes.com/m/x"}""", 77, null, "https://www.rottentomatoes.com/search?search=The%20Quiet%20Harbor")]
    [InlineData("""{"Response":"True","imdbID":"tt9000101","Ratings":[{"Source":"Rotten Tomatoes","Value":"77%"}],"tomatoURL":"http://www.rottentomatoes.com/m/x/?ref=1"}""", 77, null, "https://www.rottentomatoes.com/m/x/")]
    public async Task Takes_only_what_a_score_can_be(string says, int? tomatoes, int? critics, string? link)
    {
        await using var fair = await With();
        fair.Omdb.Instead = c => c.Response.WriteAsync(says);
        var page = await fair.Later("m-101");
        Assert.Equal((tomatoes, critics, link, (double?)null), ((int?)Of(page, ScoreFrom.RottenTomatoes)?.Value, (int?)Of(page, ScoreFrom.Metacritic)?.Value, Of(page, ScoreFrom.RottenTomatoes)?.Url, Of(page, ScoreFrom.Imdb)?.Value));
        Assert.Equal(tomatoes is null ? 0 : 1, page.ScoreCredits.Count);
    }

    // ---------- The key ----------

    [Fact]
    public async Task The_key_is_tried_locked_and_never_written_down()
    {
        await using var fair = await Fair.Start();
        var nora = await fair.Nora();
        async Task<ProblemView> No(string key) => await nora.Send("PUT", "/api/catalogue/scores/key", new OmdbKey(key)).Problem();
        foreach (var odd in new[] { "", "abc", "with a space", "http://www.omdbapi.com/?apikey=a1b2c3d4", "a1b2c3d4&i=tt1", new string('a', 65) })
        {
            var p = await No(odd);
            Assert.Equal(("key", "key"), (p.Code, p.Field));
        }

        Assert.Empty(fair.Omdb.Asked);
        var wrong = await No("wrongkey1");
        Assert.Equal(("refused", "key"), (wrong.Code, wrong.Field));
        Assert.Equal("OMDb doesn't accept this key. Did you press the link in their email?", wrong.Message);
        fair.Omdb.Down = true;
        Assert.Equal("away", (await No(Key)).Code);
        fair.Omdb.Down = false;
        Assert.Equal(ScoresState.Missing, (await fair.View()).Omdb.State);

        var view = (await fair.UseKey($"  {Key}\n")).Omdb;
        Assert.Equal((ScoresState.Fine, "••••••••", 1), (view.State, view.Key, view.Asked));
        await fair.Later("m-101");
        // A key that has no questions left today is still the right key
        Assert.Equal(ScoresState.UsedUp, (await fair.UseKey("empty12345678")).Omdb.State);
        // Asked is what this day has had, whichever key it was
        Assert.Equal(4, (await fair.UseKey(Key)).Omdb.Asked);
        fair.Omdb.Down = true;
        await fair.Later("m-102");

        // Not in the database, not in the log at any level, not in what an admin gets
        Assert.Contains(fair.Log.All, l => l.Contains("OMDb answered 522"));
        Assert.DoesNotContain(fair.Log.All, l => l.Contains(Key, StringComparison.OrdinalIgnoreCase) || l.Contains("empty12345678") || l.Contains("wrongkey1"));
        Assert.DoesNotContain(await fair.Rows(db => db.Settings.Select(s => s.Json).ToListAsync()), j => j.Contains(Key));
        await fair.App.DisposeAsync();
        foreach (var file in Directory.GetFiles(fair.Data, "*", SearchOption.AllDirectories)) Assert.DoesNotContain(Key, System.Text.Encoding.Latin1.GetString(await File.ReadAllBytesAsync(file)));
        await fair.Again();
    }

    [Fact]
    public async Task Only_people_who_run_movo_see_and_change_it()
    {
        await using var fair = await With();
        var (admin, aron, vera) = (await fair.App.SignIn("Adam", Role.Admin), await fair.App.SignIn("Aron"), await fair.App.SignIn("Vera", Role.Viewer));
        Assert.Equal(ScoresState.Fine, (await admin.Send("GET", "/api/catalogue/scores").Read<ScoresView>()).Omdb.State);
        Assert.Equal(ScoresState.Fine, (await admin.Send("PUT", "/api/catalogue/scores/key", new OmdbKey("adams1key")).Read<ScoresView>()).Omdb.State);
        foreach (var somebody in new[] { aron, vera })
            foreach (var (method, path, body) in new (string, string, object?)[] { ("GET", "", null), ("PUT", "", new ScoresSwitch(false, false)), ("PUT", "/key", new OmdbKey("their1own1key")), ("DELETE", "/key", null) })
                Assert.Equal("not-allowed", (await somebody.Send(method, $"/api/catalogue/scores{path}", body).Problem()).Code);
        Assert.Equal("signed-out", (await fair.App.Browser().Send("GET", "/api/catalogue/scores").Problem()).Code);
        Assert.Equal((true, true), ((await fair.View()).Imdb.On, (await fair.View()).Omdb.On));
        // They still see the scores themselves, and never whose key it is
        Assert.NotNull(Of(await fair.Later("m-101"), ScoreFrom.Metacritic));
    }

    [Fact]
    public async Task Taking_the_key_away_takes_what_it_brought()
    {
        await using var fair = await With();
        await fair.Later("m-101");
        var nora = await fair.Nora();

        // Turned off it asks nothing and shows nothing, and keeps the key
        Assert.Equal((false, ScoresState.Off, "••••••••"), (await nora.Send("PUT", "/api/catalogue/scores", new ScoresSwitch(null, false)).Read<ScoresView>()).Omdb is var off ? (off.On, off.State, off.Key) : default);
        Assert.Null(Of(await fair.Later("m-102"), ScoreFrom.Metacritic));
        Assert.Null(Of(await fair.Later("m-101"), ScoreFrom.Metacritic));
        Assert.Single(fair.Omdb.Asked);
        await nora.Send("PUT", "/api/catalogue/scores", new ScoresSwitch(null, true)).Read<ScoresView>();
        Assert.NotNull(Of(await fair.Page("m-101"), ScoreFrom.Metacritic));

        // One answer is still on its way when the key goes
        var release = new TaskCompletionSource();
        fair.Omdb.Before = () => release.Task;
        await fair.Page("m-103");
        Assert.Equal(ScoresState.Missing, (await nora.Send("DELETE", "/api/catalogue/scores/key").Read<ScoresView>()).Omdb.State);
        release.SetResult();
        await fair.Settled();
        Assert.Equal(0, await fair.Rows(db => db.Set<Answer>().CountAsync(a => a.Key.StartsWith("omdb/"))));
        Assert.Equal([ScoreFrom.Tmdb], (await fair.Later("m-101")).Scores.Select(s => s.From));
    }

    [Fact]
    public async Task A_key_given_at_the_start_is_not_changed_on_a_screen()
    {
        await using var fair = await Fair.Start("--Outside:OmdbKey=given1at2start");
        var view = (await fair.View()).Omdb;
        // Nobody has tried it yet, and a page of the settings is no reason to
        Assert.Equal((true, "••••••••tart", ScoresState.Untested), (view.Fixed, view.Key, view.State));
        var nora = await fair.Nora();
        Assert.Equal("fixed", (await nora.Send("PUT", "/api/catalogue/scores/key", new OmdbKey(Key)).Problem()).Code);
        Assert.Equal("fixed", (await nora.Send("DELETE", "/api/catalogue/scores/key").Problem()).Code);
        Assert.NotNull(Of(await fair.Later("m-101"), ScoreFrom.Metacritic));
        Assert.Contains("settings", fair.Told.Topics);
        Assert.Equal(ScoresState.Fine, (await fair.View()).Omdb.State);

        // It was refused, and movo is started again with another one
        fair.Omdb.Refuses = true;
        await fair.Later("m-102");
        Assert.Equal(ScoresState.Refused, (await fair.View()).Omdb.State);
        fair.Omdb.Refuses = false;
        await fair.Restart();
        Assert.Equal(ScoresState.Untested, (await fair.View()).Omdb.State);
        Assert.NotNull(Of(await fair.Later("m-102"), ScoreFrom.Metacritic));
    }

    /// <summary>What it says, and the one sentence a page has room for.</summary>
    [Theory]
    [InlineData("Won 4 Oscars. 159 wins & 220 nominations total", "Won 4 Oscars")]
    [InlineData("Won 1 Oscar. 12 wins & 20 nominations total", "Won 1 Oscar")]
    [InlineData("Nominated for 7 Oscars. 21 wins & 43 nominations total", "Nominated for 7 Oscars")]
    [InlineData("Won 16 Primetime Emmys. 169 wins & 269 nominations total", "Won 16 Emmys")]
    [InlineData("Nominated for 1 BAFTA Film Award. 3 wins total", "Nominated for 1 BAFTA Film Award")]
    [InlineData("3 wins & 5 nominations.", "3 wins and 5 nominations")]
    [InlineData("3 wins & 5 nominations total", "3 wins and 5 nominations")]
    [InlineData("1 win", "1 win")]
    [InlineData("1 nomination.", "1 nomination")]
    [InlineData("N/A", null)]
    [InlineData("", null)]
    [InlineData("Won 4 <b>Oscars</b>. 1 win", null)]
    [InlineData("Won everything there is. 5 wins", null)]
    [InlineData("Visit example.org to see 5 wins", null)]
    public async Task Awards_are_one_short_sentence_or_nothing(string says, string? shown)
    {
        await using var fair = await With();
        fair.Omdb.Instead = c => c.Response.WriteAsJsonAsync(new Dictionary<string, string> { ["Response"] = "True", ["imdbID"] = "tt9000101", ["Awards"] = says });
        var page = await fair.Later("m-101");
        Assert.Equal(shown, page.Awards);
        // Also without a score from there OMDb has to be named
        Assert.Equal(shown is null ? 0 : 1, page.ScoreCredits.Count);
        Assert.Equal(ScoreFrom.Tmdb, Assert.Single(page.Scores).From);
    }
}
