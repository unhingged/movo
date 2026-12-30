using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Http;
using Microsoft.Extensions.Options;
using Movo;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Notify;

namespace Staging;

/// <summary>What the Notify part adds to a world: the phones, the letters that went out, what happened on the server and its backups. Fill calls it last, when it is now.</summary>
public static partial class FillNotify
{
    /// <summary>What opens the backup that another computer made, in the use case setup-restore.</summary>
    public const string OwnersPassword = "nora's password";

    [GeneratedRegex("phone|android|tablet|ipad", RegexOptions.IgnoreCase)]
    private static partial Regex Phone();

    /// <summary>What goes wrong here may cost this part its data, and nobody else their stage. stage.sh log says it.</summary>
    public static async Task Run(World w)
    {
        try { await All(w); }
        catch (Exception e) { Console.WriteLine($"FillNotify: {e}"); }
        w.Clock.Set(w.State.Moment("now")!.Value);
    }

    static async Task All(World w)
    {
        var (s, all, now) = (w.State, w.Host.Services, w.State.Moment("now")!.Value);
        FromOutside(w);
        await Phones(w);
        await Letters(w, now);
        if (all.GetRequiredService<IUpdates>() is StandInUpdates { Newer: not null } updates)
            updates.Newer = updates.Newer with { News = ["Shows why a release was refused, not only that it was", "Starts faster with a large library", "Fixes a request that stayed at 100%"] };
        if (s["server"]?["found"] is JsonArray) await Moved(w);
        if (s["setup"].Is("done") && s["server"].Moment("backup") is { } last)
        {
            await Backups(w, last, now);
            await History(w, now);
        }
    }

    // ---------- From outside ----------

    /// <summary>The two addresses of the prototype lead to this movo. Only here: the stage puts itself in the place of the network, and movo knows nothing of it.</summary>
    static void FromOutside(World w) => w.Host.Services.GetRequiredService<IOptionsMonitor<HttpClientFactoryOptions>>().Get(Movo.Notify.Outside.Client).HttpMessageHandlerBuilderActions.Add(b => b.PrimaryHandler = new Internet(w));

