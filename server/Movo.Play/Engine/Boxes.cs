using System.Buffers;
using System.Buffers.Binary;
using System.Runtime.InteropServices;
using System.Text;

namespace Movo.Play;

/// <summary>What comes out of ffmpeg: first the head (what kind of picture or sound it is), then one piece after the other. A piece is a moof and its mdat.</summary>
static class Boxes
{
    public static IEnumerable<(string Name, ReadOnlyMemory<byte> Body)> In(ReadOnlyMemory<byte> all)
    {
        for (var at = 0; at + 8 <= all.Length;)
        {
            var (size, taken) = ((long)BinaryPrimitives.ReadUInt32BigEndian(all.Span[at..]), 8);
            if (size == 1 && at + 16 <= all.Length) (size, taken) = (BinaryPrimitives.ReadInt64BigEndian(all.Span[(at + 8)..]), 16);
            if (size == 0) size = all.Length - at;
            if (size < taken || size > all.Length - at) yield break;
            yield return (Encoding.Latin1.GetString(all.Span.Slice(at + 4, 4)), all.Slice(at + taken, (int)size - taken));
            at += (int)size;
        }
    }

    public static ReadOnlyMemory<byte>? Find(ReadOnlyMemory<byte> all, params ReadOnlySpan<string> names)
    {
        foreach (var name in names)
        {
            ReadOnlyMemory<byte>? next = null;
            foreach (var (n, body) in In(all))
                if (n == name) { next = body; break; }
            if (next is null) return null;
            all = next.Value;
        }

        return all;
    }

    /// <summary>What comes next from ffmpeg, and how much of it is still to come. Null at the end.</summary>
    public static async Task<(string Name, int Size)?> Head(Stream from, CancellationToken cancel)
    {
        var head = new byte[8];
        if (await from.ReadAtLeastAsync(head, 8, false, cancel) < 8) return null;
        var size = BinaryPrimitives.ReadUInt32BigEndian(head);
        return size is >= 8 and < 1u << 30 ? (Encoding.Latin1.GetString(head, 4, 4), (int)size - 8) : throw new InvalidDataException("A box of an odd size.");
    }

    /// <summary>The box whose head was just read, together with that head.</summary>
    public static async Task<byte[]> Whole(Stream from, string name, int size, CancellationToken cancel)
    {
        var all = GC.AllocateUninitializedArray<byte>(size + 8);
        BinaryPrimitives.WriteInt32BigEndian(all, size + 8);
        Encoding.Latin1.GetBytes(name, all.AsSpan(4));
        await from.ReadExactlyAsync(all.AsMemory(8), cancel);
        return all;
    }

    /// <summary>Pictures go straight to the disk. Four seconds of a large film would fill a hundred megabytes.</summary>
    public static async Task Pass(Stream from, Stream? to, int size, CancellationToken cancel)
    {
        var some = ArrayPool<byte>.Shared.Rent(1 << 17);
        try
        {
            if (to is not null)
            {
                BinaryPrimitives.WriteInt32BigEndian(some, size + 8);
                "mdat"u8.CopyTo(some.AsSpan(4));
                await to.WriteAsync(some.AsMemory(0, 8), cancel);
            }

            while (size > 0)
            {
                var got = await from.ReadAsync(some.AsMemory(0, Math.Min(size, some.Length)), cancel);
                if (got == 0) throw new EndOfStreamException();
                if (to is not null) await to.WriteAsync(some.AsMemory(0, got), cancel);
                size -= got;
            }
        }
        finally { ArrayPool<byte>.Shared.Return(some); }
    }

    /// <summary>How many steps a second has in this head.</summary>
    public static uint Scale(ReadOnlyMemory<byte> head) => Find(head, "moov", "trak", "mdia", "mdhd") is { } h ? BinaryPrimitives.ReadUInt32BigEndian(h.Span[(h.Span[0] == 1 ? 20 : 12)..]) : throw new InvalidDataException("A head without a clock.");

