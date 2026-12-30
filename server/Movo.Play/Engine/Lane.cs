namespace Movo.Play;

/// <summary>Where parts begin, in seconds from the beginning of the film. The last one ends at End.</summary>
sealed record Cuts(IReadOnlyList<double> Starts, double End)
{
    public int Count => Starts.Count;
    public double Lasts(int n) => (n + 1 < Count ? Starts[n + 1] : End) - Starts[n];
    public double Longest => Enumerable.Range(0, Count).Max(Lasts);

    /// <summary>The part that holds this moment.</summary>
    public int At(double time)
    {
        var (low, high) = (0, Count - 1);
        while (low < high)
        {
            var middle = (low + high + 1) / 2;
            if (Starts[middle] <= time) low = middle; else high = middle - 1;
        }

        return low;
    }

    /// <summary>At places where the picture can be cut, about this far apart.</summary>
    public static Cuts From(IReadOnlyList<double> keys, double end, double about)
    {
        List<double> starts = [0];
        foreach (var key in keys)
            if (key - starts[^1] >= about && end - key > 1) starts.Add(key);
        return new(starts, end);
    }

    /// <summary>All the same. The last one is never very short.</summary>
    public static Cuts Even(double each, double end)
    {
        List<double> starts = [0];
        for (var n = 1; n * each < end - 1; n++) starts.Add(n * each);
        return new(starts, end);
    }
}

/// <summary>It can't go on. The words are for the log and name no file.</summary>
sealed class Broken(string why) : Exception(why);

/// <summary>
/// The picture or one sound of a film, in parts. One ffmpeg writes into a pipe, and movo cuts what comes out of it at exactly the places the playlist names. It stays a little ahead of what
/// was asked for last: while movo reads no further, ffmpeg waits. Whoever jumps gets a new ffmpeg that begins there.
/// </summary>
sealed class Lane(string name, string show, Cuts cuts, bool sound, bool work, Func<int, double, IReadOnlyList<string[]>> ways, string path, Programs programs, Shelf shelf, TimeProvider clock, ILogger log) : IAsyncDisposable
{
    /// <summary>So many parts movo makes ahead, and so far a jump may go before it is quicker to begin there.</summary>
    const int Ahead = 9, Near = 3;
    static readonly TimeSpan Rest = TimeSpan.FromSeconds(10);

    readonly Lock turn = new();
    readonly Dictionary<int, Part> done = [];
    readonly TaskCompletionSource<byte[]> head = new(TaskCreationOptions.RunContinuationsAsynchronously);
    TaskCompletionSource pulse = new(TaskCreationOptions.RunContinuationsAsynchronously);
    Run? run;
    int asked, way;
    long askedAt = clock.GetTimestamp(), brokenAt;
    string? broken;
    bool closed;

    /// <summary>One ffmpeg at work. At is the part it is making.</summary>
    sealed class Run(int from) : IDisposable
    {
        public readonly CancellationTokenSource Stop = new();
        public int At = from;
        public bool Over;
        public Task Work = Task.CompletedTask;
        public void Dispose() => Stop.Dispose();
    }

    public Cuts Cuts => cuts;
    public bool Works { get { lock (turn) return work && run is { Over: false }; } }
    public bool Runs { get { lock (turn) return run is { Over: false }; } }

    /// <summary>What every player needs first.</summary>
    public async Task<byte[]> Head(CancellationToken cancel)
    {
        if (!head.Task.IsCompletedSuccessfully)
        {
            lock (turn) if (!closed && run is null && done.Count == 0) Begin(asked);
            while (!head.Task.IsCompletedSuccessfully)
            {
                Task next;
                lock (turn)
                {
                    if (broken is not null) throw new Broken(broken);
                    if (closed) throw new Broken("It has ended.");
                    next = pulse.Task;
                }

                await Task.WhenAny(head.Task, next).WaitAsync(cancel);
            }
        }

        return await head.Task;
    }

    /// <summary>Begins to make this part, without waiting for it.</summary>
    public void Prepare(int n) { lock (turn) if (!closed && run is null) { (asked, askedAt) = (n, clock.GetTimestamp()); Begin(n); } }

