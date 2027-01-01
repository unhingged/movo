using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Folders and disks as the pages show them, what goes along when a folder changes, and what the pages say while something waits.</summary>
public class PlaceTests
{
    const string Lives = "m-666277", Release = "Past.Lives.2023.1080p.WEB-DL-ONE";

    static Task<PlacesView> Places(HttpClient nora) => nora.Send("GET", "/api/files/places").Read<PlacesView>();
    static Task<Trial> Try(HttpClient nora, string what, string path, string? theirs = null) => nora.Send("POST", "/api/files/places/try", new PlaceTry(what, path, theirs)).Read<Trial>();
    static Task<IReadOnlyList<HealthLine>> Lines(Home home) => home.With<IEnumerable<IHealth>, IReadOnlyList<HealthLine>>(all => all.OfType<Health>().Single().Look());
    static async Task<DownloadView> Only(HttpClient nora) => Assert.Single((await nora.Send("GET", "/api/downloads").Read<DownloadsView>()).Now);

    [Fact]
    public async Task Test_again_says_how_it_is_right_now()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.True((await nora.Send("POST", "/api/clients/qbittorrent/test")).IsSuccessStatusCode);
        home.Torrents.Away = true;
        var no = await nora.Send("POST", "/api/clients/qbittorrent/test").Problem();
        Assert.Equal(("no-answer", "qBittorrent still doesn't answer."), (no.Code, no.Message));
        Assert.False(Assert.Single(await nora.Send("GET", "/api/clients").Read<AppView[]>()).Answers);
        home.Torrents.Away = false;
        Assert.True((await nora.Send("POST", "/api/clients/qbittorrent/test")).IsSuccessStatusCode);
        Assert.True(Assert.Single(await nora.Send("GET", "/api/clients").Read<AppView[]>()).Answers);
        Assert.Equal("missing", (await nora.Send("POST", "/api/clients/sabnzbd/test").Problem()).Code);
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task What_is_running_goes_along_to_the_new_folder(bool shifts)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        home.Torrents.Real = path => path == "/downloads" ? home.Finished : path;
        home.Torrents.Shifts = shifts;
        var first = (await home.Job(await home.Start(Lives, Release))).AppId!;
        var straight = await home.Start("s-95480", "Slow.Horses.S01.1080p.WEB-DL-ONE", seasons: [1], request: "r2");
        await home.Do<Db>(db => db.Set<Job>().Where(j => j.Id == straight).ExecuteUpdateAsync(s => s.SetProperty(j => j.Direct, true)));
        var second = (await home.Job(straight)).AppId!;

        // One that skips the temporary folder has nothing to do with a new one
        var temp = Path.Combine(home.Root, "half");
        var trial = await Try(nora, "unfinished", temp);
        Assert.Null(trial.Problem);
        Assert.Equal(("Move the running download too", shifts ? "They carry on where they were" : "qBittorrent didn't move them, so they stay in the old folder"), (trial.Steps[^1].Text, trial.Steps[^1].Say));
        Assert.Equal([$"shift {first} to {temp} unfinished"], home.Torrents.Did.Where(d => d.StartsWith("shift", StringComparison.Ordinal)));

        var done = Directory.CreateDirectory(Path.Combine(home.Root, "ready")).FullName;
        trial = await Try(nora, "finished", done);
        Assert.Null(trial.Problem);
        Assert.Equal("Move the 2 running downloads too", trial.Steps[^1].Text);
        var moved = home.Torrents.Did.Last(d => d.StartsWith("shift", StringComparison.Ordinal));
        Assert.EndsWith($"to {done}", moved);
        Assert.Contains(first, moved);
        Assert.Contains(second, moved);

