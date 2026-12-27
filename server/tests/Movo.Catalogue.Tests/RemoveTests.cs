using System.Diagnostics;
using System.Net;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>Deleting from the disk can't be taken back, so every way it could reach something else has a test with real files.</summary>
public class RemoveTests
{
    /// <summary>What the page does: it reads the title, and sends what it showed.</summary>
    static async Task<string> At(Home home, string id)
    {
        var files = (await (await home.App.SignIn("Nora", Role.Owner)).Send("GET", $"/api/titles/{id}").Read<TitleView>()).Files!;
        return $"/api/library/titles/{id}?files={files.Count}&size={files.Sum(f => f.Size)}";
    }

    static async Task<string> No(Home home, string id) => (await (await home.App.SignIn("Nora", Role.Owner)).Send("DELETE", await At(home, id)).Problem()).Message;
    static async Task Yes(Home home, string id) => await (await home.App.SignIn("Nora", Role.Owner)).Send("DELETE", await At(home, id)).Read<Removal>();
    static async Task<Shown> Seen(Home home, string id) => (await home.Library.Of(id))!.Files is var files ? new(files.Count, files.Sum(f => f.Size)) : null!;

    [Fact]
    public async Task Deletes_only_what_belongs_to_the_title()
    {
        await using var home = await Home.Start();
        var film = home.Movie("Drama/Salt Road (1978)/Salt.Road.mkv");
        home.Movie("Drama/Salt Road (1978)/Salt.Road.hu.srt", .001);
        var other = home.Movie("2061 (2019)/2061.mkv");
        var notes = home.Movie("2061 (2019)/my notes.txt", .001);
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal("not-allowed", (await aron.Send("DELETE", await At(home, "m-127")).Problem()).Code);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("DELETE", await At(home, "m-127")).Read<Removal>();
        Assert.False(Directory.Exists(Path.Combine(home.Movies, "Drama")));
        Assert.True(Directory.Exists(home.Movies));
        await nora.Send("DELETE", await At(home, "m-106")).Read<Removal>();
        Assert.False(File.Exists(other));
        Assert.True(File.Exists(notes));
        Assert.Equal("missing", (await nora.Send("DELETE", await At(home, "m-106")).Problem()).Code);
        Assert.False(File.Exists(film));
    }

    [Fact]
    public async Task Leaves_other_films_beside_a_disc()
    {
        await using var home = await Home.Start();
        home.Movie("Bright Water (2016)/VIDEO_TS/VTS_01_1.VOB", 4);
        home.Movie("Bright Water (2016)/VIDEO_TS/VIDEO_TS.IFO", .001);
        Directory.CreateDirectory(Path.Combine(home.Movies, "Bright Water (2016)", "AUDIO_TS"));
        var text = home.Movie("Bright Water (2016)/Bright Water (2016).hu.srt", .001);
        string[] others = [home.Movie("Bright Water (2016)/The Quiet Harbor (2021).mkv"), home.Movie("Bright Water (2016)/2061 (2019).mkv"), home.Movie("Bright Water (2016)/Salt Road (1978).mkv"), home.Movie("Bright Water (2016)/letters.txt", .001)];
        home.Movie("Glass Orchard/BDMV/STREAM/00001.m2ts", 3);
        home.Movie("Glass Orchard/CERTIFICATE/id.bdmv", .001);
        await home.Both();
        Assert.Equal(["m-101", "m-103", "m-106", "m-112", "m-127"], (await home.Library.All()).Select(h => h.TitleId).Order());

        await Yes(home, "m-112");
        Assert.All(others, f => Assert.True(File.Exists(f), f));
        Assert.Equal(others.Order(), Directory.GetFileSystemEntries(Path.Combine(home.Movies, "Bright Water (2016)")).Order());
        Assert.False(File.Exists(text));
        await Yes(home, "m-103");
        Assert.False(Directory.Exists(Path.Combine(home.Movies, "Glass Orchard")));
        await home.Look();
        Assert.Equal(["m-101", "m-106", "m-127"], (await home.Library.All()).Select(h => h.TitleId).Order());
    }

