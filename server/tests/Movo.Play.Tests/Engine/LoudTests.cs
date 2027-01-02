using System.Globalization;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;
using static Movo.Play.Tests.Scenes;

namespace Movo.Play.Tests;

/// <summary>What is to be heard in the short pieces of films.</summary>
[Collection(Clips.Name)]
public sealed partial class LoudTests(Clips clips)
{
    const string One = "m-1", Two = "m-2", Three = "m-3";
    /// <summary>A tone that comes and goes a little, as a voice does.</summary>
    static string Voice(int tone, double loud) => $"aevalsrc='{loud.ToString(CultureInfo.InvariantCulture)}*sin(2*PI*{tone}*t)*(0.6+0.4*sin(2*PI*3*t))':s=48000:d=150";

    /// <summary>The drawn film of two and a half minutes, with these sounds. How comes after them.</summary>
    string Film(string name, string[] sounds, params string[] how)
    {
        var (path, plain) = (clips.In(name), clips.In("loud-plain.mkv"));
        if (!File.Exists(plain)) Scenes.Film(clips, "loud-plain.mkv", [new("black", 4), new("words", 6), .. Many(1, 28, 5)]);
        Clips.Make(["-i", plain, .. sounds.SelectMany(s => new[] { "-f", "lavfi", "-i", s }), "-map", "0:v", .. sounds.SelectMany((_, i) => new[] { "-map", $"{i + 1}:a" }), .. how.Contains("-vf") ? (string[])[] : ["-c:v", "copy"], "-c:a", "aac", "-b:a", "96k", .. how, path]);
        return path;
    }

    static async Task<string> Made(Projector movo, string path, Func<IReadOnlyList<PlaySound>, string?>? speaks = null, string id = One)
    {
        Assert.True(await movo.Glimpses.Make(id, path, default, speaks));
        return movo.Glimpses.Take(id)!.Value.File;
    }

    short[] Heard(string piece)
    {
        var raw = clips.In($"{Guid.NewGuid():N}.raw");
        Clips.Make("-i", piece, "-map", "0:a", "-ac", "1", "-f", "s16le", raw);
        return MemoryMarshal.Cast<byte, short>(File.ReadAllBytes(raw)).ToArray();
    }

    /// <summary>How much of this tone is in it.</summary>
    static double Tone(ReadOnlySpan<short> sound, int tone)
    {
        var (sin, cos) = (0d, 0d);
        for (var i = 0; i < sound.Length; i++)
        {
            var (s, c) = Math.SinCos(2 * Math.PI * tone * i / 48000d);
            (sin, cos) = (sin + sound[i] * s, cos + sound[i] * c);
        }

        return 2 * Math.Sqrt(sin * sin + cos * cos) / sound.Length / 32768;
    }

    /// <summary>What ffmpeg's own measure says.</summary>
    static (double Loud, double Peak) Measured(string piece)
    {
        var (_, said) = Clips.Run("ffmpeg", ["-hide_banner", "-nostats", "-i", piece, "-map", "0:a", "-af", "ebur128=peak=true:framelog=quiet", "-f", "null", "-"], out _);
        double Last(Regex what) => double.Parse(what.Matches(said)[^1].Groups[1].Value, CultureInfo.InvariantCulture);
        return (Last(Integrated()), Last(Peak()));
    }

    [GeneratedRegex(@"I:\s+(-?[\d.]+) LUFS")] private static partial Regex Integrated();
    [GeneratedRegex(@"Peak:\s+(-?[\d.]+) dBFS")] private static partial Regex Peak();

    static double Length(string piece, string stream) => double.Parse(Projector.Probe(piece, "stream=duration").Split(' ')[stream is "v" ? 0 : 1], CultureInfo.InvariantCulture);
    static double Share(ReadOnlySpan<short> s, int from, int count) { var most = 0; foreach (var v in s.Slice(from, count)) most = Math.Max(most, Math.Abs((int)v)); return most / 32768d; }

