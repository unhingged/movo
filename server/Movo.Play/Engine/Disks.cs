using System.Collections.Concurrent;
using System.Diagnostics;
using Microsoft.Win32.SafeHandles;

namespace Movo.Play;

/// <summary>The disks that films lie on, as far as movo can tell them apart: everything below one mounted folder is one.</summary>
sealed class Disks
{
    readonly ConcurrentDictionary<string, Arm> all = new();

    public Arm Of(string path)
    {
        try { return all.GetOrAdd(Drives.All().Select(d => d.Name).Where(n => path.StartsWith(n, StringComparison.Ordinal)).MaxBy(n => n.Length) ?? "", _ => new()); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return all.GetOrAdd("", _ => new()); }
    }
}

/// <summary>
/// A disk with an arm can only be at one place, so bites of all films on it are read one after the other. Otherwise several people who watch would send it back and forth in the middle of each one.
/// A disk far away, as in a network, answers late but takes several questions at once. Where even the quickest bite takes much longer than any arm needs, several are on their way.
/// </summary>
sealed class Arm
{
    const int Most = 4;
    static readonly TimeSpan Late = TimeSpan.FromMilliseconds(120), Patience = TimeSpan.FromSeconds(1);

    readonly Lock turn = new();
    readonly SemaphoreSlim free = new(1);
    TimeSpan quickest = TimeSpan.MaxValue;
    int read, atOnce = 1;

    public int AtOnce => Volatile.Read(ref atOnce);

    /// <summary>Reads one bite when it is its turn. A read that hangs doesn't hold up the others for ever.</summary>
    public async Task<int> Take(Func<Task<int>> bite)
    {
        var mine = await free.WaitAsync(Patience);
        try
        {
            var began = Stopwatch.GetTimestamp();
            var got = await bite();
            if (got == Bites.Size) Learn(Stopwatch.GetElapsedTime(began));
            return got;
        }
        finally { if (mine) free.Release(); }
    }

    /// <summary>Only the quickest so far says how far away the disk is. Any other may have waited for somebody else.</summary>
    void Learn(TimeSpan took)
    {
        lock (turn)
        {
            if (took < quickest) quickest = took;
            if (++read < 3 || quickest < Late || atOnce == Most) return;
            atOnce++;
        }

        free.Release();
    }
}

/// <summary>
/// One film on the disk, for everybody who needs it at the same moment: the picture and the sound read the same places. A large bite at a time, and the last ones stay in memory. Open only while
/// somebody reads.
/// </summary>
sealed class Bites(string path, Arm arm)
{
    public const int Size = 1 << 20;
    /// <summary>So many stay, also when nobody holds them.</summary>
    const int Most = 16;

    readonly Lock turn = new();
    readonly Dictionary<long, Bite> all = [];
    readonly Stack<byte[]> free = new();
    SafeFileHandle? file;
    int readers;
    long clock;

    public sealed class Bite(long number, byte[] room)
    {
        public long Number => number;
        public byte[] Room => room;
        public Task<int> Got { get; set; } = Task.FromResult(0);
        public int Users;
        public long UsedAt;
    }

    /// <summary>How many should be on their way behind the one that is used.</summary>
    public int Next => arm.AtOnce;

    public void Enter()
    {
        lock (turn)
        {
            file ??= File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, FileOptions.Asynchronous);
            readers++;
        }
    }

    public void Leave()
    {
        lock (turn)
        {
            if (--readers > 0) return;
            file?.Dispose();
            file = null;
            all.Clear();
            free.Clear();
        }
    }

    /// <summary>It is on its way from now on, or there already. Whoever takes it gives it back.</summary>
    public Bite Take(long number)
    {
        lock (turn)
        {
            if (!all.TryGetValue(number, out var bite))
            {
                foreach (var old in all.Values.Where(b => b.Users == 0 && b.Got.IsCompleted).OrderBy(b => b.UsedAt).Take(all.Count - Most + 1).ToList())
                {
                    all.Remove(old.Number);
                    free.Push(old.Room);
                }

                all[number] = bite = new(number, free.TryPop(out var room) ? room : GC.AllocateUninitializedArray<byte>(Size));
                bite.Users++;
                bite.Got = Read(bite, file!);
            }
            else bite.Users++;

            bite.UsedAt = ++clock;
            return bite;
        }
    }

    public void Give(Bite bite)
    {
        lock (turn) bite.Users--;
    }

    async Task<int> Read(Bite bite, SafeFileHandle from)
    {
        return await arm.Take(async () =>
        {
            lock (turn)
                if (bite.Users == 0)
                {
                    // Whoever wanted it has jumped away before its turn came
                    if (all.GetValueOrDefault(bite.Number) == bite) all.Remove(bite.Number);
                    return 0;
                }

            var got = 0;
            for (int n; got < Size && (n = await RandomAccess.ReadAsync(from, bite.Room.AsMemory(got), bite.Number * Size + got)) > 0;) got += n;
            return got;
        });
    }
}

/// <summary>Goes through a film from one place on. The next bite is on its way while this one is used. Turn is waited for before a new one is asked for.</summary>
sealed class Reader : IDisposable
{
    readonly Bites film;
    readonly long end;
    readonly Func<Task> turn;
    readonly Dictionary<long, Bites.Bite> held = [];
    long at;

    public Reader(Bites film, long from, long end, Func<Task> turn)
    {
        (this.film, at, this.end, this.turn) = (film, from, end, turn);
        film.Enter();
    }

    public long At => at;

    public void Skip(int n)
    {
        at += n;
        foreach (var old in held.Keys.Where(k => k < at / Bites.Size).ToList())
        {
            film.Give(held[old]);
            held.Remove(old);
        }
    }

    /// <summary>So many of the next bytes in one piece, or fewer at the end of the film. They are good until the next step.</summary>
    public async ValueTask<ReadOnlyMemory<byte>> Look(int n, CancellationToken cancel)
    {
        n = (int)Math.Min(n, Math.Max(0, end - at));
        if (n == 0) return default;
        var first = await Here(n, at, cancel);
        if (first.Length == n || first.Length == 0) return first;
        // It lies in two bites or more
        var all = new byte[n];
        var got = 0;
        for (var some = first; some.Length > 0; some = got < n ? await Here(n - got, at + got, cancel) : default)
        {
            some.CopyTo(all.AsMemory(got));
            got += some.Length;
        }

        return all.AsMemory(0, got);
    }

    /// <summary>As many of the next bytes as lie together, at least one and at most n. None at the end.</summary>
    public ValueTask<ReadOnlyMemory<byte>> Some(long n, CancellationToken cancel) => Here(Math.Min(n, end - at), at, cancel);

    async ValueTask<ReadOnlyMemory<byte>> Here(long n, long place, CancellationToken cancel)
    {
        if (n <= 0) return default;
        var number = place / Bites.Size;
        for (var i = number; i <= number + film.Next && i * Bites.Size < end; i++)
        {
            if (held.ContainsKey(i)) continue;
            await turn();
            held[i] = film.Take(i);
        }

        var bite = held[number];
        await bite.Got.WaitAsync(cancel);
        var (from, got) = ((int)(place % Bites.Size), await bite.Got);
        return got <= from ? default : bite.Room.AsMemory(from, (int)Math.Min(n, got - from));
    }

    public void Dispose()
    {
        foreach (var bite in held.Values) film.Give(bite);
        held.Clear();
        film.Leave();
    }
}
