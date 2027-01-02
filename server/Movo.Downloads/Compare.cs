using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>
/// Compares copies in the library with what they came from, to the last byte. People can watch them long before, so nobody waits for this: it rests while somebody watches and while something is
/// copied. Only when both are the same does the first one go, if it was meant to, and only then may a download app delete its own.
/// </summary>
public sealed class Comparer(Db db, ILibrary library, Turns turns, Copies copies, FileLoopNudge nudge, Bus bus, Between between, TimeProvider clock, ILogger<Comparer> log)
{
    static readonly TimeSpan Later = TimeSpan.FromHours(1), Patience = TimeSpan.FromMinutes(1), Moment = TimeSpan.FromSeconds(1);

    enum Found { Same, Different, Changed }

    public async Task All(CancellationToken cancel)
    {
        var rows = await db.Set<Copied>().AsNoTracking().Where(c => c.Kept == null).OrderBy(c => c.At).ToListAsync(cancel);
        foreach (var old in copies.Later.Keys.Except(rows.Select(r => r.Path))) copies.Later.TryRemove(old, out _);
        foreach (var row in rows.Where(r => !copies.Later.TryGetValue(r.Path, out var later) || later.Until <= clock.GetUtcNow()))
            try
            {
                await One(row, cancel);
                copies.Later.TryRemove(row.Path, out _);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                log.LogWarning(e, "{Path} can't be compared with what it came from", row.Path);
                copies.Later[row.Path] = (clock.GetUtcNow() + Later, (e.HResult & 0xFFFF) is 28 or 112 ? "The disk is full." : "movo couldn't read a file to its end.");
            }
    }

    async Task One(Copied row, CancellationToken cancel)
    {
        if (await Busy(row, cancel)) return;
        if (!File.Exists(row.Path))
        {
            // Somebody deleted it here. While its disk is away the library still has it
            if ((await library.Folders(cancel)).Any(f => Disk.Inside(row.Path, f.Path) && Directory.Exists(f.Path)) && (await library.Of(row.TitleId, cancel))?.Files.Any(f => f.Path == row.Path) is not true)
                await db.Set<Copied>().Where(c => c.Path == row.Path && c.Stamp == row.Stamp).ExecuteDeleteAsync(cancel);
            return;
        }

        // This takes long, so nobody is kept from anything meanwhile. What came of it only counts when everything is still as it was
        var found = await Look(row, cancel);
        using var turn = await turns.Take(row.JobId, most: Patience, cancel: cancel);
        if (turn is null) return;
        using var hold = await library.Hold(row.TitleId, turn.Stop);
        if (await Busy(row, turn.Stop) || await db.Set<Copied>().FirstOrDefaultAsync(c => c.Path == row.Path, turn.Stop) is not { Kept: null } now || now.Stamp != row.Stamp) return;
        var job = await db.Set<Job>().FirstOrDefaultAsync(j => j.Id == row.JobId, turn.Stop);
        var name = job?.Real.Name ?? Path.GetFileNameWithoutExtension(row.Path);

        if (found is Found.Different && Disk.Fits(row.Path, row.Stamp))
        {
            if (!Disk.Fits(row.From, row.Was, sure: true)) now.Kept = Kept.Wrong;
            else
            {
                await Again(now, job, turn.Stop);
                await bus.Say(new Happened($"A copy of {name} came out wrong", "movo compared it with its download, saw that, and made it again.", true), cancel);
                found = Found.Same;
            }
        }
        else if (!Disk.Fits(row.Path, row.Stamp) || found is not Found.Same)
        {
            now.Kept = Kept.Changed;
            await bus.Say(new Happened($"movo keeps the download of {name}", "One of the two was changed before movo had compared them, so only you can tell whether you still need both."), cancel);
        }

        if (now.Kept is null)
        {
            Disk.Settle(row.Path);
            between.Here("compared");
            if (row.Moves) Disk.Delete(row.From, row.Was);
            between.Here("first one gone");
            db.Remove(now);
        }

        await db.SaveChangesAsync(turn.Stop);
        between.Here("compare saved");
        nudge.Follow();
    }