    [Theory]
    [InlineData("mkv", "ac3", "0")]
    // A sound that begins before the picture, and times that don't begin at zero
    [InlineData("ts", "aac", "0")]
    [InlineData("mp4", "aac", "0.4")]
    public async Task Flashes_and_beeps_stay_together(string kind, string codec, string late)
    {
        // Every 2.5 seconds a corner gets white for a quarter of a second, and meanwhile it beeps
        var path = Film($"heard-beeps.{kind}", ["aevalsrc='0.3*sin(2*PI*880*t)*lt(mod(t,2.5),0.25)':s=48000:d=150"], ["-vf", "fps=24,drawbox=x=0:y=0:w=60:h=60:c=black:t=fill,drawbox=x=0:y=0:w=60:h=60:c=white:t=fill:enable='lt(mod(t+0.001,2.5),0.25)'", "-c:v", "libx264", "-preset", "ultrafast", "-g", "48",
            "-c:a", codec, "-ac", codec is "ac3" ? "6" : "2", "-af", $"atrim=start={late},asetpts=PTS", .. kind is "ts" ? (string[])["-output_ts_offset", "1000"] : []]);
        await using var movo = await Projector.Open();
        var file = await Made(movo, path);
        Assert.Equal("h264 aac", Projector.Probe(file, "stream=codec_name"));
        Assert.Equal("48000 2 stereo", Projector.Probe(file, "stream=sample_rate,channels,channel_layout"));
        var raw = clips.In($"{Guid.NewGuid():N}.raw");
        Clips.Make("-i", file, "-map", "0:v", "-vf", "crop=8:8:8:8,format=gray", "-fps_mode", "passthrough", "-f", "rawvideo", raw);
        var (light, sound) = (File.ReadAllBytes(raw).Chunk(64).Select(c => c.Average(b => b)).ToList(), Heard(file));
        // By the times in the file, as a TV reads it
        Clips.Run("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "frame=pts_time", "-of", "csv=p=0", file], out var said);
        var times = said.Split((char[])['\n', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(t => double.Parse(t, CultureInfo.InvariantCulture)).ToList();
        Assert.Equal((light.Count, 0), (times.Count, times[0]));
        Assert.True(times[1] < 0.09, $"The first picture stands for {times[1]} s");
        var flashes = Enumerable.Range(1, light.Count - 1).Where(i => light[i] > 200 && light[i - 1] < 200).Select(i => times[i]).ToList();
        // A beep begins where five milliseconds are loud and the twenty before were not
        List<double> beeps = [];
        for (var i = 960; i + 240 < sound.Length; i += 24)
            if (Share(sound, i, 240) > 0.05 && Share(sound, i - 960, 950) < 0.03 && (beeps.Count == 0 || i / 48000d - beeps[^1] > 1)) beeps.Add((i + 240) / 48000d);
        Assert.InRange(flashes.Count, 6, 8);
        // One right at the beginning or the end is only half there
        var both = flashes.Where(f => f > 0.5 && f < 19).Select(f => (Flash: f, Beep: beeps.MinBy(b => Math.Abs(b - f)))).ToList();
        Assert.All(both, b => Assert.True(Math.Abs(b.Beep - b.Flash) < 0.03, $"The flash at {b.Flash:0.000} s and the beep at {b.Beep:0.000} s"));
        Assert.InRange(Math.Abs(Length(file, "v") - Length(file, "a")), 0, 0.05);
    }

    [Fact]
    public async Task Each_piece_is_as_loud_as_the_next_and_none_clicks()
    {
        await using var movo = await Projector.Open();
        List<(double Loud, double Peak)> all = [];
        foreach (var (name, loud) in new[] { ("soft", 0.05), ("middle", 0.1), ("loud", 0.95) })
        {
            var file = await Made(movo, Film($"heard-{name}.mkv", [Voice(700, loud)]));
            all.Add(Measured(file));
            var sound = Heard(file);
            // It comes up from nothing and goes back there
            Assert.True(Share(sound, 0, 240) < 0.01 && Share(sound, 24000, 24000) > 0.05 && Share(sound, sound.Length - 1200, 1200) < 0.02, $"{name}: {Share(sound, 0, 240)}, {Share(sound, 24000, 24000)}, {Share(sound, sound.Length - 1200, 1200)}");
        }

        Assert.All(all, m => Assert.InRange(m.Loud, -21, -19));
        // It crackles from 0 on. AAC adds a little of its own, and how much depends on the ffmpeg
        Assert.All(all, m => Assert.True(m.Peak < -1.5, $"{m.Peak} dB"));

        // Shots over a low murmur: what bangs is held down, and the rest doesn't get softer for it
        var bangs = await Made(movo, Film("heard-bangs.mkv", ["aevalsrc='0.06*sin(2*PI*500*t)+0.9*sin(2*PI*1200*t)*lt(mod(t,4),0.03)':s=48000:d=150"]));
        Assert.True(Measured(bangs).Peak < -1.5, $"{Measured(bangs).Peak} dB");
    }

    [Fact]
    public void It_measures_as_ffmpeg_does()
    {
        foreach (var what in new[] { "aevalsrc='0.1*sin(2*PI*997*t)|0.1*sin(2*PI*997*t)':s=48000:d=10", "anoisesrc=a=0.05:c=pink:r=48000:d=10:s=7,aformat=channel_layouts=stereo", "aevalsrc='0.2*sin(2*PI*60*t)*gt(t,5)|0.01*sin(2*PI*5000*t)':s=48000:d=10" })
        {
            var (wav, raw) = (clips.In($"{Guid.NewGuid():N}.wav"), clips.In($"{Guid.NewGuid():N}.raw"));
            Clips.Make("-f", "lavfi", "-i", what, wav);
            Clips.Make("-i", wav, "-af", "volume=0.25", "-f", "s16le", raw);
            Assert.InRange(Loud.Of(File.ReadAllBytes(raw))!.Value - Measured(wav).Loud, -0.3, 0.3);
        }

        Assert.Null(Loud.Of(new byte[48000 * 4 * 5]));
        Assert.Equal((1, 0, Loud.Most, -12), (Loud.Quiet(new byte[48000 * 4 * 5]), Loud.By(null), Loud.By(-60), Loud.By(-8)));
    }

    [Fact]
    public async Task A_voice_from_the_middle_stays_clear_of_what_is_behind()
    {
        // Each of the six is as loud as the next: the voice in the middle, something else behind, and a hum from below
        var path = Film("heard-six.mkv", ["aevalsrc='0.01*sin(2*PI*400*t)|0.01*sin(2*PI*400*t)|0.1*sin(2*PI*1000*t)|0.1*sin(2*PI*50*t)|0.1*sin(2*PI*2000*t)|0.1*sin(2*PI*2000*t)':c=5.1:s=48000:d=150"], "-c:a", "flac");
        await using var movo = await Projector.Open();
        var sound = Heard(await Made(movo, path)).AsSpan(48000, 48000 * 15);
        var (voice, behind, hum) = (Tone(sound, 1000), Tone(sound, 2000), Tone(sound, 50));
        Assert.InRange(voice / behind, 1.8, 2.3);
        Assert.True(hum < voice / 50, $"{hum} of {voice}");
    }

    [Fact]
    public async Task It_is_the_sound_that_most_people_here_would_hear_and_never_one_about_the_film()
    {
        var path = Film("heard-many.mkv", [Voice(300, 0.1), Voice(500, 0.1), Voice(700, 0.1), Voice(900, 0.1), Voice(1100, 0.1)],
            "-metadata:s:a:0", "language=eng", "-metadata:s:a:0", "title=Commentary with the director", "-metadata:s:a:1", "language=hun", "-metadata:s:a:1", "title=Hungarian AD", "-metadata:s:a:2", "language=eng", "-metadata:s:a:3", "language=hun",
            "-metadata:s:a:4", "language=hun", "-disposition:a", "0", "-disposition:a:4", "visual_impaired", "-disposition:a:0", "default");
        await using var movo = await Projector.Open();
        int Which(string file) => new[] { 300, 500, 700, 900, 1100 }.MaxBy(t => Tone(Heard(file).AsSpan(48000, 48000), t));
        IReadOnlyList<PlaySound>? offered = null;
        ChoiceRow Chose(string? sound, bool describes = false) => new() { PersonId = "x", TitleId = "", Sound = sound, Describes = describes };
        int For(Household home) => Which(Made(movo, path, all => Watching.ForMost(offered = all, home)).Result);

        Assert.Equal(900, For(new([Chose("Hungarian"), Chose("Hungarian", true), Chose("English")], "English")));
        Assert.Equal(["in-3", "in-4"], offered!.Select(s => s.Id));
        Assert.Equal(700, For(new([Chose("Hungarian"), null, null], "English")));
        Assert.Equal(900, For(new([Chose("German"), null], "Hungarian")));
        // Nobody knows anything, and the file begins with somebody who talks about the film
        Assert.Equal(700, For(new([], null)));
        Assert.Equal(700, Which(await Made(movo, path)));

        // Only such ones: then rather none
        var only = Film("heard-only.mkv", [Voice(300, 0.1)], "-metadata:s:a:0", "title=Commentary");
        Assert.Equal("video", Projector.Probe(await Made(movo, only), "stream=codec_type"));
    }

    [Theory]
    [InlineData("lt(mod(t,100),50)")]
    [InlineData("gt(mod(t,100),50)")]
    public async Task A_place_where_nobody_speaks_is_only_taken_when_there_is_no_other(string when)
    {
        // Long enough for several places, and somebody speaks for fifty seconds and is silent for fifty
        var (whole, path) = (clips.In("heard-long.mkv"), clips.In($"heard-half-{when[0]}.mkv"));
        Film("heard-before.mkv", [Voice(700, 0.1)]);
        if (!File.Exists(whole)) Clips.Make("-stream_loop", "5", "-i", clips.In("loud-plain.mkv"), "-map", "0:v", "-c", "copy", whole);
        Clips.Make("-i", whole, "-f", "lavfi", "-i", $"aevalsrc='0.1*sin(2*PI*700*t)*{when}':s=48000:d=900", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", path);
        await using var movo = await Projector.Open();
        var sound = Heard(await Made(movo, path));
        var loud = Enumerable.Range(0, sound.Length / 24000).Count(i => Share(sound, i * 24000, 24000) > 0.05);
        Assert.True(loud >= 19, $"Only {loud} of {sound.Length / 24000} halves of a second have a sound");
        // A film in which nobody says anything still has its piece
        var silent = await Made(movo, Film("heard-nothing.mkv", ["anullsrc=r=48000:cl=stereo:d=150"]), id: Two);
        Assert.Equal("h264 aac", Projector.Probe(silent, "stream=codec_name"));
        Assert.Equal(0, Share(Heard(silent), 0, 48000 * 18));
    }

    [Fact]
    public async Task A_good_picture_is_worth_more_than_a_sound()
    {
        // Something happens in silence, and then somebody speaks for a long time while nothing moves
        var (plain, path) = (Scenes.Film(clips, "heard-dull-plain.mkv", [.. Many(1, 10, 5), new("still", 50, 40), .. Many(50, 10, 5), new("still", 50, 41)]), clips.In("heard-dull.mkv"));
        Clips.Make("-i", plain, "-f", "lavfi", "-i", "aevalsrc='0.1*sin(2*PI*700*t)*gt(mod(t,100),50)':s=48000:d=200", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", path);
        await using var movo = await Projector.Open();
        var sound = Heard(await Made(movo, path));
        Assert.True(Enumerable.Range(0, sound.Length / 24000).Count(i => Share(sound, i * 24000, 24000) > 0.05) < 20, "It took the place where nothing moves");
    }

    [Fact]
    public async Task Whoever_starts_a_film_doesnt_cost_the_finished_piece_its_place()
    {
        await using var movo = await Projector.Open();
        var path = Film("heard-before.mkv", [Voice(700, 0.1)]);
        Older(movo, One, path);
        var all = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        // A screen shows the old one right now, so the new one waits
        Assert.Equal("old", Old(all, One));
        using var stop = new CancellationTokenSource();
        var work = all.Make(One, path, stop.Token);
        // Finished is when there is a whole piece and ffmpeg has had nothing to do for a while
        for (var (i, calm) = (0, 0); calm < 30; i++)
        {
            Assert.True(i < 2400 && !work.IsCompleted, "It didn't wait");
            calm = movo.Programs.Running == 0 && Directory.GetFiles(all.Folder, "*.part").Any(p => File.ReadAllBytes(p).AsSpan() is { Length: > 100_000 } whole && whole[4..8].SequenceEqual("ftyp"u8)) ? calm + 1 : 0;
            await Task.Delay(50);
        }

        Assert.Equal((false, "old"), (work.IsCompleted, new FileInfo(Path.Combine(all.Folder, $"{One}.mp4")).Length == 11 ? "old" : "new"));
        await stop.CancelAsync();
        Assert.True(await work.WaitAsync(TimeSpan.FromSeconds(30)));
        Assert.Equal(("new", false), (Old(all, One), all.Mute(One)));
    }

    [Fact]
    public async Task A_wild_film_keeps_its_sound_when_it_becomes_lighter()
    {
        var path = Film("heard-wild-loud.mkv", [Voice(700, 0.1)], "-vf", "scale=960:540,noise=alls=60:allf=t", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "26", "-g", "24");
        await using var movo = await Projector.Open();
        var file = await Made(movo, path);
        Assert.Equal("h264 aac", Projector.Probe(file, "stream=codec_name"));
        Assert.InRange(int.Parse(Projector.Probe(file, "format=bit_rate"), null), 1_200_000, 2_100_000);
        Assert.InRange(Measured(file).Loud, -21, -19);
        Assert.InRange(Math.Abs(Length(file, "v") - Length(file, "a")), 0, 0.05);
        Assert.InRange(double.Parse(Projector.Probe(file, "format=start_time"), CultureInfo.InvariantCulture), -0.03, 0.03);
    }

    [Fact]
    public async Task A_sound_that_nobody_can_read_doesnt_cost_the_film_its_piece()
    {
        if (OperatingSystem.IsWindows()) return;
        var broken = clips.In("heard-deaf.sh");
        await File.WriteAllTextAsync(broken, "#!/bin/sh\ncase \"$*\" in *aresample*) exit 1;; esac\nexec ffmpeg \"$@\"\n");
        File.SetUnixFileMode(broken, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        await using var movo = await Projector.Open("--Play:Ffmpeg", broken);
        Assert.Equal("video", Projector.Probe(await Made(movo, Film("heard-deaf.mkv", [Voice(700, 0.1)])), "stream=codec_type"));
        Assert.Equal((false, false), (movo.Glimpses.Mute(One), movo.Glimpses.Lacks(One, true)));
    }

    // ---------- Those from before ----------

    /// <summary>A piece as a movo made it that knew no sound.</summary>
    static void Older(Projector movo, string id, string path, int days = 0)
    {
        Directory.CreateDirectory(movo.Glimpses.Folder);
        var (of, file) = (new FileInfo(path), Path.Combine(movo.Glimpses.Folder, $"{id}.json"));
        File.WriteAllText(Path.Combine(movo.Glimpses.Folder, $"{id}.mp4"), "the old one");
        File.WriteAllText(file, $$"""{"end":"made","of":"{{Ids.Hash(path)[..32]}}","size":{{of.Length}},"time":{{of.LastWriteTimeUtc.Ticks}},"bytes":11,"tries":0,"again":null}""");
        File.SetLastWriteTimeUtc(file, DateTime.UtcNow.AddDays(-days));
    }

    static string? Old(Glimpses all, string id) => all.Take(id) is var (file, _) && new FileInfo(file).Length == 11 ? "old" : all.Has(id) ? "new" : null;

    [Fact]
    public async Task One_without_sound_stays_until_the_new_one_is_there_and_is_made_again_once()
    {
        await using var movo = await Projector.Open();
        var (loud, mute) = (Film("heard-before.mkv", [Voice(700, 0.1)]), clips.In("loud-plain.mkv"));
        foreach (var (id, path) in new[] { (One, loud), (Two, mute), (Three, loud) }) Older(movo, id, path, 3);
        var all = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        all.Sweep(new Dictionary<string, string> { [One] = loud, [Two] = mute, [Three] = loud });
        Assert.Equal((true, true, false), (all.Mute(One), all.Has(One), all.Lacks(One, true)));
        // Stopped in the middle the old one is still there
        using var stop = new CancellationTokenSource(200);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => all.Make(One, loud, stop.Token));
        Assert.Equal(("old", true), (Old(all, One), all.Mute(One)));

        movo.Clock.Pass(TimeSpan.FromMinutes(1));
        Assert.True(await all.Make(One, loud, default));
        Assert.Equal(("new", false, false), (Old(all, One), all.Mute(One), all.Lacks(One, true)));
        Assert.Contains("\"sound\":true", await File.ReadAllTextAsync(Path.Combine(all.Folder, $"{One}.json")), StringComparison.Ordinal);
        // The film has none. It is looked at once, and then that is known for good
        Assert.True(await all.Make(Two, mute, default));
        // When somebody saw it last didn't change with it
        Assert.InRange(DateTime.UtcNow - File.GetLastWriteTimeUtc(Path.Combine(all.Folder, $"{Two}.json")), TimeSpan.FromDays(2.9), TimeSpan.FromDays(3.1));
        Assert.Equal(("new", false), (Old(all, Two), all.Mute(Two)));
        var later = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        Assert.Equal((false, false, true), (later.Mute(One), later.Mute(Two), later.Mute(Three)));
        Assert.DoesNotContain(Directory.GetFiles(all.Folder), f => f.EndsWith(".part", StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_old_one_stays_for_good_when_no_new_one_can_be_made()
    {
        if (OperatingSystem.IsWindows()) return;
        var path = Film("heard-before.mkv", [Voice(700, 0.1)]);
        var full = clips.In("heard-full.sh");
        await File.WriteAllTextAsync(full, "#!/bin/sh\ncase \"$*\" in *libx264*) exit 1;; esac\nexec ffmpeg \"$@\"\n");
        File.SetUnixFileMode(full, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        await using var movo = await Projector.Open("--Play:Ffmpeg", full);
        Older(movo, One, path);
        var all = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        for (var n = 1; n <= 3; n++)
        {
            Assert.True(all.Mute(One));
            Assert.True(await all.Make(One, path, default));
            Assert.Equal(("old", false, false), (Old(all, One), all.Mute(One), all.Lacks(One, true)));
            movo.Clock.Go(TimeSpan.FromDays(31));
        }

        Assert.Equal(("old", false), (Old(all, One), all.Mute(One)));
    }

    [Fact]
    public async Task Those_on_Home_come_first_and_then_the_one_that_was_seen_last()
    {
        await using var movo = await Projector.Open();
        var path = Film("heard-before.mkv", [Voice(700, 0.1)]);
        Older(movo, One, path, 9);
        Older(movo, Two, path, 1);
        Older(movo, Three, path, 5);
        var all = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        Assert.Equal([Two, Three, One], all.Mutes());
        // What has no piece at all is worth more than sound for one that has
        all.Miss([One, "m-9", Three]);
        Assert.Equal(["m-9", One, Three], all.Wanted());
    }

    sealed class Shelves(params (string Id, string Path)[] films) : ILibrary
    {
        public Task<IReadOnlyList<Holding>> All(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<Holding>>([.. films.Select(f => new Holding(f.Id, [new HeldFile(f.Path, 1, new(null, null, null, null, null, false, false, null, [], [], [], null, false), [])]))]);
        public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LibraryFolder>>([]);
        public Task<Holding?> Of(string titleId, CancellationToken cancel = default) => throw new NotSupportedException();
        public Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default) => throw new NotSupportedException();
    }

    [Fact]
    public async Task First_the_ones_without_sound_and_then_preview_pictures_and_pieces_take_turns()
    {
        string Copy(string name, int days) { File.Copy(Film("heard-before.mkv", [Voice(700, 0.1)]), clips.In(name), true); File.SetLastWriteTimeUtc(clips.In(name), DateTime.UtcNow.AddDays(-days)); return clips.In(name); }
        var (old, young, before) = (Copy("heard-turn-old.mkv", 30), Copy("heard-turn-young.mkv", 2), Copy("heard-turn-before.mkv", 60));
        await using var movo = await Projector.Open();
        Older(movo, Three, before);
        var glimpses = ActivatorUtilities.CreateInstance<Glimpses>(movo.Services);
        var services = new ServiceCollection().AddSingleton<ILibrary>(new Shelves((One, old), (Two, young), (Three, before))).BuildServiceProvider();
        var drawing = new Drawing(movo.Strips, glimpses, (Engine)movo.Engine, movo.Films, movo.Services.GetRequiredService<Live>(), movo.Clock, services.GetRequiredService<IServiceScopeFactory>(), NullLogger<Drawing>.Instance);
        List<string> order = [];
        var work = drawing.Once(services, default);
        while (!work.IsCompleted)
        {
            foreach (var (what, done) in new[] { ("sound", !glimpses.Mute(Three)), ("pictures 2", !movo.Strips.Lacks(young)), ("piece 2", glimpses.Has(Two)), ("pictures 1", !movo.Strips.Lacks(old)), ("piece 1", glimpses.Has(One)), ("pictures 3", !movo.Strips.Lacks(before)) })
                if (done && !order.Contains(what)) order.Add(what);
            await Task.Delay(5);
        }

        await work;
        Assert.Equal(["sound", "pictures 2", "piece 2", "pictures 1", "piece 1", "pictures 3"], order.Concat(movo.Strips.Lacks(before) ? [] : new[] { "pictures 3" }).Distinct());
    }
}
