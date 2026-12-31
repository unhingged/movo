using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo;

/// <summary>movo's own key as it is stored, locked like every secret. It is in the database, so it goes along with an update, a new address and a backup.</summary>
public sealed class LastingKey
{
    public string? Locked { get; set; }
}

/// <summary>
/// Shows an app that this is the movo it knows, before the app sends a sign-in. The app keeps the public half from the day somebody signed in, sends a number nobody has seen before, and movo signs it.
/// RSA with SHA-256 and PKCS#1 v1.5, because the apps can check that with a few lines of their own. The key signs nothing else, and what it signs always begins with <see cref="Word"/>.
/// </summary>
public sealed class Proof(IServiceScopeFactory scopes, Secrets secrets, ILogger<Proof> log) : IHandle<DataRestored>, IDisposable
{
    public const string Word = "movo-who-1";
    const int Bits = 3072;

    readonly SemaphoreSlim one = new(1, 1);
    RSA? key;

    public static string Text(string address, string nonce) => $"{Word}\n{address}\n{nonce}";

    /// <summary>What an app keeps. Null while there is no key yet: the first one is made right after movo starts, and nobody who signs in waits for it.</summary>
    public async Task<ServerKey?> Half(CancellationToken cancel) => await Load(make: false, cancel) is { } mine ? Public(mine) : null;

    public async Task<string> Sign(string address, string nonce, CancellationToken cancel)
    {
        var mine = (await Load(make: true, cancel))!;
        // One at a time: a key isn't made for several at once, and strangers can only keep one processor busy with it
        lock (mine) return WebEncoders.Base64UrlEncode(mine.SignData(Encoding.UTF8.GetBytes(Text(address, nonce)), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));
    }

    public async Task<RSA?> Load(bool make, CancellationToken cancel)
    {
        if (Volatile.Read(ref key) is { } had) return had;
        await one.WaitAsync(cancel);
        try
        {
            if (key is not null) return key;
            await using var scope = scopes.CreateAsyncScope();
            var settings = scope.ServiceProvider.GetRequiredService<Settings>();
            if (await settings.Get<LastingKey>(cancel) is { Locked: { } locked } && Open(locked) is { } saved) { Volatile.Write(ref key, saved); return saved; }
            if (!make) return null;

            var fresh = RSA.Create(Bits);
            // Only what is saved may be used, or the next start is another movo
            await settings.Save(new LastingKey { Locked = secrets.Lock(Convert.ToBase64String(fresh.ExportPkcs8PrivateKey())) }, cancel);
            Volatile.Write(ref key, fresh);
            return fresh;
        }
        finally { one.Release(); }
    }

    RSA? Open(string locked)
    {
        var rsa = RSA.Create();
        try { rsa.ImportPkcs8PrivateKey(Convert.FromBase64String(secrets.Open(locked)), out _); return rsa; }
        catch (Exception e) when (e is CryptographicException or FormatException)
        {
            rsa.Dispose();
            log.LogWarning("movo's lasting key can't be opened, because the folder with its keys isn't the one it was locked with. movo makes a new one, and the apps ask people to sign in again");
            return null;
        }
    }

    static ServerKey Public(RSA rsa)
    {
        lock (rsa)
        {
            var p = rsa.ExportParameters(false);
            return new(WebEncoders.Base64UrlEncode(p.Modulus!), WebEncoders.Base64UrlEncode(p.Exponent!));
        }
    }

    /// <summary>A backup brings its own key. The old one isn't thrown away here: somebody may be signing with it.</summary>
    public Task Handle(DataRestored happened, CancellationToken cancel) { Volatile.Write(ref key, null); return Task.CompletedTask; }

    public void Dispose() { key?.Dispose(); one.Dispose(); }
}

/// <summary>Makes the key once, so that it is there before anybody signs in.</summary>
public sealed class ProofLoop(IServiceScopeFactory scopes, ILogger<ProofLoop> log, Proof proof) : Loop(scopes, log)
{
    bool there;
    protected override TimeSpan Every => there ? TimeSpan.FromDays(1) : TimeSpan.FromMinutes(1);
    public override async Task Once(IServiceProvider services, CancellationToken cancel) => there = await proof.Load(make: true, cancel) is not null;
}
