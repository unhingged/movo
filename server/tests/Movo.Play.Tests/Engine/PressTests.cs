using System.Diagnostics;
using System.Globalization;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>Pictures made smaller with the real ffmpeg. It needs one that writes AVIF and WebP, as in the image and on GitHub. The one of Homebrew doesn't, and there these tests have nothing to look at.</summary>
[Collection(Clips.Name)]
public sealed class PressTests(Clips clips)
{
    static readonly bool Able = Clips.Run("ffmpeg", ["-hide_banner", "-encoders"], out var all).Code == 0 && all.Contains(" libaom-av1 ") && all.Contains(" libwebp ");

    static IPress Of(Projector movo) => new Press(movo.Programs, (Engine)movo.Engine, NullLogger<Press>.Instance);

    /// <summary>Something like a photo: soft colours, edges and grain.</summary>
    string Photo(string name, int wide, int high, string more = "")
    {
        var path = clips.In(name);
        Clips.Make("-f", "lavfi", "-i", $"gradients=s={wide}x{high}:c0=0x203050:c1=0xd0a070:c2=0x104020:n=3:seed=4:d=1:r=1,noise=alls=3:allf=t{more}", "-frames:v", "1", "-pix_fmt", "yuvj420p", "-q:v", "2", path);
        return path;
    }

    /// <summary>How near two pictures are to each other in the colours a screen shows, in decibels. Grain that is a little different already brings it to 35, and nobody sees that. Above 45 it is the same picture.</summary>
    static double Alike(string one, string other)
    {
        var said = Clips.Run("ffmpeg", ["-hide_banner", "-i", one, "-i", other, "-lavfi", "[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]psnr", "-f", "null", "-"], out _).Trouble;
        return double.Parse(said[(said.LastIndexOf("average:", StringComparison.Ordinal) + 8)..].Split(' ')[0], CultureInfo.InvariantCulture);
    }

    static string Says(string path)
    {
        Clips.Run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name,width,height,color_range,color_space", "-of", "csv=p=0", path], out var said);
        return said.Trim();
    }

    string[] Rests() => Directory.GetFiles(clips.In("."), "*.part");

    [Fact]
    public async Task A_picture_keeps_its_size_and_its_look_and_needs_less_room()
    {
        if (!Able) return;
        await using var movo = await Projector.Open();
        // A height that can't be halved, as people's pictures have a width
        var (from, to) = (Photo("photo.jpg", 1280, 721), clips.In("photo.jpg.avif"));
        Assert.Equal(Pressed.Made, await Of(movo).Press(from, to, 1280, 721));
        Assert.InRange(new FileInfo(to).Length, 1000, new FileInfo(from).Length * 0.85);
        Assert.Equal("av1,1280,721,pc,smpte170m", Says(to));
        Assert.True(Alike(from, to) > 33, $"{Alike(from, to)}");
        Assert.Empty(Rests());
    }

    [Fact]
    public async Task A_large_one_is_made_as_wide_as_it_is_shown_and_never_wider()
    {
        if (!Able) return;
        await using var movo = await Projector.Open();
        Assert.True(await Of(movo).Ready());
        var (from, to, fine) = (clips.In("episode.jpg"), clips.In("episode.jpg.avif"), clips.In("episode.png"));
        Clips.Make("-f", "lavfi", "-i", "testsrc2=s=1920x1080:d=1:r=1,gblur=2", "-frames:v", "1", "-pix_fmt", "yuvj420p", "-q:v", "2", from);
        Assert.Equal(Pressed.Made, await Of(movo).Press(from, to, 1920, 1080, 944));
        // 531 can't be halved, and half of the colours have to fit
        Assert.StartsWith("av1,944,53", Says(to));
        Assert.InRange(new FileInfo(to).Length, 1000, 120_000);
        Clips.Make("-i", from, "-vf", "scale=944:532:flags=lanczos", "-frames:v", "1", fine);
        Assert.True(Alike(fine, to) > 33, $"{Alike(fine, to)}");
        var narrow = Photo("narrow.jpg", 640, 360);
        Assert.Equal(Pressed.Made, await Of(movo).Press(narrow, narrow + ".avif", 640, 360, 944));
        Assert.StartsWith("av1,640,360", Says(narrow + ".avif"));
        Assert.Empty(Rests());
    }

    [Fact]
    public async Task A_dark_sky_gets_no_blocks()
    {
        if (!Able) return;
        await using var movo = await Projector.Open();
        var (from, to) = (clips.In("sky.png"), clips.In("sky.png.avif"));
        Clips.Make("-f", "lavfi", "-i", "color=black:s=1280x720:d=1:r=1,format=gbrp,geq=r='4+X/160':g='5+X/150+Y/200':b='8+X/110+Y/90'", "-frames:v", "1", from);
        Assert.Equal(Pressed.Made, await Of(movo).Press(from, to, 1280, 720));
        Assert.True(Alike(from, to) > 48, $"{Alike(from, to)}");
        Assert.Empty(Rests());
    }

