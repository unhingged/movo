using System.Globalization;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>HDR on a screen without it: as bright as it was meant, and with its colours.</summary>
public sealed class ColoursTests(Clips clips) : IClassFixture<Clips>
{
    /// <summary>The number that stands for a brightness in HDR10, from BT.2100.</summary>
    static double Number(double light)
    {
        var y = Math.Pow(light / 10000, 2610 / 16384d);
        return Math.Pow((3424 / 4096d + 2413 / 4096d * 32 * y) / (1 + 2392 / 4096d * 32 * y), 2523 / 4096d * 128);
    }

    [Fact]
    public void What_a_normal_screen_can_show_stays_and_the_rest_gets_gentler()
    {
        foreach (var light in new[] { 0.5, 5, 20, 60, 85 }) Assert.Equal(light / 203, Colours.Calm(light), 6);
        var last = 0d;
        for (var light = 1; light <= 1000; light++) Assert.True(Colours.Calm(light) is var now && now > last && now <= 1 + 1e-9 && (last = now) > 0, $"{light} is {Colours.Calm(light)}");
        Assert.Equal(1, Colours.Calm(1000), 6);
        // White stays nearly white, so faces and snow don't turn grey
        Assert.InRange(Colours.Calm(203), 0.7, 0.85);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Grey_stays_grey_and_every_colour_fits(bool hlg)
    {
        var last = -1d;
        for (var n = 0; n <= 100; n++)
        {
            var (r, g, b) = Colours.One(n / 100d, n / 100d, n / 100d, hlg);
            Assert.True(Math.Abs(r - g) < 0.002 && Math.Abs(b - g) < 0.002 && g >= last, $"{n}: {r} {g} {b}");
            last = g;
        }

        Assert.Equal(1, last, 0.001);
        var lines = Colours.Table(hlg).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        Assert.Equal((33 * 33 * 33 + 1, "LUT_3D_SIZE 33", "0.00000 0.00000 0.00000"), (lines.Length, lines[0], lines[1]));
        Assert.All(lines.Skip(1).SelectMany(l => l.Split(' ')), n => Assert.InRange(double.Parse(n, CultureInfo.InvariantCulture), 0, 1));
        // Red changes the fastest, or ffmpeg would show red things blue
        var reddest = lines[33].Split(' ').Select(n => double.Parse(n, CultureInfo.InvariantCulture)).ToArray();
        Assert.True(reddest[0] > 0.9 && reddest[2] < reddest[0], lines[33]);
    }

    /// <summary>White in the TV's way is at three quarters, and 203 candela like the other one.</summary>
    [Fact]
    public void Both_kinds_agree_about_white() => Assert.Equal(Colours.One(Number(203), Number(203), Number(203), false).Green, Colours.One(0.75, 0.75, 0.75, true).Green, 0.01);

    /// <summary>Through the real ffmpeg: a plain area of known brightness, on a screen without HDR.</summary>
    [Theory]
    [InlineData(5, "smpte2084", 54)]
    [InlineData(40, "smpte2084", 130)]
    [InlineData(203, "smpte2084", 229)]
    [InlineData(1000, "smpte2084", 255)]
    [InlineData(203, "arib-std-b67", 229)]
    public async Task A_film_is_as_bright_as_it_was_meant(double light, string kind, int seen)
    {
        var (path, number) = (clips.In($"{kind}-{light}.mkv"), kind is "smpte2084" ? Number(light) : 0.75);
        // 2560 wide, so that it gets smaller too
        Clips.Make("-f", "lavfi", "-i", $"color=s=2560x1440:r=24:d=4,format=yuv420p10le,lutyuv=y={(int)Math.Round(64 + number * 876)}:u=512:v=512", "-c:v", "libx265", "-preset", "ultrafast", "-x265-params",
            $"log-level=error:keyint=48:colorprim=bt2020:transfer={kind}:colormatrix=bt2020nc", path);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome);
        Assert.Equal(PlayHow.Convert, film.How);
        var grey = clips.In($"{Guid.NewGuid():N}.raw");
        Clips.Make("-i", await movo.Put(film, "picture", clips, 0), "-frames:v", "1", "-vf", "scale=in_range=tv:out_range=pc,format=rgb24", "-f", "rawvideo", grey);
        var middle = File.ReadAllBytes(grey).AsSpan(300_000, 3000).ToArray();
        Assert.True(middle.Min() >= seen - 4 && middle.Max() <= seen + 4, $"{middle.Min()} to {middle.Max()} instead of {seen}");
    }
}
