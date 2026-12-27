using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;

namespace Movo.People;

/// <summary>A link that chooses a new password, once, and the six digits that do the same. Only hashes are kept.</summary>
public sealed class PasswordReset
{
    public required string Id { get; init; }
    public required string SecretHash { get; init; }
    /// <summary>Null for the link somebody gets for typing the right code.</summary>
    public string? CodeHash { get; init; }
    /// <summary>Made by somebody who runs movo, or at its computer. A stranger can't make one, so its code may be typed without a name.</summary>
    public bool ByHand { get; init; }
    public required string PersonId { get; init; }
    public DateTimeOffset MadeAt { get; init; }
    public DateTimeOffset EndsAt { get; init; }
    public int Wrong { get; set; }
    public bool Used { get; set; }
}

/// <summary>Goes into the hash of every code. A million codes are quickly tried, but not by somebody who only has the database.</summary>
public sealed class CodeKey
{
    public string? Locked { get; set; }
}

public sealed record Made(string Link, string Code, DateTimeOffset EndsAt);

/// <summary>Makes them. A newer one ends the ones before it.</summary>
public sealed class Resets(Db db, Settings settings, Secrets secrets, TimeProvider clock)
{
    static readonly TimeSpan Life = TimeSpan.FromMinutes(30);

    public async Task<Made> Make(string personId, string at, bool byHand, CancellationToken cancel)
    {
        var (secret, code, now, all) = (Ids.Secret(), "", clock.GetUtcNow(), db.Set<PasswordReset>());
        await db.InTurn(async () =>
        {
            await all.Where(r => r.PersonId == personId).ExecuteUpdateAsync(r => r.SetProperty(x => x.Used, true), cancel);
            string hash;
            // A code may be typed without saying whose it is, so two people never have the same one
            do hash = await HashOf(code = RandomNumberGenerator.GetString("0123456789", 6), cancel);
            while (await all.AnyAsync(r => !r.Used && r.CodeHash == hash, cancel));
            db.Add(new PasswordReset { Id = Ids.New(), SecretHash = Ids.Hash(secret), CodeHash = hash, ByHand = byHand, PersonId = personId, MadeAt = now, EndsAt = now + Life });
            await db.SaveChangesAsync(cancel);
        }, cancel);
        return new(LinkTo(at, secret), code, now + Life);
    }

    /// <summary>The secret stands behind a #, so it never reaches a server's log on the way.</summary>
    public static string LinkTo(string at, string secret) => $"{at}/new-password#{secret}";

    public async Task<string> HashOf(string code, CancellationToken cancel)
    {
        var key = await settings.Get<CodeKey>(cancel);
        if (key.Locked is null) await settings.Save(key = new() { Locked = secrets.Lock(Ids.Secret()) }, cancel);
        return Ids.Hash($"{secrets.Open(key.Locked!)} {code}");
    }
}