    sealed class Internet(World w) : HttpMessageHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage ask, CancellationToken cancel) =>
            ask.RequestUri is { Scheme: "https", Host: "home.example.ts.net" or "movo.example.com" } at
                ? new(HttpStatusCode.OK) { Content = JsonContent.Create(await w.Ask(null, "GET", at.AbsolutePath["/api/".Length..])) }
                : throw new HttpRequestException(HttpRequestError.NameResolutionError, "The stage doesn't know this address.");
    }

    // ---------- Phones and letters ----------

    static async Task Phones(World w)
    {
        var (s, secrets) = (w.State, w.Host.Services.GetRequiredService<Secrets>());
        await w.Set<NtfyServer>(n => (n.Public, n.ShowTitles, n.PublicDone) = (s["push"].Is("on"), s["push"].Is("show"), s["push"].Is("tested") ? [NtfyStep.App, NtfyStep.Topic, NtfyStep.Test] : []));
        await w.Rows(db =>
        {
            foreach (var p in s.Each("people").Where(p => p["allow"] is null && p["devices"]!.AsArray().Any(d => Phone().IsMatch((string)d![0]!))))
                db.Add(new Reaches { PersonId = p.Text("id")!, PhoneOn = true, Topic = secrets.Lock(Ntfy.NewTopic()) });
        });
    }

    static async Task Letters(World w, DateTimeOffset now)
    {
        var (s, resend) = (w.State, w.Outside.Resend);
        if (s["mailSetup"] is JsonObject draft)
        {
            // Resend says Verified only after a while
            resend.Waits = () => w.Clock.GetUtcNow() < draft.Moment("dns");
            (string, EmailStep)[] steps = [("acc", EmailStep.Account), ("dom", EmailStep.Domain), ("dns", EmailStep.Records), ("key", EmailStep.Key), ("from", EmailStep.From)];
            await w.Set<EmailPlan>(p => p.Done = [.. steps.Where(x => draft["done"].Is(x.Item1)).Select(x => x.Item2)]);
        }

        if (s["mail"] is not JsonObject) return;
        var before = await w.Use<Settings, EmailDay>(x => x.Get<EmailDay>());
        var used = resend.UsedToday;
        resend.UsedToday = 0;
        await w.Set<EmailDay>(d => (d.Used, d.Full) = (0, false));
        // What movo wrote by itself while its past was made
        await w.Rows(db => db.Set<Outgoing>().Where(x => x.SentAt != null).ExecuteDelete());
        foreach (var o in s.Each("outbox").OrderBy(o => o.Number("at")))
        {
            w.Clock.Set(o.Moment("at")!.Value);
            await Send(w, o);
        }

        w.Clock.Set(now);
        (resend.Clock, resend.UsedToday) = (w.Clock, used);
        await w.Set<EmailDay>(d => (d.Day, d.Used, d.Full) = (before.Day, before.Used, before.Full));

        // What waits for midnight, because today's are used up
        foreach (var h in s.Each("held"))
        {
            var one = await Letter(w, h["to"]!.AsObject(), h.Text("kind")!, h.Text("subject")!, h["o"]!.AsObject());
            (one.NextAt, one.Why) = (now.UtcDateTime.Date.AddDays(1), EmailDay.IsFull.Why);
            await w.Rows(db => db.Add(one));
        }
    }

    static async Task Send(World w, JsonObject o)
    {
        var (all, to, name) = (w.Host.Services, o.Text("to")!, o.Text("name")!);
        var notify = all.GetRequiredService<INotify>();
        var home = w.State["server"].Text("url");
        switch (o.Text("kind"))
        {
            case "reset": await w.Ask(null, "POST", "/password/forgot", new { name }); break;
            case "invite": await notify.Write(new(LetterKind.Invite, to, name, $"{home}/join#{w.Secrets.GetValueOrDefault(o.Text("code")!)}", w.State.Each("people").First(p => p.Text("id") == o.Text("by")).Text("name"), w.Clock.GetUtcNow().AddDays(7))); break;
            case "changed":
                await notify.Write(new(LetterKind.PasswordChanged, to, name, $"{home}/forgot"));
                await w.Rounds.Now("Outbox");
                break;
            default:
                await all.GetRequiredService<Outbox>().SendNow(await Letter(w, new() { ["id"] = o.Text("who"), ["email"] = to }, o.Text("kind")!, o.Text("subject")!, o), default);
                break;
        }
    }

    /// <summary>A letter with news, as the parts of movo would have it written.</summary>
    static async Task<Outgoing> Letter(World w, JsonObject to, string kind, string subject, JsonObject o)
    {
        var all = w.Host.Services;
        var letters = await w.Use<Db, Letters>(db => Movo.Notify.Letters.For(db, default));
        var film = o.Text("title") is { } t ? await all.GetRequiredService<Films>().Of(Worlds.Title(t).MovoId, default) : null;
        var more = o.Text("say") ?? o.Text("device") ?? (o.Text("why") is { } why ? $"Nóra wrote: \"{why}\"" : o.Numbers("seasons") is { Length: > 0 } seasons ? $"Seasons {seasons[0]} and {seasons[^1]}" : null);
        var mail = letters.News(Enum.Parse<NewsKind>(kind, true), subject, kind == "ready" && film is not null ? $"/title/{film.Id}" : o.Text("req") is { } r ? $"/requests/{r}" : "/notes", film, more, w.Clock.GetUtcNow());
        return all.GetRequiredService<Outbox>().Letter(PostKind.News, to.Text("id"), to.Text("email")!, mail, TimeSpan.FromDays(3));
    }

    // ---------- Backups ----------

    /// <summary>Two backups of the prototype's household, for a server that starts anew. The first world makes them as home, and the stage opens only after that. Every world is a process of its own, so they lie in a file, and nobody makes them again: they are always home as it begins.</summary>
    sealed record Kept(byte[] Here, byte[] Elsewhere, string Key, JsonNode Lock);

    static Kept? kept;

    public static string Shared => Path.Combine(World.Sockets, "home-backups.json");
    static string Folder => Path.Combine(World.Data, "backups");
    static string Keys => Path.Combine(World.Data, "keys", "backups.json");

    static async Task Backups(World w, DateTimeOffset last, DateTimeOffset now)
    {
        var (all, backups) = (w.Host.Services, w.Host.Services.GetRequiredService<IBackups>());
        var secrets = all.GetRequiredService<Secrets>();
        Read();
        if (kept is null)
        {
            if (w.What != "home") throw new InvalidOperationException("The world home has to be filled before this one: its household is the one in the backups.");
            // The slow part of the owner's password is done once, for every world of this process
            await backups.OwnerSaid("nora", OwnersPassword);
            var own = JsonNode.Parse(File.ReadAllText(Keys))!.AsArray();
            var mine = await Bytes(w, now.AddDays(-1));
            // A computer that never saw these keys
            File.Delete(Keys);
            await backups.OwnerSaid("nora", OwnersPassword);
            all.GetRequiredService<IConfiguration>()["running"] = "0.2.0";
            var theirs = await Bytes(w, now.AddHours(-2));
            all.GetRequiredService<IConfiguration>()["running"] = null;
            await File.WriteAllTextAsync(Keys, own.ToJsonString());
            kept = new(mine, theirs, secrets.Open(own[^1]!["key"]!.GetValue<string>()), own[^1]!["lock"]!.DeepClone());
            var half = $"{Shared}.{Environment.ProcessId}";
            await File.WriteAllTextAsync(half, JsonSerializer.Serialize(kept));
            File.Move(half, Shared, true);
        }
        else await Know(secrets, JsonNode.Parse(File.ReadAllText(Keys))!.AsArray());

        foreach (var hours in new[] { 63, 39 })
        {
            w.Clock.Set(now.AddHours(-hours));
            await backups.Make("Every night");
        }
    }

    /// <summary>The key with the owner's password on it, so that other computers can open what is made here.</summary>
    static Task Know(Secrets secrets, JsonArray keys)
    {
        keys.Add(new JsonObject { ["key"] = secrets.Lock(kept!.Key), ["lock"] = kept.Lock.DeepClone() });
        Directory.CreateDirectory(Path.GetDirectoryName(Keys)!);
        return File.WriteAllTextAsync(Keys, keys.ToJsonString());
    }

    static async Task<byte[]> Bytes(World w, DateTimeOffset at)
    {
        string[] Files() => Directory.GetFiles(Folder, "*.movo");
        var before = Files();
        w.Clock.Set(at);
        await w.Host.Services.GetRequiredService<IBackups>().Make("");
        var made = Files().Except(before).Single();
        var bytes = await File.ReadAllBytesAsync(made);
        File.Delete(made);
        return bytes;
    }

    static void Read()
    {
        if (kept is null && File.Exists(Shared)) kept = JsonSerializer.Deserialize<Kept>(File.ReadAllText(Shared));
    }

    static async Task Moved(World w)
    {
        Read();
        if (kept is null) throw new InvalidOperationException("The world home has to be filled before this one: its backups are the ones to restore.");
        Directory.CreateDirectory(Folder);
        await File.WriteAllBytesAsync(Path.Combine(Folder, "movo-2026-12-27.movo"), kept.Elsewhere);
        await File.WriteAllBytesAsync(Path.Combine(Folder, "movo-2026-12-26.movo"), kept.Here);
        await Know(w.Host.Services.GetRequiredService<Secrets>(), []);
        if (w.Host.Services.GetRequiredService<IUpdates>() is StandInUpdates updates) updates.Newer = new("0.2.0", []);
    }

    /// <summary>The lines the prototype starts with. It makes them when somebody opens the page, so they aren't in its data.</summary>
    static Task History(World w, DateTimeOffset now) => w.Rows(db =>
    {
        db.Set<Happening>().ExecuteDelete();
        foreach (var (hours, title, text, problem) in new[]
        {
            (15, "Backup made", "The last seven are kept", false), (26, "Restarted after a power cut", "One download carried on where it stopped", false),
            (27, "Northlight didn't answer for 12 minutes", "movo tried again and it worked", true), (50, "Backup made", "The last seven are kept", false),
        }) db.Add(new Happening { Id = Ids.New(), At = now.AddHours(-hours), Title = title, Text = text, Problem = problem });
    });
}
