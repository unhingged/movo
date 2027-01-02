using System.Net.Http.Json;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Folders on one disk that Docker keeps apart: movo says so, and when somebody puts them together and gives each its new path, everything goes on as it was.</summary>
public sealed class NewPathTests
{
    const string Name = "Past.Lives.2023.1080p.WEB-DL-NEW";
    static byte[] Film(int minutes = 106) => FakeFilm.Matroska(minutes, ["eng"]);

    static Task<PlacesView> Places(Home home) => home.With<Screens, PlacesView>(s => s.Places(default));
    static async Task<HealthLine?> Told(Home home) => (await home.With<IHealth, IReadOnlyList<HealthLine>>(h => h.Look())).SingleOrDefault(l => l.Id == "places-apart");

    [Fact]
    public async Task Folders_with_lines_of_their_own_are_told_once()
    {
        await using var home = await Home.Open(boxed: true);
        Assert.Null((await Places(home)).Apart);
        Disk.OtherLine.Value = home.Movies;
        var way = await Places(home);
        Assert.Equal((false, false), (way.Linked, way.Apart!.Kept));
        // Every path can stay as it is when the folder above them gets the one line
        Assert.Equal((home.Movies, home.Root), (Assert.Single(way.Apart.Folders), way.Apart.Above));
        Assert.Equal((HealthLevel.Attention, "movo copies every new film", "/settings/places"), await Told(home) is { } line ? (line.Level, line.Title, line.Path) : default);

        // Whoever runs movo keeps it so
        using var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.True((await nora.PatchAsJsonAsync("/api/files/places", new { apart = true })).IsSuccessStatusCode);
        Assert.True((await Places(home)).Apart!.Kept);
        Assert.Null(await Told(home));
        Assert.DoesNotContain(home.Files(home.Root), f => f.Contains(".movo-test", StringComparison.Ordinal));
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task Another_disk_or_a_movo_without_Docker_is_not_told(bool boxed)
    {
        await using var home = await Home.Open(boxed: boxed);
        (boxed ? Disk.OtherDisk : Disk.OtherLine).Value = home.Movies;
        Assert.Equal((false, null), await Places(home) is var way ? (way.Linked, way.Apart) : default);
        Assert.Null(await Told(home));
    }

    /// <summary>One line for everything: the same folders have other names in the container now, and the download app still has its own name for its folder.</summary>
    static async Task Together(Home home)
    {
        var (root, finished, movies) = (Path.Combine(home.Root, "media"), home.Finished, home.Movies);
        Directory.CreateDirectory(root);
        Directory.Move(movies, Path.Combine(root, "Movies"));
        Directory.Move(finished, Path.Combine(root, "downloads"));
        await Move(home, movies, Path.Combine(root, "Movies"));
        home.Torrents.Real = path => Path.Combine(root, "downloads") + path["/downloads".Length..];
        await home.Set<SavedApps>(a => a.All[0] = a.All[0] with { Ours = Path.Combine(root, "downloads"), Before = [new("/downloads", finished)] });
        Disk.OtherLine.Value = null;
    }

    /// <summary>What the library does with its own rows.</summary>
    static async Task Move(Home home, string from, string to)
    {
        home.Library.All[0] = home.Library.All[0] with { Path = to };
        foreach (var h in home.Library.Holdings.Values.ToArray()) home.Library.Holdings[h.TitleId] = h with { Files = [.. h.Files.Select(f => f with { Path = f.Path.Replace(from, to, StringComparison.Ordinal) })] };
        await Task.CompletedTask;
    }

    [Fact]
    public async Task Everything_goes_on_when_the_folders_get_new_paths()
    {
        await using var home = await Home.Open();
        Disk.OtherLine.Value = home.Movies;
        // One is here and not compared yet, one waits for an answer, one is complete and one still downloads
        await home.Arrives("m-666277", Name, new() { [$"{Name}.mkv"] = Film() }, new(1, null));
        const string asks = "Coco.2015.1080p.WEB-DL-ONE", complete = "Dune.2021.1080p.WEB-DL-ONE";
        var question = await home.Arrives("m-354912", asks, new() { [$"{asks}.mkv"] = FakeFilm.Matroska(20, ["fre"]) }, request: "r2");
        Assert.Equal(Stage.Checking, (await home.Job(question)).Stage);
        var waits = await home.Start("m-438631", complete, request: "r3");

        await Together(home);
        home.Torrents.Finish((await home.Job(waits)).AppId!, new() { [$"{complete}.mkv"] = Film(155) });
        home.Torrents.Now((await home.Jobs()).Single(j => j.Name == Name).AppId!, d => d with { Ratio = 5 });
        await home.Round();
        Assert.Equal(["media/Movies/Dune (2021)/Dune (2021).mkv", "media/Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.Files(Path.Combine(home.Root, "media", "Movies")));

        // Nothing goes before it was compared, and then only what was meant to
        var copy = Assert.Single(await home.Copies());
        Assert.StartsWith(Path.Combine(home.Root, "media", "Movies"), copy.Path, StringComparison.Ordinal);
        Assert.StartsWith(Path.Combine(home.Root, "media", "downloads"), copy.From, StringComparison.Ordinal);
        Assert.True(File.Exists(copy.From));
        await home.Compares();
        await home.Round();
        Assert.Empty(await home.Copies());
        Assert.False(File.Exists(copy.From));

        // The answer finds its file, and it is one film in both folders now
        await home.Do<Desk>(d => d.Yes(question, false, new("nora", "Nora", Role.Owner, "s"), default));
        await home.Round();
        var coco = Assert.Single(home.Library.Holdings["m-354912"].Files).Path;
        Assert.True(Disk.SameFile(coco, Path.Combine(home.Root, "media", "downloads", $"{asks}.mkv")));

        // What movo put there before is still its own, so a better one takes its place
        Assert.Equal([copy.Path], await home.With<IDownloads, IReadOnlyList<string>>(d => d.Ours([copy.Path])));
        const string better = "Past.Lives.2023.2160p.WEB-DL-BETTER";
        await home.Arrives("m-666277", better, new() { [$"{better}.mkv"] = Film(107) }, request: "r4");
        Assert.Equal(Film(107), await File.ReadAllBytesAsync(copy.Path));
        Assert.Single(home.Files(Path.GetDirectoryName(copy.Path)!));
        Assert.DoesNotContain(home.Files(home.Root), f => f.Contains("/.movo-", StringComparison.Ordinal));
    }

    [Fact]
    public async Task The_same_finished_folder_under_another_name_needs_no_help()
    {
        await using var home = await Home.Open(boxed: true);
        var to = Path.Combine(home.Root, "media", "downloads");
        Directory.CreateDirectory(Path.GetDirectoryName(to)!);
        Directory.Move(home.Finished, to);
        home.Torrents.Real = path => path.StartsWith("/downloads", StringComparison.Ordinal) ? to + path["/downloads".Length..] : "/nothing" + path;
        Assert.Null((await home.With<Finder, Trial>(f => f.Change(new("finished", to, null), default))).Problem);
        Assert.Equal(("/downloads", to), (await home.With<Where, SavedApps>(w => w.Apps())).All[0] is var app ? (app.Theirs, app.Ours) : default);
    }

    /// <summary>The new path can lie inside the old one, and then doing it twice would be wrong.</summary>
    [Fact]
    public async Task A_path_inside_the_old_one_is_followed_once()
    {
        await using var home = await Home.Open();
        await home.Arrives("m-666277", Name, new() { [$"{Name}.mkv"] = Film() });
        var (from, to) = (home.Movies, Path.Combine(home.Movies, "All"));
        Directory.Move(from, from + "-");
        Directory.CreateDirectory(from);
        Directory.Move(from + "-", to);
        await Move(home, from, to);
        for (var i = 0; i < 3; i++) await home.Round();
        var path = Path.Combine(to, "Past Lives (2023)", "Past Lives (2023).mkv");
        Assert.Equal([path], await home.With<IDownloads, IReadOnlyList<string>>(d => d.Ours([path])));
        Assert.Equal(path, Assert.Single((await home.Jobs())[0].Plan).To);
    }

    [Fact]
    public async Task Another_finished_folder_leaves_the_files_from_before_where_they_are()
    {
        await using var home = await Home.Open();
        const string asks = "Coco.2015.1080p.WEB-DL-ONE";
        var question = await home.Arrives("m-354912", asks, new() { [$"{asks}.mkv"] = FakeFilm.Matroska(20, ["fre"]) });
        var other = Directory.CreateDirectory(Path.Combine(home.Root, "other")).FullName;
        await home.Set<SavedApps>(a => a.All[0] = a.All[0] with { Theirs = "/other", Ours = other, Before = [new("/downloads", home.Finished)] });
        await home.Round();
        await home.Do<Desk>(d => d.Yes(question, false, new("nora", "Nora", Role.Owner, "s"), default));
        await home.Round();
        Assert.Single(home.Library.Holdings["m-354912"].Files);
    }
}
