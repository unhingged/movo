using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Movo.Notify;

/// <summary>What a backup says about itself. Anybody who has the file can read this much.</summary>
public sealed record About(string Version, DateTimeOffset MadeAt, int People, int Titles);

/// <summary>A key locked with a password. Rounds and Salt say how the password is stretched.</summary>
public sealed record KeyLock(int Rounds, byte[] Salt, byte[] Key);

/// <summary>A key that opens backups. Lock is the same key locked with the owner's password, for a computer that doesn't have the key. Null when movo never heard the password.</summary>
public sealed record BackupKey(byte[] Key, KeyLock? Lock);

/// <summary>
/// The file format of a backup. The start of the file can be read by anybody: what it is about, and the key locked with the owner's password. The rest is encrypted.
/// <para>"MOVOBK02", the length of the start, the start as JSON, then blocks of 1 MB, each with AES-256-GCM. Every file gets a key of its own, made from the
/// server's key. The number of a block, whether it is the last, and the start of the file are all part of what is checked, so nothing can be changed, left out,
/// cut off or put in another order. The password goes through PBKDF2, so guessing it is slow.</para>
/// </summary>
public static class Vault
{
    public const int Rounds = 600_000;
    const int Block = 1024 * 1024, Tag = 16;
    public static readonly byte[] Magic = "MOVOBK02"u8.ToArray();

    /// <summary>File makes the key of this one file. Check says whether a key fits, before anything is read.</summary>
    public sealed record Start(About About, byte[] File, byte[] Check, KeyLock? Lock);

    static byte[] Stretch(string password, KeyLock box) => Rfc2898DeriveBytes.Pbkdf2(password.Normalize(NormalizationForm.FormC), box.Salt, box.Rounds, HashAlgorithmName.SHA256, 32);

    public static KeyLock Lock(byte[] key, string password)
    {
        var box = new KeyLock(Rounds, RandomNumberGenerator.GetBytes(16), new byte[key.Length + Tag]);
        // Each lock has a salt of its own, so the stretched password locks one thing in its life and the number that goes with it may stay the same
        using var aes = new AesGcm(Stretch(password, box), Tag);
        aes.Encrypt(new byte[12], key, box.Key.AsSpan(0, key.Length), box.Key.AsSpan(key.Length));
        return box;
    }

    /// <summary>Null when the password is wrong.</summary>
    public static byte[]? Unlock(KeyLock box, string password)
    {
        var key = new byte[box.Key.Length - Tag];
        using var aes = new AesGcm(Stretch(password, box), Tag);
        try { aes.Decrypt(new byte[12], box.Key.AsSpan(0, key.Length), box.Key.AsSpan(key.Length), key); }
        catch (AuthenticationTagMismatchException) { return null; }
        return key;
    }

    static byte[] Make(byte[] key, byte[] file, string what) => HKDF.DeriveKey(HashAlgorithmName.SHA256, key, 32, file, Encoding.ASCII.GetBytes($"movo backup {what}"));

    public static bool Fits(Start start, byte[] key) => CryptographicOperations.FixedTimeEquals(Make(key, start.File, "check"), start.Check);

    public static async Task Close(Stream from, Stream to, BackupKey key, About about, CancellationToken cancel)
    {
        var file = RandomNumberGenerator.GetBytes(32);
        var start = JsonSerializer.SerializeToUtf8Bytes(new Start(about, file, Make(key.Key, file, "check"), key.Lock), Json.Options);
        var head = new byte[Magic.Length + 4 + start.Length];
        Magic.CopyTo(head, 0);
        BinaryPrimitives.WriteInt32BigEndian(head.AsSpan(Magic.Length), start.Length);
        start.CopyTo(head, Magic.Length + 4);
        await to.WriteAsync(head, cancel);

        using var aes = new AesGcm(Make(key.Key, file, "data"), Tag);
        var (block, next, sealed_) = (new byte[Block], new byte[Block], new byte[Block + Tag]);
        var size = await from.ReadAtLeastAsync(block, Block, false, cancel);
        for (uint n = 0; ; n++)
        {
            var after = size < Block ? 0 : await from.ReadAtLeastAsync(next, Block, false, cancel);
            aes.Encrypt(Nonce(n, after == 0), block.AsSpan(0, size), sealed_.AsSpan(0, size), sealed_.AsSpan(size, Tag), head);
            await to.WriteAsync(sealed_.AsMemory(0, size + Tag), cancel);
            if (after == 0) return;
            (block, next, size) = (next, block, after);
        }
    }

    /// <summary>Only the start. Null when this isn't a backup.</summary>
    public static async Task<Start?> Peek(Stream from, CancellationToken cancel) => (await ReadStart(from, cancel))?.Start;

    static async Task<(Start Start, byte[] Head)?> ReadStart(Stream from, CancellationToken cancel)
    {
        var first = new byte[Magic.Length + 4];
        if (await from.ReadAtLeastAsync(first, first.Length, false, cancel) < first.Length || !first.AsSpan(0, Magic.Length).SequenceEqual(Magic)) return null;
        var size = BinaryPrimitives.ReadInt32BigEndian(first.AsSpan(Magic.Length));
        if (size is < 2 or > 4096) return null;
        var head = new byte[first.Length + size];
        first.CopyTo(head, 0);
        if (await from.ReadAtLeastAsync(head.AsMemory(first.Length), size, false, cancel) < size) return null;
        try
        {
            var start = JsonSerializer.Deserialize<Start>(head.AsSpan(first.Length), Json.Options);
            return start is { About: { Version.Length: > 0 and < 40, People: >= 0, Titles: >= 0 }, File.Length: 32, Check.Length: 32 }
                // A file from somewhere else must not keep this computer busy for an hour
                && start.Lock is null or { Rounds: >= 100_000 and <= 5_000_000, Salt.Length: >= 16 and <= 64, Key.Length: 32 + Tag } ? (start, head) : null;
        }
        catch (JsonException) { return null; }
    }

    /// <summary>Throws a <see cref="Problem"/> "damaged". Nothing it has written may be used before it returns.</summary>
    public static async Task Open(Stream from, Stream to, byte[] key, CancellationToken cancel)
    {
        if (await ReadStart(from, cancel) is not var (start, head) || !Fits(start, key)) throw Damaged();
        using var aes = new AesGcm(Make(key, start.File, "data"), Tag);
        var (sealed_, next, plain) = (new byte[Block + Tag], new byte[Block + Tag], new byte[Block]);
        var size = await from.ReadAtLeastAsync(sealed_, sealed_.Length, false, cancel);
        for (uint n = 0; ; n++)
        {
            var after = size < sealed_.Length ? 0 : await from.ReadAtLeastAsync(next, next.Length, false, cancel);
            if (size < Tag) throw Damaged();
            try { aes.Decrypt(Nonce(n, after == 0), sealed_.AsSpan(0, size - Tag), sealed_.AsSpan(size - Tag, Tag), plain.AsSpan(0, size - Tag), head); }
            catch (AuthenticationTagMismatchException) { throw Damaged(); }
            await to.WriteAsync(plain.AsMemory(0, size - Tag), cancel);
            if (after == 0) return;
            (sealed_, next, size) = (next, sealed_, after);
        }
    }

    static Problem Damaged() => new("damaged", "This backup is damaged. Part of it is missing or was changed. Use another one.");

    static byte[] Nonce(uint block, bool last)
    {
        var nonce = new byte[12];
        BinaryPrimitives.WriteUInt32BigEndian(nonce.AsSpan(7), block);
        nonce[11] = last ? (byte)1 : (byte)0;
        return nonce;
    }
}
