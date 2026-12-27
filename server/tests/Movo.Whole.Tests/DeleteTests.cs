using System.Diagnostics;
using System.Text.Json;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Tries to make "Remove from the library" take something along that isn't the title's, or that nobody agreed to. Real files, all of movo.</summary>
public sealed class DeleteTests
{
    static string Put(string path, double mb = 2, DateTime? at = null)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using (var f = File.Create(path)) f.SetLength((long)(mb * 1_000_000));
        File.SetLastWriteTimeUtc(path, at ?? new DateTime(2025, 1, 2, 3, 4, 5, DateTimeKind.Utc));
        return path;
    }

    // Under 50 MB some names count as a sample, so films are larger than that. They take no room, because nothing is in them
    static string Film(Whole h, string name, double mb = 900) => Put(Path.Combine(h.Movies, name), mb);

    static async Task Scan(Whole h)
    {
        await h.Nora.Send("POST", "/api/library/scan").Json();
        await h.Once<ScanLoop>();
    }

    /// <summary>What the window says before somebody presses Delete.</summary>
    static async Task<(int Files, long Size)> Asked(Whole h, string id)
    {
        var files = (await h.Nora.Send("GET", $"/api/titles/{id}").Json()).GetProperty("files");
        return files.ValueKind is JsonValueKind.Array ? (files.GetArrayLength(), files.EnumerateArray().Sum(f => f.GetProperty("size").GetInt64())) : (0, 0);
    }

    static async Task<(int Status, string Text)> Delete(Whole h, string id, (int Files, long Size)? asked = null)
    {
        var (files, size) = asked ?? await Asked(h, id);
        using var answer = await h.Nora.Send("DELETE", $"/api/library/titles/{id}?files={files}&size={size}");
        return ((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
    }

    static async Task<string[]> Files(Whole h, string id) => (await h.Nora.Send("GET", $"/api/titles/{id}").Json()).GetProperty("files") is { ValueKind: JsonValueKind.Array } files ? [.. files.EnumerateArray().Select(f => f.Text("path")!)] : [];

    static async Task<string> Folder(Whole h, string path) => (await h.Nora.Send("POST", "/api/library/folders", new { path, kind = "movie" }).Json()).Text("id")!;

    [Fact]
    public async Task What_came_after_the_question_stays()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var film = Film(h, "2061 (2019)/2061.mkv");
        await Scan(h);
        var asked = await Asked(h, "m-106");
        Assert.Equal(1, asked.Files);

        // The window asks "1 file and 0.9 GB". While it is open a better copy takes the place of this one, and movo sees it
        Put(film, 4000, DateTime.UtcNow);
        var second = Film(h, "2061 (2019)/2061.2160p.mkv", 8000);
        await Scan(h);
        var (status, text) = await Delete(h, "m-106", asked);
        Assert.True(status == 409 && text.Contains("\"changed\"") && File.Exists(film) && File.Exists(second), $"{status} {text}. Still there: {File.Exists(film)}, {File.Exists(second)}");

        // Somebody who says nothing about what they saw gets nowhere either
        using (var blind = await h.Nora.Send("DELETE", "/api/library/titles/m-106")) Assert.Equal(400, (int)blind.StatusCode);
        Assert.True(File.Exists(film) && File.Exists(second));

        // Looked again, and now it is what they agreed to
        (status, text) = await Delete(h, "m-106");
        Assert.True(status == 200 && !File.Exists(film) && !File.Exists(second), text);
    }

    /// <summary>The window names the title, how many files and how large. A file of exactly that size under the same title is what somebody agreed to, once movo has read it.</summary>
    [Fact]
    public async Task Another_file_of_the_same_size()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var film = Film(h, "2061 (2019)/2061.mkv");
        var other = Film(h, "Salt Road (1978)/Salt.Road.mkv");
        await Scan(h);
        var asked = await Asked(h, "m-106");

        // movo hasn't read this one yet, so it isn't the file it asked about
        Put(film, 900, DateTime.UtcNow);
        var (status, text) = await Delete(h, "m-106", asked);
        Assert.True(status == 422 && File.Exists(film), text);

        // Now it has. And the same size under another title stays, whatever happens
        await Scan(h);
        (status, text) = await Delete(h, "m-106", asked);
        Assert.True(status == 200 && !File.Exists(film) && File.Exists(other), text);

        // Somebody said meanwhile that this file is another film. Nobody agreed to delete that one
        film = Film(h, "2061 (2019)/2061.mkv");
        await Scan(h);
        var set = (await h.Nora.Send("GET", "/api/titles/m-106").Json()).GetProperty("files")[0].Text("set");
        await h.Nora.Send("PUT", $"/api/library/unsure/{set}", new { titleId = "m-112" }).Json();
        (status, text) = await Delete(h, "m-106", asked);
        Assert.True(status >= 400 && File.Exists(film), $"{status} {text}");
    }

    [Fact]
    public async Task Files_that_vanish_and_come_back_while_the_window_is_open()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var film = Film(h, "2061 (2019)/2061.mkv");
        await Scan(h);
        var (asked, home, away) = (await Asked(h, "m-106"), Path.GetDirectoryName(film)!, Path.Combine(h.Movies, "..", "away"));

        // Gone when somebody presses: nothing to delete, and nothing else goes in its place. Whether movo has seen it yet or not
        Directory.Move(home, away);
        var (status, text) = await Delete(h, "m-106", asked);
        Assert.True(status == 422, $"{status} {text}");
        await Scan(h);
        (status, text) = await Delete(h, "m-106", asked);
        Assert.True(status == 409, $"The window said 1 file, and there was none: {status} {text}");
        Assert.True(File.Exists(Path.Combine(away, "2061.mkv")));

        // "Take it off the list" was about files that are gone. They are back before somebody presses it
        var gone = await Asked(h, "m-106");
        Assert.Equal((0, 0), gone);
        Directory.Move(away, home);
        await Scan(h);
        (status, text) = await Delete(h, "m-106", gone);
        Assert.True(status == 409 && File.Exists(film), $"{status} {text}");

        // The same file came back to its place, so the first answer still counts
        (status, text) = await Delete(h, "m-106", asked);
        Assert.True(status == 200 && !File.Exists(film), $"{status} {text}");
    }

    [Fact]
    public async Task The_library_folder_is_a_link_itself()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var elsewhere = Directory.CreateTempSubdirectory("movo-elsewhere-").FullName;
        try
        {
            var film = Put(Path.Combine(elsewhere, "real", "2061 (2019)", "2061.mkv"), 900);
            var link = Path.Combine(elsewhere, "Films");
            Directory.CreateSymbolicLink(link, Path.Combine(elsewhere, "real"));
            await Folder(h, link);
            await Scan(h);
            var asked = await Asked(h, "m-106");
            Assert.Equal(1, asked.Files);

            // The link leads to another folder now, with another film at the same place
            var other = Put(Path.Combine(elsewhere, "other", "2061 (2019)", "2061.mkv"), 700, DateTime.UtcNow);
            Directory.Delete(link);
            Directory.CreateSymbolicLink(link, Path.Combine(elsewhere, "other"));
            var (status, text) = await Delete(h, "m-106", asked);
            Assert.True(status == 422 && File.Exists(other) && File.Exists(film), $"{status} {text}");

            Directory.Delete(link);
            Directory.CreateSymbolicLink(link, Path.Combine(elsewhere, "real"));
            await Scan(h);
            (status, text) = await Delete(h, "m-106");
            Assert.True(status == 200 && !File.Exists(film) && File.Exists(other), $"{status} {text}");
            Assert.True(new DirectoryInfo(link).LinkTarget is not null && Directory.Exists(Path.Combine(elsewhere, "real")));
        }
        finally { Directory.Delete(elsewhere, true); }
    }

    [Fact]
    public async Task A_disc_goes_without_what_only_lies_in_it_by_a_link()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var elsewhere = Directory.CreateTempSubdirectory("movo-elsewhere-").FullName;
        try
        {
            var wedding = Put(Path.Combine(elsewhere, "wedding", "wedding.m2ts"), 700);
            Film(h, "Bright Water (2016)/BDMV/STREAM/00001.m2ts", 4000);
            Directory.CreateSymbolicLink(Path.Combine(h.Movies, "Bright Water (2016)", "BDMV", "STREAM", "more"), Path.GetDirectoryName(wedding)!);
            var own = Put(Path.Combine(elsewhere, "one.m2ts"), 300);
            File.CreateSymbolicLink(Path.Combine(h.Movies, "Bright Water (2016)", "BDMV", "STREAM", "00002.m2ts"), own);
            // And a film that lies deeper beside the disc
            var beside = Film(h, "Bright Water (2016)/Extras of ours/Salt Road (1978).mkv");
            await Scan(h);
            await Delete(h, "m-112");
            Assert.True(File.Exists(wedding), "The film behind a link in the disc is gone.");
            Assert.True(File.Exists(own), "The file behind a link in the disc is gone.");
            Assert.True(File.Exists(beside), "The film beside the disc is gone.");
        }
        finally { Directory.Delete(elsewhere, true); }
    }

    [Fact]
    public async Task A_link_above_the_library_and_a_link_in_the_middle()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var elsewhere = Directory.CreateTempSubdirectory("movo-elsewhere-").FullName;
        try
        {
            // The library folder itself is reached through a link, as a mounted disk often is. That is where the owner said it is, so it works
            var real = Path.Combine(elsewhere, "disk");
            var film = Put(Path.Combine(real, "Films", "2061 (2019)", "2061.mkv"), 900);
            Directory.CreateSymbolicLink(Path.Combine(elsewhere, "way"), real);
            await Folder(h, Path.Combine(elsewhere, "way", "Films"));
            // A folder in the middle leads out of the library
            var other = Put(Path.Combine(elsewhere, "other", "Salt Road (1978)", "Salt.Road.mkv"), 900);
            Directory.CreateSymbolicLink(Path.Combine(real, "Films", "Drama"), Path.Combine(elsewhere, "other"));
            await Scan(h);
            var (status, text) = await Delete(h, "m-127");
            Assert.True(status == 422 && File.Exists(other), text);
            (status, text) = await Delete(h, "m-106");
            Assert.True(status == 200 && !File.Exists(film), text);
            Assert.True(Directory.Exists(Path.Combine(real, "Films")));
        }
        finally { Directory.Delete(elsewhere, true); }
    }

    /// <summary>A folder of the library stays a folder of the library, also when nothing is in it any more.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_library_folder_inside_another_one_stays(bool lookedAgain)
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        Film(h, "Kids/2061 (2019)/2061.mkv");
        var other = Film(h, "Salt Road (1978)/Salt.Road.mkv");
        await Scan(h);
        await Folder(h, Path.Combine(h.Movies, "Kids"));
        if (lookedAgain) await Scan(h);
        Assert.Single(await Files(h, "m-106"));
        var (status, text) = await Delete(h, "m-106");
        Assert.True(status is 200 or 422, text);
        Assert.True(Directory.Exists(Path.Combine(h.Movies, "Kids")), "The library folder Kids is gone from the disk.");
        Assert.True(File.Exists(other));
    }

    [Fact]
    public async Task One_title_in_two_folders_while_one_disk_is_out()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var second = Directory.CreateTempSubdirectory("movo-second-").FullName;
        var (disk, away) = (Path.Combine(second, "disk"), Path.Combine(second, "away"));
        try
        {
            var one = Film(h, "2061 (2019)/2061.mkv");
            var two = Put(Path.Combine(disk, "2061 (2019)", "2061.mkv"), 900);
            var other = Put(Path.Combine(disk, "Salt Road (1978)", "Salt.Road.mkv"), 900);
            // movo only believes that a disk was taken out when more than a handful of films is gone at once
            for (var n = 1; n <= 12; n++) Put(Path.Combine(disk, $"Our summer {n}", "film.mkv"), 900);
            await Folder(h, disk);
            await Scan(h);
            Assert.Equal(2, (await Files(h, "m-106")).Length);

            // Taken out: first the place stays behind empty, as it does with a mounted disk, then it is gone too
            Directory.Move(disk, away);
            Directory.CreateDirectory(disk);
            var (status, text) = await Delete(h, "m-127");
            Assert.True(status == 422, text);
            await h.Once<ScanLoop>();
            Directory.Delete(disk);
            (status, text) = await Delete(h, "m-106");
            Assert.True(status == 422 && text.Contains("1 of 2"), text);
            Assert.False(File.Exists(one));

            // Back again: everything on it is still there, and movo still knows it
            Directory.Move(away, disk);
            await Scan(h);
            Assert.True(File.Exists(two) && File.Exists(other));
            Assert.Equal(two, Assert.Single(await Files(h, "m-106")));
            Assert.Equal(other, Assert.Single(await Files(h, "m-127")));
        }
        finally { Directory.Delete(second, true); }
    }

    [Fact]
    public async Task Names_that_are_almost_the_same()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        Film(h, "Films/2061.mkv");
        string[] stay =
        [
            Film(h, "Films/2061 (2019) making of.txt", .01), Film(h, "Films/2061.Part.Two.srt", .01), Film(h, "Films/20611.srt", .01), Film(h, "Films/2061 notes.nfo", .01), Film(h, "Films/2061.jpg", .01),
            Film(h, "Films/Salt.Road.1978.mkv"), Film(h, "Films/Salt.Road.1978.hu.srt", .01), Film(h, "Films/my 2061.srt", .01),
        ];
        // The same letters written in two ways, which some disks keep apart
        var (one, two) = (Film(h, "Glass Orchard/Glass.Orchard.hu\u0301.srt", .01), Film(h, "Glass Orchard/Glass.Orchard.h\u00fa.srt", .01));
        await Scan(h);
        var (status, text) = await Delete(h, "m-106");
        Assert.True(status == 200, text);
        Assert.False(File.Exists(Path.Combine(h.Movies, "Films", "2061.mkv")));
        Assert.All(stay, f => Assert.True(File.Exists(f), f));
        Assert.True(File.Exists(one) && File.Exists(two));

        // On a disk that keeps large and small letters apart these are two films
        if (!OperatingSystem.IsLinux()) return;
        var (large, small) = (Film(h, "Low/2061.mkv"), Film(h, "low/2061.mkv"));
        await Scan(h);
        File.Delete(small);
        await Delete(h, "m-106");
        Assert.False(File.Exists(large));
    }

    /// <summary>Somebody presses Remove while a new copy of the same film is being filed. Whatever wins, the library and the disk say the same, and other films stay.</summary>
    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    [InlineData(11)]
    public async Task While_the_same_film_is_being_filed(int step)
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var other = Film(h, "Salt Road (1978)/Salt.Road.mkv");
        await Scan(h);
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        for (var i = 0; i < 25 && await h.State(id) != "ready"; i++)
        {
            var over = false;
            // As often as it can while movo works, each time with what is there at that moment
            var press = Task.Run(async () => { while (!Volatile.Read(ref over)) { await Delete(h, "m-101"); await Task.Delay(step); } });
            await h.Round();
            Volatile.Write(ref over, true);
            await press;
            h.Clock.Ahead += TimeSpan.FromSeconds(5);
        }

        await h.Round();
        var known = await h.Rows(db => Task.FromResult(db.Set<HeldRow>().Where(r => r.State == FileState.Held).Select(r => r.Path).ToList()));
        Assert.All(known, f => Assert.True(File.Exists(f), $"The library shows {f}, and it isn't on the disk."));
        Assert.True(File.Exists(other));
        Assert.All(Directory.EnumerateFiles(h.Movies, "*.mkv", SearchOption.AllDirectories), f => Assert.True(known.Contains(f), $"{f} is on the disk, and the library doesn't know it."));
        // What the download app shares is the app's
        Assert.NotEmpty(Directory.EnumerateFiles(h.Downloads, "*.mkv", SearchOption.AllDirectories));
    }
}
