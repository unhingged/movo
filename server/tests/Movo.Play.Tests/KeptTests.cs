using System.Diagnostics;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;
using Movo.Indexers;
using Movo.Notify;
using Movo.People;
using Movo.Requests;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>What happens to places when somebody leaves, when a backup comes back, and when an older movo is updated.</summary>
public sealed class KeptTests
{
    const string Film = Theatre.Film;

    static Task<int> Count(Theatre home) => home.App.With(async s =>
    {
        var db = s.GetRequiredService<Db>();
        return await db.Set<PlaceRow>().CountAsync() + await db.Set<TakenOutRow>().CountAsync() + await db.Set<ChoiceRow>().CountAsync() + await db.Set<EvenRow>().CountAsync();
    });

    [Fact]
    public async Task Whoever_is_removed_leaves_nothing_behind_and_their_film_ends()
    {
        await using var home = await Open();
        var (nora, owner) = (await home.App.SignIn("Nora"), await home.App.SignIn("Olga", Role.Owner));
        await home.Watch(nora, Film, 1800);
        await home.Watch(owner, Film, 600);
        var before = home.Engine.Ended.Count;
        await Fine(nora.Send("DELETE", $"/api/play/carry-on/{Film}"));
        var (hers, theirs) = (await home.Start(nora, Horses), await home.Start(owner, Film));
        await nora.Send("PUT", $"/api/play/{hers.Id}", new PlayChange(Sound: "a1")).Read<PlayStart>();
        var even = await nora.Send("POST", "/api/play", new PlayAsk(Film, Theatre.Screen with { Evens = true })).Read<PlayStart>();
        await nora.Send("PUT", $"/api/play/{even.Id}", new PlayChange { Even = PlayEven.Lot }).Read<PlayStart>();
        await home.Engine.End(even.Id);
        before++;
        // Two places, one taken out, the language for the series and as chosen last, and how even the sound is
        Assert.Equal(6, await Count(home));
        await Theatre.Went(owner.Send("DELETE", "/api/people/nora"));
        Assert.Equal(1, await Count(home));
        Assert.Equal([hers.Id], home.Engine.Ended.Skip(before));
        Assert.True(home.Engine.Open.ContainsKey(theirs.Id));
        // Somebody new by the same name begins with nothing
        Assert.Empty(await Row(await home.App.SignIn("Nora")));
    }

