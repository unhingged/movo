using System.Globalization;
using System.Runtime.InteropServices;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>Even sound in real films: made only when somebody asks, and it does what it says for every number of speakers.</summary>
[Collection(Clips.Name)]
public sealed class EveningTests(Clips clips)
{
    static readonly PlayScreen Chrome = Projector.Chrome with { Evens = true }, AppleTv = Projector.AppleTv with { Evens = true }, AndroidTv = Projector.AndroidTv with { Evens = true };

    static Picture Picture(string codec = "h264") => new(0, codec, null, 40, 8, 1920, 1080, 24, Light.Normal, null, 6, Light.Normal, true, false);
    static Sound Sound(string codec, int channels = 6, int index = 1) => new(index, codec, null, channels, 48000, 640_000, 0, null, "English", null, index is 1, false, false);
    static Facts Film(string container, string codec, params Sound[] sounds) => new("matroska", container, 6000, 6000, 10_000_000, Picture(codec), sounds, [], [], 0);
    static Order Of(Facts film, PlayScreen screen, PlayEven even = PlayEven.Off, int? most = null, bool cuts = true, bool apart = false) => Choice.Of(film, screen, new(0, Most: most, Even: even), cuts, false, apart)!;

    // ---------- What movo decides ----------

    /// <summary>What a released movo says to ffmpeg, word for word. Whoever doesn't turn it on gets exactly that.</summary>
    [Fact]
    public void Without_it_ffmpeg_hears_the_same_words_as_ever()
    {
        string Said(Sound s, Voice v) => string.Join(' ', Making.Heard("/f.mkv", Film("mkv", "h264", s), v, 0));
        Assert.Contains("-map 0:1 -c:a copy -output_ts_offset", Said(Sound("ac3"), new(Sound("ac3"), Way.Copy, 6)), StringComparison.Ordinal);
        Assert.Contains("-map 0:1 -af aresample=48000:async=1:min_hard_comp=0.1:first_pts=0,apad -ac 6 -c:a eac3 -b:a 640k -output_ts_offset", Said(Sound("dts"), new(Sound("dts"), Way.Eac3, 6)), StringComparison.Ordinal);
        Assert.Contains("-map 0:1 -af aresample=48000:async=1:min_hard_comp=0.1:first_pts=0,apad -ac 2 -c:a aac -b:a 192k -output_ts_offset", Said(Sound("mp3", 2), new(Sound("mp3", 2), Way.Aac, 2)), StringComparison.Ordinal);
        Assert.DoesNotContain("-drc_scale", Said(Sound("ac3"), new(Sound("ac3"), Way.Eac3, 6)), StringComparison.Ordinal);
    }

    /// <summary>
    /// ffmpeg follows the loudness that is written into Dolby sound, and Apple's player doesn't. So where a step stands beside the untouched sound, it's left out. Where movo makes the sound anew
    /// either way, it's in both, or a little even would be less even than not at all.
    /// </summary>
    [Fact]
    public void Dolbys_own_loudness_is_only_left_out_where_the_screen_gets_it_untouched()
    {
        bool Out(PlayScreen screen, PlayEven even, int? most = null)
        {
            var film = Film("mkv", "h264", Sound("ac3"));
            var order = Of(film, screen with { Evens = true }, even, most);
            return Making.Heard("/f.mkv", film, order.Voices.Single(v => v.Even == even), 0).Contains("-drc_scale");
        }

        foreach (var even in new[] { PlayEven.Little, PlayEven.Lot })
        {
            Assert.True(Out(Projector.AppleTv, even));
            Assert.False(Out(Projector.Chrome, even));
            Assert.False(Out(Projector.AppleTv, even, 1500));
        }

        Assert.False(Out(Projector.Chrome, PlayEven.Off));
        Assert.False(Out(Projector.AppleTv, PlayEven.Off));
    }

