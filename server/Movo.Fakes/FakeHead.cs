using System.Text;

namespace Movo.Fakes;

/// <summary>The first bytes of files whose name says too little: recorded television, source code, and discs.</summary>
public static class FakeHead
{
    /// <summary>What a recorder writes: packets of one length that begin with 0x47. Lead is what stands in front of each, as in m2ts.</summary>
    public static byte[] Stream(int packets = 60, int lead = 0, int behind = 0, int cut = 0, int noise = 0)
    {
        var random = new Random(7);
        var all = new List<byte>();
        for (var n = 0; n < packets; n++)
        {
            var one = new byte[lead + 188 + behind];
            random.NextBytes(one);
            (one[lead], one[lead + 1], one[lead + 2], one[lead + 3]) = (0x47, n % 9 == 0 ? (byte)0x40 : (byte)0x01, n % 9 == 0 ? (byte)0 : (byte)0x11, (byte)(0x10 | n & 15));
            all.AddRange(one);
        }

        var before = new byte[noise];
        random.NextBytes(before);
        return [.. before, .. all.Skip(cut)];
    }

    public static byte[] Code(int bytes = 60_000)
    {
        const string text = "import { useState } from 'react';\n\nexport interface Props { title: string; onClose?: () => void }\n\nexport function Page({ title }: Props) {\n  const [open, setOpen] = useState(false);\n  return open ? title : null; // Good\n}\n";
        var s = new StringBuilder();
        while (s.Length < bytes) s.Append(text);
        return Encoding.UTF8.GetBytes(s.ToString()[..bytes]);
    }

    /// <summary>Every line is as long as a packet, and has a G in the same place.</summary>
    public static byte[] Table() => Encoding.UTF8.GetBytes(string.Concat(Enumerable.Repeat($"G{new string('x', 186)}\n", 100)));

    /// <summary>A disc image with this in its first folder.</summary>
    public static byte[] Image(string[] names, bool udf = false)
    {
        var b = new byte[24 * 2048];
        void Head(int sector, byte kind, string mark) { b[sector * 2048] = kind; Encoding.ASCII.GetBytes(mark).CopyTo(b, sector * 2048 + 1); }
        Head(16, 1, "CD001");
        Head(17, 255, "CD001");
        if (udf) { Head(18, 0, "BEA01"); Head(19, 0, "NSR02"); Head(20, 0, "TEA01"); }
        BitConverter.TryWriteBytes(b.AsSpan(16 * 2048 + 158), 22);
        BitConverter.TryWriteBytes(b.AsSpan(16 * 2048 + 166), 2048);
        var at = 22 * 2048;
        foreach (var name in (string[])["\0", "\u0001", .. names])
        {
            var length = 33 + name.Length + (name.Length + 1) % 2;
            (b[at], b[at + 32]) = ((byte)length, (byte)name.Length);
            Encoding.ASCII.GetBytes(name).CopyTo(b, at + 33);
            at += length;
        }

        return b;
    }
}
