using System.Diagnostics;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Whoever wants to write waits without taking a thread, and whoever fails doesn't stay in the way.</summary>
public sealed class LineTests(Xunit.Abstractions.ITestOutputHelper say)
{
    static SqliteConnection Writer(TestApp app)
    {
        var other = new SqliteConnection($"Data Source={Path.Combine(app.Folder, "data", "movo.db")};Pooling=False");
        other.Open();
        using var hold = other.CreateCommand();
        hold.CommandText = "BEGIN IMMEDIATE";
        hold.ExecuteNonQuery();
        return other;
    }

    [Fact]
    public async Task Many_who_wait_leave_the_threads_to_the_others()
    {
        await using var app = await TestApp.Start([]);
        await app.SignIn("Nora", Role.Owner);
        var dbs = app.Services.GetRequiredService<IDbContextFactory<Db>>();
        // Who stands at the end of the line waits longer than movo lets anybody wait, when the computer is busy as well
        app.Services.GetRequiredService<Line>().Patience = TimeSpan.FromMinutes(2);
        // Many more than the pool has threads at once. It adds others only slowly
        ThreadPool.GetMinThreads(out var least, out _);
        var many = Math.Max(50, least * 4) * 3;
        Task[] writers;
        var waits = new List<TimeSpan>();
        await using (Writer(app))
        {
            writers = [.. Enumerable.Range(0, many).Select(i => Task.Run(async () =>
            {
                await using var db = await dbs.CreateDbContextAsync();
                if (i % 3 == 0) await db.People.ExecuteUpdateAsync(p => p.SetProperty(x => x.Email, $"{i}@example.com"));
                else if (i % 3 == 1) await db.InTurn(async () => { (await db.People.SingleAsync()).Email = $"{i}@example.com"; await db.SaveChangesAsync(); }, default);
                else { db.Settings.Add(new() { Key = $"k{i}", Json = "{}" }); await db.SaveChangesAsync(); }
            }))];
            // Somebody else only asks for a thread, again and again, as every question does
            for (var end = Stopwatch.StartNew(); end.Elapsed < TimeSpan.FromSeconds(3);)
            {
                // A pause needs a free thread as well when it is over, so it counts
                var clock = Stopwatch.StartNew();
                await Task.Delay(50);
                await Task.Run(() => { });
                waits.Add(clock.Elapsed);
            }
        }

        await Task.WhenAll(writers);
        // When none is free, nearly every one of them waits for half a second and more. A computer that stands still for a moment holds up one or two
        var usual = waits.Order().ElementAt(waits.Count / 2);
        say.WriteLine($"{many} writers. The usual wait for a thread: {usual.TotalMilliseconds:0} ms, the longest {waits.Max().TotalMilliseconds:0} ms");
        await using var after = await dbs.CreateDbContextAsync();
        Assert.Equal(many / 3, await after.Settings.CountAsync(s => s.Key.StartsWith("k")));
        Assert.True(usual < TimeSpan.FromMilliseconds(250), $"{usual.TotalMilliseconds:0} ms for a thread");
    }

    [Fact]
    public async Task Whoever_fails_or_leaves_makes_room_for_the_next()
    {
        await using var app = await TestApp.Start([]);
        await app.SignIn("Nora", Role.Owner);
        var dbs = app.Services.GetRequiredService<IDbContextFactory<Db>>();
        var line = app.Services.GetRequiredService<Line>();
        line.Patience = TimeSpan.FromSeconds(2);

        await Assert.ThrowsAsync<InvalidOperationException>(() => With(db => db.InTurn(() => throw new InvalidOperationException(), default)));
        Assert.Null(line.Now);
        await Assert.ThrowsAsync<DbUpdateException>(() => With(async db => { db.Settings.Add(new() { Key = "one", Json = "{}" }); await db.SaveChangesAsync(); db.ChangeTracker.Clear(); db.Settings.Add(new() { Key = "one", Json = "{}" }); await db.SaveChangesAsync(); }));
        Assert.Null(line.Now);
        await Assert.ThrowsAsync<DbUpdateException>(() => With(async db => { db.Settings.Add(new() { Key = "two", Json = "{}" }); db.Settings.Add(new() { Key = "one", Json = "{}" }); await db.SaveChangesAsync(); }));
        Assert.Null(line.Now);
        await Assert.ThrowsAsync<SqliteException>(() => With(db => db.Database.ExecuteSqlRawAsync("UPDATE NotThere SET A = 1")));
        Assert.Null(line.Now);

        var (inside, go) = (new TaskCompletionSource(), new TaskCompletionSource());
        var first = With(db => db.InTurn(async () => { inside.SetResult(); await go.Task; }, default));
        await inside.Task;
        // One leaves while they wait, one waits for too long and hears who was in the way
        using var gone = new CancellationTokenSource(100);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => With(db => db.People.ExecuteDeleteAsync(gone.Token)));
        var full = await Assert.ThrowsAsync<SqliteException>(() => { using var doing = Doing.Start("somebody"); return With(db => db.People.ExecuteDeleteAsync()); });
        Assert.True(full.Busy());
        Assert.Matches(@"has been writing for ([2-9]|\d\d) s", full.Message);
        go.SetResult();
        await first;
        await With(db => db.Settings.ExecuteDeleteAsync());
        Assert.Null(line.Now);

        async Task With(Func<Db, Task> work) { await using var db = await dbs.CreateDbContextAsync(); await work(db); }
    }

    [Fact]
    public async Task No_loop_begins_to_write_while_somebody_opens_a_film_and_people_do()
    {
        await using var app = await TestApp.Start([]);
        await app.SignIn("Nora", Role.Owner);
        var (dbs, line) = (app.Services.GetRequiredService<IDbContextFactory<Db>>(), app.Services.GetRequiredService<Line>());
        Task loop;
        using (line.Opens())
        {
            loop = Write("loop", false);
            await Write("somebody", true).WaitAsync(TimeSpan.FromSeconds(30));
            await Task.Delay(300);
            Assert.False(loop.IsCompleted);
        }

        await loop.WaitAsync(TimeSpan.FromSeconds(30));
        // A film that never opens holds nobody up for good
        using var stuck = line.Opens();
        await Write("another loop", false).WaitAsync(TimeSpan.FromSeconds(60));

        async Task Write(string who, bool asked)
        {
            using var doing = Doing.Start(who, asked);
            await using var db = await dbs.CreateDbContextAsync();
            db.Settings.Add(new() { Key = who, Json = "{}" });
            await db.SaveChangesAsync();
        }
    }
}
