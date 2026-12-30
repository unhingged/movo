using System.Globalization;
using System.Text;

namespace Movo.Play;

/// <summary>
/// HDR on a screen without it. The numbers are worked out here, and ffmpeg gets them as a table: for 33 steps of red, green and blue each, the colour that a normal screen shows. All of it follows
/// what the ITU has published: BT.2100 for the light behind each number, BT.2408 for how bright white is, BT.2390 for what happens to everything brighter.
/// </summary>
static class Colours
{
    const int Steps = 33;
    /// <summary>In candela per square metre. Paper in the sun and lamps are brighter than white, up to Peak.</summary>
    const double White = 203, Peak = 1000;
    const double M1 = 2610 / 16384d, M2 = 2523 / 4096d * 128, C1 = 3424 / 4096d, C2 = 2413 / 4096d * 32, C3 = 2392 / 4096d * 32;

    static double Number(double light) => Math.Pow((C1 + C2 * Math.Pow(light / 10000, M1)) / (1 + C3 * Math.Pow(light / 10000, M1)), M2);
    static double Light(double number) => Math.Pow(number, 1 / M2) is var p ? 10000 * Math.Pow(Math.Max(p - C1, 0) / (C2 - C3 * p), 1 / M1) : 0;

    /// <summary>The same brightness up to a point, then more and more gently, so that Peak becomes white. 1 is the white of a normal screen.</summary>
    public static double Calm(double light)
    {
        var (top, most) = (Number(Peak), Number(White) / Number(Peak));
        var (knee, e) = (1.5 * most - 0.5, Math.Min(Number(light) / top, 1));
        if (e <= knee) return light / White;
        var t = (e - knee) / (1 - knee);
        return Light(((2 * t * t * t - 3 * t * t + 1) * knee + (t * t * t - 2 * t * t + t) * (1 - knee) + (3 * t * t - 2 * t * t * t) * most) * top) / White;
    }

    /// <summary>One colour, from 0 to 1 each. Hlg is how TV stations send HDR, otherwise it is the way of discs and streams.</summary>
    public static (double Red, double Green, double Blue) One(double red, double green, double blue, bool hlg)
    {
        double[] light = hlg ? Station(red, green, blue) : [Light(red), Light(green), Light(blue)];
        var brightest = light.Max();
        if (brightest <= 0) return (0, 0, 0);
        // Each by itself makes bright colours pale, and all by the same amount makes them glare. Halfway looks natural
        var same = Calm(brightest) / brightest;
        var c = light.Select(l => (l * same + Calm(l)) / 2).ToArray();
        double[] normal =
        [
            1.660491 * c[0] - 0.587641 * c[1] - 0.072850 * c[2],
            -0.124550 * c[0] + 1.132900 * c[1] - 0.008349 * c[2],
            -0.018151 * c[0] - 0.100579 * c[1] + 1.118730 * c[2],
        ];
        // A normal screen doesn't have every colour. Those move towards grey of the same brightness, only as far as they have to
        var (grey, keep) = (Math.Clamp(0.2126 * normal[0] + 0.7152 * normal[1] + 0.0722 * normal[2], 0, 1), 1d);
        foreach (var n in normal)
            if (n < 0) keep = Math.Min(keep, grey / (grey - n));
            else if (n > 1) keep = Math.Min(keep, (1 - grey) / (n - grey));
        var shown = normal.Select(n => Math.Pow(Math.Clamp(grey + (n - grey) * keep, 0, 1), 1 / 2.4)).ToArray();
        return (shown[0], shown[1], shown[2]);
    }

    static double[] Station(double red, double green, double blue)
    {
        double[] scene = [.. new[] { red, green, blue }.Select(n => n <= 0.5 ? n * n / 3 : (Math.Exp((n - 0.55991073) / 0.17883277) + 0.28466892) / 12)];
        var all = 0.2627 * scene[0] + 0.6780 * scene[1] + 0.0593 * scene[2];
        return [.. scene.Select(s => all <= 0 ? 0 : Peak * Math.Pow(all, 0.2) * s)];
    }

    public static string File(bool hlg) => hlg ? "hlg.cube" : "hdr10.cube";

    /// <summary>The table as ffmpeg reads it, red changing the fastest.</summary>
    public static string Table(bool hlg)
    {
        var text = new StringBuilder(1 << 20).Append(CultureInfo.InvariantCulture, $"LUT_3D_SIZE {Steps}\n");
        for (var b = 0; b < Steps; b++)
            for (var g = 0; g < Steps; g++)
                for (var r = 0; r < Steps; r++)
                {
                    var (red, green, blue) = One(r / (Steps - 1d), g / (Steps - 1d), b / (Steps - 1d), hlg);
                    text.Append(CultureInfo.InvariantCulture, $"{red:0.00000} {green:0.00000} {blue:0.00000}\n");
                }

        return text.ToString();
    }
}
