using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>/api/health, for whoever runs movo.</summary>
public static class HealthPage
{
    public static void Map(RouteGroupBuilder at)
    {
        at.MapGet("", async (Caller me, Watch watch, CancellationToken cancel) => For(me, await watch.Look(cancel)));
        at.MapPost("/check", async (Caller me, Watch watch, Live live, CancellationToken cancel) =>
        {
            await watch.Check(cancel);
            await live.Changed("health");
            return For(me, await watch.Look(cancel));
        });
    }

    /// <summary>Only the owner makes backups, so nobody else gets a button for it.</summary>
    static HealthView For(Caller me, HealthView all) => me.Role is Role.Owner ? all : all with { Groups = [.. all.Groups.Select(g => g with { Lines = [.. g.Lines.Select(l => l.Act?.Post == "/backup" ? l with { Act = null } : l)] })] };
}

/// <summary>What was already told, so a restart doesn't tell it again.</summary>
public sealed class ToldBroken
{
    public IReadOnlyList<string> Ids { get; set; } = [];
}

/// <summary>Asks every part how it is doing. When something new is broken for more than a minute, whoever runs movo hears about it.</summary>
public sealed class Watch(IServiceScopeFactory scopes, Notifier notifier, Live live, TimeProvider clock, ILogger<Watch> log) : Loop(scopes, log)
{
    string? last;
    HashSet<string> seen = [];
    /// <summary>What isn't fine: since when, and its line in the history once it is there. Null until the first look.</summary>
    Dictionary<string, (DateTimeOffset Since, string? Line)>? open;
    DateTimeOffset checkedAt = clock.GetUtcNow();
    readonly IServiceScopeFactory scopes = scopes;

    protected override TimeSpan Begins => TimeSpan.FromMinutes(2);
    protected override TimeSpan Every => TimeSpan.FromMinutes(1);

    /// <summary>The groups in the order of the page, and in each what the parts said, in their order.</summary>
    public async Task<HealthView> Look(CancellationToken cancel) =>
        new([.. (await Each((h, c) => h.Look(c), TimeSpan.FromSeconds(5), cancel)).SelectMany(l => l ?? []).GroupBy(l => l.Group).OrderBy(g => g.Key).Select(g => new HealthPart(g.Key, [.. g]))], checkedAt);

    public async Task Check(CancellationToken cancel)
    {
        await Each(async (h, c) => { await h.Check(c); return true; }, TimeSpan.FromSeconds(20), cancel);
        checkedAt = clock.GetUtcNow();
    }

    /// <summary>Side by side, each with services of its own. One that fails or takes too long doesn't hide the others.</summary>
    async Task<T?[]> Each<T>(Func<IHealth, CancellationToken, Task<T>> ask, TimeSpan most, CancellationToken cancel)
    {
        int count;
        await using (var scope = scopes.CreateAsyncScope()) count = scope.ServiceProvider.GetServices<IHealth>().Count();
        return await Task.WhenAll(Enumerable.Range(0, count).Select(i => Task.Run(async () =>
        {
            await using var scope = scopes.CreateAsyncScope();
            var part = scope.ServiceProvider.GetServices<IHealth>().ElementAt(i);
            using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            time.CancelAfter(most);
            try { return await ask(part, time.Token); }
            catch (Exception e) when (!cancel.IsCancellationRequested)
            {
                log.LogWarning(e, "{Part} couldn't say how it is doing", part.GetType().Name);
                return default;
            }
        }, cancel)));
    }

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        var lines = (await Look(cancel)).Groups.SelectMany(g => g.Lines).ToList();
        var now = string.Join('\n', lines.Select(l => $"{l.Id} {l.Level} {l.Text}"));
        if (last is not null && last != now) await live.Changed("health");
        last = now;
        await Remember(lines, services.GetRequiredService<History>());

