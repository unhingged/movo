using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Everything this part keeps, as it was at one moment.</summary>
sealed record Backup(string After, List<Job> Jobs, List<Filed> Files, List<Copied> Copies, Dictionary<string, Holding> Library)
{
    public static async Task<Backup> Of(Home home, string after) => await home.With<Db, Backup>(async db =>
        new(after, await db.Set<Job>().AsNoTracking().ToListAsync(), await db.Set<Filed>().AsNoTracking().ToListAsync(), await db.Set<Copied>().AsNoTracking().ToListAsync(), home.Library.Holdings.ToDictionary()));

    public async Task Restore(Home home)
    {
        await home.Do<Db>(async db =>
        {
            await db.Set<Job>().ExecuteDeleteAsync();
            await db.Set<Filed>().ExecuteDeleteAsync();
            await db.Set<Copied>().ExecuteDeleteAsync();
            db.AddRange(Jobs);
            db.AddRange(Files);
            db.AddRange(Copies);
            await db.SaveChangesAsync();
        });
        home.Library.Holdings.Clear();
        foreach (var (id, holding) in Library) home.Library.Holdings[id] = holding;
        home.Said.Clear();
        home.Clock.Now += TimeSpan.FromMinutes(1);
        await home.Do<Bus>(b => b.Say(new DataRestored()));
        // Long enough for a download that is gone to count as gone
        for (var i = 0; i < 6; i++) { home.Clock.Now += TimeSpan.FromMinutes(1); await home.Round(); await home.Compares(); }
    }
}

/// <summary>A backup takes the place of the database. The download apps and the disks have gone on in the meantime, and nothing is fetched, filed or deleted twice because of that.</summary>
public class RestoreTests
{
    const string PastLives = "Past.Lives.2023.1080p.WEB-DL.x265-ONE", Season = "Slow.Horses.S01.1080p.WEB-DL-ONE";
    static readonly string[] Filed = ["Movies/Past Lives (2023)/Past Lives (2023).hu.srt", "Movies/Past Lives (2023)/Past Lives (2023).mkv"];
    static readonly byte[] Film = FakeFilm.Matroska(106, ["eng"], ["hun"]);
    static Dictionary<string, byte[]> Movie => new() { [$"{PastLives}/{PastLives}.mkv"] = Film, [$"{PastLives}/Hungarian.srt"] = "1"u8.ToArray() };

