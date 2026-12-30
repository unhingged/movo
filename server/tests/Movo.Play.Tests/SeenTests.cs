using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>What stands on the covers of a library: a tick, or how far somebody is.</summary>
public sealed class SeenTests
{
    static async Task<Dictionary<string, (bool Watched, double? Part)>> Seen(HttpClient who) => (await who.GetAsync("/api/play/seen").Read<TitleSeen[]>()).ToDictionary(t => t.TitleId, t => (t.Watched, t.Part));

    [Fact]
    public async Task A_film_shows_how_far_somebody_is_and_then_a_tick()
    {
        await using var home = await Open();
        var (nora, lili) = (await home.App.SignIn("Nora"), await home.App.SignIn("Lili"));
        Assert.Empty(await Seen(nora));
        await home.Watch(nora, Film, 1500);
        Assert.Equal((false, 0.25), (await Seen(nora))[Film]);
        await home.Watch(nora, Film, 5900);
        Assert.Equal((true, null), (await Seen(nora))[Film]);
        // Again from the start
        await home.Watch(nora, Film, 3000);
        Assert.Equal((false, 0.5), (await Seen(nora))[Film]);
        await Mark(nora, Other, true);
        Assert.Equal((true, null), (await Seen(nora))[Other]);
        await Mark(nora, Other, false);
        Assert.Equal([Film], (await Seen(nora)).Keys);
        Assert.Empty(await Seen(lili));
    }

    [Fact]
    public async Task A_film_taken_out_of_the_row_has_no_bar_and_undo_brings_it_back()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Film, 1500);
        await home.Watch(nora, Horses, 1500, 1, 2);
        home.Later();
        foreach (var id in new[] { Film, Horses }) await Fine(nora.Send("DELETE", $"/api/play/carry-on/{id}"));
        Assert.Empty(await Seen(nora));
        foreach (var id in new[] { Film, Horses }) await Went(nora.Send("POST", $"/api/play/carry-on/{id}/undo"));
        Assert.Equal(2, (await Seen(nora)).Count);
    }

    [Fact]
    public async Task A_series_shows_how_far_somebody_is_in_the_season_they_are_in()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Horses, 3000, 1, 1);
        Assert.Equal(0.5 / 6, (await Seen(nora))[Horses].Part!.Value, 6);
        await home.Watch(nora, Horses, 5900, 1, 1);
        Assert.Equal(1.0 / 6, (await Seen(nora))[Horses].Part!.Value, 6);
        await home.Watch(nora, Horses, 1500, 1, 4);
        Assert.Equal(3.25 / 6, (await Seen(nora))[Horses].Part!.Value, 6);
        // The first one of the next season is a new beginning
        await home.Watch(nora, Horses, 5900, 1, 6);
        Assert.False((await Seen(nora)).ContainsKey(Horses));
        await Mark(nora, Horses, true);
        Assert.Equal((true, null), (await Seen(nora))[Horses]);
        // Once more
        await home.Watch(nora, Horses, 5900, 1, 1);
        Assert.Equal((false, 1.0 / 6), (await Seen(nora))[Horses] is var s ? (s.Watched, Math.Round(s.Part!.Value, 9) == Math.Round(1.0 / 6, 9) ? 1.0 / 6 : s.Part.Value) : default);
    }

    [Fact]
    public async Task A_series_that_is_not_here_any_more_says_nothing()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await home.Watch(nora, Horses, 3000, 1, 1);
        home.Library.Holdings.TryRemove(Horses, out _);
        Assert.Empty(await Seen(nora));
    }
}