    /// <summary>The files of this download are on their way into the library, or to another place in it.</summary>
    async Task<bool> Busy(Copied row, CancellationToken cancel) => await db.Set<Job>().AsNoTracking().AnyAsync(j => j.Id == row.JobId && (j.Stage == Stage.Placing || j.Stage == Stage.Placed), cancel);

    async Task<Found> Look(Copied row, CancellationToken cancel)
    {
        // The power went right before the copy that movo made again took its place
        if (Filing.Part(row.JobId, 0, row.Path) is var part && Disk.Fits(part, row.Stamp, sure: true) && new FileInfo(part).Length == new FileInfo(row.Path).Length) File.Move(part, row.Path, overwrite: true);
        if (!Disk.Fits(row.Path, row.Stamp)) return Found.Changed;
        // Nothing was read for a clone, so that one needs the first one as it was. Without any first one there is nothing left to lose
        if (row.Sum is null && !Disk.Fits(row.From, row.Was, sure: true)) return File.Exists(row.From) ? Found.Changed : Found.Same;
        string there;
        try { there = await Disk.Sum(row.Path, Calmly, cancel); }
        catch (IOException) when (row.Sum is not null && File.Exists(row.Path)) { return Found.Different; }
        return there == (row.Sum ?? await Disk.Sum(row.From, Calmly, cancel)) ? Found.Same : Found.Different;
    }

    /// <summary>The disk made a mistake. The new copy is compared before it takes the place of the wrong one.</summary>
    async Task Again(Copied row, Job? job, CancellationToken cancel)
    {
        var part = Filing.Part(row.JobId, 0, row.Path);
        if (File.Exists(part)) File.Delete(part);
        if (Disk.Free(Path.GetDirectoryName(row.Path)) < new FileInfo(row.From).Length) throw new IOException("There is no room for another copy.", 28);
        await Disk.Copy(row.From, part, Calmly, cancel: cancel);
        between.Here("copied again");
        row.Stamp = Disk.Stamp(part)!;
        if (await db.Set<Filed>().FindAsync([row.Path], cancel) is { } filed) filed.Stamp = row.Stamp;
        if (job is not null) job.Plan = [.. job.Plan.Select(p => p.To == row.Path ? p with { Stamp = row.Stamp } : p)];
        await db.SaveChangesAsync(cancel);
        between.Here("again saved");
        File.Move(part, row.Path, overwrite: true);
        between.Here("again in place");
        // The library sees that it is another file, so whatever was made from the wrong one is made again
        if ((await library.Of(row.TitleId, cancel))?.Files.FirstOrDefault(f => f.Path == row.Path) is { } held) await library.Add(row.TitleId, [held], [], cancel);
    }

    long at;

    /// <summary>After each piece it rests for as long as that took, so whoever else needs the disk gets half of it. It waits for copies, because somebody waits for those, and for everybody who watches.</summary>
    async ValueTask Calmly(long size, CancellationToken cancel)
    {
        var took = at == 0 ? TimeSpan.Zero : clock.GetElapsedTime(at);
        await Task.Delay(took < Moment ? took : Moment, cancel);
        while (copies.Any || copies.Watched) await Task.Delay(Moment, cancel);
        at = clock.GetTimestamp();
    }
}

/// <summary>Begins some minutes after movo, when whoever started it has looked around.</summary>
public sealed class CompareLoop(IServiceScopeFactory scopes, ILogger<CompareLoop> log) : Loop(scopes, log)
{
    protected override TimeSpan Every => TimeSpan.FromMinutes(1);
    protected override TimeSpan Begins => TimeSpan.FromMinutes(4);
    public override Task Once(IServiceProvider services, CancellationToken cancel) => services.GetRequiredService<Comparer>().All(cancel);
}
