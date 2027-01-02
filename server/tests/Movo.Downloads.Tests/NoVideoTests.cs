using System.Diagnostics;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;
using static Movo.Fakes.FakeHead;

namespace Movo.Tests;

/// <summary>Downloads that are only called like a video. They end like any other download without a film, and what nobody can tell yet is never called that.</summary>
public sealed class NoVideoTests
{
    const string Id = "m-666277", Release = "Past.Lives.2023.1080p", Show = "s-95480";

    static byte[] Noise(int bytes) { var b = new byte[bytes]; new Random(3).NextBytes(b); return b; }
    static byte[] Zeros(int bytes) => new byte[bytes];
    static byte[] Program => Image(["BOOT", "SETUP.EXE;1", "README.TXT;1"]);

    /// <summary>A list of files that is longer than one part of the download, with a hole where the second part goes.</summary>
    static byte[] HalfAList()
    {
        byte[] b = [.. Program, .. Zeros(8 * 2048)];
        BitConverter.TryWriteBytes(b.AsSpan(16 * 2048 + 166), 3 * 2048);
        return b;
    }

    static byte[] What(string what) => what switch
    {
        "code" => Code(), "long code" => Code(6_000_000), "table" => Table(), "nothing" => [], "stream" => Stream(), "cut" => Stream(cut: 101), "with time" => Stream(lead: 4), "with checksums" => Stream(behind: 16),
        "matroska" => FakeFilm.Matroska(106, ["eng"]), "program" => Program, "film" => Image(["VIDEO_TS", "AUDIO_TS"]), "newer list" => Image(["README.TXT;1", "SETUP.EXE;1"], true),
        "zeros" => Zeros(60_000), "start is missing" => [.. Zeros(20_000), .. Noise(40_000)], "middle is missing" => [.. Noise(16_384), .. Zeros(40_000), .. Noise(4_000)],
        // The middle is at 30,000: a thousand bytes of the recording, and then the hole
        "middle ends in a hole" => [.. Noise(9_000), .. Zeros(11_000), .. Stream(60)[..11_000], .. Zeros(29_000)],
        "half a list" => HalfAList(), "list is cut" => HalfAList()[..(23 * 2048)], "list is missing" => Program[..(22 * 2048)], _ => throw new ArgumentException(what),
    };

