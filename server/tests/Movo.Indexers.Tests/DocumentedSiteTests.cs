using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using static Movo.Tests.World;

namespace Movo.Tests;

/// <summary>The sites movo knows from their own public documentation. The answers are made up, in the form the documentation describes.</summary>
public class DocumentedSiteTests
{
    static readonly TitleInfo Arrival = PastLives with { Id = "m-329865", Name = "Arrival", OriginalName = "Arrival", Year = 2016, ImdbId = "tt2543164", OtherNames = [] };

    static DocumentedSites Made(World w) => w.Sites.Documented;
    static async Task<List<string>> Names(World w, Wanted what) => [.. (await w.Releases.Search(what)).Offers.Select(o => o.Name).Order()];
    static string Host(string id) => new Uri(BuiltIn.Find(id)!.Asks).Host;
    static IndexerDraft Way(string id) => Draft(id, key: id == "broadcasthenet" ? DocumentedSites.Key : null);

    [Fact]
    public async Task Each_is_added_from_the_list_and_is_there_once()
    {
        await using var w = await Start(open: true);
        foreach (var site in BuiltIn.All)
        {
            var r = await w.Try(Way(site.View.Id));
            Assert.Equal((null, site.View.Name, site.View.Id, site.Make is null ? SiteHow.Feed : SiteHow.BuiltIn), (r.Problem, r.Indexer!.Name, r.Indexer.Site.Id, r.Indexer.Site.How));
            Assert.All(r.Steps, s => Assert.Equal(StepState.Ok, s.State));
            Assert.Equal("twice", (await w.Nora.Send("POST", "/api/indexers", Way(site.View.Id)).Problem()).Code);
        }

        // Nothing in the home network, and no other site
        Assert.All(w.Asked.Where(a => !a.At.Contains("codeload")), a => Assert.Contains(new Uri(a.At).AbsolutePath.Split('/')[2], BuiltIn.All.Select(b => new Uri(b.Asks).Host)));
    }

    [Fact]
    public async Task A_made_up_list_has_none_of_them()
    {
        await using var w = await Start(made: true);
        Assert.DoesNotContain((await w.Nora.Send("GET", "/api/sites").Read<SitesView>()).Sites, s => BuiltIn.Find(s.Id) is not null);
        Assert.Equal("site", (await w.Nora.Send("POST", "/api/indexers", Draft("knaben")).Problem()).Code);
    }

    [Theory]
    [InlineData("torrentscsv")]
    [InlineData("knaben")]
    public async Task An_open_site_finds_films_and_series_and_gives_a_magnet_link(string id)
    {
        await using var w = await Start(open: true);
        await w.Add(Way(id));
        var found = (await w.Releases.Search(Want(Arrival))).Offers;
        Assert.Equal(["Arrival.2016.1080p.BluRay.x265-HARBOR", "Arrival.2016.2160p.UHD.BluRay.REMUX.HDR.HEVC-HARBOR"], found.Select(o => o.Name).Order());
        var one = found.Single(o => o.Name.Contains("1080p", StringComparison.Ordinal));
        Assert.Equal((7_300_000_000, 112, new DateTimeOffset(2026, 12, 20, 10, 0, 0, TimeSpan.Zero)), (one.Size, one.Seeds, one.PublishedAt));
        Assert.StartsWith("magnet:?xt=urn:btih:", (await w.Releases.Fetch(one.Id)).Magnet, StringComparison.Ordinal);
        Assert.Equal(["Slow.Horses.S01.1080p.WEB-DL.H.264-PIER"], await Names(w, Want(SlowHorses, 1)));
        Assert.Contains("Slow.Horses.S01E02.1080p.WEB-DL.H.264-PIER", await Names(w, Want(SlowHorses, new EpisodeRef(1, 2))));
    }

    [Fact]
    public async Task Torrents_csv_is_read_on_because_the_best_may_come_last()
    {
        await using var w = await Start(open: true);
        await w.Add(Way("torrentscsv"));
        Made(w).Before = 60;
        Made(w).Asked.Clear();
        Assert.Contains("Arrival.2016.2160p.UHD.BluRay.REMUX.HDR.HEVC-HARBOR", await Names(w, Want(Arrival)));
        Assert.Equal(["", "&after=25", "&after=50"], Made(w).Asked.Take(3).Select(a => a.Split("q=Arrival%202016")[1]));
        // However many there are, movo stops after four pages
        Made(w).Before = 5000;
        Made(w).Asked.Clear();
        await Names(w, Want(Arrival));
        Assert.Equal(4, Made(w).Asked.Count);
    }

    [Fact]
    public async Task Knaben_is_asked_without_what_is_unsafe_or_for_adults()
    {
        await using var w = await Start(open: true);
        await w.Add(Way("knaben"));
        Assert.Contains(Made(w).Asked, a => a.StartsWith("api.knaben.org POST v1 {", StringComparison.Ordinal) && a.Contains("\"hide_xxx\":true") && a.Contains("\"hide_unsafe\":true"));
    }

