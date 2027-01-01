using System.Net;
using System.Net.Sockets;
using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>A film comes from a stranger, and its address goes to players that can't sign in.</summary>
[Collection(Clips.Name)]
public sealed class SafetyTests(Clips clips)
{
    [Fact]
    public async Task A_playlist_in_disguise_makes_movo_go_nowhere()
    {
        using var door = new TcpListener(IPAddress.Loopback, 0);
        door.Start();
        var knocked = 0;
        _ = Task.Run(async () => { try { while (true) { using var _ = await door.AcceptTcpClientAsync(); Interlocked.Increment(ref knocked); } } catch (Exception e) when (e is SocketException or ObjectDisposedException) { } });
        var address = $"http://127.0.0.1:{((IPEndPoint)door.LocalEndpoint).Port}/film.ts";
        Clips.Make("-i", clips.Mp4, "-map", "0:v", "-map", "0:a", "-c", "copy", clips.In("real.ts"));
        var pad = "#" + new string('x', 4000) + "\n";
        string[] traps =
        [
            $"#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\n{address}\n#EXT-X-ENDLIST\n{pad}",
            $"ffconcat version 1.0\nfile '{address}'\n{pad}",
            $"ffconcat version 1.0\nfile '{clips.Film}'\n{pad}",
            // Another file on the same computer, which nobody here may see
            $"#EXTM3U\n#EXT-X-TARGETDURATION:24\n#EXTINF:24,\n{clips.In("real.ts")}\n#EXT-X-ENDLIST\n{pad}",
            $"[InternetShortcut]\nURL={address}\n{pad}",
        ];
        // It is a real trap: ffprobe goes there when it is allowed to
        await File.WriteAllTextAsync(clips.In("trap.m3u8"), traps[0]);
        Clips.Run("ffprobe", ["-v", "quiet", "-protocol_whitelist", "file,http,tcp", clips.In("trap.m3u8")], out _);
        await Projector.Until(() => knocked > 0, "The trap doesn't work, so this test would prove nothing");
        knocked = 0;

        await using var movo = await Projector.Open();
        foreach (var (trap, i) in traps.Select((t, i) => (t, i)))
            foreach (var end in new[] { "mkv", "mp4", "m3u8" })
            {
                var path = clips.In($"trap{i}.{end}");
                await File.WriteAllTextAsync(path, trap);
                Assert.Null(await movo.Engine.Look(path));
                await Assert.ThrowsAsync<Problem>(() => movo.Start(path, Projector.Chrome));
                Assert.False(await movo.Strips.Make(path, default));
                // Also when somebody forgets to look at the first bytes: the kind is said, and only files may be opened
                foreach (var form in new[] { "matroska", "mov", "mpegts", "concat" }) Assert.DoesNotContain("codec_name", await movo.Programs.Ffprobe(path, form, ["-show_streams"], TimeSpan.FromSeconds(10), default) ?? "", StringComparison.Ordinal);
                await movo.Programs.Ffprobe(path, "hls", ["-show_streams"], TimeSpan.FromSeconds(10), default);
            }

        await Task.Delay(300);
        Assert.Equal(0, knocked);
    }

