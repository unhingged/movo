using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.People;

/// <summary>Where the setup guide stopped, so somebody can go on tomorrow, or on another computer.</summary>
public sealed class SetupGuide
{
    public string? At { get; set; }
    public string? Far { get; set; }
    public List<string> Skipped { get; set; } = [];
}

/// <summary>The code that makes somebody the owner from another computer. A new one after every start, only shown in movo's own window.</summary>
public sealed class FirstOwner(Window window, TimeProvider clock)
{
    readonly string code = RandomNumberGenerator.GetString("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 8);
    readonly Lock one = new();
    DateTimeOffset? shown;

    /// <summary>Again after ten minutes: by then it is far up in the log.</summary>
    public void Show()
    {
        lock (one)
        {
            if (shown > clock.GetUtcNow().AddMinutes(-10)) return;
            shown = clock.GetUtcNow();
            window.Say($"Somebody is setting up movo from another device. If that is you, type this code there: {code[..4]}-{code[4..]}");
        }
    }

    public bool Fits(string? typed) => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(code), Encoding.UTF8.GetBytes(string.Concat((typed ?? "").Where(char.IsLetterOrDigit)).ToUpperInvariant()));

    /// <summary>
    /// On the computer movo runs on, nobody has to prove anything. A program that passes on requests from outside also comes from this computer,
    /// so the address in the browser has to be local too, and nothing may say that it was passed on.
    /// </summary>
    public static bool IsHere(HttpContext c) =>
        c.Connection.RemoteIpAddress is { } from && IPAddress.IsLoopback(from) && Local(c.Request.Host.Host)
        && (c.Request.Headers.Origin.ToString() is not { Length: > 0 } origin || Uri.TryCreate(origin, UriKind.Absolute, out var u) && Local(u.Host))
        && !c.Request.Headers.Keys.Any(h => h.StartsWith("X-Forwarded", StringComparison.OrdinalIgnoreCase) || h.StartsWith("X-Original", StringComparison.OrdinalIgnoreCase) || h.Equals("Forwarded", StringComparison.OrdinalIgnoreCase) || h.Equals("X-Real-IP", StringComparison.OrdinalIgnoreCase) || h.Equals("Via", StringComparison.OrdinalIgnoreCase));

    static bool Local(string host) => host is "localhost" or "127.0.0.1";
}

public sealed class NewServer(Db db, FirstOwner first, Tries tries) : INewServer
{
    public async Task Check(HttpContext c, string? code, CancellationToken cancel = default)
    {
        if (await db.People.AnyAsync(cancel)) throw Taken();
        if (FirstOwner.IsHere(c)) return;
        if (string.IsNullOrWhiteSpace(code))
        {
            first.Show();
            throw new Problem("code", "Type the code that movo shows in its own window.", "code");
        }

        var from = $"code {Tries.From(c)}";
        tries.Take(from, 10);
        if (!first.Fits(code))
        {
            first.Show();
            throw new Problem("code", "This isn't the code in movo's window. Look for the newest one.", "code");
        }

        tries.GiveBack(from);
    }

    public static Problem Taken() => new("taken", "movo has an owner already. Sign in with that account, or ask for an invite.");
}

static class Setup
{
    public static void Map(RouteGroupBuilder api)
    {
        api.MapGet("", async (HttpContext c, Db db, Settings settings, FirstOwner first, CancellationToken cancel) =>
        {
            if (!await db.People.AnyAsync(cancel))
            {
                var here = FirstOwner.IsHere(c);
                if (!here) first.Show();
                return new SetupView(false, !here, null, null, [], here ? null : SigningIn.On);
            }

            var guide = Caller.Of(c.User)?.Role is Role.Owner ? await settings.Get<SetupGuide>(cancel) : new();
            return new SetupView(true, false, guide.At, guide.Far, guide.Skipped, null);
        }).AllowAnonymous();

        // For a page that needs the code more than once: it finds out here, before anything else is typed
        api.MapPost("/code", (SetupCodeForm form, HttpContext c, INewServer server, CancellationToken cancel) => server.Check(c, form.Code, cancel)).AllowAnonymous();

        api.MapPost("/owner", async (OwnerForm form, HttpContext c, INewServer free, Db db, Settings settings, Passwords passwords, Door door, Post post, Bus bus, TimeProvider clock, CancellationToken cancel) =>
        {
            await free.Check(c, form.Code, cancel);
            var owner = new Person { Id = Ids.New(), Name = Words.Name(form.Name), Email = Words.Email(form.Email), Role = Role.Owner, SkipsApproval = true, JoinedAt = clock.GetUtcNow(), PasswordHash = passwords.Hash(form.Password, form.Name, owner: true) };
            var server = ServerName(form.ServerName);
            // Two people may press at the same moment: the second one finds the first
            await db.InTurn(async () =>
            {
                if (await db.People.AnyAsync(cancel)) throw NewServer.Taken();
                owner.Picture = await db.FreePicture(null, cancel);
                db.People.Add(owner);
                await db.SaveChangesAsync(cancel);
                var info = await settings.Get<ServerInfo>(cancel);
                info.Name = server;
                await settings.Save(info, cancel);
            }, cancel);
            await bus.Say(new PersonJoined(owner.Id), cancel);
            post.OwnerSaid(owner.Id, form.Password);
            return await door.LetIn(c, owner, cancel);
        }).AllowAnonymous();

        api.MapPut("/name", async (ServerNameForm form, Settings settings, Live live, CancellationToken cancel) =>
        {
            var info = await settings.Get<ServerInfo>(cancel);
            info.Name = ServerName(form.Name);
            await settings.Save(info, cancel);
            await live.Changed("settings", "me");
        }).OwnerOnly();

        api.MapPut("/place", async (SetupPlace place, Settings settings, CancellationToken cancel) =>
            await settings.Save(new SetupGuide { At = Short(place.At), Far = Short(place.Far), Skipped = [.. place.Skipped.Select(Short).Distinct().Take(50)] }, cancel)).OwnerOnly();

        api.MapPost("/done", async (Settings settings, Live live, CancellationToken cancel) =>
        {
            var info = await settings.Get<ServerInfo>(cancel);
            info.SetupDone = true;
            await settings.Save(info, cancel);
            await live.Changed("settings", "me");
        }).OwnerOnly();
    }

    static string Short(string id) => id.Length <= 60 ? id : id[..60];

    static string ServerName(string typed) => typed.Trim() is { Length: > 0 and <= 40 } name && !name.Any(char.IsControl) ? name : throw new Problem("server", "Give it a name of 40 characters or less.", "serverName");
}
