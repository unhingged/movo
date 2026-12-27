using System.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using Xunit.Abstractions;
using static Movo.Tests.World;

namespace Movo.Tests;

public class QualityTests(ITestOutputHelper say)
{
    static readonly QualityDraft Mine = new("For the projector", [2160], true, 40, 70, 8, 20);

    static OfferView Offer(string name, double gb, int? seeds = 50, Protocol protocol = Protocol.Torrent) => new(name, name, "", "", protocol, (long)(gb * 1e9), seeds, null, ReleaseName.Read(name), false, 0, [], []);

    static OfferView Judged(string name, double gb, Wanted wanted, string quality = "tv", Taste? taste = null, int? seeds = 50) =>
        Judge.Of(Offer(name, gb, seeds), wanted, Quality.Ready.First(q => q.Id == quality), taste ?? new(), 5);

    [Theory]
    [InlineData("Past.Lives.2023.1080p.WEB-DL.H.264-A", 6, null)]
    [InlineData("Past.Lives.2023.2160p.WEB-DL.HDR.H.265-A", 18, null)]
    [InlineData("Past.Lives.2023.720p.WEB-DL.H.264-A", 3, "720p isn't in \"Good on a TV\"")]
    [InlineData("Past.Lives.2023.WEB-DL.H.264-A", 3, "Nobody says how sharp it is")]
    [InlineData("Past.Lives.2023.1080p.HDCAM.x264-A", 3, "Filmed in a cinema")]
    [InlineData("Past.Lives.2023.1080p.BluRay.REMUX.AVC-A", 31, "31 GB is over the limit")]
    [InlineData("Past.Lives.2023.2160p.WEB-DL.H.265-A", 0.9, "0.9 GB is too small to be real")]
    [InlineData("Past.Lives.2023.1080p.WEB-DL.ITALIAN.H.264-A", 6, "Italian only")]
    [InlineData("Past.Lives.2023.1080p.WEB-DL.ITA.FRENCH.H.264-A", 6, "Italian and French only")]
    public void Says_why_not_in_plain_words(string name, double gb, string? why)
    {
        var offer = Judged(name, gb, Want(PastLives));
        Assert.Equal(why is null, offer.Fits);
        Assert.Equal(why is null ? [] : [why], offer.WhyNot);
        Assert.Equal(offer.Fits, offer.Score > 0);
    }

    [Fact]
    public void Nobody_sharing_counts_only_for_torrents()
    {
        Assert.Equal(["Nobody shares it"], Judged("Past.Lives.2023.1080p.WEB-DL.H.264-A", 6, Want(PastLives), seeds: 0).WhyNot);
        Assert.Equal(["Almost nobody shares it"], Judged("Past.Lives.2023.1080p.WEB-DL.H.264-A", 6, Want(PastLives), seeds: 4).WhyNot);
        Assert.True(Judged("Past.Lives.2023.1080p.WEB-DL.H.264-A", 6, Want(PastLives), seeds: null).Fits);
    }

    [Fact]
    public void The_language_a_film_was_made_in_counts_when_the_household_says_so()
    {
        // Parasite is Korean, and a release that says nothing is taken to be that
        const string name = "Parasite.2019.1080p.BluRay.x265-A";
        Assert.Contains("Korean, as it was made", Judged(name, 9, Want(Parasite)).Why);
        Assert.Equal(["Korean only"], Judged(name, 9, Want(Parasite), taste: new() { Original = false }).WhyNot);
        // English has a switch of its own, so off means off, also for what was made in English
        Assert.Equal(["English only"], Judged("Past.Lives.2023.1080p.BluRay.x265-HARBOR", 9, Want(PastLives), taste: new() { Languages = ["Hungarian"] }).WhyNot);
        Assert.Equal(["No Hungarian sound"], Judged(name, 9, Want(Parasite, null, null, "Hungarian")).WhyNot);
        Assert.Equal(["No Hungarian sound"], Judged("Past.Lives.2023.1080p.BluRay.x265-HARBOR", 9, Want(PastLives, null, null, "Hungarian")).WhyNot);
        Assert.Equal(["German only", "No Hungarian sound"], Judged("Past.Lives.2023.1080p.WEB-DL.GERMAN.x264-KINO", 9, Want(PastLives, null, null, "Hungarian")).WhyNot);
        Assert.Contains("Hungarian sound", Judged("Past.Lives.2023.1080p.BluRay.HUN.x265-HARBOR", 9, Want(PastLives, null, null, "Hungarian")).Why);
        var both = Judged("Parasite.2019.1080p.BluRay.x265.HUN.KOR-A", 9, Want(Parasite, null, null, "Hungarian"));
        Assert.True(both.Fits);
        Assert.Contains("Hungarian sound", both.Why);
    }

