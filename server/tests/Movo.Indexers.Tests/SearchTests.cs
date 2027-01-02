using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using static Movo.Tests.World;

namespace Movo.Tests;

public class SearchTests
{
    // ---------- What an indexer says next to the name ----------

    static ReleaseFacts Told(string name, string attributes) => Newznab.ToHit(Assert.Single(Rss.Read(Encoding.UTF8.GetBytes(
        $"<rss xmlns:torznab=\"http://torznab.com/schemas/2015/feed\"><channel><item><title>{name}</title><enclosure url=\"https://northlight.example/get/1\" length=\"7800000000\" type=\"application/x-bittorrent\"/>{attributes}</item></channel></rss>")).Items), new("https://northlight.example/"), Protocol.Torrent)!.Read().Facts;

    static string Attr(string name, params string[] values) => string.Concat(values.Select(v => $"<torznab:attr name=\"{name}\" value=\"{v}\"/>"));

    [Theory]
    [InlineData("Hungarian", "Hungarian")]
    [InlineData("hun", "Hungarian")]
    [InlineData("hu", "Hungarian")]
    [InlineData("HU-hu", "Hungarian")]
    [InlineData("Magyar (5.1)", "Hungarian")]
    [InlineData("English - Hungarian", "English,Hungarian")]
    [InlineData("eng, hun", "English,Hungarian")]
    [InlineData("English/German|Hungarian;Klingon", "English,German,Hungarian")]
    [InlineData("English (HI), Hungarian [forced]", "English,Hungarian")]
    [InlineData("English HI", "English")]
    [InlineData("pt-BR", "Portuguese")]
    [InlineData("Klingon", "")]
    [InlineData("Unknown", "")]
    [InlineData("0", "")]
    [InlineData("  ", "")]
    [InlineData("", "")]
    public void Reads_the_languages_an_indexer_sends(string value, string languages)
    {
        var facts = Told("Arrival.2016.1080p.BluRay.x265-HARBOR", Attr("language", value) + Attr("subs", value));
        Assert.Equal((languages, languages), (string.Join(',', facts.Languages), string.Join(',', facts.Subtitles)));
    }

    [Fact]
    public void One_attribute_for_each_language_counts_too()
    {
        var facts = Told("Arrival.2016.1080p.BluRay.x265-HARBOR", Attr("language", "English", "", "hun", "Elvish") + Attr("subs", "en", "hu"));
        Assert.Equal(["English", "Hungarian"], facts.Languages);
        Assert.Equal(["English", "Hungarian"], facts.Subtitles);
    }

    [Fact]
    public void What_the_indexer_says_comes_before_what_the_name_says()
    {
        Assert.Equal(["Hungarian", "German"], Told("Arrival.2016.1080p.WEB-DL.GERMAN.x264-KINO", Attr("language", "Hungarian")).Languages);
        Assert.Equal(["German"], Told("Arrival.2016.1080p.WEB-DL.GERMAN.x264-KINO", Attr("language", "")).Languages);
        Assert.Equal(["Hungarian", "English"], Told("Arrival.2016.1080p.WEB-DL.HUN.SUBS.x264-KINO", Attr("subs", "hun, eng")).Subtitles);
        Assert.Empty(Told("Arrival.2016.1080p.WEB-DL.x264-KINO", Attr("subs", "no")).Subtitles);
    }

    [Theory]
    [InlineData("HUNSUB", "Hungarian")]
    [InlineData("ENG+HUN.Subs", "English,Hungarian")]
    [InlineData("VOSTFR", "French")]
    [InlineData("MULTiSUBS", "")]
    public void A_name_says_what_can_be_read(string tag, string languages) => Assert.Equal(languages, string.Join(',', ReleaseName.Read($"Arrival.2016.1080p.WEB-DL.{tag}.x264-KINO").Subtitles));

    // ---------- Asking ----------

    [Fact]
    public async Task Finds_by_number_and_puts_the_best_first()
    {
        await using var w = await Start();
        await w.Torznab();
        var found = await w.Releases.Search(Want(PastLives));
        Assert.Equal((1, 1, 8), (found.Asked, found.Answered, found.Offers.Count));
        Assert.Contains("imdbid=13238346", w.To("t=movie")[^1]);
        Assert.Equal("Past.Lives.2023.2160p.WEB-DL.DV.HDR.DDP5.1.H.265-LANTERN", found.Offers[0].Name);
        Assert.Equal(found.Offers.OrderByDescending(o => o.Fits).ThenByDescending(o => o.Score).Select(o => o.Id), found.Offers.Select(o => o.Id));
    }

