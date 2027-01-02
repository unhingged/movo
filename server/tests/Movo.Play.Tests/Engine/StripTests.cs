using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>The small pictures somebody sees while they look for a place.</summary>
[Collection(Clips.Name)]
public sealed class StripTests(Clips clips)
{
    const int Wide = 320, High = 180;

    /// <summary>Two minutes that get lighter all the time, so every picture says from when it is.</summary>
    string Lighter(string name, params string[] how)
    {
        var path = clips.In(name);
        if (!File.Exists(path)) Clips.Make(["-f", "lavfi", "-i", "color=black:s=640x360:r=12:d=120,geq=lum='16+T*1.8':cb=128:cr=128", "-c:v", "libx264", "-preset", "ultrafast", "-g", "24", "-keyint_min", "24", "-sc_threshold", "0", .. how, path]);
        return path;
    }

    /// <summary>The middle of every small picture as red, green and blue.</summary>
    static async Task<IReadOnlyList<(double Red, double Green, double Blue)>> Seen(Projector movo, PlayStrip strip, Clips clips)
    {
        List<(double, double, double)> all = [];
        for (var sheet = 0; sheet * strip.Across * strip.Down < strip.Count; sheet++)
        {
            var (jpg, raw) = (clips.In($"{Guid.NewGuid():N}.jpg"), clips.In($"{Guid.NewGuid():N}.raw"));
            await File.WriteAllBytesAsync(jpg, await movo.Client.GetByteArrayAsync($"{strip.Url}/{sheet}.jpg"));
            Clips.Make("-i", jpg, "-pix_fmt", "rgb24", "-f", "rawvideo", raw);
            var (points, line) = (await File.ReadAllBytesAsync(raw), strip.Across * strip.Wide * 3);
            for (var n = 0; n < Math.Min(strip.Across * strip.Down, strip.Count - sheet * strip.Across * strip.Down); n++)
            {
                double red = 0, green = 0, blue = 0;
                for (var y = 60; y < 120; y++)
                    for (var x = 100; x < 220; x++)
                    {
                        var at = (n / strip.Across * strip.High + y) * line + (n % strip.Across * strip.Wide + x) * 3;
                        (red, green, blue) = (red + points[at], green + points[at + 1], blue + points[at + 2]);
                    }

                all.Add((red / 7200, green / 7200, blue / 7200));
            }
        }

        return all;
    }

    /// <summary>How light the film is at this second, on a scale to 255.</summary>
    static double Light(double at) => at * 1.8 * 255 / 219;

    [Theory]
    [InlineData("lighter.mkv")]
    [InlineData("lighter.mp4")]
    // A recording has no list of places
    [InlineData("lighter.ts")]
    public async Task Every_picture_is_from_its_own_time(string name)
    {
        var path = Lighter(name);
        await using var movo = await Projector.Open();
        Assert.Null((await movo.Start(path, Projector.AndroidTv)).Strip);
        Assert.True(await movo.Strips.Make(path, default));
        var strip = (await movo.Start(path, Projector.AndroidTv)).Strip!;
        Assert.Equal((10d, Wide, High, 5, 5, 12), (strip.Every, strip.Wide, strip.High, strip.Across, strip.Down, strip.Count));
        var seen = await Seen(movo, strip, clips);
        // The nearest place to jump to is at most a second away. In a recording it is the next one
        for (var n = 0; n < seen.Count; n++) Assert.True(Math.Abs(seen[n].Green - Light(n * 10)) < (name.EndsWith("ts", StringComparison.Ordinal) ? 6 : 4), $"{n}: {seen[n].Green:0} instead of {Light(n * 10):0}");
    }

    [Fact]
    public async Task A_damaged_place_takes_the_picture_before_it_and_moves_no_other()
    {
        var path = Lighter("damaged.mkv");
        await using (var file = File.OpenWrite(path))
        {
            // From about 48 to 62 seconds
            var noise = new byte[(int)(file.Length * 0.12)];
            new Random(7).NextBytes(noise);
            file.Position = (long)(file.Length * 0.4);
            await file.WriteAsync(noise);
        }

        await using var movo = await Projector.Open();
        Assert.True(await movo.Strips.Make(path, default));
        var seen = await Seen(movo, (await movo.Start(path, Projector.AndroidTv)).Strip!, clips);
        Assert.Equal(12, seen.Count);
        foreach (var n in new[] { 0, 1, 2, 3, 8, 9, 10, 11 }) Assert.True(Math.Abs(seen[n].Green - Light(n * 10)) < 6, $"{n}: {seen[n].Green:0} instead of {Light(n * 10):0}");
    }

