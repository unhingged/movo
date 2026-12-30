using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

public enum Way { Email, Phone }

/// <summary>Test goes through a setup that isn't finished yet, when there is one. Mine is a test somebody sends to their own phone.</summary>
public enum PostKind { News, Invite, NewPassword, PasswordChanged, Test, Mine }

/// <summary>Something on its way to somebody. It stays here until it is sent, so a restart loses nothing.</summary>
public sealed class Outgoing
{
    public required string Id { get; init; }
    public Way Way { get; init; }
    public PostKind Kind { get; init; }
    public string? PersonId { get; init; }
    /// <summary>The email address. For a phone it is empty: the topic is looked up when it goes out.</summary>
    public required string To { get; init; }
    /// <summary>Locked, because a letter can hold a link that opens an account. Gone once it is sent.</summary>
    public string? Payload { get; set; }
    public string? Subject { get; init; }
    /// <summary>The request whose yes it asks for. A newer message about it takes its place.</summary>
    public string? About { get; init; }
    public DateTimeOffset At { get; init; }
    /// <summary>Not after this: a link that has run out helps nobody.</summary>
    public DateTimeOffset Until { get; init; }
    public DateTimeOffset NextAt { get; set; }
    public int Tries { get; set; }
    /// <summary>Since when movo can't tell whether an earlier try arrived. Set before each try, and taken back when the answer is clear.</summary>
    public DateTimeOffset? UnsureSince { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public DateTimeOffset? FailedAt { get; set; }
    public string? Why { get; set; }
}

public enum Fate
{
    Sent,
    /// <summary>Later may help: nobody answered, or it was too much at once.</summary>
    Later,
    /// <summary>Today's emails are used up.</summary>
    Full,
    /// <summary>Nothing gets through until somebody changes the setup.</summary>
    Refused,
    /// <summary>This one never gets through, others do.</summary>
    Never,
}

/// <summary>What came of one try. Unsure: it may have arrived all the same. Used: what Resend counts for today, when it says so.</summary>
public sealed record Outcome(Fate Fate, string Code = "", string Why = "", string? Field = null, TimeSpan? Wait = null, bool Unsure = false, int? Used = null, bool Paid = false);

/// <summary>The queue. One at a time, the oldest first, with a pause that grows after each failure.</summary>
public sealed class Outbox(IServiceScopeFactory scopes, IDbContextFactory<Db> dbs, Secrets secrets, Resend resend, Ntfy ntfy, Films films, Live live, TimeProvider clock, ILogger<Outbox> log) : Loop(scopes, log)
{
    static readonly TimeSpan[] Pauses = [.. new[] { 1, 5, 15, 60, 180, 360, 600 }.Select(m => TimeSpan.FromMinutes(m))];
    /// <summary>While one is being sent. After a restart in the middle it is tried again under the same number.</summary>
    static readonly TimeSpan Lease = TimeSpan.FromMinutes(2);
    /// <summary>Resend knows a number for 24 hours. After that the same letter would arrive twice.</summary>
    static readonly TimeSpan Sure = TimeSpan.FromHours(23);

    static readonly TimeSpan Undo = TimeSpan.FromMinutes(1);

    readonly SemaphoreSlim oneAtATime = new(1);

    protected override TimeSpan Every => TimeSpan.FromSeconds(20);

    public string Lock<T>(T payload) => secrets.Lock(JsonSerializer.Serialize(payload, Json.Options));

    public Outgoing New(Way way, PostKind kind, string? personId, string to, string payload, TimeSpan life, string? about = null) =>
        new() { Id = Ids.New(), About = about, Way = way, Kind = kind, PersonId = personId, To = to, Payload = payload, At = clock.GetUtcNow(), NextAt = clock.GetUtcNow(), Until = clock.GetUtcNow() + life };

    public Outgoing Letter(PostKind kind, string? personId, string to, Mail mail, TimeSpan life, string? about = null)
    {
        var now = clock.GetUtcNow();
        return new() { Id = Ids.New(), About = about, Way = Way.Email, Kind = kind, PersonId = personId, To = to, Subject = mail.Subject, Payload = Lock(mail), At = now, NextAt = now, Until = now + life };
    }