    [Fact]
    public async Task Finds_by_name_where_a_site_knows_no_numbers()
    {
        await using var w = await Start();
        await w.Newznab("names");
        Assert.Equal(8, (await w.Releases.Search(Want(Parasite))).Offers.Count);
        Assert.Contains("q=Parasite%202019", w.To("t=movie")[^1]);
        var season = await w.Releases.Search(Want(SlowHorses, 3));
        Assert.All(season.Offers, o => Assert.Equal([3], o.Facts.Seasons));
        Assert.Contains("season=3", w.To("t=tvsearch")[^1]);
    }

    [Fact]
    public async Task Asks_for_an_episode_a_season_or_everything()
    {
        await using var w = await Start();
        await w.Torznab();
        var one = await w.Releases.Search(Want(SlowHorses, new EpisodeRef(2, 4)));
        Assert.Equal("Slow.Horses.S02E04.1080p.WEB-DL.DDP5.1.H.264-HARBOR", Assert.Single(one.Offers).Name);
        var all = await w.Releases.Search(Want(SlowHorses));
        Assert.True(all.Offers.Count > 30);
        Assert.Contains(all.Offers, o => o.Why.Contains("Only season 4"));
    }

    [Fact]
    public async Task A_daily_episode_is_found_by_its_day()
    {
        await using var w = await Start();
        await w.Torznab();
        var daily = Assert.Single((await w.Releases.Search(Want(SlowHorses))).Offers, o => o.Name.EndsWith("DAILY", StringComparison.Ordinal));
        Assert.Equal((new DateOnly(2022, 1, 17), 1, 2), (daily.Facts.Aired, daily.Facts.Seasons[0], daily.Facts.Episodes[0]));
    }

    [Fact]
    public async Task The_same_release_on_two_sites_is_one_offer()
    {
        await using var w = await Start();
        var first = await w.Torznab("one");
        await w.Torznab("two");
        await w.Newznab("three");
        await w.Change(first.Id, new { when = "first" });
        var offers = (await w.Releases.Round(Want(PastLives), null, true, default)).Offers;
        // Torrents once, and the same names from Usenet as another way to get them
        Assert.Equal((8, 8), (offers.Count(o => o.Protocol is Protocol.Torrent), offers.Count(o => o.Protocol is Protocol.Usenet)));
        Assert.All(offers.Where(o => o.Protocol is Protocol.Torrent), o => Assert.Equal(first.Id, o.IndexerId));
    }

    [Fact]
    public async Task Those_for_later_are_only_asked_when_the_others_have_nothing_that_fits()
    {
        await using var w = await Start();
        await w.Torznab("one");
        var last = await w.Torznab("two");
        await w.Change(last.Id, new { when = "last" });
        var before = w.To("/two/").Count;
        await w.Releases.Search(Want(PastLives));
        Assert.Equal(before, w.To("/two/").Count);
        await w.Releases.Search(Want(PastLives, null, null, "Icelandic"));
        Assert.Equal(before + 1, w.To("/two/").Count);
    }

    [Fact]
    public async Task One_that_fails_never_spoils_the_others()
    {
        await using var w = await Start();
        // The slow one takes 40 seconds, and the others get enough time on a busy computer
        w.Releases.SiteTime = TimeSpan.FromSeconds(4);
        await w.Torznab("good");
        var down = await w.Torznab("down", anyWay: true);
        w.Clock.Now += TimeSpan.FromMinutes(6);
        // Half a feed: what came before the break counts
        await w.Torznab("nonsense");
        await w.App.With(async s =>
        {
            var db = s.GetRequiredService<Db>();
            db.Add(new Indexer { Id = "slow", Site = "torznab", Name = "Slow", Address = "http://localhost/torznab/slow" });
            db.Add(new Indexer { Id = "weird", Site = "torznab", Name = "Weird", Address = "http://localhost/torznab/page" });
            return await db.SaveChangesAsync();
        });
        var round = await w.Releases.Round(Want(PastLives), null, true, default);
        Assert.Equal(8, round.Offers.Count);
        Assert.Equal(5, round.Asked.Count);
        Assert.Equal(["Down", "Slow", "Weird"], round.Asked.Where(a => a.Problem is not null).Select(a => a.Name).Order());
        Assert.True(round.Asked.Single(a => a.Name == "Nonsense").Results is > 0 and < 8);
        Assert.Equal(TroubleKind.Down, (await w.See("slow")).Trouble!.Kind);
        Assert.Equal(TroubleKind.Page, (await w.See("weird")).Trouble!.Kind);
        Assert.Equal(w.Clock.Now.AddMinutes(15), (await w.See(down.Id)).Trouble!.Until);
    }