    /// <summary>
    /// A strong red. By movo's own table it is 216, 0 and 67. Without it, it would be 130, 68 and 68, which is dark and nearly grey. The film itself may look a little different: on a Mac the
    /// chip makes HDR normal in Apple's way.
    /// </summary>
    [Fact]
    public async Task Hdr_keeps_its_light_and_its_colours()
    {
        await using var movo = await Projector.Open();
        // Red, green and blue of BT.2020 at 100, 5 and 5 candela
        var path = clips.In("red.mkv");
        Clips.Make("-f", "lavfi", "-i", "color=s=1280x720:r=24:d=4,format=gbrp10le,lutrgb=r=520:g=273:b=273,scale=out_color_matrix=bt2020nc:out_range=tv,format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc", "-c:v", "libx265", "-preset", "ultrafast", "-x265-params",
            "log-level=error:keyint=24:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc", path);
        Assert.True(await movo.Strips.Make(path, default));
        var small = Assert.Single(await Seen(movo, (await movo.Start(path, Projector.AndroidTv)).Strip!, clips));
        var (red, green, blue) = Colours.One(520 / 1023d, 273 / 1023d, 273 / 1023d, false);
        Assert.True(Math.Abs(small.Red - red * 255) < 10 && Math.Abs(small.Green - green * 255) < 10 && Math.Abs(small.Blue - blue * 255) < 10, $"{small} is not {red * 255:0}, {green * 255:0}, {blue * 255:0}");
        Assert.True(small.Red > 200 && small.Green < 30 && small.Blue < 85, $"Grey: {small}");
    }

    [Theory]
    [InlineData("640x480", "1")]
    [InlineData("1920x800", "1")]
    [InlineData("720x576", "64/45")]
    public async Task A_picture_of_another_shape_is_cut_and_not_squeezed(string size, string points)
    {
        // A circle of light in the middle has to stay one
        var path = clips.In($"shape-{size}.mkv");
        var (wide, high) = (int.Parse(size.Split('x')[0]), int.Parse(size.Split('x')[1]));
        var across = points is "1" ? 1 : 64 / 45d;
        var radius = high / 4;
        Clips.Make("-f", "lavfi", "-i", $"color=black:s={size}:r=12:d=4,geq=lum='if(lt(hypot((X-{wide / 2})*{across.ToString(System.Globalization.CultureInfo.InvariantCulture)},Y-{high / 2}),{radius}),235,16)':cb=128:cr=128,setsar={points}", "-c:v", "libx264", "-preset", "ultrafast", path);
        await using var movo = await Projector.Open();
        Assert.True(await movo.Strips.Make(path, default));
        var strip = (await movo.Start(path, Projector.AndroidTv)).Strip!;
        var (jpg, raw) = (clips.In($"{Guid.NewGuid():N}.jpg"), clips.In($"{Guid.NewGuid():N}.raw"));
        await File.WriteAllBytesAsync(jpg, await movo.Client.GetByteArrayAsync($"{strip.Url}/0.jpg"));
        Clips.Make("-i", jpg, "-vf", $"crop={Wide}:{High}:0:0", "-pix_fmt", "gray", "-f", "rawvideo", raw);
        var seen = await File.ReadAllBytesAsync(raw);
        var (w, h) = (Enumerable.Range(0, Wide).Count(x => seen[90 * Wide + x] > 128), Enumerable.Range(0, High).Count(y => seen[y * Wide + 160] > 128));
        Assert.True(w > 60 && Math.Abs(w - h) <= 3, $"{w} wide and {h} high");
    }

