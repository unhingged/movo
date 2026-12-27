using System.Net;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using static Movo.Tests.World;

namespace Movo.Tests;

public class IndexerTests
{
    // ---------- Adding ----------

    [Fact]
    public async Task Tests_first_and_says_what_it_did()
    {
        await using var w = await Start();
        var result = await w.Try(Draft("newznab", "localhost/newznab/good/api?t=caps&apikey=abc123", "abc123", name: "Harbour"));
        Assert.Equal(["Reach the address", "Read what it can search", "Check the key with a real search"], result.Steps.Select(s => s.Title));
        Assert.Equal("Movies by IMDb number, series by TheTVDB number, season and episode", result.Steps[1].Text);
        Assert.Equal("It answers, with nothing for Arrival. It allows 500 searches a day", result.Steps[2].Text);
        var i = result.Indexer!;
        Assert.Equal(("Harbour", "http://localhost/newznab/good", 500, 1), (i.Name, i.Address, i.SiteCap, i.AskedToday));
        Assert.True(i is { Trouble: null, On: true, Movies: true, Series: true, Site: { How: SiteHow.Newznab, Protocol: Protocol.Usenet } });
    }

    [Theory]
    [InlineData("good", "wrong", "key", "key", false)]
    [InlineData("good", "full", "limit", null, true)]
    [InlineData("page", "abc123", "page", "address", false)]
    [InlineData("down", "abc123", "down", null, true)]
    [InlineData("moved", "abc123", "moved", "address", false)]
    public async Task Keeps_nothing_when_the_test_fails(string site, string key, string code, string? field, bool anyway)
    {
        await using var w = await Start();
        var result = await w.Try(Draft("torznab", $"http://localhost/torznab/{site}", key));
        Assert.Equal((code, field, anyway), (result.Problem!.Code, result.Problem.Field, result.Problem.Fix?.Kind is FixKind.AnyWay));
        Assert.Equal(StepState.Bad, result.Steps[^1].State);
        Assert.DoesNotContain("abc123", $"{result.Problem.Title}{result.Problem.Text}");
        Assert.Empty(await w.Nora.Send("GET", "/api/indexers").Read<List<IndexerView>>());
    }

    [Fact]
    public async Task A_site_that_is_down_can_be_added_anyway_and_a_refused_key_never()
    {
        await using var w = await Start();
        Assert.Null((await w.Try(Draft("torznab", "http://localhost/torznab/good", "wrong", anyWay: true))).Indexer);
        var down = await w.Torznab("down", anyWay: true);
        Assert.Equal(TroubleKind.Down, down.Trouble!.Kind);
        Assert.Equal(w.Clock.Now.AddMinutes(5), down.Trouble.Until);
    }

    [Theory]
    [InlineData("newznab", null, "address")]
    [InlineData("newznab", "ftp://example.com", "address")]
    [InlineData("newznab", "https://me:secret@example.com", "address")]
    [InlineData("ncore", null, "user")]
    public async Task Says_which_field_is_wrong(string site, string? address, string field)
    {
        await using var w = await Start();
        Assert.Equal(field, (await w.Nora.Send("POST", "/api/indexers", Draft(site, address)).Problem()).Field);
    }

    [Fact]
    public async Task The_same_one_twice_is_refused()
    {
        await using var w = await Start();
        await w.Newznab();
        Assert.Equal("twice", (await w.Nora.Send("POST", "/api/indexers", Draft("newznab", "http://localhost/newznab/good/", "other")).Problem()).Code);
        await w.Newznab("names");
    }

    [Fact]
    public async Task No_secret_comes_back_and_none_lies_open_in_the_database()
    {
        await using var w = await Start();
        const string key = "s3cretk3y", cookie = "tide=mira; extra=c00kiesecret";
        var i = await w.Newznab(key: key);
        await w.Add(Draft("file", file: TidepoolFile(), cookie: cookie));
        await w.Add(Draft("feed", $"http://localhost/feed/new.xml?key={key}"));
        await w.Round();
        await w.Releases.Search(Want(PastLives));
        foreach (var path in new[] { "/api/indexers", $"/api/indexers/{i.Id}" })
        {
            var said = await w.Nora.Send("GET", path).Read<string>();
            Assert.DoesNotContain(key, said);
            Assert.DoesNotContain("c00kiesecret", said);
        }

        var tried = await w.Nora.Send("POST", "/api/search/try", new TrySearch(PastLives.Id, null, null, null)).Read<string>();
        Assert.DoesNotContain(key, tried);
        SqliteConnection.ClearAllPools();
        foreach (var file in Directory.GetFiles(Path.Combine(w.App.Folder, "data"), "movo.db*"))
        {
            using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            using var reader = new StreamReader(stream, System.Text.Encoding.Latin1);
            var all = await reader.ReadToEndAsync();
            Assert.DoesNotContain(key, all);
            Assert.DoesNotContain("c00kiesecret", all);
        }
    }

