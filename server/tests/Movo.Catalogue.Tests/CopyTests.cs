using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>What the page of a title says about the copy that is here: what is really in the files, and nothing before movo has read them.</summary>
public class CopyTests
{
    static readonly FilmFacts Plain = new(1080, false, false, false, 2, false, false, false), Best = new(2160, true, true, true, 8, true, true, true);

    static async Task<CopyView> Copy(Home home, string id) => (await (await home.App.SignIn("Nora", Role.Owner)).Send("GET", $"/api/titles/{id}").Read<TitleView>()).Copy!;

    /// <summary>What the small signs are drawn from.</summary>
    static (int?, bool?, bool?, bool?, int?, bool?, bool?, bool?) Signs(CopyView c) => (c.AllResolution, c.AllHdr, c.AllDolbyVision, c.Atmos, c.Channels, c.Sdh, c.AudioDescription, c.HasSubtitles);
    static readonly (int?, bool?, bool?, bool?, int?, bool?, bool?, bool?) Unknown = default;

    static async Task<Home> Film(params string[] names)
    {
        var home = await Home.Start();
        foreach (var name in names) home.Movie($"Salt Road (1978)/{name}", 6);
        await home.Both();
        return home;
    }

    [Fact]
    public async Task A_4K_film_whose_name_says_nothing_says_so_once_it_is_read()
    {
        await using var home = await Film("Salt Road (1978).mkv");
        var before = await Copy(home, "m-127");
        Assert.Equal((null, false, false), (before.Resolution, before.Hdr, before.DolbyVision));
        Assert.Equal(Unknown, Signs(before));

        home.Films.Some["Salt Road (1978).mkv"] = Best;
        home.Words.Here = [];
        var after = await Copy(home, "m-127");
        Assert.Equal((2160, true, true), (after.Resolution, after.Hdr, after.DolbyVision));
        Assert.Equal((2160, true, true, true, 8, true, true, true), Signs(after));
        // It asked for the file as the library knows it, so another one in its place would be a new one
        var row = Assert.Single(await home.Rows());
        Assert.Contains(("Salt Road (1978).mkv", row.Size, row.ChangedAt), home.Films.Asked);
    }

    [Fact]
    public async Task A_name_that_promises_too_much_is_put_right_on_the_page_and_nowhere_else()
    {
        await using var home = await Film("Salt.Road.1978.2160p.UHD.BluRay.HDR.x265.mkv");
        var before = await Copy(home, "m-127");
        Assert.Equal((2160, true), (before.Resolution, before.Hdr));
        Assert.Equal(Unknown, Signs(before));

        home.Films.Some["Salt.Road.1978.2160p.UHD.BluRay.HDR.x265.mkv"] = Plain;
        home.Words.Here = new() { [(await home.Rows()).Single().Path] = (false, false) };
        var after = await Copy(home, "m-127");
        Assert.Equal((1080, false, false, before.Source), (after.Resolution, after.Hdr, after.DolbyVision, after.Source));
        Assert.Equal((1080, false, false, false, 2, false, false, false), Signs(after));

        // Which copy is better, and what is worth a new download, movo decides by the name as before
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal((2160, true), Assert.Single((await nora.Send("GET", "/api/titles/m-127").Read<TitleView>()).Files!).Facts is var f ? (f.Resolution, f.Hdr) : default);
        Assert.Equal(2160, Assert.Single((await nora.Send("GET", "/api/library").Read<LibraryView>()).Titles).Resolution);
        Assert.Equal(2160, Assert.Single((await home.Library.Of("m-127"))!.Files).Facts.Resolution);
        Assert.Equal(2160, Assert.Single(await ((ILibrary)home.Library).Sizes()).Resolution);
    }

