using Movo.Contracts;
using Movo.Fakes;
using static Movo.Tests.World;

namespace Movo.Tests;

public class Unit3dTests
{
    const string Home = "http://localhost/unit3d/harbor";
    static readonly TitleInfo Arrival = PastLives with { Id = "m-329865", Name = "Arrival", OriginalName = "Arrival", Year = 2016, ImdbId = "tt2543164", OtherNames = [] };

    static Task<IndexerView> Add(World w, string site = "harbor", string how = "torznab") => w.Add(Draft(how, $"http://localhost/unit3d/{site}", FakeUnit3d.Key));
    static async Task<IEnumerable<string>> Names(World w, Wanted what) => (await w.Releases.Search(what)).Offers.Select(o => o.Name);

    [Theory]
    [InlineData("torznab")]
    [InlineData("newznab")]
    public async Task An_address_and_a_key_are_enough_whatever_somebody_chose(string how)
    {
        await using var w = await Start();
        var r = await w.Try(Draft(how, Home, FakeUnit3d.Key));
        Assert.Null(r.Problem);
        Assert.Equal([("Reach the address", StepState.Ok), ("Read what it can search", StepState.Ok), ("Check the key with a real search", StepState.Ok)], r.Steps.Select(s => (s.Title, s.State)));
        Assert.Equal(("It runs UNIT3D: movies by IMDb number, series by TheTVDB number, season and episode", "3 results for Arrival"), (r.Steps[1].Text, r.Steps[2].Text));
        Assert.True(r.Indexer is { Trouble: null, On: true, Movies: true, Series: true, AskedToday: 1, Site: { Protocol: Protocol.Torrent, Way: SiteWay.Key } });
        Assert.Equal("twice", (await w.Nora.Send("POST", "/api/indexers", Draft("torznab", Home, FakeUnit3d.Key)).Problem()).Code);
    }

    [Fact]
    public async Task A_refused_key_is_the_key_and_not_the_address()
    {
        await using var w = await Start();
        var r = await w.Try(Draft("torznab", Home, "an-old-key"));
        Assert.Equal(("key", "key", StepState.Bad), (r.Problem!.Code, r.Problem.Field, r.Steps[^1].State));
        Assert.Equal("Check the key with a real search", r.Steps[^1].Title);
        Assert.Empty(await w.Nora.Send("GET", "/api/indexers").Read<List<IndexerView>>());
    }

    [Fact]
    public async Task Finds_a_film_by_its_number_and_never_another_one()
    {
        await using var w = await Start();
        await Add(w);
        w.Unit3d.Asked.Clear();
        var found = await w.Releases.Search(Want(Arrival));
        Assert.Equal(["Arrival 2016 1080p BluRay x265-HARBOR", "Arrival 2016 2160p UHD BluRay REMUX HDR HEVC Atmos-HARBOR"], found.Offers.Select(o => o.Name).Order());
        Assert.Equal(["imdbId=2543164&perPage=100&page=1"], w.Unit3d.Asked);
    }

    [Fact]
    public async Task Without_the_first_number_it_asks_with_the_one_of_TMDB_and_the_name_decides()
    {
        await using var w = await Start();
        await Add(w);
        w.Unit3d.Asked.Clear();
        var found = await Names(w, Want(PastLives));
        Assert.Contains("Past Lives 2023 1080p WEB-DL H.264-PIER", found);
        Assert.DoesNotContain(found, n => n.StartsWith("A Harbour", StringComparison.Ordinal));
        Assert.Equal("tmdbId=666277&perPage=100&page=1", w.Unit3d.Asked.Last());
    }

    [Fact]
    public async Task Finds_a_season_and_an_episode()
    {
        await using var w = await Start();
        await Add(w);
        Assert.Contains("Slow Horses S01 1080p WEB-DL H.264-PIER", await Names(w, Want(SlowHorses with { TvdbId = 370524 }, 1)));
        Assert.Equal(["Slow Horses S01E02 1080p WEB-DL H.264-PIER"], await Names(w, Want(SlowHorses with { TvdbId = 370524 }, new EpisodeRef(1, 2))));
    }

    [Fact]
    public async Task What_somebody_turned_off_is_left_out()
    {
        await using var w = await Start();
        var i = await Add(w);
        await w.Change(i.Id, new { skip = 2045 });
        Assert.Equal(["Arrival 2016 1080p BluRay x265-HARBOR"], await Names(w, Want(Arrival)));
        await w.Change(i.Id, new { skip = 2050 });
        Assert.DoesNotContain(await Names(w, Want(PastLives)), n => n.Contains("DISC", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Reads_more_than_one_page()
    {
        await using var w = await Start();
        await Add(w, "many");
        w.Unit3d.Asked.Clear();
        Assert.Equal(130, (await w.Releases.Search(Want(Arrival))).Offers.Count);
        Assert.Equal(2, w.Unit3d.Asked.Count);
    }

    [Fact]
    public async Task Fetches_the_file_and_keeps_its_way_after_a_restart()
    {
        await using var w = await Start();
        await Add(w);
        await using var again = await Start(w);
        var offer = (await again.Releases.Search(Want(Arrival))).Offers[0];
        Assert.NotNull((await again.Releases.Fetch(offer.Id, default)).File);
    }

    [Fact]
    public async Task A_break_the_site_asks_for_is_kept()
    {
        await using var w = await Start();
        var r = await w.Try(Draft("torznab", "http://localhost/unit3d/busy", FakeUnit3d.Key));
        Assert.Equal("limit", r.Problem!.Code);
    }
}