    [Fact]
    public async Task A_site_that_fails_rests_longer_each_time_and_comes_back_by_itself()
    {
        await using var w = await Start();
        await w.Add(Draft("archive"));
        var archive = (await w.Nora.Send("GET", "/api/indexers").Read<List<IndexerView>>())[0].Id;
        w.Archive.Down = true;
        foreach (var minutes in new[] { 5, 15, 30, 60, 60 })
        {
            await w.Releases.Search(Want(PastLives));
            Assert.Equal(w.Clock.Now.AddMinutes(minutes), (await w.See(archive)).Trouble!.Until);
            var asked = w.Asked.Count;
            var found = await w.Releases.Search(Want(PastLives));
            Assert.Equal((1, 0, asked), (found.Asked, found.Answered, w.Asked.Count));
            w.Clock.Now += TimeSpan.FromMinutes(minutes);
        }

        w.Archive.Down = false;
        await using var again = await Start(w);
        await again.Round();
        Assert.Null((await again.See(archive)).Trouble);
    }

    [Fact]
    public async Task The_searches_of_a_day_are_kept_also_after_a_restart()
    {
        await using var w = await Start();
        var i = await w.Torznab();
        await w.Change(i.Id, new { cap = 2 });
        await w.Releases.Search(Want(PastLives));
        await using var again = await Start(w);
        var asked = w.Asked.Count;
        var round = await again.Releases.Round(Want(PastLives), null, true, default);
        Assert.Equal((0, new QuietSite(i.Name, "no searches left today")), (round.Asked.Count, Assert.Single(round.NotAsked)));
        Assert.Equal(asked, w.Asked.Count);
        var trouble = (await again.See(i.Id)).Trouble!;
        Assert.Equal((TroubleKind.Limit, new DateTimeOffset(2026, 12, 28, 0, 0, 0, TimeSpan.Zero)), (trouble.Kind, trouble.Until));
        w.Clock.Now += TimeSpan.FromDays(1);
        Assert.Null((await again.See(i.Id)).Trouble);
        Assert.Equal(8, (await again.Releases.Search(Want(PastLives))).Offers.Count);
        // Everything of a series is more than two questions, and it stops at two
        await again.Releases.Search(Want(SlowHorses));
        Assert.Equal(2, (await again.See(i.Id)).AskedToday);
    }

    [Fact]
    public async Task A_key_that_is_refused_is_not_tried_again()
    {
        await using var w = await Start();
        var i = await w.Torznab();
        await w.App.With(async s =>
        {
            var row = (await s.GetRequiredService<Db>().Set<Indexer>().FindAsync(i.Id))!;
            row.Secret = s.GetRequiredService<Secrets>().Lock("{\"key\":\"wrong\"}");
            return await s.GetRequiredService<Db>().SaveChangesAsync();
        });
        await w.Releases.Search(Want(PastLives));
        w.Clock.Now += TimeSpan.FromDays(3);
        await w.Round();
        var asked = w.Asked.Count;
        Assert.Equal((1, 0), await w.Releases.Search(Want(PastLives)) is var f ? (f.Asked, f.Answered) : default);
        Assert.Equal((asked, TroubleKind.Key), (w.Asked.Count, (await w.See(i.Id)).Trouble!.Kind));
    }