    [Fact]
    public void Sizes_count_for_each_episode()
    {
        Assert.True(Judged("Slow.Horses.S01.1080p.WEB-DL.H.264-A", 19, Want(SlowHorses, 1)).Fits);
        Assert.Equal(["54 GB is over the limit"], Judged("Slow.Horses.S01.1080p.WEB-DL.H.264-A", 54, Want(SlowHorses, 1)).WhyNot);
        Assert.Equal(["9.0 GB is over the limit"], Judged("Slow.Horses.S01E02.1080p.WEB-DL.H.264-A", 9, Want(SlowHorses, new EpisodeRef(1, 2))).WhyNot);
        Assert.True(Judged("Slow.Horses.S01E01-E03.1080p.WEB-DL.H.264-A", 9, Want(SlowHorses, 1)).Fits);
    }

    [Fact]
    public void A_part_of_what_is_wanted_fits_and_says_so_but_the_whole_comes_first()
    {
        var part = Judged("Slow.Horses.S01E02.1080p.WEB-DL.H.264-A", 3, Want(SlowHorses, 1));
        var whole = Judged("Slow.Horses.S01.1080p.WEB-DL.H.264-A", 19, Want(SlowHorses, 1));
        Assert.True(part.Fits);
        Assert.Contains("Only episode 2 of season 1", part.Why);
        Assert.True(whole.Score > part.Score);
        Assert.Equal(["Doesn't hold what is wanted"], Judged("Slow.Horses.S02.1080p.WEB-DL.H.264-A", 19, Want(SlowHorses, 1)).WhyNot);
    }

    [Fact]
    public void Each_ready_choice_puts_its_own_kind_on_top()
    {
        OfferView[] all = [Offer("Past.Lives.2023.2160p.UHD.BluRay.REMUX.DV.HDR.HEVC-A", 58), Offer("Past.Lives.2023.2160p.WEB-DL.HDR.H.265-B", 17), Offer("Past.Lives.2023.1080p.WEB-DL.H.264-C", 6), Offer("Past.Lives.2023.1080p.WEBRip.x265-D", 2.6), Offer("Past.Lives.2023.720p.WEB-DL.H.264-E", 2)];
        string Best(string quality) => Judge.Order(all.Select(o => Judge.Of(o, Want(PastLives), Quality.Ready.First(q => q.Id == quality), new(), 5)))[0].Name[^1..];
        Assert.Equal(("D", "B", "A"), (Best("small"), Best("tv"), Best("best")));
    }

    [Fact]
    public async Task Judging_again_is_quick_and_asks_nobody()
    {
        await using var w = await Start();
        await w.Torznab();
        var found = await w.Releases.Search(Want(PastLives));
        var asked = w.Asked.Count;
        var many = Enumerable.Range(0, 300).Select(n => found.Offers[n % found.Offers.Count]).ToList();
        w.Releases.Judge(many, Want(PastLives));
        var started = Stopwatch.GetTimestamp();
        for (var n = 0; n < 20; n++) w.Releases.Judge(many, Want(PastLives, null, "best"));
        var each = Stopwatch.GetElapsedTime(started) / 20;
        say.WriteLine($"300 offers judged in {each.TotalMilliseconds:0.00} ms");
        Assert.True(each < TimeSpan.FromMilliseconds(50));
        Assert.Equal(asked, w.Asked.Count);
        Assert.Equal(found.Offers.Select(o => o.Id).Order(), w.Releases.Judge(found.Offers, Want(PastLives, null, "small")).Select(o => o.Id).Order());
    }

