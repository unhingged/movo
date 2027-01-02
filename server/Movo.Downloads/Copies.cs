using System.Collections.Concurrent;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>
/// What movo copies right now, how far it is, and who goes first. A film somebody watches comes before every copy, and a small copy before a large one.
/// Only in memory, because a copy that was interrupted begins anew.
/// </summary>
public sealed class Copies(Live live, TimeProvider clock, IWatched? watched = null)
{
    static readonly TimeSpan Tells = TimeSpan.FromSeconds(3), Moment = TimeSpan.FromMilliseconds(200);

    /// <summary>After every piece of 2 MB a copy waits for a player at most so long, and while somebody watches it rests at most so long. So it always goes on.</summary>
    public static readonly TimeSpan Waits = TimeSpan.FromSeconds(5), Rests = TimeSpan.FromSeconds(2);

    readonly ConcurrentDictionary<string, Copy> now = new();
    readonly Live live = live;
    readonly TimeProvider clock = clock;

    /// <summary>The files of one download that have to be copied. Whole and Done are bytes, and those that are compared before they get their name count twice.</summary>
    public sealed class Copy(Copies of, string job, string[] titles, long whole, bool past) : IDisposable
    {
        long done, told, counted, at = of.clock.GetTimestamp();
        double speed;

        public string Job => job;
        public IReadOnlyList<string> Titles => titles;
        /// <summary>It began while a larger one was at it, and that one waits for it.</summary>
        public bool Past => past;
        public long Left => Math.Max(0, whole - Interlocked.Read(ref done));

        public CopyingView View => new(Math.Clamp(Math.Floor(100.0 * Interlocked.Read(ref done) / Math.Max(1, whole)), 0, 99), speed > 0 ? (int)Math.Ceiling(Left / speed / 60) : null);

        /// <summary>So much more is written or compared. Comes back when the next piece may begin.</summary>
        public async ValueTask Step(long size, CancellationToken cancel)
        {
            Interlocked.Add(ref done, size);
            var took = of.clock.GetElapsedTime(at);
            if (told == 0) told = at;
            if (of.clock.GetElapsedTime(told) is var since && since >= Tells)
            {
                var fast = (Interlocked.Read(ref done) - counted) / since.TotalSeconds;
                speed = speed == 0 ? fast : speed * .7 + fast * .3;
                (told, counted) = (of.clock.GetTimestamp(), Interlocked.Read(ref done));
                await of.live.Changed("downloads", "requests/progress");
            }

            while (!past && of.now.Values.Any(c => c.Past)) await Task.Delay(Moment, cancel);
            await of.GiveWay(took, cancel);
            at = of.clock.GetTimestamp();
        }

        public void Dispose() => of.now.TryRemove(new(job, this));
    }

    public Copy Begin(Job job, long whole) => now[job.Id] = new(this, job.Id, [.. new[] { job.Real.Id, job.Before }.OfType<string>()], whole, now.Values.Any(c => !c.Past));

    /// <summary>How far the copies of this download are. Null when none is made right now.</summary>
    public CopyingView? Of(string job) => now.GetValueOrDefault(job)?.View;

    /// <summary>The one that others can go past.</summary>
    public Copy? Large => now.Values.FirstOrDefault(c => !c.Past);
    public bool Any => !now.IsEmpty;

    /// <summary>Somebody watches, or is about to. Comparing has time until later.</summary>
    public bool Watched => watched?.Now ?? false;

    async Task GiveWay(TimeSpan took, CancellationToken cancel)
    {
        if (watched is not { Now: true }) return;
        for (var began = clock.GetTimestamp(); watched.Waits && clock.GetElapsedTime(began) < Waits;) await Task.Delay(Moment, cancel);
        await Task.Delay(took < Rests ? took : Rests, cancel);
    }

    // ---------- Comparing ----------

    /// <summary>Copies that couldn't be read or made again just now: until when movo leaves them alone, and why. A start of movo tries them again.</summary>
    public ConcurrentDictionary<string, (DateTimeOffset Until, string Why)> Later { get; } = new();
}
