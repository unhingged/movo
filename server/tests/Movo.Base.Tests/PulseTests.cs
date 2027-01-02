using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>When movo stands still, its log says by itself what went on, and nothing that is private.</summary>
public sealed class PulseTests(Xunit.Abstractions.ITestOutputHelper say)
{
    sealed class Ear : ILogger<Pulse>
    {
        public ConcurrentQueue<string> All { get; } = new();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => All.Enqueue(formatter(state, exception));
    }

    [Fact]
    public async Task One_line_says_who_held_the_database_for_how_long_and_what_else_was_going_on()
    {
        await using var app = await TestApp.Start([]);
        var (dbs, ear) = (app.Services.GetRequiredService<IDbContextFactory<Db>>(), new Ear());
        using var pulse = new Pulse(app.Services.GetRequiredService<Line>(), ear);
        pulse.Start();
        async Task Hold(TimeSpan lasts)
        {
            using var doing = Doing.Start("the walk through the folders");
            await using var db = await dbs.CreateDbContextAsync();
            await db.InTurn(() => Task.Delay(lasts), default);
        }

        using (Doing.Beside("ffmpeg in the background"))
        {
            await Hold(TimeSpan.FromSeconds(0.5));
            await Task.Delay(1500);
            Assert.Empty(ear.All);
            await Hold(TimeSpan.FromSeconds(5));
            for (var i = 0; i < 300 && ear.All.IsEmpty; i++) await Task.Delay(100);
            // The second time in the same minute is only counted
            await Hold(TimeSpan.FromSeconds(4));
            await Task.Delay(1500);
        }

        var line = Assert.Single(ear.All);
        say.WriteLine(line);
        Assert.Matches(@"^movo was slow: the walk through the folders held the database for ([3-9]|\d\d) s\. At work: .*ffmpeg in the background for", line);
        Assert.Contains("Waiting to write: 0. Threads: ", line);
        Assert.Contains("Written in the last minute by: the walk through the folders (", line);
        Assert.DoesNotContain(app.Folder, line);
    }

    [Fact]
    public async Task Many_short_changes_and_somebody_outside_of_movo_are_named_too()
    {
        await using var app = await TestApp.Start([]);
        var (dbs, line) = (app.Services.GetRequiredService<IDbContextFactory<Db>>(), app.Services.GetRequiredService<Line>());
        async Task Hold(string who, TimeSpan lasts)
        {
            using var doing = Doing.Start(who);
            await using var db = await dbs.CreateDbContextAsync();
            await db.InTurn(() => Task.Delay(lasts), default);
        }

        // None of them is long, and the last one still waits for more than three seconds
        var ear = new Ear();
        using (var pulse = new Pulse(line, ear))
        {
            pulse.Start();
            await Task.WhenAll(Enumerable.Range(0, 11).Select(i => Hold(i < 10 ? "the many" : "the last", TimeSpan.FromMilliseconds(400))));
            for (var i = 0; i < 300 && ear.All.IsEmpty; i++) await Task.Delay(100);
            var said = Assert.Single(ear.All);
            say.WriteLine(said);
            Assert.Matches(@"^movo was slow: the (many|last) waited ([3-9]|\d\d) s for its turn to write\. At work: ", said);
            Assert.Matches(@"Written in the last minute by: the many \(([2-9]|10) times, \d+\.\d s\)", said);
        }

        // What is still noted from before belongs to the first
        line.Waited();
        ear = new();
        using (var pulse = new Pulse(line, ear))
        {
            pulse.Start();
            Task loop;
            await using (var other = new Microsoft.Data.Sqlite.SqliteConnection($"Data Source={Path.Combine(app.Folder, "data", "movo.db")};Pooling=False"))
            {
                await other.OpenAsync();
                await using var holds = other.BeginTransaction();
                // SQLite keeps the thread while it waits
                loop = Task.Run(() => Hold("the loop", TimeSpan.Zero));
                await Task.Delay(5500);
            }

            await loop;
            for (var i = 0; i < 300 && ear.All.IsEmpty; i++) await Task.Delay(100);
            var said = Assert.Single(ear.All);
            say.WriteLine(said);
            Assert.Matches(@"^movo was slow: the loop waited ([3-9]|\d\d) s for the database, and somebody outside of movo held it\.", said);
        }
    }
}
