using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>/api/notify, for whoever runs movo: which ntfy, and what the messages may say.</summary>
public static partial class NtfySetup
{
    public static void Map(RouteGroupBuilder at)
    {
        // A message on a phone needs an address to open, also when nobody ever looked at the page about the server
        at.MapGet("", async (HttpContext c, IConfiguration config, Caller me, Db db, Settings settings, Secrets secrets, Ntfy ntfy, CancellationToken cancel) =>
        {
            await ServerPages.Learn(c, settings, config, cancel);
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        at.MapPut("/titles", async (ShowTitles show, Settings settings, Live live, Caller me, Db db, Secrets secrets, Ntfy ntfy, CancellationToken cancel) =>
        {
            await db.Change<NtfyServer>(s => s.ShowTitles = show.On, cancel);
            await live.Changed("notify");
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        // Through ntfy.sh there is nothing to connect, so it is on at once
        at.MapPut("/phones", async (SavePhones say, Settings settings, Caller me, Db db, Secrets secrets, Ntfy ntfy, Live live, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                var server = await settings.Get<NtfyServer>(cancel);
                if (say.On is { } on) (server.Public, server.PublicTrouble) = (on, null);
                server.PublicDone = server.PublicDone.With(say.Did, say.Again is { } once ? [once] : []);
                if (say.On is true) (await ntfy.Mine(db, me.Id, cancel)).PhoneOn = true;
                await settings.Save(server, cancel);
            }, cancel);
            await live.Changed("notify", "health");
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        at.MapPost("/phones/test", async (Caller me, Settings settings, Db db, Outbox outbox, Ntfy ntfy, CancellationToken cancel) =>
        {
            if (!(await settings.Get<NtfyServer>(cancel)).Public) throw new Problem("phone", "Switch it on first.");
            await ntfy.TopicFor(db, me.Id, cancel);
            await outbox.SendNow(outbox.New(Way.Phone, PostKind.Test, me.Id, "", outbox.Lock(Ntfy.Hello), TimeSpan.FromMinutes(5)), cancel);
            return Results.NoContent();
        });

        at.MapPut("/ntfy/draft", async (SaveNtfyDraft say, Settings settings, Caller me, Db db, Secrets secrets, Ntfy ntfy, CancellationToken cancel) =>
        {
            await db.Change<NtfyPlan>(plan =>
            {
                plan.Started = true;
                if (say.Key is { } key) plan.Key = secrets.Lock(Key(key));
                plan.Done = plan.Done.With(say.Did, say.Again is { } once ? [once] : []);
            }, cancel);
            await ntfy.TopicFor(db, me.Id, cancel);
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        at.MapPost("/ntfy/connect", async (ConnectNtfy to, Settings settings, Caller me, Db db, Secrets secrets, Ntfy ntfy, CancellationToken cancel) =>
        {
            var address = Ntfy.Tidy(to.Address) ?? throw new Problem("address", "It starts with http:// or https://, such as http://192.168.1.20:2586.", "address");
            var key = string.IsNullOrWhiteSpace(to.Key) ? (await settings.Get<NtfyPlan>(cancel)).Key : secrets.Lock(Key(to.Key));
            if (key is null) throw new Problem("key", "movo needs a key to write to your server. It starts with tk_.", "key");
            if (await ntfy.Look(address, cancel) is { } wrong) throw new Problem("address", wrong, "address");
            await db.Change<NtfyPlan>(plan =>
            {
                (plan.Started, plan.Address, plan.Key) = (true, address, key);
                plan.Done = [.. plan.Done.Append(NtfyStep.Run).Append(NtfyStep.Connect).Distinct()];
            }, cancel);
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        at.MapPost("/ntfy/test", async (Caller me, Settings settings, Db db, Outbox outbox, Ntfy ntfy, CancellationToken cancel) =>
        {
            if ((await settings.Get<NtfyPlan>(cancel)).Address is null && (await settings.Get<NtfyServer>(cancel)).Address is null) throw new Problem("address", "Connect movo to ntfy first.", "address");
            await ntfy.TopicFor(db, me.Id, cancel);
            await outbox.SendNow(outbox.New(Way.Phone, PostKind.Test, me.Id, "", outbox.Lock(Ntfy.Example), TimeSpan.FromMinutes(5)), cancel);
            return Results.NoContent();
        });

        // The test arrived, so from now on it is real
        at.MapPost("/ntfy/on", async (Caller me, Settings settings, Db db, Secrets secrets, Live live, Ntfy ntfy, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                var plan = await settings.Get<NtfyPlan>(cancel);
                if (plan.Address is null) throw new Problem("address", "Connect movo to ntfy first.", "address");
                var server = await settings.Get<NtfyServer>(cancel);
                (server.Address, server.Key, server.Trouble) = (plan.Address, plan.Key, null);
                var mine = await ntfy.Mine(db, me.Id, cancel);
                (mine.PhoneOn, mine.Own) = (true, true);
                await settings.Save(server, cancel);
                await settings.Save(new NtfyPlan(), cancel);
            }, cancel);
            await live.Changed("notify", "health");
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        at.MapPost("/ntfy/undo", async (Caller me, Db db, Settings settings, Secrets secrets, Ntfy ntfy, Live live, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                if ((await settings.Get<NtfyWas>(cancel)).Server is not { } was) throw new Problem("late", "It is gone by now. Connect it again.");
                var server = await settings.Get<NtfyServer>(cancel);
                (server.Address, server.Key) = (was.Address, was.Key);
                await settings.Save(server, cancel);
                await settings.Save(new NtfyWas(), cancel);
            }, cancel);
            await live.Changed("notify", "health");
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        at.MapDelete("/ntfy/draft", async (Caller me, Db db, Settings settings, Secrets secrets, Ntfy ntfy, CancellationToken cancel) =>
        {
            await settings.Save(new NtfyPlan(), cancel);
            return await View(me, db, settings, secrets, ntfy, cancel);
        });

        at.MapDelete("/ntfy", async (Caller me, Db db, Settings settings, Secrets secrets, Ntfy ntfy, Live live, TimeProvider clock, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                var server = await settings.Get<NtfyServer>(cancel);
                await settings.Save(new NtfyWas { Server = server, At = clock.GetUtcNow() }, cancel);
                await settings.Save(new NtfyServer { ShowTitles = server.ShowTitles, Public = server.Public, PublicDone = server.PublicDone, PublicTrouble = server.PublicTrouble }, cancel);
                await settings.Save(new NtfyPlan(), cancel);
                if (!server.Public) await db.Set<Outgoing>().Where(x => x.Way == Way.Phone && x.SentAt == null).ExecuteDeleteAsync(cancel);
            }, cancel);
            await live.Changed("notify", "health");
            return await View(me, db, settings, secrets, ntfy, cancel);
        });
    }

    static async Task<NtfyView> View(Caller me, Db db, Settings settings, Secrets secrets, Ntfy ntfy, CancellationToken cancel)
    {
        var (server, plan) = (await settings.Get<NtfyServer>(cancel), await settings.Get<NtfyPlan>(cancel));
        var everybody = !server.Public;
        var users = await db.Set<Reaches>().Where(r => r.PhoneOn && (r.Own || everybody)).Join(db.People, r => r.PersonId, p => p.Id, (_, p) => p.Name).OrderBy(n => n).ToListAsync(cancel);
        var topic = (await db.Set<Reaches>().AsNoTracking().FirstOrDefaultAsync(r => r.PersonId == me.Id, cancel))?.Topic is { } locked ? secrets.Open(locked) : null;
        string? Masked(string? key) => key is null ? null : NotifyModule.Mask(secrets.Open(key));
        return new(new(server.Public, ntfy.Public, server.PublicDone, topic, server.PublicTrouble), server.Address is not null, server.Address, Masked(server.Key), server.ShowTitles, users, server.Trouble, plan.Started ? new(plan.Done, plan.Address, Masked(plan.Key), topic) : null);
    }

    static string Key(string typed) => KeyShape().IsMatch(typed.Trim()) ? typed.Trim() : throw new Problem("key", "A key from ntfy starts with tk_ and has only letters and numbers after it.", "key");

    [GeneratedRegex("^tk_[A-Za-z0-9]{10,100}$")]
    private static partial Regex KeyShape();
}
