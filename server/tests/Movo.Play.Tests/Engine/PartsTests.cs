namespace Movo.Play.Tests;

/// <summary>What a player gets: lists that say the truth, and parts that fit together wherever somebody begins.</summary>
[Collection(Clips.Name)]
public sealed class PartsTests(Clips clips)
{
    [Fact]
    public async Task A_copied_picture_has_exactly_the_parts_the_list_names()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome);
        Assert.Equal(Contracts.PlayHow.Repack, film.How);
        var lengths = Projector.Lengths(await movo.Text(film, "picture.m3u8"));
        // Cut wherever it can be cut, because those places are 2.5 seconds apart
        Assert.Equal([.. Enumerable.Repeat(2.5, 9), 1.5], lengths.Select(l => Math.Round(l, 2)));
        var at = 10d;
        for (var n = 0; n < lengths.Count; n++)
        {
            var times = Projector.Times(await movo.Put(film, "picture", clips, n));
            Assert.Equal(at, times[0], 0.01);
            Assert.Equal((int)Math.Round(lengths[n] * 24), times.Count);
            at += lengths[n];
        }
    }

    [Theory]
    [InlineData("picture")]
    [InlineData("in-1")]
    [InlineData("in-2")]
    public async Task A_part_is_the_same_after_a_jump(string lane)
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome);
        var count = Projector.Lengths(await movo.Text(film, lane + ".m3u8")).Count;
        var straight = Projector.Times(await movo.Put(film, lane, clips, [.. Enumerable.Range(0, count)]));
        await movo.Engine.End("one");
        // Somebody begins near the end and goes back
        var other = await movo.Start(clips.Film, Projector.Chrome, from: 21, id: "two");
        var last = Projector.Times(await movo.Put(other, lane, clips, count - 1));
        var second = Projector.Times(await movo.Put(other, lane, clips, 1));
        Assert.Equal(last[0], straight[^last.Count], 0.0015);
        Assert.Contains(straight, t => Math.Abs(t - second[0]) < 0.0015);
        // Nothing is missing between parts and nothing comes twice
        var step = lane is "picture" ? 1 / 24d : 1024 / 48000d;
        for (var i = 1; i < straight.Count; i++) Assert.InRange(straight[i] - straight[i - 1], step - 0.002, step + 0.002);
    }

    [Fact]
    public async Task A_new_picture_has_parts_of_two_seconds_and_begins_anywhere()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome, from: 13, most: 900);
        Assert.Equal(Contracts.PlayHow.Convert, film.How);
        Assert.Equal(Enumerable.Repeat(2d, 12), Projector.Lengths(await movo.Text(film, "picture.m3u8")));
        foreach (var n in new[] { 6, 7, 0, 11 })
        {
            var times = Projector.Times(await movo.Put(film, "picture", clips, n));
            Assert.Equal(10 + n * 2, times[0], 0.01);
            Assert.Equal(48, times.Count);
        }
    }

    /// <summary>Recordings from TV begin at any time, and so do some films.</summary>
    [Theory]
    [InlineData("late.ts", "mpegts", null)]
    [InlineData("late.mkv", "matroska", null)]
    [InlineData("late.ts", "mpegts", 900)]
    [InlineData("late.mkv", "matroska", 900)]
    public async Task A_film_whose_clock_begins_somewhere_else_is_the_same_film(string name, string form, int? most)
    {
        var path = clips.In($"{most}{name}");
        Clips.Make("-i", clips.Film, "-map", "0:v", "-map", "0:a", "-c", "copy", "-output_ts_offset", "37.5", "-f", form, path);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome, from: 11, most: most);
        Assert.Equal(most is null ? Contracts.PlayHow.Repack : Contracts.PlayHow.Convert, film.How);
        Assert.Equal(24, film.Length, 0.2);
        var (lengths, sounds) = (Projector.Lengths(await movo.Text(film, "picture.m3u8")), Projector.Lengths(await movo.Text(film, "in-2.m3u8")));
        foreach (var n in new[] { 4, 0 })
        {
            var times = Projector.Times(await movo.Put(film, "picture", clips, n));
            Assert.Equal(10 + lengths.Take(n).Sum(), times[0], 0.02);
            Assert.Equal((int)Math.Round(lengths[n] * 24), times.Count);
            Assert.Equal(10 + sounds.Take(n).Sum(), Projector.Times(await movo.Put(film, "in-2", clips, n))[0], 0.06);
        }
    }

    /// <summary>Half a picture off, as when the sound begins a blink before it. Every picture has to stay as long as before, whatever its time is.</summary>
    [Fact]
    public async Task New_pictures_come_as_evenly_as_the_old_ones()
    {
        var path = clips.In("between.mkv");
        Clips.Make("-f", "lavfi", "-i", "testsrc2=s=640x360:r=24000/1001:d=12", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-g", "48", "-output_ts_offset", "0.0209", path);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome, most: 900);
        Assert.Equal(Contracts.PlayHow.Convert, film.How);
        var times = Projector.Times(await movo.Put(film, "picture", clips, 0, 1, 2));
        Assert.All(times.Zip(times.Skip(1), (one, next) => next - one), gap => Assert.InRange(gap, 0.035, 0.049));
    }

    [Fact]
    public async Task Everything_fits_together_and_can_be_shown()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome);
        var picture = await movo.Put(film, "picture", clips, [.. Enumerable.Range(0, 10)]);
        var (code, trouble) = Clips.Run("ffmpeg", ["-v", "error", "-xerror", "-i", picture, "-f", "null", "-"], out _);
        Assert.True(code == 0 && trouble.Length == 0, trouble);
        var sound = await movo.Put(film, "in-2", clips, [.. Enumerable.Range(0, 12)]);
        (code, trouble) = Clips.Run("ffmpeg", ["-v", "error", "-xerror", "-i", sound, "-f", "null", "-"], out _);
        Assert.True(code == 0 && trouble.Length == 0, trouble);
    }

    [Fact]
    public async Task The_first_list_names_every_sound_and_the_real_codecs()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome, from: 7.5, sound: "in-2");
        var list = await movo.Text(film, "film.m3u8");
        Assert.Contains("#EXT-X-START:TIME-OFFSET=7.5,PRECISE=YES", list, StringComparison.Ordinal);
        Assert.Contains("LANGUAGE=\"hu\",DEFAULT=YES", list, StringComparison.Ordinal);
        Assert.Contains("LANGUAGE=\"en\",DEFAULT=NO", list, StringComparison.Ordinal);
        Assert.Matches("CODECS=\"avc1\\.[0-9A-F]{6},mp4a\\.40\\.2\"", list);
        Assert.Contains("RESOLUTION=640x360,FRAME-RATE=24.000,VIDEO-RANGE=SDR", list, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Another_sound_does_not_begin_the_film_again()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome);
        await movo.Bytes(film, "picture-0.m4s");
        var other = await movo.Engine.Change("one", new(3, "in-2"));
        Assert.Equal(film.Url, other.Url);
        Assert.Equal("in-2", other.Sounds.Single(s => s.On).Id);
        Assert.NotEmpty(await movo.Bytes(other, "in-2-0.m4s"));
    }

    [Fact]
    public async Task A_smaller_picture_gets_a_new_address_and_the_old_one_ends()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome);
        await movo.Bytes(film, "picture-0.m4s");
        var small = await movo.Engine.Change("one", new(5, Most: 700));
        Assert.NotEqual(film.Url, small.Url);
        Assert.Equal(System.Net.HttpStatusCode.NotFound, (await movo.Client.GetAsync(film.Url)).StatusCode);
        Assert.Contains("RESOLUTION=640x360", await movo.Text(small, "film.m3u8"), StringComparison.Ordinal);
        Assert.NotEmpty(await movo.Bytes(small, "picture-1.m4s"));
    }

    [Fact]
    public async Task A_file_goes_as_it_is_and_any_piece_of_it()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Mp4, Projector.Chrome);
        Assert.Equal(Contracts.PlayHow.AsIs, film.How);
        Assert.False(film.Hls);
        var whole = await File.ReadAllBytesAsync(clips.Mp4);
        using var ask = new HttpRequestMessage(HttpMethod.Get, film.Url);
        ask.Headers.Range = new(1000, 1999);
        using var answer = await movo.Client.SendAsync(ask);
        Assert.Equal(System.Net.HttpStatusCode.PartialContent, answer.StatusCode);
        Assert.Equal("video/mp4", answer.Content.Headers.ContentType?.MediaType);
        Assert.Equal(whole[1000..2000], await answer.Content.ReadAsByteArrayAsync());
        Assert.Equal(whole, await movo.Client.GetByteArrayAsync(film.Url));
        Assert.Equal(0, movo.Programs.Running);
    }

    [Fact]
    public async Task HDR_becomes_a_normal_picture_or_stays_as_it_is()
    {
        await using var movo = await Projector.Open();
        var normal = await movo.Start(clips.Hdr, Projector.Chrome);
        Assert.Equal(Contracts.PlayHow.Convert, normal.How);
        Assert.Contains("VIDEO-RANGE=SDR", await movo.Text(normal, "film.m3u8"), StringComparison.Ordinal);
        Assert.Equal("h264 yuv420p bt709 bt709 bt709", Projector.Probe(await movo.Put(normal, "picture", clips, 0), "stream=codec_name,pix_fmt,color_space,color_transfer,color_primaries"));
        var bright = await movo.Start(clips.Hdr, Projector.AppleTv, id: "two");
        Assert.Equal(Contracts.PlayHow.Repack, bright.How);
        var list = await movo.Text(bright, "film.m3u8");
        Assert.Contains("VIDEO-RANGE=PQ", list, StringComparison.Ordinal);
        Assert.Matches("CODECS=\"hvc1\\.2\\.4\\.L\\d+(\\.[0-9A-F]+)+,ec-3\"", list);
        Assert.Equal("hevc hvc1", Projector.Probe(await movo.Put(bright, "picture", clips, 0), "stream=codec_name,codec_tag_string"));
        // The sound was not touched
        Assert.Equal("eac3", Projector.Probe(await movo.Put(bright, "in-1", clips, 0), "stream=codec_name"));
    }

    [Fact]
    public async Task HDR_stays_HDR_in_a_smaller_picture_when_a_graphics_card_makes_it()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Hdr, Projector.AppleTv, most: 600);
        var (picture, list) = (Projector.Probe(await movo.Put(film, "picture", clips, 0, 1), "stream=codec_name,color_transfer"), await movo.Text(film, "film.m3u8"));
        // A computer without such a card gives a normal picture, and the list says so
        Assert.Contains(picture, new[] { "hevc smpte2084", "h264 bt709" });
        Assert.Contains(picture.StartsWith("hevc", StringComparison.Ordinal) ? "VIDEO-RANGE=PQ" : "VIDEO-RANGE=SDR", list, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Without_a_graphics_card_the_processor_does_it()
    {
        if (OperatingSystem.IsWindows()) return;
        // An ffmpeg that names cards but can't use them, as in most Docker containers
        var program = clips.In("no-card.sh");
        await File.WriteAllTextAsync(program, "#!/bin/sh\ncase \"$*\" in *_videotoolbox*|*_nvenc*|*_qsv*|*_vaapi*) exit 1;; esac\nexec ffmpeg \"$@\"\n");
        File.SetUnixFileMode(program, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        await using var movo = await Projector.Open("--Play:Ffmpeg", program);
        var film = await movo.Start(clips.Hdr, Projector.Chrome, from: 3);
        Assert.Equal("h264 yuv420p bt709 bt709 bt709", Projector.Probe(await movo.Put(film, "picture", clips, 1), "stream=codec_name,pix_fmt,color_space,color_transfer,color_primaries"));
        Assert.Contains("by the processor", movo.Log.All, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Drawn_subtitles_are_put_into_the_picture_when_somebody_asks()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome, burn: "in-4");
        Assert.Equal(Contracts.PlayHow.Convert, film.How);
        var part = await movo.Put(film, "picture", clips, 0, 1, 2);
        Assert.Equal(Light(clips.Film, 1), Light(part, 1), 8d);
        Assert.True(Light(clips.Film, 5) < 200 && Light(part, 5) > 225, "The white block isn't there");

        // How bright the place is where the block belongs, at this second
        double Light(string file, double at)
        {
            var place = clips.In("one.gray");
            Clips.Make("-ss", $"{at}", "-i", file, "-frames:v", "1", "-vf", "crop=160:30:240:305,format=gray", "-f", "rawvideo", place);
            return File.ReadAllBytes(place).Average(b => b);
        }
    }
}
