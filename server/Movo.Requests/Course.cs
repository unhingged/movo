using Movo.Contracts;

namespace Movo.Requests;

/// <summary>Where a request stands, worked out from its downloads. The only place that decides it, so no event can leave a request in a state that isn't true.</summary>
public static class Course
{
    public static readonly TimeSpan StallLimit = TimeSpan.FromHours(6), UndoTime = TimeSpan.FromSeconds(8);
    static readonly StuckCode[] Worst = [StuckCode.Check, StuckCode.Space, StuckCode.Client, StuckCode.Stalled];

    public static bool Active(this Fetch f) => f.LeaveAt is null && f.State is not FetchState.Landed;

    /// <summary>What is still under way for this request, or here because of it. A copy that is about to be replaced doesn't count.</summary>
    public static IReadOnlyList<Fetch> Parts(this Request r)
    {
        var active = r.Fetches.Where(Active).ToList();
        return [.. r.Fetches.Where(f => f.LeaveAt is null && (f.State is not FetchState.Landed || !active.Any(a => f.Brings.All(a.Brings.Contains)))).OrderBy(f => f.Brings.Min(b => b.Season * 1000 + b.Number)).ThenBy(f => f.At)];
    }

    /// <summary>These are in the library, however they got there. What is on its way is left alone, except after a backup: then it may be from before they came.</summary>
    public static bool Came(this Request r, IReadOnlySet<EpisodeRef> here, DateTimeOffset now)
    {
        if (r.Swap) return false;
        var landed = r.CompareAt is null ? [] : r.Fetches.Where(f => f.Active() && f.Brings.All(here.Contains)).ToList();
        foreach (var f in landed)
            if (f.DownloadId is null) f.LeaveAt = now;
            else (f.State, f.Percent, f.Stuck, f.StalledAt, f.SecondsLeft, f.BytesPerSecond, f.PauseWanted, f.TryAt) = (FetchState.Landed, 100, null, null, null, 0, null, null);
        var came = r.Missing().Where(here.Contains).ToHashSet();
        if (landed.Count + came.Count == 0) return false;
        r.Pieces = [.. r.Pieces.Where(p => !came.Contains(p))];
        r.Turn++;
        if (r.Pieces.Count == 0) r.State = RequestState.Ready;
        return true;
    }

    /// <summary>What no release was found for yet.</summary>
    public static IReadOnlyList<EpisodeRef> Missing(this Request r)
    {
        var have = r.Fetches.Where(f => f.LeaveAt is null).SelectMany(f => f.Brings).ToHashSet();
        return [.. r.Pieces.Where(p => !have.Contains(p))];
    }

    /// <summary>What a yes would be a yes to. The same wish always gives the same text, also when something was added and taken back.</summary>
    public static string About(this Request r)
    {
        var (seasons, episodes) = r.Waits();
        return string.Join(' ', seasons.Order().Select(s => $"s{s}").Concat(episodes.OrderBy(e => (e.Season, e.Number)).Select(e => $"s{e.Season}e{e.Number}")));
    }

    /// <summary>What of it still needs a yes.</summary>
    public static (IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes) Waits(this Request r) => r.State is RequestState.Asked ? (r.Wish.Seasons, r.Wish.Episodes) : (r.More?.Seasons ?? [], r.More?.Episodes ?? []);

    public static bool Finished(this RequestState s) => s is RequestState.Ready or RequestState.Declined;

    public static bool IsPaused(this Request r) => r.Paused || (r.Fetches.Where(f => f.Active() && f.State is FetchState.Downloading).ToList() is { Count: > 0 } l && l.All(f => f.Paused));

    /// <summary>Its choices can still be changed. Afterwards only by taking another release.</summary>
    public static bool Changeable(this Request r) => r.GoneAt is null && r.State is RequestState.Asked or RequestState.Approved or RequestState.Searching or RequestState.Nothing;

