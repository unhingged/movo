using System.Buffers.Binary;
using System.Globalization;
using System.Text;
using static Movo.Play.Ebml;

namespace Movo.Play;

/// <summary>
/// Where a film can be cut without making its picture anew: at pictures that need none before them. Matroska and mp4 files carry a list of those, and movo reads only that list. Any other file has
/// to be read as a whole, which is only worth it for a small one.
/// </summary>
static class Keys
{
    const int Most = 96 << 20;
    /// <summary>A part as long as this would take too long to come. Then the picture is made anew.</summary>
    const double Longest = 24;

    /// <summary>In the file's own time. Null when there is no list, or one that is of no use.</summary>
    public static async Task<IReadOnlyList<double>?> Of(string path, Facts facts, Programs programs, CancellationToken cancel)
    {
        List<double>? all = null;
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16);
            all = facts.Form switch { "matroska" => Matroska(file), "mov" => Mp4(file, facts.Picture.Index), _ => null };
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or OverflowException or ArgumentException or IndexOutOfRangeException) { }

        if (all is not { Count: > 1 } && new FileInfo(path).Length < 3L << 30) all = await Whole(path, facts, programs, cancel);
        if (all is not { Count: > 0 }) return null;
        all = [.. all.Where(double.IsFinite).Distinct().Order()];
        // What is shown before the first of them can't be shown without it
        for (var i = 1; i < all.Count; i++)
            if (all[i] - all[i - 1] > Longest) return null;
        return facts.Length - (all[^1] - all[0]) > Longest ? null : all;
    }

    // ---------- Matroska ----------

    static List<double>? Matroska(FileStream file)
    {
        if (Element(file) is not { } head) return null;
        file.Position = head.End;
        if (Element(file) is not { Id: 0x18538067 } segment) return null;
        var (scale, video, cues, end) = (1_000_000d, -1L, -1L, segment.End < 0 ? file.Length : Math.Min(segment.End, file.Length));
        while (file.Position < end && Element(file) is { } e && e.Id != 0x1F43B675 && e.End >= 0 && e.End <= file.Length)
        {
            if (e.Id is 0x1C53BB6B) { cues = e.At; break; }
            if (e.Id is 0x114D9B74 or 0x1549A966 or 0x1654AE6B && e.End - e.Start < Most) Open(e.Id, Body(file, e), ref scale, ref video, ref cues, segment.Start);
            file.Position = e.End;
        }

        if (cues < 0 || cues >= file.Length) return null;
        file.Position = cues;
        if (Element(file) is not { Id: 0x1C53BB6B } index || index.End < 0 || index.End > file.Length || index.End - index.Start > Most) return null;
        if (video < 0) return null;
        var all = new List<double>();
        foreach (var (id, point) in Inside(Body(file, index)))
        {
            if (id != 0xBB) continue;
            var (time, mine) = (-1L, false);
            foreach (var (what, body) in Inside(point))
                if (what == 0xB3) time = Number(body.Span);
                else if (what == 0xB7) mine |= Inside(body).Any(p => p.Id == 0xF7 && Number(p.Body.Span) == video);
            if (mine && time >= 0) all.Add(time * scale / 1e9);
        }

        return all;
    }

    static void Open(uint id, byte[] body, ref double scale, ref long video, ref long cues, long from)
    {
        foreach (var (what, part) in Inside(body))
            if (id == 0x1549A966 && what == 0x2AD7B1) scale = Number(part.Span);
            else if (id == 0x1654AE6B && what == 0xAE && video < 0)
            {
                var (number, kind) = (-1L, 0L);
                foreach (var (name, value) in Inside(part))
                    if (name == 0xD7) number = Number(value.Span);
                    else if (name == 0x83) kind = Number(value.Span);
                if (kind == 1) video = number;
            }
            else if (id == 0x114D9B74 && what == 0x4DBB)
            {
                var (which, at) = (0L, -1L);
                foreach (var (name, value) in Inside(part))
                    if (name == 0x53AB) which = Number(value.Span);
                    else if (name == 0x53AC) at = Number(value.Span);
                if (which == 0x1C53BB6B && at >= 0) cues = from + at;
            }
    }

    // ---------- mp4 ----------

    static List<double>? Mp4(FileStream file, int which) => Movie(file) is { } moov ? Moov(moov, which) : null;

    /// <summary>What somebody called the tracks of an mp4, by their numbers. Older ffprobes don't say it, also the one in movo's image.</summary>
    public static IReadOnlyDictionary<uint, string> Names(string path)
    {
        var names = new Dictionary<uint, string>();
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            if (Movie(file) is { } moov)
                foreach (var (_, track) in Boxes.In(moov).Where(b => b.Name == "trak").Take(200))
                    if (Boxes.Find(track, "tkhd") is { Length: >= 24 } head && Boxes.Find(track, "udta", "name") is { Length: > 0 and <= 1000 } name && Encoding.UTF8.GetString(name.Span).Trim('\0', ' ') is { Length: > 0 } says)
                        names.TryAdd(BinaryPrimitives.ReadUInt32BigEndian(head.Span[(head.Span[0] == 1 ? 20 : 12)..]), says);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or OverflowException or ArgumentException or IndexOutOfRangeException) { }

        return names;
    }

    /// <summary>The part of an mp4 that says what is in it.</summary>
    static byte[]? Movie(FileStream file)
    {
        Span<byte> head = stackalloc byte[16];
        for (long at = 0; at + 8 <= file.Length;)
        {
            file.Position = at;
            var got = file.ReadAtLeast(head, 16, false);
            if (got < 8) return null;
            long size = BinaryPrimitives.ReadUInt32BigEndian(head);
            var taken = 8;
            if (size == 1 && got == 16) (size, taken) = (BinaryPrimitives.ReadInt64BigEndian(head[8..]), 16);
            if (size == 0) size = file.Length - at;
            if (size < taken) return null;
            if (head[4..8].SequenceEqual("moov"u8))
            {
                if (size > Most || at + size > file.Length) return null;
                var moov = new byte[size - taken];
                file.Position = at + taken;
                file.ReadExactly(moov);
                return moov;
            }

            at += size;
        }

        return null;
    }

    static List<double>? Moov(ReadOnlyMemory<byte> moov, int which)
    {
        var tracks = Boxes.In(moov).Where(b => b.Name == "trak").Select(b => b.Body).ToList();
        ReadOnlyMemory<byte>? Video(ReadOnlyMemory<byte> t) => Boxes.Find(t, "mdia", "hdlr") is { } h && h.Length >= 12 && h.Span[8..12].SequenceEqual("vide"u8) ? t : null;
        if ((which < tracks.Count ? Video(tracks[which]) : null) is not { } track)
        {
            if (tracks.Select(Video).FirstOrDefault(t => t is not null) is not { } other) return null;
            track = other;
        }

        if (Boxes.Find(moov, "mvhd") is not { } movie || Boxes.Find(track, "mdia", "mdhd") is not { } media || Boxes.Find(track, "mdia", "minf", "stbl") is not { } table || Boxes.Find(table, "stts") is not { } steps) return null;
        double Scale(ReadOnlyMemory<byte> h) => BinaryPrimitives.ReadUInt32BigEndian(h.Span[(h.Span[0] == 1 ? 20 : 12)..]);
        var (scale, shift) = (Scale(media), 0d);
        if (scale <= 0) return null;
        if (Boxes.Find(track, "edts", "elst") is { } edits)
        {
            var e = edits.Span;
            var wide = e[0] == 1;
            for (int i = 0, at = 8; i < BinaryPrimitives.ReadUInt32BigEndian(e[4..]) && at + (wide ? 20 : 12) <= e.Length; i++, at += wide ? 20 : 12)
            {
                var (lasts, begins) = wide ? (BinaryPrimitives.ReadInt64BigEndian(e[at..]), BinaryPrimitives.ReadInt64BigEndian(e[(at + 8)..])) : (BinaryPrimitives.ReadUInt32BigEndian(e[at..]), BinaryPrimitives.ReadInt32BigEndian(e[(at + 4)..]));
                if (begins >= 0) { shift -= begins / scale; break; }
                shift += lasts / Scale(movie);
            }
        }

        var late = Boxes.Find(table, "ctts");
        HashSet<uint>? sync = null;
        if (Boxes.Find(table, "stss") is { } marks)
        {
            sync = [];
            for (var i = 0; i < BinaryPrimitives.ReadUInt32BigEndian(marks.Span[4..]); i++) sync.Add(BinaryPrimitives.ReadUInt32BigEndian(marks.Span[(8 + i * 4)..]));
        }

        var all = new List<double>();
        uint sample = 1, lateLeft = 0;
        var (time, lateAt, lateBy) = (0L, 8, 0);
        for (var i = 0; i < BinaryPrimitives.ReadUInt32BigEndian(steps.Span[4..]); i++)
        {
            var (count, step) = (BinaryPrimitives.ReadUInt32BigEndian(steps.Span[(8 + i * 8)..]), BinaryPrimitives.ReadUInt32BigEndian(steps.Span[(12 + i * 8)..]));
            for (uint n = 0; n < count; n++, sample++, time += step)
            {
                if (late is { } l && lateLeft == 0 && lateAt + 8 <= l.Length) (lateLeft, lateBy, lateAt) = (BinaryPrimitives.ReadUInt32BigEndian(l.Span[lateAt..]), BinaryPrimitives.ReadInt32BigEndian(l.Span[(lateAt + 4)..]), lateAt + 8);
                if (lateLeft > 0) lateLeft--;
                if (sync?.Contains(sample) is not false) all.Add((time + lateBy) / scale + shift);
                if (sample > 20_000_000) return null;
            }
        }

        return all;
    }

    // ---------- Everything else ----------

    static async Task<List<double>?> Whole(string path, Facts facts, Programs programs, CancellationToken cancel)
    {
        using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        time.CancelAfter(TimeSpan.FromSeconds(20));
        await using var one = programs.Packets(path, facts.Form, facts.Picture.Index);
        try
        {
            var all = new List<double>();
            using var reader = new StreamReader(one.Out, Encoding.ASCII);
            while (await reader.ReadLineAsync(time.Token) is { } line)
                if (line.Split(',') is [var at, var marks, ..] && marks.StartsWith('K') && double.TryParse(at, NumberStyles.Float, CultureInfo.InvariantCulture, out var n)) all.Add(n);
            return await one.Ended(time.Token) == 0 ? all : null;
        }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { return null; }
    }
}
