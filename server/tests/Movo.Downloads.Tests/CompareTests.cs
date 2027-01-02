using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>
/// On another disk a film has to be copied. People can watch it as soon as the copy is whole, and movo compares it later. Until both were the same to the last byte, the first one stays,
/// whoever would delete it. The stories of CutTests cut the power at each of these steps.
/// </summary>
public sealed class CompareTests
{
    const string Title = "m-666277", Name = "Past.Lives.2023.1080p.WEB-DL-NEW", Season = "Slow.Horses.S01.1080p.WEB-DL-ONE";
    static readonly byte[] Film = [.. FakeFilm.Matroska(106, ["eng"]), .. Big(1)];
    static byte[] Big(int seed, int size = 3 << 20) { var b = new byte[size]; new Random(seed).NextBytes(b); return b; }

    static string Here(Home home) => Path.Combine(home.Movies, "Past Lives (2023)", "Past Lives (2023).mkv");
    static string First(Home home) => Path.Combine(home.Finished, $"{Name}.mkv");

    static async Task<Home> Open(AfterDownload after = AfterDownload.Auto, bool usenet = false)
    {
        var home = await Home.Open(usenet);
        await home.Set<Places>(p => p.After = after);
        return home;
    }

    static Task<string> Arrives(Home home, Sharing? sharing = null, string request = "r1") => home.Arrives(Title, Name, new() { [$"{Name}.mkv"] = Film }, sharing, request: request);

    /// <summary>One bit in the middle is another one, between the places that the stamp looks at. Size and time say nothing.</summary>
    static void Spoil(string path)
    {
        var (time, at) = (File.GetLastWriteTimeUtc(path), (3 << 20) / 2 + (3 << 20) / 16);
        using (var f = File.Open(path, FileMode.Open, FileAccess.ReadWrite)) { f.Position = at; var was = f.ReadByte(); f.Position = at; f.WriteByte((byte)(was ^ 1)); }
        File.SetLastWriteTimeUtc(path, time);
        Assert.NotEqual(Film, File.ReadAllBytes(path));
    }

    [Theory, InlineData(AfterDownload.Auto), InlineData(AfterDownload.Move)]
    public async Task A_film_can_be_watched_before_it_is_compared_and_until_then_the_first_one_stays(AfterDownload after)
    {
        await using var home = await Open(after);
        Disk.OtherDisk.Value = home.Movies;
        var steps = new List<string>();
        home.Between.Cut = s => { steps.Add(s); Assert.True(File.Exists(First(home)) || !File.Exists(Here(home)) || steps.Contains("compared"), s); };
        var id = await Arrives(home, after is AfterDownload.Auto ? new(1, null) : null);

        Assert.Equal(Here(home), Assert.Single(home.Library.Holdings[Title].Files).Path);
        Assert.Single(home.Said.OfType<DownloadLanded>());
        Assert.Equal(Stage.Landed, (await home.Job(id)).Stage);
        Assert.Equal((First(home), after is AfterDownload.Move), Assert.Single(await home.Copies()) is var wait ? (wait.From, wait.Moves) : default);

        // The site's rule is over long before
        foreach (var t in home.Torrents.All.Keys) home.Torrents.Now(t, d => d with { Ratio = 5, Stopped = true });
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Equal(Film, await File.ReadAllBytesAsync(First(home)));
        Assert.Equal(after is AfterDownload.Auto ? 1 : 0, home.Torrents.All.Count);

        await home.Compares();
        Assert.Empty(await home.Copies());
        Assert.Equal(after is AfterDownload.Auto, File.Exists(First(home)));
        await home.Round();
        Assert.Empty(home.Files(home.Finished));
        Assert.Empty(home.Torrents.All);
        Assert.Equal(Film, await File.ReadAllBytesAsync(Here(home)));
    }