    [Fact]
    public async Task Of_several_copies_of_a_film_one_that_has_it_is_enough()
    {
        await using var home = await Film("Salt.Road.1978.720p.mkv", "Salt.Road.1978.1080p.mkv");
        home.Films.Some["Salt.Road.1978.720p.mkv"] = Best with { Resolution = 720, AudioDescription = null, Subtitles = false };
        // One is still unread: what the other has is certain, and what it lacks isn't
        Assert.Equal((null, true, true, true, null, true, null, null), Signs(await Copy(home, "m-127")));
        home.Films.Some["Salt.Road.1978.1080p.mkv"] = Plain;
        home.Words.Here = (await home.Rows()).ToDictionary(r => r.Path, _ => (false, false));
        Assert.Equal((1080, true, true, true, 8, true, null, false), Signs(await Copy(home, "m-127")));
        // A file movo can't play says nothing
        home.Films.Some["Salt.Road.1978.720p.mkv"] = null;
        Assert.Equal((1080, false, false, false, 2, false, false, false), Signs(await Copy(home, "m-127")));
    }

    [Fact]
    public async Task A_series_says_what_all_its_episodes_have_and_its_best_one_in_the_sentence()
    {
        await using var home = await Home.Start();
        foreach (var n in new[] { "S01E01E02", "S01E03", "S01E04" }) home.Episode($"Low Tide/Low.Tide.{n}.mkv");
        await home.Both();
        var paths = (await home.Rows()).Select(r => r.Path).ToList();
        home.Words.Here = paths.ToDictionary(p => p, _ => (false, false));
        void Say(string n, FilmFacts? facts) => home.Films.Some[$"Low.Tide.{n}.mkv"] = facts;

        Say("S01E01E02", Best);
        Say("S01E03", Best with { DolbyVision = false, Channels = 6 });
        var some = await Copy(home, "s-201");
        // The last one isn't read, so only what one of them lacks is certain
        Assert.Equal((null, null, false, null, null, null, null, null), Signs(some));
        Assert.Equal((2160, true, true), (some.Resolution, some.Hdr, some.DolbyVision));

        Say("S01E04", Best with { Resolution = 1080, Atmos = false, Subtitles = false, Sdh = false });
        var all = await Copy(home, "s-201");
        Assert.Equal((1080, true, false, false, 6, false, true, false), Signs(all));
        Assert.Equal((2160, true, true), (all.Resolution, all.Hdr, all.DolbyVision));

        // A better copy of the last one beside the old one, and subtitles that lie beside it
        home.Words.Here[paths.Single(p => p.Contains("E04", StringComparison.Ordinal))] = (true, true);
        Assert.Equal((1080, true, false, false, 6, true, true, true), Signs(await Copy(home, "s-201")));
        home.Episode("Low Tide/Low.Tide.S01E04.2160p.mkv");
        home.Clock.Ahead += TimeSpan.FromDays(1);
        await home.Look();
        Say("S01E04.2160p", Best);
        Assert.Equal((2160, true, false, true, 6, true, true, true), Signs(await Copy(home, "s-201")));
    }

    [Fact]
    public async Task Subtitles_beside_the_film_are_certain_before_it_is_read()
    {
        await using var home = await Film("Salt.Road.1978.1080p.mkv");
        home.Words.Here = new() { [(await home.Rows()).Single().Path] = (true, false) };
        Assert.Equal((null, null, null, null, null, null, null, true), Signs(await Copy(home, "m-127")));
        home.Films.Some["Salt.Road.1978.1080p.mkv"] = Plain;
        Assert.Equal((1080, false, false, false, 2, false, false, true), Signs(await Copy(home, "m-127")));
        // The film has none inside, and nobody has looked beside it yet
        home.Words.Here = null;
        Assert.Equal((1080, false, false, false, 2, null, false, null), Signs(await Copy(home, "m-127")));
    }

    [Fact]
    public async Task A_copy_that_is_still_coming_only_has_its_name()
    {
        await using var home = await Home.Start();
        ((StandInRequests)home.App.Services.GetRequiredService<IRequests>()).All["m-105"] = new(
            "r", "m-105", TitleKind.Movie, "", null, [new("nora", "nora", null)], DateTimeOffset.UtcNow, RequestState.Downloading, 40, 12, null, null, false, [], [], null, [],
            new("o1", "Some.Release", "i", "Indexer", Protocol.Torrent, 9_000_000_000, 5, null, Sets.Nothing with { Resolution = 2160, Hdr = true }, true, 5, [], []), "because", []);
        var coming = await Copy(home, "m-105");
        Assert.Equal((true, 2160, true), (coming.Coming, coming.Resolution, coming.Hdr));
        Assert.Equal(Unknown, Signs(coming));
    }
}
