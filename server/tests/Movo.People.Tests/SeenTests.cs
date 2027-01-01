using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Movo.Contracts;
using Movo.Fakes;
using Movo.People;

namespace Movo.Tests;

/// <summary>When somebody was last here stands in memory first. Nobody may notice: not on the list of devices, not when they are signed out, and not after a restart.</summary>
public sealed class SeenTests
{
    static Task<int> Save(Home home) => home.App.With(async s => { await ActivatorUtilities.CreateInstance<SeenLoop>(s).Once(s, default); return 0; });
    static async Task<IReadOnlyList<SignedInDevice>> Devices(HttpClient who) => (await who.Send("GET", "/api/account").Read<AccountView>()).Devices;
    static async Task<bool> In(HttpClient who) => (await who.Send("GET", "/api/me").Read<Me>()).Person is not null;
    static Task<DateTimeOffset> Row(Home home, string id) => home.App.With(s => s.GetRequiredService<Db>().Sessions.Where(x => x.Id == id).Select(x => x.SeenAt).SingleAsync());

    [Fact]
    public async Task Every_page_shows_it_before_it_is_saved()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (aron, person) = await home.Join(nora, "Áron");
        var started = (await Devices(aron)).Single().SeenAt;
        home.Clock.Now += TimeSpan.FromMinutes(30);
        var now = home.Clock.GetUtcNow();

        var device = (await Devices(aron)).Single();
        Assert.Equal(now, device.SeenAt);
        Assert.Equal(started, await Row(home, device.Id));
        Assert.Equal(now, (await aron.Send("GET", "/api/me").Read<Me>()).Person!.SeenAt);
        Assert.Equal(now, (await nora.Send("GET", "/api/people").Read<PersonView[]>()).Single(p => p.Id == person.Id).SeenAt);
        var page = await nora.Send("GET", $"/api/people/{person.Id}").Read<PersonPage>();
        Assert.Equal((now, now), (page.Person.SeenAt!.Value, page.Devices.Single().SeenAt));

        await Save(home);
        Assert.Equal(now, await Row(home, device.Id));
        Assert.Equal(now, (await Devices(aron)).Single().SeenAt);
    }

    [Fact]
    public async Task Whoever_was_signed_out_stays_signed_out_when_it_is_saved()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (aron, person) = await home.Join(nora, "Áron");
        home.Clock.Now += TimeSpan.FromMinutes(5);
        var device = (await Devices(aron)).Single();
        await nora.Send("DELETE", $"/api/people/{person.Id}/devices/{device.Id}").Read<string>();
        Assert.False(await In(aron));
        await Save(home);
        Assert.False(await In(aron));
        Assert.Empty((await nora.Send("GET", $"/api/people/{person.Id}").Read<PersonPage>()).Devices);

        // Undo brings it back as it was
        await nora.Send("POST", $"/api/people/{person.Id}/devices/{device.Id}/undo").Read<string>();
        Assert.Equal(device.SeenAt, (await nora.Send("GET", $"/api/people/{person.Id}").Read<PersonPage>()).Devices.Single().SeenAt);
        Assert.True(await In(aron));
    }

    [Fact]
    public async Task After_ninety_days_away_a_device_is_signed_out_and_not_a_day_earlier()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        // Here every month, and never saved
        for (var month = 0; month < 4; month++)
        {
            home.Clock.Now += TimeSpan.FromDays(30);
            Assert.Single(await Devices(nora));
        }

        home.Clock.Now += TimeSpan.FromDays(89);
        Assert.True(await In(nora));
        home.Clock.Now += TimeSpan.FromDays(91);
        Assert.False(await In(nora));
    }

    [Fact]
    public async Task When_movo_stops_it_is_saved()
    {
        var data = Directory.CreateTempSubdirectory("movo-seen-").FullName;
        try
        {
            string cookie;
            await using (var home = await Home.Open(s => s.AddHostedService(all => all.GetRequiredService<SeenLoopHere>()).AddSingleton<SeenLoopHere>(), $"--data={data}"))
            {
                var nora = await home.Owner();
                cookie = nora.DefaultRequestHeaders.GetValues("Cookie").Single();
                home.Clock.Now += TimeSpan.FromDays(60);
                Assert.True(await In(nora));
                await home.App.Services.GetServices<IHostedService>().OfType<SeenLoopHere>().Single().StopAsync(default);
            }

            await using (var home = await Home.Open(null, $"--data={data}"))
            {
                // Sixty days later again. By the first day alone, this device would be out
                home.Clock.Now += TimeSpan.FromDays(120);
                var nora = home.From();
                nora.DefaultRequestHeaders.Add("Cookie", cookie);
                Assert.True(await In(nora));
            }
        }
        finally { SqliteConnection.ClearAllPools(); Directory.Delete(data, true); }
    }

    /// <summary>The same loop, which a test doesn't take out.</summary>
    sealed class SeenLoopHere(SeenLoop loop) : IHostedService
    {
        public SeenLoopHere(IServiceProvider all) : this(ActivatorUtilities.CreateInstance<SeenLoop>(all)) { }
        public Task StartAsync(CancellationToken cancel) => Task.CompletedTask;
        public Task StopAsync(CancellationToken cancel) => loop.StopAsync(cancel);
    }

    [Fact]
    public async Task While_somebody_else_writes_it_waits_and_nobody_is_signed_out()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        home.Clock.Now += TimeSpan.FromMinutes(5);
        var now = home.Clock.GetUtcNow();
        Assert.True(await In(nora));
        await using (var other = new SqliteConnection($"Data Source={Path.Combine(home.App.Folder, "data", "movo.db")};Pooling=False"))
        {
            other.Open();
            using var hold = other.CreateCommand();
            hold.CommandText = "BEGIN IMMEDIATE";
            hold.ExecuteNonQuery();
            using var soon = new CancellationTokenSource(TimeSpan.FromSeconds(1));
            await Assert.ThrowsAnyAsync<Exception>(() => home.App.With(async s => { s.GetRequiredService<Db>().Database.SetCommandTimeout(1); ((SqliteConnection)s.GetRequiredService<Db>().Database.GetDbConnection()).DefaultTimeout = 1; await s.GetRequiredService<Seen>().Save(s.GetRequiredService<Db>(), soon.Token); return 0; }));
            Assert.Equal(now, (await Devices(nora)).Single().SeenAt);
        }

        await Save(home);
        Assert.Equal(now, await Row(home, (await Devices(nora)).Single().Id));
    }
}