    [Fact]
    public async Task The_page_shows_what_the_last_days_brought()
    {
        await using var w = await Start();
        var i = await w.Torznab();
        var found = await w.Releases.Search(Want(PastLives));
        await w.Releases.Fetch(found.Offers[0].Id);
        w.Clock.Now += TimeSpan.FromDays(1);
        var page = await w.Nora.Send("GET", $"/api/indexers/{i.Id}").Read<IndexerPage>();
        Assert.Equal(7, page.Days.Count);
        Assert.Equal(new IndexerDay(new(2026, 12, 27), 2, 8, 1), page.Days[^2]);
        Assert.Equal(new IndexerDay(new(2026, 12, 28), 0, 0, 0), page.Days[^1]);
    }

    [Fact]
    public async Task Without_an_indexer_nobody_is_asked()
    {
        await using var w = await Start();
        Assert.Equal((0, 0), await w.Releases.Search(Want(PastLives)) is var f ? (f.Asked, f.Offers.Count) : default);
    }

    // ---------- Getting ----------

    [Fact]
    public async Task Offers_last_an_hour_also_after_a_restart()
    {
        await using var w = await Start();
        await w.Torznab();
        var offer = (await w.Releases.Search(Want(PastLives))).Offers[0];
        w.Clock.Now += TimeSpan.FromMinutes(59);
        await using var again = await Start(w);
        await again.Round();
        var grab = await again.Releases.Fetch(offer.Id);
        Assert.Equal((Protocol.Torrent, offer.Name, new Sharing(1, TimeSpan.FromDays(5))), (grab.Protocol, grab.Name, grab.Sharing));
        w.Clock.Now += TimeSpan.FromMinutes(2);
        Assert.Equal("offer-gone", (await Assert.ThrowsAsync<Problem>(() => again.Releases.Fetch(offer.Id))).Code);
        await again.Round();
        Assert.Equal("offer-gone", (await Assert.ThrowsAsync<Problem>(() => again.Releases.Fetch(offer.Id))).Code);
    }

    [Fact]
    public async Task A_web_page_in_place_of_the_file_is_refused()
    {
        await using var w = await Start();
        await w.Newznab("login");
        var offer = (await w.Releases.Search(Want(PastLives))).Offers[0];
        Assert.Contains("sent a web page in place of the file", (await Assert.ThrowsAsync<Problem>(() => w.Releases.Fetch(offer.Id))).Message);
    }

    [Fact]
    public async Task An_nzb_has_no_sharing_rule()
    {
        await using var w = await Start();
        await w.Newznab();
        var grab = await w.Releases.Fetch((await w.Releases.Search(Want(PastLives))).Offers[0].Id);
        Assert.Equal((Protocol.Usenet, null), (grab.Protocol, grab.Sharing));
        Assert.StartsWith("<?xml", Encoding.UTF8.GetString(grab.File!));
    }

    [Fact]
    public async Task A_file_on_another_host_is_fetched_through_the_careful_door()
    {
        await using var w = await Start();
        await w.Torznab("away");
        await w.Releases.Fetch((await w.Releases.Search(Want(PastLives))).Offers[0].Id);
        Assert.Equal((Lines.Away, ""), w.Asked[^1] is var a ? (a.Door, a.Cookies) : default);
        Assert.All(w.Asked.Where(a => a.At.Contains("localhost")), a => Assert.Equal(Lines.AtHome, a.Door));
    }

    // ---------- Links somebody pasted ----------

    [Fact]
    public async Task Takes_a_magnet_link()
    {
        await using var w = await Start();
        const string link = "magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=Past.Lives.2023.1080p.WEB-DL.H.264-A&xl=6100000000";
        var offer = await w.Releases.FromLink($" {link} ", Want(PastLives));
        Assert.True(offer is { Fits: true, Size: 6_100_000_000, IndexerName: "Magnet link" });
        Assert.Equal(link, (await w.Releases.Fetch(offer.Id)).Magnet);
        Assert.Equal("Its name doesn't say Parasite", (await w.Releases.FromLink(link, Want(Parasite))).WhyNot[0]);
        foreach (var bad in new[] { "magnet:?dn=x", "hello", "file:///etc/hosts", "https://me:pw@example.com/x.torrent", "https://ncore.pro/torrents.php?id=1" })
            Assert.Equal("link", (await Assert.ThrowsAsync<Problem>(() => w.Releases.FromLink(bad, Want(PastLives)))).Field);
    }

