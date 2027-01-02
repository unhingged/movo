using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>movo answers first and saves what TMDB said a moment later. A list that somebody opens in between has it all the same.</summary>
public sealed class UnsavedTests
{
    static readonly Caller Aron = new("aron", "Aron", Role.Member, "");

    /// <summary>A library with two films. movo knows the first one well, and the other one was just added.</summary>
    static async Task<Home> Two()
    {
        var home = await Home.Start();
        home.Movie("Glass Orchard (2023)/Glass Orchard (2023).mkv");
        await home.Both();
        await home.Data(async db => { db.Add(new HeldTitle { TitleId = "m-106", Kind = TitleKind.Movie, Name = "2061", AddedAt = DateTimeOffset.UtcNow.AddDays(1), FoundAt = DateTimeOffset.UtcNow }); return await db.SaveChangesAsync(); });
        return home;
    }

    static async Task<string> Lists(Home home)
    {
        var all = home.App.Services.GetRequiredService<ICatalogue>();
        return string.Join(" | ", new[] { await all.Newest(60, [], Aron), await all.Best(60, [], Aron) }.Select(l => string.Join(' ', l.Select(t => t.Id))));
    }

    [Fact]
    public async Task What_movo_has_just_heard_is_in_every_list_at_once_and_only_once()
    {
        await using var home = await Two();
        var (tmdb, late) = (home.App.Services.GetRequiredService<Tmdb>(), home.App.Services.GetRequiredService<SavesLate>());
        Assert.Equal("m-103 | m-103", await Lists(home));
        var saw = "";
        // Nobody waits for ever, and a computer that stands still for a moment uses that time up. So it has more than one try, and in each of them nothing is there twice
        for (var tries = 0; tries < 5 && saw != "m-106 m-103 | m-103 m-106"; tries++)
        {
            await home.Data(db => db.Set<Known>().Where(k => k.Id == "m-106").ExecuteDeleteAsync());
            late.By = TimeSpan.FromMinutes(10);
            // One of them stands in the database already, and is said once more
            await tmdb.Again("m-106");
            await tmdb.Again("m-103");
            Assert.Equal(2, tmdb.Unsaved(["m-103", "m-106"]).Count);
            var reads = Lists(home);
            late.By = default;
            saw = await reads;
            Assert.All(saw.Split(" | "), l => Assert.Equal(l.Split(' ').Distinct(), l.Split(' ')));
            await tmdb.Settled();
        }

        Assert.Equal("m-106 m-103 | m-103 m-106", saw);
        Assert.Equal(saw, await Lists(home));
    }

    [Fact]
    public async Task While_the_database_is_busy_one_waits_a_moment_and_the_open_pages_hear_it_once_when_it_is_saved()
    {
        await using var fair = await Fair.Start();
        var (tmdb, line, late, all) = (fair.App.Services.GetRequiredService<Tmdb>(), fair.App.Services.GetRequiredService<Line>(), fair.App.Services.GetRequiredService<SavesLate>(), fair.App.Services.GetRequiredService<ICatalogue>());
        late.By = TimeSpan.FromMinutes(10);
        await tmdb.Again("m-106");
        for (var i = 0; i < 5; i++) await all.Newest(60, [], Aron);
        Assert.Equal(1, line.Waits);
        Assert.Equal(0, fair.Told.Of(Tmdb.Lists));

        late.By = default;
        await fair.Saved();
        for (var i = 0; i < 400 && fair.Told.Of(Tmdb.Lists) == 0; i++) await Task.Delay(50);
        // What nobody missed isn't said
        await tmdb.Again("m-103");
        await fair.Saved();
        await all.Newest(60, [], Aron);
        await Task.Delay(TimeSpan.FromSeconds(3));
        Assert.Equal(1, fair.Told.Of(Tmdb.Lists));
    }

    [Fact]
    public async Task Whoever_reads_many_lists_does_not_wait_for_each()
    {
        await using var fair = await Fair.Start();
        var (tmdb, late, all) = (fair.App.Services.GetRequiredService<Tmdb>(), fair.App.Services.GetRequiredService<SavesLate>(), fair.App.Services.GetRequiredService<ICatalogue>());
        late.By = TimeSpan.FromMilliseconds(200);
        for (var tries = 0; tries < 5 && fair.Told.Of(Tmdb.Lists) == 0; tries++)
        {
            // Each time it is saved within the 0.3 s. Together it would be a second, so one of them goes on without
            using (Doing.Start("GET /api/made-up", asked: true))
                foreach (var id in new[] { "m-101", "m-102", "m-103", "m-105", "m-106", "m-107" })
                {
                    await tmdb.Again(id);
                    await all.Newest(60, [], Aron);
                }

            for (var i = 0; i < 100 && fair.Told.Of(Tmdb.Lists) == 0; i++) await Task.Delay(50);
        }

        Assert.Equal(1, fair.Told.Of(Tmdb.Lists));
    }
}
