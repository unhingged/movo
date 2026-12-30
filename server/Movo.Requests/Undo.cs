using Microsoft.EntityFrameworkCore;

namespace Movo.Requests;

/// <summary>Undo is real: until the time for it is over nothing leaves movo, so going back only has to put the row back.</summary>
static class Undo
{
    /// <summary>Call it before a change somebody may take back.</summary>
    public static async Task Keep(Db db, Request r, string by, DateTimeOffset now, bool existed = true, CancellationToken cancel = default)
    {
        // Two presses in a row: what the first one held back goes out now, the second is the one to undo
        r.Before = new(existed, r.OpenFor, [.. r.Askers.OrderBy(a => a.At).Select(a => new KeptAsker(a.PersonId, a.At))], r.AskedBy, r.State, r.Wish, r.Was, r.Pieces, r.More, r.Swap,
            r.HoldUntil, r.Paused, r.Stuck, r.Looking, r.LookAt, r.Looks, r.DeclinedBecause, r.DoneAt, r.GoneAt,
            [.. r.Fetches.Where(f => f.LeaveAt is null).Select(f => f.Id)], [.. r.Fetches.Select(f => f.Id)],
            existed ? await db.Set<Step>().Where(s => s.RequestId == r.Id).MaxAsync(s => (int?)s.Id, cancel) ?? 0 : 0) { Both = r.Both };
        foreach (var held in (await db.Set<Telling>().Where(t => t.RequestId == r.Id && t.After > now).ToListAsync(cancel)).Where(t => t.Grown is null)) held.After = now;
        r.UndoUntil = now + Course.UndoTime;
        r.UndoBy = by;
    }

    public static async Task Back(Db db, Request r, DateTimeOffset now, CancellationToken cancel)
    {
        var k = r.Before!;
        r.Turn++;
        // Only what waited for this Undo. An older note that couldn't be sent yet stays
        db.RemoveRange((await db.Set<Telling>().Where(t => t.RequestId == r.Id && t.After == r.UndoUntil).ToListAsync(cancel)).Where(t => t.Grown is null));
        (r.Before, r.UndoUntil, r.UndoBy) = (null, null, null);
        if (!k.Existed)
        {
            r.GoneAt = now;
            foreach (var f in r.Fetches) f.LeaveAt ??= now;
            return;
        }

        db.RemoveRange(await db.Set<Step>().Where(s => s.RequestId == r.Id && s.Id > k.LastStep).ToListAsync(cancel));
        foreach (var a in r.Askers.Where(a => k.Askers.All(x => x.PersonId != a.PersonId)).ToList()) r.Askers.Remove(a);
        foreach (var a in k.Askers.Where(x => r.Askers.All(a => a.PersonId != x.PersonId))) r.Askers.Add(new() { RequestId = r.Id, PersonId = a.PersonId, At = a.At });
        // A download that was about to go stays, one that was chosen since goes. What the download app said in the meantime is kept
        foreach (var f in r.Fetches) f.LeaveAt = k.Staying.Contains(f.Id) ? null : k.Fetches.Contains(f.Id) ? f.LeaveAt : now;
        (r.AskedBy, r.State, r.Wish, r.Was, r.Pieces, r.More, r.Swap) = (k.AskedBy, k.State, k.Wish, k.Was, k.Pieces, k.More, k.Swap);
        (r.HoldUntil, r.Paused, r.Stuck, r.Looking, r.LookAt, r.Looks) = (k.HoldUntil, k.Paused, k.Stuck, k.Looking, k.LookAt, k.Looks);
        (r.DeclinedBecause, r.DoneAt, r.GoneAt, r.Both) = (k.DeclinedBecause, k.DoneAt, k.GoneAt, k.Both);
    }
}