    [Fact]
    public async Task Leaves_what_is_not_the_file_it_knows()
    {
        await using var home = await Home.Start();
        var film = home.Movie("2061 (2019)/2061.mkv");
        var disc = home.Movie("Bright Water (2016)/VIDEO_TS/VTS_01_1.VOB", 4);
        var other = home.Movie("Salt Road (1978)/Salt.Road.mkv");
        await home.Both();

        // A folder where the file was, and a file where the disc was
        File.Delete(film);
        var inside = home.Movie("2061 (2019)/2061.mkv/wedding.mkv");
        Assert.Contains("Something else", await No(home, "m-106"));
        Assert.True(File.Exists(inside));
        Directory.Delete(Path.GetDirectoryName(disc)!, true);
        File.WriteAllText(Path.GetDirectoryName(disc)!, "not a disc");
        Assert.Contains("Something else", await No(home, "m-112"));
        Assert.True(File.Exists(Path.GetDirectoryName(disc)));

        // Another file under the same name
        Home.File(other, 5, new(2026, 5, 5, 0, 0, 0, DateTimeKind.Utc));
        Assert.Contains("changed", await No(home, "m-127"));
        Assert.True(File.Exists(other));
        Assert.NotNull(await home.Library.Of("m-127"));
        await home.Look();
        await Yes(home, "m-127");
        Assert.False(File.Exists(other));
    }

    [Fact]
    public async Task Never_deletes_through_a_link()
    {
        await using var home = await Home.Start();
        var elsewhere = Directory.CreateTempSubdirectory("movo-elsewhere-").FullName;
        try
        {
            var linked = Home.File(Path.Combine(elsewhere, "salt", "Salt.Road.mkv"));
            Directory.CreateSymbolicLink(Path.Combine(home.Movies, "Salt Road (1978)"), Path.GetDirectoryName(linked)!);
            var single = Home.File(Path.Combine(elsewhere, "harbor.mkv"));
            File.CreateSymbolicLink(Path.Combine(home.Movies, "The Quiet Harbor (2021).mkv"), single);
            var disc = Home.File(Path.Combine(elsewhere, "disc", "VTS_01_1.VOB"));
            Directory.CreateDirectory(Path.Combine(home.Movies, "Bright Water (2016)"));
            Directory.CreateSymbolicLink(Path.Combine(home.Movies, "Bright Water (2016)", "VIDEO_TS"), Path.GetDirectoryName(disc)!);
            var own = home.Movie("2061 (2019)/2061.mkv");
            await home.Both();
            foreach (var (id, file) in new[] { ("m-127", linked), ("m-101", single), ("m-112", disc) })
            {
                Assert.Contains("link", await No(home, id));
                Assert.True(File.Exists(file), file);
                Assert.NotNull(await home.Library.Of(id));
            }

            // The folder became a link after movo read it
            var real = Path.Combine(elsewhere, "moved");
            Directory.Move(Path.GetDirectoryName(own)!, real);
            Directory.CreateSymbolicLink(Path.GetDirectoryName(own)!, real);
            Assert.Contains("link", await No(home, "m-106"));
            Assert.True(File.Exists(own));
        }
        finally { Directory.Delete(elsewhere, true); }
    }

    [Fact]
    public async Task Says_why_for_every_file_that_stays()
    {
        await using var home = await Home.Start();
        var one = home.Episode("Low Tide/Season 1/Low.Tide.S01E01.mkv");
        var two = home.Episode("Low Tide/Season 1/Low.Tide.S01E02.mkv");
        var three = home.Episode("Low Tide/Season 2/Low.Tide.S02E01.mkv");
        await home.Both();
        Home.File(two, 1.5);
        Directory.Delete(Path.GetDirectoryName(three)!, true);
        var says = await No(home, "s-201");
        Assert.StartsWith("2 of 3 files are still there.", says);
        Assert.Contains("changed", says);
        Assert.Contains("isn't there any more", says);
        Assert.False(File.Exists(one));
        Assert.True(File.Exists(two));
        Assert.Equal([two, three], (await home.Library.Of("s-201"))!.Files.Select(f => f.Path));
    }

    [Fact]
    public async Task Keeps_the_subtitles_of_a_film_it_may_not_delete()
    {
        if (OperatingSystem.IsWindows() || Environment.UserName == "root") return;
        await using var home = await Home.Start();
        var film = home.Movie("2061 (2019)/2061.mkv");
        var text = home.Movie("2061 (2019)/2061.hu.srt", .001);
        var stream = home.Movie("Bright Water (2016)/BDMV/STREAM/00001.m2ts", 4);
        var index = home.Movie("Bright Water (2016)/BDMV/index.bdmv", .001);
        await home.Both();
        string[] locked = [Path.GetDirectoryName(film)!, Path.GetDirectoryName(stream)!];
        foreach (var f in locked) File.SetUnixFileMode(f, UnixFileMode.UserRead | UnixFileMode.UserExecute);
        try
        {
            Assert.Contains("isn't allowed", await No(home, "m-106"));
            Assert.Contains("isn't allowed", await No(home, "m-112"));
        }
        finally { foreach (var f in locked) File.SetUnixFileMode(f, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute); }

        // Half a disc is no disc, so it is whole or gone
        Assert.All((string[])[film, text, stream, index], f => Assert.True(File.Exists(f), f));
        Assert.NotNull(await home.Library.Of("m-106"));
    }

