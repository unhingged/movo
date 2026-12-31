namespace Movo.Play;

/// <summary>Matroska files are made of elements in elements, each with an id and a size.</summary>
static class Ebml
{
    public static byte[] Body(FileStream file, (uint Id, long At, long Start, long End) e)
    {
        var body = new byte[e.End - e.Start];
        file.Position = e.Start;
        file.ReadExactly(body);
        return body;
    }

    /// <summary>End is -1 when the size isn't said.</summary>
    public static (uint Id, long At, long Start, long End)? Element(Stream file)
    {
        var at = file.Position;
        Span<byte> head = stackalloc byte[12];
        var got = file.ReadAtLeast(head, 12, false);
        if (Head(head[..got]) is not var (id, size, taken)) return null;
        file.Position = at + taken;
        return (id, at, at + taken, size < 0 ? -1 : at + taken + size);
    }

    public static (uint Id, long Size, int Taken)? Head(ReadOnlySpan<byte> from)
    {
        if (from.Length < 2 || from[0] == 0) return null;
        var n = byte.LeadingZeroCount(from[0]) + 1;
        if (n > 4 || from.Length < n + 1 || from[n] == 0) return null;
        uint id = 0;
        foreach (var b in from[..n]) id = id << 8 | b;
        var m = byte.LeadingZeroCount(from[n]) + 1;
        if (from.Length < n + m) return null;
        long size = from[n] & (0xFF >> m);
        var open = size == 0xFF >> m;
        for (var i = 1; i < m; i++) (size, open) = (size << 8 | from[n + i], open && from[n + i] == 0xFF);
        return (id, open ? -1 : size, n + m);
    }

    public static IEnumerable<(uint Id, ReadOnlyMemory<byte> Body)> Inside(ReadOnlyMemory<byte> body)
    {
        for (var at = 0; at < body.Length;)
        {
            if (Head(body.Span[at..]) is not var (id, size, taken) || size < 0 || size > body.Length - at - taken) yield break;
            yield return (id, body.Slice(at + taken, (int)size));
            at += taken + (int)size;
        }
    }

    /// <summary>What stands before a body: the id, and the size in its longest form.</summary>
    public static byte[] Named(uint id, long size)
    {
        List<byte> all = [];
        for (var shift = 24; shift >= 0; shift -= 8)
            if (id >> shift is > 0 and var rest) all.Add((byte)rest);
        all.Add(1);
        for (var shift = 48; shift >= 0; shift -= 8) all.Add((byte)(size >> shift));
        return [.. all];
    }

    public static long Number(ReadOnlySpan<byte> body)
    {
        long n = 0;
        foreach (var b in body[..Math.Min(8, body.Length)]) n = n << 8 | b;
        return n;
    }
}
