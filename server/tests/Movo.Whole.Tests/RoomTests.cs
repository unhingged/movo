using System.Text.Json;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Tries to make "Make room" delete something that wasn't on the list, or that changed since somebody looked at it.</summary>
public sealed class RoomTests
{
    static string Film(Whole h, string name, double mb = 900, DateTime? at = null)
    {
        var path = Path.Combine(h.Movies, name);
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using (var f = File.Create(path)) f.SetLength((long)(mb * 1_000_000));
        File.SetLastWriteTimeUtc(path, at ?? new DateTime(2025, 1, 2, 3, 4, 5, DateTimeKind.Utc));
        return path;
    }

    static async Task Scan(Whole h)
    {
        await h.Nora.Send("POST", "/api/library/scan").Json();
        await h.Once<ScanLoop>();
    }

    static async Task<Dictionary<string, JsonElement>> Look(Whole h) =>
        (await h.Nora.Send("GET", "/api/files/room").Json()).GetProperty("titles").EnumerateArray().ToDictionary(t => t.GetProperty("title").Text("id")!);

    static async Task<(string[] Gone, string Kept)> Take(Whole h, params (string Id, string Seen)[] picks)
    {
        var done = await h.Nora.Send("POST", "/api/files/room", new { titles = picks.Select(p => new { titleId = p.Id, seen = p.Seen }) }).Json();
        return ([.. done.GetProperty("gone").EnumerateArray().Select(g => g.GetString()!)], done.GetProperty("kept").ToString());
    }

    [Fact]
    public async Task Only_what_was_on_the_list_and_is_still_the_same_goes()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var film = Film(h, "2061 (2019)/2061.mkv");
        var other = Film(h, "Salt Road (1978)/Salt.Road.mkv", 1200);
        await Scan(h);
        var list = await Look(h);
        var (mine, theirs) = (list["m-106"].Text("seen")!, list.Values.First(t => t.GetProperty("title").Text("id") != "m-106"));
        var otherId = theirs.GetProperty("title").Text("id")!;

        // A made-up mark, an empty one, and the mark of another title
        foreach (var seen in new[] { "x", "", theirs.Text("seen")! })
        {
            var (none, why) = await Take(h, ("m-106", seen));
            Assert.True(none.Length == 0 && File.Exists(film), why);
        }

        // Another file of the same size in its place, before movo has read it and after
        File.Delete(film);
        Film(h, "2061 (2019)/2061.mkv", 900, DateTime.UtcNow);
        var (gone, kept) = await Take(h, ("m-106", mine));
        Assert.True(gone.Length == 0 && File.Exists(film), kept);
        await Scan(h);
        (gone, kept) = await Take(h, ("m-106", mine));
        Assert.True(gone.Length == 0 && File.Exists(film), kept);

        // One of two changed: the other goes, and the answer says which stayed and why
        (gone, kept) = await Take(h, ("m-106", mine), (otherId, theirs.Text("seen")!));
        Assert.True(gone.Length == 1 && File.Exists(film) && !File.Exists(other) && kept.Contains("2061"), kept);