        // The same folder once more moves nothing
        Assert.Null((await Try(nora, "finished", done)).Problem);
        Assert.Equal(2, home.Torrents.Did.Count(d => d.StartsWith("shift", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task Every_fault_of_a_folder_has_its_words()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        async Task<Fault?> Place(string path, string? what = null) => (await nora.Send("GET", $"/api/files/place?path={Uri.EscapeDataString(path)}{(what is null ? "" : $"&what={what}")}").Read<PlaceView>()).Fault;
        home.Torrents.Real = path => path == "/downloads" ? home.Finished : path;
        var temp = Path.Combine(home.Root, "half");
        Assert.Null((await Try(nora, "unfinished", temp)).Problem);

        Assert.Null(await Place(home.Movies));
        Assert.Equal(("gone", "The folder isn't there"), await Place(Path.Combine(home.Root, "no", "where")) is { } g ? (g.Code, g.Title.Replace("This Mac", "The folder")) : default);
        Assert.Equal(("inside", $"{home.Movies}/x is inside {home.Movies}, so Jellyfin would show films that are only half there."), await Place($"{home.Movies}/x", "unfinished") is { } i ? (i.Code, i.Text) : default);
        Assert.Equal(("inside", $"{home.Movies}/x is inside {home.Movies}, so Jellyfin would show everything twice."), await Place($"{home.Movies}/x", "finished") is { } j ? (j.Code, j.Text) : default);
        Assert.Equal(("same", "Complete downloads go here"), await Place(home.Finished, "unfinished") is { } s ? (s.Code, s.Title) : default);
        Assert.Equal(("same", "Films wait here while they download"), await Place(temp, "finished") is { } u ? (u.Code, u.Title) : default);
    }

    [Fact]
    public async Task A_download_that_is_larger_than_the_room_left_is_said_before_the_disk_is_full()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        home.Torrents.Real = path => path == "/downloads" ? home.Finished : path;
        Assert.Null((await Try(nora, "unfinished", Path.Combine(home.Root, "half"))).Problem);
        var id = await home.Start(Lives, Release);
        async Task Left(long size, double percent) { await home.Do<Db>(db => db.Set<Job>().Where(j => j.Id == id).ExecuteUpdateAsync(s => s.SetProperty(j => j.Size, size).SetProperty(j => j.Percent, percent).SetProperty(j => j.Stage, Stage.Downloading))); }
        await Left(1L << 60, 50);
        var fault = (await Places(nora)).Unfinished.Fault;
        Assert.Equal(("small", "Not enough room for what is downloading"), (fault?.Code, fault?.Title));
        Assert.StartsWith("Past Lives still needs ", fault!.Text);
        Assert.Contains(await Lines(home), l => l is { Id: "place-unfinished", Level: HealthLevel.Broken });

        // Almost done, so what is left fits
        await Left(1L << 60, 100);
        Assert.Null((await Places(nora)).Unfinished.Fault);
    }

    [Fact]
    public async Task A_disk_is_called_by_its_name_also_when_it_is_gone()
    {
        var disks = new Named();
        await using var home = await Home.Open(disks: disks);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        home.Torrents.Real = path => path == "/downloads" ? home.Finished : path;
        var disk = Directory.CreateDirectory(Path.Combine(home.Root, "ssd")).FullName;
        disks.Have = [new(disk, "Fast disk", "SSD")];
        var temp = Path.Combine(disk, "half");
        Assert.Null((await Try(nora, "unfinished", temp)).Problem);
        Assert.Equal(("Fast disk", "SSD", null), (await Places(nora)).Unfinished is var p ? (p.Disk, p.DiskKind, p.Fault) : default);

        // Nobody waits for it, so movo writes the name down a moment later
        var written = false;
        for (var i = 0; i < 400 && !written; i++)
        {
            await home.Do<Settings>(async s => written = (await s.Get<DiskMemory>()).Names.ContainsValue("Fast disk"));
            if (!written) await Task.Delay(25);
        }
        Assert.True(written, "movo didn't write down what the disk is called.");

        // Taken out: the system doesn't list it any more, and movo still knows what it was called
        Directory.Delete(disk, true);
        disks.Have = [];
        var gone = (await Places(nora)).Unfinished;
        Assert.Equal(("Fast disk", "gone", "Fast disk isn't there"), (gone.Disk, gone.Fault?.Code, gone.Fault?.Title));
        Assert.Equal(["Fast disk isn't there"], (await Lines(home)).Where(l => l.Id == "place-unfinished").Select(l => l.Title));
    }

    [Fact]
    public void Every_part_reads_the_disks_the_same_way()
    {
        var disks = new Named { Have = [new("/", "This Mac", null), new("/Volumes/Films", "Films", "hard disk"), new("/Volumes/Films2", "Other", null)] };
        Assert.Equal([new("/", "This Mac", null), new("/Volumes/Films", "Films", "hard disk"), new("/Volumes/Films2", "Other", null)], ((IDisks)disks).Named());
        Assert.Equal(["Films", "Other", "This Mac"], new[] { "/Volumes/Films/a/b", "/Volumes/Films2/a", "/Users/x" }.Select(f => disks.Of(f)?.Name));
    }

    sealed class Named : DiskNames
    {
        public IReadOnlyList<DiskAt> Have { get; set; } = [];
        public override IReadOnlyList<DiskAt> All() => Have;
    }

    [Fact]
    public async Task A_file_that_left_the_library_is_not_movos_any_more_and_a_disk_that_is_away_says_nothing()
    {
        await using var home = await Home.Open();
        await home.Arrives(Lives, Release, new() { [$"{Release}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        Task<int> Known() => home.With<Db, int>(db => db.Set<Filed>().CountAsync());
        Task Look() => home.Do<Bus>(b => b.Say(new LibraryChanged([Lives])));
        Assert.Equal(1, await Known());

        Directory.Move(home.Movies, home.Movies + "-away");
        await Look();
        Assert.Equal(1, await Known());
        Directory.Move(home.Movies + "-away", home.Movies);
        await Look();
        Assert.Equal(1, await Known());

        File.Delete(Path.Combine(home.Root, Assert.Single(home.InLibrary)));
        await home.Do<Bus>(b => b.Say(new LibraryChanged(["m-1"])));
        Assert.Equal(1, await Known());
        await Look();
        Assert.Equal(0, await Known());
    }

    [Fact]
    public async Task Only_a_file_movo_filed_and_nobody_changed_is_its_own()
    {
        await using var home = await Home.Open();
        await home.Arrives(Lives, Release, new() { [$"{Release}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        var mine = Path.Combine(home.Root, Assert.Single(home.InLibrary));
        var theirs = Path.Combine(Path.GetDirectoryName(mine)!, "Mine from before.mkv");
        await File.WriteAllBytesAsync(theirs, FakeFilm.Matroska(106, ["eng"]));
        Task<IReadOnlyList<string>> Ours() => home.With<IDownloads, IReadOnlyList<string>>(d => d.Ours([mine, theirs, mine + ".gone"]));
        Assert.Equal([mine], await Ours());
        await File.WriteAllBytesAsync(mine, FakeFilm.Matroska(100, ["eng"], padding: 5000));
        Assert.Empty(await Ours());
        File.Delete(mine);
        Assert.Empty(await Ours());
    }

    [Fact]
    public async Task The_tags_page_counts_what_is_really_there()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        async Task<Dictionary<string, (string Name, int Titles)>> Now() => (await nora.Send("GET", "/api/tags").Read<TagsView>()).Tags.ToDictionary(t => t.Tag, t => (t.Name, t.Titles));
        Assert.Equal(("Hungarian, English, German and French", 0), (await Now())["language"]);
        await home.Arrives(Lives, Release, new() { [$"{Release}.mkv"] = FakeFilm.Matroska(106, ["eng", "kor"]) });
        await home.Arrives("m-346648", "Paddington.2.2017.1080p", new() { ["Paddington.2.2017.1080p.mkv"] = FakeFilm.Matroska(103, ["eng"]) }, request: "r2");
        var now = await Now();
        Assert.Equal((2, 1), (now["quality"].Titles, now["kids"].Titles));
        Assert.Equal("Hungarian, English, German, French and Korean", now["language"].Name);
        Assert.Contains("Korean", (await nora.Send("GET", "/api/downloads").Read<DownloadsView>()).Filed.Single(f => f.Title.Id == Lives).Tags);
    }

    [Fact]
    public async Task One_that_stands_still_says_since_when()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var id = await home.Start(Lives, Release);
        var app = (await home.Job(id)).AppId!;
        home.Torrents.Now(app, d => d with { State = "getting", Progress = 0.4 });
        await home.Round();
        Assert.Null((await Only(nora)).Stuck);
        home.Clock.Now += TimeSpan.FromMinutes(16);
        await home.Round();
        var stuck = (await Only(nora)).Stuck;
        Assert.Equal(StuckCode.Stalled, stuck?.Code);
        Assert.StartsWith("No progress for 16 min", stuck!.Text);

        // It moves again, and nothing is wrong any more
        home.Torrents.Now(app, d => d with { Progress = 0.5 });
        await home.Round();
        Assert.Null((await Only(nora)).Stuck);
    }
}