    [Fact]
    public async Task What_was_chosen_reaches_the_request_page_and_stays_after_a_restart()
    {
        await using var w = await Start();
        var own = await w.Nora.Send("POST", "/api/quality/own", Mine).Read<QualityView>();
        await w.Nora.Send("PUT", "/api/quality", new { movies = own.Id, series = "small", languages = new[] { "Hungarian", "Klingon" }, original = false }).Read<QualitySettings>();
        await Check(w);
        await using var again = await Start(w);
        await Check(again);

        async Task Check(World at)
        {
            var movies = await at.Releases.Choices(TitleKind.Movie);
            Assert.Equal((own.Id, "small"), (movies.Default, (await at.Releases.Choices(TitleKind.Series)).Default));
            Assert.Equal(["small", "tv", "best", own.Id], movies.All.Select(q => q.Id));
            Assert.Equal("4K, HDR first, up to 70 GB a movie", movies.All[^1].Text);
            Assert.Equal(["Hungarian"], movies.Languages);
        }
    }

    [Fact]
    public async Task Languages_that_are_pressed_together_all_count()
    {
        await using var w = await Start();
        Task<QualitySettings> Put(object change) => w.Nora.Send("PUT", "/api/quality", change).Read<QualitySettings>();
        await Task.WhenAll(Put(new { accept = "German" }), Put(new { accept = "French" }), Put(new { drop = "English" }), Put(new { movies = "best" }));
        var now = await Put(new { accept = "Klingon" });
        Assert.Equal(["French", "German", "Hungarian"], now.Languages.Order());
        Assert.Equal("best", now.Movies);
        await Put(new { languages = new[] { "German" } });
        Assert.Equal("languages", (await w.Nora.Send("PUT", "/api/quality", new { drop = "German" }).Problem()).Code);
    }

    [Fact]
    public async Task An_own_quality_can_be_changed_and_removed_but_not_while_it_is_chosen()
    {
        await using var w = await Start();
        var own = await w.Nora.Send("POST", "/api/quality/own", Mine).Read<QualityView>();
        Assert.Equal("name", (await w.Nora.Send("POST", "/api/quality/own", Mine with { Name = " small FILES " }).Problem()).Field);
        Assert.Equal("resolutions", (await w.Nora.Send("POST", "/api/quality/own", Mine with { Name = "x", Resolutions = [5] }).Problem()).Field);
        Assert.Equal("movieBest", (await w.Nora.Send("POST", "/api/quality/own", Mine with { Name = "x", MovieBest = 90 }).Problem()).Field);
        Assert.Equal("episodeMost", (await w.Nora.Send("POST", "/api/quality/own", Mine with { Name = "x", EpisodeMost = 0 }).Problem()).Field);
        Assert.Equal("ready", (await w.Nora.Send("PUT", "/api/quality/own/tv", Mine).Problem()).Code);
        Assert.Equal("Cinema", (await w.Nora.Send("PUT", $"/api/quality/own/{own.Id}", Mine with { Name = "Cinema" }).Read<QualityView>()).Name);
        await w.Nora.Send("PUT", "/api/quality", new { movies = own.Id }).Read<QualitySettings>();
        Assert.Equal("in-use", (await w.Nora.Send("DELETE", $"/api/quality/own/{own.Id}").Problem()).Code);
        await w.Nora.Send("PUT", "/api/quality", new { movies = "tv" }).Read<QualitySettings>();
        (await w.Nora.Send("DELETE", $"/api/quality/own/{own.Id}")).EnsureSuccessStatusCode();
        Assert.Equal("missing", (await w.Nora.Send("PUT", "/api/quality", new { movies = own.Id }).Problem()).Code);
        Assert.Equal("languages", (await w.Nora.Send("PUT", "/api/quality", new { languages = Array.Empty<string>() }).Problem()).Code);
        // A request that still asks for the one that is gone gets the household's choice
        Assert.Equal("tv", w.App.Services.GetRequiredService<Quality>().Of(own.Id, TitleKind.Movie).Id);
    }

    [Fact]
    public async Task The_example_is_judged_like_the_real_thing()
    {
        await using var w = await Start();
        foreach (var id in new[] { "small", "tv", "best" })
            foreach (var kind in new[] { "movie", "series" })
            {
                var example = await w.Nora.Send("GET", $"/api/quality/example?id={id}&kind={kind}").Read<QualityExample>();
                Assert.True(example.Offers[0].Fits);
                Assert.Contains(example.Offers, o => !o.Fits);
            }
    }
}