    /// <summary>
    /// The whole command of movo 0.5.1 for every kind of sound, and what an app from before gets now. Two things are meant to be different: two channels that movo makes of more, where voices keep
    /// their place, and a sound with another rate, which begins at the right place.
    /// </summary>
    [Fact]
    public void An_app_from_before_gets_the_same_commands_except_for_two_repairs()
    {
        static string Was(Facts f, Voice v, double at)
        {
            var from = v.Way is Way.Copy ? Math.Max(0, at - 0.2) : at;
            return (from > 0 ? $"-copyts -ss {from.ToString("0.######", CultureInfo.InvariantCulture)}" : "-copyts") + $" {string.Join(' ', Programs.In("/f.mkv", f.Form))} -map 0:{v.Sound.Index} "
                + (v.Way is Way.Copy ? "-c:a copy" : $"-af aresample=48000:async=1:min_hard_comp=0.1:first_pts={Math.Round(at * 48000):0},apad -ac {v.Channels} "
                    + (v.Way is Way.Eac3 ? "-c:a eac3 -b:a 640k" : $"-c:a aac -b:a {(v.Channels > 2 ? "384k" : v.Channels == 2 ? "192k" : "96k")}"))
                + " -output_ts_offset 10 -map_metadata -1 -map_chapters -1 -f mp4 -use_editlist 0 -avoid_negative_ts disabled -movflags +frag_every_frame+delay_moov+default_base_moof+frag_discont pipe:1";
        }

        // What a browser says when nothing else worked
        var plain = new PlayScreen(ScreenKind.Browser, ["hls"], [new("h264", 8, 1080)], [], [new("aac", 2)]);
        var (same, mixed, moved) = (0, 0, 0);
        foreach (var screen in new[] { plain, Projector.Chrome, Projector.AppleTv, Projector.AndroidTv })
        foreach (var codec in new[] { "aac", "ac3", "eac3", "dts", "truehd", "flac", "opus", "mp3", "pcm_s16le" })
        foreach (var channels in new[] { 1, 2, 6, 8 })
        foreach (var rate in new[] { 48000, 44100 })
        foreach (int? most in new int?[] { null, 1500 })
        foreach (var at in new[] { 0, 200.064 })
        {
            var film = Film("mkv", "h264", Sound(codec, channels) with { Rate = rate });
            foreach (var v in Of(film, screen, most: most).Voices)
            {
                var (was, now) = (Was(film, v, at), string.Join(' ', Making.Heard("/f.mkv", film, v, at)));
                if (v.Way is not Way.Copy && v.Channels is 2 && channels > 2)
                {
                    mixed++;
                    Assert.Contains("pan=stereo|c0=FL+1.1207*FC+0.7071*SL", now, StringComparison.Ordinal);
                }
                else if (v.Way is not Way.Copy && rate is not 48000)
                {
                    moved++;
                    Assert.Equal(was.Replace("aresample=48000:async", "aresample=48000,aresample=async", StringComparison.Ordinal), now);
                }
                else
                {
                    same++;
                    Assert.Equal(was, now);
                }
            }
        }

        Assert.True(same > 200 && mixed > 50 && moved > 50, $"{same} {mixed} {moved}");
    }

    [Fact]
    public void A_screen_that_does_not_know_it_gets_the_same_list_as_ever()
    {
        foreach (var screen in new[] { Projector.Chrome, Projector.AppleTv, Projector.AndroidTv })
        {
            var film = Film("mkv", "h264", Sound("dts"), Sound("aac", 2, 2));
            var (old, wished) = (Of(film, screen), Of(film, screen, PlayEven.Lot));
            Assert.Null(wished.Even);
            Assert.Equal(2, old.Voices.Count);
            Assert.Equal(old.Voices, wished.Voices);
            Assert.Equal(old.Why, wished.Why);
        }
    }

    [Fact]
    public void Every_sound_stands_in_the_list_three_times_in_the_same_order()
    {
        var order = Of(Film("mkv", "h264", Sound("eac3"), Sound("aac", 2, 2)), AppleTv, PlayEven.Little);
        Assert.Equal(["in-1", "in-2", "in-1-little", "in-2-little", "in-1-lot", "in-2-lot"], order.Voices.Select(v => v.Id));
        // Six speakers stay six, and only what somebody turned on is made anew
        Assert.Equal([(Way.Copy, 6), (Way.Copy, 2), (Way.Eac3, 6), (Way.Aac, 2), (Way.Eac3, 6), (Way.Aac, 2)], order.Voices.Select(v => (v.Way, v.Channels)));
        Assert.Equal((PlayHow.Repack, true, "in-1-little"), (order.How, order.Copy, order.Heard));
        Assert.Contains("Even sound is on, so movo makes the sound anew.", order.Why);
    }

    [Fact]
    public void A_film_that_plays_as_it_is_goes_in_parts_only_while_somebody_uses_it()
    {
        var film = Film("mkv", "h264", Sound("eac3"));
        var off = Of(film, AndroidTv);
        Assert.Equal((PlayHow.AsIs, PlayEven.Off, false), (off.How, off.Even, off.Apart));
        var on = Of(film, AndroidTv, PlayEven.Lot);
        Assert.Equal((PlayHow.Repack, PlayEven.Lot, true), (on.How, on.Even, on.Apart));
        Assert.Equal(["Even sound is on, so movo makes the sound anew. The picture stays as it is."], on.Why);
        // Turned off again, it goes on without a stop, and the sound is the one of the file
        var back = Of(film, AndroidTv, apart: on.Apart);
        Assert.Equal((PlayHow.Repack, PlayEven.Off, true, Way.Copy), (back.How, back.Even, back.Apart, back.Voices[0].Way));
    }

    [Theory]
    [InlineData("mpeg4", true)]
    [InlineData("h264", false)]
    public void No_picture_is_made_anew_only_for_the_sound(string codec, bool cuts)
    {
        var screen = AndroidTv with { Video = [new("h264", 8, 2160), new("mpeg4", 8, 1080)] };
        var order = Of(Film("mkv", codec, Sound("eac3")), screen, PlayEven.Lot, cuts: cuts);
        Assert.Equal((PlayHow.AsIs, (PlayEven?)null), (order.How, order.Even));
        // Where a new picture is needed anyway, it can be
        Assert.Equal((PlayHow.Convert, PlayEven.Lot), Of(Film("mkv", codec, Sound("eac3")), screen, PlayEven.Lot, most: 2000, cuts: cuts) is var small ? (small.How, small.Even) : default);
    }

    [Fact]
    public void A_film_without_sound_has_nothing_to_choose_and_a_slow_line_stays_slow()
    {
        Assert.Null(Of(Film("mp4", "h264"), Chrome, PlayEven.Lot).Even);
        Assert.All(Of(Film("mkv", "h264", Sound("dts")), AppleTv, PlayEven.Lot, most: 2000).Voices, v => Assert.Equal((Way.Aac, 2), (v.Way, v.Channels)));
    }

    /// <summary>In one list with the picture there is only one sound, so another step needs another address, as another language does.</summary>
    [Fact]
    public void In_one_list_with_the_picture_there_is_only_the_chosen_one()
    {
        var hdr = new Facts("matroska", "mkv", 6000, 6000, 10_000_000, Picture("hevc") with { Bits = 10, Light = Light.Hdr10, Under = Light.Hdr10 }, [Sound("eac3"), Sound("aac", 2, 2)], [], [], 0);
        var screen = AppleTv with { Hdr = [], Calms = true };
        Assert.Equal(["in-1"], Of(hdr, screen).Voices.Select(v => v.Id));
        Assert.Equal(["in-1-lot"], Of(hdr, screen, PlayEven.Lot) is { One: true } one ? one.Voices.Select(v => v.Id) : []);
    }

    // ---------- What comes out ----------

    /// <summary>
    /// Twelve seconds in which somebody talks quietly, and then twelve of loud music, in every form a film has. The voice is a sound that only the middle has, or both sides alike when there is no
    /// middle.
    /// </summary>
    string Scene(string layout, string codec)
    {
        var path = clips.In($"scene-{layout.Replace('(', '-').TrimEnd(')')}-{codec}.mkv");
        if (File.Exists(path)) return path;
        const string voice = "0.06*sin(2*PI*700*t)*(0.6+0.4*sin(2*PI*3*t))*lt(t\\,12)", loud = "0.45*(random(%)*2-1)*gte(t\\,12)";
        string Loud(int n) => loud.Replace("%", n.ToString(System.Globalization.CultureInfo.InvariantCulture), StringComparison.Ordinal);
        string[] all = layout switch
        {
            "mono" => [$"{voice}+{Loud(0)}"],
            "stereo" => [$"{voice}+{Loud(0)}", $"{voice}+{Loud(1)}"],
            "7.1" => [Loud(0), Loud(1), voice, "0", Loud(2), Loud(3), Loud(4), Loud(5)],
            _ => [Loud(0), Loud(1), voice, "0", Loud(2), Loud(3)],
        };
        Clips.Make("-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=24", "-f", "lavfi", "-i", $"aevalsrc={string.Join('|', all)}:c={layout}:s=48000:d=24", "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
            "-g", "48", "-c:a", codec, path);
        return path;
    }

    static float[] Wave(string path, double from, double lasts)
    {
        var raw = Path.ChangeExtension(path, $"{from}.raw");
        // Times begin at ten seconds in what movo sends
        Clips.Make("-copyts", "-i", path, "-af", FormattableString.Invariant($"atrim=start={from + 10}:duration={lasts}"), "-f", "f32le", raw);
        var all = MemoryMarshal.Cast<byte, float>(File.ReadAllBytes(raw)).ToArray();
        File.Delete(raw);
        Assert.NotEmpty(all);
        return all;
    }

    /// <summary>By how many seconds the second one comes later than the first, up to a tenth. It fails when they aren't the same sound at all.</summary>
    static double Later(float[] one, float[] two, int channels)
    {
        const int Most = 4800;
        float[] Left(float[] all) => [.. all.Where((_, i) => i % channels == 0)];
        var (a, b) = (Left(one), Left(two));
        var n = Math.Min(a.Length, b.Length) - 2 * Most;
        double Alike(int by)
        {
            double both = 0, first = 0, second = 0;
            for (var i = Most; i < Most + n; i++) (both, first, second) = (both + a[i] * b[i + by], first + a[i] * a[i], second + b[i + by] * b[i + by]);
            return both / Math.Sqrt(first * second + 1e-12);
        }

        var (most, at) = Enumerable.Range(-Most, 2 * Most + 1).AsParallel().Select(by => (Alike(by), by)).Max();
        Assert.True(most > 0.5, $"They aren't the same sound: {most:0.00}");
        return at / 48000d;
    }

    /// <summary>How loud each channel is between two times, in dB, and all of them together at the end.</summary>
    static double[] Levels(string path, double from, double lasts)
    {
        var channels = int.Parse(Projector.Probe(path, "stream=channels").Split(' ')[0], System.Globalization.CultureInfo.InvariantCulture);
        var all = Wave(path, from, lasts);
        var powers = Enumerable.Range(0, channels).Select(c => all.Where((_, i) => i % channels == c).Average(x => (double)x * x)).ToArray();
        return [.. powers.Append(powers.Sum()).Select(p => 10 * Math.Log10(p + 1e-12))];
    }

    [Theory]
    [InlineData("5.1(side)", "ac3", 6)]
    [InlineData("5.1", "flac", 6)]
    [InlineData("7.1", "flac", 6)]
    [InlineData("stereo", "aac", 2)]
    [InlineData("mono", "aac", 1)]
    public async Task Loud_and_quiet_come_closer_whatever_speakers_a_film_has(string layout, string codec, int channels)
    {
        await using var movo = await Projector.Open();
        var film = await movo.Engine.Start("one", Scene(layout, codec), AppleTv, new(0));
        Assert.Equal(PlayEven.Off, film.Even);
        var gaps = new List<double>();
        foreach (var lane in new[] { "in-1", "in-1-little", "in-1-lot" })
        {
            var path = await movo.Put(film, lane, clips, [.. Enumerable.Range(0, 11)]);
            Assert.Equal(channels.ToString(System.Globalization.CultureInfo.InvariantCulture), Projector.Probe(path, "stream=channels").Split(' ')[0]);
            var (quiet, loud) = (Levels(path, 4, 6), Levels(path, 15, 5));
            gaps.Add(loud[^1] - quiet[^1]);
            // Nobody behind gets lost, as it is or even
            if (channels is 6) Assert.InRange(loud[4] - loud[0], -6, 6);
        }

        Assert.True(gaps[0] - gaps[1] > 4 && gaps[1] - gaps[2] > 1, $"{layout}: loud over quiet {string.Join(", ", gaps.Select(g => g.ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)))} dB");
    }

    /// <summary>Some filters let the sound come later and don't say so. Lips would show it.</summary>
    [Theory]
    [InlineData("5.1(side)", "ac3")]
    [InlineData("7.1", "flac")]
    [InlineData("stereo", "aac")]
    [InlineData("mono", "aac")]
    public async Task It_comes_at_the_same_time(string layout, string codec)
    {
        await using var movo = await Projector.Open();
        var film = await movo.Engine.Start("one", Scene(layout, codec), AppleTv, new(0));
        // The loud half begins within a sample after twelve seconds
        async Task<double> Begins(string lane)
        {
            var path = await movo.Put(film, lane, clips, 5, 6);
            var raw = Path.ChangeExtension(path, "raw");
            Clips.Make("-copyts", "-i", path, "-af", "aresample=48000,aformat=channel_layouts=mono,atrim=start=21.8:duration=0.4", "-f", "f32le", raw);
            var all = MemoryMarshal.Cast<byte, float>(File.ReadAllBytes(raw)).ToArray();
            // Far above the voice, however much that has come forward
            var half = all.Max(Math.Abs) * 0.6;
            return Array.FindIndex(all, x => Math.Abs(x) > half) / 48000d;
        }

        var first = await Begins("in-1");
        Assert.InRange(first, 0.19, 0.21);
        foreach (var lane in new[] { "in-1-little", "in-1-lot" }) Assert.Equal(first, await Begins(lane), 0.006);
    }

    /// <summary>After a jump ffmpeg begins anew, and what holds loud parts down begins anew with it. Nobody may hear that.</summary>
    [Theory]
    [InlineData("5.1(side)", "ac3", "little")]
    [InlineData("5.1(side)", "ac3", "lot")]
    [InlineData("stereo", "aac", "lot")]
    public async Task After_a_jump_it_is_the_same_sound_as_without(string layout, string codec, string step)
    {
        await using var movo = await Projector.Open();
        var film = await movo.Engine.Start("one", Scene(layout, codec), AppleTv, new(0));
        var (lane, n) = ($"in-1-{step}", 8);
        var straight = await movo.Put(film, lane, clips, [.. Enumerable.Range(0, n + 1)]);
        await movo.Engine.End("one");
        var other = await movo.Engine.Start("two", Scene(layout, codec), AppleTv, new(17));
        var jumped = await movo.Put(other, lane, clips, n);
        var at = Projector.Times(jumped)[0] - 10;
        foreach (var later in new[] { 0.05, 0.25, 1 }) Assert.Equal(Levels(straight, at + later, 0.2)[^1], Levels(jumped, at + later, 0.2)[^1], 1.5);
        // And at the same place. Files only know their times to a thousandth of a second
        Assert.InRange(Later(Wave(straight, at + 0.5, 0.4), Wave(jumped, at + 0.5, 0.4), Projector.Probe(jumped, "stream=channels") is "2" ? 2 : 6), -0.003, 0.003);
    }

    /// <summary>
    /// Music has 44,100 samples a second, and so have many old films. ffmpeg counts where a new sound has to begin in those, so after three minutes it was looked for 17 seconds too late, and nothing
    /// came at all.
    /// </summary>
    [Fact]
    public async Task Deep_in_a_film_with_another_rate_it_comes_at_once_and_at_the_right_place()
    {
        var path = clips.In("rate.mkv");
        Clips.Make("-f", "lavfi", "-i", "testsrc2=s=160x90:r=12:d=200", "-f", "lavfi", "-i", "anoisesrc=r=44100:a=0.3:seed=7:d=200", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-g", "24", "-c:a", "aac", "-ac", "2", path);
        await using var movo = await Projector.Open();
        var film = await movo.Engine.Start("one", path, AppleTv, new(190, Even: PlayEven.Lot));
        async Task<float[]> Heard(string lane)
        {
            // Parts of a copied sound are a little longer
            var n = Projector.Lengths(await movo.Text(film, lane + ".m3u8")).Aggregate((N: 0, Sum: 0d), (all, l) => all.Sum + l <= 190 ? (all.N + 1, all.Sum + l) : (all.N, double.MaxValue)).N;
            var part = await movo.Put(film, lane, clips, n, n + 1).WaitAsync(TimeSpan.FromSeconds(20));
            var even = Path.ChangeExtension(part, "48.mka");
            Clips.Make("-copyts", "-i", part, "-ar", "48000", "-c:a", "pcm_f32le", "-copyts", even);
            return Wave(even, 191, 0.4);
        }

        // A sound made anew begins some thousandths later than a copied one, even or not
        Assert.InRange(Later(await Heard("in-1"), await Heard("in-1-lot"), 2), -0.005, 0.03);
    }

    /// <summary>The same for a sound that only changes its kind, such as MP3 for an Apple TV.</summary>
    [Fact]
    public async Task Deep_in_a_film_with_MP3_there_is_sound_on_an_Apple_TV()
    {
        var path = clips.In("mp3.mkv");
        Clips.Make("-f", "lavfi", "-i", "testsrc2=s=160x90:r=12:d=200", "-f", "lavfi", "-i", "anoisesrc=r=44100:a=0.3:seed=7:d=200", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-g", "24", "-c:a", "libmp3lame", "-ac", "2", path);
        await using var movo = await Projector.Open();
        var film = await movo.Engine.Start("one", path, Projector.AppleTv, new(190));
        var part = await movo.Put(film, "in-1", clips, 94, 95).WaitAsync(TimeSpan.FromSeconds(20));
        var old = clips.In("old.mka");
        // The sound before it became MP3. What ffmpeg 6 reads from the start of an MP3 is 25 ms late itself, and what movo cuts out of the middle isn't
        Clips.Make("-f", "lavfi", "-i", "anoisesrc=r=44100:a=0.3:seed=7:d=200", "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", old);
        Assert.InRange(Later(Wave(old, 179, 0.4), Wave(part, 189, 0.4), 2), -0.005, 0.05);
    }

    /// <summary>Apple's player takes the first sound that fits by language and name, and both are the same for all Hungarian ones. Without this a step would change nothing there.</summary>
    [Fact]
    public async Task No_two_sounds_of_a_list_have_the_same_language()
    {
        await using var movo = await Projector.Open();
        var path = clips.In("same.mkv");
        Clips.Make("-i", clips.Film, "-t", "6", "-map", "0:v:0", "-map", "0:a:0", "-map", "0:a:0", "-map", "0:a:0", "-c:v", "copy", "-c:a", "aac", "-metadata:s:a:0", "language=hun", "-metadata:s:a:1", "language=hun", "-metadata:s:a:2", "language=und", path);
        foreach (var (screen, wanted) in new[]
        {
            (Chrome, "hu hu-x-2 und hu-x-4 hu-x-5 und-x-6 hu-x-7 hu-x-8 und-x-9"),
            (Projector.Chrome, "hu hu-x-2 und"),
        })
        {
            var list = await movo.Text(await movo.Engine.Start(screen.Evens ? "new" : "old", path, screen, new(0)), "film.m3u8");
            Assert.Equal(wanted, string.Join(' ', list.Split('\n').Where(l => l.StartsWith("#EXT-X-MEDIA:TYPE=AUDIO", StringComparison.Ordinal)).Select(l => l.Split("LANGUAGE=\"")[1].Split('"')[0])));
        }
    }

    [Fact]
    public async Task Another_step_keeps_the_address_and_nothing_is_made_before_somebody_asks()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Engine.Start("one", clips.Film, Chrome, new(3));
        var list = await movo.Text(film, "film.m3u8");
        Assert.Equal(6, list.Split('\n').Count(l => l.StartsWith("#EXT-X-MEDIA:TYPE=AUDIO", StringComparison.Ordinal)));
        Assert.Matches("URI=\"in-1.m3u8\"(.|\n)*URI=\"in-2.m3u8\"(.|\n)*URI=\"in-1-little.m3u8\"(.|\n)*URI=\"in-2-little.m3u8\"(.|\n)*URI=\"in-1-lot.m3u8\"(.|\n)*URI=\"in-2-lot.m3u8\"", list);
        Assert.Single(list.Split('\n'), l => l.Contains("DEFAULT=YES", StringComparison.Ordinal));
        foreach (var even in new[] { PlayEven.Little, PlayEven.Lot, PlayEven.Off })
        {
            var now = await movo.Engine.Change("one", new(3, Even: even));
            Assert.Equal((film.Url, even), (now.Url, now.Even));
        }

        Assert.DoesNotContain("-l", await movo.Text(await movo.Engine.Start("old", clips.Film, Projector.Chrome, new(3)), "film.m3u8"), StringComparison.Ordinal);
        var lot = await movo.Engine.Start("lot", clips.Film, Chrome, new(3, Even: PlayEven.Lot));
        Assert.Matches("DEFAULT=YES[^\n]*URI=\"in-1-lot.m3u8\"", await movo.Text(lot, "film.m3u8"));
    }

    /// <summary>A file the screen plays by itself needs another address the first time. From then on there is no stop.</summary>
    [Fact]
    public async Task A_file_that_plays_as_it_is_begins_again_once()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Engine.Start("one", clips.Mp4, Chrome, new(3));
        Assert.Equal((PlayHow.AsIs, PlayEven.Off), (film.How, film.Even));
        var on = await movo.Engine.Change("one", new(3, Even: PlayEven.Little));
        Assert.Equal((PlayHow.Repack, PlayEven.Little), (on.How, on.Even));
        Assert.NotEqual(film.Url, on.Url);
        var off = await movo.Engine.Change("one", new(3));
        Assert.Equal((on.Url, PlayEven.Off), (off.Url, off.Even));
        Assert.NotEmpty(await movo.Bytes(off, "in-1-0.m4s"));
    }

    /// <summary>On a slow line movo makes two of six, and voices in the middle keep their place.</summary>
    [Fact]
    public async Task Two_out_of_six_keep_the_voices_forward()
    {
        await using var movo = await Projector.Open();
        var scene = Scene("5.1(side)", "ac3");
        var film = await movo.Engine.Start("one", scene, Projector.Chrome, new(0, Most: 1500));
        var path = await movo.Put(film, "in-1", clips, [.. Enumerable.Range(0, 11)]);
        var usual = clips.In("usual.mp4");
        Clips.Make("-drc_scale", "0", "-i", scene, "-map", "0:a", "-ac", "2", "-output_ts_offset", "10", "-c:a", "aac", "-b:a", "192k", usual);
        double Gap(string of) => Levels(of, 15, 5)[^1] - Levels(of, 4, 6)[^1];
        Assert.InRange(Gap(usual) - Gap(path), 3, 5);
    }
}
