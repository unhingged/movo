using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Movo.Fakes;

namespace Movo.Tests;

public class SettingsTests
{
    public sealed class Colour { public string Name { get; set; } = "blue"; public int Shade { get; set; } = 3; }

    /// <summary>Lets somebody else act right after this Db has looked for the row, which is the worst moment.</summary>
    sealed class Meanwhile(Func<Task> act) : DbCommandInterceptor
    {
        bool done;

        public override async ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData data, DbDataReader result, CancellationToken cancel = default)
        {
            if (!done && command.CommandText.Contains("Settings")) { done = true; await act(); }
            return result;
        }
    }

    [Fact]
    public async Task Two_people_can_save_the_same_setting_for_the_first_time_at_once()
    {
        await using var app = await TestApp.Start([]);
        var (dbs, options) = (app.Services.GetRequiredService<IDbContextFactory<Db>>(), app.Services.GetRequiredService<DbContextOptions<Db>>());
        var second = new Meanwhile(async () => { await using var other = await dbs.CreateDbContextAsync(); await new Settings(other).Save(new Colour { Name = "red" }); });
        await using (var db = ActivatorUtilities.CreateInstance<Db>(app.Services, new DbContextOptionsBuilder<Db>(options).AddInterceptors(second).Options))
            await new Settings(db).Save(new Colour { Name = "green" });
        await using var after = await dbs.CreateDbContextAsync();
        Assert.Equal("green", (await new Settings(after).Get<Colour>()).Name);
        Assert.Equal(1, await after.Settings.CountAsync(s => s.Key == nameof(Colour)));
    }

    [Fact]
    public async Task What_was_said_last_counts_also_when_it_was_said_before()
    {
        await using var app = await TestApp.Start([]);
        var dbs = app.Services.GetRequiredService<IDbContextFactory<Db>>();
        await using var mine = await dbs.CreateDbContextAsync();
        await using var other = await dbs.CreateDbContextAsync();
        await new Settings(mine).Save(new Colour { Name = "green" });
        await new Settings(other).Save(new Colour { Name = "red" });
        await new Settings(mine).Save(new Colour { Name = "green" });
        await using var after = await dbs.CreateDbContextAsync();
        Assert.Equal("green", (await new Settings(after).Get<Colour>()).Name);
    }

    [Fact]
    public async Task An_empty_row_reads_as_the_defaults()
    {
        await using var app = await TestApp.Start([]);
        await using var db = await app.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
        db.Settings.Add(new() { Key = nameof(Colour), Json = "{}" });
        await db.SaveChangesAsync();
        Assert.Equal(("blue", 3), ((await new Settings(db).Get<Colour>()) is var c ? c.Name : "", c.Shade));
    }
}
