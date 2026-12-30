using System.Text;

namespace Movo.Play.Tests;

/// <summary>Subtitles from inside a film and from the files beside it.</summary>
[Collection(Clips.Name)]
public sealed class WordsTests(Clips clips)
{
    [Fact]
    public async Task Those_inside_come_as_WebVTT_without_reading_the_whole_film()
    {
        await using var movo = await Projector.Open("--Play:Ffmpeg", "/nowhere/ffmpeg");
        var film = await movo.Start(clips.Film, Projector.AndroidTv);
        var one = film.Subtitles.Single(s => s.Id == "in-3");
        Assert.Equal(("Hungarian", false), (one.Name, one.Picture));
        Assert.Equal("WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nThe first <i>line</i>\n\n00:00:14.200 --> 00:00:16.000\nSecond &amp; last\n\n", await movo.Client.GetStringAsync(one.Url));
        Assert.Equal("WEBVTT\n\n00:00:14.200 --> 00:00:16.000\nSecond &amp; last\n\n", await movo.Client.GetStringAsync(one.Url + "?from=10&to=20"));
        // Drawn ones have no address
        Assert.Null(film.Subtitles.Single(s => s.Picture).Url);
    }

    [Fact]
    public async Task Those_in_an_mp4_come_too()
    {
        var path = clips.In("spoken.mp4");
        // Made anew, because some versions of ffmpeg let the picture of the other clip begin a blink late, and the words are counted from the picture
        Clips.Make("-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=24", "-i", clips.In("words.srt"), "-map", "0", "-map", "1", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:s", "mov_text", "-metadata:s:s:0", "language=ger", path);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome);
        var one = Assert.Single(film.Subtitles);
        Assert.Equal("German", one.Language);
        Assert.Equal("WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nThe first <i>line</i>\n\n00:00:14.200 --> 00:00:16.000\nSecond &amp; last\n\n", await movo.Client.GetStringAsync(one.Url));
        Assert.DoesNotContain("The first", await movo.Client.GetStringAsync(one.Url + "?from=10"), StringComparison.Ordinal);
        await Projector.Until(() => movo.Programs.Running == 0, "ffmpeg is still there");
    }

    [Fact]
    public async Task Files_beside_the_film_are_found_by_their_names()
    {
        CodePagesEncodingProvider.Instance.GetEncoding(1250);
        var folder = Directory.CreateDirectory(clips.In("beside")).FullName;
        var film = Path.Combine(folder, "Vuk (1981).mkv");
        File.Copy(clips.Film, film, true);
        const string words = "1\r\n00:00:02,000 --> 00:00:04,000\r\nŐrült űrhajó\r\n\r\n";
        await File.WriteAllBytesAsync(Path.Combine(folder, "Vuk (1981).hu.srt"), CodePagesEncodingProvider.Instance.GetEncoding(1250)!.GetBytes(words));
        await File.WriteAllTextAsync(Path.Combine(folder, "Vuk (1981).en.forced.srt"), words, Encoding.Unicode);
        await File.WriteAllTextAsync(Path.Combine(folder, "Vuk (1981).en.sdh.srt"), words, new UTF8Encoding(true));
        await File.WriteAllTextAsync(Path.Combine(folder, "Vuk (1981) 2.hu.srt"), words);
        await File.WriteAllTextAsync(Path.Combine(folder, "Other.hu.srt"), words);
        // Another film in the same folder, so each has its own
        File.Copy(clips.Film, Path.Combine(folder, "Other.mkv"), true);
        await using var movo = await Projector.Open();
        var beside = (await movo.Start(film, Projector.AndroidTv)).Subtitles.Where(s => s.Id.StartsWith("by-", StringComparison.Ordinal)).ToList();
        Assert.Equal(["English, only foreign words", "English, describes sounds", "Hungarian"], beside.Select(s => s.Name));
        foreach (var one in beside) Assert.Equal("WEBVTT\n\n00:00:02.000 --> 00:00:04.000\nŐrült űrhajó\n\n", await movo.Client.GetStringAsync(one.Url));
        Assert.Contains("Hungarian", (await movo.Engine.Look(film))!.Subtitles);
    }

    [Theory]
    [InlineData("Kitchen Fire (2023) HDR 1080p.mkv", "Kitchen Fire (2023).en.srt", "English")]
    [InlineData("Kitchen Fire (2023) HDR 1080p.mkv", "2_English.srt", "English")]
    [InlineData("Kitchen Fire (2023) HDR 1080p.mkv", "kitchen.fire.2023.hu.forced.srt", "Hungarian, only foreign words")]
    [InlineData("Kitchen Fire (2023) HDR 1080p.mkv", "words.srt", "Language not named")]
    [InlineData("It (2017).mkv", "It.srt", "Language not named")]
    [InlineData("It (2017).mkv", "It.it.srt", "Italian")]
    [InlineData("The.Interview.2014.mkv", "The Interview (2014).en.srt", "English")]
    [InlineData("Kitchen Fire (2023).mkv", "Kitchen Fire-trailer.en.srt", null)]
    [InlineData("Low.Tide.S01E01.mkv", "Low Tide 1x01 Hungarian.srt", "Hungarian")]
    [InlineData("Low.Tide.S01E01.mkv", "Low.Tide.S01E02.hu.srt", null)]
    public async Task When_there_is_only_one_film_all_of_them_are_its_own(string film, string words, string? name)
    {
        var folder = Directory.CreateDirectory(clips.In(Guid.NewGuid().ToString("N"))).FullName;
        File.Copy(clips.Film, Path.Combine(folder, film));
        await File.WriteAllTextAsync(Path.Combine(folder, words), "1\n00:00:02,000 --> 00:00:04,000\nHello\n\n");
        // A small trailer beside it is no other film
        await File.WriteAllBytesAsync(Path.Combine(folder, "Something-trailer.mkv"), new byte[1000]);
        await using var movo = await Projector.Open();
        var found = (await movo.Start(Path.Combine(folder, film), Projector.AndroidTv)).Subtitles.Where(s => s.Id.StartsWith("by-", StringComparison.Ordinal));
        Assert.Equal(name is null ? [] : [name], found.Select(s => s.Name));
    }

    /// <summary>In an mp4 it stands somewhere else than in Matroska, and the ffprobe of movo's image doesn't look there.</summary>
    [Fact]
    public async Task A_name_that_somebody_gave_a_sound_is_shown_from_an_mp4_too()
    {
        var path = clips.In("spoken-about.mp4");
        Clips.Make("-i", clips.Film, "-map", "0:v", "-map", "0:a:0", "-map", "0:a:0", "-c", "copy", "-metadata:s:a:1", "title=Commentary by the director", path);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome);
        Assert.Equal(["English, AAC stereo", "English, AAC stereo, commentary"], film.Sounds.Select(s => s.Name));
        Assert.InRange(film.Rate, new FileInfo(path).Length * 8 / 24_000 - 60, new FileInfo(path).Length * 8 / 24_000 + 60);
    }