    [Theory]
    [InlineData("torrentscsv", "empty", null)]
    [InlineData("torrentscsv", "limit", "limit")]
    [InlineData("torrentscsv", "page", "page")]
    [InlineData("torrentscsv", "torn", "page")]
    [InlineData("torrentscsv", "down", "down")]
    [InlineData("knaben", "empty", null)]
    [InlineData("knaben", "limit", "limit")]
    [InlineData("knaben", "page", "page")]
    [InlineData("knaben", "torn", "page")]
    [InlineData("knaben", "down", "down")]
    [InlineData("broadcasthenet", "empty", null)]
    [InlineData("broadcasthenet", "limit", "limit")]
    [InlineData("broadcasthenet", "page", "page")]
    [InlineData("broadcasthenet", "torn", "page")]
    [InlineData("broadcasthenet", "down", "down")]
    [InlineData("broadcasthenet", "-32001", "key")]
    [InlineData("broadcasthenet", "-32002", "limit")]
    [InlineData("broadcasthenet", "-32003", "key")]
    [InlineData("broadcasthenet", "-32004", "down")]
    [InlineData("eztv", "limit", "limit")]
    [InlineData("eztv", "empty", "page")]
    [InlineData("eztv", "page", "page")]
    [InlineData("eztv", "down", "down")]
    [InlineData("subsplease", "limit", "limit")]
    [InlineData("subsplease", "torn", "page")]
    public async Task Says_what_is_wrong(string id, string mood, string? code)
    {
        await using var w = await Start(open: true);
        Made(w).Mood[Host(id)] = mood;
        var r = await w.Try(Way(id));
        Assert.Equal((code, code is null), (r.Problem?.Code, r.Indexer is not null));
    }

    [Theory]
    [InlineData("torrentscsv")]
    [InlineData("knaben")]
    [InlineData("broadcasthenet")]
    public async Task An_answer_that_means_harm_does_none(string id)
    {
        await using var w = await Start(open: true);
        await w.Add(Way(id));
        Made(w).Mood[Host(id)] = "bad";
        var found = (await w.Releases.Search(id == "broadcasthenet" ? Want(SlowHorses, 1) : Want(Arrival))).Offers;
        Assert.True(found.Count <= 1);
        foreach (var o in found)
        {
            Assert.Equal((0, null, null), (o.Size, o.Seeds, o.PublishedAt));
            Assert.Matches("^magnet:\\?xt=urn:btih:[0-9a-f]{40}&", (await w.Releases.Fetch(o.Id)).Magnet);
        }

        Assert.DoesNotContain(w.Asked, a => a.At.Contains("192.168") || a.At.Contains("passwd"));
        Assert.Null((await w.Nora.Send("GET", "/api/indexers").Read<List<IndexerView>>()).Single().Trouble);
    }

    // ---------- BroadcasTheNet ----------

    [Fact]
    public async Task BroadcasTheNet_searches_by_number_and_part()
    {
        await using var w = await Start(open: true);
        var i = await w.Add(Way("broadcasthenet"));
        Made(w).Asked.Clear();
        var one = Assert.Single((await w.Releases.Search(Want(SlowHorses, 1))).Offers);
        Assert.Equal(("Slow.Horses.S01.1080p.WEB-DL.H.264-PIER", 14_000_000_000, 55), (one.Name, one.Size, one.Seeds));
        Assert.Contains("\"tvdb\":370524", Assert.Single(Made(w).Asked), StringComparison.Ordinal);
        Assert.NotEmpty((await w.Releases.Fetch(one.Id)).File!);
        Assert.Equal(["Slow.Horses.S01E02.1080p.WEB-DL.H.264-PIER"], (await Names(w, Want(SlowHorses, new EpisodeRef(1, 2)))).Where(n => n.Contains("E0")));
        // It has no films, so nobody asks it for one
        Made(w).Asked.Clear();
        await Names(w, Want(Arrival));
        Assert.Empty(Made(w).Asked);
        Assert.Equal((false, true), (i.Movies, i.Series));
    }

    [Fact]
    public async Task BroadcasTheNet_is_asked_once_more_without_the_part()
    {
        await using var w = await Start(open: true);
        await w.Add(Way("broadcasthenet"));
        Made(w).Mood[DocumentedSites.Broadcast] = "literal";
        Assert.Equal(["Slow.Horses.S01.1080p.WEB-DL.H.264-PIER"], await Names(w, Want(SlowHorses, 1)));
    }

    [Fact]
    public async Task BroadcasTheNet_needs_the_key_and_says_who_has_to_let_the_server_in()
    {
        await using var w = await Start(open: true);
        Assert.Equal("key", (await w.Nora.Send("POST", "/api/indexers", Draft("broadcasthenet")).Problem()).Field);
        var wrong = await w.Try(Draft("broadcasthenet", key: "another-key-12345"));
        Assert.Equal(("key", "key"), (wrong.Problem!.Code, wrong.Problem.Field));
        Assert.DoesNotContain("another-key", $"{wrong.Problem.Title} {wrong.Problem.Text} {string.Join(' ', wrong.Steps.Select(s => s.Text))}", StringComparison.Ordinal);
        Made(w).Mood[DocumentedSites.Broadcast] = "-32004";
        var stranger = await w.Try(Way("broadcasthenet"));
        Assert.Equal(("BroadcasTheNet doesn't know your server yet", FixKind.AnyWay), (stranger.Problem!.Title, stranger.Problem.Fix!.Kind));
        Assert.NotNull((await w.Try(Way("broadcasthenet") with { AnyWay = true })).Indexer);
        // The key goes to the one address and only inside the question
        Assert.DoesNotContain(w.Asked, a => a.At.Contains(DocumentedSites.Key));
    }

    // ---------- Sites that only have a feed ----------

    [Theory]
    [InlineData("eztv", false)]
    [InlineData("subsplease", true)]
    public async Task A_feed_that_comes_with_movo_is_read_like_any_other(string id, bool magnet)
    {
        await using var w = await Start(open: true);
        await w.Add(Way(id));
        await w.Round();
        w.Clock.Now += TimeSpan.FromHours(1);
        await w.Round();
        var one = Assert.Single((await w.Releases.Search(Want(SlowHorses, 1))).Offers, o => o.Name.Contains(".S01."));
        Assert.Equal(14.0, Math.Round(one.Size / 1e9, 1));
        if (magnet) Assert.StartsWith("magnet:", (await w.Releases.Fetch(one.Id)).Magnet, StringComparison.Ordinal);
    }
}