    [Theory]
    [InlineData("-i.mkv")]
    [InlineData("-f lavfi -i testsrc.mkv")]
    [InlineData("a; touch hit; b.mkv")]
    [InlineData("$(touch hit) `touch hit` \"' %d.mkv")]
    [InlineData("http:somewhere.mkv")]
    [InlineData("concat:a|b.mkv")]
    public async Task No_name_of_a_file_is_an_order(string name)
    {
        var folder = Directory.CreateDirectory(clips.In("names")).FullName;
        var path = Path.Combine(folder, name);
        File.Copy(clips.Film, path, true);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome);
        Assert.NotEmpty(await movo.Bytes(film, "picture-1.m4s"));
        Assert.NotEmpty(await movo.Bytes(film, "in-2-1.m4s"));
        Assert.True(await movo.Strips.Make(path, default));
        Assert.False(File.Exists("hit") || File.Exists(Path.Combine(folder, "hit")));
    }

    /// <summary>movo always has the whole path. Should that ever change, this still holds.</summary>
    [Theory]
    [InlineData("-version.mkv")]
    [InlineData("concat:film.mkv")]
    public async Task Even_a_name_that_begins_like_an_order_is_only_a_name(string name)
    {
        File.Copy(clips.Film, name, true);
        try
        {
            await using var movo = await Projector.Open();
            Assert.Contains("h264", await movo.Programs.Ffprobe(name, "matroska", ["-show_streams"], TimeSpan.FromSeconds(20), default) ?? "", StringComparison.Ordinal);
        }
        finally { File.Delete(name); }
    }

    [Fact]
    public async Task The_address_ends_also_in_the_middle_of_an_answer()
    {
        var path = clips.In("large.mp4");
        Clips.Make("-stream_loop", "30", "-i", clips.Mp4, "-map", "0:v", "-map", "0:a", "-c", "copy", path);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome);
        using var answer = await movo.Client.GetAsync(film.Url, HttpCompletionOption.ResponseHeadersRead);
        await using var stream = await answer.Content.ReadAsStreamAsync();
        var some = new byte[1000];
        await stream.ReadExactlyAsync(some);
        await movo.Engine.End("one");
        await Assert.ThrowsAnyAsync<Exception>(async () => { while (await stream.ReadAsync(some) > 0) { } });
    }

    [Fact]
    public async Task Only_the_address_with_the_token_plays_and_only_this_film()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Film, Projector.Chrome);
        var other = await movo.Start(clips.Mp4, Projector.Chrome, id: "two");
        Assert.Matches("^/api/play/s/[0-9a-f]{64}/film.m3u8$", film.Url);
        Assert.NotEqual(film.Url.Split('/')[4], other.Url.Split('/')[4]);
        async Task<HttpStatusCode> Ask(string url) => (await movo.Client.GetAsync(url)).StatusCode;
        Assert.Equal(HttpStatusCode.OK, await Ask(film.Url));
        Assert.Equal(HttpStatusCode.NotFound, await Ask($"/api/play/s/{new string('0', 64)}/film.m3u8"));
        Assert.Equal(HttpStatusCode.NotFound, await Ask("/api/play/s/one/film.m3u8"));
        foreach (var name in new[] { "film.mkv", "../film.mkv", "..%2f..%2fmovo.db", "picture-99.m4s", "picture--1.m4s", "in-9.m3u8", "in-2-0.m4s.new", "words/by-0000000000.vtt", "words/in-4.vtt", "words/..%2fwords.srt", "%2fetc%2fpasswd", "" })
            Assert.Equal((name, HttpStatusCode.NotFound), (name, await Ask(Projector.Beside(film.Url, name))));
        Assert.Equal(HttpStatusCode.NotFound, await Ask(Projector.Beside(other.Url, "film.mkv")));
    }

    [Fact]
    public async Task The_address_ends_with_the_film_and_after_a_day()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(clips.Mp4, Projector.Chrome);
        await movo.Engine.End("one");
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(film.Url)).StatusCode);
        Assert.False(movo.Engine.Touch("one"));
        Assert.Equal("late", (await Assert.ThrowsAsync<Problem>(() => movo.Engine.Change("one", new(0)))).Code);

        film = await movo.Start(clips.Mp4, Projector.Chrome);
        movo.Clock.Pass(TimeSpan.FromHours(23));
        await movo.Sweep();
        Assert.True(movo.Engine.Touch("one"));
        movo.Clock.Pass(TimeSpan.FromHours(23));
        await movo.Sweep();
        Assert.Equal(HttpStatusCode.OK, (await movo.Client.GetAsync(film.Url)).StatusCode);
        movo.Clock.Pass(TimeSpan.FromHours(24.1));
        await movo.Sweep();
        Assert.Equal(HttpStatusCode.NotFound, (await movo.Client.GetAsync(film.Url)).StatusCode);
    }

    [Fact]
    public async Task Neither_the_token_nor_the_name_of_the_film_gets_into_the_log()
    {
        var path = clips.In("Something private.mkv");
        File.Copy(clips.Film, path, true);
        await using var movo = await Projector.Open();
        var film = await movo.Start(path, Projector.Chrome);
        await movo.Bytes(film, "picture-0.m4s");
        // The film breaks while somebody watches: all of these go wrong
        await File.WriteAllBytesAsync(path, new byte[100_000]);
        foreach (var name in new[] { "picture-4.m4s", "in-1-4.m4s", "in-2.mp4", "words/in-3.vtt", "film.m3u8", "nothing" }) (await movo.Client.GetAsync(Projector.Beside(film.Url, name))).Dispose();
        var small = await movo.Engine.Change("one", new(0, Most: 600));
        (await movo.Client.GetAsync(small.Url)).Dispose();
        File.Delete(path);
        (await movo.Client.GetAsync(Projector.Beside(small.Url, "picture-2.m4s"))).Dispose();
        Assert.Contains("couldn't be sent", movo.Log.All, StringComparison.Ordinal);
        foreach (var secret in new[] { film.Url.Split('/')[4], small.Url.Split('/')[4], "Something private" }) Assert.DoesNotContain(secret, movo.Log.All, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Only_so_many_films_are_converted_at_once()
    {
        await using var movo = await Projector.Open();
        movo.Limits.Chosen = 1;
        var film = await movo.Start(clips.Film, Projector.Chrome, most: 900);
        await movo.Bytes(film, "picture-0.m4s");
        var problem = await Assert.ThrowsAsync<Problem>(() => movo.Start(clips.Film, Projector.Chrome, most: 900, id: "two"));
        Assert.Equal("busy", problem.Code);
        // What needs no conversion always plays, and may not become one now
        await movo.Start(clips.Film, Projector.Chrome, id: "two");
        Assert.Equal("busy", (await Assert.ThrowsAsync<Problem>(() => movo.Engine.Change("two", new(0, Most: 900)))).Code);
        Assert.NotEmpty(await movo.Bytes(await movo.Engine.Change("two", new(0)), "picture-0.m4s"));

        // Nobody has heard from the first one for a while. Its place is free, and it has to wait when it comes back
        movo.Clock.Pass(TimeSpan.FromMinutes(3));
        await movo.Sweep();
        await movo.Engine.Change("two", new(0, Most: 900));
        using var answer = await movo.Client.GetAsync(Projector.Beside(film.Url, "picture-4.m4s"));
        Assert.Equal((HttpStatusCode.ServiceUnavailable, "5"), (answer.StatusCode, answer.Headers.RetryAfter?.ToString()));
        await movo.Engine.End("two");
        Assert.NotEmpty(await movo.Bytes(film, "picture-4.m4s"));

        // Another number counts at once
        movo.Limits.Chosen = 2;
        await movo.Start(clips.Film, Projector.Chrome, most: 900, id: "three");
        // None at all: what plays as it is still plays
        movo.Limits.Chosen = 0;
        Assert.Contains("Whoever runs movo can allow it", (await Assert.ThrowsAsync<Problem>(() => movo.Start(clips.Film, Projector.Chrome, most: 900, id: "four"))).Message, StringComparison.Ordinal);
        await movo.Start(clips.Film, Projector.Chrome, id: "four");
    }

    [Fact]
    public async Task A_graphics_card_that_works_allows_more()
    {
        await using var movo = await Projector.Open();
        var first = movo.Limits.AtOnce;
        await movo.Start(clips.Film, Projector.Chrome, most: 900);
        Assert.Equal(movo.Log.All.Contains("converted by the processor", StringComparison.Ordinal) ? first : 4, movo.Limits.AtOnce);
    }

    [Fact]
    public async Task The_folder_never_gets_larger_than_it_may_and_old_parts_are_made_again()
    {
        await using var movo = await Projector.Open("--Play:Room", "600000");
        var film = await movo.Start(clips.Film, Projector.Chrome);
        for (var n = 0; n < 5; n++) Assert.NotEmpty(await movo.Bytes(film, $"picture-{n}.m4s"));
        // One of them may have to go right after it was found here
        await Projector.Until(() => new DirectoryInfo(movo.Shelf.Folder).EnumerateFiles("*.m4s", SearchOption.AllDirectories).Sum(f => f.Exists ? f.Length : 0) <= 1_500_000, "The folder is too large");
        Assert.NotEmpty(await movo.Bytes(film, "picture-0.m4s"));
        Assert.NotEmpty(await movo.Bytes(film, "picture-3.m4s"));
    }

    [Fact]
    public async Task The_folder_is_empty_when_movo_starts()
    {
        var folder = Directory.CreateDirectory(clips.In("left")).FullName;
        Directory.CreateDirectory(Path.Combine(folder, "movo-parts", "old"));
        await File.WriteAllTextAsync(Path.Combine(folder, "movo-parts", "old", "picture-0.m4s"), "left over");
        await File.WriteAllTextAsync(Path.Combine(folder, "Something else.txt"), "not movo's");
        await using var movo = await Projector.Open("--Play:Folder", folder);
        await movo.Start(clips.Mp4, Projector.Chrome);
        Assert.Empty(Directory.GetFileSystemEntries(Path.Combine(folder, "movo-parts")));
        // Only its own folder. What else is there isn't movo's
        Assert.True(File.Exists(Path.Combine(folder, "Something else.txt")));
    }
}