    /// <summary>Null when the film has nothing there, or somebody has jumped away while this was waiting.</summary>
    public async Task<Part?> Part(int n, CancellationToken cancel)
    {
        if (n < 0 || n >= cuts.Count) return null;
        for (var (first, begun) = (true, false); ; first = false)
        {
            Task next;
            lock (turn)
            {
                if (closed) return null;
                askedAt = clock.GetTimestamp();
                if (first && asked != n) { asked = n; Pulse(); }
                if (done.TryGetValue(n, out var part)) { shelf.Used(part); return part; }
                if (broken is not null)
                    if (clock.GetElapsedTime(brokenAt) < Rest) throw new Broken(broken); else broken = null;
                if (run is null || run.Over)
                {
                    if (begun) return null;
                    Begin(n);
                    begun = true;
                }
                else if (n < run.At || n > run.At + Near)
                {
                    // Players ask for two or three parts at once. Only the one asked for last may move everything
                    if (asked != n) return null;
                    Begin(n);
                    begun = true;
                }

                next = pulse.Task;
            }

            await next.WaitAsync(cancel);
        }
    }

    /// <summary>Nobody has asked for anything for this long.</summary>
    public async Task Rested(TimeSpan than)
    {
        Run? old;
        lock (turn)
        {
            if (run is null || run.Over || clock.GetElapsedTime(askedAt) < than) return;
            (old, run) = (run, null);
        }

        await End(old);
    }

    // The three below only under the lock

    void Pulse()
    {
        var old = pulse;
        pulse = new(TaskCreationOptions.RunContinuationsAsynchronously);
        old.TrySetResult();
    }

    void Begin(int n)
    {
        var old = run;
        var mine = run = new(n);
        mine.Work = Task.Run(async () =>
        {
            if (old is not null) await End(old);
            await Go(mine, n);
        });
    }

    static async Task End(Run old)
    {
        try { await old.Stop.CancelAsync(); }
        catch (ObjectDisposedException) { }

        await old.Work;
    }

    async Task Go(Run mine, int from)
    {
        var stop = mine.Stop.Token;
        string? trouble = null;
        try
        {
            var early = 0d;
            for (var tries = 0; !stop.IsCancellationRequested; tries++)
            {
                var all = ways(from, early);
                await using var one = programs.Ffmpeg(all[Math.Min(way, all.Count - 1)], work);
                using var ends = stop.Register(() => _ = one.DisposeAsync().AsTask());
                var ended = await Take(one, mine, from, early == 0, stop);
                if (ended is Ended.Late) { early = 12; continue; }
                if (ended is Ended.Well || stop.IsCancellationRequested) return;
                trouble = one.Trouble(path);
                if (ended is Ended.Something) { log.LogWarning("{Lane} broke off in the middle: {Trouble}", name, trouble); return; }
                // This way of working doesn't suit this film. The next one is slower and takes more
                if (way + 1 < all.Count && tries < all.Count) { way++; log.LogInformation("{Lane} is made in another way, because this one failed: {Trouble}", name, trouble); continue; }
                trouble = trouble is "" ? "ffmpeg gave nothing" : trouble;
                break;
            }
        }
        catch (Exception e) when (stop.IsCancellationRequested) { log.LogDebug("{Lane} was ended: {Kind}", name, e.GetType().Name); return; }
        catch (Problem p) { trouble = p.Message; }
        catch (Exception e) when (e is IOException or InvalidDataException or UnauthorizedAccessException or ArgumentException or OverflowException or OperationCanceledException) { trouble = e.GetType().Name; }
        finally
        {
            lock (turn)
            {
                mine.Over = true;
                if (trouble is not null && !stop.IsCancellationRequested && done.Count == 0) (broken, brokenAt) = (trouble, clock.GetTimestamp());
                Pulse();
            }
        }

        if (trouble is not null) log.LogWarning("{Lane} can't be made: {Trouble}", name, trouble);
    }

    /// <summary>Late: it began after the place that was asked for. Something: it broke off before the end of the film.</summary>
    enum Ended { Nothing, Late, Something, Well }

