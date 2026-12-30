using System.Buffers.Binary;
using System.Text;

namespace Movo.Downloads;

/// <summary>What a file says about itself. Null and empty mean that it doesn't say. Cut: the file ends before it should.</summary>
public sealed record MediaFacts(double? Minutes, int? Width, int? Height, IReadOnlyList<string> Sound, IReadOnlyList<string> Subtitles, bool Cut);

/// <summary>
/// Reads the length, the picture and the languages out of Matroska (mkv, webm) and MP4 (mp4, m4v, mov) files, without another program.
/// It only reads the part that describes the tracks, never the film, and gives null for any other kind of file.
/// </summary>
public static class Media
{
    const int Most = 32 << 20;

    public static MediaFacts? Read(string path)
    {
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16);
            var start = new byte[12];
            if (file.ReadAtLeast(start, 12, false) < 12) return null;
            file.Position = 0;
            if (BinaryPrimitives.ReadUInt32BigEndian(start) == 0x1A45DFA3) return Matroska(file);
            return Encoding.ASCII.GetString(start, 4, 4) is "ftyp" or "moov" or "mdat" or "free" or "skip" or "wide" ? Mp4(file) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or IndexOutOfRangeException or OverflowException) { return null; }
    }

    // ---------- Matroska: elements in elements, each with an id and a size ----------

    static MediaFacts? Matroska(FileStream file)
    {
        var (minutes, width, height, cut, found) = ((double?)null, (int?)null, (int?)null, false, false);
        List<string> sound = [], subtitles = [];
        if (Element(file) is not { } head) return null;
        file.Position = head.End;
        if (Element(file) is not { Id: 0x18538067 } segment) return null;
        var end = segment.End < 0 ? file.Length : segment.End;
        if (end > file.Length) (cut, end) = (true, file.Length);

        var (tracksAt, jumped) = (-1L, false);
        while (file.Position < end && Element(file) is { } e)
        {
            // The film itself begins here. The tracks normally come first; when they don't, an index in front says where they are. A bad one could send movo round and round
            if (e.Id == 0x1F43B675 && (found || jumped || tracksAt < 0)) break;
            if (e.Id == 0x1F43B675) { (file.Position, jumped) = (tracksAt, true); continue; }
            if (e.End < 0) break;
            if (e.Id is 0x1549A966 or 0x1654AE6B or 0x114D9B74 && e.End - e.Start < Most && e.End <= file.Length)
            {
                var body = new byte[e.End - e.Start];
                file.ReadExactly(body);
                switch (e.Id)
                {
                    case 0x1549A966:
                        double? length = null;
                        var scale = 1_000_000d;
                        foreach (var (id, part) in Inside(body))
                            if (id == 0x2AD7B1) scale = Number(part.Span);
                            else if (id == 0x4489) length = part.Length == 4 ? BinaryPrimitives.ReadSingleBigEndian(part.Span) : part.Length == 8 ? BinaryPrimitives.ReadDoubleBigEndian(part.Span) : null;
                        if (length is > 0 && double.IsFinite(length.Value)) minutes = length * scale / 60e9;
                        break;
                    case 0x114D9B74:
                        foreach (var (_, seek) in Inside(body))
                        {
                            var parts = Inside(seek).ToArray();
                            if (parts.Any(p => p.Id == 0x53AB && Number(p.Body.Span) == 0x1654AE6B) && parts.FirstOrDefault(p => p.Id == 0x53AC) is { Id: not 0 } at) tracksAt = segment.Start + Number(at.Body.Span);
                        }

                        break;
                    default:
                        found = true;
                        foreach (var (id, track) in Inside(body))
                            if (id == 0xAE) Track(track);
                        break;
                }
            }

            if (e.End > file.Length) break;
            file.Position = e.End;
        }

        return found ? new(minutes, width, height, [.. sound.Distinct()], [.. subtitles.Distinct()], cut) : new(minutes, null, null, [], [], cut);

        void Track(ReadOnlyMemory<byte> track)
        {
            var (kind, language, comment) = (0L, (string?)null, false);
            foreach (var (id, part) in Inside(track))
                switch (id)
                {
                    case 0x83: kind = Number(part.Span); break;
                    case 0x22B59C: language ??= Encoding.ASCII.GetString(part.Span); break;
                    case 0x22B59D: language = Encoding.ASCII.GetString(part.Span); break;
                    case 0x55AC: comment = Number(part.Span) == 1; break;
                    case 0x536E: comment |= Encoding.UTF8.GetString(part.Span).Contains("comment", StringComparison.OrdinalIgnoreCase); break;
                    case 0xE0:
                        foreach (var (what, value) in Inside(part))
                            if (what == 0xB0) width ??= (int)Number(value.Span);
                            else if (what == 0xBA) height ??= (int)Number(value.Span);
                        break;
                }

            if (!comment && Languages.OfCode(language) is { } name) (kind == 2 ? sound : kind == 17 ? subtitles : []).Add(name);
        }
    }

    /// <summary>End is -1 when the size isn't known, as in a live recording.</summary>
    internal static (uint Id, long Start, long End)? Element(Stream file)
    {
        var first = file.ReadByte();
        if (first <= 0) return null;
        var more = byte.LeadingZeroCount((byte)first);
        if (more > 3) return null;
        var id = (uint)first;
        for (; more > 0; more--) id = id << 8 | (uint)Next();
        var size = Next();
        if (size == 0) return null;
        var extra = byte.LeadingZeroCount((byte)size);
        long value = size & (0x7F >> extra), unknown = 0x7F >> extra;
        for (var i = 0; i < extra; i++) (value, unknown) = (value << 8 | (long)Next(), unknown << 8 | 0xFF);
        return (id, file.Position, value == unknown ? -1 : checked(file.Position + value));

        int Next() => file.ReadByte() is >= 0 and var b ? b : throw new EndOfStreamException();
    }

    internal static IEnumerable<(uint Id, ReadOnlyMemory<byte> Body)> Inside(ReadOnlyMemory<byte> body)
    {
        using var stream = new MemoryStream(body.ToArray());
        while (stream.Position < stream.Length)
        {
            if (Element(stream) is not { End: >= 0 } e || e.End > stream.Length) yield break;
            yield return (e.Id, body[(int)e.Start..(int)e.End]);
            stream.Position = e.End;
        }
    }

    internal static long Number(ReadOnlySpan<byte> bytes)
    {
        var n = 0L;
        foreach (var b in bytes[..Math.Min(8, bytes.Length)]) n = n << 8 | b;
        return n;
    }

    // ---------- MP4: boxes in boxes, each with a size and four letters ----------

    static MediaFacts? Mp4(FileStream file)
    {
        var cut = false;
        var head = new byte[16];
        while (file.Position + 8 <= file.Length)
        {
            var at = file.Position;
            file.ReadExactly(head, 0, 8);
            long size = BinaryPrimitives.ReadUInt32BigEndian(head);
            if (size == 1) { file.ReadExactly(head, 8, 8); size = BinaryPrimitives.ReadInt64BigEndian(head.AsSpan(8)); }
            else if (size == 0) size = file.Length - at;
            if (size < 8) return null;
            if (at + size > file.Length) { cut = true; break; }
            if (Encoding.ASCII.GetString(head, 4, 4) == "moov" && size < Most)
            {
                var body = new byte[at + size - file.Position];
                file.ReadExactly(body);
                return Movie(body);
            }

            file.Position = at + size;
        }

        return new(null, null, null, [], [], cut);
    }

    static MediaFacts Movie(ReadOnlyMemory<byte> moov)
    {
        var (minutes, width, height) = ((double?)null, (int?)null, (int?)null);
        List<string> sound = [], subtitles = [];
        foreach (var (kind, box) in Boxes(moov))
            if (kind == "mvhd")
            {
                var b = box.Span;
                var (scale, length) = b[0] == 1 ? (BinaryPrimitives.ReadUInt32BigEndian(b[20..]), (double)BinaryPrimitives.ReadUInt64BigEndian(b[24..])) : (BinaryPrimitives.ReadUInt32BigEndian(b[12..]), BinaryPrimitives.ReadUInt32BigEndian(b[16..]));
                if (scale > 0 && length > 0) minutes = length / scale / 60;
            }
            else if (kind == "trak")
            {
                var parts = Boxes(box).ToDictionaryFirst();
                if (!parts.TryGetValue("mdia", out var media)) continue;
                var inside = Boxes(media).ToDictionaryFirst();
                if (!inside.TryGetValue("hdlr", out var handler) || handler.Length < 12) continue;
                var what = Encoding.ASCII.GetString(handler.Span.Slice(8, 4));
                if (what == "vide" && parts.TryGetValue("tkhd", out var shape) && shape.Length >= 84)
                    (width, height) = (width ?? (int)(BinaryPrimitives.ReadUInt32BigEndian(shape.Span[^8..]) >> 16), height ?? (int)(BinaryPrimitives.ReadUInt32BigEndian(shape.Span[^4..]) >> 16));
                if (inside.TryGetValue("mdhd", out var about) && Languages.OfCode(Packed(about.Span)) is { } name) (what == "soun" ? sound : what is "sbtl" or "text" or "subt" ? subtitles : []).Add(name);
            }

        return new(minutes, width, height, [.. sound.Distinct()], [.. subtitles.Distinct()], false);
    }

    /// <summary>Three letters of five bits each.</summary>
    static string Packed(ReadOnlySpan<byte> mdhd)
    {
        var bits = BinaryPrimitives.ReadUInt16BigEndian(mdhd[(mdhd[0] == 1 ? 32 : 20)..]);
        return new([(char)((bits >> 10 & 31) + 96), (char)((bits >> 5 & 31) + 96), (char)((bits & 31) + 96)]);
    }

    static IEnumerable<(string Kind, ReadOnlyMemory<byte> Body)> Boxes(ReadOnlyMemory<byte> body)
    {
        for (var at = 0; at + 8 <= body.Length;)
        {
            var size = BinaryPrimitives.ReadUInt32BigEndian(body.Span[at..]);
            if (size < 8 || size > body.Length - at) yield break;
            yield return (Encoding.ASCII.GetString(body.Span.Slice(at + 4, 4)), body.Slice(at + 8, (int)size - 8));
            at += (int)size;
        }
    }

    static Dictionary<string, ReadOnlyMemory<byte>> ToDictionaryFirst(this IEnumerable<(string Kind, ReadOnlyMemory<byte> Body)> boxes)
    {
        var all = new Dictionary<string, ReadOnlyMemory<byte>>();
        foreach (var (kind, body) in boxes) all.TryAdd(kind, body);
        return all;
    }
}

