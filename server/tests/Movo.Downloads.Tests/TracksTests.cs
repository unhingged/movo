using System.Diagnostics;
using Movo.Fakes;

namespace Movo.Downloads.Tests;

/// <summary>What movo reads about the subtitles inside a film: its index and a few lines, and whatever a broken or bad file says, it comes to an end.</summary>
public sealed class TracksTests : IDisposable
{
    readonly string folder = Directory.CreateTempSubdirectory("movo-tracks-").FullName;
    readonly Tracks tracks = new();
    public void Dispose() => Directory.Delete(folder, true);

    string Put(byte[] film)
    {
        var path = Path.Combine(folder, "film.mkv");
        File.WriteAllBytes(path, film);
        return path;
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void It_says_which_there_are_and_when_each_line_begins(bool packed)
    {
        var (en, hu) = (FakeWords.Lines("en", 4), FakeWords.Lines("hu", 4));
        var path = Put(FakeWords.Film(100, ["eng", "hun"], [new("eng", en, Packed: packed), new("hun", hu, Sounds: true), new("ger", hu, Pictures: true), new("eng", [.. en.Take(3)], Forced: true), new(null, en)], speed: 23.976));
        var facts = tracks.Read(path)!;
        Assert.Equal((100, 23.976), (Math.Round(facts.Minutes!.Value, 3), Math.Round(facts.Speed!.Value, 3)));
        Assert.Equal(["English", "Hungarian"], facts.Sound);
        Assert.Equal([("English", false, false, true), ("Hungarian", false, true, true), ("German", false, false, false), ("English", true, false, true), (null, false, false, true)], facts.Subtitles.Select(t => (t.Language, t.Forced, t.Sounds, t.Words)));
        var lines = tracks.Lines(path, facts.Subtitles[0].Number, 5);
        Assert.Equal(en.Select(l => (l.At, l.Long)), lines.Select(l => (Math.Round(l.At, 3), Math.Round(l.Long, 3))));
        var said = lines.Index().Where(l => l.Item.Text is not null).ToList();
        Assert.Equal(5, said.Count);
        Assert.All(said, l => Assert.Equal(en[l.Index].Text, l.Item.Text));
        // Pictures have times and no words
        lines = tracks.Lines(path, facts.Subtitles[2].Number, 5);
        Assert.Equal(hu.Count, lines.Count);
        Assert.All(lines, l => Assert.Null(l.Text));
        Assert.Empty(tracks.Lines(path, 99, 5));
    }

    [Fact]
    public void A_file_it_cant_look_into_gives_nothing()
    {
        Assert.Null(tracks.Read(Path.Combine(folder, "nowhere.mkv")));
        Assert.Null(tracks.Read(Put([])));
        Assert.Null(tracks.Read(Put(new byte[100_000])));
        Assert.Empty(tracks.Lines(Put(new byte[100_000]), 1, 5));
    }

    /// <summary>Films come from strangers. Whatever a file says about itself, movo is done with it soon.</summary>
    [Fact]
    public async Task Broken_files_and_files_made_to_harm_come_to_an_end()
    {
        var film = FakeWords.Film(20, ["eng"], [new("eng", FakeWords.Lines("en", 4, 20)), new("hun", FakeWords.Lines("hu", 4, 20), Packed: true)]);
        var watch = Stopwatch.StartNew();
        await Task.Run(() =>
        {
            for (var cut = 0; cut < film.Length; cut += film.Length / 60) Look(film[..cut]);
            var random = new Random(7);
            for (var i = 0; i < 400; i++)
            {
                var broken = film.ToArray();
                // In the head and in the index, where the sizes and places are
                for (var n = 0; n < 6; n++) broken[random.Next(2) == 0 ? random.Next(500) : broken.Length - 1 - random.Next(8000)] = (byte)random.Next(256);
                Look(broken);
            }

            // Its index says that the list of tracks lies in front of the index, again and again
            static byte[] N(uint n) => [.. BitConverter.GetBytes(n).Reverse().SkipWhile(b => b == 0)];
            static byte[] E(uint id, params byte[][] inside) { var body = inside.SelectMany(i => i).ToArray(); return [.. N(id), 0x10, .. BitConverter.GetBytes(body.Length).Reverse().Skip(1), .. body]; }
            Look([.. E(0x1A45DFA3, E(0x4282, "matroska"u8.ToArray())), .. E(0x18538067, E(0x114D9B74, E(0x4DBB, E(0x53AB, N(0x1654AE6B)), E(0x53AC, [0]))), E(0x1F43B675, E(0xE7, [0])))]);
        }).WaitAsync(TimeSpan.FromSeconds(40));
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(40));

        void Look(byte[] bytes)
        {
            var path = Put(bytes);
            if (tracks.Read(path) is { } facts) foreach (var t in facts.Subtitles.Take(3)) tracks.Lines(path, t.Number, 5);
        }
    }
}