    /// <summary>Reads what ffmpeg writes until the last part is there. Strict: it has to begin at the first part.</summary>
    async Task<Ended> Take(Running one, Run mine, int first, bool strict, CancellationToken stop)
    {
        var from = one.Out;
        List<byte> start = [];
        List<(byte[] Data, long At, long Lasts)> frames = [];
        var (scale, number, any, piece) = (0u, 0u, false, (byte[]?)null);
        FileStream? file = null;
        try
        {
            while (await Boxes.Head(from, stop) is var (kind, size))
            {
                if (kind is not "mdat")
                {
                    var box = await Boxes.Whole(from, kind, size, stop);
                    if (kind is "moof") piece = box;
                    if (kind is not ("ftyp" or "moov")) continue;
                    start.AddRange(box);
                    if (kind is "ftyp") continue;
                    scale = Boxes.Scale(start.ToArray());
                    head.TrySetResult([.. start]);
                    lock (turn) Pulse();
                    continue;
                }

                if (piece is null || scale == 0) throw new InvalidDataException("Pictures without a time.");
                var (at, lasts, late) = Boxes.Times(piece);
                var shown = (at + late) / (double)scale - Making.Lead;
                // A frame of sound belongs to the part in which its middle lies, so a rounded time never puts it on the wrong side
                var middle = shown + (sound ? lasts / (double)scale / 2 : 0.02);
                var n = cuts.At(middle);
                if (middle < 0 || n < first) { await Boxes.Pass(from, null, size, stop); continue; }
                // The sound goes on longer than the picture, or for ever, because silence is put after it
                if (sound && middle >= cuts.End)
                {
                    if (frames.Count > 0) await Put();
                    return Ended.Well;
                }

                if (!any && strict && (n > first || shown > cuts.Starts[first] + (sound ? 0.5 : 0.1))) return Ended.Late;
                any = true;
                if (n > mine.At && (file is not null || frames.Count > 0) && !await Put()) return Ended.Well;
                if (n > mine.At) lock (turn) mine.At = n;
                if (sound) { frames.Add(((await Boxes.Whole(from, kind, size, stop))[8..], at, lasts)); continue; }

                file ??= new FileStream(Place(mine.At) + ".new", FileMode.Create, FileAccess.Write, FileShare.None, 1 << 17, true);
                Boxes.Number(piece, (uint)mine.At * 1000 + number++);
                await file.WriteAsync(piece, stop);
                await Boxes.Pass(from, file, size, stop);
                // The next piece will begin the next part, so this one is whole already
                if (mine.At + 1 < cuts.Count && (at + lasts + late) / (double)scale - Making.Lead >= cuts.Starts[mine.At + 1] - 0.02 && !await Put()) return Ended.Well;
            }

            // A piece that was cut off isn't the end of the film
            if (await one.Ended(stop) != 0) return any ? Ended.Something : Ended.Nothing;
            if (file is not null || frames.Count > 0) await Put();
            return any ? Ended.Well : Ended.Nothing;
        }
        finally { if (file is not null) await file.DisposeAsync(); }

        // False when there is nothing more to do
        async Task<bool> Put()
        {
            var n = mine.At;
            file ??= new FileStream(Place(n) + ".new", FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16, true);
            if (sound) await file.WriteAsync(Join(), stop);
            await file.FlushAsync(stop);
            var part = new Part(Place(n), file.Length, () => { lock (turn) done.Remove(n); });
            await file.DisposeAsync();
            (file, number) = (null, 0);
            frames.Clear();
            File.Move(part.Path + ".new", part.Path, true);
            lock (turn)
            {
                if (closed) return false;
                done[n] = part;
                mine.At = n + 1;
                Pulse();
            }

            shelf.Put(part);
            while (n + 1 < cuts.Count)
            {
                Task next;
                lock (turn)
                {
                    // What is there already isn't made twice
                    if (done.ContainsKey(n + 1)) return false;
                    if (n + 1 <= asked + Ahead) return true;
                    next = pulse.Task;
                }

                await next.WaitAsync(stop);
            }

            return false;
        }

        byte[] Join()
        {
            // Times in Matroska are rounded to a thousandth of a second. The frames themselves are all the same length
            var usual = frames.GroupBy(p => p.Lasts).OrderByDescending(g => g.Count()).First().Key;
            var even = frames.Select((p, i) => Math.Abs(frames[0].At + i * usual - p.At) < Math.Max(2, usual / 2)).All(x => x);
            return Boxes.Join([.. frames.Select(p => p.Data)], [.. frames.Select(p => (uint)(even ? usual : p.Lasts))], frames[0].At, (uint)mine.At + 1);
        }
    }

    string Place(int n) => Path.Combine(shelf.Place(show), $"{name}-{n}.m4s");

    public async ValueTask DisposeAsync()
    {
        Run? old;
        lock (turn)
        {
            if (closed) return;
            closed = true;
            (old, run) = (run, null);
            Pulse();
        }

        if (old is not null) await End(old);
    }
}
