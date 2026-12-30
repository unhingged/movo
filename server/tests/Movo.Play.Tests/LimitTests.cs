using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Play.Tests;

/// <summary>How many films may be converted at the same time.</summary>
public sealed class LimitTests
{
    [Theory]
    [InlineData(1, 1)]
    [InlineData(4, 1)]
    [InlineData(8, 2)]
    [InlineData(12, 3)]
    [InlineData(64, 4)]
    public void The_first_value_follows_the_computer(int cores, int atOnce) => Assert.Equal(atOnce, Limits.First(cores));

    [Fact]
    public async Task What_is_chosen_reaches_the_engine_and_stays_after_a_restart()
    {
        await using var home = await Theatre.Open();
        var (owner, limits) = (await home.App.SignIn("Olga", Role.Owner), home.App.Services.GetRequiredService<Limits>());
        Assert.Equal(new PlaySettings(Limits.First(Environment.ProcessorCount)), await owner.GetAsync("/api/play/settings").Read<PlaySettings>());
        foreach (var n in new[] { 0, 8, 3 })
        {
            Assert.Equal(new PlaySettings(n), await owner.Send("PUT", "/api/play/settings", new PlaySettings(n)).Read<PlaySettings>());
            Assert.Equal(n, limits.AtOnce);
        }

        foreach (var n in new[] { -1, 9 }) Assert.Equal("atOnce", (await owner.Send("PUT", "/api/play/settings", new PlaySettings(n)).Problem()).Field);

        // A movo that has just started knows nothing yet, and reads it before the first film
        var fresh = new Limits { Own = 1 };
        var chosen = new Chosen(home.App.Services.GetRequiredService<IServiceScopeFactory>(), fresh);
        Assert.Equal((3, 3), (await chosen.AtOnce(), fresh.AtOnce));
    }

    [Fact]
    public async Task A_graphics_card_raises_what_movo_thinks_and_not_what_somebody_chose()
    {
        await using var home = await Theatre.Open();
        var (owner, limits) = (await home.App.SignIn("Olga", Role.Owner), home.App.Services.GetRequiredService<Limits>());
        limits.Own = 5;
        Assert.Equal(new PlaySettings(5), await owner.GetAsync("/api/play/settings").Read<PlaySettings>());
        await owner.Send("PUT", "/api/play/settings", new PlaySettings(0)).Read<PlaySettings>();
        limits.Own = 6;
        Assert.Equal((0, new PlaySettings(0)), (limits.AtOnce, await owner.GetAsync("/api/play/settings").Read<PlaySettings>()));
    }

    [Fact]
    public async Task It_is_read_before_the_first_film_begins()
    {
        await using var home = await Theatre.Open();
        var limits = home.App.Services.GetRequiredService<Limits>();
        await home.App.With(async s => { await s.GetRequiredService<Settings>().Save(new PlayKept { AtOnce = 6 }); return 0; });
        await home.Start(await home.App.SignIn("Nora"), Theatre.Film);
        Assert.Equal(6, limits.AtOnce);
    }
}