    [Fact]
    public async Task Only_whoever_watches_gets_them_and_only_what_is_there()
    {
        var path = Lighter("lighter.mkv");
        await using var movo = await Projector.Open();
        await movo.Strips.Make(path, default);
        var film = await movo.Start(path, Projector.AndroidTv);
        var other = await movo.Start(clips.Mp4, Projector.AndroidTv, id: "two");
        using var sheet = await movo.Client.GetAsync($"{film.Strip!.Url}/0.jpg");
        Assert.Equal((HttpStatusCode.OK, "image/jpeg"), (sheet.StatusCode, sheet.Content.Headers.ContentType?.MediaType));
        Assert.Contains("private", sheet.Headers.CacheControl!.ToString(), StringComparison.Ordinal);
        foreach (var wrong in new[] { "1.jpg", "-1.jpg", "00000.jpg", "0.png", "strip.json", "../0.jpg", "..%2f0.jpg", "" }) Assert.Equal((wrong, HttpStatusCode.NotFound), (wrong, (await movo.Client.GetAsync($"{film.Strip.Url}/{wrong}")).StatusCode));
        Assert.Null(other.Strip);
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(Projector.Beside(other.Url, "strip/0.jpg"))).StatusCode);
        await movo.Engine.End("one");
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync($"{film.Strip.Url}/0.jpg")).StatusCode);
        Assert.DoesNotContain("lighter", movo.Log.All, StringComparison.Ordinal);
    }

    // ---------- When ----------

    sealed class Shelves(params string[] paths) : ILibrary
    {
        public List<string> Paths { get; } = [.. paths];

        public Task<IReadOnlyList<Holding>> All(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<Holding>>([.. Paths.Select((p, i) => new Holding($"t{i}", [new HeldFile(p, 1, new(null, null, null, null, null, false, false, null, [], [], [], null, false), [])]))]);
        public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LibraryFolder>>([]);
        public Task<Holding?> Of(string titleId, CancellationToken cancel = default) => throw new NotSupportedException();
        public Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default) => throw new NotSupportedException();
    }

    static (Drawing Drawing, IServiceProvider Services) Quiet(Projector movo, Shelves shelves)
    {
        var services = new ServiceCollection().AddSingleton<ILibrary>(shelves).BuildServiceProvider();
        return (new(movo.Strips, movo.Glimpses, (Engine)movo.Engine, movo.Films, movo.Services.GetRequiredService<Live>(), movo.Clock, services.GetRequiredService<IServiceScopeFactory>(), NullLogger<Drawing>.Instance), services);
    }

    string Copy(string name, int days)
    {
        var path = clips.In(name);
        File.Copy(clips.Mp4, path, true);
        File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddDays(-days));
        return path;
    }

    [Fact]
    public async Task All_films_get_theirs_when_nobody_watches_the_newest_first_and_they_go_with_the_film()
    {
        var (old, young) = (Copy("old.mp4", 30), Copy("young.mp4", 2));
        await using var movo = await Projector.Open();
        var shelves = new Shelves(old, young);
        var (drawing, services) = Quiet(movo, shelves);

        // Somebody watches something else that plays as it is: theirs is made, and the others wait
        await movo.Start(clips.Mp4, Projector.AndroidTv);
        await drawing.Once(services, default);
        Assert.Equal((false, true, true), (movo.Strips.Lacks(clips.Mp4), movo.Strips.Lacks(old), movo.Strips.Lacks(young)));

        await movo.Engine.End("one");
        var first = "";
        using var stop = new CancellationTokenSource();
        var all = drawing.Once(services, stop.Token);
        await Projector.Until(() => (first = !movo.Strips.Lacks(young) ? "young" : !movo.Strips.Lacks(old) ? "old" : "").Length > 0, "Nothing was made");
        Assert.Equal("young", first);
        await all.WaitAsync(TimeSpan.FromSeconds(20));
        Assert.False(movo.Strips.Lacks(old));
        // The one somebody watched isn't in this library, so its own are gone as well
        Assert.Equal(2, Directory.GetDirectories(movo.Strips.Folder).Length);

        // One is deleted, and one is replaced by another file
        File.Delete(old);
        shelves.Paths.Remove(old);
        File.SetLastWriteTimeUtc(young, DateTime.UtcNow);
        await drawing.Handle(new LibraryChanged(["t0"]), default);
        await drawing.Once(services, default);
        Assert.Equal((false, 1), (movo.Strips.Lacks(young), Directory.GetDirectories(movo.Strips.Folder).Length));
    }

    [Fact]
    public async Task A_disk_that_is_away_costs_nothing()
    {
        var (away, here) = (Copy("away.mp4", 3), Copy("here.mp4", 3));
        await using var movo = await Projector.Open();
        await movo.Strips.Make(away, default);
        var time = File.GetLastWriteTimeUtc(away);
        File.Move(away, away + ".elsewhere");
        movo.Strips.Sweep([away, here]);
        // An empty library is one that wasn't read yet
        movo.Strips.Sweep([]);
        File.Move(away + ".elsewhere", away);
        File.SetLastWriteTimeUtc(away, time);
        Assert.False(movo.Strips.Lacks(away));
        movo.Strips.Sweep([here]);
        Assert.True(movo.Strips.Lacks(away));
    }

    [Fact]
    public async Task They_stop_for_a_conversion_and_go_on_where_they_were()
    {
        // Long enough for several sheets: 20 minutes
        var path = clips.In("long.mp4");
        Clips.Make("-stream_loop", "60", "-i", clips.Mp4, "-map", "0:v", "-c", "copy", "-t", "1400", path);
        await using var movo = await Projector.Open();
        var (drawing, services) = Quiet(movo, new(path));
        var work = drawing.Once(services, default);
        string[] Sheets() => Directory.Exists(movo.Strips.Folder) ? [.. Directory.GetFiles(movo.Strips.Folder, "*.jpg", SearchOption.AllDirectories)] : [];
        await Projector.Until(() => Sheets().Length > 0, "No sheet came");
        Assert.Equal(PlayHow.Convert, (await movo.Start(clips.Film, Projector.Chrome, most: 1500)).How);
        await work.WaitAsync(TimeSpan.FromSeconds(30));
        var before = Sheets();
        Assert.True(movo.Strips.Lacks(path));
        Assert.InRange(before.Length, 1, 5);
        var time = File.GetLastWriteTimeUtc(before[0]);
        // Also not later, and not for the film that is converted
        await drawing.Once(services, default);
        Assert.Equal((before.Length, true), (Sheets().Length, movo.Strips.Lacks(clips.Film)));

        await movo.Engine.End("one");
        await drawing.Once(services, default).WaitAsync(TimeSpan.FromSeconds(60));
        Assert.Equal((false, false), (movo.Strips.Lacks(path), movo.Strips.Lacks(clips.Film)));
        Assert.Equal(time, File.GetLastWriteTimeUtc(before[0]));
        var film = await movo.Start(path, Projector.AndroidTv);
        Assert.Equal((int)Math.Ceiling(film.Length / 10), film.Strip!.Count);
    }

    [Fact]
    public async Task A_film_that_somebody_starts_comes_before_all_others_and_they_hear_of_it()
    {
        var path = clips.In("other.mp4");
        Clips.Make("-stream_loop", "60", "-i", clips.Mp4, "-map", "0:v", "-c", "copy", "-t", "1410", path);
        await using var movo = await Projector.Open();
        var (drawing, services) = Quiet(movo, new(path));
        List<string> told = [];
        movo.Engine.Drawn += told.Add;
        var work = drawing.Once(services, default);
        await Projector.Until(() => Directory.Exists(movo.Strips.Folder) && Directory.GetFiles(movo.Strips.Folder, "*.jpg", SearchOption.AllDirectories).Length > 0, "No sheet came");
        await movo.Start(clips.Mp4, Projector.AndroidTv);
        await work.WaitAsync(TimeSpan.FromSeconds(20));
        Assert.Equal((false, true), (movo.Strips.Lacks(clips.Mp4), movo.Strips.Lacks(path)));
        Assert.Equal(["one"], told);
        Assert.NotNull((await movo.Engine.Again("one", 0))!.Strip);
    }

    [Fact]
    public async Task The_folder_stays_below_its_limit_and_movo_remembers_after_a_start()
    {
        await using var movo = await Projector.Open("--Play:StripRoom", "60000");
        List<string> all = [];
        for (var i = 0; i < 6; i++)
        {
            all.Add(Copy($"many{i}.mp4", 10 + i));
            await movo.Strips.Make(all[i], default);
            movo.Clock.Pass(TimeSpan.FromMinutes(1));
        }

        Assert.InRange(movo.Strips.Size, 1, 60000);
        Assert.False(movo.Strips.Lacks(all[^1]));
        Assert.True(movo.Strips.Lacks(all[0]));
        Assert.Equal(all.Count(p => !movo.Strips.Lacks(p)), Directory.GetDirectories(movo.Strips.Folder).Length);

        await using var none = await Projector.Open("--Play:StripRoom", "0");
        await none.Start(clips.Mp4, Projector.AndroidTv);
        Assert.Null(none.Strips.Next());
        Assert.True(none.Strips.Full);
    }
}
