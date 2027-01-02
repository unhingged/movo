namespace Movo.Play.Tests;

/// <summary>Whoever reads films without anybody waiting for it lets a player go first, and still gets done.</summary>
public sealed class HurryTests
{
    readonly Later clock = new();

    [Fact]
    public async Task Work_is_broken_off_for_a_player_and_done_afterwards()
    {
        var hurry = new Hurry(clock);
        var (begun, first) = (0, new TaskCompletionSource());
        var work = hurry.Calmly(async stop =>
        {
            if (Interlocked.Increment(ref begun) > 1) return "done";
            first.SetResult();
            await Task.Delay(Timeout.Infinite, stop);
            return "never";
        }, default);
        await first.Task.WaitAsync(TimeSpan.FromSeconds(30));

        var (one, two) = (hurry.Wait("a"), hurry.Wait("b"));
        one.Dispose();
        one.Dispose();
        clock.Pass(TimeSpan.FromSeconds(5));
        await Task.Delay(300);
        Assert.Equal(1, begun);

        // A moment longer than the last one waited, because a player asks for one part after the other
        two.Dispose();
        await Task.Delay(300);
        Assert.Equal(1, begun);
        clock.Pass(TimeSpan.FromSeconds(3));
        Assert.Equal("done", await work.WaitAsync(TimeSpan.FromSeconds(30)));
    }

    /// <summary>Whoever puts films into the library asks this before every piece of one.</summary>
    [Fact]
    public void Somebody_waits_for_any_film()
    {
        var hurry = new Hurry(clock);
        Assert.False(hurry.Busy(null));
        var one = hurry.Wait("a");
        Assert.True(hurry.Busy(null));
        one.Dispose();
        Assert.True(hurry.Busy(null));
        clock.Pass(TimeSpan.FromSeconds(3));
        Assert.False(hurry.Busy(null));
    }

    /// <summary>A slow computer that makes a film anew keeps its player waiting for every part.</summary>
    [Fact]
    public async Task Nobody_is_held_up_for_ever()
    {
        var hurry = new Hurry(clock);
        using var waits = hurry.Wait("a");
        var work = hurry.Calmly(stop => Task.FromResult(stop.IsCancellationRequested ? "broken off" : "done"), default);
        await Task.Delay(300);
        Assert.False(work.IsCompleted);
        clock.Pass(TimeSpan.FromSeconds(16));
        Assert.Equal("done", await work.WaitAsync(TimeSpan.FromSeconds(30)));
        Assert.True(await hurry.Over(TimeSpan.FromSeconds(15), default).WaitAsync(TimeSpan.FromSeconds(30)) >= TimeSpan.FromSeconds(15));
    }

    [Fact]
    public async Task A_film_that_only_reads_ahead_lets_another_one_go_first()
    {
        var hurry = new Hurry(clock);
        Task<TimeSpan> Ahead(string film) => hurry.Over(TimeSpan.Zero, default, film);
        using (hurry.Wait("a"))
        {
            Assert.True(Ahead("a").IsCompleted);
            var b = Ahead("b");
            await Task.Delay(300);
            Assert.False(b.IsCompleted);
            // Now its own player has nothing more to show
            using (hurry.Wait("b")) await b.WaitAsync(TimeSpan.FromSeconds(30));
        }

        clock.Pass(TimeSpan.FromSeconds(3));
        Assert.True(Ahead("b").IsCompleted);
    }

    [Fact]
    public async Task Who_ends_the_work_ends_the_waiting_too()
    {
        var hurry = new Hurry(clock);
        using var waits = hurry.Wait("a");
        using var stop = new CancellationTokenSource();
        var work = hurry.Calmly(_ => Task.FromResult(1), stop.Token);
        await stop.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => work.WaitAsync(TimeSpan.FromSeconds(30)));
    }

    [Theory]
    // Every second one where they are close together, and each one where they aren't
    [InlineData("1 2 3 4 5 6 7 8", 10, "0 2 4 6 8")]
    [InlineData("2 4 6 8", 10, "0 2 4 6 8")]
    [InlineData("2.5 5 7.5", 10, "0 2.5 5 7.5")]
    [InlineData("10 20", 30, "0 10 20")]
    // One right after another makes no part of its own, and none is left at the end
    [InlineData("4 4.2 8 9.5", 10, "0 4 8")]
    [InlineData("", 10, "0")]
    public void A_picture_is_cut_about_every_two_seconds(string keys, double end, string starts) =>
        Assert.Equal(Numbers(starts), Cuts.From(Numbers(keys), end, 2).Starts);

    static double[] Numbers(string all) => [.. all.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(n => double.Parse(n, System.Globalization.CultureInfo.InvariantCulture))];
}
