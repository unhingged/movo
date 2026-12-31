using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// The two colours of a cover that light a page. A browser reads them from the poster by itself. An app can't look at single points of a picture, so it asks here.
/// The sums are those of web/src/kit/light.ts, so that both show the same light.
/// </summary>
sealed class Glow(Programs programs, ICatalogue catalogue, ILogger<Glow> log)
{
    const int Wide = 24, High = 36, Bins = 24, Most = 4000;
    const string Small = ".avif";
    readonly ConcurrentDictionary<string, PosterLight> known = new();
    readonly SemaphoreSlim few = new(2);

    /// <summary>Null when there is no poster, or when it can't be read now.</summary>
    public async Task<PosterLight?> Of(string titleId, CancellationToken cancel)
    {
        if (await catalogue.Cover(titleId, cancel) is not { } file) return null;
        // By the file and not by the title: a title can get another poster. When only its file was made smaller, the light stays
        var name = file.EndsWith(Small, StringComparison.Ordinal) ? file[..^Small.Length] : file;
        if (known.TryGetValue(name, out var light)) return light;
        await few.WaitAsync(cancel);
        try
        {
            if (known.TryGetValue(name, out light)) return light;
            if (await Points(file, cancel) is not var (points, wide, high)) return null;
            light = Read(points, wide, high);
            if (known.Count >= Most) known.Clear();
            return known[name] = light;
        }
        catch (Exception e) when (e is Problem or IOException) { log.LogInformation("The colours of a poster couldn't be read: {Error}", e.GetType().Name); return null; }
        finally { few.Release(); }
    }

    async Task<(byte[] Points, int Wide, int High)?> Points(string file, CancellationToken cancel)
    {
        using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        time.CancelAfter(TimeSpan.FromSeconds(10));
        // A poster is 500 wide. Whatever is larger is made smaller, so no picture can fill the memory
        // "int" unpacks a JPEG with the same sums as browsers do. With another way, two colours that are nearly equally strong change places
        var form = file.EndsWith(".png", StringComparison.Ordinal) ? "png_pipe" : file.EndsWith(Small, StringComparison.Ordinal) ? "mov" : "jpeg_pipe";
        await using var one = programs.Ffmpeg([.. form is "jpeg_pipe" ? (string[])["-idct", "int"] : [], .. Programs.In(file, form),
            "-frames:v", "1", "-vf", "scale=w='min(iw,500)':h='min(ih,1000)':flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp", "-f", "image2pipe", "-c:v", "ppm", "pipe:1"]);
        try
        {
            using var all = new MemoryStream();
            await one.Out.CopyToAsync(all, time.Token);
            return await one.Ended(time.Token) == 0 ? Plain(all.ToArray()) : null;
        }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { return null; }
    }

    /// <summary>A PPM: "P6", its size and the largest number, each with one space or line end behind it, then three bytes for every point.</summary>
    internal static (byte[] Points, int Wide, int High)? Plain(byte[] all)
    {
        var words = new List<string>();
        var at = 0;
        while (words.Count < 4 && at < Math.Min(all.Length, 64))
        {
            var from = at;
            while (at < all.Length && all[at] is not ((byte)' ' or (byte)'\n')) at++;
            words.Add(Encoding.ASCII.GetString(all, from, at++ - from));
        }

        return words is ["P6", var w, var h, "255"] && int.TryParse(w, NumberStyles.None, CultureInfo.InvariantCulture, out var wide) && int.TryParse(h, NumberStyles.None, CultureInfo.InvariantCulture, out var high)
            && wide > 0 && high > 0 && all.Length - at == 3L * wide * high ? (all[at..], wide, high) : null;
    }