    /// <summary>When a piece begins (in the order it is unpacked), how long it lasts, and how much later than that its first picture is shown.</summary>
    public static (long At, long Lasts, int Late) Times(byte[] moof)
    {
        if (Find(moof, "moof", "traf") is not { } track || Find(track, "tfdt") is not { } at || Find(track, "trun") is not { } run) throw new InvalidDataException("A piece without a time.");
        long usual = 0;
        if (Find(track, "tfhd") is { } h)
        {
            var marks = BinaryPrimitives.ReadUInt32BigEndian(h.Span) & 0xFFFFFF;
            var place = 8 + ((marks & 1) != 0 ? 8 : 0) + ((marks & 2) != 0 ? 4 : 0);
            if ((marks & 8) != 0) usual = BinaryPrimitives.ReadUInt32BigEndian(h.Span[place..]);
        }

        var r = run.Span;
        var (flags, count, from) = (BinaryPrimitives.ReadUInt32BigEndian(r) & 0xFFFFFF, BinaryPrimitives.ReadUInt32BigEndian(r[4..]), 8);
        from += ((flags & 1) != 0 ? 4 : 0) + ((flags & 4) != 0 ? 4 : 0);
        var (lasts, late) = (0L, 0);
        for (var i = 0; i < count; i++)
        {
            if ((flags & 0x100) != 0) { lasts += BinaryPrimitives.ReadUInt32BigEndian(r[from..]); from += 4; } else lasts += usual;
            if ((flags & 0x200) != 0) from += 4;
            if ((flags & 0x400) != 0) from += 4;
            if ((flags & 0x800) != 0) { if (i == 0) late = BinaryPrimitives.ReadInt32BigEndian(r[from..]); from += 4; }
        }

        return (at.Span[0] == 1 ? BinaryPrimitives.ReadInt64BigEndian(at.Span[4..]) : BinaryPrimitives.ReadUInt32BigEndian(at.Span[4..]), lasts, late);
    }

    /// <summary>
    /// One piece out of many small ones of sound. ffmpeg writes each frame as a piece of its own, so movo can cut at exactly the same frame every time, wherever it began to read.
    /// </summary>
    public static byte[] Join(IReadOnlyList<byte[]> frames, IReadOnlyList<uint> lasts, long at, uint number)
    {
        var (count, bytes) = (frames.Count, frames.Sum(f => f.Length));
        // moof(8) mfhd(16) traf(8) tfhd(16) tfdt(20) trun(20, and 8 for each frame)
        var run = 20 + 8 * count;
        var track = 8 + 16 + 20 + run;
        var moof = 8 + 16 + track;
        var all = new byte[moof + 8 + bytes];
        var place = 0;
        void Int(uint n) { BinaryPrimitives.WriteUInt32BigEndian(all.AsSpan(place), n); place += 4; }
        void Name(int size, ReadOnlySpan<byte> name) { Int((uint)size); name.CopyTo(all.AsSpan(place)); place += 4; }
        Name(moof, "moof"u8);
        Name(16, "mfhd"u8); Int(0); Int(number);
        Name(track, "traf"u8);
        // Places count from this moof on
        Name(16, "tfhd"u8); Int(0x020000); Int(1);
        Name(20, "tfdt"u8); Int(0x01000000); BinaryPrimitives.WriteInt64BigEndian(all.AsSpan(place), at); place += 8;
        Name(run, "trun"u8); Int(0x000301); Int((uint)count); Int((uint)moof + 8);
        for (var i = 0; i < count; i++) { Int(lasts[i]); Int((uint)frames[i].Length); }
        Name(8 + bytes, "mdat"u8);
        foreach (var f in frames) { f.CopyTo(all, place); place += f.Length; }
        return all;
    }

    /// <summary>The head of a film with both in it. The picture stays track 1, and the sound becomes track 2.</summary>
    public static byte[] Both(byte[] picture, byte[] sound)
    {
        List<byte> inside = [], tracks = [], more = [];
        foreach (var (name, body) in In(Find(picture, "moov")!.Value))
            if (name is "mvex") more.AddRange(body.Span); else inside.AddRange(Box(name, body.Span));
        foreach (var (name, body) in In(Find(sound, "moov")!.Value))
            if (name is "trak") tracks.AddRange(Box(name, Second(body, "tkhd").Span));
            else if (name is "mvex") more.AddRange(Second(body, "trex").Span);
        return [.. picture.AsSpan(0, (int)BinaryPrimitives.ReadUInt32BigEndian(picture)), .. Box("moov", [.. inside, .. tracks, .. Box("mvex", [.. more])])];

        // The number of the track is the first thing in one of them, and comes after two times in the other
        static ReadOnlyMemory<byte> Second(ReadOnlyMemory<byte> all, string where)
        {
            var copy = all.ToArray();
            foreach (var (name, body) in In(copy))
                if (name == where && MemoryMarshal.TryGetArray(body, out var a)) BinaryPrimitives.WriteUInt32BigEndian(a.AsSpan(name is "trex" ? 4 : a[0] == 1 ? 20 : 12), 2);
            return copy;
        }
    }

    static byte[] Box(string name, ReadOnlySpan<byte> body)
    {
        var all = new byte[body.Length + 8];
        BinaryPrimitives.WriteInt32BigEndian(all, all.Length);
        Encoding.Latin1.GetBytes(name, all.AsSpan(4));
        body.CopyTo(all.AsSpan(8));
        return all;
    }