    [Fact]
    public async Task Counts_only_the_room_that_is_free_afterwards()
    {
        await using var home = await Home.Start();
        var shared = home.Movie("2061 (2019)/2061.mkv");
        var twice = home.Movie("Salt Road (1978)/Salt.Road.1080p.mkv", 3);
        var disc = home.Movie("Bright Water (2016)/VIDEO_TS/VTS_01_1.VOB", 4);
        home.Movie("Bright Water (2016)/VIDEO_TS/VTS_01_2.VOB", 1);
        var away = Path.Combine(Path.GetDirectoryName(home.Movies)!, "finished");
        Directory.CreateDirectory(away);
        Link(shared, Path.Combine(away, "2061.mkv"));
        Link(disc, Path.Combine(away, "VTS_01_1.VOB"));
        Link(twice, Path.Combine(Path.GetDirectoryName(twice)!, "Salt.Road.mkv"));
        await home.Both();

        Assert.Equal(new() { ["m-106"] = 0, ["m-127"] = 3_000_000_000, ["m-112"] = 1_000_000_000 }, (await home.Library.Frees(["m-106", "m-127", "m-112", "m-101"])).ToDictionary());
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal((0, 2_000_000_000), ((await nora.Send("GET", "/api/titles/m-106").Read<TitleView>()).Frees, (await nora.Send("GET", "/api/titles/m-106").Read<TitleView>()).Copy!.Size));
        Assert.Null((await (await home.App.SignIn("Aron")).Send("GET", "/api/titles/m-106").Read<TitleView>()).Frees);
        Assert.Equal(0, (await home.Library.Remove("m-106", await Seen(home, "m-106"))).Free);
        Assert.Equal(2_000_000_000, new FileInfo(Path.Combine(away, "2061.mkv")).Length);
        Assert.Equal(3_000_000_000, (await home.Library.Remove("m-127", await Seen(home, "m-127"))).Free);
        Assert.Equal(1_000_000_000, (await home.Library.Remove("m-112", await Seen(home, "m-112"))).Free);
        Assert.False(Directory.Exists(Path.GetDirectoryName(twice)));
    }