    [Fact]
    public async Task Takes_a_file_of_a_site_here_and_a_page_of_Internet_Archive()
    {
        await using var w = await Start();
        var i = await w.Torznab();
        var number = FakeReleases.Named("past lives harbor").First().Number;
        var offer = await w.Releases.FromLink($"http://localhost/torznab/good/get/{number}?apikey=abc123", Want(PastLives));
        Assert.Equal((i.Id, "Past.Lives.2023.1080p.WEB-DL.DDP5.1.H.264-HARBOR.mkv", true), (offer.IndexerId, offer.Name, offer.Fits));
        Assert.Equal(6_100_000_000, offer.Size);
        Assert.NotNull((await w.Releases.Fetch(offer.Id)).File);
        Assert.Equal("link", (await Assert.ThrowsAsync<Problem>(() => w.Releases.FromLink("http://localhost/feed/page", Want(PastLives)))).Field);
        var film = await w.Releases.FromLink("https://archive.org/details/past_lives_made_up", Want(PastLives));
        Assert.Equal((1080, "Internet Archive"), (film.Facts.Resolution, film.IndexerName));
    }

    [Theory]
    [InlineData("http://127.0.0.1:9/x.torrent")]
    [InlineData("http://[::1]:9/x.torrent")]
    [InlineData("http://192.168.1.1/x.torrent")]
    [InlineData("http://169.254.169.254/latest/meta-data")]
    [InlineData("http://localhost:9/x.torrent")]
    public async Task A_pasted_link_never_reaches_into_the_home_network(string link)
    {
        // The real doors this time, not the made-up ones
        await using var app = await TestApp.Start([new IndexersModule()]);
        var problem = await Assert.ThrowsAsync<Problem>(() => app.Services.GetRequiredService<IReleases>().FromLink(link, Want(PastLives)));
        Assert.Contains("inside a home network", problem.Message);
    }

    // ---------- Files ----------

    [Fact]
    public void Knows_a_torrent_and_an_nzb_from_anything_else()
    {
        var release = FakeReleases.All[0];
        var (torrent, nzb) = (FakeReleases.Torrent(release), Encoding.UTF8.GetBytes(FakeReleases.Nzb(release)));
        Assert.Equal(($"{release.Name}.mkv", (long)(release.Gb * 1e9)), Files.Torrent(torrent) is var t ? (t.Name, t.Size) : default);
        Assert.Equal((release.Name, (long)(release.Gb * 1e9)), Files.Nzb(nzb) is var n ? (n.Name, n.Size) : default);
        // Cut off anywhere, or with one byte changed, it is refused or read, and nothing else happens
        for (var cut = 0; cut < torrent.Length; cut++) Assert.Throws<Problem>(() => Files.Torrent(torrent[..cut]));
        for (var cut = 0; cut < nzb.Length - 20; cut += 7) Assert.Throws<Problem>(() => Files.Nzb(nzb[..cut]));
        var random = new Random(7);
        for (var round = 0; round < 3000; round++)
        {
            var broken = torrent.ToArray();
            broken[random.Next(broken.Length)] = (byte)random.Next(256);
            try { Files.Torrent(broken); } catch (Problem) { }
        }

        foreach (var text in new[] { "", "<html></html>", "d4:infode", "i5e", new string('l', 100_000), "d4:info99999999999:x", "<nzb></nzb>", "<!DOCTYPE nzb [<!ENTITY a \"aaaaaaaaaa\"><!ENTITY b \"&a;&a;&a;\">]><nzb>&b;</nzb>" })
        {
            Assert.Throws<Problem>(() => Files.Torrent(Encoding.UTF8.GetBytes(text)));
            Assert.Throws<Problem>(() => Files.Nzb(Encoding.UTF8.GetBytes(text)));
        }
    }

    [Theory]
    [InlineData("7.2 GiB", 7730941132L)]
    [InlineData("7,2 GB", 7200000000L)]
    [InlineData("1.234,5 MB", 1234500000L)]
    [InlineData("1,234.5 MB", 1234500000L)]
    [InlineData("734 003 200 bytes", 734003200L)]
    [InlineData("734,003,200 B", 734003200L)]
    [InlineData("Size: 350 MB, 12 files", 350000000L)]
    [InlineData("nothing", null)]
    public void Reads_a_size_however_it_is_written(string text, long? bytes) => Assert.Equal(bytes, Rss.SizeOf(text));
}
