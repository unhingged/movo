namespace Movo.Play;

/// <summary>
/// While a player waits for a part of a film, whatever reads films without anybody waiting for it lets go of the disk, and goes on when the player has what it needs: small pictures, subtitle
/// lines, and what other films read ahead. One for the whole server, because folders that look different may lie on the same disk.
/// </summary>
sealed class Hurry(TimeProvider clock)
{
    /// <summary>After a jump a player asks for one part after the other, and a moment between two of them isn't the end of it.</summary>
    static readonly TimeSpan After = TimeSpan.FromSeconds(2);
    /// <summary>Whoever was held up for so long in all goes on anyway. Where a slow computer makes a film anew, a player always waits for the next part.</summary>
    static readonly TimeSpan Longest = TimeSpan.FromSeconds(15);

    /// <summary>Somebody pressed Watch, and movo looks into the film. Which one doesn't matter: everything else gives way, and the film itself doesn't afterwards.</summary>
    const string Opening = "";

    readonly Lock turn = new();
    readonly Dictionary<string, int> waiting = [];
    CancellationTokenSource now = new();
    /// <summary>Whose player had to wait last, and until when.</summary>
    (string Film, long At)? last;

    /// <summary>The player of this film waits, until the answer is thrown away.</summary>
    public IDisposable Wait(string film)
    {
        CancellationTokenSource? old = null;
        lock (turn)
        {
            if (waiting.Count == 0) (old, now) = (now, new());
            waiting[film] = waiting.GetValueOrDefault(film) + 1;
        }

        old?.Cancel();
        return new Waiter(this, film);
    }

    public IDisposable Opens() => Wait(Opening);

    public bool IsOpening { get { lock (turn) return waiting.ContainsKey(Opening); } }

    sealed class Waiter(Hurry of, string film) : IDisposable
    {
        int gone;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref gone, 1) == 0) of.Has(film);
        }
    }

    void Has(string film)
    {
        lock (turn)
        {
            if (--waiting[film] == 0) waiting.Remove(film);
            last = (film, clock.GetTimestamp());
        }
    }

    /// <summary>Another film than this one is waited for, or any film when it is null. A film whose own player waits never lets another one go first.</summary>
    public bool Busy(string? film)
    {
        lock (turn) return (film is null || !waiting.ContainsKey(film)) && (waiting.Count > 0 || last is { } l && l.Film != film && (film is null || l.Film != Opening) && clock.GetElapsedTime(l.At) < After);
    }

    /// <summary>Goes on when no player waits. A film that is watched says which it is, and only gives way to others while it reads ahead. Held is how long this work was held up already, and what comes back is how long it is now.</summary>
    public async Task<TimeSpan> Over(TimeSpan held, CancellationToken cancel, string? film = null)
    {
        if (!Busy(film)) return held;
        var began = clock.GetTimestamp();
        while (Busy(film) && held + clock.GetElapsedTime(began) < Longest) await Task.Delay(100, cancel);
        return held + clock.GetElapsedTime(began);
    }

    /// <summary>Does this while no player waits. When one begins to, it is broken off, and done from the beginning afterwards. So it has to be short, and leave nothing behind.</summary>
    public async Task<T> Calmly<T>(Func<CancellationToken, Task<T>> work, CancellationToken cancel)
    {
        for (var held = TimeSpan.Zero; ;)
        {
            held = await Over(held, cancel);
            CancellationToken hurries = default;
            lock (turn)
                if (held < Longest)
                {
                    if (waiting.Count > 0) continue;
                    hurries = now.Token;
                }

            var began = clock.GetTimestamp();
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancel, hurries);
            try { return await work(stop.Token); }
            catch (OperationCanceledException) when (hurries.IsCancellationRequested && !cancel.IsCancellationRequested) { held += clock.GetElapsedTime(began); }
        }
    }
}
