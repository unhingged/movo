using System.Diagnostics;
using System.Globalization;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Movo;

/// <summary>
/// Notices when movo stands still, and says in one line of its log what was going on then, so that nobody has to guess afterwards. It has a thread of its own, because it has to notice when no other
/// is free. Four things can stand still, and they have different reasons: the whole computer, movo's threads, whoever writes into the database, and the database when it is only read.
/// </summary>
public sealed class Pulse(Line line, ILogger<Pulse> log, TimeProvider? clock = null) : IDisposable
{
    static readonly TimeSpan Beat = TimeSpan.FromSeconds(1), Long = TimeSpan.FromSeconds(3), Quiet = TimeSpan.FromMinutes(1);
    readonly ManualResetEventSlim over = new();
    Thread? thread;
    long asked, heard;
    /// <summary>The slowest question since the last line.</summary>
    (string Name, TimeSpan Took, TimeSpan Database) slowest;
    readonly Lock one = new();

    public void Start()
    {
        // Somebody who starts movo is about to use it
        last = (clock ?? TimeProvider.System).GetUtcNow().UtcTicks;
        thread = new(Go) { IsBackground = true, Name = "movo pulse", Priority = ThreadPriority.AboveNormal };
        thread.Start();
    }

    public void Dispose() => over.Set();

    /// <summary>For how long no app and no page has asked for anything. For heavy work that can wait until then.</summary>
    public TimeSpan Unasked => (clock ?? TimeProvider.System).GetUtcNow() - new DateTimeOffset(Interlocked.Read(ref last), TimeSpan.Zero);
    long last;

    /// <summary>A question was answered. Most slow ones wait for somebody outside, so only those count that waited for the database.</summary>
    internal void Answered(Doing.One question)
    {
        Interlocked.Exchange(ref last, (clock ?? TimeProvider.System).GetUtcNow().UtcTicks);
        if (question.For is var took && took < Long || question.InDatabase < took / 2) return;
        lock (one) if (took > slowest.Took) slowest = (question.Name, took, question.InDatabase);
    }

    sealed record Still(TimeSpan Late, TimeSpan Full, (string By, TimeSpan For, bool Outside)? Held, string Also);

    void Go()
    {
        var (said, more) = (0L, 0);
        Still? worst = null;
        (string By, TimeSpan For) waited = default;
        var busy = Process.GetCurrentProcess().TotalProcessorTime;
        while (true)
        {
            var before = Stopwatch.GetTimestamp();
            if (Volatile.Read(ref heard) == asked)
            {
                var number = ++asked;
                ThreadPool.UnsafeQueueUserWorkItem(_ => Volatile.Write(ref heard, number), null);
                askedAt = before;
            }

            if (over.Wait(Beat)) return;
            var (late, full, held) = (Stopwatch.GetElapsedTime(before) - Beat, Volatile.Read(ref heard) == asked ? default : Stopwatch.GetElapsedTime(askedAt), line.Now);
            var used = Process.GetCurrentProcess().TotalProcessorTime;
            var share = (used - busy) / Stopwatch.GetElapsedTime(before) / Environment.ProcessorCount;
            busy = used;
            var stuck = late > Long || full > Long || held?.For > Long;
            // What is going on is written down while it goes on. How long it took is only known at the end
            if (stuck) worst = new(Max(worst?.Late, late), Max(worst?.Full, full), held?.For > (worst?.Held?.For ?? default) ? held : worst?.Held, worst?.Also ?? Around(share));
            if (line.Waited() is var wait && wait.For > Long && wait.For > waited.For) waited = wait;
            bool slow;
            lock (one) slow = slowest.Took > default(TimeSpan) || waited.For > default(TimeSpan);
            if (stuck && Max(worst!.Full, worst.Held?.For) < Quiet || worst is null && !slow) continue;
            if (said > 0 && Stopwatch.GetElapsedTime(said) < Quiet) { if (worst is not null) more++; worst = null; continue; }

            (string Name, TimeSpan Took, TimeSpan Database) question;
            lock (one) (question, slowest) = (slowest, default);
            log.LogWarning("{What}", $"{Words(worst ?? new(default, default, null, Around(share)), question, waited)} Written in the last minute by: {line.Lately()}.{(more > 0 ? $" It was so {more} more times since the last line." : "")}");
            (said, more, worst, waited) = (Stopwatch.GetTimestamp(), 0, null, default);
        }
    }