    public static void Settle(Request r, DateTimeOffset now)
    {
        // A download goes when nothing it brings is wanted any more
        foreach (var f in r.Fetches.Where(f => f.Brings.Count == 0 && f.LeaveAt is null)) f.LeaveAt = now;
        if (r.HoldUntil <= now) r.HoldUntil = null;
        if (r.GoneAt is null && r.State is not (RequestState.Asked or RequestState.Declined))
        {
            var parts = r.Parts();
            var active = parts.Where(Active).ToList();
            var missing = r.Missing();
            if (active.Count > 0)
                r.State = active.All(f => f.State is FetchState.Importing) && missing.Count == 0 ? RequestState.Importing
                    : parts.Any(f => f.State >= FetchState.Downloading && f.Stuck is not { Unfinished: true }) ? RequestState.Downloading : RequestState.Found;
            else if (missing.Count == 0 && (r.Pieces.Count > 0 || r.State is RequestState.Ready)) r.State = RequestState.Ready;
            else r.State = r.Looking ? RequestState.Searching : r.Stuck is not null ? RequestState.Nothing : RequestState.Approved;

            if (r.State is RequestState.Ready) (r.DoneAt, r.Looking, r.Stuck, r.LookAt, r.HoldUntil, r.Paused) = (r.DoneAt ?? now, false, null, null, null, false);
            else r.DoneAt = null;
        }

        r.OpenFor = r.GoneAt is null && !r.State.Finished() ? r.TitleId : null;
        r.DueAt = Due(r, now);
    }

    static DateTimeOffset? Due(Request r, DateTimeOffset now)
    {
        if (r.OpenFor is not null && r.CompareAt is { } compare) return compare;
        var due = new List<DateTimeOffset?>();
        foreach (var f in r.Fetches)
        {
            if (f.LeaveAt is { } leave) due.Add(Later(leave, r.UndoUntil, f.TryAt));
            else if (r.OpenFor is null) continue;
            else if (f.State is FetchState.Picked) due.Add(Later(now, r.UndoUntil, f.TryAt));
            else if (f.State is FetchState.Held && !r.Paused) due.Add(Later(now, r.UndoUntil, f.TryAt, r.HoldUntil));
            else if (f.State is FetchState.Handing) due.Add(Later(now, f.TryAt));
            else if (f.State is FetchState.Downloading)
            {
                if (f.PauseWanted is not null && f.PauseSentAt is null) due.Add(Later(now, f.TryAt));
                if (f.StalledAt is { } since) due.Add(since + StallLimit);
            }
        }

        if (r.OpenFor is not null && r.State is not RequestState.Asked && (r.Pieces.Count == 0 || r.Missing().Count > 0)) due.Add(Later(now, r.LookAt, r.HoldUntil));
        return due.Min();
    }

    static DateTimeOffset Later(DateTimeOffset at, params DateTimeOffset?[] others) => others.Aggregate(at, (a, b) => b > a ? b.Value : a);

    public static Stuck? Trouble(this Request r)
    {
        if (r.GoneAt is not null || r.State is RequestState.Asked || r.State.Finished()) return null;
        var active = r.Fetches.Where(Active).ToList();
        return active.Count == 0 ? r.Stuck : active.Where(f => f.Stuck is not null).Select(f => f.Stuck!).OrderBy(s => Array.IndexOf(Worst, s.Code) is var i && i < 0 ? Worst.Length : i).FirstOrDefault();
    }

    /// <summary>One honest number for all downloads together. What nothing was found for yet counts as much as an average episode, with nothing done.</summary>
    public static double Progress(this Request r)
    {
        if (r.State is RequestState.Ready) return 100;
        if (r.State is RequestState.Asked or RequestState.Declined) return 0;
        var parts = r.Parts();
        double size = parts.Sum(Weight), done = parts.Sum(f => Weight(f) * (f.State >= FetchState.Importing ? 100 : f.State is FetchState.Downloading ? f.Percent : 0));
        var pieces = parts.Sum(f => f.Brings.Count);
        return pieces == 0 ? 0 : Math.Round(done / (size + r.Missing().Count * size / pieces), 1);
    }

    /// <summary>Null when nobody can tell: something is stuck, paused, or not found yet.</summary>
    public static int? Minutes(this Request r)
    {
        var active = r.Fetches.Where(Active).ToList();
        if (r.State is not RequestState.Downloading || r.Paused || r.Missing().Count > 0 || active.Any(f => f.Stuck is not null || f.Paused)) return null;
        var rest = active.Where(f => f.State < FetchState.Importing).ToList();
        if (rest is [{ State: FetchState.Downloading, SecondsLeft: { } s }]) return Math.Max(1, (int)Math.Ceiling(s / 60d));
        var speed = rest.Sum(f => f.BytesPerSecond);
        return speed <= 0 ? null : (int)Math.Clamp(Math.Ceiling(rest.Sum(f => Weight(f) * (100 - f.Percent) / 100) / speed / 60), 1, int.MaxValue);
    }

    static double Weight(Fetch f) => Math.Max(1, f.Offer.Size);

    /// <summary>The release a page shows: the largest one under way, or the one that is here.</summary>
    public static Fetch? Main(this Request r) => r.Parts().OrderByDescending(Active).ThenByDescending(f => f.Offer.Size).FirstOrDefault();
}