    /// <summary>Sizes that somebody made up: far behind the end, too large to add up, smaller than the box itself, and a track that stops in the middle.</summary>
    [Theory]
    [InlineData("0000000866726565" + "000000016d6f6f76" + "7fffffffffffffff")]
    [InlineData("0000000866726565" + "0000000166726565" + "7fffffffffffffff" + "000000086d6f6f76")]
    [InlineData("000000046d6f6f760000000000000000")]
    [InlineData("000000206d6f6f76" + "00000018" + "7472616b" + "0000ffff" + "746b6864" + "0000000000000000")]
    [InlineData("")]
    public async Task A_broken_mp4_has_no_names_and_hurts_nobody(string bytes)
    {
        var path = clips.In($"{Guid.NewGuid():N}.mp4");
        await File.WriteAllBytesAsync(path, Convert.FromHexString(bytes));
        Assert.Empty(Keys.Names(path));
    }

    [Theory]
    [InlineData("<font color=red>Red</font> <b>and <i>bold</b></i>", "Red <b>and <i>bold</i></b>")]
    [InlineData("{\\an8}Up <script>alert(1)</script>", "Up alert(1)")]
    [InlineData("a < b & c --> d", "a &lt; b &amp; c --&gt; d")]
    [InlineData("{\\i1}Slanted{\\i0}\\Nnext", "<i>Slanted</i>\nnext")]
    [InlineData("{\\p1}m 0 0 l 100 0{\\p0}", "")]
    public void Only_words_get_through(string raw, string clean) => Assert.Equal(clean, Speech.Clean(raw));