    long askedAt;

    static TimeSpan Max(TimeSpan? a, TimeSpan? b) => (a ?? default) > (b ?? default) ? a ?? default : b ?? default;
    static string S(TimeSpan t) => $"{t.TotalSeconds.ToString("0", CultureInfo.InvariantCulture)} s";

    static string Words(Still still, (string Name, TimeSpan Took, TimeSpan Database) question, (string By, TimeSpan For) waited)
    {
        var what = new List<string>();
        if (still.Late > Long) what.Add($"everything on this computer stood still for {S(still.Late)}, movo's own clock too");
        if (still.Full > Long) what.Add($"no thread was free for {S(still.Full)}");
        if (still.Held is { } held && held.For > Long) what.Add(held.Outside ? $"{held.By} waited {S(held.For)} for the database, and somebody outside of movo held it" : $"{held.By} held the database for {S(held.For)}");
        if (waited.For > Long) what.Add($"{waited.By} waited {S(waited.For)} for its turn to write");
        if (question.Name is not null) what.Add($"{question.Name} took {S(question.Took)}, {S(question.Database)} of them in the database");
        return $"movo was slow: {string.Join(", and ", what)}. {still.Also}";
    }

    /// <summary>What else was going on. Names of loops and addresses, and numbers.</summary>
    string Around(double share)
    {
        var all = Doing.All;
        var work = all.Where(o => !o.Asked).GroupBy(o => o.Name).Select(g => (Name: g.Count() > 1 ? $"{g.Key} ({g.Count()} times)" : g.Key, For: g.Max(o => o.For))).OrderByDescending(w => w.For).ToList();
        ThreadPool.GetAvailableThreads(out var free, out _);
        ThreadPool.GetMaxThreads(out var most, out _);
        var memory = GC.GetGCMemoryInfo();
        return $"At work: {(work.Count == 0 ? "nothing by itself" : string.Join(", ", work.Select(w => $"{w.Name} for {S(w.For)}")))}. Open questions: {all.Count(o => o.Asked)}. Waiting to write: {line.Waiting}."
            + $" Threads: {most - free} busy, {ThreadPool.PendingWorkItemCount} things wait for one. movo itself: {(share * 100).ToString("0", CultureInfo.InvariantCulture)}% of {Environment.ProcessorCount} processors,"
            + $" {Environment.WorkingSet >> 20} MB, and {memory.PauseTimePercentage.ToString("0", CultureInfo.InvariantCulture)}% of its time tidying memory.{Pressure()}";
    }

    /// <summary>Linux says itself how much of the last ten seconds something had to wait for a processor, for memory or for the disk.</summary>
    static string Pressure()
    {
        string? Of(string what)
        {
            try { return File.ReadLines($"/proc/pressure/{what}").First().Split("avg10=")[1].Split(' ')[0]; }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException or InvalidOperationException or IndexOutOfRangeException or NotSupportedException) { return null; }
        }

        return !OperatingSystem.IsLinux() || Of("cpu") is not { } cpu ? "" : $" The computer waited {cpu}% of the last ten seconds for a processor, {Of("memory")}% for memory and {Of("io")}% for a disk.";
    }
}

public sealed class PulseRuns(Pulse pulse) : IHostedService
{
    public Task StartAsync(CancellationToken cancel) { pulse.Start(); return Task.CompletedTask; }
    public Task StopAsync(CancellationToken cancel) { pulse.Dispose(); return Task.CompletedTask; }
}