    /// <summary>Somebody waits for the answer: it is sent now, or it fails now with the reason.</summary>
    public async Task SendNow(Outgoing one, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        one.NextAt = clock.GetUtcNow() + Lease;
        one.Tries = 1;
        one.UnsureSince = clock.GetUtcNow();
        db.Add(one);
        await db.SaveChangesAsync(cancel);
        // From here on it is finished even if the person closes the page, so that movo knows what came of it
        var outcome = await Try(one, default);
        if (outcome.Fate is not Fate.Sent)
        {
            await db.Set<Outgoing>().Where(x => x.Id == one.Id).ExecuteDeleteAsync(default);
            await Say();
            throw new Problem(outcome.Code, outcome.Why, outcome.Field);
        }

        await Settle(db, one, outcome, null, default);
        await Say();
    }

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var all = db.Set<Outgoing>();
        var moved = false;
        while (!cancel.IsCancellationRequested)
        {
            var now = clock.GetUtcNow();
            Outgoing? next = null;
            DateTimeOffset? before = null;
            await db.InTurn(async () =>
            {
                next = await all.Where(x => x.SentAt == null && x.FailedAt == null && x.NextAt <= now).OrderBy(x => x.At).ThenBy(x => x.Id).FirstOrDefaultAsync(cancel);
                if (next is null) return;
                if (next.Until <= now || now - next.UnsureSince > Sure) GiveUp(next, next.UnsureSince is null ? next.Why ?? "It waited too long and is out of date now." : "movo can't tell whether it arrived, so it doesn't send it a second time.");
                else
                {
                    // Written down before it is sent: whatever happens now, it isn't sent as if it were new
                    before = next.UnsureSince;
                    next.UnsureSince ??= now;
                    next.NextAt = now + Lease;
                    next.Tries++;
                }

                await db.SaveChangesAsync(cancel);
            }, cancel);
            if (next is null) break;
            moved = true;
            if (next.FailedAt is null) await Settle(db, next, await Try(next, cancel), before, cancel);
        }

        var today = clock.GetUtcNow();
        var settings = new Settings(db);
        if (await settings.Get<EmailWas>(cancel) is { Account: not null } mail && today - mail.At > Undo) await db.Change<EmailWas>(w => w.Account = today - w.At > Undo ? null : w.Account, cancel);
        if (await settings.Get<NtfyWas>(cancel) is { Server: not null } push && today - push.At > Undo) await db.Change<NtfyWas>(w => w.Server = today - w.At > Undo ? null : w.Server, cancel);
        // A request can wait for a long time, and movo has to know that it wrote about it
        moved |= await all.Where(x => x.SentAt < today.AddDays(-7) && (x.About == null || x.SentAt < today.AddDays(-90)) || x.FailedAt < today.AddDays(-7)).ExecuteDeleteAsync(cancel) > 0;
        if (moved) await Say();
    }

    /// <summary>Everything that waits or has failed gets another chance now. False when there was nothing to try with.</summary>
    public async Task<bool> Again(Way way, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var now = clock.GetUtcNow();
        await db.Set<Outgoing>().Where(x => x.Way == way && x.SentAt == null && x.Payload != null && x.Until > now)
            .ExecuteUpdateAsync(x => x.SetProperty(o => o.NextAt, now).SetProperty(o => o.FailedAt, (DateTimeOffset?)null).SetProperty(o => o.Tries, 0), cancel);
        await db.Set<Outgoing>().Where(x => x.Way == way && x.FailedAt != null).ExecuteDeleteAsync(cancel);
        if (way is Way.Email) await db.Change<EmailDay>(d => d.Ask = d.Full, cancel);

        // Somebody waits for the answer, so the oldest goes right now and the rest behind it
        Outgoing? first = null;
        DateTimeOffset? before = null;
        await db.InTurn(async () =>
        {
            first = await db.Set<Outgoing>().Where(x => x.Way == way && x.SentAt == null && x.FailedAt == null).OrderBy(x => x.At).ThenBy(x => x.Id).FirstOrDefaultAsync(cancel);
            if (first is null) return;
            before = first.UnsureSince;
            (first.UnsureSince, first.NextAt, first.Tries) = (before ?? now, now + Lease, 1);
            await db.SaveChangesAsync(cancel);
        }, cancel);
        if (first is not null)
        {
            await Settle(db, first, await Try(first, default), before, default);
            await Say();
        }

        Nudge();
        return first is not null;
    }

    async Task<Outcome> Try(Outgoing one, CancellationToken cancel)
    {
        // Its own, because a turn forgets every row, and whoever asks still has this letter to finish
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await oneAtATime.WaitAsync(cancel);
        try { return one.Way is Way.Email ? await Email(db, one, cancel) : await ntfy.Send(db, one, JsonSerializer.Deserialize<Push>(secrets.Open(one.Payload!), Json.Options)!, cancel); }
        finally { oneAtATime.Release(); }
    }

