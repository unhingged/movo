using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>
/// Stories that have to end the same way, whatever happens on the way. The power goes between any two steps, or a backup from any moment takes the place of the database.
/// Every class below takes every fourth moment of every story, so the classes run side by side. A step that is added later belongs to one of them by itself.
/// </summary>
static class Cuts
{
    public const int Parts = 4;
    public static IEnumerable<int> Part(int part, int count) => Enumerable.Range(0, count).Where(n => n % Parts == part);

    const string PastLives = "Past.Lives.2023.1080p.WEB-DL.x265-ONE", Old = "Past.Lives.2023.720p.WEB-DL-OLD", Season = "Slow.Horses.S01.1080p.WEB-DL-ONE", Dune = "Dune.1984.1080p.WEB-DL-ONE";
    static readonly string[] Filed = ["Movies/Past Lives (2023)/Past Lives (2023).hu.srt", "Movies/Past Lives (2023)/Past Lives (2023).mkv"];
    static readonly byte[] Film = FakeFilm.Matroska(106, ["eng"], ["hun"]);
    static Dictionary<string, byte[]> Movie => new() { [$"{PastLives}/{PastLives}.mkv"] = Film, [$"{PastLives}/Hungarian.srt"] = "1"u8.ToArray(), [$"{PastLives}/{PastLives}.nfo"] = "x"u8.ToArray() };
    static Dictionary<string, byte[]> Episodes => Enumerable.Range(1, 6).ToDictionary(n => $"Slow.Horses.S01E0{n}.1080p.WEB-DL-ONE.mkv", _ => FakeFilm.Matroska(50, ["eng"]));

    // ---------- The power goes ----------

    /// <summary>Apart: the library is on another disk than the downloads. Least: fewer steps than this means that the story isn't told any more.</summary>
    sealed record Story(Func<Home, Task> Begin, Func<Home, Task> Check, bool Usenet = false, bool Apart = false, bool Copies = false, int Least = 5)
    {
        Lazy<Task<List<string>>>? calm;

        /// <summary>The steps when nothing happens. Told once for all parts.</summary>
        public Task<List<string>> Calm => LazyInitializer.EnsureInitialized(ref calm, () => new(async () =>
        {
            var steps = new List<string>();
            await using var home = await Open();
            home.Between.Cut = steps.Add;
            await Play(home);
            await Check(home);
            Assert.True(steps.Count >= Least, string.Join(", ", steps));
            Assert.Equal(Apart, steps.Contains("renaming 0") && !Copies);
            return steps;
        })).Value;

        public Task<Home> Open() => Home.Open(Usenet);

        public async Task Play(Home home)
        {
            // Here and not in the story: what an async method sets is forgotten when it returns
            if (Apart) Disk.OtherDisk.Value = Usenet ? home.Series : home.Movies;
            Disk.Forgets.Value = new(0);
            try { await Begin(home); } catch (PowerCut) { Again(home); await Begin(home); }
            for (var i = 0; i < 14; i++) try { await home.Round(); await home.Compares(); } catch (PowerCut) { Again(home); }
        }
    }

    /// <summary>After a power cut a disk that keeps time in steps of two seconds has rounded that of every file.</summary>
    static void Again(Home home)
    {
        foreach (var file in new DirectoryInfo(home.Root).EnumerateFiles("*.*", SearchOption.AllDirectories).Where(f => f.LinkTarget is null && !f.Name.Contains(".db"))) file.LastWriteTimeUtc = new(file.LastWriteTimeUtc.Ticks / 20_000_000 * 20_000_000, DateTimeKind.Utc);
    }