    internal static async Task<Home> Open(AfterDownload after, bool usenet = false)
    {
        var home = await Home.Open(usenet);
        // The files of this test really come now, so its clock can't be ahead of them
        home.Clock.Now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.AddHours(-1).ToUnixTimeSeconds());
        await home.Set<Places>(p => p.After = after);
        return home;
    }

    [Fact]
    public async Task A_backup_from_before_the_download_finds_it_again_and_keeps_sharing()
    {
        await using var home = await Open(AfterDownload.Auto);
        var empty = await Backup.Of(home, "nothing");
        await home.Arrives("m-666277", PastLives, Movie, new(1, null));
        await empty.Restore(home);

        var job = Assert.Single(await home.Jobs());
        Assert.Equal((Stage.Landed, ""), (job.Stage, job.RequestId));
        Assert.Equal(Filed, home.InLibrary);
        Assert.Empty(home.Notify.Told);
        // The site's rule is lost, so movo doesn't end the sharing until the app itself does
        home.Torrents.Now(job.AppId!, d => d with { Ratio = 5 });
        await home.Round();
        Assert.Single(home.Torrents.All);
    }

    [Fact]
    public async Task A_download_that_never_got_filed_is_asked_about_and_goes_to_a_new_request()
    {
        await using var home = await Open(AfterDownload.Auto);
        var empty = await Backup.Of(home, "nothing");
        var id = await home.Start("m-666277", PastLives);
        home.Torrents.Finish((await home.Job(id)).AppId!, Movie);
        await empty.Restore(home);
        Assert.Equal((Stage.Checking, "hand"), Assert.Single(await home.Jobs()) is var asked ? (asked.Stage, asked.Doubt?.Code) : default);
        Assert.Empty(home.InLibrary);

        // The request is still open in the backup, so movo finds the same release for it
        await home.Start("m-666277", PastLives);
        await home.Round();
        await home.Round();
        Assert.Equal("r1", Assert.Single(await home.Jobs()).RequestId);
        Assert.Equal(Filed, home.InLibrary);
        Assert.Single(home.Torrents.Added);
    }

    [Fact]
    public async Task What_was_in_the_library_before_the_request_does_not_count_as_filed()
    {
        await using var home = await Open(AfterDownload.Auto);
        var old = Path.Combine(Directory.CreateDirectory(Path.Combine(home.Movies, "Past Lives (2023)")).FullName, "Past Lives (2023).mkv");
        await File.WriteAllBytesAsync(old, FakeFilm.Matroska(106, ["eng"], width: 1280, height: 720));
        File.SetCreationTimeUtc(old, DateTime.UtcNow.AddYears(-1));
        File.SetLastWriteTimeUtc(old, DateTime.UtcNow.AddYears(-1));
        await home.Start("m-666277", PastLives);
        var backup = await Backup.Of(home, "started");
        home.Torrents.All.Clear();
        await backup.Restore(home);
        Assert.Equal(Stage.Failed, Assert.Single(await home.Jobs()).Stage);
        Assert.Contains(home.Said, s => s is DownloadFailed);
        Assert.True(File.Exists(old));
    }

    [Fact]
    public async Task Whoever_still_works_on_the_old_database_cannot_write_into_the_new_one()
    {
        await using var home = await Open(AfterDownload.Copy);
        var backup = default(Backup);
        home.Between.Cut = step =>
        {
            if (step == "handover saved") backup = Backup.Of(home, step).GetAwaiter().GetResult();
            if (step != "copied 0" || backup is null) return;
            var then = backup;
            home.Between.Cut = null;
            home.Do<Db>(async db =>
            {
                await db.Set<Job>().ExecuteDeleteAsync();
                db.AddRange(then.Jobs);
                await db.SaveChangesAsync();
            }).GetAwaiter().GetResult();
        };
        var id = await home.Start("m-666277", PastLives);
        home.Torrents.Finish((await home.Job(id)).AppId!, Movie);
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(home.Round);
        Assert.Equal(Stage.Downloading, (await home.Job(id)).Stage);
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Equal(Filed, home.InLibrary);
        Assert.DoesNotContain(home.Files(home.Root), f => f.EndsWith(".part", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Whoever_leaves_is_forgotten_and_what_they_answered_still_counts()
    {
        await using var home = await Home.Open();
        var id = await home.Arrives("m-666277", PastLives, Movie);
        await home.Do<Db>(db => db.Set<Job>().ExecuteUpdateAsync(s => s.SetProperty(j => j.CheckedBy, "p7")));
        await home.Do<Bus>(b => b.Say(new PersonLeft("p7")));
        Assert.Equal("somebody", (await home.Job(id)).CheckedBy);
    }

    [Fact]
    public async Task Check_again_asks_the_apps_and_look_only_says_what_is_known()
    {
        await using var home = await Home.Open();
        async Task<HealthLine> Line() => (await home.With<IEnumerable<IHealth>, IReadOnlyList<HealthLine>>(all => all.OfType<Health>().Single().Look())).Single(l => l.Id == "app-qbittorrent");
        home.Torrents.Away = true;
        Assert.Equal(HealthLevel.Fine, (await Line()).Level);
        await home.Do<IEnumerable<IHealth>>(all => all.OfType<Health>().Single().Check());
        Assert.Equal((HealthLevel.Broken, "/settings/downloads"), await Line() is var broken ? (broken.Level, broken.Path) : default);
        home.Torrents.Away = false;
        await home.Do<IEnumerable<IHealth>>(all => all.OfType<Health>().Single().Check());
        Assert.Equal(HealthLevel.Fine, (await Line()).Level);
    }
}