    [Fact]
    public async Task An_xml_that_asks_for_a_file_of_this_computer_gets_nothing()
    {
        await using var w = await Start();
        await w.Try(Draft("torznab", "http://localhost/torznab/outside", "abc123", anyWay: true));
        var seen = await w.Nora.Send("POST", "/api/search/try", new TrySearch(PastLives.Id, null, null, null)).Read<string>();
        Assert.DoesNotContain("127.0.0.1", seen);
        Assert.DoesNotContain("broadcasthost", seen);
    }

    [Fact]
    public async Task Another_quality_judges_what_is_there_and_asks_nobody_again()
    {
        await using var w = await Start();
        var site = await w.Newznab();
        var first = await w.Nora.Send("POST", "/api/search/try", new TrySearch(PastLives.Id, "small", null, null)).Read<TryResult>();
        Assert.NotEmpty(first.Offers);
        var asked = (await w.See(site.Id)).AskedToday;
        var second = await w.Nora.Send("POST", "/api/search/try", new TrySearch(PastLives.Id, "best", null, null, first.Offers)).Read<TryResult>();
        Assert.Equal(("best", first.Offers.Count, asked), (second.QualityId, second.Offers.Count, (await w.See(site.Id)).AskedToday));
        Assert.NotEqual(first.Offers.First(o => o.Fits).Id, second.Offers.First(o => o.Fits).Id);
    }

    // ---------- nCore, Internet Archive and feeds ----------

    [Fact]
    public async Task NCore_asks_for_the_code_and_then_searches()
    {
        await using var w = await Start();
        var ask = await w.Try(Draft("ncore", user: "Aron77", password: "right"));
        Assert.True(ask.AsksCode);
        // It may mean the password instead, so movo says both, and the cookie is one press away
        Assert.Contains("If you never switched that on, check your name and password", ask.Problem!.Text);
        Assert.Equal(FixKind.Cookie, ask.Problem.Fix!.Kind);
        Assert.DoesNotContain(ask.Steps, s => s.Text?.Contains("right") == true);
        var done = await w.Try(Draft("ncore", user: "Aron77", password: "right", code: "123456"));
        Assert.Equal(("Search for something", "Finds Arrival"), (done.Steps[^1].Title, done.Steps[^1].Text));
        Assert.Equal((null, null, "Aron77"), (done.Indexer!.Site.NotReady, done.Indexer.Trouble, done.Indexer.SignedInAs));

        var found = await w.Releases.Search(Want(PastLives));
        Assert.Equal((1, 1), (found.Asked, found.Answered));
        Assert.NotEmpty(found.Offers);
        Assert.All(found.Offers, o => Assert.StartsWith("Past.Lives.2023.", o.Name));
        Assert.Contains("Hungarian", found.Offers.First(o => o.Name.Contains(".HUN.")).Facts.Languages);
        // The number of the film is enough, so nCore was asked once
        Assert.Equal(["imdb tt2543164", $"imdb {PastLives.ImdbId}"], w.MadeNCore.Searches);
        var file = await w.Releases.Fetch(found.Offers[0].Id);
        Assert.StartsWith(found.Offers[0].Name, Files.Torrent(file.File!).Name);
    }

