using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>Everybody who may appear in a sentence, as they are now.</summary>
public sealed record Folk(IReadOnlyList<PersonView> All)
{
    public static bool Runs(Role r) => r is Role.Owner or Role.Admin;
    public IReadOnlyList<string> Admins => [.. All.Where(p => Runs(p.Role)).Select(p => p.Id)];
    public string Boss => Words.List([.. All.Where(p => p.Role is Role.Owner).Select(p => p.Name)]) is { Length: > 0 } name ? name : "Whoever runs movo";
    public string Name(string id) => Ref(id).Name;
    public PersonRef Ref(string id) => All.FirstOrDefault(p => p.Id == id) is { } p ? new(id, p.Name, p.Picture) : new(id, "Someone", null);
}

/// <summary>
/// The only way to change a request. One change at a time, all of it saved or none of it, and only then does anybody hear about it.
/// Nothing slow belongs inside: no indexer, no download app, no catalogue.
/// </summary>
public sealed class Book(IDbContextFactory<Db> dbs, IServiceScopeFactory scopes, Bus bus, Live live, TimeProvider clock)
{
    readonly SemaphoreSlim gate = new(1, 1);

    /// <summary>Set by the engine: there is something to do now.</summary>
    public event Action? Wanted;
    public void Wake() => Wanted?.Invoke();

    DateTimeOffset? silent;
    static readonly TimeSpan Worth = TimeSpan.FromMinutes(5);

    /// <summary>After each search: whether any indexer answered. Once they answer again, the Server page keeps how long they didn't.</summary>
    public async Task Heard(bool answered)
    {
        if (!answered) { silent ??= Now; return; }
        if (silent is not { } since) return;
        silent = null;
        var n = (int)(Now - since).TotalMinutes;
        if (Now - since >= Worth) await bus.Say(new Happened($"No indexer answered for {(n < 120 ? Words.Many(n, "minute") : Words.Many(n / 60, "hour"))}", "They answer again, and movo went on looking.", true));
    }

    public DateTimeOffset Now => clock.GetUtcNow();
    public DateOnly Today => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(Now, clock.LocalTimeZone).DateTime);

    public DateTimeOffset Midnight(DateOnly day) => At(day, TimeOnly.MinValue);

    public DateTimeOffset At(DateOnly day, TimeOnly time)
    {
        var local = day.ToDateTime(time);
        return new(local, clock.LocalTimeZone.GetUtcOffset(local));
    }

    public async Task<Folk> Folk(CancellationToken cancel = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        return new(await scope.ServiceProvider.GetRequiredService<IPeople>().All(cancel));
    }

    public async Task<T> Read<T>(Func<Db, Task<T>> look, CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        db.ChangeTracker.QueryTrackingBehavior = QueryTrackingBehavior.NoTrackingWithIdentityResolution;
        return await look(db);
    }

    /// <summary>With <paramref name="progress"/> only the numbers moved, so only the screens that show them ask again.</summary>
    public async Task<T> Write<T>(Func<Db, Task<T>> change, CancellationToken cancel = default, bool progress = false)
    {
        List<RequestMoved> moved;
        bool changed, due, titles;
        T result;
        await gate.WaitAsync(cancel);
        try
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            result = await change(db);
            db.ChangeTracker.DetectChanges();
            var now = Now;
            var requests = db.ChangeTracker.Entries<Request>().ToList();
            // An added one says so with its state, so whoever listens hears about it too
            var before = requests.ToDictionary(e => e.Entity.Id, e => e.State is EntityState.Added ? (RequestState?)null : e.OriginalValues.GetValue<RequestState>(nameof(Request.State)));
            foreach (var e in requests)
            {
                var done = e.Entity.DoneAt;
                Course.Settle(e.Entity, now);
                if (done is null && e.Entity is { DoneAt: not null, GoneAt: null }) await Arrived(db, e.Entity, now, cancel);
            }

            moved = [.. requests.Where(e => before[e.Entity.Id] != e.Entity.State || e.State is EntityState.Added).Select(e => new RequestMoved(e.Entity.Id, e.Entity.TitleId, before[e.Entity.Id] ?? RequestState.Asked, e.Entity.State))];
            changed = db.ChangeTracker.HasChanges();
            // Somebody cancelled, or wants more of it: no state changes, but the title stands somewhere else
            titles = requests.Any(e => e.State is EntityState.Modified && (e.Property(x => x.GoneAt).IsModified || e.Property(x => x.Pieces).IsModified));
            due = requests.Any(e => e.Entity.DueAt <= now) || db.ChangeTracker.Entries<Telling>().Any(e => e.State is EntityState.Added && e.Entity.After <= now);
            await db.SaveChangesAsync(cancel);
        }
        finally { gate.Release(); }

        foreach (var m in moved) await bus.Say(m, cancel);
        if (changed) await live.Changed([.. progress && moved.Count == 0 ? Array.Empty<string>() : ["requests"], "requests/progress", .. titles ? ["titles"] : Array.Empty<string>()]);
        if (due) Wake();
        return result;
    }

    /// <summary>All of it is here. People hear it once, whatever brought it.</summary>
    static async Task Arrived(Db db, Request r, DateTimeOffset now, CancellationToken cancel)
    {
        db.Log(r, now, "In the library", "Ready to watch");
        var askers = r.Askers.Select(a => a.PersonId).ToList();
        db.Tell(r, now, NoteKind.Ready, askers, $"{r.TitleName} is ready to watch", more: Desk.Part(r));
        if (r.Both is { } both) db.AskBoth(r, now, await db.People.Where(p => p.Role == Role.Owner || p.Role == Role.Admin).Select(p => p.Id).ToListAsync(cancel), both);
        if (r.Swap)
        {
            var wrong = await db.Set<Wrong>().Where(w => w.TitleId == r.TitleId && w.DoneAt == null).ToListAsync(cancel);
            foreach (var w in wrong) w.DoneAt = now;
            db.Tell(r, now, NoteKind.Ready, wrong.Select(w => w.PersonId).Except(askers), $"Another copy of {r.TitleName} is here", line: "Another copy is here");
            return;
        }

        var follow = await db.Set<Follow>().FindAsync([r.TitleId], cancel);
        if (follow is not null && Words.What(r.Pieces, r.Wish) is { Length: > 0 } what) db.Tell(r, now, NoteKind.Ready, follow.Tell.Except(askers), $"{Words.Cap(what)} of {r.TitleName} {(r.Pieces.Count == 1 ? "is" : "are")} ready to watch", line: $"{Words.Cap(what)} {(r.Pieces.Count == 1 ? "is" : "are")} ready to watch");
        if (r.Rest is { } day)
        {
            follow ??= db.Add(new Follow { TitleId = r.TitleId, Since = day.AddDays(1) }).Entity;
            if (!follow.Get) (follow.Get, follow.Since) = (true, day.AddDays(1));
            follow.Tell = [.. follow.Tell.Union(askers)];
            follow.LookAt = null;
            r.Rest = null;
        }
    }

    /// <summary>For the few things on a title page that aren't requests.</summary>
    public Task Said() => live.Changed("requests");

    public Task Write(Func<Db, Task> change, CancellationToken cancel = default, bool progress = false) => Write(async db => { await change(db); return 0; }, cancel, progress);
}

