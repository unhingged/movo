using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;
using static Movo.Play.Tests.Scenes;

namespace Movo.Play.Tests;

/// <summary>The short pieces of films for the top of Home, made from real files.</summary>
[Collection(Clips.Name)]
public sealed class GlimpseTests(Clips clips)
{
    const string One = "m-1", Two = "m-2", Three = "m-3";

    /// <summary>Two and a half minutes: black, a title, and then a new scene every five seconds.</summary>
    string Film(string name = "glimpse.mkv")
    {
        var path = clips.In(name);
        if (!File.Exists(path)) Scenes.Film(clips, name, [new("black", 4), new("words", 6), .. Many(1, 28, 5)]);
        return path;
    }

    string Copy(string name, int days = 0)
    {
        File.Copy(Film(), clips.In(name), true);
        File.SetLastWriteTimeUtc(clips.In(name), DateTime.UtcNow.AddDays(-days));
        return clips.In(name);
    }

    static string[] Left(Projector movo) => Directory.Exists(movo.Glimpses.Folder) ? [.. Directory.GetFiles(movo.Glimpses.Folder).Select(f => Path.GetFileName(f)!).Order()] : [];

    /// <summary>A piece takes seconds, and on a busy computer many of them.</summary>
    static async Task Soon(Func<bool> what, string says)
    {
        for (var i = 0; i < 3000 && !what(); i++) await Task.Delay(20);
        Assert.True(what(), says);
    }

    static List<byte[]> Seen(string piece, Clips clips)
    {
        var raw = clips.In($"{Guid.NewGuid():N}.raw");
        Clips.Make("-i", piece, "-vf", $"scale={Moments.Wide}:{Moments.High}:flags=area:out_range=pc,format=gray", "-fps_mode", "passthrough", "-f", "rawvideo", raw);
        var all = File.ReadAllBytes(raw);
        return [.. Enumerable.Range(0, all.Length / Moments.Size).Select(i => all[(i * Moments.Size)..((i + 1) * Moments.Size)])];
    }

    [Fact]
    public async Task It_is_twenty_quiet_seconds_from_the_first_part_that_begin_with_a_new_scene()
    {
        await using var movo = await Projector.Open();
        Assert.True(movo.Glimpses.Lacks(One));
        Assert.True(await movo.Glimpses.Make(One, Film(), default));
        Assert.False(movo.Glimpses.Lacks(One));
        var (file, mark) = movo.Glimpses.Take(One)!.Value;
        Assert.Equal([$"{One}.json", $"{One}.mp4"], Left(movo));
        Assert.NotEmpty(mark);
        Assert.Equal("h264 320 180 yuv420p", Projector.Probe(file, "stream=codec_name,width,height,pix_fmt"));
        Assert.Equal("video", Projector.Probe(file, "stream=codec_type"));
        Assert.Equal("bt709 bt709 bt709", Projector.Probe(file, "stream=color_space,color_transfer,color_primaries"));
        Assert.InRange(double.Parse(Projector.Probe(file, "format=duration"), System.Globalization.CultureInfo.InvariantCulture), 18, 20.1);
        // Its head stands in front of its pictures, or a player would have to load all of it first
        var bytes = System.Text.Encoding.Latin1.GetString(await File.ReadAllBytesAsync(file));
        Assert.InRange(bytes.IndexOf("moov", StringComparison.Ordinal), 1, bytes.IndexOf("mdat", StringComparison.Ordinal));
        Assert.DoesNotContain("glimpse", bytes, StringComparison.Ordinal);

        var seen = Seen(file, clips);
        var scenes = Enumerable.Range(1, 28).ToDictionary(n => n, n => Enumerable.Range(0, 60).Select(i => Picture(new("scene", 5, n), i / 12d)).ToList());
        int Which(byte[] p) => scenes.MinBy(s => s.Value.Min(o => Moments.Apart(p, o))).Key;
        // The first picture is the first or the second one of its scene, and that scene stays for its whole five seconds
        var first = Which(seen[0]);
        Assert.InRange(first, 2, 12);
        Assert.True(Enumerable.Range(0, 2).Any(i => Moments.Apart(seen[0], scenes[first][i]) < 4), "It doesn't begin at the cut");
        Assert.Equal([first, first, first], [Which(seen[1]), Which(seen[30]), Which(seen[56])]);
        Assert.Equal(first + 1, Which(seen[62]));
        Assert.All(seen, p => Assert.True(p.Average(b => b) > 20));
    }