    [Fact]
    public async Task NCore_stays_signed_in_after_a_restart()
    {
        await using var w = await Start();
        var ncore = await w.Add(Draft("ncore", user: "Aron77", password: "right", code: "123456"));
        // It is stored, and nobody can read it in the database
        var kept = (await w.App.Services.GetRequiredService<Book>().Rows(default)).Single().Secret;
        Assert.NotNull(kept);
        Assert.DoesNotContain("right", kept);

        await using var again = await Start(w);
        Assert.Null((await again.See(ncore.Id)).Trouble);
        Assert.NotEmpty((await again.Releases.Search(Want(PastLives))).Offers);
        Assert.Equal(1, w.MadeNCore.SignIns);

        // nCore ends the visit. With a code only a person can come back, so movo doesn't even try
        w.MadeNCore.Round++;
        Assert.Empty((await again.Releases.Search(Want(PastLives))).Offers);
        Assert.Equal((TroubleKind.Code, "nCore signed movo out", 1), ((await again.See(ncore.Id)).Trouble!.Kind, (await again.See(ncore.Id)).Trouble!.Title, w.MadeNCore.SignIns));
    }

    [Fact]
    public async Task NCore_comes_back_by_itself_and_sends_a_refused_password_only_once()
    {
        await using var w = await Start();
        var ncore = await w.Add(Draft("ncore", user: "somebody", password: "fine"));
        w.MadeNCore.Round++;
        Assert.NotEmpty((await w.Releases.Search(Want(PastLives))).Offers);
        Assert.Equal(2, w.MadeNCore.SignIns);

        // The next visit is over as well, and the password isn't right any more
        w.MadeNCore.Round++;
        w.MadeNCore.Refuses = true;
        await Task.WhenAll(w.Releases.Search(Want(PastLives)), w.Releases.Search(Want(PastLives)));
        await w.Releases.Search(Want(PastLives));
        await w.Round();
        Assert.Equal((3, TroubleKind.SignIn), (w.MadeNCore.SignIns, (await w.See(ncore.Id)).Trouble!.Kind));
    }

    [Fact]
    public async Task NCore_kept_by_an_older_movo_asks_for_the_sign_in_once_more()
    {
        await using var w = await Start();
        var ncore = await w.Add(Draft("ncore", user: "somebody", password: "fine"));
        await w.App.With(async s => await s.GetRequiredService<Db>().Set<Indexer>().ExecuteUpdateAsync(u => u.SetProperty(i => i.Secret, (string?)null)));
        await using var again = await Start(w);
        Assert.Equal((TroubleKind.SignIn, "nCore needs you to sign in again"), ((await again.See(ncore.Id)).Trouble!.Kind, (await again.See(ncore.Id)).Trouble!.Title));
        await again.Round();
        Assert.Equal(1, w.MadeNCore.SignIns);
    }

    [Fact]
    public async Task NCore_finds_one_season_by_name_when_the_number_brings_others()
    {
        await using var w = await Start();
        await w.Add(Draft("ncore", user: "somebody", password: "fine"));
        w.MadeNCore.Searches.Clear();
        var found = await w.Releases.Search(Want(SlowHorses, 2));
        Assert.Contains(found.Offers, o => o.Facts.Seasons.Contains(2) && o.Facts.Episodes.Count == 0);
        Assert.Equal($"imdb {SlowHorses.ImdbId}", w.MadeNCore.Searches[0]);
        Assert.Equal(found.Offers.Count, found.Offers.DistinctBy(o => o.Name).Count());
    }

    [Fact]
    public async Task NCore_says_so_when_its_list_looks_different()
    {
        await using var w = await Start();
        var ncore = await w.Add(Draft("ncore", user: "somebody", password: "fine"));
        w.MadeNCore.Changed = true;
        Assert.Empty((await w.Releases.Search(Want(PastLives))).Offers);
        Assert.Equal((TroubleKind.Page, "movo can't read nCore"), ((await w.See(ncore.Id)).Trouble!.Kind, (await w.See(ncore.Id)).Trouble!.Title));
    }