/// <summary>Languages as files write them, in two or three letters, and the names movo uses.</summary>
public static class Languages
{
    static readonly string[][] Rows = [.. """
        English en eng
        Hungarian hu hun
        German de ger deu
        French fr fre fra
        Spanish es spa
        Italian it ita
        Portuguese pt por
        Polish pl pol
        Czech cs cze ces
        Slovak sk slo slk
        Romanian ro rum ron
        Dutch nl dut nld
        Danish da dan
        Swedish sv swe
        Norwegian no nor nob nno nb nn
        Finnish fi fin
        Russian ru rus
        Ukrainian uk ukr
        Turkish tr tur
        Greek el gre ell
        Hebrew he heb
        Arabic ar ara
        Hindi hi hin
        Tamil ta tam
        Telugu te tel
        Japanese ja jpn
        Korean ko kor
        Chinese zh chi zho cmn yue cn
        Thai th tha
        Vietnamese vi vie
        Serbian sr srp
        Croatian hr hrv
        Slovenian sl slv
        Bulgarian bg bul
        """.Split('\n').Select(l => l.Split(' ', StringSplitOptions.RemoveEmptyEntries))];

    static readonly Dictionary<string, string> Codes = Rows.SelectMany(r => r[1..].Select(c => (c, r[0]))).ToDictionary(x => x.c, x => x.Item2, StringComparer.OrdinalIgnoreCase);
    static readonly Dictionary<string, string> Short = Rows.ToDictionary(r => r[0], r => r[1], StringComparer.OrdinalIgnoreCase);

    /// <summary>"hu", "hun" and "hu-HU" give Hungarian. Null for "und", which means that nobody said.</summary>
    public static string? OfCode(string? code) => code is null ? null : Codes.GetValueOrDefault(code.TrimEnd('\0').Split('-')[0]);

    /// <summary>The two letters Jellyfin reads in the name of a subtitle file.</summary>
    public static string? Code(string name) => Short.GetValueOrDefault(name);

    /// <summary>The language a word in a file name stands for: a name or a code.</summary>
    public static string? OfWord(string word) => Short.ContainsKey(word) ? Rows.First(r => r[0].Equals(word, StringComparison.OrdinalIgnoreCase))[0] : OfCode(word);
}

/// <summary>Tells the other modules how long a video runs.</summary>
public sealed class Lengths : ILengths
{
    public int? Minutes(string path) => Media.Read(path)?.Minutes is { } m and >= 1 ? (int)Math.Round(m) : null;
}
