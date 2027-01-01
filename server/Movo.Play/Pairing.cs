using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// Signing in without typing a password on a TV. The TV shows a code, and somebody who is signed in on another device types it and says yes. The code only names the device that asks. What
/// opens movo is the ticket, which nobody but that device ever sees. Kept in memory for ten minutes.
/// </summary>
public sealed class Pairing(Tries tries, TimeProvider clock)
{
    /// <summary>Nothing that looks like something else, and no vowels, so it never spells a word.</summary>
    const string Letters = "2346789CDFGHJKMNPQRTVWXY";
    const int Long = 6, Room = 500;
    static readonly TimeSpan Life = TimeSpan.FromMinutes(10);

    sealed record Asking(string Ticket, string Code, string Name, ScreenKind Kind, DateTimeOffset Until, string? PersonId);

    readonly Lock one = new();
    readonly List<Asking> open = [];

    static Problem Wrong => new("code", "This code isn't right, or it's over. Type the one that is on the screen now.", "code");

    public PairStart Begin(PairForm form, HttpContext c)
    {
        lock (one)
        {
            tries.Take($"pairs {Tries.From(c)}", 20);
            open.RemoveAll(a => a.Until <= clock.GetUtcNow());
            if (open.Count >= Room) throw new Problem("wait", "Too many devices want to sign in now. Wait 10 minutes, then try again.", status: 429);
            string code;
            do code = RandomNumberGenerator.GetString(Letters, Long);
            while (open.Any(a => a.Code == code));
            var ticket = Ids.Secret();
            var asking = new Asking(Ids.Hash(ticket), code, Devices.Name(form.Kind, form.Name), form.Kind, clock.GetUtcNow() + Life, null);
            open.Add(asking);
            return new(ticket, code, asking.Until);
        }
    }

    /// <summary>Who asks with this code. A wrong one counts, a right one doesn't.</summary>
    public PairAsk Ask(string code, Caller me, HttpContext c)
    {
        lock (one)
        {
            var asking = Find(code, me, c);
            return new(asking.Name, asking.Kind);
        }
    }

    /// <summary>From here on the code is used up.</summary>
    public void Yes(string code, Caller me, HttpContext c)
    {
        lock (one)
        {
            var asking = Find(code, me, c);
            open[open.IndexOf(asking)] = asking with { PersonId = me.Id };
        }
    }

    /// <summary>Whose account it is, once and for one device.</summary>
    public async Task<PairView> Look(string ticket, Db db, Sessions sessions, Live live, CancellationToken cancel)
    {
        Asking? asking;
        lock (one)
        {
            var hash = Ids.Hash(ticket);
            asking = open.FirstOrDefault(a => a.Ticket == hash);
            if (asking is null || asking.Until <= clock.GetUtcNow()) return new(PairState.Late, null);
            if (asking.PersonId is null) return new(PairState.Waiting, null);
            open.Remove(asking);
        }

        if (!await db.People.AnyAsync(p => p.Id == asking.PersonId, cancel)) return new(PairState.Late, null);
        // The device waits for the answer, and it can't ask twice: so this one is brought to an end
        string token;
        try { token = await sessions.Start(asking.PersonId, Devices.Full(asking.Kind, asking.Name), CancellationToken.None); }
        catch
        {
            // It wasn't saved, so the yes still counts when the device asks again
            lock (one) open.Add(asking);
            throw;
        }

        await live.Changed("people", "me");
        return new(PairState.Yes, token);
    }

    public void Forget(string? personId = null)
    {
        lock (one) open.RemoveAll(a => personId is null || a.PersonId == personId);
    }

    Asking Find(string typed, Caller me, HttpContext c)
    {
        string[] whose = [$"types {me.Id}", $"types {Tries.From(c)}"];
        tries.Take(whose[0], 10);
        tries.Take(whose[1], 40);
        var code = Clean(typed);
        var asking = open.FirstOrDefault(a => a.Code == code && a.PersonId is null && a.Until > clock.GetUtcNow()) ?? throw Wrong;
        foreach (var w in whose) tries.GiveBack(w);
        return asking;
    }

    /// <summary>"4k7 m2p" is "4K7M2P". An 8 that was read as a B and a 2 that was read as a Z are taken for what they are.</summary>
    static string Clean(string typed) => typed.Length > 40 ? "" : new([.. typed.ToUpperInvariant().Where(char.IsAsciiLetterOrDigit).Select(l => l switch { 'B' => '8', 'Z' => '2', 'U' => 'V', _ => l })]);
}
