using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>One line under What happened on the Server page.</summary>
public sealed class Happening
{
    public required string Id { get; init; }
    public DateTimeOffset At { get; init; }
    public required string Title { get; set; }
    public required string Text { get; set; }
    public bool Problem { get; init; }
}

/// <summary>A restart that belongs to something else, such as a restored backup, gets no line of its own.</summary>
public sealed class QuietStart
{
    public bool On { get; set; }
}

/// <summary>What happened on this server in the last 30 days. Any part writes to it with the event <see cref="Happened"/>.</summary>
public sealed class History(IDbContextFactory<Db> dbs, Watch watch, Live live, TimeProvider clock) : IHandle<Happened>, IHandle<Updated>, IHandle<UpdateFailed>, IHandle<Started>
{
    static readonly TimeSpan Kept = TimeSpan.FromDays(30);

    public Task Handle(Happened h, CancellationToken cancel) => Add(h.Title, h.Text, h.Problem);

    public Task Handle(UpdateFailed f, CancellationToken cancel) => Add($"Update to {f.To} failed", $"Back on {f.Back}, nothing lost", true);

    public Task Handle(Updated u, CancellationToken cancel) => AndAsk($"Updated to {u.To}", false);

    public async Task Handle(Started s, CancellationToken cancel)
    {
        await using (var db = await dbs.CreateDbContextAsync(cancel))
            if (s.After is StartedAfter.Asked && (await new Settings(db).Get<QuietStart>(cancel)).On)
            {
                await new Settings(db).Save(new QuietStart(), cancel);
                return;
            }

        await AndAsk(s.After switch { StartedAfter.Asked => "Restarted by you", StartedAfter.PowerCut => "Restarted after a power cut", _ => "Restarted after movo stopped by itself" }, s.After is StartedAfter.Crash);
    }

    /// <summary>The line is there at once. Whether everything answers takes a moment to find out, and nobody waits for that.</summary>
    async Task AndAsk(string title, bool problem)
    {
        var id = await Add(title, "movo is checking whether everything answers", problem);
        Asking = Task.WhenAll(Asking, Task.Run(async () =>
        {
            await watch.Check(default);
            var silent = (await watch.Look(default)).Groups.SelectMany(g => g.Lines).Where(l => l is { Level: HealthLevel.Broken, Off: false }).ToList();
            await using var db = await dbs.CreateDbContextAsync();
            var text = silent.Count == 0 ? "Everything answered" : silent.Count == 1 ? silent[0].Title : $"{silent.Count} things need a look. Health says which";
            await db.Set<Happening>().Where(h => h.Id == id).ExecuteUpdateAsync(h => h.SetProperty(x => x.Text, text));
            await live.Changed("settings");
        }));
    }

    /// <summary>For the tests.</summary>
    public Task Asking { get; private set; } = Task.CompletedTask;

    public async Task<string> Add(string title, string text, bool problem, DateTimeOffset? at = null)
    {
        await using var db = await dbs.CreateDbContextAsync();
        var (now, old) = (clock.GetUtcNow(), clock.GetUtcNow() - Kept);
        await db.Set<Happening>().Where(h => h.At < old).ExecuteDeleteAsync();
        var line = new Happening { Id = Ids.New(), At = at ?? now, Title = Letters.Clean(title, 200), Text = Letters.Clean(text, 500), Problem = problem };
        db.Add(line);
        await db.SaveChangesAsync();
        await live.Changed("settings");
        return line.Id;
    }

    /// <summary>What was wrong works again.</summary>
    public async Task Over(string id, TimeSpan took)
    {
        await using var db = await dbs.CreateDbContextAsync();
        if (await db.Set<Happening>().FindAsync(id) is not { } line) return;
        var minutes = Math.Max(1, (int)Math.Round(took.TotalMinutes));
        var time = minutes < 60 ? $"{minutes} minute{(minutes == 1 ? "" : "s")}" : minutes < 1440 ? $"{minutes / 60} hour{(minutes < 120 ? "" : "s")}" : $"{minutes / 1440} day{(minutes < 2880 ? "" : "s")}";
        const string Silent = "doesn't answer";
        (line.Title, line.Text) = line.Title.Contains(Silent) ? ($"{line.Title.Replace(Silent, "didn't answer")} for {time}", "movo tried again and it worked") : (line.Title, $"It took {time}. Now it is fine again");
        await db.SaveChangesAsync();
        await live.Changed("settings");
    }

    public async Task<IReadOnlyList<HappenedView>> Latest(int most, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<Happening>().AsNoTracking().OrderByDescending(h => h.At).ThenByDescending(h => h.Id).Take(most).Select(h => new HappenedView(h.Id, h.At, h.Title, h.Text, h.Problem)).ToListAsync(cancel);
    }
}
