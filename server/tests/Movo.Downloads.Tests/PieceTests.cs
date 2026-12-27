using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Names, folders, languages and lengths, one by one.</summary>
public class PieceTests
{
    [Theory]
    [InlineData("Dune: Part Two", "Dune Part Two"), InlineData("AC/DC", "AC-DC"), InlineData("What If...?", "What If"), InlineData("...And Justice", "And Justice"), InlineData("CON", "CON_"), InlineData("nul.txt", "nul.txt_"), InlineData("  a   b  ", "a b"), InlineData("???", "Untitled")]
    [InlineData("Up\u202Egnp.exe", "Upgnp.exe"), InlineData("tab\there", "tabhere"), InlineData("Amélie", "Amélie")]
    public void Names_are_safe_everywhere(string name, string safe) => Assert.Equal(safe, Downloads.Names.Safe(name));

    [Fact]
    public void One_of_two_names_goes_and_the_only_one_stays()
    {
        var folder = Directory.CreateTempSubdirectory("movo-names-").FullName;
        try
        {
            string In(string name) => Path.Combine(folder, name);
            File.WriteAllText(In("a"), "film");
            Assert.True(Disk.Link(In("a"), In("b")));
            Assert.True(Disk.LetGo(In("a"), In("b"), In("aside")));
            Assert.Equal([In("b")], Directory.GetFiles(folder));

            File.CreateSymbolicLink(In("c"), In("b"));
            Assert.False(Disk.LetGo(In("b"), In("c"), In("aside")));
            Assert.False(Disk.LetGo(In("b"), In("nowhere"), In("aside")));
            Assert.Equal("film", File.ReadAllText(In("b")));
            Assert.False(File.Exists(In("aside")));
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public void A_long_name_is_cut_by_its_bytes()
    {
        var safe = Downloads.Names.Safe(new string('기', 200));
        Assert.True(System.Text.Encoding.UTF8.GetByteCount(safe) <= 180);
        Assert.Equal(60, safe.Length);
    }

    [Theory]
    [InlineData("../../etc/passwd"), InlineData("a/../../b"), InlineData("/etc/passwd"), InlineData("a//b"), InlineData("..\\..\\b"), InlineData("a/./b"), InlineData("")]
    public void No_name_leaves_its_folder(string name) => Assert.Null(Contents.Within(Path.GetTempPath(), name));

    [Fact]
    public void A_link_in_a_download_is_not_followed()
    {
        var root = Directory.CreateTempSubdirectory("movo-link-").FullName;
        Directory.CreateDirectory(Path.Combine(root, "in"));
        File.WriteAllText(Path.Combine(root, "secret.mkv"), "x");
        File.CreateSymbolicLink(Path.Combine(root, "in", "film.mkv"), Path.Combine(root, "secret.mkv"));
        Directory.CreateSymbolicLink(Path.Combine(root, "in", "sub"), root);
        Assert.Null(Contents.Within(Path.Combine(root, "in"), "film.mkv"));
        Assert.Null(Contents.Within(Path.Combine(root, "in"), "sub/secret.mkv"));
        Assert.Empty(Contents.All(Path.Combine(root, "in")));
        Directory.Delete(root, true);
    }

    [Theory]
    [InlineData("Hungarian.srt", ".hu.srt"), InlineData("film.en.forced.srt", ".en.forced.srt"), InlineData("2_English.srt", ".en.srt"), InlineData("Film.2023.hun.sdh.ass", ".hu.sdh.ass"), InlineData("Film.2023.srt", ".srt"), InlineData("magyar.srt", ".hu.srt"), InlineData("The.Danish.Girl.2015.1080p.WEB.srt", ".srt")]
    public void Subtitles_say_their_language(string file, string ending) => Assert.Equal(ending, Downloads.Names.SubtitleEnding(file));

    [Fact]
    public void Several_episodes_in_one_file()
    {
        EpisodeRef E(int s, int n) => new(s, n);
        Assert.Equal("S01E01", Downloads.Names.Code([E(1, 1)]));
        Assert.Equal("S01E01-E03", Downloads.Names.Code([E(1, 3), E(1, 1), E(1, 2)]));
        Assert.Equal("S01E01E04", Downloads.Names.Code([E(1, 1), E(1, 4)]));
        Assert.Equal("S00E12", Downloads.Names.Code([E(0, 12)]));
    }

    static MediaFacts? Read(byte[] film)
    {
        var file = Path.GetTempFileName();
        File.WriteAllBytes(file, film);
        try { return Media.Read(file); }
        finally { File.Delete(file); }
    }

    [Fact]
    public void Reads_length_picture_and_languages_from_the_file()
    {
        var mkv = Read(FakeFilm.Matroska(106.5, ["hun", "en-US", "und"], ["ger"], 3840, 1600, commentary: false))!;
        Assert.Equal((106.5, 3840, 1600, false), (Math.Round(mkv.Minutes!.Value, 3), mkv.Width, mkv.Height, mkv.Cut));
        Assert.Equal(["Hungarian", "English"], mkv.Sound);
        Assert.Equal(["German"], mkv.Subtitles);
        Assert.Equal(["Hungarian"], Read(FakeFilm.Matroska(90, ["hun"], commentary: true))!.Sound);
        var mp4 = Read(FakeFilm.Mp4(45, ["eng", "hun"]))!;
        Assert.Equal((45d, 1280, 720), (mp4.Minutes, mp4.Width, mp4.Height));
        Assert.Equal(["English", "Hungarian"], mp4.Sound);
    }

    [Fact]
    public void Nonsense_in_a_file_does_no_harm()
    {
        var chance = new Random(7);
        foreach (var film in new[] { FakeFilm.Matroska(100, ["eng"], ["hun"]), FakeFilm.Mp4(100, ["eng"]) })
            for (var i = 0; i < 400; i++)
            {
                var bad = film.ToArray();
                for (var n = 0; n < 6; n++) bad[chance.Next(4, bad.Length)] = (byte)chance.Next(256);
                Read(bad[..chance.Next(12, bad.Length)]);
            }

        Assert.Null(Read("RIFF....AVI LIST"u8.ToArray()));
        Assert.Null(Read([]));
    }

    static readonly SavedApp App = new(AppKind.QBittorrent, "http://x", null, null, null, null, "/downloads", "/media/downloads") { Before = [new("/old", "/media/old")] };

    [Theory]
    [InlineData("/downloads", "/media/downloads"), InlineData("/downloads/a/b", "/media/downloads/a/b"), InlineData("/downloads2", null), InlineData("/downloads/../etc", null), InlineData("/old/x", "/media/old/x"), InlineData("/tmp-un/x", "/ssd/un/x")]
    public void Knows_a_folder_by_both_names(string theirs, string? ours) => Assert.Equal(ours, Where.Ours(App, new() { TheirUnfinished = "/tmp-un", Unfinished = "/ssd/un" }, theirs));

    [Fact]
    public void Windows_and_docker_name_the_same_folder()
    {
        var windows = App with { Theirs = @"D:\Downloads", Ours = "/mnt/d/Downloads" };
        Assert.Equal("/mnt/d/Downloads/Film/a.mkv", Where.Ours(windows, new(), @"d:\downloads\Film\a.mkv"));
        Assert.Equal([@"D:\Downloads\new", "/mnt/d/Downloads/new"], Where.TheirNames(windows, "/mnt/d/Downloads/new"));
        Assert.Equal(["/unfinished", "/media/unfinished"], Where.TheirNames(App, "/media/unfinished"));
    }

    static Finder Guess() => new(null!, null!, null!, null!, null!, new DiskNames(), null!, null!);

    [Fact]
    public void Finds_folders_that_could_be_the_one()
    {
        var root = Directory.CreateTempSubdirectory("movo-find-").FullName;
        foreach (var f in new[] { "media/Movies", "media/downloads", "media/other" }) Directory.CreateDirectory(Path.Combine(root, f));
        Assert.Equal(Path.Combine(root, "media", "downloads"), Guess().Guesses("/data/downloads", [Path.Combine(root, "media", "Movies")]).First(g => g.StartsWith(root, StringComparison.Ordinal)));
        Directory.Delete(root, true);
    }

    [Theory]
    [InlineData("magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01&dn=x", "abcdef0123456789abcdef0123456789abcdef01")]
    [InlineData("magnet:?dn=x&xt=urn:btih:VPG66AJDIVTYTK6N54ASGRLHRGV433YB", "abcdef0123456789abcdef0123456789abcdef01")]
    [InlineData("magnet:?xt=urn:btmh:1220abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789", "abcdef0123456789abcdef0123456789abcdef01")]
    public void Reads_the_hash_of_a_magnet_link(string magnet, string hash) => Assert.Equal(hash, TorrentFile.MagnetHash(magnet));

    [Theory, InlineData("http://x"), InlineData("magnet:?xt=urn:btih:zz"), InlineData("magnet:?xt=urn:btih:ABCDEF0123456789ABCDEF0123456789ABCDEF01\nhttp://evil/x.torrent"), InlineData("")]
    public void Refuses_what_is_no_magnet_link(string magnet) => Assert.Equal("not-a-torrent", Assert.Throws<Problem>(() => TorrentFile.MagnetHash(magnet)).Code);

    [Fact]
    public void Knows_the_size_before_it_starts()
    {
        Assert.Equal(3, TorrentFile.Size(TorrentFile.Make("a", [1, 2, 3], "x")));
        Assert.Equal(30, TorrentFile.Size("d4:infod5:filesld6:lengthi10e4:pathl1:aeed6:lengthi20e4:pathl1:beee4:name1:xee"u8));
        Assert.Equal(16, Sabnzbd.Size(Sabnzbd.TestFile()));
    }

    [Theory]
    [InlineData("192.168.1.20:8080", "http://192.168.1.20:8080/"), InlineData("https://nas.local/sab/", "https://nas.local/sab/"), InlineData("http://x:8080/#/torrents", "http://x:8080/")]
    public void Reads_an_address_the_way_people_write_it(string typed, string address) => Assert.Equal(address, Address.Base(typed, "").ToString());
}