        (gone, kept) = await Take(h, ("m-106", (await Look(h))["m-106"].Text("seen")!));
        Assert.True(gone.Length == 1 && !File.Exists(film), kept);
        Assert.True(Directory.Exists(h.Movies));
    }

    /// <summary>The list says when each title was added. A file that was written again since then isn't what somebody saw, also when a program kept its place and its size.</summary>
    [Fact]
    public async Task A_file_that_was_written_again_in_its_place_stays()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var film = Film(h, "2061 (2019)/2061.mkv");
        await Scan(h);
        var seen = (await Look(h))["m-106"].Text("seen")!;
        Film(h, "2061 (2019)/2061.mkv", 900, DateTime.UtcNow);
        await Scan(h);
        var (gone, kept) = await Take(h, ("m-106", seen));
        Assert.True(gone.Length == 0 && File.Exists(film), kept);
    }

    /// <summary>The list is what movo remembers. When the disk isn't that any more, nothing goes, and movo looks again by itself, so the next list is right.</summary>
    [Theory, InlineData("other size"), InlineData("gone")]
    public async Task What_changed_before_the_list_was_opened_stays_too(string way)
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var film = Film(h, "2061 (2019)/2061.mkv");
        await Scan(h);
        if (way == "gone") Directory.Delete(Path.GetDirectoryName(film)!, true);
        else Film(h, "2061 (2019)/2061.mkv", 1700);
        var line = (await Look(h))["m-106"];
        if (way == "gone") Assert.Equal("movo can't find its files right now", line.Text("why"));
        var (gone, kept) = await Take(h, ("m-106", line.Text("seen")!));
        Assert.Empty(gone);
        Assert.Contains(way == "gone" ? "can't find its files" : "It changed since you opened this list", kept.Replace("\\u0027", "'"), StringComparison.Ordinal);
        await h.Once<ScanLoop>();
        if (way == "gone") { Assert.False((await Look(h)).ContainsKey("m-106")); return; }
        Assert.True(File.Exists(film));
        (gone, kept) = await Take(h, ("m-106", (await Look(h))["m-106"].Text("seen")!));
        Assert.True(gone.Length == 1 && !File.Exists(film), kept);
    }

    /// <summary>A folder in the library that leads to another place. movo remembers where the films really are, and never deletes through the link.</summary>
    [Fact]
    public async Task What_a_link_leads_to_counts_where_it_really_is()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var there = Path.Combine(h.Movies, "..", "elsewhere");
        Directory.CreateDirectory(Path.Combine(there, "2061 (2019)"));
        var film = Film(h, "../elsewhere/2061 (2019)/2061.mkv");
        Directory.CreateSymbolicLink(Path.Combine(h.Movies, "More"), Path.GetFullPath(there));
        await Scan(h);
        var row = await h.Rows(db => Task.FromResult(db.Set<HeldRow>().Single(r => r.TitleId == "m-106")));
        Assert.EndsWith("/elsewhere/2061 (2019)/2061.mkv", row.Lies!.Replace('\\', '/'), StringComparison.Ordinal);
        Assert.Contains("/More/2061 (2019)", row.Path.Replace('\\', '/'), StringComparison.Ordinal);
        Assert.Equal(900_000_000, (await h.Nora.Send("GET", "/api/files/storage").Json()).GetProperty("size").GetInt64());
        foreach (var (which, many) in new[] { ("", 1), ("?kind=movie", 1), ("?kind=series", 0) }) Assert.Equal(many, (await h.Nora.Send("GET", "/api/files/titles" + which).Json()).GetProperty("total").GetInt32());
        var (gone, kept) = await Take(h, ("m-106", (await Look(h))["m-106"].Text("seen")!));
        Assert.True(gone.Length == 0 && File.Exists(film) && kept.Contains("through a link"), kept);
    }

    [Fact]
    public async Task Two_people_press_at_the_same_moment()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var film = Film(h, "2061 (2019)/2061.mkv");
        await Scan(h);
        var seen = (await Look(h))["m-106"].Text("seen")!;
        var all = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Take(h, ("m-106", seen), ("m-106", seen))));
        Assert.False(File.Exists(film));
        Assert.Equal(1, all.Sum(a => a.Gone.Length));
    }

    [Fact]
    public async Task What_a_download_app_shares_stays_with_the_app()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        var shared = Directory.GetFiles(h.Downloads, "*.mkv", SearchOption.AllDirectories);
        Assert.NotEmpty(shared);
        var line = (await Look(h))["m-101"];
        Assert.Equal(0, line.GetProperty("frees").GetInt64());
        Assert.NotNull(line.Text("why"));

        var (gone, kept) = await Take(h, ("m-101", line.Text("seen")!));
        Assert.True(gone.Length == 1, kept);
        Assert.All(shared, f => Assert.True(File.Exists(f)));
        Assert.Single(h.Torrents.All);
    }

    [Fact]
    public async Task While_the_same_film_is_being_filed()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        for (var i = 0; i < 25 && await h.State(id) != "ready"; i++)
        {
            var over = false;
            var press = Task.Run(async () =>
            {
                while (!Volatile.Read(ref over))
                {
                    if ((await Look(h)).GetValueOrDefault("m-101") is { ValueKind: JsonValueKind.Object } line) await Take(h, ("m-101", line.Text("seen")!));
                    await Task.Delay(3);
                }
            });
            await h.Round();
            Volatile.Write(ref over, true);
            await press;
            h.Clock.Ahead += TimeSpan.FromSeconds(5);
        }

        await h.Round();
        var known = await h.Rows(db => Task.FromResult(db.Set<HeldRow>().Where(r => r.State == FileState.Held).Select(r => r.Path).ToList()));
        Assert.All(known, f => Assert.True(File.Exists(f), $"The library shows {f}, and it isn't on the disk."));
        Assert.All(Directory.EnumerateFiles(h.Movies, "*.mkv", SearchOption.AllDirectories), f => Assert.True(known.Contains(f), $"{f} is on the disk, and the library doesn't know it."));
        Assert.NotEmpty(Directory.EnumerateFiles(h.Downloads, "*.mkv", SearchOption.AllDirectories));
    }
}