    [Theory]
    [InlineData("Past.Lives.2023.1080p.ts", "code", "empty")]
    [InlineData("Past.Lives.2023.1080p.ts", "long code", "empty")]
    [InlineData("Past.Lives.2023.1080p.TS", "table", "empty")]
    [InlineData("Past.Lives.2023.1080p.ts", "nothing", "empty")]
    [InlineData("Past.Lives.2023.1080p.mts", "code", "empty")]
    [InlineData("Past.Lives.2023.1080p.m2ts", "code", "empty")]
    [InlineData("Past.Lives.2023.1080p.iso", "program", "empty")]
    [InlineData("Past.Lives.2023.1080p.iso", "film", "archive")]
    [InlineData("Past.Lives.2023.1080p.iso", "newer list", "archive")]
    [InlineData("Past.Lives.2023.1080p.iso", "half a list", "archive")]
    [InlineData("Past.Lives.2023.1080p.iso", "list is cut", "archive")]
    [InlineData("Past.Lives.2023.1080p.iso", "list is missing", "archive")]
    [InlineData("Past.Lives.2023.1080p.iso", "zeros", "archive")]
    public async Task Code_and_the_disc_of_a_program_end_like_unknown_content(string file, string what, string code)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Set<TagRules>(r => r.Ask = CheckWhen.Never);
        var id = await home.Arrives(Id, Release, new() { [file] = What(what) });
        var check = Assert.Single(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>());
        Assert.Equal((code, false), (check.Code, check.CanFile));
        Assert.Equal(code == "empty" ? "There is no film inside." : $"The film is still packed in \"{file}\", and movo can't unpack it.", check.Why);
        if (code == "empty") Assert.Equal("None of the 1 files is a film", Assert.Single(check.Clues).Text);
        await nora.Send("POST", $"/api/checks/{id}/no").Read<string>();
        await home.Round();
        Assert.Equal("r1", Assert.Single(home.Said.OfType<DownloadFailed>()).RequestId);
        Assert.Empty(home.InLibrary);
        Assert.Empty(home.Torrents.All);
    }

    [Theory]
    [InlineData("ts", "stream")]
    [InlineData("ts", "cut")]
    [InlineData("ts", "with checksums")]
    [InlineData("ts", "matroska")]
    [InlineData("m2ts", "with time")]
    [InlineData("mts", "with time")]
    public async Task A_finished_recording_is_filed_as_before(string ending, string what)
    {
        await using var home = await Home.Open();
        await home.Arrives(Id, Release, new() { [$"{Release}/{Release}.{ending}"] = What(what), [$"{Release}/{Release}.en.srt"] = [1] });
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).en.srt", $"Movies/Past Lives (2023)/Past Lives (2023).{ending}"], home.InLibrary);
        Assert.Empty(home.Said.OfType<CheckNeeded>());
    }

    [Theory]
    [InlineData("zeros")]
    [InlineData("start is missing")]
    [InlineData("middle is missing")]
    [InlineData("middle ends in a hole")]
    [InlineData("closed")]
    public async Task What_nobody_can_tell_yet_is_never_no_video(string what)
    {
        if (what == "closed" && (OperatingSystem.IsWindows() || Environment.UserName == "root")) return;
        await using var home = await Home.Open();
        var id = await home.Start(Id, Release);
        home.Torrents.Finish((await home.Job(id)).AppId!, new() { [$"{Release}.ts"] = What(what == "closed" ? "code" : what) });
        if (what == "closed") File.SetUnixFileMode(Path.Combine(home.Finished, $"{Release}.ts"), 0);
        await home.Round();
        var job = await home.Job(id);
        Assert.Equal(InsideKind.Video, Assert.Single(job.Files).Kind);
        Assert.NotEqual("empty", job.Doubt?.Code);
    }

    [Theory]
    [InlineData("start is missing")]
    [InlineData("middle is missing")]
    [InlineData("middle ends in a hole")]
    public void Only_a_download_asks_about_holes(string what)
    {
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllBytes(path, What(what));
            Assert.Null(Head.IsVideo(path, "a.ts", 60_000, holes: true));
            Assert.False(Head.IsVideo(path, "a.ts", 60_000));
        }
        finally { File.Delete(path); }
    }

    [Fact]
    public async Task A_recording_that_is_still_arriving_waits()
    {
        await using var home = await Home.Open();
        var id = await home.Start(Id, Release);
        home.Torrents.Finish((await home.Job(id)).AppId!, new() { [$"{Release}.ts"] = Stream() });
        // qBittorrent says how large it is, and here only its first bytes have come, or none
        var path = Path.Combine(home.Finished, $"{Release}.ts");
        foreach (var here in new[] { 0, 500 })
        {
            await File.WriteAllBytesAsync(path, Stream()[..here]);
            await home.Round();
            var job = await home.Job(id);
            Assert.Equal((Stage.Finished, null), (job.Stage, job.Doubt));
            Assert.Contains("movo waits until it's whole", job.Trouble);
        }

        await File.WriteAllBytesAsync(path, Stream());
        home.Clock.Now += TimeSpan.FromHours(1);
        await home.Round();
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).ts"], home.InLibrary);
    }

    [Fact]
    public async Task Code_next_to_a_film_stays_out_of_the_library()
    {
        await using var home = await Home.Open();
        await home.Arrives(Id, Release, new() { [$"{Release}/{Release}.mkv"] = FakeFilm.Matroska(106, ["eng"]), [$"{Release}/player/index.ts"] = Code(200), [$"{Release}/player/empty.ts"] = [], [$"{Release}/player.iso"] = Program });
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);

        // Before, each of them was an episode without a number, and movo asked about it
        await home.Arrives(Show, "Slow.Horses.S01.1080p", Enumerable.Range(1, 6).ToDictionary(n => $"Slow.Horses.S01.1080p/Slow.Horses.S01E{n:00}.1080p.ts", _ => Stream()).Append(new("Slow.Horses.S01.1080p/app/page.ts", Code(300))).ToDictionary(), seasons: [1], request: "r2");
        Assert.Equal(Enumerable.Range(1, 6).Select(n => $"Series/Slow Horses (2022)/Season 01/Slow Horses S01E{n:00}.ts"), home.InLibrary.Skip(1));
        Assert.Empty(home.Said.OfType<CheckNeeded>());
    }

    [Fact]
    public async Task Thousands_of_files_with_code_end_quickly()
    {
        await using var home = await Home.Open();
        await home.Set<TagRules>(r => r.Ask = CheckWhen.Never);
        var id = await home.Start(Id, Release);
        home.Torrents.Finish((await home.Job(id)).AppId!, Enumerable.Range(0, 4000).ToDictionary(n => $"{Release}/src/{n / 100}/page{n}.{(n % 50 == 0 ? "mts" : "ts")}", n => n % 40 == 0 ? [] : Code(900)));
        var watch = Stopwatch.StartNew();
        await home.Round();
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(10), $"It took {watch.Elapsed}");
        Assert.Equal(("empty", "None of the 4000 files is a film"), (await home.Job(id)).Doubt is { } d ? (d.Code, d.Clues[0].Text) : default);
        Assert.Empty(home.InLibrary);
    }

    [Fact]
    public async Task Only_what_can_be_a_film_is_offered_from_the_download_folder()
    {
        await using var home = await Home.Open();
        void Put(string name, byte[] start, int bytes)
        {
            var path = Path.Combine(home.Finished, name);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, start);
            using var file = File.OpenWrite(path);
            file.SetLength(bytes);
        }

        const int large = 6_000_000;
        for (var n = 0; n < 3000; n++) Put($"website/src/{n / 100}/page{n}.ts", Code(400), 400);
        Put("page.ts", Code(400), 400);
        File.WriteAllBytes(Path.Combine(home.Finished, "all.ts"), Code(large));
        Put("Dune.2021.ts", Stream(), large);
        Put("Coco.2017/Coco.2017.m2ts", Stream(lead: 4), large);
        Put("Coco.2017/player/index.ts", Code(400), 400);
        Put("nobody knows.ts", [], large);
        Put("closed.ts", Code(400), large);
        var closed = !OperatingSystem.IsWindows() && Environment.UserName != "root";
        if (closed && !OperatingSystem.IsWindows()) File.SetUnixFileMode(Path.Combine(home.Finished, "closed.ts"), 0);
        IReadOnlyList<LooseFile> found = [];
        var took = await Quickest.Of(TimeSpan.FromSeconds(3), async () => found = await home.With<IDownloads, IReadOnlyList<LooseFile>>(d => d.Loose()));
        Assert.True(took < TimeSpan.FromSeconds(3), $"It took {took}");
        // The last two may be films: one is empty so far, and movo isn't allowed to look into the other
        Assert.Equal(["Coco.2017", "Dune.2021.ts", "nobody knows.ts", .. closed ? new[] { "closed.ts" } : []], found.Select(f => Path.GetFileName(f.Path)).OrderBy(n => n == "closed.ts").ThenBy(n => n, StringComparer.Ordinal));
        Assert.All(found, f => Assert.Equal(large, f.Size));
    }

    [Theory, InlineData(false), InlineData(true)]
    public async Task Code_in_the_folder_of_a_title_is_no_second_film(bool recording)
    {
        await using var home = await Home.Open(folders: (library, root) => library.All.Add(new("Kids", Directory.CreateDirectory(Path.Combine(root, "Kids")).FullName, TitleKind.Movie, null, "kids")));
        void Put(string name, byte[] what) { var path = Path.Combine(home.Root, "Movies", name); Directory.CreateDirectory(Path.GetDirectoryName(path)!); File.WriteAllBytes(path, what); }
        Put("My Coco/Coco.mkv", FakeFilm.Matroska(105, ["eng"]));
        Put("My Coco/art/poster.jpg", [1]);
        Put("My Coco/Coco-trailer.ts", Stream());
        Put("My Coco/Page-trailer.ts", Code(300));
        Put("My Coco/page.ts", recording ? Stream() : Code(300));
        await home.Library.Add("m-354912", [new(Path.Combine(home.Movies, "My Coco", "Coco.mkv"), 1, new Names().Read("Coco"), [])], []);
        await home.With<Desk, string?>(d => d.Fix("m-354912", new(null, null, "Kids"), default));
        await home.Round();
        // The whole folder goes when it is the title's own. With another recording in it, only what is called like the film goes
        Assert.Equal(recording ? ["Kids/Coco (2017)/Coco.mkv"] : ["Kids/My Coco/Coco-trailer.ts", "Kids/My Coco/Coco.mkv", "Kids/My Coco/art/poster.jpg"], home.Files(Path.Combine(home.Root, "Kids")));
        Assert.Contains("Movies/My Coco/Page-trailer.ts", home.InLibrary);
        Assert.Contains("Movies/My Coco/page.ts", home.InLibrary);
    }

    [Theory, InlineData(false), InlineData(true)]
    public async Task Code_that_is_called_like_the_subtitles_does_not_keep_them(bool recording)
    {
        await using var home = await Home.Open(folders: (library, root) => library.All.Add(new("Kids", Directory.CreateDirectory(Path.Combine(root, "Kids")).FullName, TitleKind.Movie, null, "kids")));
        foreach (var (name, what) in new[] { ("Coco.mkv", FakeFilm.Matroska(105, ["eng"])), ("Coco.hu.srt", [1]), ("Coco.hu.ts", recording ? Stream() : Code(300)) }) await File.WriteAllBytesAsync(Path.Combine(home.Movies, name), what);
        await home.Library.Add("m-354912", [new(Path.Combine(home.Movies, "Coco.mkv"), 1, new Names().Read("Coco"), [])], []);
        await home.With<Desk, string?>(d => d.Fix("m-354912", new(null, null, "Kids"), default));
        await home.Round();
        Assert.Equal(recording ? ["Movies/Coco.hu.srt", "Movies/Coco.hu.ts"] : ["Movies/Coco.hu.ts"], home.InLibrary);
    }
}