    [Fact]
    public async Task NCore_stops_after_three_tries_whatever_it_answered()
    {
        await using var w = await Start();
        Assert.Contains("2 more times", (await w.Try(Draft("ncore", user: "Aron77", password: "right"))).Problem!.Text);
        var late = (await w.Try(Draft("ncore", user: "Aron77", password: "right", code: "000000"))).Problem!;
        Assert.Equal(("code", true), (late.Field, late.Text.Contains("once more")));
        // The third one asks for a code again, and that is where movo stops
        var third = (await w.Try(Draft("ncore", user: "Aron77", password: "right"))).Problem!;
        Assert.Equal(("movo stops here", FixKind.Cookie), (third.Title, third.Fix!.Kind));
        Assert.Equal("movo stops here", (await w.Try(Draft("ncore", user: "Aron77", password: "right", code: "123456"))).Problem!.Title);
        // nCore doesn't forget it when movo starts again, so movo doesn't either
        await using var again = await Start(w);
        Assert.Equal("movo stops here", (await again.Try(Draft("ncore", user: "Aron77", password: "right", code: "123456"))).Problem!.Title);
        // A cookie proves that the account is fine
        Assert.True((await again.Add(Draft("ncore", cookie: "nick=abc"))).ByCookie);
        Assert.Equal(3, again.App.Services.GetRequiredService<NCore>().Left);
        Assert.False(File.Exists(Path.Combine(w.App.Folder, "data", NCore.Kept)));
    }

    [Fact]
    public async Task Makes_a_cleaned_copy_of_the_search_page()
    {
        await using var w = await Start();
        var other = await w.Newznab();
        var ncore = await w.Add(Draft("ncore", user: "Nora77", password: "right"));
        Assert.Null((await w.Nora.Send("GET", $"/api/indexers/{ncore.Id}").Read<IndexerPage>()).Copy);
        var copy = await w.Nora.Send("POST", $"/api/indexers/{ncore.Id}/copy").Read<PageCopyView>();
        Assert.True(copy is { Results: >= 25, Removed: > 0 });
        Assert.EndsWith(Path.Combine("copies", "ncore-search.html"), copy.Path);
        Assert.DoesNotContain("Nora77", await File.ReadAllTextAsync(copy.Path));
        Assert.Equal(copy, (await w.Nora.Send("GET", $"/api/indexers/{ncore.Id}").Read<IndexerPage>()).Copy);
        using var page = await w.Nora.Send("GET", $"/api/indexers/{ncore.Id}/copy");
        Assert.Equal("text/plain", page.Content.Headers.ContentType!.MediaType);
        Assert.Equal("site", (await w.Nora.Send("POST", $"/api/indexers/{other.Id}/copy").Problem()).Code);
    }

    [Fact]
    public async Task Internet_Archive_finds_a_film_and_how_sharp_it_is()
    {
        await using var w = await Start();
        await w.Add(Draft("archive"));
        var offer = Assert.Single((await w.Releases.Search(Want(PastLives))).Offers);
        Assert.Equal((1080, "x264", 3_900_000_000), (offer.Facts.Resolution, offer.Facts.Codec, offer.Size));
        Assert.True(offer.Fits);
        Assert.NotNull((await w.Releases.Fetch(offer.Id)).File);
        Assert.Empty((await w.Releases.Search(Want(Parasite))).Offers);
        Assert.Equal((0, 0), await w.Releases.Search(Want(SlowHorses, 1)) is var f ? (f.Asked, f.Offers.Count) : default);
    }

    [Fact]
    public async Task A_feed_is_read_every_so_often_and_a_search_looks_through_what_it_had()
    {
        await using var w = await Start();
        Assert.Equal("page", (await w.Try(Draft("feed", "http://localhost/feed/page"))).Problem!.Code);
        Assert.Equal("page", (await w.Try(Draft("feed", "http://localhost/feed/empty.xml"))).Problem!.Code);
        w.Feed.Shown = 5;
        var result = await w.Try(Draft("feed", "http://localhost/feed/new.xml?key=k"));
        Assert.Equal("Torrents. 5 movies, 0 series, 1 other thing movo skips", result.Steps[1].Text);
        var feed = result.Indexer!;
        Assert.Equal(("Localhost feed", "http://localhost"), (feed.Name, feed.Address));

        await w.Round();
        var asked = w.Asked.Count;
        var found = await w.Releases.Search(Want(PastLives));
        Assert.Equal((5, asked), (found.Offers.Count, w.Asked.Count));
        Assert.True(found.Offers[0].Size > 1e9);

        w.Feed.Shown = 8;
        await w.Round();
        Assert.Equal(asked, w.Asked.Count);
        w.Clock.Now += TimeSpan.FromMinutes(16);
        await w.Round();
        Assert.Equal(8, (await w.Releases.Search(Want(PastLives))).Offers.Count);
        // The first ones are gone from the feed, but movo still has them
        await using var again = await Start(w);
        Assert.Equal(8, (await again.Releases.Search(Want(PastLives))).Offers.Count);
        w.Clock.Now += TimeSpan.FromDays(15);
        w.Feed.Shown = 0;
        await w.Round();
        Assert.Empty((await w.Releases.Search(Want(PastLives))).Offers);
    }