    [Fact]
    public async Task A_name_stays_see_through_and_is_only_as_wide_as_a_screen_shows_it()
    {
        if (!Able) return;
        await using var movo = await Projector.Open();
        var (from, to, raw) = (clips.In("name.png"), clips.In("name.png.webp"), clips.In("name.raw"));
        Clips.Make("-f", "lavfi", "-i", "color=white:s=2000x500:d=1:r=1,format=rgba,geq=r='200+40*sin(X/90)':g='180+30*sin(Y/40)':b=60:a='if(between(mod(X,200),40,160),255,0)'", "-frames:v", "1", from);
        Assert.Equal(Pressed.Made, await Of(movo).Press(from, to, 2000, 500));
        Assert.StartsWith("webp,1400,350", Says(to));
        Clips.Make("-i", to, "-pix_fmt", "rgba", "-f", "rawvideo", raw);
        var points = await File.ReadAllBytesAsync(raw);
        // The middle of a letter, and the middle of a gap
        Assert.Equal((255, 0), (points[(175 * 1400 + 70) * 4 + 3], points[(175 * 1400 + 140) * 4 + 3]));
        Assert.Empty(Rests());
    }

    [Fact]
    public async Task It_never_works_beside_a_film_and_lets_go_when_one_starts()
    {
        if (!Able) return;
        await using var movo = await Projector.Open();
        var (from, to) = (Photo("large.jpg", 3840, 2160), clips.In("large.jpg.avif"));
        // A file whose end never comes, so that it is surely still at work when the film starts
        var endless = OperatingSystem.IsWindows() ? from : clips.In("endless.jpg");
        if (endless != from) Clips.Run("mkfifo", [endless], out _);
        var working = Of(movo).Press(endless, to, 3840, 2160);
        while (movo.Programs.Running == 0 && !working.IsCompleted) await Task.Delay(1);
        await movo.Start(clips.Film, Projector.Chrome);
        var began = Stopwatch.GetTimestamp();
        Assert.Equal(Pressed.Later, await working.WaitAsync(TimeSpan.FromSeconds(60)));
        Assert.True(Stopwatch.GetElapsedTime(began) < TimeSpan.FromSeconds(20), $"{Stopwatch.GetElapsedTime(began)}");
        Assert.Equal(Pressed.Later, await Of(movo).Press(from, to, 3840, 2160));
        Assert.False(await Of(movo).Ready());
        Assert.False(File.Exists(to));
        Assert.Empty(Rests());

        // Nobody has asked for a part of the film for a while
        movo.Clock.Pass(TimeSpan.FromMinutes(3));
        await movo.Sweep();
        Assert.Equal(Pressed.Made, await Of(movo).Press(from, to, 3840, 2160));
    }

    [Fact]
    public async Task What_can_not_get_smaller_stays()
    {
        await using (var none = await Projector.Open("--Play:Ffmpeg=/nowhere/ffmpeg"))
        {
            Assert.False(await Of(none).Ready());
            Assert.Equal(Pressed.Later, await Of(none).Press(Photo("any.jpg", 300, 200), clips.In("any.jpg.avif"), 300, 200));
        }

        if (!Able) return;
        await using var movo = await Projector.Open();
        // Squeezed as far as it goes already
        var tight = clips.In("tight.jpg");
        Clips.Make("-i", Photo("loose.jpg", 500, 750), "-q:v", "31", tight);
        Assert.Equal(Pressed.Same, await Of(movo).Press(tight, tight + ".avif", 500, 750));
        Assert.Equal(Pressed.Same, await Of(movo).Press(tight, tight + ".avif", 6000, 6000));
        var broken = clips.In("broken.jpg");
        await File.WriteAllBytesAsync(broken, [0xFF, 0xD8, 0xFF, 1, 2, 3]);
        Assert.Equal(Pressed.Broken, await Of(movo).Press(broken, broken + ".avif", 3, 2));
        Assert.False(File.Exists(tight + ".avif") || File.Exists(broken + ".avif"));
        Assert.Empty(Rests());
    }

    sealed class Covers : ICatalogue
    {
        public required string File { get; set; }
        public Task<TitleInfo> Title(string titleId, CancellationToken cancel = default) => throw new Problem("offline", "made up");
        public Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<TitleGuess>>([]);
        public Task<IReadOnlyList<EpisodeInfo>> Episodes(string titleId, int season, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<EpisodeInfo>>([]);
        public Task<string?> Cover(string titleId, CancellationToken cancel = default) => Task.FromResult<string?>(File);
    }

    [Fact]
    public async Task The_light_of_a_page_comes_from_the_smaller_cover_too()
    {
        if (!Able) return;
        await using var movo = await Projector.Open();
        var (from, to) = (Photo("cover-large.jpg", 500, 750, ",hue=s=2"), clips.In("cover-large.jpg.avif"));
        Assert.Equal(Pressed.Made, await Of(movo).Press(from, to, 500, 750));
        Glow Light(string file) => new(movo.Programs, new Covers { File = file }, NullLogger<Glow>.Instance);
        var (one, other) = ((await Light(from).Of("m-1", default))!, (await Light(to).Of("m-1", default))!);
        Assert.True(Math.Abs(one.H1 - other.H1) < 4 && Math.Abs(one.C1 - other.C1) < 0.01, $"{one} and {other}");

        // Once known it stays, also when only the file got smaller
        var covers = new Covers { File = from };
        var glow = new Glow(movo.Programs, covers, NullLogger<Glow>.Instance);
        var light = await glow.Of("m-1", default);
        covers.File = to;
        File.Delete(to);
        Assert.Equal(light, await glow.Of("m-1", default));
    }
}
