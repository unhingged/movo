using System.Globalization;

namespace Movo.Play;

/// <summary>How light one picture is from edge to edge: each of its lines, each of its columns, and all of it. From 0 for black to 255 for white.</summary>
sealed record Edges(double[] Lines, double[] Columns, double Light);

/// <summary>
/// The black bars that belong to the picture of a film: above and below a wide film that was stored as 16:9, or left and right of an old one. They are looked for in places all over the film,
/// because one dark scene looks the same. Nothing is cut that isn't sure: a film that has a picture there even once keeps all of it.
/// </summary>
static class Bars
{
    /// <summary>Lines and columns are measured in so many parts, so that something small and light in them counts, words for example.</summary>
    const int Across = 64, Down = 36;
    /// <summary>How many places are looked at, and how many of them at least have to show the edge.</summary>
    public const int Places = 16;
    const int Needed = 4;
    /// <summary>A bar is darker than the first. The film beside it is lighter than the second, at least in the places that count. Only a picture as light as the third can show where it ends.</summary>
    const double Black = 6, Film = 16, Bright = 14;

    /// <summary>Where to look, in seconds. Not at the beginning and the end, where words stand on black.</summary>
    public static IEnumerable<double> In(double lasts) => Enumerable.Range(0, Places).Select(i => lasts * (0.08 + 0.77 * i / (Places - 1)));

    /// <summary>One picture: its lines squeezed to a few points each, and beside them its columns, lying on their side. Every line of the film stays a line, so an edge is known to the point.</summary>
    public static string[] Look(string path, Facts f, double at)
    {
        var (from, most) = (f.Start + at - f.Begin, Math.Max(f.Picture.Width, f.Picture.Height));
        return
        [
            "-threads", "1", "-skip_frame", "nokey", "-max_pixels", Making.MostPoints.ToString(CultureInfo.InvariantCulture), "-noaccurate_seek", .. from > 0 ? (string[])["-ss", from.ToString("0.###", CultureInfo.InvariantCulture)] : [], "-t", "12",
            .. Programs.In(path, f.Form), "-filter_complex_threads", "1", "-filter_complex",
            $"[0:{f.Picture.Index}]trim=end_frame=1,setpts=0,split[a][b];[a]scale={Across}:ih:flags=area:out_range=pc,format=gray,pad={Across}:{most}[lines];" +
            $"[b]scale=iw:{Down}:flags=area:out_range=pc,format=gray,transpose,pad={Down}:{most}[columns];[lines][columns]hstack[out]",
            "-map", "[out]", "-fps_mode", "passthrough", "-f", "rawvideo", "pipe:1",
        ];
    }

    public static long Size(Facts f) => (Across + Down) * (long)Math.Max(f.Picture.Width, f.Picture.Height);

    /// <summary>Null when there is no whole picture.</summary>
    public static Edges? Read(byte[] raw, Facts f)
    {
        const int row = Across + Down;
        if (raw.Length < Size(f)) return null;
        var lines = Enumerable.Range(0, f.Picture.Height).Select(y => raw.AsSpan(y * row, Across).ToArray()).ToArray();
        var columns = Enumerable.Range(0, f.Picture.Width).Select(x => Level(raw.AsSpan(x * row + Across, Down))).ToArray();
        return new([.. lines.Select(l => Level(l))], columns, lines.Average(l => l.Average(b => b)));
    }

    /// <summary>How light a line is where it is lightest: the middle of its lightest eighth.</summary>
    static double Level(ReadOnlySpan<byte> line)
    {
        var all = line.ToArray();
        Array.Sort(all);
        return all[^Math.Max(1, all.Length / 8)..].Average(b => b);
    }

    /// <summary>Whether what was seen so far still leaves room for bars. Most films have none, and there one or two pictures are enough to know it.</summary>
    public static bool Possible(IReadOnlyList<Edges> all) => Dark(all, e => e.Lines) is var (a, b, lines) && Math.Min(a, b) >= Least(lines) || Dark(all, e => e.Columns) is var (c, d, columns) && Math.Min(c, d) >= Least(columns);

    /// <summary>What is left of the picture without its bars. The same is cut on both sides, and always an even number of points.</summary>
    public static Inside Find(IReadOnlyList<Edges> all)
    {
        var (top, high) = Side(all, e => e.Lines);
        var (left, wide) = Side(all, e => e.Columns);
        return top == 0 && left == 0 ? Inside.All : new(Part(left, wide), Part(top, high), left == 0 ? 1 : Part(wide - 2 * left, wide), top == 0 ? 1 : Part(high - 2 * top, high));

        // Half a point more, or rounding would take two away
        static double Part(int points, int of) => points == 0 ? 0 : (points + 0.5) / of;
    }

    /// <summary>How much goes on each of two sides, and how long that way is.</summary>
    static (int Cut, int Of) Side(IReadOnlyList<Edges> all, Func<Edges, double[]> way)
    {
        var (before, after, length) = Dark(all, way);
        // Thinner than one in 250 nobody sees, thicker than a third isn't a bar, and a picture stands in the middle
        if (Math.Min(before, after) < Least(length) || Math.Max(before, after) > length / 3 || Math.Abs(before - after) > Math.Max(2, length / 60)) return (0, length);
        // A dark film ends somewhere else in every scene. Only a bar ends at the same line again and again, and right beside it is the film
        var (bright, near) = (all.Where(e => e.Light >= Bright).ToList(), Math.Max(2, length / 270));
        var enough = Math.Max(Needed, (bright.Count + 1) / 2);
        if (bright.Count(e => way(e).Skip(before).Take(near).Any(l => l >= Film)) < enough || bright.Count(e => way(e).Reverse().Skip(after).Take(near).Any(l => l >= Film)) < enough) return (0, length);
        // The first line of a film is often half black, and its colours reach over two
        var cut = Math.Max(before, after) + 2;
        return (cut + cut % 2, length);
    }

    /// <summary>How many lines are black on both sides in every picture. A picture that is black all over says nothing.</summary>
    static (int Before, int After, int Length) Dark(IReadOnlyList<Edges> all, Func<Edges, double[]> way)
    {
        var some = all.Select(way).Where(l => l.Any(x => x >= Black)).ToList();
        if (some.Count == 0) return (int.MaxValue, int.MaxValue, 0);
        return (some.Min(l => l.TakeWhile(x => x < Black).Count()), some.Min(l => l.Reverse().TakeWhile(x => x < Black).Count()), some[0].Length);
    }

    static int Least(int length) => Math.Max(2, length / 250);

    /// <summary>Whether the bars stay black in all these small pictures. If not, the shape of the film changes right here.</summary>
    public static bool Stay(Inside inside, IReadOnlyList<byte[]> all)
    {
        // The last small line of a bar is already half film
        var (top, left) = ((int)(inside.Top * Moments.High) - 1, (int)(inside.Left * Moments.Wide) - 1);
        var column = new byte[Moments.High];
        foreach (var p in all)
        {
            for (var y = 0; y < top; y++)
                if (Level(p.AsSpan(y * Moments.Wide, Moments.Wide)) >= Black || Level(p.AsSpan((Moments.High - 1 - y) * Moments.Wide, Moments.Wide)) >= Black) return false;
            for (var x = 0; x < left; x++)
                foreach (var at in (int[])[x, Moments.Wide - 1 - x])
                {
                    for (var y = 0; y < Moments.High; y++) column[y] = p[y * Moments.Wide + at];
                    if (Level(column) >= Black) return false;
                }
        }

        return true;
    }
}