        var settings = services.GetRequiredService<Settings>();
        var told = (await settings.Get<ToldBroken>(cancel)).Ids;
        var broken = lines.Where(l => l.Level is HealthLevel.Broken).ToList();
        // Broken now and a minute ago: a short hiccup is no news
        var news = broken.Where(l => seen.Contains(l.Id) && !told.Contains(l.Id)).ToList();
        seen = [.. broken.Select(l => l.Id)];
        string[] keep = [.. told.Where(seen.Contains), .. news.Select(l => l.Id)];
        if (!keep.SequenceEqual(told)) await settings.Save(new ToldBroken { Ids = keep }, cancel);
        if (news.Count == 0) return;
        var runs = await services.GetRequiredService<Db>().People.Where(p => p.Role == Role.Owner || p.Role == Role.Admin).Select(p => p.Id).ToListAsync(cancel);
        foreach (var line in news) await notifier.Tell(NewsKind.System, runs, $"{line.Title}: {line.Text}", null, "/health", cancel);
    }

    /// <summary>What stopped working goes into the history, and once it works again how long that took. What was never set up is no news.</summary>
    async Task Remember(IReadOnlyList<HealthLine> lines, History history)
    {
        var (now, first) = (clock.GetUtcNow(), open is null);
        var before = open ?? [];
        open = [];
        foreach (var l in lines.Where(l => l.Level is not HealthLevel.Fine && !l.Off))
        {
            var (since, line) = before.GetValueOrDefault(l.Id, (now, first ? "" : null));
            // Still there after a minute, so it is more than a hiccup
            if (line is null && since < now) line = await history.Add(l.Title, l.Text, true, since);
            open[l.Id] = (since, line);
        }

        foreach (var (id, (since, line)) in before)
            if (line is { Length: > 0 } && !open.ContainsKey(id)) await history.Over(line, now - since);
    }
}

/// <summary>Email has no line of its own on the health page while it works: the page about notifications says so.</summary>
public sealed class EmailHealth(Db db, Settings settings, TimeProvider clock) : IHealth
{
    const string Page = "/settings/notifications?open=email";

    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        if (await settings.Get<EmailAccount>(cancel) is not { Key: not null }) return [];
        var day = (await settings.Get<EmailDay>(cancel)).On(clock.GetUtcNow());
        var waiting = await db.Set<Outgoing>().AsNoTracking().CountAsync(o => o.Way == Way.Email && o.SentAt == null && o.FailedAt == null, cancel);
        var waits = waiting == 0 ? "" : waiting == 1 ? " 1 email waits." : $" {waiting} emails wait.";
        var lines = new List<HealthLine>();
        if (day.Refused) lines.Add(Line("email", HealthLevel.Broken, "Email doesn't work", day.Trouble + waits));
        else if (day.Full) lines.Add(Line("email", HealthLevel.Attention, "No more emails today", day.Trouble + waits));
        else if (day.Trouble is not null) lines.Add(Line("email", HealthLevel.Attention, "Emails don't go out", $"{day.Trouble} movo goes on trying.{waits}"));
        if (await Lost.Line(db, Way.Email, cancel) is { } lost) lines.Add(Line("email-lost", HealthLevel.Attention, lost.Title, lost.Text));
        return lines;
    }

    static HealthLine Line(string id, HealthLevel level, string title, string text) => new(id, level, title, text, Page, HealthGroup.Programs, "mail", new("Open email", Page));
}

/// <summary>The same for ntfy.</summary>
public sealed class NtfyHealth(Db db, Settings settings, Ntfy ntfy) : IHealth
{
    const string Page = "/settings/notifications?open=ntfy", Phones = "/settings/notifications?open=phones";

    public Task Check(CancellationToken cancel = default) => ntfy.Check(db, cancel);

    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        if (await settings.Get<NtfyServer>(cancel) is not { Works: true } server) return [];
        var lines = new List<HealthLine>();
        if (server.PublicTrouble is { } open) lines.Add(new("phones", HealthLevel.Broken, "Phones hear nothing", open, Phones, HealthGroup.Programs, "phone", new("Open phones", Phones)));
        if (server.Trouble is { } trouble) lines.Add(Line("ntfy", HealthLevel.Broken, "Your ntfy server doesn't take messages", trouble));
        if (await Lost.Line(db, Way.Phone, cancel) is { } lost) lines.Add(Line("ntfy-lost", HealthLevel.Attention, lost.Title, lost.Text));
        return lines;
    }

    static HealthLine Line(string id, HealthLevel level, string title, string text) => new(id, level, title, text, Page, HealthGroup.Programs, "server", new("Open ntfy", Page));
}