    // ---------- Changing ----------

    [Fact]
    public async Task Changes_only_what_it_is_told_and_keeps_it_after_a_restart()
    {
        await using var w = await Start();
        var i = await w.Torznab();
        Assert.Equal((new ShareRule(1, 7), AskWhen.Normal, 5), (i.Goal, i.When, i.LeastSeeds));
        await w.Change(i.Id, new { when = "last", cap = 40, leastSeeds = 1, share = "longer", series = false, skippedCategories = new[] { 2030, 2030, 9 } });
        await using var again = await Start(w);
        var now = await again.See(i.Id);
        Assert.Equal((AskWhen.Last, 40, 1, new ShareRule(2, 14), false, true), (now.When, now.Cap, now.LeastSeeds, now.Goal, now.Series, now.Movies));
        Assert.Equal([2030], now.SkippedCategories);
        Assert.Null((await w.Change(i.Id, new { noCap = true })).Cap);
        Assert.Equal("kinds", (await w.Nora.Send("PATCH", $"/api/indexers/{i.Id}", new { movies = false }).Problem()).Code);
        Assert.Equal(new ShareRule(3, 30), (await w.Change(i.Id, new { share = "own", own = new { ratio = 3, days = 30 } })).Goal);
    }

    [Fact]
    public async Task Changes_that_come_together_all_count()
    {
        await using var w = await Start();
        var i = await w.Torznab();
        // A number that isn't sent stays. The first one starts from what the site asks for
        Assert.Equal(new ShareRule(1, 30), (await w.Change(i.Id, new { share = "own", own = new { days = 30 } })).Goal);
        Assert.Equal(new ShareRule(2, 30), (await w.Change(i.Id, new { own = new { ratio = 2 } })).Goal);

        await Task.WhenAll([w.Change(i.Id, new { own = new { ratio = 1.5 } }), w.Change(i.Id, new { own = new { days = 60 } }), .. new[] { 2030, 2040, 5070, 5080 }.Select(c => w.Change(i.Id, new { skip = c }))]);
        var now = await w.See(i.Id);
        Assert.Equal(new ShareRule(1.5, 60), now.Goal);
        Assert.Equal([2030, 2040, 5070, 5080], now.SkippedCategories.Order());
        Assert.Equal([2030, 5070, 5080], (await w.Change(i.Id, new { use = 2040 })).SkippedCategories.Order());

        // Each alone is fine, both would leave nothing
        var both = await Task.WhenAll(w.Nora.Send("PATCH", $"/api/indexers/{i.Id}", new { movies = false }), w.Nora.Send("PATCH", $"/api/indexers/{i.Id}", new { series = false }));
        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.UnprocessableEntity], both.Select(a => a.StatusCode).Order());
    }

    [Fact]
    public async Task What_changes_during_a_test_stays()
    {
        await using var w = await Start();
        var i = await w.Torznab();
        w.Meanwhile = () => w.Change(i.Id, new { leastSeeds = 20, skip = 2030 });
        Assert.Equal("Renamed", (await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", Draft("torznab", key: "abc124", name: "Renamed")).Read<TestResult>()).Indexer!.Name);
        var now = await w.See(i.Id);
        Assert.Equal(("Renamed", 20), (now.Name, now.LeastSeeds));
        Assert.Equal([2030], now.SkippedCategories);

        // Removed in the meantime: it doesn't come back
        w.Meanwhile = async () => (await w.Nora.Send("DELETE", $"/api/indexers/{i.Id}")).EnsureSuccessStatusCode();
        Assert.Equal("missing", (await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", Draft("torznab", key: "abc125")).Problem()).Code);
        Assert.Empty(await w.App.Services.GetRequiredService<Book>().Rows(default));

        // Added twice at the same moment: the second one is told
        w.Meanwhile = () => w.Newznab();
        Assert.Equal("twice", (await w.Nora.Send("POST", "/api/indexers", Draft("newznab", "http://localhost/newznab/good", "abc123")).Problem()).Code);
        Assert.Single(await w.App.Services.GetRequiredService<Book>().Rows(default));
    }

    [Fact]
    public async Task A_new_key_is_tested_and_the_old_one_stays_when_it_is_wrong()
    {
        await using var w = await Start();
        var i = await w.Newznab();
        Assert.Equal("key", (await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", Draft("newznab", key: "wrong")).Read<TestResult>()).Problem!.Field);
        Assert.Null((await w.See(i.Id)).Trouble);
        Assert.NotEmpty((await w.Releases.Search(Want(PastLives))).Offers);
        Assert.NotNull((await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", new { }).Read<TestResult>()).Indexer);
    }

    [Fact]
    public async Task Removing_takes_everything_of_it_along()
    {
        await using var w = await Start();
        var i = await w.Newznab();
        var offer = (await w.Releases.Search(Want(PastLives))).Offers[0];
        (await w.Nora.Send("DELETE", $"/api/indexers/{i.Id}")).EnsureSuccessStatusCode();
        Assert.Equal("offer-gone", (await Assert.ThrowsAsync<Problem>(() => w.Releases.Fetch(offer.Id))).Code);
        Assert.Equal("missing", (await w.Nora.Send("GET", $"/api/indexers/{i.Id}").Problem()).Code);
        Assert.Equal(0, await w.App.With(async s => { var db = s.GetRequiredService<Db>(); return await db.Set<IndexerCount>().CountAsync() + await db.Set<KeptOffer>().CountAsync(); }));
    }

    // ---------- Who may, and health ----------

    [Fact]
    public async Task Only_those_who_run_movo_get_in()
    {
        await using var w = await Start();
        var i = await w.Newznab();
        var aron = await w.App.SignIn("Aron");
        (string, string, object?)[] all =
        [
            ("GET", "/api/sites", null), ("POST", "/api/sites/read", new SiteFile("")), ("GET", "/api/indexers", null), ("POST", "/api/indexers", Draft("archive")), ("GET", $"/api/indexers/{i.Id}", null),
            ("PATCH", $"/api/indexers/{i.Id}", new { on = false }), ("DELETE", $"/api/indexers/{i.Id}", null), ("POST", $"/api/indexers/{i.Id}/test", new { }), ("POST", $"/api/indexers/{i.Id}/copy", null), ("GET", $"/api/indexers/{i.Id}/copy", null),
            ("PUT", "/api/quality", new { movies = "small" }), ("POST", "/api/quality/own", new { }), ("PUT", "/api/quality/own/x", new { }), ("DELETE", "/api/quality/own/x", null), ("GET", "/api/quality/example", null), ("POST", "/api/search/try", new TrySearch(PastLives.Id, null, null, null)),
        ];
        foreach (var (method, path, body) in all)
        {
            using var member = await aron.Send(method, path, body);
            using var nobody = await w.App.Browser().Send(method, path, body);
            Assert.Equal((HttpStatusCode.Forbidden, HttpStatusCode.Unauthorized, path), (member.StatusCode, nobody.StatusCode, path));
        }

        Assert.Equal("tv", (await aron.Send("GET", "/api/quality").Read<QualitySettings>()).Movies);
        Assert.True((await w.See(i.Id)).On);
        var admin = await w.App.SignIn("Vera", Role.Admin);
        Assert.Single(await admin.Send("GET", "/api/indexers").Read<List<IndexerView>>());
    }

    [Fact]
    public async Task Health_names_what_needs_somebody()
    {
        await using var w = await Start();
        async Task<IReadOnlyList<HealthLine>> Look() => await w.App.With(s => s.GetServices<IHealth>().OfType<IndexersHealth>().Single().Look());
        var good = await w.Newznab();
        Assert.Equal(HealthLevel.Fine, Assert.Single(await Look()).Level);
        var down = await w.Torznab("down", anyWay: true);
        var line = Assert.Single(await Look(), l => l.Level is not HealthLevel.Fine);
        Assert.Equal((HealthLevel.Attention, $"/indexers/{down.Id}"), (line.Level, line.Path));
        await w.Change(good.Id, new { on = false });
        Assert.Equal(HealthLevel.Broken, Assert.Single(await Look(), l => !l.Off).Level);
    }
}
