using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Play.Tests;

/// <summary>The two colours of a cover, for apps. The numbers here came out of web/src/kit/light.ts with the same points.</summary>
[Collection(Clips.Name)]
public sealed class GlowTests(Clips clips)
{
    /// <summary>Teal on the left, red on the right.</summary>
    static byte[] Made(int wide, int high)
    {
        var all = new byte[wide * high * 3];
        for (var y = 0; y < high; y++)
            for (var x = 0; x < wide; x++)
                (all[(y * wide + x) * 3], all[(y * wide + x) * 3 + 1], all[(y * wide + x) * 3 + 2]) = x < wide * 0.6 ? ((byte)(20 + y % 40), (byte)(150 - x % 50), (byte)(140 + y % 20)) : ((byte)(210 - y % 30), (byte)(40 + x % 20), (byte)30);
        return all;
    }

    [Theory]
    [InlineData(50, 75, 31, 0.1, 206, 0.067)]
    [InlineData(500, 750, 31, 0.1, 220, 0.066)]
    public void Gives_the_same_light_as_a_browser(int wide, int high, int h1, double c1, int h2, double c2) => Assert.Equal(new PosterLight(h1, c1, h2, c2), Glow.Read(Made(wide, high), wide, high));

    [Fact]
    public void A_grey_cover_gives_no_colour() => Assert.Equal((0d, 0d), Glow.Read([.. Enumerable.Repeat((byte)128, 48 * 72 * 3)], 48, 72) is var k ? (k.C1, k.C2) : default);

    [Fact]
    public void Only_a_whole_picture_counts()
    {
        byte[] head = [.. "P6\n2 1\n255\n"u8];
        Assert.Equal((2, 1), Glow.Plain([.. head, 1, 2, 3, 4, 5, 6]) is var (_, w, h) ? (w, h) : default);
        foreach (var bad in new byte[][] { [], [.. head], [.. head, 1, 2, 3], [.. "P6\n-2 1\n255\n"u8, 1, 2, 3], [.. "P5\n2 1\n255\n"u8, 1, 2, 3, 4, 5, 6] }) Assert.Null(Glow.Plain(bad));
    }

    sealed class Covers : ICatalogue
    {
        public Dictionary<string, string> Files { get; } = [];
        public Task<TitleInfo> Title(string titleId, CancellationToken cancel = default) => throw new Problem("offline", "made up");
        public Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<TitleGuess>>([]);
        public Task<IReadOnlyList<EpisodeInfo>> Episodes(string titleId, int season, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<EpisodeInfo>>([]);
        public Task<string?> Poster(string titleId, CancellationToken cancel = default) => Task.FromResult(Files.GetValueOrDefault(titleId));
    }

    [Fact]
    public async Task An_app_gets_it_from_the_real_file()
    {
        var covers = new Covers();
        await using var home = await Theatre.Open(s => s.AddSingleton<ICatalogue>(covers));
        var raw = clips.In("cover.ppm");
        await File.WriteAllBytesAsync(raw, [.. "P6\n500 750\n255\n"u8, .. Made(500, 750)]);
        foreach (var (id, name) in new[] { ("m-1", "cover.png"), ("m-2", "cover.jpg") }) { Clips.Make("-i", raw, "-frames:v", "1", "-q:v", "2", clips.In(name)); covers.Files[id] = clips.In(name); }
        // Four times as large as a poster is
        Clips.Make("-i", raw, "-vf", "scale=2000:3000", "-frames:v", "1", clips.In("large.png"));
        covers.Files["m-3"] = clips.In("large.png");
        await File.WriteAllTextAsync(clips.In("list.jpg"), $"#EXTM3U\n{raw}\n");
        covers.Files["m-4"] = clips.In("list.jpg");
        covers.Files["m-5"] = clips.In("gone.jpg");

        var lili = await home.App.SignIn("Lili");
        Assert.Equal(new PosterLight(31, 0.1, 220, 0.066), await lili.GetAsync("/api/play/light/m-1").Read<PosterLight>());
        foreach (var id in new[] { "m-2", "m-3" })
        {
            var light = await lili.GetAsync($"/api/play/light/{id}").Read<PosterLight>();
            Assert.InRange(light.H1, 28, 34);
            Assert.InRange(light.H2, 214, 226);
        }

        foreach (var id in new[] { "m-4", "m-5", "m-6", "nonsense" }) Assert.Equal(HttpStatusCode.NotFound, (await lili.GetAsync($"/api/play/light/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await home.App.Browser().GetAsync("/api/play/light/m-1")).StatusCode);
        // Asked again it isn't worked out again
        File.Delete(clips.In("cover.png"));
        Assert.Equal(31, (await lili.GetAsync("/api/play/light/m-1").Read<PosterLight>()).H1);
    }
}
