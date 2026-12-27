using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>Series movo follows: what comes out is fetched without anybody asking.</summary>
public sealed class Follows(Book book, Looker looker)
{
    /// <summary>What came out since the last look. The new day and the request for it are saved together, so an episode is neither missed nor fetched twice.</summary>
    public async Task<bool> Look(string titleId, CancellationToken cancel)
    {
        var f = await book.Read(db => db.Set<Follow>().FirstOrDefaultAsync(f => f.TitleId == titleId, cancel), cancel);
        if (f is not { Get: true }) return false;
        TitleInfo t;
        List<(EpisodeRef Ref, bool Out, DateOnly? Airs)> all = [];
        HashSet<EpisodeRef> here;
        try
        {
            t = await looker.Title(titleId, cancel);
            here = await looker.Here(t, cancel);
            // Only the last two seasons can still be coming out
            foreach (var s in t.Seasons.Where(s => s.Number > 0).OrderByDescending(s => s.Number).Take(2)) all.AddRange(await looker.Episodes(t, s, cancel));
        }
        catch (Problem)
        {
            await book.Write(async db => { if (await db.Set<Follow>().FindAsync([titleId], cancel) is { } x) x.LookAt = book.Now.AddHours(1); }, cancel);
            return false;
        }

        var today = book.Today;
        var fresh = all.Where(e => e.Out && e.Airs >= f.Since && !here.Contains(e.Ref)).Select(e => e.Ref).OrderBy(e => e.Season).ThenBy(e => e.Number).ToList();
        var next = all.Where(e => e.Airs > today).Min(e => e.Airs);
        return await book.Write(async db =>
        {
            var now = book.Now;
            if (await db.Set<Follow>().FindAsync([titleId], cancel) is not { Get: true } x || x.Since != f.Since) return false;
            var r = fresh.Count == 0 ? null : await db.Open(titleId, cancel);
            if (r is { State: RequestState.Asked } or { Swap: true })
            {
                // Somebody decides about this one first, or it is about another copy
                x.LookAt = now.AddHours(1);
                return false;
            }

            x.LookAt = next is { } day && day <= today.AddDays(1) ? book.Midnight(day) : book.Midnight(today.AddDays(1));
            x.Since = today.AddDays(1);
            var add = fresh.Where(e => r?.Pieces.Contains(e) != true).ToList();
            if (add.Count == 0) return false;
            if (r is null)
            {
                r = new() { Id = Ids.New(), TitleId = t.Id, Kind = t.Kind, TitleName = t.Name, Year = t.Year, AskedAt = now, Wish = Looker.Usual with { Episodes = add }, Pieces = add, Followed = true, State = RequestState.Approved, OpenFor = t.Id };
                db.Add(r);
            }
            else
            {
                r.Pieces = [.. r.Pieces.Concat(add).OrderBy(p => p.Season).ThenBy(p => p.Number)];
                r.Wish = r.Wish with { Episodes = [.. r.Wish.Episodes.Union(add.Where(e => !r.Wish.Seasons.Contains(e.Season)))] };
                r.Turn++;
                (r.Looking, r.Stuck, r.LookAt, r.Looks) = (false, null, null, 0);
            }

            var text = $"{Words.Cap(Words.What([], add))} came out";
            db.Log(r, now, text, text);
            return true;
        }, cancel);
    }

    public async Task<FollowView> View(Caller who, string titleId, CancellationToken cancel)
    {
        var t = await looker.Title(titleId, cancel);
        var f = await book.Read(db => db.Set<Follow>().FirstOrDefaultAsync(f => f.TitleId == titleId, cancel), cancel);
        EpisodeInfo? next = t.Kind is TitleKind.Series ? await looker.Next(t, cancel) : null;
        var here = t.Kind is TitleKind.Series && (await looker.Here(t, cancel)).Count > 0;
        return new(titleId, here && (next is not null || t.Running || f is { Get: true }), f?.Get == true, f?.Tell.Contains(who.Id) == true, who.RunsMovo, next is null ? null : new(next.Season, next.Number), next?.Name, next?.Airs);
    }

    public async Task Change(Caller who, string titleId, FollowChange c, CancellationToken cancel)
    {
        if (c.Get is not null && !who.RunsMovo) throw Problem.NotAllowed();
        if ((await looker.Title(titleId, cancel)).Kind is not TitleKind.Series) throw new Problem("movie", "Only a series has new episodes.");
        await book.Write(async db =>
        {
            var f = await db.Set<Follow>().FindAsync([titleId], cancel) ?? db.Add(new Follow { TitleId = titleId, Since = book.Today }).Entity;
            // What came out while nobody followed isn't fetched all at once
            if (c.Get == true && !f.Get) (f.Since, f.LookAt) = (book.Today, null);
            f.Get = c.Get ?? f.Get;
            if (c.Tell is { } tell) f.Tell = tell ? [.. f.Tell.Union([who.Id])] : [.. f.Tell.Where(p => p != who.Id)];
            if (f is { Get: false, Tell.Count: 0 }) db.Remove(f);
        }, cancel);
        await book.Said();
        book.Wake();
    }
}
