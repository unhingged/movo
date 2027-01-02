using Microsoft.EntityFrameworkCore;
using Movo.Fakes;

namespace Movo.Play.Tests;

/// <summary>What movo finds in a file, and that it looks only once.</summary>
[Collection(Clips.Name)]
public sealed class LookTests(Clips clips)
{
    [Fact]
    public async Task A_film_says_what_is_in_it()
    {
        await using var movo = await Projector.Open();
        var look = (await movo.Engine.Look(clips.Film))!;
        Assert.Equal(24, look.Length, 0.2);
        Assert.Equal(360, look.Height);
        Assert.Equal(["English", "Hungarian"], look.Sound);
        Assert.Equal(["Hungarian", "English"], look.Subtitles);
        Assert.Equal([("in-1", "English, AAC stereo", 2, true), ("in-2", "Hungarian, Dolby Digital 5.1", 6, false)], look.Sounds.Select(s => (s.Id, s.Name, s.Channels, s.On)));
        Assert.Equal([(0d, "Intro"), (5d, "The film")], look.Chapters.Select(c => (c.At, c.Name)));
        Assert.Contains("HDR10", (await movo.Engine.Look(clips.Hdr))!.Facts);
    }

    /// <summary>
    /// Leaves: the file around the picture has words for its colours but none for its light. ffmpeg 9 then says "unknown", and 6 looks further. Note: a TV station calls the picture normal, and a note
    /// beside each one says that it is HLG. Every ffmpeg makes a picture of it that says what it is, and Apple's player refuses a film when the list calls that normal.
    /// </summary>
    [Theory]
    [InlineData("leaves", "HDR10", "PQ")]
    [InlineData("note", "HLG", "HLG")]
    [InlineData("plain", null, "SDR")]
    public async Task The_picture_says_its_light_when_the_file_around_it_does_not(string kind, string? light, string range)
    {
        var path = clips.In($"light-{kind}.mkv");
        var (named, more) = kind switch { "leaves" => ("smpte2084", ""), "note" => ("bt2020-10", ":atc-sei=18"), _ => ("bt709", "") };
        var wide = kind is not "plain";
        Clips.Make("-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=4", "-vf", $"format=yuv420p10le,setparams=color_primaries={(wide ? "bt2020" : "bt709")}:color_trc={named}:colorspace={(wide ? "bt2020nc" : "bt709")}", "-c:v", "libx265", "-preset", "ultrafast",
            "-color_primaries", wide ? "bt2020" : "bt709", "-color_trc", named, "-colorspace", wide ? "bt2020nc" : "bt709",
            "-x265-params", $"log-level=error:keyint=48:repeat-headers=1:colorprim={(wide ? "bt2020" : "bt709")}:transfer={named}:colormatrix={(wide ? "bt2020nc" : "bt709")}{more}", path);
        if (kind is "leaves")
        {
            // The word for the light (55BA, one byte long) becomes an element that means nothing
            var all = await File.ReadAllBytesAsync(path);
            var at = all.AsSpan(0, 20_000).IndexOf((ReadOnlySpan<byte>)[0x55, 0xBA, 0x81, 0x10]);
            Assert.True(at > 0);
            ((ReadOnlySpan<byte>)[0xEC, 0x82, 0, 0]).CopyTo(all.AsSpan(at));
            await File.WriteAllBytesAsync(path, all);
        }

        await using var movo = await Projector.Open();
        var facts = (await movo.Engine.Look(path))!.Facts;
        if (light is null) Assert.DoesNotContain(facts, f => f.StartsWith('H')); else Assert.Contains(light, facts);
        // Untouched on a screen that has HDR, and a normal picture everywhere else. Each time the list and the picture have to say the same
        var bright = await movo.Start(path, Projector.AppleTv);
        Assert.Equal(Contracts.PlayHow.Repack, bright.How);
        Assert.Contains($"VIDEO-RANGE={range}", await movo.Text(bright, "film.m3u8"), StringComparison.Ordinal);
        var normal = await movo.Start(path, Projector.Chrome, id: "two");
        Assert.Contains("VIDEO-RANGE=SDR", await movo.Text(normal, "film.m3u8"), StringComparison.Ordinal);
        Assert.Equal("h264 bt709 bt709 bt709", Projector.Probe(await movo.Put(normal, "picture", clips, 0), "stream=codec_name,color_space,color_transfer,color_primaries"));
    }

