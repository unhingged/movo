using System.Buffers.Binary;
using System.Runtime.InteropServices;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>movo reads Matroska films by itself and gives them to ffmpeg. What comes out has to be the same as when ffmpeg reads the file, wherever somebody jumps.</summary>
[Collection(Clips.Name)]
public sealed class ReelTests(Clips clips)
{
    static readonly PlayScreen Screen = Projector.AppleTv with { Containers = [], Video = [.. Projector.AppleTv.Video, new("vp9", 8, 2160)] };

    /// <summary>An ffmpeg that opens no Matroska film by itself. So what comes out can only have come from movo.</summary>
    string Blind()
    {
        var program = clips.In("blind.sh");
        if (File.Exists(program)) return program;
        File.WriteAllText(program, "#!/bin/sh\ncase \"$*\" in *\"-f matroska -i file:\"*) echo 'It may not open that' >&2; exit 1;; esac\nexec ffmpeg \"$@\"\n");
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(program, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        return program;
    }

    string Made(string name, params string[] arguments)
    {
        var path = clips.In("reel-" + name + ".mkv");
        if (!File.Exists(path)) Clips.Make([.. arguments, path]);
        return path;
    }

    /// <summary>Long enough that a jump begins anew. The sound is a noise that is never the same twice, so that a shift can be seen.</summary>
    string Shot(string name, string codec, string pixels, params string[] more) => Made(name, ["-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=100", "-f", "lavfi", "-i", "anoisesrc=c=brown:a=0.4:seed=7:r=48000:d=100",
        "-map", "0:v", "-map", "1:a", "-c:v", codec, "-pix_fmt", pixels, .. more]);
    string X264(string name, params string[] more) => Shot(name, "libx264", "yuv420p", ["-preset", "ultrafast", "-g", "50", "-bf", "2", .. more]);
    string X265(string name, string pixels, string how, params string[] more) => Shot(name, "libx265", pixels, ["-preset", "ultrafast", "-x265-params", "log-level=error:" + how, .. more]);
    string Usual => X264("usual", "-c:a", "aac", "-ac", "2");

    string Film(string kind) => kind switch
    {
        "usual" => Usual,
        // Pictures that come after a place to cut and are shown before it
        "open" => X265("open", "yuv420p", "keyint=48:min-keyint=48:scenecut=0:open-gop=1:bframes=4", "-c:a", "eac3", "-ac", "6"),
        "bright" => X265("bright", "yuv420p10le", "keyint=60:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,1):max-cll=1000,400", "-c:a", "ac3", "-ac", "6"),
        "late" => Made("late", "-i", Usual, "-c", "copy", "-output_ts_offset", "37.5"),
        "sound first" => Made("sound-first", "-itsoffset", "0.4", "-i", Usual, "-i", Usual, "-map", "0:v", "-map", "1:a", "-c", "copy"),
        "index first" => Made("index-first", "-i", Usual, "-c", "copy", "-reserve_index_space", "50000"),
        "small clusters" => Made("small-clusters", "-i", Usual, "-c", "copy", "-cluster_time_limit", "200"),
        "groups" => Grouped(Usual, clips.In("reel-groups.mkv")),
        "dts" => X264("dts", "-c:a", "dca", "-strict", "-2", "-ac", "6"),
        "trueHd" => X264("truehd", "-c:a", "truehd", "-strict", "-2", "-ac", "6"),
        "flac" => X264("flac", "-c:a", "flac", "-ac", "2"),
        "pcm" => X264("pcm", "-c:a", "pcm_s16le", "-ac", "2"),
        "vp9" => Shot("vp9", "libvpx-vp9", "yuv420p", "-deadline", "realtime", "-cpu-used", "8", "-g", "50", "-b:v", "300k", "-c:a", "libopus", "-ac", "2"),
        _ => throw new ArgumentOutOfRangeException(nameof(kind)),
    };

    /// <summary>The same film as other programs write it: every block in a group, and clusters that don't say how long they are. ffmpeg writes neither.</summary>
    static string Grouped(string from, string to)
    {
        static byte[] One(uint id, ReadOnlySpan<byte> body) => [.. Ebml.Named(id, body.Length), .. body];
        static byte[] Long(long n) { var all = new byte[4]; BinaryPrimitives.WriteUInt32BigEndian(all, (uint)n); return all; }
        static byte[] Seek(long to) => One(0x114D9B74, One(0x4DBB, [.. One(0x53AB, [0x1C, 0x53, 0xBB, 0x6B]), .. One(0x53AC, Long(to))]));

        var film = Ebml.Inside(File.ReadAllBytes(from)).ToList();
        List<byte> made = [.. Seek(0)], index = [];
        foreach (var (id, body) in Ebml.Inside(film[1].Body))
        {
            if (id is 0x1549A966 or 0x1654AE6B) made.AddRange(One(id, body.Span));
            if (id is not 0x1F43B675) continue;
            var (at, time) = (made.Count, 0L);
            made.AddRange([0x1F, 0x43, 0xB6, 0x75, 0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]);
            foreach (var (what, block) in Ebml.Inside(body))
            {
                if (what is 0xE7) time = Ebml.Number(block.Span);
                if (what is not 0xA3) { made.AddRange(One(what, block.Span)); continue; }
                var (b, key) = (block.ToArray(), block.Span[3] >= 0x80);
                if (key && b[0] == 0x81) index.AddRange(One(0xBB, [.. One(0xB3, Long(time + BinaryPrimitives.ReadInt16BigEndian(b.AsSpan(1)))), .. One(0xB7, [.. One(0xF7, [1]), .. One(0xF1, Long(at))])]));
                b[3] = 0;
                made.AddRange(One(0xA0, [.. One(0xA1, b), .. key ? [] : One(0xFB, [0xFF])]));
            }
        }

        var seek = Seek(made.Count);
        File.WriteAllBytes(to, [.. One(0x1A45DFA3, film[0].Body.Span), .. One(0x18538067, [.. seek, .. made.Skip(seek.Length), .. One(0x1C53BB6B, [.. index])])]);
        return to;
    }

    static byte[] Frames(byte[] part) => [.. Boxes.In(part).Where(b => b.Name is "mdat").SelectMany(b => b.Body.ToArray())];
    static long Begins(byte[] part) => Boxes.Times(part).At;

    /// <summary>Sound as numbers, and how far one of the two is behind the other, in samples of 48 kHz.</summary>
    int Shift(byte[] head, byte[] one, byte[] two)
    {
        var (a, b) = (Heard(one), Heard(two));
        var (best, by, middle) = (double.MaxValue, 0, a.Length / 2);
        for (var d = -2000; d <= 2000; d++)
        {
            var rest = 0d;
            for (var i = 0; i < 4000; i += 5) rest += Math.Pow(a[middle + i] - b[middle + i + d], 2);
            if (rest < best) (best, by) = (rest, d);
        }

        var loud = Enumerable.Range(0, 800).Sum(i => Math.Pow(a[middle + i * 5], 2));
        Assert.True(best < loud * 0.1, $"These two aren't the same sound: {best / loud:0.000}");
        return by;

        short[] Heard(byte[] part)
        {
            var (file, plain) = (clips.In("heard.mp4"), clips.In("heard.pcm"));
            File.WriteAllBytes(file, [.. head, .. part]);
            Clips.Make("-i", file, "-ac", "1", "-f", "s16le", plain);
            return MemoryMarshal.Cast<byte, short>(File.ReadAllBytes(plain)).ToArray();
        }
    }

    [Theory]
    [InlineData("usual")]
    [InlineData("open")]
    [InlineData("bright")]
    [InlineData("late")]
    [InlineData("sound first")]
    [InlineData("index first")]
    [InlineData("small clusters")]
    [InlineData("groups")]
    [InlineData("dts")]
    [InlineData("trueHd")]
    [InlineData("flac")]
    [InlineData("pcm")]
    [InlineData("vp9")]
    public async Task What_movo_gives_is_what_the_file_gives(string kind)
    {
        if (OperatingSystem.IsWindows()) return;
        var path = Film(kind);
        await using var own = await Projector.Open("--Play:ReadsFilms", "false");
        await using var given = await Projector.Open("--Play:Ffmpeg", Blind());
        foreach (var lane in (string[])["picture", "in-1"])
        {
            var (one, two) = (await own.Start(path, Screen), await given.Start(path, Screen));
            Assert.Equal(PlayHow.Repack, two.How);
            Assert.Equal(await own.Text(one, lane + ".m3u8"), await given.Text(two, lane + ".m3u8"));
            var head = await own.Bytes(one, lane + ".mp4");
            Assert.Equal(head, await given.Bytes(two, lane + ".mp4"));
            var starts = Projector.Lengths(await own.Text(one, lane + ".m3u8"));
            foreach (var n in new[] { 0, starts.Count * 7 / 10, starts.Count - 2 })
            {
                // Begun right there each time, so that no part comes from an ffmpeg that began somewhere else
                var from = starts.Take(n).Sum() + 0.01;
                (one, two) = (await own.Start(path, Screen, from), await given.Start(path, Screen, from));
                foreach (var part in new[] { n, n + 1 })
                {
                    var (right, got) = (await own.Bytes(one, $"{lane}-{part}.m4s"), await given.Bytes(two, $"{lane}-{part}.m4s"));
                    if (right.AsSpan().SequenceEqual(got)) continue;
                    // The times in the file are whole milliseconds, and ffmpeg counts the samples from the first frame it was given. So a sound may be that much off, never the picture
                    Assert.True(lane is not "picture", $"Part {part} of the picture is another one, {right.Length} and {got.Length} bytes");
                    Assert.InRange(Begins(right) - Begins(got), -48, 48);
                    if (kind is "dts" or "trueHd" or "flac" or "pcm" or "vp9") Assert.InRange(Shift(head, right, got), -48, 48);
                    else
                    {
                        var (a, b) = (Frames(right), Frames(got));
                        // The last frame may lie half behind the end of the film, and then that little decides whether it still belongs to it
                        if (part == starts.Count - 1) (a, b) = (a[..Math.Min(a.Length, b.Length)], b[..Math.Min(a.Length, b.Length)]);
                        Assert.True(a.AsSpan().SequenceEqual(b), $"Part {part} of {lane} has other frames, {a.Length} and {b.Length} bytes");
                        Assert.InRange(Frames(right).Length - Frames(got).Length, -2000, 2000);
                    }
                }
            }
        }

        Assert.DoesNotContain("by itself from now on", given.Log.All, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("usual")]
    [InlineData("open")]
    [InlineData("late")]
    public async Task A_new_picture_is_the_same_too(string kind)
    {
        if (OperatingSystem.IsWindows()) return;
        var path = Film(kind);
        await using var own = await Projector.Open("--Play:ReadsFilms", "false", "--Play:Hardware", "none");
        await using var given = await Projector.Open("--Play:Ffmpeg", Blind(), "--Play:Hardware", "none");
        var (one, two) = (await own.Start(path, Screen, most: 300), await given.Start(path, Screen, most: 300));
        Assert.Equal(PlayHow.Convert, two.How);
        var head = await own.Bytes(one, "picture.mp4");
        foreach (var n in new[] { 0, 35, 36, 22 })
        {
            var (right, got) = (await own.Bytes(one, $"picture-{n}.m4s"), await given.Bytes(two, $"picture-{n}.m4s"));
            Assert.Equal(Pictures(right), Pictures(got));
        }

        Assert.DoesNotContain("by itself from now on", given.Log.All, StringComparison.Ordinal);

        // Every picture with its time, as it looks
        string Pictures(byte[] part)
        {
            var file = clips.In("seen.mp4");
            File.WriteAllBytes(file, [.. head, .. part]);
            Assert.Equal(0, Clips.Run("ffmpeg", ["-v", "error", "-copyts", "-i", file, "-f", "framemd5", "pipe:1"], out var said).Code);
            return said;
        }
    }

    [Fact]
    public async Task Without_an_index_ffmpeg_reads_the_film_by_itself()
    {
        var path = clips.In("reel-no-index.mkv");
        // It lies at the end, so a film that didn't arrive completely has none
        var all = await File.ReadAllBytesAsync(Usual);
        await File.WriteAllBytesAsync(path, all[..all.AsSpan().LastIndexOf((byte[])[0x1C, 0x53, 0xBB, 0x6B])]);
        await using var own = await Projector.Open("--Play:ReadsFilms", "false");
        await using var given = await Projector.Open();
        Assert.Empty((await given.Films.Contents(path))!.Clusters);
        var (one, two) = (await own.Start(path, Screen), await given.Start(path, Screen));
        Assert.Equal(PlayHow.Repack, two.How);
        foreach (var part in (string[])["picture-35.m4s", "in-1-35.m4s", "picture-0.m4s"]) Assert.Equal(await own.Bytes(one, part), await given.Bytes(two, part));
    }

    [Fact]
    public async Task Where_a_film_is_damaged_ffmpeg_goes_on_by_itself()
    {
        var path = clips.In("reel-damaged.mkv");
        var all = await File.ReadAllBytesAsync(Usual);
        new Random(7).NextBytes(all.AsSpan(all.Length * 6 / 10, 30_000));
        await File.WriteAllBytesAsync(path, all);
        await using var own = await Projector.Open("--Play:ReadsFilms", "false");
        await using var given = await Projector.Open();
        var (one, two) = (await own.Start(path, Screen), await given.Start(path, Screen));
        // From before the damage until behind it, as a player goes on
        for (var n = 24; n < 40; n++)
        {
            var (right, got) = (await own.Client.GetAsync(Projector.Beside(one.Url, $"picture-{n}.m4s")), await given.Client.GetAsync(Projector.Beside(two.Url, $"picture-{n}.m4s")));
            Assert.Equal(right.StatusCode, got.StatusCode);
            if (n is < 28 or > 34) Assert.Equal(await right.Content.ReadAsByteArrayAsync(), await got.Content.ReadAsByteArrayAsync());
        }

        Assert.Contains("by itself from now on", given.Log.All, StringComparison.Ordinal);
    }

    [Fact]
    public async Task It_can_be_turned_off()
    {
        if (OperatingSystem.IsWindows()) return;
        await using var off = await Projector.Open("--Play:ReadsFilms", "false", "--Play:Ffmpeg", Blind());
        var film = await off.Start(Usual, Screen);
        Assert.False((await off.Client.GetAsync(Projector.Beside(film.Url, "picture-0.m4s"))).IsSuccessStatusCode);
    }
}
