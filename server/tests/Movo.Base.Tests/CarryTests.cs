using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Fakes;

namespace Movo.Tests;

public class CarryTests
{
    [Fact]
    public async Task Nobody_who_saves_something_carries_the_log_over_and_it_still_begins_anew()
    {
        await using var app = await TestApp.Start([]);
        var log = new FileInfo(Path.Combine(app.Folder, "data", "movo.db-wal"));
        // Open all the time, because whoever closes the database last carries the log over too
        await using var db = await app.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
        await db.Database.OpenConnectionAsync();
        await db.Database.ExecuteSqlRawAsync("CREATE TABLE Much (What TEXT)");
        async Task Save(int times) { for (var n = 0; n < times; n++) await db.Database.ExecuteSqlRawAsync("INSERT INTO Much VALUES (hex(zeroblob(50000)))"); }
        long Long() { log.Refresh(); return log.Length; }

        // SQLite itself would have done it at four megabytes, in the middle of somebody's change
        await Save(100);
        Assert.InRange(Long(), 8_000_000, 20_000_000);
        // Somebody goes on saving all the time
        var carry = ActivatorUtilities.CreateInstance<Carry>(app.Services);
        for (var i = 0; i < 20 && Long() > 1_000_000; i++)
        {
            await using var scope = app.Services.CreateAsyncScope();
            await Task.WhenAll(Save(5), carry.Once(scope.ServiceProvider, default));
            await Save(1);
        }

        Assert.InRange(Long(), 0, 1_000_000);
        Assert.True(await db.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS Value FROM Much").SingleAsync() > 100);
    }
}
