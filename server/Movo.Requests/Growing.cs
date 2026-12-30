using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>
/// Somebody adds to a request that still waits for a yes. Whoever runs movo hears of it once, in place of the message before, as soon as the additions stop for a moment.
/// The message is written when it goes out, so it says what is asked for then, also after an Undo, and it stays away when somebody has decided meanwhile.
/// </summary>
static class Growing
{
    static readonly TimeSpan Calm = TimeSpan.FromMinutes(1), Longest = TimeSpan.FromMinutes(5);

    static bool Adds(this Request r, IReadOnlyList<int> seasons, IReadOnlyList<EpisodeRef> episodes) =>
        r.Waits() is var now && (now.Seasons.Except(seasons).Any() || now.Episodes.Any(e => !seasons.Contains(e.Season) && !episodes.Contains(e)));

    /// <summary>When the wish came that waits now. After a yes the next one begins again.</summary>
    static DateTimeOffset? Since(this Request r) => r.State is RequestState.Asked ? r.AskedAt : r.More?.At;

    /// <summary>Call it after the change, with what was asked for before.</summary>
    public static async Task Grew(this Db db, Request r, (IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes) before, string by, DateTimeOffset now, CancellationToken cancel)
    {
        if (r.Since() is not { } since || !r.Adds(before.Seasons, before.Episodes)) return;
        // What nobody heard yet is said in the same message
        var held = (await db.Set<Telling>().Where(t => t.RequestId == r.Id).ToListAsync(cancel)).Where(t => t.Note.Kind is NoteKind.Asked).ToList();
        db.RemoveRange(held);
        held.RemoveAll(t => t.Grown is { } g && g.Since != since);
        var first = held.Select(t => t.Grown).FirstOrDefault(g => g is not null);
        var from = held.Count == 0 ? now : held.Min(t => t.Grown?.From ?? t.At);
        var after = from + Longest < now + Calm ? from + Longest : now + Calm;
        db.Add(new Telling
        {
            RequestId = r.Id, At = now, After = after < now ? now : after, Note = new(NoteKind.Asked, [], "", r.TitleId, r.Id, Key: Ids.New()),
            Grown = new(since, first?.Seasons ?? before.Seasons, first?.Episodes ?? before.Episodes, held.All(t => t.Grown is { Told: true }), [.. (first?.By ?? []).Append(by).Distinct()], from),
        });
    }

    /// <summary>Null when there is nothing to say any more.</summary>
    public static Note? Say(Request r, string key, Grown g, Folk folk)
    {
        if (r.Since() != g.Since || g.Told && !r.Adds(g.Seasons, g.Episodes)) return null;
        // Nobody needs to hear what they did themselves
        var to = folk.Admins.Where(p => g.By.Any(b => b != p)).ToList();
        if (to.Count == 0) return null;
        var (asked, wants) = (r.State is RequestState.Asked, r.Waits());
        var by = (asked ? r.Askers.OrderBy(a => a.At).Select(a => a.PersonId) : r.More!.By).Select(folk.Name).ToList();
        var what = Words.What(wants.Seasons, wants.Episodes);
        // Told again after a crash it reaches nobody twice, unless it says something else by now
        return new(NoteKind.Asked, to, $"{Words.List(by)} {(by.Count > 1 ? "ask" : "asks")} for {what} of {r.TitleName}", r.TitleId, r.Id, Key: Ids.Hash($"{key} {r.About()}"), Short: Desk.Kind(r, what), About: r.About()) { Since = g.Since };
    }
}
