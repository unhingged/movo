using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace Movo;

/// <summary>Small settings, one record per subject: <c>await settings.Get&lt;Naming&gt;()</c> gives the saved one, or a new one with its defaults.</summary>
public sealed class Settings(Db db)
{
    public async Task<T> Get<T>(CancellationToken cancel = default) where T : class, new() =>
        await db.Settings.AsNoTracking().Where(s => s.Key == typeof(T).Name).Select(s => s.Json).FirstOrDefaultAsync(cancel) is { } json ? JsonSerializer.Deserialize<T>(json, Json.Options) ?? new T() : new T();

    public async Task Save<T>(T value, CancellationToken cancel = default) where T : class, new()
    {
        var key = typeof(T).Name;
        var row = await db.Settings.FindAsync([key], cancel);
        if (row is null)
        {
            // Two people may save it for the first time at the same moment. {} reads as the defaults, so nobody sees a half saved one, and the value goes in with whatever else waits in this Db
            await db.Database.ExecuteSqlAsync($"INSERT OR IGNORE INTO Settings (Key, Json) VALUES ({key}, {"{}"})", cancel);
            row = await db.Settings.FindAsync([key], cancel);
        }
        row!.Json = JsonSerializer.Serialize(value, Json.Options);
        // Also when somebody else wrote another value since this Db read the row
        db.Entry(row).Property(r => r.Json).IsModified = true;
        await db.SaveChangesAsync(cancel);
    }
}

/// <summary>Passwords and keys for other programs. They are stored locked, with a key that lies next to the database, and are never sent to a screen.</summary>
public sealed class Secrets(IDataProtectionProvider provider)
{
    readonly IDataProtector lockbox = provider.CreateProtector("movo.secrets");

    public string Lock(string secret) => lockbox.Protect(secret);
    public string Open(string locked) => lockbox.Unprotect(locked);

    /// <summary>What a screen may show in its place.</summary>
    public static string Mask(string secret) => secret.Length < 12 ? "••••••••" : $"••••••••{secret[^4..]}";
}

public sealed class ServerInfo
{
    public string Name { get; set; } = "movo";
    public bool SetupDone { get; set; }
    /// <summary>How people reach movo, for links in emails and invites. Null until somebody says it.</summary>
    public string? Address { get; set; }
}
