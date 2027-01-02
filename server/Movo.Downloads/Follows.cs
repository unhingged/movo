using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>Where the library folders and the finished ones were when movo last looked.</summary>
public sealed class Homes
{
    public Dictionary<string, string> Were { get; set; } = [];
}

/// <summary>
/// A folder can get a new path while its files stay where they are: one line for everything in a compose file gives all of them new ones. What movo knows about the files moves along, so they
/// are still movo's own, and what waits goes on. The library does the same with its own rows.
/// </summary>
public sealed class Follows(Db db, Settings settings, ILibrary library, Where where, Turns turns)
{
    public async Task Look(CancellationToken cancel)
    {
        // A finished folder that the download app calls something else now is another one, and the files from before stay in theirs
        var now = (await library.Folders(cancel)).Select(f => (Key: f.Id, f.Path)).Concat((await where.Apps(cancel)).All.Select(a => (Key: $"{a.Kind} {a.Theirs}", Path: a.Ours))).ToArray();
        var were = (await settings.Get<Homes>(cancel)).Were;
        var moved = now.Where(n => were.TryGetValue(n.Key, out var was) && was != n.Path).Select(n => (From: were[n.Key], To: n.Path)).OrderByDescending(m => m.From.Length).ToArray();
        if (moved.Length == 0 && now.All(n => were.ContainsKey(n.Key))) return;

        bool Is(string path) => moved.Any(m => Disk.Inside(path, m.From));
        string New(string path) => moved.FirstOrDefault(m => Disk.Inside(path, m.From)) is { From: { } from, To: { } to } ? Path.GetRelativePath(from, path) is "." ? to : Path.Combine(to, Path.GetRelativePath(from, path)) : path;
        IReadOnlyList<Placement> Plan(IReadOnlyList<Placement> plan) => [.. plan.Select(p => p with { From = New(p.From), To = New(p.To), Takes = [.. p.Takes.Select(New)] })];
        IReadOnlyList<Inside> Files(IReadOnlyList<Inside> files) => [.. files.Select(f => f with { Root = New(f.Root) })];

        var jobs = moved.Length == 0 ? [] : (await db.Set<Job>().AsNoTracking().Select(j => new { j.Id, j.Stage, j.Plan, j.Files, j.Back }).ToListAsync(cancel))
            .Where(j => j.Files.Any(f => Is(f.Root)) || j.Plan.Concat(j.Back?.Plan ?? []).Any(p => Is(p.From) || Is(p.To)) || j.Back?.Files?.Any(f => Is(f.Root)) is true).ToArray();
        using var still = new Holds();
        foreach (var job in jobs.Where(j => j.Back is not null || j.Stage is not (Stage.Landed or Stage.Failed or Stage.Removed)))
            if (await turns.Take(job.Id, wait: false, cancel: cancel) is { } turn) still.All.Add(turn);
            else return;

        // All or nothing: a new path can lie inside the old one, and this may never be done twice
        await db.InTurn(async () =>
        {
            foreach (var some in jobs.Select(j => j.Id).Chunk(200))
                foreach (var job in await db.Set<Job>().Where(j => some.Contains(j.Id)).ToListAsync(cancel))
                {
                    (job.Plan, job.Files) = (Plan(job.Plan), Files(job.Files));
                    if (job.Back is { } back) job.Back = back with { Plan = Plan(back.Plan), Files = back.Files is null ? null : Files(back.Files) };
                }

            if (moved.Length > 0)
            {
                var filed = (await db.Set<Filed>().AsNoTracking().ToListAsync(cancel)).Where(f => Is(f.Path)).ToArray();
                foreach (var some in filed.Select(f => f.Path).Chunk(200)) await db.Set<Filed>().Where(f => some.Contains(f.Path)).ExecuteDeleteAsync(cancel);
                db.AddRange(filed.Select(f => new Filed { Path = New(f.Path), TitleId = f.TitleId, JobId = f.JobId, Stamp = f.Stamp, Size = f.Size, Kind = f.Kind, Episodes = f.Episodes, At = f.At }));

                // A copy that waits to be compared only follows to where it really is. Otherwise its first one could go without it
                string There(string path, string? stamp) => New(path) is var at && Disk.Fits(at, stamp) ? at : path;
                var copied = (await db.Set<Copied>().AsNoTracking().ToListAsync(cancel)).Where(c => Is(c.Path) || Is(c.From)).ToArray();
                foreach (var c in copied) await db.Set<Copied>().Where(x => x.Path == c.Path).ExecuteDeleteAsync(cancel);
                db.AddRange(copied.Select(c => new Copied { Path = There(c.Path, c.Stamp), TitleId = c.TitleId, JobId = c.JobId, From = There(c.From, c.Was), Was = c.Was, Stamp = c.Stamp, Sum = c.Sum, Moves = c.Moves, At = c.At, Kept = c.Kept }));
            }

            await db.SaveChangesAsync(cancel);
            var homes = await settings.Get<Homes>(cancel);
            foreach (var (key, path) in now) homes.Were[key] = path;
            await settings.Save(homes, cancel);
        }, cancel);
    }
}
