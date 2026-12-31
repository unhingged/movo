using System.Net;
using System.Text.Json;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>A TV without HDR that makes normal colours by itself. It only does so with one list, in which picture and sound come in the same parts.</summary>
[Collection(Clips.Name)]
public sealed class CalmTests(Clips clips)
{
    static readonly PlayScreen Tv = Projector.AppleTv with { Hdr = [], Calms = true };
    /// <summary>What plays a part: when each thing is shown, how long it lasts, and what it is.</summary>
    sealed record Piece(double At, string What);

    /// <summary>Places to cut that aren't even, and two sounds, of which the second isn't as long as the film.</summary>
    string Film()
    {
        var path = clips.In("calm.mkv");
        if (!File.Exists(path))
            Clips.Make("-f", "lavfi", "-i", "testsrc2=s=320x180:r=24000/1001:d=60", "-f", "lavfi", "-i", "anoisesrc=c=brown:a=0.4:seed=7:r=48000:d=60", "-f", "lavfi", "-i", "anoisesrc=c=brown:a=0.4:seed=8:r=48000:d=59.5", "-i", clips.In("words.srt"),
                "-map", "0", "-map", "1", "-map", "2", "-map", "3", "-c:v", "libx265", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le", "-force_key_frames", "expr:gte(t,n_forced*2.3+mod(n_forced,3)*0.4)",
                "-x265-params", "log-level=error:keyint=100:bframes=3:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc", "-c:a:0", "eac3", "-ac:a:0", "6", "-c:a:1", "aac", "-ac:a:1", "2", "-c:s", "srt",
                "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=hun", path);
        return path;
    }