static class Shelf
{
    public static IQueryable<Request> Requests(this Db db) => db.Set<Request>().Include(r => r.Askers).Include(r => r.Fetches).AsSplitQuery();

    /// <summary>With everything needed to change it. Null when it is gone.</summary>
    public static Task<Request?> Find(this Db db, string id, CancellationToken cancel = default) => db.Requests().FirstOrDefaultAsync(r => r.Id == id && r.GoneAt == null, cancel);

    public static Task<Request?> Open(this Db db, string titleId, CancellationToken cancel = default) => db.Requests().FirstOrDefaultAsync(r => r.OpenFor == titleId, cancel);

    public static void Log(this Db db, Request r, DateTimeOffset at, string text, string? plain) => db.Add(new Step { RequestId = r.Id, At = at, Text = text, Plain = plain });

    /// <summary>More is the second sentence of a letter. Line is what a phone shows under the title; what follows from the kind needs none.</summary>
    public static void Tell(this Db db, Request? r, DateTimeOffset now, NoteKind kind, IEnumerable<string> to, string text, string? titleId = null, string? more = null, string? line = null)
    {
        var people = to.Distinct().ToList();
        line ??= kind switch { NoteKind.Approved => "Approved. movo is looking for it", NoteKind.Ready => "Ready to watch", NoteKind.Stuck or NoteKind.Check => more, _ => text };
        if (people.Count > 0) db.Add(new Telling { RequestId = r?.Id, At = now, After = r?.UndoUntil > now ? r.UndoUntil.Value : now, Note = new(kind, people, text, r?.TitleId ?? titleId, r?.Id, Key: Ids.New(), More: more, Short: line, About: kind is NoteKind.Asked ? r?.About() : null) });
    }

    /// <summary>Two copies are here although somebody wanted one, so movo asks. The page of the request has the answer.</summary>
    public static void AskBoth(this Db db, Request r, DateTimeOffset now, IEnumerable<string> to, string why) => db.Tell(r, now, NoteKind.Check, to, $"Two copies of {r.TitleName} are here. Should the old one go?", more: why);

    public static async Task Refuse(this Db db, string titleId, string key, DateTimeOffset now, CancellationToken cancel = default)
    {
        if (await db.Set<Refusal>().FindAsync([titleId, key], cancel) is null) db.Add(new Refusal { TitleId = titleId, Key = key, At = now });
    }
}