static class Lost
{
    public static async Task<(string Title, string Text)?> Line(Db db, Way way, CancellationToken cancel)
    {
        var lost = db.Set<Outgoing>().AsNoTracking().Where(o => o.Way == way && o.FailedAt != null);
        var (count, thing) = (await lost.CountAsync(cancel), way is Way.Email ? "email" : "message");
        return count == 0 ? null : ($"{count} {thing}{(count == 1 ? "" : "s")} couldn't be sent", (await lost.OrderByDescending(o => o.FailedAt).Select(o => o.Why).FirstAsync(cancel)) ?? "");
    }
}

public sealed class BackupHealth(Settings settings, Backups backups, TimeProvider clock) : IHealth
{
    const string Page = "/settings/backup";

    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        var plan = await settings.Get<BackupPlan>(cancel);
        HealthLine Line(HealthLevel level, string title, string text) => new("backup", level, title, text, Page, HealthGroup.Safety, "backup", level is HealthLevel.Fine ? null : new("Back up now", Post: "/backup"));
        if ((await backups.List(cancel)).FirstOrDefault(b => b.Here)?.MadeAt is not { } last) return [Line(HealthLevel.Attention, "No backup yet", plan.Trouble ?? "If the disk fails, settings and people are lost.")];
        if (plan.Trouble is { } trouble) return [Line(HealthLevel.Attention, "The backups need a look", trouble)];
        var old = clock.GetUtcNow() - last;
        return [plan.Every is not BackupEvery.Never && old.TotalDays > (plan.Every is BackupEvery.Night ? 2 : 9) ? Line(HealthLevel.Attention, "No recent backup", $"The last one is {(int)old.TotalDays} days old. movo tries again tonight.") : Line(HealthLevel.Fine, "Backup", $"Last copy {Ago(old)}")];
    }

    /// <summary>The same words as ago() in web/src/kit/text.ts.</summary>
    static string Ago(TimeSpan old) => old.TotalMinutes < .5 ? "just now" : Math.Round(old.TotalMinutes) is var m && m < 60 ? $"{m} min ago" : m < 1440 ? $"{Math.Floor(m / 60)} h ago" : m < 2880 ? "yesterday" : $"{Math.Floor(m / 1440)} days ago";
}

/// <summary>The database, and the disk it lies on. Both only show when something is wrong.</summary>
public sealed class OwnHealth(DataFolder data, Damage damage) : IHealth
{
    public async Task Check(CancellationToken cancel = default) => damage.Text = await Task.Run(() =>
    {
        try
        {
            using var file = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = data.In("movo.db"), Pooling = false, DefaultTimeout = 15 }.ToString());
            file.Open();
            Stays.On(file);
            using var command = file.CreateCommand();
            command.CommandText = "PRAGMA quick_check(1)";
            if (command.ExecuteScalar() as string != "ok") return "Part of it is damaged. Restore the last backup.";
            // Whether movo may still write: it asks for the right to, and changes nothing
            command.CommandText = "BEGIN IMMEDIATE; ROLLBACK";
            command.ExecuteNonQuery();
            return null;
        }
        catch (SqliteException e) when (e.SqliteErrorCode is 5 or 6) { return null; }
        catch (SqliteException e) { return e.SqliteErrorCode is 8 or 14 ? "movo may not write to it any more. Check who owns its data folder." : e.SqliteErrorCode is 13 ? "The disk is full." : "movo can't read it. Restore the last backup."; }
    }, cancel);

    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        if (!damage.Looked)
        {
            damage.Looked = true;
            // It reads the whole database, and somebody may be waiting for this page
            var check = Task.Run(() => Check(), CancellationToken.None);
            await Task.WhenAny(check, Task.Delay(500, cancel));
        }

        var (lines, free) = (new List<HealthLine>(), Drives.Room(data.Path)?.Free ?? long.MaxValue);
        if (damage.Text is { } text) lines.Add(new("database", HealthLevel.Broken, "movo's database has a problem", text, "/server", HealthGroup.Safety, "server", new("Open Server", "/server")));
        if (free < 1_000_000_000) lines.Add(new("data-space", free < 200_000_000 ? HealthLevel.Broken : HealthLevel.Attention, "Little room for movo's own data", $"{Math.Max(1, free / 1_000_000)} MB free on the disk with {data.Path}. movo can't save anything once it is full. Make room there.", null, HealthGroup.Files, "disk"));
        return lines;
    }
}

/// <summary>What the last look at the database found.</summary>
public sealed class Damage
{
    public bool Looked { get; set; }
    public string? Text { get; set; }
}
