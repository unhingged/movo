using static Movo.Play.Tests.Scenes;

namespace Movo.Play.Tests;

/// <summary>Which twenty seconds of a film stand at the top of Home. Only numbers, no ffmpeg.</summary>
public sealed class MomentTests
{
    [Fact]
    public void It_begins_right_at_a_new_scene_and_ends_before_the_next_one_begins()
    {
        // Scenes from 0, 3, 9, 14, 19 and 22.7 seconds on
        var all = Pictures(Speed, new("scene", 3, 1), new("scene", 6, 2), new("scene", 5, 3), new("scene", 5, 4), new("scene", 3.75, 5), new("scene", 6, 6));
        var best = Moments.Best(all, Speed)!;
        Assert.Equal((true, 3 * Speed), (best.AtCut, best.First));
        // 0.25 seconds of the last scene would only be a flicker at the end
        Assert.Equal((int)(22.75 * Speed), best.First + best.Count);
        Assert.True(best.Kinds >= 3 && best.Good, $"{best}");
    }

    [Fact]
    public void Nothing_jumps_in_the_first_half_second()
    {
        // The best place by its pictures begins with a scene of a third of a second
        var all = Pictures(Speed, [new("scene", 2, 1), new("scene", 4 / 12d, 2), .. Many(3, 6, 4.5)]);
        var best = Moments.Best(all, Speed)!;
        Assert.NotEqual(2 * Speed, best.First);
        Assert.DoesNotContain(Moments.CutsIn(Moments.Moves(all)), c => c > best.First && c < best.First + Speed / 2);
    }

    [Fact]
    public void Where_hardly_anything_changes_is_worse_than_where_something_happens()
    {
        var (still, lively) = (Pictures(Speed, new("scene", 1, 1), new("still", 28, 2)), Pictures(Speed, [new("scene", 1, 1), .. Many(2, 6, 4.5)]));
        var (dull, good) = (Moments.Best(still, Speed)!, Moments.Best(lively, Speed)!);
        Assert.False(dull.Good, $"{dull}");
        Assert.True(good.Good && good.Worth > dull.Worth + 0.5, $"{good} and {dull}");

        // One picture every ten seconds: the same field for a minute, then a minute of other places
        byte[] Shot(int n) => Picture(new("scene", 10, n), 0);
        var places = Moments.Places([.. Enumerable.Repeat(Shot(1), 7), .. Enumerable.Range(2, 6).Select(Shot)]);
        Assert.InRange(places[0], 6, 10);
    }

    [Theory]
    [InlineData("black")]
    [InlineData("words")]
    [InlineData("dark")]
    public void What_shows_nothing_is_never_taken(string kind)
    {
        Assert.Null(Moments.Best(Pictures(Speed, new Scene(kind, 28)), Speed));
        // Eight seconds of it, and then the film: it begins after that
        var best = Moments.Best(Pictures(Speed, [new(kind, 8), .. Many(1, 5, 4.2)]), Speed)!;
        Assert.True(best.First >= 8 * Speed, $"{best}");
    }

    [Fact]
    public void Too_little_is_no_piece()
    {
        Assert.Null(Moments.Best([], Speed));
        Assert.Null(Moments.Best(Pictures(Speed, Many(1, 4, 4)), Speed));
        Assert.Empty(Moments.Places([]));
    }

    [Fact]
    public void Somebody_who_runs_past_is_no_new_scene()
    {
        // Everything changes all the time, so no single change is a cut
        var chance = new Random(3);
        List<byte[]> wild = [.. Enumerable.Range(0, 40).Select(_ => { var p = new byte[Moments.Size]; chance.NextBytes(p); return p; })];
        Assert.Empty(Moments.CutsIn(Moments.Moves(wild)));
    }

    [Fact]
    public void What_came_out_is_looked_at_once_more()
    {
        var all = Pictures(Speed, [new("scene", 3, 1), .. Many(2, 5, 4)]);
        var (before, first) = (all[3 * Speed - 1], all[3 * Speed]);
        bool Right(int from, int count = 20 * Speed) => Moments.Right(all.GetRange(from, Math.Min(count, all.Count - from)), Speed, before, first, Inside.All);
        Assert.True(Right(3 * Speed));
        Assert.True(Right(3 * Speed + 1));
        // The last picture of the scene before is still in it, it is much too short, or it is black
        Assert.False(Right(3 * Speed - 1));
        Assert.False(Right(3 * Speed, 15 * Speed));
        Assert.False(Moments.Right(Pictures(Speed, new Scene("black", 20)), Speed, null, first, Inside.All));
    }

    [Fact]
    public void How_long_somebody_waits_on_a_slow_line()
    {
        // 250 kB a second, on a line that brings exactly that: only the first part has to be there
        var even = Enumerable.Range(0, 20).Select(i => ((i + 1) * 250_000L, (double)i)).ToList();
        Assert.Equal(1, Moments.Wait(even, 2_000_000), 3);
        Assert.Equal(0.25, Moments.Wait(even, 8_000_000), 3);
        // One wild second of 1 MB in the middle comes three seconds late
        Assert.Equal(4, Moments.Wait(even.Select((p, i) => i < 10 ? p : (p.Item1 + 750_000, p.Item2)), 2_000_000), 3);
        Assert.Equal(0, Moments.Wait([], 2_000_000));
    }
}
