using System.Diagnostics;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Fakes;

namespace Movo.Base.Tests;

/// <summary>
/// Two programs on one database, where a new file has no locks for others (a folder of a Mac in Docker). That can only be seen there, and docker.mjs looks. Here is what it rests on.
/// </summary>
public sealed class StaysTests : IDisposable
{
    readonly string at = Directory.CreateTempSubdirectory("movo-stays-").FullName;

    public void Dispose() => Directory.Delete(at, true);

    [Fact]
    public async Task The_files_beside_the_database_stay_and_the_first_is_empty()
    {
        var data = Path.Combine(at, "data");
        for (var start = 0; start < 2; start++)
        {
            await using (var app = await TestApp.Start([], null, "--data", data)) await app.SignIn($"Nora {start}");
            Assert.Equal(["movo.db", "movo.db-shm", "movo.db-wal"], Directory.GetFiles(data, "movo.db*").Select(Path.GetFileName).Order(StringComparer.Ordinal));
            Assert.Equal(0, new FileInfo(Path.Combine(data, "movo.db-wal")).Length);
        }

        // All of it is in the one file, for whoever only copies that
        File.Copy(Path.Combine(data, "movo.db"), Path.Combine(at, "alone.db"));
        using var alone = new SqliteConnection($"Data Source={Path.Combine(at, "alone.db")};Pooling=False");
        alone.Open();
        using var ask = alone.CreateCommand();
        ask.CommandText = "SELECT count(*) FROM People";
        Assert.Equal(2L, ask.ExecuteScalar());
    }

    [Fact]
    public async Task The_second_waits_for_the_first_and_says_so_once()
    {
        List<string> said = [];
        var first = Care.Turn(at);
        Assert.NotNull(first);
        var heard = new TaskCompletionSource();
        var second = Task.Run(() => { var watch = Stopwatch.StartNew(); using (Care.Turn(at, line => { said.Add(line); heard.TrySetResult(); })) return watch.Elapsed; });
        await heard.Task.WaitAsync(TimeSpan.FromSeconds(30));
        // Long enough to say it a second time
        await Task.Delay(300);
        Assert.False(second.IsCompleted);
        first.Dispose();
        Assert.InRange((await second.WaitAsync(TimeSpan.FromSeconds(60))).TotalSeconds, 3, 60);
        Assert.Equal(["Another movo is opening this folder right now. This one goes on as soon as that is done."], said);
    }

    [Fact]
    public void Nobody_waits_for_ever()
    {
        using var first = Care.Turn(at);
        Assert.Equal("Another movo still uses this folder. Stop that one, then try again.", Assert.Throws<Problem>(() => Care.Turn(at, _ => { }, TimeSpan.FromMilliseconds(200))).Message);
    }

    [Fact]
    public async Task Many_at_once_make_one_database()
    {
        var all = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => Task.Run(() => TestApp.Start([], null, "--data", Path.Combine(at, "new")))));
        foreach (var app in all) Assert.Null(app.Services.GetRequiredService<Gate>().Trouble);
        await all[0].SignIn("Nora");
        Assert.Equal(1, await all[3].With(s => s.GetRequiredService<Db>().People.CountAsync()));
        foreach (var app in all) await app.DisposeAsync();
    }
}