    async Task<Outcome> Email(Db db, Outgoing one, CancellationToken cancel)
    {
        var settings = new Settings(db);
        var account = await settings.Get<EmailAccount>(cancel);
        if (one.Kind is PostKind.Test && await settings.Get<EmailPlan>(cancel) is { From: not null, Key: not null } plan) account = new() { From = plan.From, Key = plan.Key };
        if (account is not { From: { } from, Key: { } locked }) return new(Fate.Refused, "email-off", "Email isn't set up on this server.");

        var now = clock.GetUtcNow();
        var day = (await settings.Get<EmailDay>(cancel)).On(now);
        // The last ten of the day are for people who can't get in without them. A test may use them too: it is how one finds out
        if (one.Kind is not PostKind.Test && !day.Ask)
        {
            if (day.Full) return EmailDay.IsFull;
            if (!day.Paid && one.Kind is PostKind.News && day.Used >= EmailDay.Most - EmailDay.Kept) return EmailDay.IsKept;
        }

        var mail = JsonSerializer.Deserialize<Mail>(secrets.Open(one.Payload!), Json.Options)!;
        var outcome = await resend.Send(secrets.Open(locked), from, one.To, mail, await films.Of(mail, cancel), one.Id, cancel);
        await db.InTurn(async () =>
        {
            day = (await settings.Get<EmailDay>()).On(now);
            if (outcome.Fate is Fate.Sent)
            {
                // There is room again, for example after a change of plan: what waits for midnight goes now, and only Resend knows the count
                if (day.Full || outcome.Paid && !day.Paid) await db.Set<Outgoing>().Where(x => x.Way == Way.Email && x.SentAt == null && x.FailedAt == null && x.Id != one.Id).ExecuteUpdateAsync(x => x.SetProperty(o => o.NextAt, now), default);
                day = new() { Day = day.Day, Used = day.Full ? outcome.Used ?? day.Used : Math.Max(outcome.Used ?? 0, day.Used + 1), Paid = outcome.Paid };
            }
            else if (outcome.Fate is Fate.Full) day = new() { Day = day.Day, Used = EmailDay.Most, Full = true, Trouble = outcome.Why };
            // What goes wrong during a test belongs to the person who is testing
            else if (outcome.Fate is Fate.Refused or Fate.Later && one.Kind is not PostKind.Test) day.Trouble = outcome.Why;
            day.Refused = outcome.Fate is Fate.Refused && one.Kind is not PostKind.Test;
            if (one.Kind is not PostKind.Test || outcome.Fate is Fate.Sent or Fate.Full) await settings.Save(day, default);
        }, default);
        return outcome;
    }

    async Task Settle(Db db, Outgoing one, Outcome outcome, DateTimeOffset? unsureBefore, CancellationToken cancel)
    {
        var now = clock.GetUtcNow();
        if (!outcome.Unsure) one.UnsureSince = unsureBefore;
        one.Why = outcome.Fate is Fate.Sent ? null : outcome.Why;
        switch (outcome.Fate)
        {
            case Fate.Sent:
                one.SentAt = now;
                one.Payload = null;
                break;
            case Fate.Never:
                GiveUp(one, outcome.Why);
                break;
            case Fate.Full:
                // Not a failure of this letter, so it doesn't count as a try. The others would hear the same
                one.Tries--;
                one.NextAt = EmailDay.Midnight(now);
                break;
            default:
                if (one.Tries > Pauses.Length) GiveUp(one, outcome.Why);
                else one.NextAt = now + (outcome.Wait is { } wait && wait > Pauses[one.Tries - 1] ? wait : Pauses[one.Tries - 1]);
                break;
        }

        // Written down even when movo is stopping: it has been sent
        try { await db.SaveChangesAsync(outcome.Fate is Fate.Sent ? default : cancel); }
        catch (DbUpdateConcurrencyException)
        {
            // A newer message took its place while this one was on its way, so nobody has to send it again
            db.ChangeTracker.Clear();
            return;
        }

        // When nothing gets through, one is enough to find out. The rest waits as long as it does
        if (outcome.Fate is Fate.Refused or Fate.Later)
        {
            var next = one.FailedAt is null ? one.NextAt : now + Pauses[0];
            await db.Set<Outgoing>().Where(x => x.Way == one.Way && x.SentAt == null && x.FailedAt == null && x.Id != one.Id && x.NextAt <= now).ExecuteUpdateAsync(x => x.SetProperty(o => o.NextAt, next), cancel);
        }
    }

    void GiveUp(Outgoing one, string why)
    {
        one.FailedAt = clock.GetUtcNow();
        one.Why = why;
        log.LogWarning("movo gave up on a message of the kind {Kind}, by {Way}, after {Tries} tries", one.Kind, one.Way, one.Tries);
    }

    Task Say() => live.Changed("notify", "health");
}