    [Fact]
    public async Task A_device_that_was_signed_out_stops_playing()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var (here, there) = (await home.Start(nora, Film), await home.Start(await home.App.SignIn("Nora"), Other));
        var devices = (await nora.GetAsync("/api/account").Read<AccountView>()).Devices;
        await Theatre.Went(nora.Send("DELETE", $"/api/account/devices/{devices.Single(d => !d.Here).Id}"));
        await home.Watching.Tidy(default);
        Assert.Equal([there.Id], home.Engine.Ended);
        Assert.True(home.Engine.Open.ContainsKey(here.Id));
        home.Later(25 * 3600);
        await home.Watching.Tidy(default);
        Assert.Empty(home.Engine.Open);
    }

    [Fact]
    public async Task One_person_can_not_open_films_without_end()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        for (var i = 0; i < 9; i++)
        {
            home.Later();
            await home.Start(nora, Film);
        }

        Assert.Equal((Watching.Most, 3), (home.Engine.Open.Count, home.Engine.Ended.Count));
    }

    [Fact]
    public async Task After_a_restart_the_screen_hears_it_and_the_place_is_still_there()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var start = await home.Start(nora, Film);
        await Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(1800, true)));
        await home.Engine.End(start.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(1810, true))).StatusCode);
        // Even this last one was kept
        Assert.Equal(1800, (await home.Start(nora, Film)).From);
        // Closing it twice does no harm
        await Fine(nora.Send("DELETE", $"/api/play/{start.Id}?at=1900"));
        Assert.Equal(1810, (await Title(nora, Film)).At);
    }

    [Fact]
    public async Task Places_that_come_at_the_same_time_do_no_harm()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var start = await home.Start(nora, Film);
        await Task.WhenAll(Enumerable.Range(0, 20).Select(i => Fine(nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(1000 + i, true)))));
        Assert.InRange((await Title(nora, Film)).At!.Value, 1000, 1019);
        Assert.Equal(1, await Count(home));
    }

    /// <summary>The screen says its last place once and is gone. Longer than movo waits for the database, so the first try fails.</summary>
    [Fact]
    public async Task A_place_that_could_not_be_saved_is_not_lost()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        var start = await home.Start(nora, Film);
        await using var other = new SqliteConnection($"Data Source={home.App.Services.GetRequiredService<DataFolder>().In("movo.db")}");
        await other.OpenAsync();
        await using (var holds = other.BeginTransaction())
        {
            var clock = Stopwatch.StartNew();
            await Fine(nora.Send("DELETE", $"/api/play/{start.Id}?at=1900"));
            Assert.InRange(clock.Elapsed.TotalSeconds, 0, 5);
            await Task.Delay(TimeSpan.FromSeconds(18) - clock.Elapsed);
            Assert.Null((await Title(nora, Film)).At);
            // Whoever goes on meanwhile begins there all the same
            Assert.Equal(1890, (await home.Start(nora, Film)).From);
        }

        for (var i = 0; i < 100 && (await Title(nora, Film)).At is null; i++) await Task.Delay(200);
        Assert.Equal(1900, (await Title(nora, Film)).At);
    }

    [Fact]
    public async Task What_was_said_when_it_was_closed_counts_and_not_what_comes_after()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        for (var i = 0; i < 10; i++)
        {
            var start = await home.Start(nora, Film);
            var close = nora.Send("DELETE", $"/api/play/{start.Id}?at={2000 + i}");
            var late = Enumerable.Range(0, 5).Select(_ => nora.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(1000, true))).ToList();
            await Fine(close);
            await Task.WhenAll(late);
            Assert.Equal(2000 + i, (await Title(nora, Film)).At);
        }
    }

    [Fact]
    public async Task A_backup_carries_the_places()
    {
        await using var home = await Open();
        var (nora, owner) = (await home.App.SignIn("Nora"), await home.App.SignIn("Olga", Role.Owner));
        await home.Watch(nora, Film, 1800);
        await home.App.With(async s => { await s.GetRequiredService<IBackups>().Make("A test", default); return 0; });
        await owner.Send("PUT", "/api/play/settings", new PlaySettings(7)).Read<PlaySettings>();
        await home.Watch(nora, Film, 5900);
        await home.Watch(nora, Horses, 900, 1, 1);
        var open = await home.Start(nora, Horses);
        var backup = Assert.Single((await owner.GetAsync("/api/backup").Read<BackupsView>()).Backups);
        using var back = await owner.Send("POST", $"/api/backup/{backup.Id}/restore", new RestoreBackup(null));
        Assert.True(back.IsSuccessStatusCode, await back.Content.ReadAsStringAsync());
        Assert.Equal((1800d, false), await Title(nora, Film) is var t ? (t.At, t.Watched) : default);
        Assert.Equal([Film], (await Row(nora)).Select(r => r.TitleId));
        Assert.Contains(open.Id, home.Engine.Ended);
        Assert.Equal(Limits.First(Environment.ProcessorCount), (await owner.GetAsync("/api/play/settings").Read<PlaySettings>()).AtOnce);
    }

    /// <summary>Everything a movo 0.2.0 has saved, made up, and this movo started on top of it.</summary>
    [Fact]
    public async Task A_home_that_ran_0_2_0_starts_with_this_part_and_loses_nothing()
    {
        var folder = Directory.CreateTempSubdirectory("movo-play-old-").FullName;
        try
        {
            var stored = Path.Combine(AppContext.BaseDirectory, "Stored");
            var tables = JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(stored, "0.2.0.json")))!["tables"]!.AsObject();
            var before = Fill(Path.Combine(folder, "movo.db"), await File.ReadAllTextAsync(Path.Combine(stored, "0.2.0.sql")), tables);
            Assert.True(before["People"] > 0);
            var (clock, engine) = (new Clock(), new FakeEngine());
            var app = await TestApp.Start([new PeopleModule(), new NotifyModule(), new CatalogueModule(), new IndexersModule(), new DownloadsModule(), new RequestsModule(), new PlayModule()],
                s => s.AddSingleton<TimeProvider>(clock).AddSingleton<IEngine>(engine).AddSingleton<ILibrary, StandInLibrary>().AddSingleton<ICatalogue, StandInCatalogue>(), "--data", folder);
            await using var home = new Theatre(app, clock, engine);
            await app.With(async s =>
            {
                var db = s.GetRequiredService<Db>();
                Assert.Contains(folder, db.Database.GetConnectionString());
                await db.Database.OpenConnectionAsync();
                foreach (var (table, count) in before)
                {
                    using var ask = db.Database.GetDbConnection().CreateCommand();
                    ask.CommandText = $"SELECT COUNT(*) FROM \"{table}\"";
                    Assert.True((long)(await ask.ExecuteScalarAsync())! >= count, table);
                }

                return 0;
            });
            home.Has(Film);
            var nora = await app.SignIn("Somebody new");
            await home.Watch(nora, Film, 1800);
            Assert.Equal(1800, Assert.Single(await Row(nora)).At);
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            Directory.Delete(folder, true);
        }
    }

    static Dictionary<string, long> Fill(string path, string sql, JsonObject tables)
    {
        using var file = new SqliteConnection($"Data Source={path};Pooling=False");
        file.Open();
        using var all = file.BeginTransaction();
        void Run(string text, params object[] values)
        {
            using var command = file.CreateCommand();
            command.CommandText = text;
            foreach (var (v, i) in values.Select((v, i) => (v, i))) command.Parameters.AddWithValue($"$p{i}", v);
            command.ExecuteNonQuery();
        }

        Run(sql);
        Run("PRAGMA defer_foreign_keys=ON");
        foreach (var (table, rows) in tables)
        {
            // Only the first row names every column, the others what is different in them
            var first = rows![0]!.AsObject();
            foreach (var row in rows.AsArray())
                Run($"INSERT INTO \"{table}\" ({string.Join(", ", first.Select(c => $"\"{c.Key}\""))}) VALUES ({string.Join(", ", first.Select((_, i) => $"$p{i}"))})",
                    [.. first.Select(c => Value(row!.AsObject().TryGetPropertyValue(c.Key, out var own) ? own : c.Value))]);
        }

        all.Commit();
        return tables.ToDictionary(t => t.Key, t => (long)t.Value!.AsArray().Count);
    }

    static object Value(JsonNode? node) => node switch
    {
        null => DBNull.Value,
        JsonObject bytes => Convert.FromHexString(bytes["bytes"]!.GetValue<string>()),
        _ => node.GetValueKind() switch { JsonValueKind.String => node.GetValue<string>(), JsonValueKind.Number when node.ToJsonString().Contains('.') => node.GetValue<double>(), _ => node.GetValue<long>() },
    };
}
