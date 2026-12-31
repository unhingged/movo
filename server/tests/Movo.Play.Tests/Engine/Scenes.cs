using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>Drawn films, small and grey. A scene is a few slow waves of light, and another number is another scene.</summary>
static class Scenes
{
    public const int Speed = 12;

    /// <summary>Kind: "scene", "still" for one in which nothing moves, "dark", "night" with black above and below, "black", or "words" for a few light lines on black.</summary>
    public sealed record Scene(string Kind, double Lasts, int Number = 0);

    public static byte[] Picture(Scene part, double at)
    {
        var all = new byte[Moments.Size];
        if (part.Kind is "black") return all;
        if (part.Kind is "words")
        {
            for (var y = 40; y < 50; y += 4) all.AsSpan(y * Moments.Wide + 50, 60).Fill(235);
            return all;
        }

        var chance = new Random(part.Number * 7919 + 1);
        var waves = Enumerable.Range(0, 4).Select(_ => (X: chance.NextDouble() * 0.09 - 0.045, Y: chance.NextDouble() * 0.12 - 0.06, From: chance.NextDouble() * 6.28, Goes: 0.6 + chance.NextDouble())).ToArray();
        var (light, time) = (part.Kind is "dark" ? 6 : 90 + chance.Next(50), part.Kind is "still" ? 0 : at);
        // The sine of a sum, so that each wave is only worked out once for every line and once for every column
        var sum = new double[Moments.Size];
        foreach (var w in waves)
        {
            var across = Enumerable.Range(0, Moments.Wide).Select(x => Math.SinCos(w.X * x)).ToArray();
            for (var (y, i) = (0, 0); y < Moments.High; y++)
            {
                var (sin, cos) = Math.SinCos(w.Y * y + w.From + w.Goes * time * 0.5);
                foreach (var a in across) sum[i++] += a.Sin * cos + a.Cos * sin;
            }
        }

        for (var i = 0; i < all.Length; i++) all[i] = (byte)Math.Clamp(light * (1 + 0.4 * sum[i]), 0, 255);
        // In each scene the night is as high as it wants
        if (part.Kind is "night") { all.AsSpan(0, (6 + part.Number * 5 % 23) * Moments.Wide).Clear(); all.AsSpan((Moments.High - 6 - part.Number * 7 % 19) * Moments.Wide).Clear(); }
        return all;
    }

    public static List<byte[]> Pictures(double speed, params Scene[] parts) => [.. parts.SelectMany(p => Enumerable.Range(0, (int)Math.Round(p.Lasts * speed)).Select(i => Picture(p, i / speed)))];

    /// <summary>So many scenes of this length, one after the other.</summary>
    public static Scene[] Many(int first, int count, double lasts) => [.. Enumerable.Range(first, count).Select(n => new Scene("scene", lasts, n))];

    /// <summary>The film as a file. How is what ffmpeg does with it.</summary>
    public static string Film(Clips clips, string name, Scene[] parts, params string[] how)
    {
        var (path, raw) = (clips.In(name), clips.In($"{Guid.NewGuid():N}.raw"));
        using (var file = File.Create(raw))
            foreach (var one in Pictures(Speed, parts)) file.Write(one);
        Clips.Make(["-f", "rawvideo", "-pix_fmt", "gray", "-video_size", $"{Moments.Wide}x{Moments.High}", "-framerate", $"{Speed}", "-i", raw,
            .. how.Length > 0 ? how : ["-vf", "scale=320:180:in_range=pc:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-g", "24"], path]);
        File.Delete(raw);
        return path;
    }
}