    /// <summary>A part of a sound as movo writes it (see <see cref="Join"/>), for a film in which it is track 2.</summary>
    public static void Second(Span<byte> part, uint number)
    {
        if (!part.Slice(12, 4).SequenceEqual("mfhd"u8) || !part.Slice(36, 4).SequenceEqual("tfhd"u8)) throw new InvalidDataException("A part that movo didn't write.");
        BinaryPrimitives.WriteUInt32BigEndian(part[20..], number);
        BinaryPrimitives.WriteUInt32BigEndian(part[44..], 2);
    }

    /// <summary>Pieces are numbered through, wherever ffmpeg began.</summary>
    public static void Number(byte[] moof, uint number)
    {
        if (moof.AsSpan(12, 4).SequenceEqual("mfhd"u8)) BinaryPrimitives.WriteUInt32BigEndian(moof.AsSpan(20), number);
    }

    // ---------- What a playlist calls it ----------

    /// <summary>The name of the picture or the sound in the way RFC 6381 writes it, from the head. Null when movo doesn't know it.</summary>
    public static string? Called(ReadOnlyMemory<byte> head)
    {
        if (Find(head, "moov", "trak", "mdia", "minf", "stbl", "stsd") is not { } said || said.Length < 16) return null;
        var (name, body) = In(said[8..]).FirstOrDefault();
        if (name is null) return null;
        ReadOnlyMemory<byte>? More(string what, int skip) => body.Length > skip ? Find(body[skip..], what) : null;
        // A picture has 78 bytes about itself before its boxes, a sound 28
        switch (name)
        {
            case "avc1" or "avc3" when More("avcC", 78) is { } c: return $"{name}.{c.Span[1]:X2}{c.Span[2]:X2}{c.Span[3]:X2}";
            case "hvc1" or "hev1" or "dvh1" or "dvhe" when More("hvcC", 78) is { } c:
                if (name.StartsWith("dv", StringComparison.Ordinal) && (More("dvcC", 78) ?? More("dvvC", 78)) is { } v) return Vision(name, v.Span);
                var h = c.Span;
                var fits = BinaryPrimitives.ReadUInt32BigEndian(h[2..]);
                uint turned = 0;
                for (var i = 0; i < 32; i++) turned |= (fits >> i & 1) << (31 - i);
                var text = new StringBuilder(name).Append('.').Append((h[1] >> 6) switch { 1 => "A", 2 => "B", 3 => "C", _ => "" }).Append(h[1] & 31).Append('.').Append(turned.ToString("X")).Append('.').Append((h[1] & 32) != 0 ? 'H' : 'L').Append(h[12]);
                var last = 11;
                while (last > 5 && h[last] == 0) last--;
                for (var i = 6; i <= last; i++) text.Append('.').Append(h[i].ToString("X"));
                return text.ToString();
            case "av01" when More("av1C", 78) is { } c:
                var (a, b) = (c.Span[1], c.Span[2]);
                return $"av01.{a >> 5}.{a & 31:00}{((b & 128) != 0 ? 'H' : 'M')}.{((b & 64) != 0 ? (b & 32) != 0 ? 12 : 10 : 8):00}";
            case "vp09" when More("vpcC", 78) is { } c: return $"vp09.{c.Span[4]:00}.{c.Span[5]:00}.{c.Span[6] >> 4:00}";
            case "ac-3" or "ec-3" or "Opus" or "fLaC": return name;
            case "mp4a": return More("esds", 28) is { } e ? Aac(e.Span) : "mp4a.40.2";
            default: return null;
        }
    }

    /// <summary>Dolby Vision as a playlist names it, from its own box: dvh1.08.06.</summary>
    public static string Vision(string name, ReadOnlySpan<byte> box) => $"{name}.{box[2] >> 1:00}.{(box[2] & 1) << 5 | box[3] >> 3:00}";

    static string Aac(ReadOnlySpan<byte> esds)
    {
        // Tag 4 says what it is, tag 5 which kind of AAC
        var four = esds.IndexOf((byte)4);
        for (var i = four; four >= 0 && i < esds.Length - 2; i++)
            if (esds[i] == 4)
            {
                var at = i + 1;
                while (at < esds.Length && (esds[at] & 128) != 0) at++;
                if (at + 1 >= esds.Length) break;
                var kind = esds[at + 1];
                if (kind is 0x69 or 0x6B) return "mp4a.40.34";
                if (kind != 0x40) continue;
                for (var j = at + 14; j < esds.Length - 2; j++)
                    if (esds[j] == 5)
                    {
                        while (++j < esds.Length && (esds[j] & 128) != 0) { }
                        if (j + 1 < esds.Length) return $"mp4a.40.{Math.Max(2, esds[j + 1] >> 3)}";
                    }

                return "mp4a.40.2";
            }

        return "mp4a.40.2";
    }
}
