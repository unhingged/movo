using System.Collections.Concurrent;
using System.Diagnostics;

namespace Movo;

/// <summary>What movo is doing right now, in words for its log: the name of a loop or of an address, never of a film, a person or a file. <see cref="Pulse"/> says it when movo stands still.</summary>
public static class Doing
{
    internal sealed class One(string name, bool asked)
    {
        long database;
        public string Name => name;
        public bool Asked => asked;
        public long Since { get; } = Stopwatch.GetTimestamp();
        public TimeSpan For => Stopwatch.GetElapsedTime(Since);
        /// <summary>How much of it went by while the database worked or was waited for.</summary>
        public TimeSpan InDatabase => TimeSpan.FromTicks(Volatile.Read(ref database));
        public void Database(TimeSpan took) => Interlocked.Add(ref database, took.Ticks);
        long waited;
        /// <summary>How much of it went by waiting for something that wasn't saved yet.</summary>
        public TimeSpan Waited => TimeSpan.FromTicks(Volatile.Read(ref waited));
        public void Wait(TimeSpan took) => Interlocked.Add(ref waited, took.Ticks);
    }

    static readonly ConcurrentDictionary<One, bool> all = new();
    static readonly AsyncLocal<One?> now = new();

    internal static One? Now => now.Value;
    /// <summary>Who changes something in the database, for the line there.</summary>
    public static string Name => now.Value?.Name ?? "movo itself";

    /// <param name="asked">A question from an app or a page, and not work that movo does by itself.</param>
    public static IDisposable Start(string what, bool asked = false)
    {
        var (one, before) = (new One(what, asked), now.Value);
        now.Value = one;
        return new End(one, before, true);
    }

    /// <summary>Something that goes on beside whoever started it, such as another program.</summary>
    public static IDisposable Beside(string what) => new End(new One(what, false), null, false);

    sealed class End : IDisposable
    {
        readonly One one;
        readonly One? before;
        readonly bool inside;

        public End(One one, One? before, bool inside)
        {
            (this.one, this.before, this.inside) = (one, before, inside);
            all.TryAdd(one, true);
        }

        public void Dispose()
        {
            all.TryRemove(one, out _);
            if (inside) now.Value = before;
        }
    }

    internal static IReadOnlyList<One> All => [.. all.Keys];
}