    [Fact]
    public async Task Chapters_have_names_somebody_can_read()
    {
        (double From, double To, string? Name)[] marks = [(0, 3, "00:00:00.000"), (3, 6, "Chapter 02"), (6, 6.4, "Nothing"), (6.4, 9, "  The \tring "), (9, 12, null), (12, 15, "(00:00:12)"), (15, 18, "06"), (18, 23.5, "2001"), (23.5, 24, "End")];
        await File.WriteAllTextAsync(clips.In("names.txt"), ";FFMETADATA1\n" + string.Concat(marks.Select(m => FormattableString.Invariant($"[CHAPTER]\nTIMEBASE=1/1000\nSTART={m.From * 1000}\nEND={m.To * 1000}\n{(m.Name is null ? "" : $"title={m.Name}\n")}"))));
        var path = clips.In("names.mkv");
        Clips.Make("-i", clips.Film, "-i", clips.In("names.txt"), "-map", "0:v", "-map", "0:a:0", "-map_chapters", "1", "-c", "copy", path);
        await using var movo = await Projector.Open();
        // ffmpeg 6 lets the picture of this copy begin 21 ms after the sound, and movo counts from the first picture. ffmpeg 8 doesn't
        Assert.Equal([(0d, "Chapter 1"), (3d, "Chapter 2"), (6d, "The ring"), (9d, "Chapter 4"), (12d, "Chapter 5"), (15d, "Chapter 6"), (18d, "2001")], (await movo.Engine.Look(path))!.Chapters.Select(c => (Math.Round(c.At, 1), c.Name)));
    }

    [Fact]
    public async Task The_second_look_costs_nothing_and_a_changed_file_is_looked_at_again()
    {
        await using var movo = await Projector.Open();
        var path = clips.In("changing.mkv");
        File.Copy(clips.Film, path, true);
        Assert.Null(movo.Engine.Known(path));
        await movo.Engine.Look(path);
        var took = await Quickest.Of(TimeSpan.FromMilliseconds(200), async () => { for (var i = 0; i < 100; i++) await movo.Engine.Look(path); });
        Assert.True(took < TimeSpan.FromMilliseconds(200), $"{took.TotalMilliseconds} ms");
        Assert.Equal(360, movo.Engine.Known(path)!.Height);
        File.Copy(clips.Hdr, path, true);
        Assert.Contains("HDR10", (await movo.Engine.Look(path))!.Facts);
    }

    /// <summary>Two movos on one database stand for two people at the same moment: neither knows what the other one is about to keep.</summary>
    [Fact]
    public async Task Two_at_the_same_moment_keep_it_once_and_nothing_frightens_in_the_log()
    {
        var data = Directory.CreateTempSubdirectory("movo-two-").FullName;
        try
        {
            await using var one = await Projector.Open("--data", data);
            await using var two = await Projector.Open("--data", data);
            for (var i = 0; i < 6; i++)
            {
                var path = clips.In($"new to both {i}.mkv");
                File.Copy(clips.Film, path, true);
                await Task.WhenAll(one.Engine.Look(path), two.Engine.Look(path));
                Assert.NotEmpty(await one.Films.Cuts(path, one.Films.Known(path)!, default));
                // Whoever comes later finds the same, and what was looked for in between stays. Nobody waits until it is saved, so that can take a moment
                Assert.Equal(new FileInfo(path).Length, (await one.Kept(path)).Size);
            }

            foreach (var word in new[] { "PlayFilms", "Exception", "Failed" }) Assert.DoesNotContain(word, one.Log.All + two.Log.All, StringComparison.Ordinal);
        }
        finally { Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools(); Directory.Delete(data, true); }
    }