    [Fact]
    public async Task Those_that_come_while_the_film_runs_are_there_without_starting_again()
    {
        var folder = Directory.CreateDirectory(clips.In("later")).FullName;
        var (path, words) = (Path.Combine(folder, "Film.mkv"), Path.Combine(folder, "Film.de.srt"));
        File.Copy(clips.Film, path, true);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome, 5);
        var part = await movo.Bytes(film, "picture-1.m4s");
        Assert.DoesNotContain(film.Subtitles, s => s.Language == "German");

        await File.WriteAllTextAsync(words, "1\n00:00:01,000 --> 00:00:02,000\nGuten Tag\n\n");
        var now = (await movo.Engine.Again("one", 6))!;
        var german = now.Subtitles.Single(s => s.Language == "German");
        Assert.Equal((film.Url, 6d, film.Subtitles.Count + 1), (now.Url, now.From, now.Subtitles.Count));
        Assert.Contains("Guten Tag", await movo.Client.GetStringAsync(german.Url), StringComparison.Ordinal);
        Assert.Equal(part, await movo.Bytes(film, "picture-1.m4s"));

        // Somebody moves them, so the file is another one under the same name
        await File.WriteAllTextAsync(words, "1\n00:00:03,000 --> 00:00:04,000\nGuten Abend\n\n");
        File.SetLastWriteTimeUtc(words, DateTime.UtcNow.AddMinutes(1));
        now = (await movo.Engine.Again("one", 6))!;
        Assert.Contains("Guten Abend", await movo.Client.GetStringAsync(now.Subtitles.Single(s => s.Language == "German").Url), StringComparison.Ordinal);

        File.Delete(words);
        Assert.DoesNotContain((await movo.Engine.Again("one", 6))!.Subtitles, s => s.Language == "German");
        Assert.Equal(System.Net.HttpStatusCode.NotFound, (await movo.Client.GetAsync(german.Url)).StatusCode);
        await movo.Engine.End("one");
        Assert.Null(await movo.Engine.Again("one", 6));
    }

    [Fact]
    public async Task No_player_fetches_those_for_foreign_words_by_itself()
    {
        var folder = Directory.CreateTempSubdirectory("movo-forced").FullName;
        try
        {
            var path = Path.Combine(folder, "Film.mkv");
            File.Copy(clips.Film, path);
            await File.WriteAllTextAsync(Path.Combine(folder, "Film.hu.forced.srt"), "1\n00:00:01,000 --> 00:00:02,000\nKIJÁRAT\n\n");
            await using var movo = await Projector.Open();
            var film = await movo.Start(path, Projector.AppleTv);
            Assert.Contains(film.Subtitles, s => s.Forced);
            var list = await movo.Text(film, "film.m3u8");
            Assert.Contains("only foreign words", list, StringComparison.Ordinal);
            Assert.DoesNotContain("FORCED", list, StringComparison.Ordinal);
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public async Task A_playlist_has_them_in_pages_with_the_time_of_the_picture()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.AppleTv);
        Assert.Contains("TYPE=SUBTITLES,GROUP-ID=\"words\",NAME=\"1. Hungarian\",LANGUAGE=\"hu\"", await movo.Text(film, "film.m3u8"), StringComparison.Ordinal);
        Assert.Contains("in-3/0.vtt", await movo.Text(film, "words/in-3.m3u8"), StringComparison.Ordinal);
        Assert.StartsWith("WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\n\n00:00:01.000", await movo.Text(film, "words/in-3/0.vtt"), StringComparison.Ordinal);
        Assert.Equal(System.Net.HttpStatusCode.NotFound, (await movo.Client.GetAsync(Projector.Beside(film.Url, "words/in-3/1.vtt"))).StatusCode);
    }
}
