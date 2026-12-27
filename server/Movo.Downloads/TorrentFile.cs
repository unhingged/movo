using System.Security.Cryptography;

namespace Movo.Downloads;

/// <summary>Reads just enough of a .torrent file to know which download it is.</summary>
public static class TorrentFile
{
    /// <summary>The hash qBittorrent lists a download under: SHA-1 of the info part, or the first 40 characters of its SHA-256 when the file is version 2 only.</summary>
    public static string Hash(ReadOnlySpan<byte> file)
    {
        try
        {
            if (file.IsEmpty || file[0] != 'd') throw Bad();
            var at = 1;
            while (file[at] != 'e')
            {
                var key = Text(file, ref at);
                var start = at;
                Skip(file, ref at, 0);
                if (!key.SequenceEqual("info"u8)) continue;

                var info = file[start..at];
                return Convert.ToHexStringLower(HasKey(info, "pieces"u8) ? SHA1.HashData(info) : SHA256.HashData(info))[..40];
            }
        }
        catch (Exception e) when (e is IndexOutOfRangeException or ArgumentOutOfRangeException or OverflowException) { }

        throw Bad();
    }

    /// <summary>How much all its files take. 0 when the file doesn't say it in a way movo reads.</summary>
    public static long Size(ReadOnlySpan<byte> file)
    {
        // Every file has one length, and in a torrent of one file it is the only one. The names of files stand behind a length too, so they never look like this
        var (total, at) = (0L, 0);
        while (file[at..].IndexOf("6:lengthi"u8) is >= 0 and var next)
        {
            at += next + 9;
            var length = 0L;
            for (; at < file.Length && file[at] is >= (byte)'0' and <= (byte)'9' && length < 1L << 50; at++) length = length * 10 + file[at] - '0';
            total += length;
        }

        // A file for both versions of the protocol lists everything twice
        return file.IndexOf("9:file tree"u8) >= 0 && file.IndexOf("6:pieces"u8) >= 0 ? total / 2 : total;
    }

    /// <summary>The same hash out of a magnet link: 40 hex characters, 32 characters of base 32, or a version 2 hash.</summary>
    public static string MagnetHash(string magnet)
    {
        // qBittorrent reads one address per line, so a line break would smuggle in a second one
        if (magnet.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase) && !magnet.Any(char.IsWhiteSpace))
        {
            var topics = magnet[8..].Split('&').Where(p => p.StartsWith("xt", StringComparison.OrdinalIgnoreCase) && p.Contains('=')).Select(p => Uri.UnescapeDataString(p[(p.IndexOf('=') + 1)..])).ToArray();
            foreach (var hash in topics.Where(t => t.StartsWith("urn:btih:", StringComparison.OrdinalIgnoreCase)).Select(t => t[9..]))
            {
                if (hash.Length == 40 && hash.All(char.IsAsciiHexDigit)) return hash.ToLowerInvariant();
                if (hash.Length == 32 && Base32(hash) is { } bytes) return Convert.ToHexStringLower(bytes);
            }

            if (topics.FirstOrDefault(t => t.StartsWith("urn:btmh:1220", StringComparison.OrdinalIgnoreCase)) is { Length: 77 } two && two[13..].All(char.IsAsciiHexDigit)) return two[13..53].ToLowerInvariant();
        }

        throw new Problem("not-a-torrent", "This isn't a magnet link movo can read.");
    }

    static byte[]? Base32(string text)
    {
        var (bytes, bits, held, at) = (new byte[20], 0, 0, 0);
        foreach (var c in text.ToUpperInvariant())
        {
            var value = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".IndexOf(c);
            if (value < 0) return null;
            held = (held << 5 | value) & 0xfff;
            if ((bits += 5) >= 8) bytes[at++] = (byte)(held >> (bits -= 8));
        }

        return bytes;
    }

    /// <summary>A torrent of one small file that is in nobody's list, to find out whether qBittorrent sees that file. Salt gives the same file another hash.</summary>
    public static byte[] Make(string name, byte[] content, string salt)
    {
        var made = new MemoryStream();
        void Put(string text) => made.Write(System.Text.Encoding.UTF8.GetBytes(text));
        void Say(string text) => Put($"{System.Text.Encoding.UTF8.GetByteCount(text)}:{text}");
        Put($"d4:infod6:lengthi{content.Length}e4:name");
        Say(name);
        Put("12:piece lengthi16384e6:pieces20:");
        made.Write(SHA1.HashData(content));
        Put("7:privatei1e6:source");
        Say(salt);
        Put("ee");
        return made.ToArray();
    }

    static Problem Bad() => new("not-a-torrent", "The file that came back isn't a torrent.");

    static bool HasKey(ReadOnlySpan<byte> dictionary, ReadOnlySpan<byte> wanted)
    {
        var at = 1;
        while (dictionary[at] != 'e')
        {
            if (Text(dictionary, ref at).SequenceEqual(wanted)) return true;
            Skip(dictionary, ref at, 0);
        }

        return false;
    }

    static ReadOnlySpan<byte> Text(ReadOnlySpan<byte> file, ref int at)
    {
        var length = 0;
        if (file[at] is < (byte)'0' or > (byte)'9') throw Bad();
        for (; file[at] != ':'; at++)
        {
            if (file[at] is < (byte)'0' or > (byte)'9') throw Bad();
            length = checked(length * 10 + file[at] - '0');
        }

        var text = file.Slice(at + 1, length);
        at += 1 + length;
        return text;
    }

    static void Skip(ReadOnlySpan<byte> file, ref int at, int depth)
    {
        if (depth > 64) throw Bad();
        switch (file[at])
        {
            case (byte)'i':
                while (file[at] != 'e') at++;
                at++;
                break;
            case (byte)'l' or (byte)'d':
                at++;
                while (file[at] != 'e') Skip(file, ref at, depth + 1);
                at++;
                break;
            default:
                Text(file, ref at);
                break;
        }
    }
}