    [Fact]
    public async Task movo_still_knows_it_after_a_restart()
    {
        var data = Directory.CreateTempSubdirectory("movo-kept-").FullName;
        try
        {
            await using (var before = await Projector.Open("--data", data)) { await before.Engine.Look(clips.Film); await before.Start(clips.Film, Projector.Chrome); await before.Kept(clips.Film); }
            // ffprobe isn't there any more, so it can only be from what was kept
            await using var movo = await Projector.Open("--data", data, "--Play:Ffprobe", "/nowhere/ffprobe");
            Assert.Null(movo.Engine.Known(clips.Film));
            await movo.Films.Remember(default);
            Assert.Equal(360, movo.Engine.Known(clips.Film)!.Height);
            Assert.Equal([0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5, 20, 22.5], (await movo.Films.Cuts(clips.Film, movo.Films.Known(clips.Film)!, default)).Select(c => Math.Round(c, 2)));
        }
        finally { Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools(); Directory.Delete(data, true); }
    }

    [Theory]
    [InlineData("film.mkv")]
    [InlineData("film.mp4")]
    public async Task Places_to_cut_come_from_the_list_in_the_file_and_are_right(string name)
    {
        await using var movo = await Projector.Open();
        var facts = (await movo.Films.Of(clips.In(name), default))!;
        Clips.Run("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "packet=pts_time,flags", "-of", "csv=p=0", clips.In(name)], out var said);
        var real = said.Split('\n').Where(l => l.Contains('K', StringComparison.Ordinal)).Select(l => double.Parse(l.Split(',')[0], System.Globalization.CultureInfo.InvariantCulture) - facts.Start).ToList();
        var found = await movo.Films.Cuts(clips.In(name), facts, default);
        Assert.Equal(real.Count, found.Count);
        for (var i = 0; i < real.Count; i++) Assert.Equal(real[i], found[i], 0.0015);
        // Only ffprobe's first look, no reading of the whole file
        Assert.Equal(0, movo.Programs.Running);
    }

    [Fact]
    public async Task What_is_not_a_video_is_nothing()
    {
        await using var movo = await Projector.Open();
        await File.WriteAllTextAsync(clips.In("words.mkv"), new string('x', 5000));
        await File.WriteAllBytesAsync(clips.In("cut.mkv"), (await File.ReadAllBytesAsync(clips.Film))[..600]);
        Assert.Null(await movo.Engine.Look(clips.In("words.mkv")));
        Assert.Null(await movo.Engine.Look(clips.In("cut.mkv")));
        Assert.Null(await movo.Engine.Look(clips.In("nothing.mkv")));
        Assert.Null(await movo.Engine.Look(clips.In("words.srt")));
        Assert.Equal("file", (await Assert.ThrowsAsync<Problem>(() => movo.Start(clips.In("words.mkv"), Projector.Chrome))).Code);
    }

    [Fact]
    public async Task Without_ffmpeg_movo_says_what_is_missing()
    {
        await using var movo = await Projector.Open("--Play:Ffprobe", "/nowhere/ffprobe");
        var problem = await Assert.ThrowsAsync<Problem>(() => movo.Start(clips.Film, Projector.Chrome));
        Assert.Equal("ffmpeg", problem.Code);
        Assert.Contains("The Docker image brings it", problem.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Weighing_a_copy_begins_nothing()
    {
        await using var movo = await Projector.Open();
        Assert.Equal(Contracts.PlayHow.Repack, await movo.Engine.Weigh(clips.Film, Projector.Chrome, null));
        Assert.Equal(Contracts.PlayHow.AsIs, await movo.Engine.Weigh(clips.Mp4, Projector.Chrome, null));
        Assert.Equal(Contracts.PlayHow.Convert, await movo.Engine.Weigh(clips.Mp4, Projector.Chrome, 700));
        Assert.Equal(0, movo.Programs.Running);
        Assert.Empty(Directory.GetDirectories(movo.Shelf.Folder));
    }
}
