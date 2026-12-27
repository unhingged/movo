using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

public class TurnsTests
{
    /// <summary>Twenty at once each add one to the same number. Without a turn some of them read the same number, and their change is lost.</summary>
    [Fact]
    public async Task Nothing_is_lost_when_many_change_the_same_row()
    {
        await using var app = await TestApp.Start([]);
        await app.SignIn("Nora", Role.Owner);
        var dbs = app.Services.GetRequiredService<IDbContextFactory<Db>>();
        await using (var db = await dbs.CreateDbContextAsync()) { var p = await db.People.SingleAsync(); p.Name = "0"; await db.SaveChangesAsync(); }

        await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => Task.Run(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync();
            await db.InTurn(async () =>
            {
                var p = await db.People.SingleAsync();
                p.Name = $"{int.Parse(p.Name) + 1}";
                await db.SaveChangesAsync();
            }, default);
        })));

        await using var after = await dbs.CreateDbContextAsync();
        Assert.Equal("20", (await after.People.SingleAsync()).Name);
    }
}
