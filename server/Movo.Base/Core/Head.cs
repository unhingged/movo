using System.Buffers.Binary;
using System.Text;
using Microsoft.Win32.SafeHandles;

namespace Movo;

/// <summary>
/// Some endings say too little: .ts is recorded television and also TypeScript, and .iso is a copied film and also the disc of a program. There the size decides,
/// and then a few thousand bytes of the file.
/// </summary>
public static class Head
{
    /// <summary>No film and no episode is smaller than this, whatever it is called.</summary>
    public const long Least = 5_000_000;

    const int Sector = 2048, Bytes = 8192, InARow = 8;
    static readonly HashSet<string> Unclear = new(StringComparer.OrdinalIgnoreCase) { ".ts", ".mts", ".m2ts", ".iso" };
    static readonly HashSet<string> FilmFolders = new(StringComparer.OrdinalIgnoreCase) { "VIDEO_TS", "BDMV", "HVDVD_TS", "MPEGAV", "MPEG2" };

    /// <summary>What a film can be called at its end.</summary>
    public static readonly IReadOnlySet<string> Endings = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { ".mkv", ".mp4", ".m4v", ".avi", ".mov", ".wmv", ".ts", ".m2ts", ".mts", ".webm", ".mpg", ".mpeg", ".ogm", ".flv", ".iso", ".divx", ".vob", ".rmvb", ".asf" };

    public static bool IsUnclear(string name) => Unclear.Contains(Path.GetExtension(name));

    /// <summary>Whether a video is in it. Null when nobody can tell yet: a file that only holds zeros is still being written, or its disk is in trouble. Throws when it can't be read.</summary>
    /// <param name="name">What people see. The file itself can lie somewhere else under another name.</param>
    /// <param name="holes">Parts of it may be missing, as in a download, and zeros are in their place. Where movo meets such a hole, nobody can tell yet.</param>
    public static bool? IsVideo(string path, string name, long size, bool holes = false)
    {
        using var file = File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        if (Path.GetExtension(name).Equals(".iso", StringComparison.OrdinalIgnoreCase)) return !IsOtherDisc(file, holes);
        var start = Take(file, 0, Bytes);
        if (IsStream(start) || IsOtherVideo(start)) return true;
        // Some recorders write something of their own first, and a recording can begin with a disturbance
        var middle = Take(file, size / 2, Bytes);
        return IsStream(middle) ? true : start.All(b => b == 0) && middle.All(b => b == 0) || holes && (HasHole(start) || HasHole(middle)) ? null : false;
    }

    /// <summary>As many zeros in a row as a packet is long. No text has them.</summary>
    static bool HasHole(ReadOnlySpan<byte> b) => b.IndexOf(new byte[188]) >= 0;

    /// <summary>
    /// A transport stream is a row of packets of one length, and each begins with 0x47: every 188 bytes, 192 with the time in front (m2ts), or 204 with a checksum
    /// behind. Where the first one begins doesn't matter, because a recorder starts in the middle of one.
    /// </summary>
    static bool IsStream(ReadOnlySpan<byte> b)
    {
        // A text can have the same letter in the same place of every line. It never has these bytes, and a stream always does
        if (b.IndexOfAnyInRange((byte)0, (byte)8) < 0) return false;
        foreach (var packet in (ReadOnlySpan<int>)[188, 192, 204])
            for (var first = 0; first + packet * (InARow - 1) < b.Length; first++)
            {
                var n = 0;
                while (n < InARow && b[first + n * packet] == 0x47) n++;
                if (n == InARow) return true;
            }

        return false;
    }

    /// <summary>Matroska, MP4 or a program stream. Some programs call whatever they save .ts.</summary>
    static bool IsOtherVideo(ReadOnlySpan<byte> b) => b.StartsWith((ReadOnlySpan<byte>)[0x1A, 0x45, 0xDF, 0xA3]) || b.StartsWith((ReadOnlySpan<byte>)[0, 0, 1, 0xBA]) || b.Length > 8 && b[4..8].SequenceEqual("ftyp"u8);

    /// <summary>A disc with programs or data on it. Only when its list of files can be read and has no film, so a disc movo can't read counts as a film.</summary>
    static bool IsOtherDisc(SafeFileHandle file, bool holes)
    {
        var start = Take(file, 16 * Sector, 16 * Sector);
        if (start.Length < Sector || start[0] != 1 || !start.AsSpan(1, 5).SequenceEqual("CD001"u8)) return false;
        // Next to this list there can be a newer one (UDF), as on every DVD and Blu-ray. movo doesn't read that one
        for (var at = Sector; at + 4 <= start.Length; at += Sector) if (start.AsSpan(at + 1, 3).SequenceEqual("NSR"u8)) return false;

        var most = (int)Math.Min(BinaryPrimitives.ReadUInt32LittleEndian(start.AsSpan(166)), 1 << 16);
        var list = Take(file, (long)BinaryPrimitives.ReadUInt32LittleEndian(start.AsSpan(158)) * Sector, most);
        if (holes && list.Length < most) return false;
        var names = 0;
        for (var at = 0; at < list.Length;)
        {
            int length = list[at];
            // The rest of this sector is empty. When all of it is, a part of the list is missing
            if (holes && length == 0 && at % Sector == 0) return false;
            if (length == 0) { at = (at / Sector + 1) * Sector; continue; }
            if (length < 34 || at + length > list.Length || list[at + 32] > length - 33) return false;
            var name = Encoding.ASCII.GetString(list, at + 33, list[at + 32]).Split(';')[0];
            if (FilmFolders.Contains(name) || Endings.Contains(Path.GetExtension(name))) return false;
            names++;
            at += length;
        }

        // The first two stand for the disc itself
        return names > 2;
    }

    static byte[] Take(SafeFileHandle file, long at, int most)
    {
        var b = new byte[most];
        var n = 0;
        for (int more; n < most && (more = RandomAccess.Read(file, b.AsSpan(n), at + n)) > 0; n += more) { }
        return n == most ? b : b[..n];
    }
}