    [Fact]
    public async Task SABnzbd_keeps_its_files_until_every_copy_is_compared()
    {
        await using var home = await Open(usenet: true);
        Disk.OtherDisk.Value = home.Series;
        home.Usenet.Brings = _ => Enumerable.Range(1, 6).ToDictionary(n => $"Slow.Horses.S01E0{n}.1080p.WEB-DL-ONE.mkv", n => FakeFilm.Matroska(50, ["eng"]));
        await home.With<IDownloads, string>(d => d.Start(new(Protocol.Usenet, Season, Sabnzbd.TestFile(), null, null), new("r1", Titles.Of("s-95480"), [1], [])));
        for (var i = 0; i < 8; i++) await home.Round();
        var folder = Path.Combine(home.Root, "sab", "finished", "movo");
        Assert.Equal((6, 6, 6), (home.InLibrary.Count(), home.Files(folder).Count(), (await home.Copies()).Count));
        Assert.Single(home.Usenet.Jobs);

        // The second one couldn't be read just now. Its first one stays, and with it the whole job
        var (later, second) = (home.App.Services.GetRequiredService<Copies>().Later, (await home.Copies())[1]);
        later[second.Path] = (home.Clock.Now.AddHours(1), "");
        await home.Compares();
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Equal(second.From, Path.Combine(home.Root, Assert.Single(home.Files(folder))));
        Assert.Single(home.Usenet.Jobs);

        later.Clear();
        await home.Compares();
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Empty(await home.Copies());
        Assert.Empty(home.Files(folder));
        Assert.Empty(home.Usenet.Jobs);
        Assert.Equal(6, home.InLibrary.Count());
    }

    [Theory, InlineData(AfterDownload.Auto), InlineData(AfterDownload.Move)]
    public async Task A_copy_that_came_out_wrong_is_made_again_also_when_the_power_goes(AfterDownload after)
    {
        var steps = new List<string>();
        for (var at = -1; at < steps.Count; at++)
        {
            await using var home = await Open(after);
            Disk.OtherDisk.Value = home.Movies;
            await Arrives(home, after is AfterDownload.Auto ? new(1, null) : null);
            Spoil(Here(home));
            var (n, cut) = (0, at);
            home.Between.Cut = s =>
            {
                Assert.True(File.ReadAllBytes(Here(home)).SequenceEqual(Film) || File.ReadAllBytes(First(home)).SequenceEqual(Film), $"No whole film at \"{s}\"");
                if (cut < 0) steps.Add(s);
                if (n++ == cut) throw new PowerCut();
            };
            if (at < 0) await home.Compares(); else await Assert.ThrowsAsync<PowerCut>(home.Compares);
            for (var i = 0; i < 3; i++) await home.Compares();
            Assert.Equal(Film, await File.ReadAllBytesAsync(Here(home)));
            Assert.Empty(await home.Copies());
            Assert.Equal(after is AfterDownload.Auto, File.Exists(First(home)));
            Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
            // It is movo's own, so a better one may still take its place
            Assert.Equal([Here(home)], await home.With<IDownloads, IReadOnlyList<string>>(d => d.Ours([Here(home)])));
        }

        Assert.Equal(["copied again", "again saved", "again in place", "compared", "first one gone", "compare saved"], steps);
    }

    [Fact]
    public async Task A_wrong_copy_whose_first_one_is_gone_is_told()
    {
        await using var home = await Open();
        Disk.OtherDisk.Value = home.Movies;
        await Arrives(home);
        Spoil(Here(home));
        File.Delete(First(home));
        await home.Compares();
        Assert.Equal(Kept.Wrong, Assert.Single(await home.Copies()).Kept);
        Assert.True(File.Exists(Here(home)));
        var line = (await home.With<IHealth, IReadOnlyList<HealthLine>>(h => h.Look())).Single(l => l.Id.StartsWith("copy-", StringComparison.Ordinal));
        Assert.Equal((HealthLevel.Broken, "Past Lives isn't whole"), (line.Level, line.Title));

        // Somebody deletes it, or another one comes
        File.Delete(Here(home));
        await home.Do<Bus>(b => b.Say(new LibraryChanged([Title])));
        Assert.DoesNotContain(await home.With<IHealth, IReadOnlyList<HealthLine>>(h => h.Look()), l => l.Id.StartsWith("copy-", StringComparison.Ordinal));
    }