    /// <summary>Ends: the site's rule is over as soon as the film is here. At every moment a whole film is there, and never half a one under its name.</summary>
    static Story Filing(AfterDownload after, bool apart = false, bool ends = false) => new(async home =>
    {
        if (home.Notes.Add("there"))
        {
            await home.Set<Places>(p => p.After = after);
            var (first, here) = (Path.Combine(home.Finished, PastLives, $"{PastLives}.mkv"), Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv"));
            var cut = home.Between.Cut;
            home.Between.Cut = s =>
            {
                if (File.Exists(here)) Assert.True(File.ReadAllBytes(here).SequenceEqual(Film), $"Not a whole film at \"{s}\"");
                else if (home.Notes.Contains("arrived")) Assert.True(File.ReadAllBytes(first).SequenceEqual(Film), $"No whole film at \"{s}\"");
                cut?.Invoke(s);
            };
        }

        await Ask(home, "m-666277", PastLives, Movie, ends ? new(1, null) : null);
        if (!ends) return;
        for (var i = 0; i < 9 && (await home.Jobs()).Single().Stage is not Stage.Landed; i++) try { await home.Round(); } catch (PowerCut) { }
        if (home.Torrents.All.Keys.SingleOrDefault() is { } id) home.Torrents.Now(id, d => d with { Ratio = 1.2 });
    }, async home =>
    {
        Assert.Equal(Filed, home.InLibrary);
        Assert.Equal(Film, await File.ReadAllBytesAsync(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv")));
        Assert.Equal(ends ? 0 : after is AfterDownload.Move ? 1 : 3, home.Files(home.Finished).Count());
        Assert.Single(home.Torrents.Added);
        Assert.Single(await home.Jobs());
        Assert.Single(home.Library.Holdings["m-666277"].Files);
        Assert.Contains(home.Said, s => s is DownloadLanded);
        Assert.Equal(ends || after is AfterDownload.Move ? 0 : 1, home.Torrents.All.Count);
        Assert.Empty(await home.Copies());
        await NothingLeftOver(home);
    }, Apart: apart, Copies: after is AfterDownload.Copy, Least: apart ? 20 : 12);

    /// <summary>A film and its subtitles that movo never downloaded go to another folder. Back: somebody presses Undo when they are there.</summary>
    static Story Moving(bool apart = false, bool back = false) => new(async home =>
    {
        var kids = Path.Combine(home.Root, "Kids");
        if (home.Notes.Add("there"))
        {
            home.Library.All.Add(new("kids", Directory.CreateDirectory(kids).FullName, TitleKind.Movie, null, "kids"));
            var folder = Directory.CreateDirectory(Path.Combine(home.Movies, "Coco (2017)")).FullName;
            await File.WriteAllBytesAsync(Path.Combine(folder, "Coco (2017).mkv"), Film);
            await File.WriteAllTextAsync(Path.Combine(folder, "Coco (2017).hu.srt"), "1");
            await home.Library.Add("m-354912", [new(Path.Combine(folder, "Coco (2017).mkv"), Film.Length, new Names().Read("Coco.2017.1080p"), [])], []);
            // Wherever the power goes, there is a whole copy of the film
            var cut = home.Between.Cut;
            home.Between.Cut = s =>
            {
                Assert.Contains(Directory.EnumerateFiles(home.Movies, "*", SearchOption.AllDirectories).Concat(Directory.EnumerateFiles(kids, "*", SearchOption.AllDirectories)), f => new FileInfo(f).Length == Film.Length);
                cut?.Invoke(s);
            };
        }

        string? id = (await home.Jobs()).SingleOrDefault()?.Id;
        if (id is null) id = await home.With<Desk, string?>(d => d.Fix("m-354912", new(null, null, "kids"), default, undo: back));
        if (!back) return;
        for (var i = 0; i < 9 && (await home.Job(id!)).Back is { Shown: false }; i++) try { await home.Round(); } catch (PowerCut) { }
        if ((await home.Job(id!)).Back is { Taking: false }) await home.Do<Runner>(r => r.Undo(id!, default));
    }, async home =>
    {
        var folder = back ? "Movies" : "Kids";
        Assert.Equal([$"{folder}/Coco (2017)/Coco (2017).hu.srt", $"{folder}/Coco (2017)/Coco (2017).mkv"], home.InLibrary.Concat(home.Files(Path.Combine(home.Root, "Kids"))));
        Assert.Equal(Film, await File.ReadAllBytesAsync(Path.Combine(home.Root, folder, "Coco (2017)", "Coco (2017).mkv")));
        Assert.Equal(Path.Combine(home.Root, folder, "Coco (2017)", "Coco (2017).mkv"), Assert.Single(home.Library.Holdings["m-354912"].Files).Path);
        Assert.Null((await home.Jobs()).Single().Back);
        await NothingLeftOver(home);
    }, Apart: apart, Least: 8);

    static Story Better(bool apart = false) => new(async home =>
    {
        if (!(await home.Jobs()).Any(j => j.Name == Old && j.Stage == Stage.Landed))
        {
            var cut = home.Between.Cut;
            home.Between.Cut = null;
            await home.Arrives("m-666277", Old, new() { [$"{Old}/{Old}.mp4"] = FakeFilm.Mp4(106, ["eng"]), [$"{Old}/Hungarian.srt"] = "old"u8.ToArray(), [$"{Old}/English.srt"] = "old"u8.ToArray() }, request: "r0");
            home.Between.Cut = s => { Assert.NotEmpty(home.InLibrary); cut?.Invoke(s); };
        }

        var id = await home.With<IDownloads, string?>(d => d.Find("r1", PastLives)) ?? await home.Start("m-666277", PastLives);
        for (var i = 0; (await home.Job(id)).Stage is Stage.Sending && i < 5; i++) try { await home.Round(); } catch (PowerCut) { }
        home.Torrents.Finish((await home.Job(id)).AppId!, Movie);
    }, async home =>
    {
        Assert.Equal(Filed, home.InLibrary);
        Assert.Equal("Past Lives (2023).mkv", Path.GetFileName(Assert.Single(home.Library.Holdings["m-666277"].Files).Path));
        // The new subtitles have the plain name, and the old English ones went with their film
        Assert.Equal("1", await File.ReadAllTextAsync(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).hu.srt")));
        Assert.Equal(3, home.Files(Path.Combine(home.Finished, Old)).Count());
        Assert.True((await home.Jobs())[0].Replaced);
        Assert.Null(await home.With<IDownloads, string?>(d => d.Find("r0", Old)));
        await NothingLeftOver(home);
    }, Apart: apart, Least: 14);

    const string Mine = "Past Lives (2023)/Past.Lives.2023.DVDRip.avi";
    static readonly byte[] Avi = [.. Enumerable.Range(0, 200_000).Select(n => (byte)(n * 7))];

    /// <summary>A film from before movo gives way to a new one. At every single moment one of the two is there, whole.</summary>
    static Story Before(AfterDownload after = AfterDownload.Auto, bool apart = false) => new(async home =>
    {
        if (home.Notes.Add("there"))
        {
            await home.Set<Places>(p => p.After = after);
            var mine = await home.Had("m-666277", Mine, Avi);
            var cut = home.Between.Cut;
            home.Between.Cut = s =>
            {
                Assert.True(File.Exists(mine) && File.ReadAllBytes(mine).SequenceEqual(Avi) || File.ReadAllBytes(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv")).SequenceEqual(Film), $"No whole film at \"{s}\"");
                cut?.Invoke(s);
            };
        }

        var id = await home.With<IDownloads, string?>(d => d.Find("r1", PastLives)) ?? await home.Start("m-666277", PastLives, old: await home.Seen("m-666277"));
        for (var i = 0; (await home.Job(id)).Stage is Stage.Sending && i < 5; i++) try { await home.Round(); } catch (PowerCut) { }
        if (home.Notes.Add("arrived")) home.Torrents.Finish((await home.Job(id)).AppId!, Movie);
    }, async home =>
    {
        Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).hu.srt", "Movies/Past Lives (2023)/Past Lives (2023).mkv", "Movies/Past Lives (2023)/Past.Lives.2023.DVDRip.en.srt"], home.InLibrary);
        Assert.Equal(Film, await File.ReadAllBytesAsync(Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv")));
        Assert.Equal("Past Lives (2023).mkv", Path.GetFileName(Assert.Single(home.Library.Holdings["m-666277"].Files).Path));
        Assert.All(home.Said.OfType<OldFilmSettled>(), s => Assert.Equal(("Nora", null), (s.Film.By, s.Stays)));
        Assert.Contains(home.Said, s => s is OldFilmSettled);
        Assert.True((await home.Jobs()).Single().Old is { Over: true, Told: true, Stays: null });
        await NothingLeftOver(home);
    }, Apart: apart, Copies: after is AfterDownload.Copy, Least: 16);

    /// <summary>Somebody asked for season 1, and season 2 is inside as well. movo asks about it once, and what was asked for doesn't wait.</summary>
    static Story Along(bool kept) => new(async home =>
    {
        var id = await home.With<IDownloads, string?>(d => d.Find("r1", Season)) ?? await home.Start("s-95480", Season, seasons: [1]);
        for (var i = 0; (await home.Job(id)).Stage is Stage.Sending && i < 5; i++) try { await home.Round(); } catch (PowerCut) { }
        if (home.Notes.Add("arrived")) home.Torrents.Finish((await home.Job(id)).AppId!, Both);
        if (!kept) return;
        for (var i = 0; i < 9 && (await home.Jobs()).All(j => j.From is null || j.Stage is Stage.Finished); i++) try { await home.Round(); } catch (PowerCut) { }
        if ((await home.Jobs()).Single(j => j.From is not null) is { Stage: Stage.Checking, Id: var rest }) await home.Do<Desk>(d => d.Yes(rest, false, new("nora", "Nora", Role.Owner, "s"), default));
    }, async home =>
    {
        Assert.Equal(Enumerable.Range(1, kept ? 12 : 6).Select(n => $"Series/Slow Horses (2022)/Season 0{(n - 1) / 6 + 1}/Slow Horses S0{(n - 1) / 6 + 1}E0{(n - 1) % 6 + 1}.mkv"), home.InLibrary);
        Assert.Equal(12, home.Files(home.Finished).Count());
        Assert.Single(home.Torrents.Added);
        var jobs = await home.Jobs();
        Assert.Equal(2, jobs.Count);
        Assert.Equal(kept ? Stage.Landed : Stage.Checking, jobs.Single(j => j.From == jobs.Single(m => m.From is null).Id).Stage);
        Assert.All(home.Said.OfType<DownloadLanded>(), l => Assert.Equal(6, l.Files.Count));
        Assert.Contains(home.Said, s => s is DownloadLanded);
        Assert.DoesNotContain(home.Said, s => s is DownloadFailed or CheckNeeded);
        await NothingLeftOver(home);
    }, Least: 14);

    static Dictionary<string, byte[]> Both => Enumerable.Range(0, 12).ToDictionary(n => $"Slow.Horses.S0{n / 6 + 1}E0{n % 6 + 1}.1080p.WEB-DL-ONE.mkv", _ => FakeFilm.Matroska(50, ["eng"]));

    /// <summary>Somebody answers a question, and takes the answer back when the film is in the library.</summary>
    static Story Answered(bool apart = false) => new(async home =>
    {
        const string by = "Past.Lives.2022.1080p.WEB-DL-ONE";
        if (home.Notes.Add("there"))
        {
            var cut = home.Between.Cut;
            home.Between.Cut = null;
            await home.Arrives("m-666277", by, new() { [$"{by}.mkv"] = FakeFilm.Matroska(20, ["fre"]) });
            Assert.Equal(Stage.Checking, (await home.Jobs())[0].Stage);
            home.Between.Cut = cut;
        }

        var job = (await home.Jobs())[0];
        if (job.Back is null && home.Notes.Add("answered")) await home.Do<Desk>(d => d.Yes(job.Id, false, new("nora", "Nora", Role.Owner, "s"), default, undo: true));
        for (var i = 0; i < 9 && (await home.Job(job.Id)).Back is { Shown: false }; i++) try { await home.Round(); } catch (PowerCut) { }
        if ((await home.Job(job.Id)).Back is { Taking: false }) await home.Do<Runner>(r => r.Undo(job.Id, default));
    }, async home =>
    {
        var job = Assert.Single(await home.Jobs());
        Assert.Equal((Stage.Checking, null, null), (job.Stage, job.Back, job.CheckedBy));
        Assert.NotNull(job.Doubt);
        Assert.Empty(home.InLibrary);
        Assert.False(Directory.Exists(Path.Combine(home.Movies, "Past Lives (2023)")));
        Assert.Empty(home.Library.Holdings.GetValueOrDefault("m-666277")?.Files ?? []);
        Assert.Single(home.Files(home.Finished));
        Assert.Empty(home.Said.OfType<DownloadLanded>());
        await NothingLeftOver(home);
    }, Apart: apart);

    static Story Usenet(bool apart = false) => new(async home =>
    {
        home.Usenet.Brings = _ => Episodes;
        if (await home.With<IDownloads, string?>(d => d.Find("r1", Season)) is null) await home.With<IDownloads, string>(d => d.Start(new(Protocol.Usenet, Season, Sabnzbd.TestFile(), null, null), new("r1", Titles.Of("s-95480"), [1], [])));
    }, async home =>
    {
        Assert.Equal(Enumerable.Range(1, 6).Select(n => $"Series/Slow Horses (2022)/Season 01/Slow Horses S01E0{n}.mkv"), home.InLibrary);
        Assert.Single(home.Usenet.Asked, a => a.StartsWith("addfile", StringComparison.Ordinal));
        Assert.Empty(home.Usenet.Jobs);
        Assert.Empty(home.Files(Path.Combine(home.Root, "sab", "finished", "movo")));
        Assert.Equal(6, home.Library.Holdings["s-95480"].Files.Count);
        await NothingLeftOver(home);
    }, Usenet: true, Apart: apart, Least: 20);

    static readonly Dictionary<string, Story> Power = new()
    {
        ["a title of the owner moves"] = Moving(),
        ["a title of the owner moves to another disk"] = Moving(apart: true),
        ["a move is taken back"] = Moving(back: true),
        ["a move to another disk is taken back"] = Moving(apart: true, back: true),
        ["an answer is taken back"] = Answered(),
        ["an answer is taken back from another disk"] = Answered(apart: true),
        ["a film is linked"] = Filing(AfterDownload.Auto),
        ["a film is copied"] = Filing(AfterDownload.Copy),
        ["a film is moved"] = Filing(AfterDownload.Move),
        ["a film is copied to another disk"] = Filing(AfterDownload.Auto, apart: true),
        ["a film is moved to another disk"] = Filing(AfterDownload.Move, apart: true),
        ["a film is copied to another disk, and sharing ends"] = Filing(AfterDownload.Auto, apart: true, ends: true),
        ["a better copy takes over, and the library is never empty"] = Better(),
        ["a better copy takes over on another disk"] = Better(apart: true),
        ["a film from before movo is replaced"] = Before(),
        ["a film from before movo is replaced by a copy"] = Before(AfterDownload.Copy),
        ["a film from before movo is replaced, and sharing ends"] = Before(AfterDownload.Move),
        ["a film from before movo is replaced from another disk"] = Before(apart: true),
        ["a Usenet season is one download"] = Usenet(),
        ["a Usenet season goes to another disk"] = Usenet(apart: true),
        ["a season brings another one along"] = Along(false),
        ["a season brings another one along, and somebody keeps it"] = Along(true),
        ["the wrong title is put right"] = new(async home =>
        {
            var there = (await home.Jobs()).FirstOrDefault();
            if (there is null)
            {
                var cut = home.Between.Cut;
                home.Between.Cut = null;
                await home.Arrives("m-841", Dune, new() { [$"{Dune}.mkv"] = FakeFilm.Matroska(137, ["eng"]) });
                home.Between.Cut = cut;
                there = Assert.Single(await home.Jobs());
            }

            if (there.Instead is null) await home.Do<Desk>(d => d.Fix(there.Id, new("m-438631", null, null), default));
        }, async home =>
        {
            Assert.Equal(["Movies/Dune (2021)/Dune (2021).mkv"], home.InLibrary);
            Assert.Empty(home.Library.Holdings["m-841"].Files);
            Assert.Single(home.Library.Holdings["m-438631"].Files);
            Assert.Contains(home.Said, s => s is DownloadFailed { RequestId: "r1" });
            Assert.True(File.Exists(Path.Combine(home.Finished, $"{Dune}.mkv")));
            await NothingLeftOver(home);
        }),
    };

    public static TheoryData<string> PowerStories => [.. Power.Keys];

    /// <summary>Tells a story again and again, and cuts the power at another place each time. Every run has a home of its own, so several go side by side.</summary>
    public static async Task ThePowerGoes(string name, int part)
    {
        var story = Power[name];
        var steps = await story.Calm;
        await Parallel.ForEachAsync(Part(part, steps.Count), Side, async (at, _) =>
        {
            await using var home = await story.Open();
            var n = 0;
            home.Between.Cut = _ => { if (n++ == at) throw new PowerCut(); };
            await story.Play(home);
            Assert.True(n > at, $"never came to {steps[at]}");
            try { await story.Check(home); }
            catch (Exception e) { throw new InvalidOperationException($"Cut {at}, at \"{steps[at]}\": {e.Message}", e); }
        });
    }

    static readonly ParallelOptions Side = new() { MaxDegreeOfParallelism = 4 };

    static async Task NothingLeftOver(Home home)
    {
        Assert.DoesNotContain(home.Files(home.Root), f => f.EndsWith(".part", StringComparison.Ordinal) || f.EndsWith(".aside", StringComparison.Ordinal) || f.Contains(".movo-test"));
        Assert.All(await home.Jobs(), j => Assert.Empty(j.Say));
    }

    /// <summary>Requests asks first, as it does after a crash, and only then starts.</summary>
    static async Task Ask(Home home, string title, string release, Dictionary<string, byte[]> files, Sharing? sharing = null)
    {
        var id = await home.With<IDownloads, string?>(d => d.Find("r1", release)) ?? await home.Start(title, release, sharing: sharing);
        for (var i = 0; (await home.Job(id)).Stage is Stage.Sending && i < 5; i++) try { await home.Round(); } catch (PowerCut) { }
        var app = (await home.Job(id)).AppId!;
        if (home.Torrents.All[app].State != "done" && !home.Library.Holdings.ContainsKey(title)) home.Torrents.Finish(app, files);
        home.Notes.Add("arrived");
    }

    // ---------- A backup comes back ----------

    sealed record Tale(AfterDownload After, bool Cleaned = false, bool Usenet = false, bool Before = false, bool Apart = false)
    {
        int count;
        readonly SemaphoreSlim one = new(1);

        /// <summary>How many moments it has. Counted once for all parts.</summary>
        public async Task<int> Moments()
        {
            await one.WaitAsync();
            try
            {
                if (count > 0) return count;
                await using var home = await RestoreTests.Open(After, Usenet);
                if (Apart) Disk.OtherDisk.Value = home.Movies;
                return count = (await Play(home)).Count;
            }
            finally { one.Release(); }
        }

        public async Task<List<Backup>> Play(Home home)
        {
            var kept = new List<Backup>();
            home.Between.Cut = step => kept.Add(Backup.Of(home, step).GetAwaiter().GetResult());
            if (Usenet)
            {
                home.Usenet.Brings = _ => Episodes;
                await home.With<IDownloads, string>(d => d.Start(new(Protocol.Usenet, Season, Sabnzbd.TestFile(), null, null), new("r1", Titles.Of("s-95480"), [1], [])));
                for (var i = 0; i < 8; i++) await home.Round();
            }
            else
            {
                if (Before) await home.Had("m-666277", Mine, Avi);
                await home.Arrives("m-666277", PastLives, Movie, After is AfterDownload.Move ? null : new(1, null), old: Before ? await home.Seen("m-666277") : null);
                await home.Compares();
                if (Cleaned && After is not AfterDownload.Move) { home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = 1.2 }); await home.Round(); }
            }

            home.Between.Cut = null;
            return kept;
        }
    }

    static readonly Dictionary<string, Tale> Backups = new()
    {
        ["a film is linked"] = new(AfterDownload.Link), ["a film is linked, and sharing is over"] = new(AfterDownload.Link, Cleaned: true),
        ["a film is copied"] = new(AfterDownload.Copy), ["a film is copied, and sharing is over"] = new(AfterDownload.Copy, Cleaned: true),
        ["a film is moved"] = new(AfterDownload.Move, Cleaned: true),
        ["a film is copied to another disk, and sharing is over"] = new(AfterDownload.Auto, Cleaned: true, Apart: true), ["a film is moved to another disk"] = new(AfterDownload.Move, Apart: true),
        ["a film from before movo is replaced"] = new(AfterDownload.Link, Before: true), ["a film from before movo is replaced, and sharing ends"] = new(AfterDownload.Move, Before: true),
        ["a Usenet season"] = new(AfterDownload.Auto, Cleaned: true, Usenet: true), ["a Usenet season, copied"] = new(AfterDownload.Copy, Cleaned: true, Usenet: true),
    };

    public static TheoryData<string> BackupStories => [.. Backups.Keys];

    /// <summary>Plays one story to its end, goes back to a backup from every moment of it, and looks whether the end is still the same.</summary>
    public static async Task ABackupComesBack(string name, int part)
    {
        var tale = Backups[name];
        var count = await tale.Moments();
        Assert.True(count > 8);
        await Parallel.ForEachAsync(Part(part, count), Side, async (at, _) =>
        {
            await using var home = await RestoreTests.Open(tale.After, tale.Usenet);
            if (tale.Apart) Disk.OtherDisk.Value = home.Movies;
            var backup = (await tale.Play(home))[at];
            var (library, apps) = (home.InLibrary.ToArray(), home.Torrents.All.Keys.ToArray());
            Assert.Equal(tale.Usenet ? 6 : tale.Before ? 3 : 2, library.Length);
            try
            {
                await backup.Restore(home);
                Assert.Equal(library, home.InLibrary);
                Assert.Equal(tale.Usenet ? 1 : 0, home.Usenet.Asked.Count(a => a.StartsWith("addfile", StringComparison.Ordinal)));
                Assert.Equal(tale.Usenet ? 0 : 1, home.Torrents.Added.Count);
                Assert.Equal(apps, home.Torrents.All.Keys);
                Assert.DoesNotContain(home.Said, s => s is DownloadFailed or CheckNeeded);
                Assert.Empty(home.Notify.Told);
                var jobs = await home.Jobs();
                Assert.True(jobs.All(j => j.Stage is Stage.Landed), string.Join("\n", jobs.Select(j => $"{j.Stage}: {j.Trouble} {string.Join(", ", j.Plan)}")));
                if (jobs.Any(j => j.RequestId.Length > 0)) Assert.Equal(tale.Usenet ? 6 : 1, Assert.Single(home.Library.Holdings.Values).Files.Count);
            }
            catch (Exception e) { throw new InvalidOperationException($"Backup {at}, after \"{backup.After}\": {e.Message}", e); }
        });
    }
}

/// <summary>One part of every story. Each class below is a part, and xunit runs classes side by side.</summary>
public abstract class EveryMoment(int part)
{
    public int Part => part;

    [Theory, MemberData(nameof(Cuts.PowerStories), MemberType = typeof(Cuts))]
    public Task The_power_goes_while(string story) => Cuts.ThePowerGoes(story, part);

    [Theory, MemberData(nameof(Cuts.BackupStories), MemberType = typeof(Cuts))]
    public Task A_backup_comes_back_from_any_moment_when(string story) => Cuts.ABackupComesBack(story, part);
}

public sealed class EveryMoment1Tests() : EveryMoment(0);
public sealed class EveryMoment2Tests() : EveryMoment(1);
public sealed class EveryMoment3Tests() : EveryMoment(2);
public sealed class EveryMoment4Tests() : EveryMoment(3);

public sealed class EveryMomentTests
{
    [Fact]
    public void Together_the_parts_cover_every_moment_of_every_story_once()
    {
        var parts = typeof(EveryMoment).Assembly.GetTypes().Where(t => t.IsSubclassOf(typeof(EveryMoment))).Select(t => ((EveryMoment)Activator.CreateInstance(t)!).Part).ToArray();
        Assert.Equal(Enumerable.Range(0, Cuts.Parts), parts.Order());
        // Whatever number of steps a story has, today or after one is added
        for (var count = 0; count <= 400; count++) Assert.Equal(Enumerable.Range(0, count), parts.SelectMany(p => Cuts.Part(p, count)).Order());
    }
}
