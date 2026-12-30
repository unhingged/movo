using System.Buffers.Binary;
using System.Text;

namespace Movo.Fakes;

/// <summary>Files that look like films from the outside: a true Matroska or MP4 head with length, picture and languages, and nothing to watch.</summary>
public static class FakeFilm
{
    public static byte[] Matroska(double minutes, string[] sound, string[]? subtitles = null, int width = 1920, int height = 1080, int padding = 2000, bool commentary = false)
    {
        byte[][] tracks =
        [
            Element(0xAE, Element(0x83, [1]), Element(0xE0, Element(0xB0, Number(width)), Element(0xBA, Number(height)))),
            .. sound.Select(l => Element(0xAE, Element(0x83, [2]), Element(0x22B59C, Encoding.ASCII.GetBytes(l)))),
            .. commentary ? [Element(0xAE, Element(0x83, [2]), Element(0x536E, "Commentary"u8.ToArray()), Element(0x22B59C, "eng"u8.ToArray()))] : Array.Empty<byte[]>(),
            .. (subtitles ?? []).Select(l => Element(0xAE, Element(0x83, [17]), Element(0x22B59C, Encoding.ASCII.GetBytes(l)))),
        ];
        var length = new byte[8];
        BinaryPrimitives.WriteDoubleBigEndian(length, minutes * 60_000);
        return [.. Element(0x1A45DFA3, Element(0x4282, "matroska"u8.ToArray())), .. Element(0x18538067, Element(0x1549A966, Element(0x2AD7B1, Number(1_000_000)), Element(0x4489, length)), Element(0x1654AE6B, tracks), Element(0x1F43B675, new byte[padding]))];
    }

    internal static byte[] Element(uint id, params byte[][] inside)
    {
        var size = inside.Sum(i => i.Length);
        byte[] head = [.. Number(id), 0x08, 0, 0, 0, 0];
        BinaryPrimitives.WriteUInt32BigEndian(head.AsSpan(head.Length - 4), (uint)size);
        return [.. head, .. inside.SelectMany(i => i)];
    }

    internal static byte[] Number(long n)
    {
        var all = new byte[8];
        BinaryPrimitives.WriteInt64BigEndian(all, n);
        return [.. all.SkipWhile(b => b == 0)];
    }

    public static byte[] Mp4(double minutes, string[] sound, int width = 1280, int height = 720)
    {
        byte[] Movie()
        {
            var head = new byte[100];
            BinaryPrimitives.WriteUInt32BigEndian(head.AsSpan(12), 1000);
            BinaryPrimitives.WriteUInt32BigEndian(head.AsSpan(16), (uint)(minutes * 60_000));
            return head;
        }

        byte[] Track(string kind, string language, int w, int h)
        {
            var (shape, about, handler) = (new byte[84], new byte[24], new byte[24]);
            BinaryPrimitives.WriteUInt32BigEndian(shape.AsSpan(76), (uint)w << 16);
            BinaryPrimitives.WriteUInt32BigEndian(shape.AsSpan(80), (uint)h << 16);
            BinaryPrimitives.WriteUInt16BigEndian(about.AsSpan(20), (ushort)((language[0] - 96) << 10 | (language[1] - 96) << 5 | (language[2] - 96)));
            Encoding.ASCII.GetBytes(kind).CopyTo(handler, 8);
            return Box("trak", Box("tkhd", shape), Box("mdia", Box("mdhd", about), Box("hdlr", handler)));
        }

        return [.. Box("ftyp", "isom0000"u8.ToArray()), .. Box("mdat", new byte[500]), .. Box("moov", [Box("mvhd", Movie()), Track("vide", "und", width, height), .. sound.Select(l => Track("soun", l, 0, 0))])];
    }

    static byte[] Box(string kind, params byte[][] inside)
    {
        var size = new byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(size, (uint)(8 + inside.Sum(i => i.Length)));
        return [.. size, .. Encoding.ASCII.GetBytes(kind), .. inside.SelectMany(i => i)];
    }
}
