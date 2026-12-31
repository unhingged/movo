using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>/api/email, for whoever runs movo.</summary>
public static partial class EmailSetup
{
    public static void Map(RouteGroupBuilder at)
    {
        at.MapGet("", View);

        at.MapPut("/draft", async (SaveEmailDraft say, Db db, Settings settings, Secrets secrets, TimeProvider clock, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                var plan = await settings.Get<EmailPlan>(cancel);
                // Changing one thing of what works starts from what is there
                if (!plan.Started && await settings.Get<EmailAccount>(cancel) is { Key: not null } now) plan = new() { Domain = now.Domain, From = now.From, Key = now.Key, Done = Enum.GetValues<EmailStep>() };
                plan.Started = true;
                plan.Done = plan.Done.With(say.Did, say.Again ?? []);
                if (say.Domain is { } domain && Domain(domain) is var name && name != plan.Domain)
                {
                    // A key is made for one domain, and so is an address
                    (plan.Domain, plan.From, plan.Key) = (name, null, null);
                    plan.Done = [.. plan.Done.Where(s => s is EmailStep.Account or EmailStep.Domain)];
                }

                if (say.Key is { } key) plan.Key = secrets.Lock(Key(key));
                if (say.From is { } from) plan.From = From(from, plan.Domain);
                await settings.Save(plan, cancel);
            }, cancel);
            return await View(db, settings, secrets, clock, cancel);
        });

        at.MapDelete("/draft", async (Db db, Settings settings, Secrets secrets, TimeProvider clock, CancellationToken cancel) =>
        {
            await settings.Save(new EmailPlan(), cancel);
            return await View(db, settings, secrets, clock, cancel);
        });

        at.MapPost("/test", async (SendTest test, Db db, Settings settings, Outbox outbox, CancellationToken cancel) =>
        {
            var to = Address(test.To);
            var plan = await settings.Get<EmailPlan>(cancel);
            if (plan.Started && (plan.Key is null || plan.From is null)) throw new Problem("draft", "Finish the steps above first.");
            if (!plan.Started && (await settings.Get<EmailAccount>(cancel)).Key is null) throw new Problem("email-off", "Email isn't set up on this server.");
            var letters = await Letters.For(db, cancel);
            await outbox.SendNow(outbox.Letter(PostKind.Test, null, to, letters.Test(), TimeSpan.FromMinutes(5)), cancel);
            return Results.NoContent();
        });

        // The test arrived, or the day is full and it has to be taken on trust
        at.MapPost("/on", async (Db db, Settings settings, Secrets secrets, Live live, Outbox outbox, TimeProvider clock, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                var plan = await settings.Get<EmailPlan>(cancel);
                if (plan is not { Key: not null, From: not null }) throw new Problem("draft", "Finish the steps above first.");
                await settings.Save(new EmailAccount { From = plan.From, Domain = plan.Domain, Key = plan.Key }, cancel);
                await settings.Save(new EmailPlan(), cancel);
                var day = await settings.Get<EmailDay>(cancel);
                await settings.Save(new EmailDay { Day = day.Day, Used = day.Used, Paid = day.Paid, Full = day.Full }, cancel);
            }, cancel);
            await live.Changed("notify", "health");
            outbox.Nudge();
            return await View(db, settings, secrets, clock, cancel);
        });

        at.MapPost("/again", async (Caller me, Db db, Settings settings, Secrets secrets, Live live, Outbox outbox, TimeProvider clock, CancellationToken cancel) =>
        {
            // The oldest one that waits finds out. With none, a test does
            if (!await outbox.Again(Way.Email, cancel) && (await settings.Get<EmailDay>(cancel)).On(clock.GetUtcNow()) is { Full: true } or { Trouble: not null })
            {
                var to = await db.People.Where(p => p.Id == me.Id).Select(p => p.Email).FirstOrDefaultAsync(cancel) ?? throw new Problem("email", "Add your own email first, so that movo has somebody to write to.");
                try { await outbox.SendNow(outbox.Letter(PostKind.Test, null, to, (await Letters.For(db, cancel)).Test(), TimeSpan.FromMinutes(5)), cancel); }
                catch (Problem) { /* The page shows why */ }
            }

            await live.Changed("notify", "health");
            db.ChangeTracker.Clear();
            return await View(db, settings, secrets, clock, cancel);
        });

        at.MapDelete("", async (Db db, Settings settings, Secrets secrets, Live live, TimeProvider clock, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                await settings.Save(new EmailWas { Account = await settings.Get<EmailAccount>(cancel), At = clock.GetUtcNow() }, cancel);
                await settings.Save(new EmailAccount(), cancel);
                await settings.Save(new EmailPlan(), cancel);
                await db.Set<Outgoing>().Where(o => o.Way == Way.Email && o.SentAt == null).ExecuteDeleteAsync(cancel);
            }, cancel);
            await live.Changed("notify", "health");
            return await View(db, settings, secrets, clock, cancel);
        });

        at.MapPost("/undo", async (Db db, Settings settings, Secrets secrets, Live live, TimeProvider clock, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                if ((await settings.Get<EmailWas>(cancel)).Account is not { } was) throw new Problem("late", "The key is gone by now. Set email up again.");
                await settings.Save(was, cancel);
                await settings.Save(new EmailWas(), cancel);
            }, cancel);
            await live.Changed("notify", "health");
            return await View(db, settings, secrets, clock, cancel);
        });

        at.MapGet("/letters", async (Db db, Settings settings, Films films, TimeProvider clock, CancellationToken cancel) =>
            await Letters.Samples(await db.People.AsNoTracking().Where(p => p.Role == Role.Owner).Select(p => p.Name).FirstOrDefaultAsync(cancel) ?? "home", (await settings.Get<ServerInfo>(cancel)).Address, films, clock, cancel));

        // The subject and to whom, so a wrong address can be found. What was in it stays between movo and the person
        at.MapGet("/sent", async (Db db, CancellationToken cancel) =>
            (await db.Set<Outgoing>().AsNoTracking().Where(o => o.Way == Way.Email).Where(o => o.SentAt != null || o.FailedAt != null).OrderByDescending(o => o.SentAt ?? o.FailedAt).Take(4).ToListAsync(cancel))
            .Select(o => new SentView(o.Id, o.Subject ?? "An email", o.To, o.SentAt ?? o.FailedAt ?? o.At, o.SentAt is not null ? SentState.Sent : o.FailedAt is not null ? SentState.Failed : SentState.Waiting, o.Why)).ToList());
    }

    static async Task<EmailView> View(Db db, Settings settings, Secrets secrets, TimeProvider clock, CancellationToken cancel)
    {
        var (account, plan) = (await settings.Get<EmailAccount>(cancel), await settings.Get<EmailPlan>(cancel));
        var now = clock.GetUtcNow();
        var day = (await settings.Get<EmailDay>(cancel)).On(now);
        var mail = db.Set<Outgoing>().Where(o => o.Way == Way.Email);
        string? Masked(string? key) => key is null ? null : NotifyModule.Mask(secrets.Open(key));
        var state = account.Key is null ? EmailState.Off : day.Full ? EmailState.Full : day.Refused ? EmailState.Refused : EmailState.Works;
        return new(state, account.From, account.Domain, Masked(account.Key), day.Used, day.Paid ? null : EmailDay.Most, EmailDay.Kept,
            await mail.CountAsync(o => o.SentAt == null && o.FailedAt == null, cancel), await mail.CountAsync(o => o.FailedAt != null, cancel), day.Trouble,
            state is EmailState.Full ? EmailDay.Midnight(now) : null, plan.Started ? new(plan.Done, plan.Domain, Masked(plan.Key), plan.From) : null,
            await db.Set<Missed>().Where(m => m.At > now.AddDays(-7)).Join(db.People, m => m.PersonId, p => p.Id, (_, p) => new PersonRef(p.Id, p.Name, p.Picture)).ToListAsync(cancel));
    }

    static string Domain(string typed)
    {
        var name = typed.Trim().TrimEnd('.').ToLowerInvariant();
        if (name.Length > 253 || !DomainShape().IsMatch(name)) throw new Problem("domain", "Only the name, such as movo.example.com. No https:// and no @.", "domain");
        return name == "resend.dev" || name.EndsWith(".resend.dev", StringComparison.Ordinal)
            ? throw new Problem("own-address", "resend.dev belongs to Resend and is for trying things out. It delivers to the address of your own Resend account and to nobody else. Add a domain you own.", "domain") : name;
    }

    static string Key(string typed) => typed.Trim() is var key && KeyShape().IsMatch(key) ? key : throw new Problem("key", "A key from Resend starts with re_. Copy it again.", "key");

    static string From(string typed, string? domain)
    {
        var left = typed.Trim();
        if (domain is null) throw new Problem("domain", "Add your domain first.", "domain");
        return LeftShape().IsMatch(left) ? $"{left}@{domain}" : throw new Problem("from", "Letters, numbers, dots and dashes only.", "from");
    }

    static string Address(string typed) => typed.Trim() is { Length: <= 254 } to && ToShape().IsMatch(to) ? to : throw new Problem("to", "This isn't an email address yet.", "to");

    [GeneratedRegex(@"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]\z")]
    private static partial Regex DomainShape();

    [GeneratedRegex(@"^re_[A-Za-z0-9_]{5,200}\z")]
    private static partial Regex KeyShape();

    [GeneratedRegex(@"^[A-Za-z0-9]([A-Za-z0-9._-]{0,62}[A-Za-z0-9])?\z")]
    private static partial Regex LeftShape();

    [GeneratedRegex(@"^[^\s@,;<>""()]+@([A-Za-z0-9-]+\.)+[A-Za-z]{2,}\z")]
    private static partial Regex ToShape();
}