    [Fact]
    public async Task Two_people_at_once_delete_it_once()
    {
        await using var home = await Home.Start();
        for (var n = 1; n <= 60; n++) home.Episode($"Low Tide/Season 1/Low.Tide.S01E{n:00}.mkv", .01);
        await home.Both();
        var seen = await Seen(home, "s-201");
        Task<Removal>[] both = [home.Library.Remove("s-201", seen), home.Library.Remove("s-201", seen)];
        Assert.Equal("changed", (await Assert.ThrowsAsync<Problem>(() => Task.WhenAll(both))).Code);
        var one = await both.Single(b => b.IsCompletedSuccessfully);
        Assert.Equal((600_000_000, 0), (one.Free, one.Kept.Count));
        Assert.False(Directory.Exists(Path.Combine(home.Series, "Low Tide")));

        home.Movie("2061 (2019)/2061.mkv");
        await home.Look();
        var (nora, aron) = (await home.App.SignIn("Nora", Role.Owner), await home.App.SignIn("Bea", Role.Admin));
        var at = await At(home, "m-106");
        var answers = await Task.WhenAll(nora.Send("DELETE", at), aron.Send("DELETE", at));
        Assert.Single(answers, a => a.IsSuccessStatusCode);
        Assert.Single(answers, a => a.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Waits_while_new_files_are_put_in_place()
    {
        await using var home = await Home.Start();
        var film = home.Movie("2061 (2019)/2061.mkv");
        await home.Both();
        home.Library.Patience = TimeSpan.FromMilliseconds(200);
        var filing = await home.Library.Hold("m-106");
        Assert.Contains("new files", await No(home, "m-106"));
        Assert.True(File.Exists(film));

        home.Library.Patience = TimeSpan.FromSeconds(20);
        var waits = home.Library.Remove("m-106", await Seen(home, "m-106"));
        await Task.Delay(100);
        Assert.False(waits.IsCompleted);
        Assert.True(File.Exists(film));
        filing.Dispose();
        filing.Dispose();
        Assert.Empty((await waits).Kept);
        Assert.False(File.Exists(film));
        (await home.Library.Hold("m-106")).Dispose();
    }

    [Fact]
    public async Task Keeps_the_subtitles_another_copy_still_needs()
    {
        await using var home = await Home.Start();
        var one = home.Movie("Films/2061.2019.mkv");
        var two = home.Movie("Films/2061.2019.mp4");
        var text = home.Movie("Films/2061.2019.hu.srt", .001);
        await home.Both();
        Home.File(two, 3);
        Assert.Contains("1 of 2 files is still there. 2061.2019.mp4: It changed", await No(home, "m-106"));
        Assert.False(File.Exists(one));
        Assert.True(File.Exists(text));
        await home.Look();
        await Yes(home, "m-106");
        Assert.False(File.Exists(text));
    }

    static void Link(string from, string to)
    {
        using var ln = OperatingSystem.IsWindows() ? Process.Start("cmd", ["/c", "mklink", "/H", to, from]) : Process.Start("ln", [from, to]);
        ln.WaitForExit();
        Assert.Equal(0, ln.ExitCode);
    }

    /// <summary>The window says "1 file and 2 GB". What came in the meantime wasn't part of the question.</summary>
    [Fact]
    public async Task Deletes_nothing_when_it_isnt_what_the_person_saw()
    {
        await using var home = await Home.Start();
        var film = home.Movie("2061 (2019)/2061.mkv");
        await home.Both();
        var (nora, at) = (await home.App.SignIn("Nora", Role.Owner), await At(home, "m-106"));

        // One more file, and then only a larger one
        var second = home.Movie("2061 (2019)/2061.2160p.mkv", 8);
        await home.Look();
        async Task Stays(string at)
        {
            using var answer = await nora.Send("DELETE", at);
            Assert.Equal((HttpStatusCode.Conflict, "changed"), (answer.StatusCode, (await Task.FromResult(answer).Problem()).Code));
            Assert.True(File.Exists(film));
        }
        await Stays(at);
        Assert.True(File.Exists(second));
        File.Delete(second);
        home.Movie("2061 (2019)/2061.mkv", 3);
        await home.Look();
        await Stays(at);

        // Nobody can leave it out
        foreach (var bare in new[] { "", "?files=1", "?size=2000000000" }) Assert.Equal(HttpStatusCode.BadRequest, (await nora.Send("DELETE", $"/api/library/titles/m-106{bare}")).StatusCode);
        Assert.True(File.Exists(film));

        await Yes(home, "m-106");
        Assert.False(File.Exists(film));
    }

    /// <summary>"Take it off the list" is for a title whose files vanished. When they are back, it isn't a way to delete them.</summary>
    [Fact]
    public async Task Files_that_came_back_stay()
    {
        await using var home = await Home.Start();
        var film = home.Movie("2061 (2019)/2061.mkv");
        for (var n = 0; n < 4; n++) home.Movie($"Our summer {n}/film.mkv");
        await home.Both();
        File.Move(film, film + ".away");
        await home.Look();
        var (nora, at) = (await home.App.SignIn("Nora", Role.Owner), await At(home, "m-106"));
        Assert.EndsWith("?files=0&size=0", at);
        File.Move(film + ".away", film);
        await home.Look();
        Assert.Equal("changed", (await nora.Send("DELETE", at).Problem()).Code);
        Assert.True(File.Exists(film));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_library_folder_inside_another_one_stays(bool byAnotherWay)
    {
        await using var home = await Home.Start();
        home.Movie("Kids/2061 (2019)/2061.mkv");
        await home.Both();
        var (kids, way) = (Path.Combine(home.Movies, "Kids"), $"{home.Movies}-way");
        if (byAnotherWay) Directory.CreateSymbolicLink(way, home.Movies);
        try
        {
            // The settings know the new folder, and movo hasn't looked at it yet
            await home.Use(byAnotherWay ? Path.Combine(way, "Kids") : kids, TitleKind.Movie);
            await Yes(home, "m-106");
            Assert.True(Directory.Exists(kids));
            Assert.Empty(Directory.GetFileSystemEntries(kids));
        }
        finally { if (byAnotherWay) Directory.Delete(way); }
    }
}
