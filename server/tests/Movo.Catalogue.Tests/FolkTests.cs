using System.Diagnostics;
using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>Who made a title and who plays in it: the row on its page, everybody, somebody's own page, and their pictures.</summary>
public sealed class FolkTests
{
    static readonly JsonSerializerOptions Snake = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };
    static Full Answer(string json) => JsonSerializer.Deserialize<Full>(json, Snake)!;
    static string Lines(IEnumerable<Somebody> some) => string.Join(" | ", some.Select(s => $"{s.Name}: {s.As}"));
    static string Lines(IEnumerable<Credit> some) => string.Join(" | ", some.Select(s => $"{s.Name}: {s.As}"));
    static async Task<Everybody> All(Fair fair, string id) => await (await fair.App.SignIn("Aron")).Send("GET", $"/api/titles/{id}/people").Read<Everybody>();
    static async Task<MakerTitles> Maker(Fair fair, int id) => await (await fair.App.SignIn("Aron")).Send("GET", $"/api/discover/people/{id}").Read<MakerTitles>();
    static async Task<HttpStatusCode> Picture(Fair fair, int id) { using var got = await (await fair.App.SignIn("Aron")).GetAsync($"/api/art/person/{id}"); return got.StatusCode; }

    static async Task<string?> Life(Fair fair, string name, string language)
    {
        var aron = await fair.App.SignIn("Aron");
        aron.DefaultRequestHeaders.AcceptLanguage.ParseAdd(language);
        var id = (await aron.Send("GET", $"/api/discover/search?q={Uri.EscapeDataString(name)}").Read<SearchView>()).People.Single(p => p.Name == name).Id;
        var page = await aron.Send("GET", $"/api/discover/people/{id}").Read<JsonElement>();
        // Without a text there is no field
        return page.TryGetProperty("biography", out var life) ? Assert.IsType<string>(life.GetString()) : null;
    }

    const string Ines = "Ines Marlow makes films by the sea.\n\nShe was born in a lighthouse.\n\nDescription above from an encyclopedia, licensed under CC-BY-SA.";

    [Theory]
    // Paragraphs are parted in one way, and the source stays
    [InlineData("Ines Marlow", "en", Ines)]
    // movo is in English, whatever the device speaks
    [InlineData("Ines Marlow", "hu-HU,en;q=0.5", Ines)]
    [InlineData("Theo Brandt", "hu", null)]
    // Only spaces, and nothing at all
    [InlineData("Mira Colson", "en", null)]
    [InlineData("Haru Minase", "en", null)]
    public async Task A_person_has_a_few_lines_in_English_or_none(string name, string language, string? says)
    {
        await using var fair = await Fair.Start();
        Assert.Equal(says, await Life(fair, name, language));
        // "None" is an answer too
        Assert.Equal(says, await Life(fair, name, language));
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("person/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_person_from_an_older_movo_is_asked_for_once_more()
    {
        await using var fair = await Fair.Start();
        await Life(fair, "Ines Marlow", "en");
        await fair.Rows(async db =>
        {
            var row = await db.Set<Answer>().SingleAsync(a => a.Key.StartsWith("person/"));
            var all = System.Text.Json.Nodes.JsonNode.Parse(row.Json)!.AsObject();
            Assert.True(all.Remove("biography"));
            row.Json = all.ToJsonString();
            return await db.SaveChangesAsync();
        });
        fair.Tmdb.Asked.Clear();
        fair.Tmdb.Down = true;
        Assert.Null(await Life(fair, "Ines Marlow", "en"));
        fair.Tmdb.Down = false;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        Assert.Equal(Ines, await Life(fair, "Ines Marlow", "en"));
        fair.Tmdb.Asked.Clear();
        await Life(fair, "Ines Marlow", "en");
        Assert.DoesNotContain(fair.Tmdb.Asked, a => a.StartsWith("person/", StringComparison.Ordinal));
    }

    /// <summary>What a movo of version 0.3.0 has written down: a few names, no pictures, and no word about how many there are.</summary>
    static Task Old(Fair fair, string id, string json) => fair.Rows(async db =>
    {
        db.Add(new Answer { Key = Tmdb.AboutPath(id), Json = json, At = fair.Clock.Now.AddHours(-1) });
        return await db.SaveChangesAsync();
    });

    const string OldHarbor = """{"id":101,"title":"The Quiet Harbor","original_language":"en","overview":"From before.","release_date":"2021-09-03","runtime":118,"region":"US","credits":{"cast":[{"id":5001,"name":"Theo Brandt","character":"The Harbor Master","order":0}],"crew":[{"id":5000,"name":"Ines Marlow","job":"Director"}]}}""";

    [Fact]
    public async Task The_row_begins_with_who_made_it_and_everybody_stands_there_once()
    {
        await using var fair = await Fair.Start();
        var film = await fair.Page("m-105");
        Assert.Equal("Marek Dolan: Director", Lines(film.People.Take(1)));
        Assert.Equal(["Aiko Tan", "Theo Brandt", "Rosa Lind"], film.People.Skip(1).Take(3).Select(p => p.Name));
        Assert.Equal((15, 15), (film.People.Count, film.People.DistinctBy(p => p.Id).Count()));
        Assert.All(film.People, p => Assert.Equal(p.Id % 4 != 3, p.HasPicture));

        var series = await fair.Page("s-201");
        Assert.Equal("Ines Marlow: Created by | Peter Lisk: Old Fenn | Rosa Lind: Somebody at the Door | Dale Okafor: Juno", Lines(series.People));
        // Sam made it and plays in it
        Assert.Equal("Sam Ito: Creator, Mr. Pike", Lines((await fair.Page("s-211")).People.Take(1)));
        Assert.Equal("Sam Ito: Director, Self", Lines((await fair.Page("m-112")).People));

        // What the web app and older apps read hasn't changed
        Assert.Equal(("Marek Dolan: ", 6), (Lines(film.By), film.Cast.Count));
        Assert.Equal("Peter Lisk: Old Fenn", Lines(series.Cast.Take(1)));
    }

    [Fact]
    public async Task Everybody_is_sixty_who_play_and_those_who_made_it()
    {
        await using var fair = await Fair.Start();
        var (page, all) = (await fair.Page("m-105"), await All(fair, "m-105"));
        Assert.Equal(60, all.Cast.Count);
        Assert.Equal("Marek Dolan: Director | Pia Lindqvist: Writer, story | Marta Quill: Music | Ivo Brandl: Camera | Hana Sorel: Editor | Caspar Dow: Producer", Lines(all.Crew));
        Assert.Equal(all.Cast.Concat(all.Crew).DistinctBy(p => p.Id).Count(), page.Everybody);
        Assert.All(all.Cast.Concat(all.Crew), p => Assert.Equal(p.Id % 4 != 3, p.HasPicture));
        // The page and the list are one question
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("movie/105", StringComparison.Ordinal));

        var series = await All(fair, "s-211");
        Assert.Equal("Sam Ito: Created by, director", Lines(series.Crew.Take(1)));
        Assert.Contains(series.Cast, p => p.Name == "Sam Ito" && p.As == "Mr. Pike");
        // Twelve directed one episode each or more. The one who did nine is among the eight who stay
        Assert.Equal(8, series.Crew.Count(p => p.As!.Contains("irector", StringComparison.Ordinal)));
        Assert.Contains("Executive producer", series.Crew.Select(p => p.As));
        Assert.Equal((await fair.Page("s-211")).Everybody, series.Cast.Concat(series.Crew).DistinctBy(p => p.Id).Count());
    }

    [Fact]
    public async Task A_title_nobody_knows_has_no_people_either()
    {
        await using var fair = await Fair.Start();
        var aron = await fair.App.SignIn("Aron");
        foreach (var id in new[] { "m-999999", "s-999999" })
        {
            using var got = await aron.GetAsync($"/api/titles/{id}/people");
            Assert.Equal(HttpStatusCode.NotFound, got.StatusCode);
        }
    }

    /// <summary>The shapes as TMDB sends them: a film has a line for each job, a series has one line with all of them.</summary>
    [Fact]
    public void Jobs_become_words()
    {
        var film = Folk.Of(Answer("""
            {"id":1,"title":"A","credits":{"cast":[
              {"id":10,"name":"Second","character":"B","order":1},{"id":11,"name":"First","character":"A","order":0,"profile_path":"/first.jpg"},{"id":12,"name":"Nobody Said","character":"","order":2},{"id":13,"name":" ","character":"Ghost","order":3}],
             "crew":[
              {"id":20,"name":"Pays","job":"Executive Producer"},{"id":21,"name":"Coffee","job":"Craft Service"},{"id":22,"name":"Writes","job":"Screenplay"},{"id":22,"name":"Writes","job":"Writer"},{"id":22,"name":"Writes","job":"Story"},
              {"id":11,"name":"First","job":"Producer","profile_path":"/first.jpg"},{"id":23,"name":"Directs","job":"Director","profile_path":"/d.jpg"},{"id":23,"name":"Directs","job":"Screenplay"},{"id":24,"name":"Book","job":"Novel"},{"id":25,"name":"Plays Music","job":"Original Music Composer"},{"id":26,"name":"Looks","job":"Director of Photography"},{"id":27,"name":"Cuts","job":"Editor"}]}}
            """), TitleKind.Movie);
        Assert.Equal("m-1", film.TitleId);
        Assert.Equal("First: A | Second: B | Nobody Said: ", Lines(film.All!.Cast));
        Assert.Equal("Directs: Director, screenplay | Writes: Writer, story | Book: Novel | Plays Music: Music | Looks: Camera | Cuts: Editor | First: Producer", Lines(film.All.Crew));
        Assert.Equal(("/first.jpg", "/d.jpg", null), (film.Faces[11], film.Faces[23], film.Faces[10]));

        var series = Folk.Of(Answer("""
            {"id":2,"name":"B","created_by":[{"id":30,"name":"Began It","profile_path":"/b.jpg"}],"aggregate_credits":{"cast":[
              {"id":31,"name":"Two People","order":0,"roles":[{"character":"The Guest","episode_count":1},{"character":"The Doctor","episode_count":40},{"character":"","episode_count":90}]}],
             "crew":[
              {"id":32,"name":"Runs","jobs":[{"job":"Executive Producer","episode_count":60},{"job":"Showrunner","episode_count":60},{"job":"Writer","episode_count":9}]},
              {"id":33,"name":"Once","jobs":[{"job":"Director","episode_count":1}]},{"id":34,"name":"Often","jobs":[{"job":"Director","episode_count":20},{"job":"Producer","episode_count":2},{"job":"Executive Producer","episode_count":4}]},
              {"id":30,"name":"Began It","jobs":[{"job":"Writer","episode_count":12},{"job":"Teleplay","episode_count":3},{"job":"Hairstylist","episode_count":1}]}]}}
            """), TitleKind.Series);
        Assert.Equal("Two People: The Doctor", Lines(series.All!.Cast));
        Assert.Equal("Began It: Created by, writer | Runs: Runs the series, writer, executive producer | Often: Director, producer | Once: Director", Lines(series.All.Crew));

        // An answer without anybody in it
        Assert.Equal(0, Folk.Of(Answer("""{"id":3,"title":"C"}"""), TitleKind.Movie).All!.Count);
        Assert.Empty(Folk.Shown(Answer("""{"id":3,"title":"C","credits":{"cast":null,"crew":[{"id":1,"name":null,"job":"Director"}]}}"""), TitleKind.Movie));
    }

    [Theory]
    [InlineData("Directing", 40, 1, 0, "Director, Actor")]
    [InlineData("Acting", 40, 1, 0, "Actor")]
    [InlineData("Acting", 2, 1, 0, "Actor, Director")]
    [InlineData("Acting", 0, 0, 5, "Actor")]
    [InlineData("Costume & Make-Up", 0, 0, 3, null)]
    [InlineData(null, 0, 4, 0, "Director")]
    [InlineData(null, 0, 0, 0, null)]
    public void What_somebody_does_is_what_they_are_known_for(string? department, int plays, int directs, int asHimself, string? does)
    {
        static IEnumerable<string> Some(int from, int n, string more) => Enumerable.Range(from, n).Select(i => $$"""{"id":{{i}},"media_type":"movie","title":"T{{i}}",{{more}}}""");
        var all = JsonSerializer.Deserialize<MakerCredits>($$"""{"cast":[{{string.Join(',', Some(1, plays, "\"character\":\"X\"").Concat(Some(500, asHimself, "\"character\":\"Self - Guest\"")))}}],"crew":[{{string.Join(',', Some(100, directs, "\"job\":\"Director\""))}}]}""", Snake);
        Assert.Equal(does, Folk.Does(department, all));
    }

    [Fact]
    public async Task Somebodys_page_says_what_they_do_and_what_they_were_in_each_title()
    {
        await using var fair = await Fair.Start();
        var id = (await fair.Page("s-211")).By.Single().Id;
        var sam = await Maker(fair, id);
        Assert.Equal(("Sam Ito", "Director, Actor", true), (sam.Name, sam.Does, sam.HasPicture));
        Assert.Equal(("Mr. Pike, Created by, director", "Self, Director, screenplay", "A Guard"), (sam.Parts!["s-211"], sam.Parts["m-112"], sam.Parts["m-109"]));
        Assert.All(sam.Parts.Keys, k => Assert.Contains(sam.Titles, t => t.Id == k));
        // Two visits are one question
        await Maker(fair, id);
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("person/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Pictures_are_for_those_who_signed_in_and_nobody_is_asked_about_a_stranger()
    {
        await using var fair = await Fair.Start();
        var people = (await fair.Page("m-105")).People;
        var (with, without) = (people.First(p => p.HasPicture == true).Id, people.First(p => p.HasPicture != true).Id);
        using (var door = await fair.App.Browser().GetAsync($"/api/art/person/{with}")) Assert.Equal(HttpStatusCode.Unauthorized, door.StatusCode);

        var viewer = await fair.App.SignIn("Vera", Role.Viewer);
        using (var got = await viewer.GetAsync($"/api/art/person/{with}"))
        {
            Assert.Equal((HttpStatusCode.OK, "image/png"), (got.StatusCode, got.Content.Headers.ContentType?.MediaType));
            Assert.Equal(TimeSpan.FromDays(1), got.Headers.CacheControl?.MaxAge);
            Assert.True((await got.Content.ReadAsByteArrayAsync()).Length > 1000);
        }

        var asked = fair.Tmdb.Asked.Count;
        Assert.Equal((HttpStatusCode.NotFound, HttpStatusCode.NotFound), (await Picture(fair, without), await Picture(fair, 123456)));
        // From the disk, also when nobody answers any more
        fair.Tmdb.Down = true;
        Assert.Equal(HttpStatusCode.OK, await Picture(fair, with));
        Assert.Equal(asked, fair.Tmdb.Asked.Count);
    }

    [Fact]
    public async Task An_answer_from_before_is_asked_for_again_when_its_page_is_opened()
    {
        await using var fair = await Fair.Start();
        await Old(fair, "m-101", OldHarbor);

        // Nobody answers: the page and the list have the few that movo knows, and no error
        fair.Tmdb.Down = true;
        var page = await fair.Page("m-101");
        Assert.Equal(("Ines Marlow: Director | Theo Brandt: The Harbor Master", null, "From before."), (Lines(page.People), page.Everybody, page.Overview));
        Assert.All(page.People, p => Assert.False(p.HasPicture));
        var few = await All(fair, "m-101");
        Assert.Equal(("Theo Brandt: The Harbor Master", "Ines Marlow: Director"), (Lines(few.Cast), Lines(few.Crew)));

        fair.Tmdb.Down = false;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        page = await fair.Page("m-101");
        Assert.Equal(4, page.People.Count);
        Assert.NotNull(page.Everybody);
        Assert.Contains(page.People, p => p.HasPicture == true);
        await fair.Page("m-101");
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("movie/101", StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_slow_answer_doesnt_hold_the_page_and_says_when_it_is_there()
    {
        await using var fair = await Fair.Start();
        await Old(fair, "m-101", OldHarbor);
        var gate = new TaskCompletionSource();
        fair.Tmdb.Before = q => q.StartsWith("movie/101", StringComparison.Ordinal) ? gate.Task : Task.CompletedTask;

        var watch = Stopwatch.StartNew();
        var pages = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => fair.Page("m-101")));
        // movo itself gives up on TMDB after 12 seconds
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(10), $"{watch.Elapsed}");
        Assert.All(pages, p => Assert.Equal((2, null), (p.People.Count, p.Everybody)));
        Assert.Equal(0, fair.Told.Of("titles"));

        gate.SetResult();
        for (var i = 0; i < 600 && fair.Told.Of("titles") == 0; i++) await Task.Delay(50);
        Assert.InRange(fair.Told.Of("titles"), 1, 5);
        Assert.Equal(4, (await fair.Page("m-101")).People.Count);
        // Five who waited were one question
        Assert.Single(fair.Tmdb.Asked, a => a.StartsWith("movie/101", StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_library_gets_its_people_one_title_at_a_time()
    {
        await using var fair = await Fair.Start();
        await Old(fair, "m-101", OldHarbor);
        await Old(fair, "m-103", OldHarbor.Replace("101", "103"));
        await Old(fair, "m-999999", OldHarbor.Replace("101", "999999"));
        await Old(fair, "m-105", OldHarbor.Replace("101", "105"));
        await fair.Rows(async db =>
        {
            // 105 isn't in the library, and 999999 is gone from the movie database
            foreach (var (id, days) in new[] { ("m-101", 3), ("m-999999", 2), ("m-103", 1) }) db.Add(new HeldTitle { TitleId = id, Name = id, AddedAt = fair.Clock.Now.AddDays(-days) });
            return await db.SaveChangesAsync();
        });

        var loop = new FolkLoop(fair.App.Services.GetRequiredService<IServiceScopeFactory>(), NullLogger<FolkLoop>.Instance, fair.App.Services.GetRequiredService<Tmdb>(), fair.App.Services.GetRequiredService<IDbContextFactory<Db>>());
        Task Round() => fair.App.With(async s => { await loop.Once(s, default); return true; });
        string Asked() => string.Join(' ', fair.Tmdb.Asked.Where(a => a.StartsWith("movie/", StringComparison.Ordinal)).Select(a => a.Split('?')[0]));

        await Round();
        Assert.Equal("", Asked());
        await Round();
        Assert.Equal("movie/103", Asked());

        // Nobody answers: it doesn't lose its place, and doesn't hurry
        fair.Tmdb.Down = true;
        await Round();
        await Round();
        fair.Tmdb.Down = false;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        for (var i = 0; i < 2; i++) await Round();
        Assert.Equal("movie/103 movie/999999 movie/101", Asked());
        Assert.Equal(["people/m-101", "people/m-103"], await fair.Rows(db => db.Set<Answer>().Where(a => a.Key.StartsWith("people/")).Select(a => a.Key).Order().ToListAsync()));
        // Nobody's open page has to hear about it
        Assert.Equal(0, fair.Told.Of("titles"));
    }

    [Fact]
    public async Task A_picture_that_changed_or_went_away_does_so_here_too()
    {
        await using var fair = await Fair.Start();
        var theo = (await fair.Page("m-105")).People.Single(p => p.Name == "Theo Brandt").Id;
        await fair.Rows(async db => { (await db.Set<Face>().SingleAsync(f => f.Id == theo)).Path = "/before.jpg"; db.Add(new Face { Id = 5011, Path = "/gone.jpg", At = fair.Clock.Now }); return await db.SaveChangesAsync(); });
        await fair.App.Services.GetRequiredService<Tmdb>().Again("m-105");
        var faces = await fair.App.Services.GetRequiredService<Tmdb>().Faces([theo, 5011], default);
        Assert.Equal((1, $"/f-{theo}.png"), (faces.Count, faces[theo]));

        // Nothing of the movie database stays longer than it allows
        await fair.Saved();
        fair.Clock.Now = fair.Clock.Now.AddDays(181);
        await fair.App.Services.GetRequiredService<Tmdb>().Forget(default);
        Assert.Equal((0, 0), await fair.Rows(async db => (await db.Set<Face>().CountAsync(), await db.Set<Answer>().CountAsync(a => a.Key.StartsWith("people/")))));
    }

    [Fact]
    public async Task Episodes_say_what_happens_in_them()
    {
        await using var fair = await Fair.Start();
        async Task<EpisodeView[]> Season() => await (await fair.App.SignIn("Aron")).Send("GET", "/api/titles/s-201/seasons/1").Read<EpisodeView[]>();
        var all = await Season();
        Assert.Null(all.Single(e => e.Number == 4).Overview);
        Assert.All(all.Where(e => e.Number % 4 != 0), e => Assert.False(string.IsNullOrWhiteSpace(e.Overview)));
        Assert.All(all, e => Assert.True((e.Overview ?? "").Length <= 701));

        // One from before: asked for again when somebody opens the list, and not before
        await fair.Rows(async db => { var row = await db.Set<Answer>().SingleAsync(a => a.Key.StartsWith("tv/201/season/1")); row.Json = """{"episodes":[{"season_number":1,"episode_number":1,"name":"Old","still_path":null}]}"""; return await db.SaveChangesAsync(); });
        int Asked() => fair.Tmdb.Asked.Count(a => a.StartsWith("tv/201/season/1", StringComparison.Ordinal));
        var before = Asked();
        await fair.App.Services.GetRequiredService<Tmdb>().Season("s-201", 1, default);
        Assert.Equal(before, Asked());
        fair.Tmdb.Down = true;
        Assert.Equal("Old", (await Season()).First(e => e.Number == 1).Name);
        fair.Tmdb.Down = false;
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        Assert.NotNull((await Season()).First(e => e.Number == 1).Overview);
        Assert.Equal(before + 1, Asked());
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("  ", null)]
    [InlineData(" Short. ", "Short.")]
    public void A_text_stays_as_it_is_or_is_nothing(string? text, string? shown) => Assert.Equal(shown, Cut(text));

    [Fact]
    public void A_long_text_ends_where_a_sentence_or_a_word_does()
    {
        var sentences = string.Concat(Enumerable.Repeat("Somebody opens the door. ", 60));
        Assert.EndsWith("opens the door.", Cut(sentences));
        var words = Cut(string.Concat(Enumerable.Repeat("water ", 300)))!;
        Assert.EndsWith("water…", words);
        Assert.InRange(Cut(new string('x', 5000))!.Length, 1, 701);
        Assert.All(new[] { Cut(sentences)!, words }, t => Assert.InRange(t.Length, 600, 701));
    }

    static string? Cut(string? text) => new SeasonAnswer([new(1, 1, "A", null, null, null) { Overview = text }]).Trim().Episodes![0].Overview;
}