    [Fact]
    public async Task A_film_that_is_too_short_or_broken_has_none_and_is_not_tried_again()
    {
        await using var movo = await Projector.Open();
        var broken = clips.In("broken.mkv");
        await File.WriteAllBytesAsync(broken, [.. (await File.ReadAllBytesAsync(Film()))[..400], .. new byte[50_000]]);
        var dark = Scenes.Film(clips, "night.mkv", [new("dark", 130)]);
        Assert.False(await movo.Glimpses.Make(One, clips.Film, default));
        Assert.False(await movo.Glimpses.Make(Two, dark, default));
        Assert.False(await movo.Glimpses.Make(Three, broken, default));
        Assert.Equal((false, false, false), (movo.Glimpses.Lacks(One), movo.Glimpses.Lacks(Two), movo.Glimpses.Lacks(Three)));
        Assert.Null(movo.Glimpses.Take(One));
        Assert.DoesNotContain(new[] { One, Two, Three }, movo.Glimpses.Has);
        Assert.DoesNotContain(Left(movo), f => !f.EndsWith(".json", StringComparison.Ordinal));
        // Another file under the same name is another film
        File.Copy(Film(), broken, true);
        movo.Glimpses.Sweep(new Dictionary<string, string> { [One] = clips.Film, [Two] = dark, [Three] = broken });
        Assert.Equal((false, false, true), (movo.Glimpses.Lacks(One), movo.Glimpses.Lacks(Two), movo.Glimpses.Lacks(Three)));
        // No path of a film in the log
        foreach (var name in new[] { "broken", "night", "film.mkv" }) Assert.DoesNotContain(name, movo.Log.All, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_film_nobody_can_look_into_is_left_alone_for_a_month_and_after_three_tries_for_good()
    {
        if (OperatingSystem.IsWindows()) return;
        // Every look into a file ends in nothing, as it does when its disk is at the end of a very slow line
        var slow = clips.In("slow.sh");
        await File.WriteAllTextAsync(slow, "#!/bin/sh\nexit 1\n");
        File.SetUnixFileMode(slow, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        await using var movo = await Projector.Open("--Play:Ffprobe", slow);
        for (var n = 1; n <= 3; n++)
        {
            Assert.True(movo.Glimpses.Lacks(One));
            Assert.False(await movo.Glimpses.Make(One, Film(), default));
            Assert.False(movo.Glimpses.Lacks(One, true));
            movo.Clock.Go(TimeSpan.FromDays(29));
            Assert.False(movo.Glimpses.Lacks(One, true));
            movo.Clock.Go(TimeSpan.FromDays(2));
        }

        Assert.False(movo.Glimpses.Lacks(One, true));
    }

    [Fact]
    public async Task A_disk_that_answers_too_slowly_is_given_up_and_not_asked_every_night()
    {
        if (OperatingSystem.IsWindows()) return;
        var path = Film();
        // It takes the work, and then nothing comes
        var slow = clips.In("asleep.sh");
        await File.WriteAllTextAsync(slow, "#!/bin/sh\nexec sleep 47\n");
        File.SetUnixFileMode(slow, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        await using var movo = await Projector.Open("--Play:Ffmpeg", slow);
        movo.Glimpses.Patience = 0.005;
        var began = System.Diagnostics.Stopwatch.StartNew();
        Assert.False(await movo.Glimpses.Make(One, path, default));
        // After two of the small looks it knows enough
        Assert.InRange(began.Elapsed.TotalSeconds, 0.5, 40);
        Assert.Equal((0, false, false), (movo.Programs.Running, movo.Glimpses.Lacks(One), movo.Glimpses.Lacks(One, true)));
        Assert.Equal([$"{One}.json"], Left(movo));
        // It stays so when movo starts again and looks at the library anew
        var again = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        again.Sweep(new Dictionary<string, string> { [One] = path });
        Assert.False(again.Lacks(One));
        movo.Clock.Go(TimeSpan.FromDays(31));
        Assert.True(again.Lacks(One));
    }

    [Theory]
    // Everything can be read and nothing can be written, as on a full disk. And a disk that went away: nothing can be read either
    [InlineData("case \"$*\" in *libx264*) exit 1;; esac\nexec ffmpeg \"$@\"")]
    [InlineData("exit 1")]
    public async Task What_isnt_the_fault_of_the_film_is_tried_again(string does)
    {
        if (OperatingSystem.IsWindows()) return;
        var path = Film();
        var broken = clips.In($"{Guid.NewGuid():N}.sh");
        await File.WriteAllTextAsync(broken, $"#!/bin/sh\n{does}\n");
        File.SetUnixFileMode(broken, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        await using var movo = await Projector.Open("--Play:Ffmpeg", broken);
        Assert.False(await movo.Glimpses.Make(One, path, default));
        Assert.Equal([$"{One}.json"], Left(movo));
        Assert.Contains("\"tries\":1", await File.ReadAllTextAsync(Path.Combine(movo.Glimpses.Folder, $"{One}.json")), StringComparison.Ordinal);
        Assert.False(movo.Glimpses.Lacks(One));
        movo.Clock.Go(TimeSpan.FromDays(31));
        Assert.True(movo.Glimpses.Lacks(One));
    }

    [Fact]
    public async Task Hdr_looks_normal_in_it()
    {
        // The same drawn scenes, as an HDR10 disc would have them
        var path = Scenes.Film(clips, "bright.mkv", Many(1, 25, 5), "-vf",
            "scale=320:180:in_range=pc:out_range=tv:out_color_matrix=bt2020nc,format=yuv420p10le,setparams=color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc:range=tv", "-c:v", "libx265", "-preset", "ultrafast",
            "-x265-params", "log-level=error:keyint=24:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc");
        await using var movo = await Projector.Open();
        Assert.True(await movo.Glimpses.Make(One, path, default));
        var file = movo.Glimpses.Take(One)!.Value.File;
        Assert.Equal("h264 320 180 yuv420p tv bt709 bt709 bt709", Projector.Probe(file, "stream=codec_name,width,height,pix_fmt,color_range,color_space,color_transfer,color_primaries"));
        // Every light of the first picture is what movo's own table makes of it. Taken as a normal picture it would be a dull grey
        var light = Enumerable.Range(0, 256).Select(v => (byte)Math.Round(Colours.One(v / 255d, v / 255d, v / 255d, false).Red * 255)).ToArray();
        var (seen, all) = (Seen(file, clips)[0], Pictures(Speed, Many(1, 25, 5)));
        double Off(Func<byte, byte> how) => all.Min(p => Moments.Apart(seen, [.. p.Select(how)]));
        Assert.True(Off(b => light[b]) < 5 && Off(b => b) > 12, $"{Off(b => light[b]):0.0} away from the right light, and {Off(b => b):0.0} from the dull one");
    }

    [Fact]
    public async Task A_wild_film_becomes_lighter_for_slow_lines_and_loses_its_black_bars()
    {
        // Heavy grain, and bars left and right as an old film has them on a disc
        var path = Scenes.Film(clips, "wild.mkv", Many(1, 25, 5), "-vf", "scale=720:540:in_range=pc:out_range=tv,noise=alls=60:allf=t,pad=960:540:120:0,format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-g", "24");
        await using var movo = await Projector.Open();
        Assert.True(await movo.Glimpses.Make(One, path, default));
        var file = movo.Glimpses.Take(One)!.Value.File;
        var (wide, high) = (int.Parse(Projector.Probe(file, "stream=width"), null), int.Parse(Projector.Probe(file, "stream=height"), null));
        // Two points more than the bars go on each side, so that nothing of them stays
        Assert.Equal((716, 540), (wide, high));
        Assert.InRange(int.Parse(Projector.Probe(file, "format=bit_rate"), null), 1_200_000, 2_000_000);
        // On a line of 2 Mbit a second it begins within two seconds and never stops again
        Clips.Run("ffprobe", ["-v", "error", "-show_entries", "packet=pts_time,pos,size", "-of", "csv=p=0", file], out var said);
        var packets = said.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => l.Split(',')).Select(l => (long.Parse(l[2], null) + long.Parse(l[1], null), double.Parse(l[0], System.Globalization.CultureInfo.InvariantCulture)));
        Assert.InRange(Moments.Wait(packets, 2_000_000), 0.1, 2);
    }

    [Fact]
    public async Task Stopped_in_the_middle_nothing_of_it_stays()
    {
        await using var movo = await Projector.Open();
        using var stop = new CancellationTokenSource();
        var work = movo.Glimpses.Make(One, Film(), stop.Token);
        await Soon(() => Left(movo).Any(f => f.EndsWith(".part", StringComparison.Ordinal)), "It never began to write");
        await stop.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => work);
        Assert.Empty(Left(movo));
        Assert.Equal(0, movo.Programs.Running);
        Assert.True(movo.Glimpses.Lacks(One));
        Assert.Null(movo.Glimpses.Take(One));
    }

    [Fact]
    public async Task The_least_seen_go_when_there_is_no_room_and_come_back_when_somebody_looks()
    {
        await using var first = await Projector.Open();
        await first.Glimpses.Make(One, Film(), default);
        var size = first.Glimpses.Size;
        // Room for two and a half
        await using var movo = await Projector.Open("--Play:GlimpseRoom", $"{size * 5 / 2}");
        foreach (var id in new[] { One, Two })
        {
            await movo.Glimpses.Make(id, Film(), default);
            movo.Clock.Go(TimeSpan.FromHours(2));
        }

        Assert.NotNull(movo.Glimpses.Take(One));
        movo.Clock.Go(TimeSpan.FromHours(2));
        await movo.Glimpses.Make(Three, Film(), default);
        Assert.Equal((true, false, true), (movo.Glimpses.Has(One), movo.Glimpses.Has(Two), movo.Glimpses.Has(Three)));
        Assert.InRange(movo.Glimpses.Size, 1, size * 5 / 2);
        Assert.DoesNotContain($"{Two}.mp4", Left(movo));
        // Not by itself, or the two would take turns every night
        Assert.Equal((false, true), (movo.Glimpses.Lacks(Two), movo.Glimpses.Lacks(Two, true)));
        movo.Glimpses.Miss([One, Two]);
        Assert.Equal([Two], movo.Glimpses.Wanted());

        await using var none = await Projector.Open("--Play:GlimpseRoom", "0");
        Assert.True(none.Glimpses.Off);
        none.Glimpses.Miss([One]);
        Assert.Empty(none.Glimpses.Wanted());
    }

    [Fact]
    public async Task What_can_be_on_a_screen_soon_comes_after_what_is_on_one_and_pushes_nothing_out()
    {
        await using var movo = await Projector.Open();
        await movo.Glimpses.Make(Two, Film(), default);
        movo.Glimpses.Follow([One, Two, "m-101"]);
        movo.Glimpses.Miss([Three]);
        movo.Glimpses.Follow([Three, One, "m-102"]);
        // Two has one already, and nobody is in it twice
        Assert.Equal([Three, One, "m-101", "m-102"], movo.Glimpses.Wanted());

        movo.Glimpses.Follow(Enumerable.Range(200, 60).Select(n => $"m-{n}"));
        Assert.Equal((40, Three), (movo.Glimpses.Wanted().Count, movo.Glimpses.Wanted()[0]));
        movo.Glimpses.Miss(["m-1"]);
        Assert.Equal((40, "m-1", Three), (movo.Glimpses.Wanted().Count, movo.Glimpses.Wanted()[0], movo.Glimpses.Wanted()[1]));

        await using var none = await Projector.Open("--Play:GlimpseRoom", "0");
        none.Glimpses.Follow([One]);
        Assert.Empty(none.Glimpses.Wanted());
    }

    [Fact]
    public async Task Whoever_wants_none_any_more_gets_the_room_back()
    {
        await using var movo = await Projector.Open();
        await movo.Glimpses.Make(One, Film(), default);
        var none = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services, new ConfigurationBuilder().AddInMemoryCollection([new("Play:GlimpseRoom", "0")]).Build());
        Assert.Equal((false, 0, false), (none.Has(One), none.Size, Directory.Exists(movo.Glimpses.Folder)));
    }

    [Fact]
    public void A_series_shows_only_its_first_episode_and_a_film_the_copy_with_the_least_work()
    {
        static HeldFile Of(string path, int height, bool hdr, params EpisodeRef[] episodes) => new(path, 1, new(null, null, height, null, null, hdr, false, null, [], [], [], null, false), episodes);
        Assert.Equal("a", Glimpses.From(new(One, [Of("c", 2160, true), Of("b", 720, false), Of("a", 1080, false)])));
        Assert.Equal("c", Glimpses.From(new(One, [Of("c", 2160, true)])));
        Assert.Equal("s1e1", Glimpses.From(new("s-1", [Of("s2e1", 1080, false, new EpisodeRef(2, 1)), Of("s1e2", 1080, false, new EpisodeRef(1, 2)), Of("s1e1", 2160, true, new EpisodeRef(1, 1), new EpisodeRef(1, 2)), Of("extra", 1080, false, new EpisodeRef(0, 1))])));
        // The first season isn't here
        Assert.Equal("s2e1", Glimpses.From(new("s-1", [Of("s2e1", 1080, false, new EpisodeRef(2, 1)), Of("s2e2", 1080, false, new EpisodeRef(2, 2))])));
        Assert.Null(Glimpses.From(new("s-1", [Of("s1e4", 1080, false, new EpisodeRef(1, 4)), Of("extra", 1080, false, new EpisodeRef(0, 1))])));
        Assert.Null(Glimpses.From(new(One, [])));
    }

    // ---------- When ----------

    sealed class Shelves(params (string Id, string Path)[] films) : ILibrary
    {
        public List<(string Id, string Path)> Films { get; } = [.. films];

        public Task<IReadOnlyList<Holding>> All(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<Holding>>([.. Films.Select(f => new Holding(f.Id, [new HeldFile(f.Path, 1, new(null, null, null, null, null, false, false, null, [], [], [], null, false), [])]))]);
        public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LibraryFolder>>([]);
        public Task<Holding?> Of(string titleId, CancellationToken cancel = default) => throw new NotSupportedException();
        public Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default) => throw new NotSupportedException();
    }

    static (Drawing Drawing, IServiceProvider Services) Quiet(Projector movo, Shelves shelves)
    {
        var services = new ServiceCollection().AddSingleton<ILibrary>(shelves).BuildServiceProvider();
        return (new(movo.Strips, movo.Glimpses, (Engine)movo.Engine, movo.Films, movo.Services.GetRequiredService<Live>(), movo.Clock, services.GetRequiredService<IServiceScopeFactory>(), NullLogger<Drawing>.Instance), services);
    }

    [Fact]
    public async Task What_somebody_looks_at_comes_first_and_then_the_newest_and_they_go_with_the_film()
    {
        var (old, young, seen) = (Copy("g-old.mkv", 30), Copy("g-young.mkv", 2), Copy("g-seen.mkv", 60));
        // No small pictures, so that only the pieces are made here
        await using var movo = await Projector.Open("--Play:StripRoom", "0");
        var shelves = new Shelves((One, old), (Two, young), (Three, seen));
        var (drawing, services) = Quiet(movo, shelves);
        movo.Glimpses.Miss([Three]);
        List<string> order = [];
        var work = drawing.Once(services, default);
        await Soon(() =>
        {
            foreach (var id in new[] { One, Two, Three }) if (movo.Glimpses.Has(id) && !order.Contains(id)) order.Add(id);
            return order.Count > 1 || work.IsCompleted;
        }, "Nothing was made");
        Assert.Equal([Three, Two], order);
        await work.WaitAsync(TimeSpan.FromSeconds(120));
        Assert.True(movo.Glimpses.Has(One));
        Assert.Equal(6, Left(movo).Length);

        shelves.Films.RemoveAll(f => f.Id == One);
        await drawing.Handle(new LibraryChanged([One]), default);
        await drawing.Once(services, default);
        Assert.Equal((false, true, 4), (movo.Glimpses.Has(One), movo.Glimpses.Has(Two), Left(movo).Length));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task It_stops_at_once_when_somebody_starts_a_film_and_begins_again_later(bool converts)
    {
        await using var movo = await Projector.Open("--Play:StripRoom", "0");
        var (drawing, services) = Quiet(movo, new((One, Film())));
        var work = drawing.Once(services, default);
        await Soon(() => Left(movo).Any(f => f.EndsWith(".part", StringComparison.Ordinal)), "It never began");
        var film = await movo.Start(converts ? clips.Film : clips.Mp4, converts ? Projector.Chrome : Projector.AndroidTv, most: converts ? 1500 : null);
        Assert.Equal(converts, film.How is PlayHow.Convert);
        await work.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Empty(Left(movo));
        // Nothing while somebody watches, also what somebody else looks at
        movo.Glimpses.Miss([One]);
        await drawing.Once(services, default);
        Assert.Empty(Left(movo));

        await movo.Engine.End("one");
        await drawing.Once(services, default).WaitAsync(TimeSpan.FromSeconds(120));
        Assert.True(movo.Glimpses.Has(One));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task It_also_stops_when_somebody_goes_on_after_a_long_pause(bool asksForThePicture)
    {
        await using var movo = await Projector.Open("--Play:StripRoom", "0");
        var (drawing, services) = Quiet(movo, new((One, Film())));
        var film = await movo.Start(clips.Mp4, Projector.AndroidTv);
        await drawing.Once(services, default);
        Assert.Empty(Left(movo));
        // They went to cook something, and movo makes use of the time
        movo.Clock.Pass(TimeSpan.FromMinutes(5));
        var work = drawing.Once(services, default);
        await Soon(() => Left(movo).Any(f => f.EndsWith(".part", StringComparison.Ordinal)), "It never began");
        if (asksForThePicture) (await movo.Client.GetAsync(film.Url)).Dispose();
        else Assert.True(movo.Engine.Touch("one"));
        await work.WaitAsync(TimeSpan.FromSeconds(10));
        Assert.Empty(Left(movo));
        Assert.True(movo.Glimpses.Lacks(One));
    }

    [Fact]
    public async Task Movo_remembers_them_after_a_start_and_clears_what_was_left_half_done()
    {
        await using var movo = await Projector.Open();
        await movo.Glimpses.Make(One, Film(), default);
        foreach (var left in new[] { "abc.part", $"{Two}.mp4", $"{Three}.json" }) await File.WriteAllTextAsync(Path.Combine(movo.Glimpses.Folder, left), "{");
        var again = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        Assert.Equal((true, false, false), (again.Has(One), again.Has(Two), again.Has(Three)));
        Assert.Equal((movo.Glimpses.Size, movo.Glimpses.Take(One)!.Value.Mark), (again.Size, again.Take(One)!.Value.Mark));
        Assert.Equal([$"{One}.json", $"{One}.mp4"], Left(movo));
        // A disk that is away is no reason to throw anything away, and neither is a library nobody has read yet
        again.Sweep(new Dictionary<string, string>());
        Assert.True(again.Has(One));
        var elsewhere = clips.In("g-elsewhere.mkv");
        await again.Make(Two, Copy("g-elsewhere.mkv"), default);
        File.Delete(elsewhere);
        again.Sweep(new Dictionary<string, string> { [One] = Film(), [Two] = elsewhere });
        Assert.Equal((true, true), (again.Has(One), again.Has(Two)));
    }
}
