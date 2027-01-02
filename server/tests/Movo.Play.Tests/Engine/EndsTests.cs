using System.Diagnostics;

namespace Movo.Play.Tests;

/// <summary>No ffmpeg stays behind, whatever happens.</summary>
[Collection(Clips.Name)]
public sealed class EndsTests(Clips clips)
{
    /// <summary>Long enough that ffmpeg isn't through before the test looks. Made from the short one without making pictures anew.</summary>
    string Long()
    {
        var path = clips.In("long.mkv");
        if (!File.Exists(path)) Clips.Make("-stream_loop", "40", "-i", clips.Mp4, "-map", "0:v", "-map", "0:a", "-c", "copy", path);
        return path;
    }

    /// <summary>Those that have this film open or get one from here, seen from outside of movo.</summary>
    static int Left(string path) => Process.GetProcessesByName("ffmpeg").Count(p =>
    {
        using (p) return Clips.Run("ps", ["-o", "ppid=,command=", "-p", $"{p.Id}"], out var said).Code == 0
            && (said.Contains(path, StringComparison.Ordinal) || said.TrimStart().StartsWith($"{Environment.ProcessId} ", StringComparison.Ordinal) && said.Contains("pipe:0", StringComparison.Ordinal));
    });

    [Fact]
    public async Task When_the_film_ends()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Long(), Projector.AppleTv with { Containers = [] });
        await movo.Bytes(film, "picture-0.m4s");
        Assert.True(Left(Long()) > 0);
        await movo.Engine.End("one");
        Assert.Equal((0, 0), (movo.Programs.Running, Left(Long())));
        Assert.Empty(Directory.GetFileSystemEntries(movo.Shelf.Folder));
        Assert.Equal(0, movo.Shelf.Size);
    }

    [Fact]
    public async Task When_nobody_asks_for_a_minute_and_it_goes_on_afterwards()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Long(), Projector.Chrome, most: 900);
        await movo.Bytes(film, "picture-0.m4s");
        Assert.Equal(1, movo.Engine.Converting);
        movo.Clock.Pass(TimeSpan.FromSeconds(50));
        await movo.Sweep();
        Assert.True(movo.Programs.Running > 0);
        movo.Clock.Pass(TimeSpan.FromSeconds(11));
        await movo.Sweep();
        Assert.Equal((0, 0), (movo.Programs.Running, Left(Long())));
        Assert.Equal(0, movo.Engine.Converting);
        Assert.NotEmpty(await movo.Bytes(film, "picture-60.m4s"));
    }

    [Fact]
    public async Task When_the_player_goes_away_in_the_middle_of_an_answer()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Long(), Projector.Chrome, most: 900);
        using var gone = new CancellationTokenSource(TimeSpan.FromMilliseconds(30));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => movo.Client.GetByteArrayAsync(Projector.Beside(film.Url, "picture-100.m4s"), gone.Token));
        movo.Clock.Pass(TimeSpan.FromSeconds(61));
        await movo.Sweep();
        Assert.Equal((0, 0), (movo.Programs.Running, Left(Long())));
    }

    [Fact]
    public async Task It_waits_when_enough_is_ready()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Long(), Projector.Chrome);
        await movo.Bytes(film, "picture-0.m4s");
        int Ready() => Directory.GetFiles(movo.Shelf.Folder, "picture-*.m4s", SearchOption.AllDirectories).Length;
        await Projector.Until(() => Ready() >= 10, "It waits too early");
        for (var before = 0; before != Ready(); await Task.Delay(1500)) before = Ready();
        // About 36 seconds, in parts of two
        Assert.InRange(Ready(), 10, 21);
    }

    [Fact]
    public async Task When_movo_stops()
    {
        await using (var movo = await Projector.Open())
        {
            await movo.Bytes(await movo.Start(Long(), Projector.Chrome), "picture-0.m4s");
            await movo.Bytes(await movo.Start(Long(), Projector.Chrome, most: 900, id: "two"), "picture-0.m4s");
            Assert.True(Left(Long()) > 1);
        }

        Assert.Equal(0, Left(Long()));
    }

    [Fact]
    public async Task Jumping_around_leaves_only_one()
    {
        await using var movo = await Projector.Open();
        var film = await movo.Start(Long(), Projector.Chrome);
        foreach (var n in new[] { 100, 20, 150, 3, 90 })
        {
            using var short_ = new CancellationTokenSource(TimeSpan.FromMilliseconds(15));
            try { await movo.Client.GetByteArrayAsync(Projector.Beside(film.Url, $"picture-{n}.m4s"), short_.Token); }
            catch (OperationCanceledException) { }
        }

        Assert.NotEmpty(await movo.Bytes(film, "picture-60.m4s"));
        // One for the picture and one for the sound that was prepared
        await Projector.Until(() => movo.Programs.Running <= 2, "Too many are at work");
    }
}