    /// <summary>To 24 by 36 with a cubic curve.</summary>
    static int[] Shrink(byte[] from, int w, int h)
    {
        static double Curve(double x) => x < 1 ? 1.5 * x * x * x - 2.5 * x * x + 1 : x < 2 ? -0.5 * x * x * x + 2.5 * x * x - 4 * x + 2 : 0;
        static (int At, double Much)[][] Line(int n, int m) => [.. Enumerable.Range(0, m).Select(i =>
        {
            double by = (double)n / m, mid = (i + 0.5) * by;
            var all = new List<(int At, double Much)>();
            for (var j = (int)Math.Floor(mid - 2 * by); j <= mid + 2 * by; j++) all.Add((Math.Clamp(j, 0, n - 1), Curve(Math.Abs((j + 0.5 - mid) / by))));
            var sum = all.Sum(x => x.Much);
            return all.Select(x => (x.At, x.Much / sum)).ToArray();
        })];

        var (xs, ys, rows, to) = (Line(w, Wide), Line(h, High), new float[Wide * h * 3], new float[Wide * High * 3]);
        for (var y = 0; y < h; y++)
            for (var x = 0; x < Wide; x++)
                foreach (var (j, much) in xs[x])
                    for (var k = 0; k < 3; k++) rows[(y * Wide + x) * 3 + k] += (float)(from[(y * w + j) * 3 + k] * much);
        for (var y = 0; y < High; y++)
            for (var x = 0; x < Wide; x++)
                foreach (var (j, much) in ys[y])
                    for (var k = 0; k < 3; k++) to[(y * Wide + x) * 3 + k] += (float)(rows[(j * Wide + x) * 3 + k] * much);
        return [.. to.Select(v => Math.Clamp((int)Math.Floor(v + 0.5), 0, 255))];
    }

    static double Turn(double h) => (h % 360 + 360) % 360;
    static double Angle(double x, double y) => Turn(Math.Atan2(y, x) * 180 / Math.PI);
    static double Soft(double c) => Math.Round(c < 0.008 ? 0 : Math.Min(0.1, 0.018 + c * 0.55), 3, MidpointRounding.AwayFromZero);

    internal static PosterLight Read(byte[] points, int wide, int high)
    {
        var px = Shrink(points, wide, high);
        var bins = new (double Weight, double X, double Y)[Bins];
        for (var i = 0; i < px.Length; i += 3)
        {
            // sRGB to OKLab
            static double Flat(int v) => v / 255.0 is var x && x <= 0.04045 ? x / 12.92 : Math.Pow((v / 255.0 + 0.055) / 1.055, 2.4);
            double r = Flat(px[i]), g = Flat(px[i + 1]), b = Flat(px[i + 2]);
            double l = Math.Cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.Cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.Cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
            double light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
            // Light comes from what is bright and has a colour. Near black throws nothing
            var weight = Math.Pow(Math.Sqrt(x * x + y * y), 1.3) * Math.Max(0, light - 0.18);
            ref var bin = ref bins[(int)Math.Floor(Angle(x, y) / 15) % Bins];
            bin = (bin.Weight + weight, bin.X + weight * x, bin.Y + weight * y);
        }

        (double Weight, double X, double Y)[] Near(int i) => [bins[(i + Bins - 1) % Bins], bins[i], bins[(i + 1) % Bins]];
        (double H, double C) Colour(int i)
        {
            var near = Near(i);
            var sum = near.Sum(k => k.Weight) is > 0 and var w ? w : 1;
            double x = near.Sum(k => k.X) / sum, y = near.Sum(k => k.Y) / sum;
            return (Angle(x, y), Math.Sqrt(x * x + y * y));
        }

        var order = Enumerable.Range(0, Bins).Select(i => Near(i) is var n ? (Strong: n[0].Weight * 0.6 + n[1].Weight + n[2].Weight * 0.6, At: i) : default).OrderByDescending(o => o.Strong).ThenByDescending(o => o.At).ToArray();
        var top = order[0];
        var one = Colour(top.At);
        var far = order.Where(o => Math.Abs(Turn(o.At * 15 + 7.5 - one.H + 180) - 180) > 50).Append(top).First();
        var two = far.Strong < top.Strong * 0.05 ? (H: Turn(one.H + 18), C: one.C * 0.7) : Colour(far.At);
        return new((int)Math.Floor(one.H + 0.5), Soft(one.C), (int)Math.Floor(two.H + 0.5), Soft(two.C));
    }
}
