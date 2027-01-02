using System.Text.RegularExpressions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>What the page of a title says is in a film: only what movo has read in it, read once and in a quiet moment.</summary>
[Collection(Clips.Name)]
public sealed class InsideTests(Clips clips)
{
    static readonly string[] NothingIsMade = ["--Play:StripRoom", "0", "--Play:GlimpseRoom", "0"];

    static (long Size, DateTimeOffset At) Now(string path) => (new FileInfo(path).Length, new DateTimeOffset(File.GetLastWriteTimeUtc(path), TimeSpan.Zero));

    static async Task<FilmFacts?> Found(Projector movo, string path)
    {
        await movo.Films.Of(path, default, whole: true);
        var (size, at) = Now(path);
        // The library only keeps whole milliseconds
        Assert.True(movo.Films.Read(path, size, DateTimeOffset.FromUnixTimeMilliseconds(at.ToUnixTimeMilliseconds()), out var found));
        return found;
    }

    /// <summary>Short and small, with these tracks after the picture.</summary>
    string Film(string name, params string[] tracks)
    {
        var path = clips.In(name);
        Clips.Make(["-f", "lavfi", "-i", "color=s=320x180:r=24:d=3", "-f", "lavfi", "-i", "sine=f=440:r=48000:d=3", "-i", clips.In("words.srt"), "-map", "0:v", .. tracks, "-t", "3", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-c:s", "srt", path]);
        return path;
    }

    // ---------- What is in it ----------

    [Fact]
    public async Task Marks_in_the_file_say_for_whom_a_track_is()
    {
        await using var movo = await Projector.Open();
        var path = Film("marked.mkv", "-map", "1:a", "-map", "1:a", "-map", "2:s", "-ac:a:0", "6", "-ac:a:1", "2", "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=eng", "-metadata:s:s:0", "language=eng",
            "-disposition:a:0", "default", "-disposition:a:1", "visual_impaired", "-disposition:s:0", "hearing_impaired");
        Assert.Equal(new(180, false, false, false, 6, true, true, true), await Found(movo, path));
    }

    [Fact]
    public async Task Without_a_mark_a_clear_name_is_enough()
    {
        await using var movo = await Projector.Open();
        var path = Film("named.mkv", "-map", "1:a", "-map", "1:a", "-map", "2:s", "-ac:a", "2", "-metadata:s:a:1", "title=English - Audio Description", "-metadata:s:s:0", "title=English [SDH]", "-disposition:a:1", "0");
        Assert.Equal(new(180, false, false, false, 2, true, true, true), await Found(movo, path));
        // The same tracks, and nothing says anything about them
        path = Film("plain.mkv", "-map", "1:a", "-map", "1:a", "-map", "2:s", "-ac:a", "2", "-map_metadata", "-1", "-disposition:a:1", "0", "-disposition:s:0", "0");
        Assert.Equal(new(180, false, false, false, 2, false, false, true), await Found(movo, path));
    }

    [Fact]
    public async Task A_film_with_nothing_but_a_picture_has_none_of_it()
    {
        await using var movo = await Projector.Open();
        Assert.Equal(new(180, false, false, false, 0, false, false, false), await Found(movo, Film("mute.mkv", "-map_metadata", "-1")));
        Assert.Equal((true, false, 6), await Found(movo, clips.Hdr) is { } hdr ? (hdr.Hdr, hdr.DolbyVision, hdr.Channels) : default);
    }

    [Theory]
    [InlineData("SDH", true)]
    [InlineData("English (SDH)", true)]
    [InlineData("English [CC]", true)]
    [InlineData("Hard-of-hearing", true)]
    [InlineData("Deutsch für Hörgeschädigte", true)]
    [InlineData("Magyar hallássérülteknek", true)]
    [InlineData("English", false)]
    [InlineData("HI", false)]
    [InlineData("Accents", false)]
    [InlineData("cc", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Names_that_say_subtitles_are_for_the_hard_of_hearing(string? name, bool clear) => Assert.Equal(clear, Marks.Deaf(name));

    [Theory]
    [InlineData("Audio Description", true)]
    [InlineData("audiodescription", true)]
    [InlineData("English Descriptive Audio", true)]
    [InlineData("English AD 5.1", true)]
    [InlineData("Audiodeskription", true)]
    [InlineData("Hörfilmfassung", true)]
    [InlineData("Magyar audionarráció", true)]
    [InlineData("For the visually impaired", true)]
    [InlineData("English", false)]
    [InlineData("Adventure", false)]
    [InlineData("Ad", false)]
    [InlineData("Undescribed", false)]
    [InlineData("Stereo", false)]
    [InlineData(null, false)]
    public void Names_that_say_a_sound_describes_the_picture(string? name, bool clear) => Assert.Equal(clear, Marks.Blind(name));

    [Theory]
    [InlineData("Forced", true)]
    [InlineData("English (Forced)", true)]
    [InlineData("Français forcés", true)]
    [InlineData("Foreign parts only", true)]
    [InlineData("Signs & Songs", true)]
    [InlineData("English signs/songs", true)]
    [InlineData("English", false)]
    [InlineData("English [Non-Forced]", false)]
    [InlineData("Not forced", false)]
    [InlineData("Air Force", false)]
    [InlineData("Enforced", false)]
    [InlineData("Songs", false)]
    [InlineData(null, false)]
    public void Names_that_say_subtitles_are_only_for_the_foreign_words(string? name, bool clear) => Assert.Equal(clear, Marks.Few(name));

    /// <summary>With those nobody can follow a film. The page promises none, and the player says the same about them.</summary>
    [Fact]
    public async Task Subtitles_only_for_the_foreign_words_are_no_subtitles_on_the_page()
    {
        await using var movo = await Projector.Open();
        string[] marked = ["-map", "1:a", "-map", "2:s", "-map_metadata", "-1", "-metadata:s:s:0", "language=eng"];
        Assert.Equal(new(180, false, false, false, 1, false, false, false), await Found(movo, Film("few.mkv", [.. marked, "-disposition:s:0", "forced+hearing_impaired"])));
        Assert.False((await Found(movo, Film("few-named.mkv", [.. marked, "-disposition:s:0", "0", "-metadata:s:s:0", "title=English (Forced)"])))!.Subtitles);
        // One for the whole film beside it is enough
        var both = Film("few-and-all.mkv", [.. marked, "-map", "2:s", "-disposition:s:0", "forced", "-disposition:s:1", "0"]);
        Assert.Equal(new(180, false, false, false, 1, false, false, true), await Found(movo, both));
    }

    static Words Track(string? language, string? title, bool forced = false) => new("in-3", 3, null, "subrip", language, title, forced, false, false, 0, 0);

    [Fact]
    public void The_player_says_which_subtitles_are_only_for_the_foreign_words() => Assert.Equal(["English, only foreign words", "English, only foreign words", "English"],
        new[] { Track("English", null, true), Track("English", "English (Forced)"), Track("English", "English") }.Select(Telling.Name));

    [Fact]
    public void The_player_says_which_sound_describes_the_picture() => Assert.Equal(
        ["English, Dolby Digital Plus stereo, describes the picture", "English, Dolby Digital Plus stereo, describes the picture", "English, Dolby Digital Plus stereo, commentary", "English, Dolby Digital Plus 5.1", "English, Dolby Digital Plus stereo"],
        new[]
        {
            Sound(2, describes: true),
            // An older movo read this one, and its name is clear
            Sound(2, title: "English - Audio Description", describes: null), Sound(2, title: "Commentary with the AD", comment: true, describes: false), Sound(6), Sound(2, describes: null),
        }.Select(Telling.Name));

    [Fact]
    public void The_page_lists_every_sound_and_all_subtitles()
    {
        var film = Facts(1920, 1080, Light.Normal, Sound(6, true), Sound(2, title: "Audio Description", describes: null), Sound(2, comment: true)) with
        {
            Words = [Track("English", "SDH"), Track("English", "Forced"), Track(null, "Director"), Track("German", null) with { Codec = "unknown" }],
        };
        var all = Telling.Look(film, [Track("Hungarian", null)]).Tracks!;
        Assert.Equal(
        [
            new("English", "English, Dolby Digital Plus Atmos", 6, true, false, false), new("English", "English, Dolby Digital Plus stereo, describes the picture", 2, false, true, false),
            new("English", "English, Dolby Digital Plus stereo, commentary", 2, false, false, true),
        ], all.Sounds);
        // The one beside the file first, and not the one that movo can't show
        Assert.Equal([new("Hungarian", "Hungarian", false, false), new("English", "English, describes sounds", true, false), new("English", "English, only foreign words", false, true), new(null, "Director", false, false)], all.Subtitles);
    }

    static Facts Facts(int width, int height, Light light = Light.Normal, params Sound[] sounds) => new("matroska", "mkv", 6000, 6000, 10_000_000, new(0, "hevc", null, 150, 10, width, height, 24, light, light is Light.DolbyVision ? 8 : null, 6, light, true, false), sounds, [], [], 0);
    static Sound Sound(int channels, bool atmos = false, string? title = null, bool comment = false, bool? describes = false) => new(1, "eac3", null, channels, 48000, 640_000, 0, null, "English", title, true, comment, atmos) { Describes = describes };

    /// <summary>The player and the page say the same about every size.</summary>
    [Theory]
    [InlineData(3840, 2160, 2160, "4K")]
    [InlineData(3840, 1600, 2160, "4K")]
    [InlineData(1920, 1080, 1080, "1080p")]
    [InlineData(1920, 800, 1080, "1080p")]
    [InlineData(1904, 792, 1080, "1080p")]
    [InlineData(1440, 1080, 1080, "1080p")]
    [InlineData(1280, 536, 720, "720p")]
    [InlineData(720, 576, 576, "576p")]
    [InlineData(640, 480, 480, "480p")]
    [InlineData(7680, 3200, 4320, "8K")]
    public void A_wide_film_counts_by_its_width(int width, int height, int lines, string says) =>
        Assert.Equal((lines, says), (Telling.Short(Facts(width, height)).Resolution, Telling.Facts(Facts(width, height))[0]));

    [Fact]
    public void Atmos_Dolby_Vision_and_the_most_speakers_come_from_the_tracks()
    {
        var film = Telling.Short(Facts(3840, 2160, Light.DolbyVision, Sound(2), Sound(8, true), Sound(6)));
        Assert.Equal((true, true, true, 8), (film.Hdr, film.DolbyVision, film.Atmos, film.Channels));
        Assert.Equal((true, false, false), Telling.Short(Facts(3840, 2160, Light.Hlg, Sound(6))) is var hlg ? (hlg.Hdr, hlg.DolbyVision, hlg.Atmos) : default);
        // AD in the name of a commentary is a person, and no description
        Assert.False(Telling.Short(Facts(1920, 1080, Light.Normal, Sound(2), Sound(2, title: "Commentary with the AD", comment: true))).AudioDescription);
    }

    // ---------- What an older movo has read ----------

    [Fact]
    public async Task What_an_older_movo_read_is_good_for_playing_and_is_read_once_more_in_a_quiet_moment()
    {
        var data = Directory.CreateTempSubdirectory("movo-older-").FullName;
        try
        {
            var path = Film("older.mkv", "-map", "1:a", "-map", "1:a", "-map", "2:s", "-ac:a:0", "6", "-ac:a:1", "2", "-disposition:a:1", "visual_impaired", "-disposition:s:0", "hearing_impaired");
            string cuts;
            await using (var before = await Projector.Open("--data", data))
            {
                Assert.NotEmpty(await before.Films.Cuts(path, (await before.Films.Of(path, default))!, default));
                var row = await before.Kept(path);
                await using var db = await before.Rows();
                cuts = row.Cuts!;
                // As movo 0.4.0 wrote it
                var older = Regex.Replace(row.Facts, ",\"describes\":(true|false)", "");
                Assert.NotEqual(row.Facts, older);
                await db.Set<FilmRow>().ExecuteUpdateAsync(f => f.SetProperty(x => x.Facts, older));
            }

            var (size, at) = Now(path);
            await using (var movo = await Projector.Open("--data", data, "--Play:Ffprobe", "/nowhere/ffprobe"))
            {
                // Everything but the description is known at once, and nobody who plays it waits
                await movo.Films.Remember(default);
                Assert.True(movo.Films.Read(path, size, at, out var some));
                Assert.Equal(new(180, false, false, false, 6, true, null, true), some);
                Assert.NotNull(await movo.Films.Of(path, default));
                Assert.True(movo.Films.Lacks(Row(path)));
            }

            // It doesn't work out this time. The film can still be played, and movo tries again another day
            await using (var movo = await Projector.Open("--data", data, "--Play:Ffprobe", Failing("fails")))
            {
                var (quiet, services, _) = Quiet(movo, path);
                await quiet.Once(services, default);
                Assert.NotNull(await movo.Films.Of(path, default));
                Assert.True(movo.Films.Read(path, size, at, out var still));
                Assert.Equal(new(180, false, false, false, 6, true, null, true), still);
                Assert.True(movo.Films.Lacks(Row(path)));
            }

            await using (var movo = await Projector.Open(["--data", data, .. NothingIsMade]))
            {
                var (quiet, services, _) = Quiet(movo, path);
                await quiet.Once(services, default);
                Assert.True(movo.Films.Read(path, size, at, out var all));
                Assert.Equal(new(180, false, false, false, 6, true, true, true), all);
                Assert.False(movo.Films.Lacks(Row(path)));
                Assert.Equal(cuts, (await movo.Kept(path, r => r.Facts.Contains("\"describes\":true", StringComparison.Ordinal))).Cuts);
            }
        }
        finally { Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools(); Directory.Delete(data, true); }
    }

    [Fact]
    public async Task A_film_an_older_movo_took_for_normal_is_asked_for_its_light_once_more()
    {
        var data = Directory.CreateTempSubdirectory("movo-light-").FullName;
        try
        {
            await using (var before = await Projector.Open("--data", data))
            {
                var facts = (await before.Films.Of(clips.Hdr, default))!;
                await before.Films.Cuts(clips.Hdr, facts, default);
                await before.Films.Cuts(clips.Film, (await before.Films.Of(clips.Film, default))!, default);
                await before.Kept(clips.Film);
                await before.Kept(clips.Hdr);
                // As movo 0.7.0 kept it when the file around the picture said nothing of its light
                var older = System.Text.Json.JsonSerializer.Serialize(facts with { Picture = facts.Picture with { Light = Light.Normal, Under = Light.Normal, Asked = null } }, Json.Options);
                await using var db = await before.Rows();
                await db.Set<FilmRow>().Where(f => f.Path == clips.Hdr).ExecuteUpdateAsync(f => f.SetProperty(x => x.Facts, older));
            }

            await using var movo = await Projector.Open("--data", data);
            await movo.Films.Remember(default);
            Assert.Equal(Light.Normal, movo.Films.Known(clips.Hdr)!.Picture.Light);
            Assert.True(movo.Films.Lacks(Row(clips.Hdr)));
            // One with 8 bits has nothing more to say, so not the whole library is read again
            Assert.False(movo.Films.Lacks(Row(clips.Film)));
            Assert.True((await Found(movo, clips.Hdr))!.Hdr);
            Assert.Equal(Light.Hdr10, movo.Films.Known(clips.Hdr)!.Picture.Under);
            Assert.False(movo.Films.Lacks(Row(clips.Hdr)));
        }
        finally { Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools(); Directory.Delete(data, true); }
    }

    // ---------- What the pages ask ----------

    [Fact]
    public async Task A_page_gets_an_answer_without_the_disk_and_none_for_what_is_new_or_changed()
    {
        await using var movo = await Projector.Open();
        var path = Film("asked.mkv", "-map", "1:a", "-ac:a", "2");
        var (size, at) = Now(path);
        Assert.False(movo.Films.Read(path, size, at, out var none));
        Assert.Null(none);
        await movo.Films.Of(path, default);
        Assert.False(movo.Films.Read(path, size + 1, at, out _));
        Assert.False(movo.Films.Read(path, size, at.AddSeconds(1), out _));
        File.Delete(path);
        Assert.True(movo.Films.Read(path, size, at, out var found));
        Assert.Equal(180, found!.Resolution);
        // Something that isn't a film is read as well, and there is nothing in it
        var text = clips.In("a text.mkv");
        await File.WriteAllTextAsync(text, new string('x', 5000));
        Assert.Null(await Found(movo, text));
    }

    [Fact]
    public async Task Of_a_link_the_film_counts_and_not_the_link()
    {
        await using var movo = await Projector.Open();
        var (real, link) = (Film("real.mkv", "-map", "1:a", "-ac:a", "2"), clips.In("a link.mkv"));
        File.CreateSymbolicLink(link, real);
        var facts = (await movo.Films.Of(link, default))!;
        Assert.Equal((await movo.Films.Of(real, default))!.Rate, facts.Rate);
        // The library measures the film behind the link
        var (size, at) = Now(real);
        Assert.True(movo.Films.Read(link, size, at, out _));
        File.Copy(clips.Hdr, real, true);
        Assert.Equal(Light.Hdr10, (await movo.Films.Of(link, default))!.Picture.Light);
    }

    // ---------- When it is read ----------

    sealed class Shelves(params string[] paths) : ILibrary
    {
        public List<string> Paths { get; } = [.. paths];
        /// <summary>The library still has it, and its disk is away.</summary>
        public SizedFile? Away { get; set; }
        public Task<IReadOnlyList<Holding>> All(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<Holding>>([]);
        public Task<IReadOnlyList<SizedFile>> Sizes(IReadOnlyCollection<string>? titleIds = null, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<SizedFile>>([.. Paths.Select(Row), .. Away is null ? (SizedFile[])[] : [Away]]);
        public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default) => throw new NotSupportedException();
        public Task<Holding?> Of(string titleId, CancellationToken cancel = default) => throw new NotSupportedException();
        public Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default) => throw new NotSupportedException();
    }

    static SizedFile Row(string path) => Now(path) is var (size, at) ? new("m-1", "f", path, size, DateTimeOffset.FromUnixTimeMilliseconds(at.ToUnixTimeMilliseconds()), at, null) : null!;

    /// <summary>Everything the open pages are told.</summary>
    sealed class Told : IHubContext<LiveHub>, IHubClients, IClientProxy
    {
        public List<string> All { get; } = [];
        IHubClients IHubContext<LiveHub>.Clients => this;
        IGroupManager IHubContext<LiveHub>.Groups => throw new NotSupportedException();
        IClientProxy IHubClients<IClientProxy>.All => this;
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancel = default) { All.AddRange((string[])args[0]!); return Task.CompletedTask; }
        public IClientProxy AllExcept(IReadOnlyList<string> _) => this;
        public IClientProxy Client(string _) => this;
        public IClientProxy Clients(IReadOnlyList<string> _) => this;
        public IClientProxy Group(string _) => this;
        public IClientProxy GroupExcept(string _, IReadOnlyList<string> __) => this;
        public IClientProxy Groups(IReadOnlyList<string> _) => this;
        public IClientProxy User(string _) => this;
        public IClientProxy Users(IReadOnlyList<string> _) => this;
    }

    static (Drawing Drawing, IServiceProvider Services, (Shelves Shelves, Told Told) With) Quiet(Projector movo, params string[] paths)
    {
        var (shelves, told) = (new Shelves(paths), new Told());
        var services = new ServiceCollection().AddSingleton<ILibrary>(shelves).BuildServiceProvider();
        return (new(movo.Strips, movo.Glimpses, (Engine)movo.Engine, movo.Films, new Live(told), movo.Clock, services.GetRequiredService<IServiceScopeFactory>(), NullLogger<Drawing>.Instance), services, (shelves, told));
    }

    string Failing(string name) => Script(name, "exit 1");

    string Script(string name, string does)
    {
        var program = clips.In($"{name}.sh");
        File.WriteAllText(program, $"#!/bin/sh\n{does}\n");
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(program, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        return program;
    }

    /// <summary>An ffprobe that writes down each file it was asked for.</summary>
    (string Program, Func<string[]> Asked) Counting(string name)
    {
        var list = clips.In($"{name}.txt");
        var program = Script(name, $"for last; do :; done\nbasename \"$last\" >> '{list}'\nexec ffprobe \"$@\"");
        File.WriteAllText(list, "");
        return (program, () => File.ReadAllLines(list));
    }

    [Fact]
    public async Task Each_film_is_read_once_when_nobody_watches_the_newest_first()
    {
        var (program, asked) = Counting("once");
        await using var movo = await Projector.Open(["--Play:Ffprobe", program, .. NothingIsMade]);
        var (old, young, no) = (Film("q-old.mkv", "-map", "1:a"), Film("q-young.mkv", "-map", "1:a"), clips.In("q-no.mkv"));
        await File.WriteAllBytesAsync(no, (await File.ReadAllBytesAsync(clips.Film))[..600]);
        File.SetLastWriteTimeUtc(old, DateTime.UtcNow.AddDays(-30));
        File.SetLastWriteTimeUtc(young, DateTime.UtcNow.AddDays(-2));
        File.SetLastWriteTimeUtc(no, DateTime.UtcNow.AddDays(-40));
        var (quiet, services, (shelves, told)) = Quiet(movo, old, young, no);

        // Somebody watches: everything waits, also what has just arrived
        await movo.Start(clips.Mp4, Projector.AndroidTv);
        var before = asked().Length;
        await quiet.Once(services, default);
        Assert.Equal(before, asked().Length);
        Assert.True(movo.Films.Lacks(Row(young)));

        await movo.Engine.End("one");
        await quiet.Once(services, default).WaitAsync(TimeSpan.FromSeconds(60));
        Assert.Equal(["q-young.mkv", "q-old.mkv", "q-no.mkv"], asked()[before..]);
        Assert.Equal((false, false, false), (movo.Films.Lacks(Row(old)), movo.Films.Lacks(Row(young)), movo.Films.Lacks(Row(no))));
        // Once for all of them
        Assert.Equal(["titles"], told.All);

        // Another look at the library reads nothing again, only what came. What isn't there now isn't asked for
        shelves.Away = Row(old) with { Path = clips.In("q-away.mkv"), AddedAt = DateTimeOffset.UtcNow };
        await quiet.Handle(new([]), default);
        await quiet.Once(services, default);
        Assert.Equal(before + 3, asked().Length);
        shelves.Paths.Add(Film("q-new.mkv", "-map", "1:a"));
        await quiet.Handle(new([]), default);
        await quiet.Once(services, default).WaitAsync(TimeSpan.FromSeconds(60));
        Assert.Equal(["q-new.mkv"], asked()[(before + 3)..]);
        Assert.Equal(["titles", "titles"], told.All);
    }

    [Fact]
    public async Task Without_ffprobe_nothing_is_known_and_nobody_is_told()
    {
        await using var movo = await Projector.Open(["--Play:Ffprobe", "/nowhere/ffprobe", .. NothingIsMade]);
        var (quiet, services, (_, told)) = Quiet(movo, Film("w-one.mkv", "-map", "1:a"), Film("w-two.mkv", "-map", "1:a"));
        await quiet.Once(services, default).WaitAsync(TimeSpan.FromSeconds(20));
        await quiet.Once(services, default).WaitAsync(TimeSpan.FromSeconds(20));
        Assert.Empty(told.All);
        Assert.True(movo.Films.Lacks(Row(clips.In("w-one.mkv"))));
    }

    [Fact]
    public async Task Whoever_presses_watch_does_not_wait_for_a_film_that_movo_reads_by_itself()
    {
        // This disk takes very long for one of the two
        var began = clips.In("slow-began.txt");
        File.Delete(began);
        var program = Script("slow", $"for last; do :; done\ncase \"$last\" in *z-slow*) echo 1 >> '{began}'; exec sleep 30;; esac\nexec ffprobe \"$@\"");
        await using var movo = await Projector.Open(["--Play:Ffprobe", program, .. NothingIsMade]);
        var slow = Film("z-slow.mkv", "-map", "1:a");
        var (quiet, services, _) = Quiet(movo, slow);
        var reads = quiet.Once(services, default);
        await Projector.Until(() => File.Exists(began), "Nothing was read");

        using (movo.Engine.Opens())
        {
            // It lets go at once, and begins with nothing else
            await reads.WaitAsync(TimeSpan.FromSeconds(20));
            Assert.Equal(0, movo.Programs.Running);
            await quiet.Once(services, default).WaitAsync(TimeSpan.FromSeconds(30));
            Assert.Single(File.ReadAllLines(began));
            Assert.NotNull(await movo.Engine.Look(clips.Mp4));
        }

        // Nothing is lost: it is still to be read
        Assert.True(movo.Films.Lacks(Row(slow)));
    }
}