    static List<Piece> Read(string path, string stream)
    {
        var (code, trouble) = Clips.Run("ffprobe", ["-v", "error", "-select_streams", stream, "-show_entries", "packet=pts_time,data_hash", "-show_data_hash", "md5", "-of", "csv=p=0", path], out var said);
        Assert.True(code == 0 && trouble.Length == 0, trouble);
        return [.. said.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => l.Split(',')).Select(l => new Piece(double.Parse(l[0], System.Globalization.CultureInfo.InvariantCulture), l[1]))];
    }

    [Theory]
    [InlineData("in-1")]
    [InlineData("in-2")]
    public async Task Picture_and_sound_come_in_one_list_and_nothing_of_the_film_is_missing(string sound)
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Film(), Tv, sound: sound);
        Assert.Equal((PlayHow.Repack, true, true), (film.How, film.Hls, film.OneSound));
        var list = await movo.Text(film, "film.m3u8");
        Assert.DoesNotContain("STREAM-INF", list, StringComparison.Ordinal);
        Assert.DoesNotContain("EXT-X-START", list, StringComparison.Ordinal);
        Assert.Contains("#EXT-X-MAP:URI=\"film.mp4\"", list, StringComparison.Ordinal);
        Assert.EndsWith("#EXT-X-ENDLIST\n", list, StringComparison.Ordinal);
        var lengths = Projector.Lengths(list);
        Assert.Equal(60, lengths.Sum(), 0.1);
        // Short ones, as for every other screen
        Assert.InRange(lengths.Max(), 1, 4.2);
        // The app draws the subtitles, so it has to know them
        Assert.Contains("/words/", film.Subtitles.Single().Url, StringComparison.Ordinal);
        Assert.Equal(2, film.Sounds.Count);

        var all = await movo.Put(film, "film", clips, [.. Enumerable.Range(0, lengths.Count)]);
        Assert.Equal($"hevc hvc1 {(sound is "in-1" ? "eac3 ec-3" : "aac mp4a")}", Projector.Probe(all, "stream=codec_name,codec_tag_string"));
        var (code, trouble) = Clips.Run("ffmpeg", ["-v", "error", "-xerror", "-i", all, "-map", "0", "-f", "null", "-"], out _);
        Assert.True(code == 0 && trouble.Length == 0, trouble);
        foreach (var (stream, from) in new[] { ("v:0", "v:0"), ("a:0", sound is "in-1" ? "a:0" : "a:1") })
        {
            // AAC has one empty frame before the film begins
            var (now, was) = (Read(all, stream), Read(Film(), from).Where(x => x.At > -0.01).ToList());
            Assert.Equal(was.Count, now.Count);
            Assert.All(was.Zip(now), x => Assert.Equal(x.First.At + 10, x.Second.At, 0.0025));
            // The picture has other marks around it in an mp4, but a sound is the same to the last bit
            if (stream is "a:0") Assert.Equal(was.Select(x => x.What), now.Select(x => x.What));
        }

        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(Projector.Beside(film.Url, $"film-{lengths.Count}.m4s"))).StatusCode);
    }

    [Theory]
    [InlineData("in-1")]
    [InlineData("in-2")]
    public async Task A_part_is_the_same_wherever_somebody_jumps(string sound)
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Film(), Tv, sound: sound);
        var count = Projector.Lengths(await movo.Text(film, "film.m3u8")).Count;
        var straight = await movo.Put(film, "film", clips, [.. Enumerable.Range(0, count)]);
        await movo.Engine.End("one");
        var other = await movo.Start(Film(), Tv, from: 47, sound: sound, id: "two");
        Assert.Contains("#EXT-X-START:TIME-OFFSET=47,PRECISE=YES", await movo.Text(other, "film.m3u8"), StringComparison.Ordinal);
        foreach (var stream in new[] { "v:0", "a:0" })
        {
            var all = Read(straight, stream);
            var some = new List<Piece>();
            // To the end, back, and somewhere in between
            foreach (var n in new[] { count - 1, 1, count / 2 }) some.AddRange(Read(await movo.Put(other, "film", clips, n), stream));
            Assert.All(some, x => Assert.Contains(all, y => y.What == x.What && Math.Abs(y.At - x.At) < 0.0025));
            Assert.Equal(some.Count, some.DistinctBy(x => Math.Round(x.At, 2)).Count());
        }

        // Every frame is in exactly one part
        var apart = 0;
        for (var n = 0; n < count; n++) apart += Read(await movo.Put(other, "film", clips, n), "a:0").Count;
        Assert.Equal(Read(straight, "a:0").Count, apart);
    }

    [Fact]
    public async Task Another_sound_has_another_address_and_goes_on_at_the_same_place()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Film(), Tv);
        await movo.Bytes(film, "film-0.m4s");
        // The same one again changes nothing
        Assert.Equal(film.Url, (await movo.Engine.Change("one", new(20, "in-1"))).Url);
        var other = await movo.Engine.Change("one", new(31, "in-2"));
        Assert.NotEqual(film.Url, other.Url);
        Assert.Equal((31d, true, "in-2"), (other.From, other.OneSound, other.Sounds.Single(s => s.On).Id));
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(film.Url)).StatusCode);
        Assert.Contains("#EXT-X-START:TIME-OFFSET=31,PRECISE=YES", await movo.Text(other, "film.m3u8"), StringComparison.Ordinal);
        Assert.Equal("hevc aac", Projector.Probe(await movo.Put(other, "film", clips, 12), "stream=codec_name"));
        // A smaller picture has to be made anew, and that comes as for everybody else
        var small = await movo.Engine.Change("one", new(31, "in-2", Most: 250));
        Assert.Equal((PlayHow.Convert, false), (small.How, small.OneSound));
        Assert.Contains("STREAM-INF", await movo.Text(small, "film.m3u8"), StringComparison.Ordinal);
    }

    [Fact]
    public async Task movo_reads_the_film_for_it_too()
    {
        if (OperatingSystem.IsWindows()) return;
        // An ffmpeg that opens no Matroska film by itself
        var program = clips.In("calm-blind.sh");
        await File.WriteAllTextAsync(program, "#!/bin/sh\ncase \"$*\" in *\"-f matroska -i file:\"*) exit 1;; esac\nexec ffmpeg \"$@\"\n");
        File.SetUnixFileMode(program, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        await using var movo = await Projector.Open("--Play:Ffmpeg", program);
        var film = await movo.Start(Film(), Tv, from: 40);
        Assert.NotEmpty(await movo.Bytes(film, "film-17.m4s"));
        Assert.NotEmpty(await movo.Bytes(film, "film-3.m4s"));
    }

    [Fact]
    public async Task An_app_that_says_nothing_of_it_gets_what_it_always_got()
    {
        var old = JsonSerializer.Deserialize<PlayScreen>("""{"kind":2,"containers":["mp4"],"video":[{"codec":"hevc","bits":10,"height":2160},{"codec":"h264","bits":8,"height":2160}],"hdr":[],"sound":[{"codec":"eac3","channels":8}],"most":null}""", JsonSerializerOptions.Web)!;
        Assert.False(old.Calms);
        await using var movo = await Projector.Open();
        Assert.Equal((PlayHow.Convert, false), (await movo.Start(Film(), old)) is var film ? (film.How, film.OneSound) : default);
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(Projector.Beside(film.Url, "film-0.m4s"))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(Projector.Beside(film.Url, "film.mp4"))).StatusCode);
        // And one with HDR still gets every sound in lists of their own
        var bright = await movo.Start(Film(), Projector.AppleTv, id: "two");
        Assert.Equal((PlayHow.Repack, false), (bright.How, bright.OneSound));
        Assert.Contains("VIDEO-RANGE=PQ", await movo.Text(bright, "film.m3u8"), StringComparison.Ordinal);
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(Projector.Beside(bright.Url, "film-0.m4s"))).StatusCode);
    }
}