    [Fact]
    public async Task What_somebody_changed_before_it_was_compared_never_lets_the_first_one_go()
    {
        await using var home = await Open();
        Disk.OtherDisk.Value = home.Movies;
        await Arrives(home, new(1, null));
        await File.WriteAllBytesAsync(Here(home), Big(7));
        await home.Compares();
        Assert.Equal(Kept.Changed, Assert.Single(await home.Copies()).Kept);
        home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = 5 });
        await home.Round();
        Assert.Empty(home.Torrents.All);
        Assert.Contains(home.Torrents.Did, d => d.EndsWith("without files", StringComparison.Ordinal));
        Assert.Equal(Film, await File.ReadAllBytesAsync(First(home)));
        Assert.Equal(Big(7), await File.ReadAllBytesAsync(Here(home)));
    }

    [Fact]
    public async Task A_film_somebody_deleted_is_not_compared_any_more_and_its_download_goes_as_always()
    {
        await using var home = await Open();
        Disk.OtherDisk.Value = home.Movies;
        await Arrives(home, new(1, null));
        home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = 5 });

        // While its disk is away nothing is known
        Directory.Move(home.Movies, home.Movies + "-away");
        await home.Compares();
        await home.Round();
        Assert.Single(await home.Copies());
        Assert.Single(home.Torrents.All);
        Directory.Move(home.Movies + "-away", home.Movies);

        await home.With<ILibrary, Removal>(l => l.Remove(Title, new(1, home.Library.Holdings[Title].Files[0].Size)));
        await home.Compares();
        Assert.Empty(await home.Copies());
        await home.Round();
        Assert.Empty(home.Torrents.All);
    }

    [Fact]
    public async Task A_film_that_moves_to_another_folder_is_still_compared_with_its_download()
    {
        await using var home = await Home.Open(folders: (library, root) => library.All.Add(new("kids", Directory.CreateDirectory(Path.Combine(root, "Kids")).FullName, TitleKind.Movie, null, "kids")));
        Disk.OtherDisk.Value = home.Finished;
        await Arrives(home, new(1, null));
        home.Torrents.Now(home.Torrents.All.Keys.Single(), d => d with { Ratio = 5 });
        var id = await home.With<Desk, string?>(d => d.Fix(Title, new(null, null, "kids"), default, undo: true));
        await home.Round();
        var kids = Path.Combine(home.Root, "Kids", "Past Lives (2023)", "Past Lives (2023).mkv");
        Assert.Equal((kids, First(home)), Assert.Single(await home.Copies()) is var there ? (there.Path, there.From) : default);

        await home.Do<Runner>(r => r.Undo(id!, default));
        Assert.Equal((Here(home), First(home)), Assert.Single(await home.Copies()) is var back ? (back.Path, back.From) : default);
        await home.Round();
        Assert.Single(home.Torrents.All);
        await home.Compares();
        await home.Round();
        Assert.Empty(await home.Copies());
        Assert.Empty(home.Torrents.All);
        Assert.Equal(Film, await File.ReadAllBytesAsync(Here(home)));
    }

    /// <summary>An older film is here until the new one is surely right, so this copy is compared before it gets the name.</summary>
    [Fact]
    public async Task A_better_copy_is_compared_before_the_old_one_goes()
    {
        await using var home = await Open();
        Disk.OtherDisk.Value = home.Movies;
        const string old = "Past.Lives.2023.720p.WEB-DL-OLD";
        await home.Arrives(Title, old, new() { [$"{old}.mkv"] = FakeFilm.Matroska(106, ["eng"], ["hun"]) }, request: "r0");
        Assert.Single(await home.Copies());
        await Arrives(home);
        // Neither the one that gave way nor the new one waits for anything
        Assert.Empty(await home.Copies());
        Assert.Equal(Film, await File.ReadAllBytesAsync(Here(home)));
    }

    [Fact]
    public async Task Nobody_deletes_the_film_from_before_movo_for_a_copy_that_is_not_compared()
    {
        await using var home = await Open();
        Disk.OtherDisk.Value = home.Movies;
        var mine = await home.Had(Title, "Past Lives (2023)/Past.Lives.2023.DVDRip.avi", Big(9));
        var id = await Arrives(home);
        var film = await home.Seen(Title);
        Assert.Equal("compares", (await Assert.ThrowsAsync<Problem>(() => home.Do<IDownloads>(d => d.LetGo(id, film)))).Code);
        Assert.True(File.Exists(mine));
        await home.Compares();
        await home.Do<IDownloads>(d => d.LetGo(id, film));
        Assert.False(File.Exists(mine));
    }

    [Fact]
    public async Task Comparing_waits_for_whoever_watches_and_for_every_copy()
    {
        await using var home = await Open();
        Disk.OtherDisk.Value = home.Movies;
        await Arrives(home);
        home.Watched.Now = true;
        var compares = home.Compares();
        await Task.Delay(1500);
        Assert.False(compares.IsCompleted);
        using (home.App.Services.GetRequiredService<Copies>().Begin((await home.Jobs())[0], 1000))
        {
            home.Watched.Now = false;
            await Task.Delay(1500);
            Assert.False(compares.IsCompleted);
        }

        await compares;
        Assert.Empty(await home.Copies());
    }
}
