using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>What is wanted of a title, seen against the library and the calendar. Later is the first day something of it comes out, when some of it isn't yet.</summary>
public sealed record Resolved(TitleInfo Title, RequestWish Wish, IReadOnlyList<EpisodeRef> Pieces, IReadOnlyList<int> HereAlready, DateOnly? Later);

/// <summary>Reads the catalogue, the library and what the indexers had, and works out what a wish would get.</summary>
public sealed class Looker(Book book, ICatalogue catalogue, ILibrary library, IReleases releases, IDownloads downloads)
{
    /// <summary>An offer can be fetched for an hour. A little less, so it doesn't run out on the way.</summary>
    public static readonly TimeSpan Fresh = TimeSpan.FromMinutes(50);
    public static readonly RequestWish Usual = new([], [], null, [], StartWhen.Now, null, null);

    public Task<TitleInfo> Title(string id, CancellationToken cancel) => catalogue.Title(id, cancel);

    public async Task<HashSet<EpisodeRef>> Here(TitleInfo t, CancellationToken cancel)
    {
        var files = (await library.Of(t.Id, cancel))?.Files ?? [];
        return t.Kind is TitleKind.Movie ? files.Count > 0 ? [Planner.Movie] : [] : [.. files.SelectMany(f => f.Episodes)];
    }

    /// <summary>The episodes of a season, and which of them are out. Without the catalogue the numbers are all movo has.</summary>
    public async Task<IReadOnlyDictionary<int, IReadOnlyList<(EpisodeRef Ref, bool Out, DateOnly? Airs)>>> Episodes(TitleInfo t, IReadOnlyCollection<SeasonInfo> seasons, CancellationToken cancel)
    {
        var said = await catalogue.Episodes([.. seasons.Select(s => new SeasonRef(t.Id, s.Number))], cancel);
        cancel.ThrowIfCancellationRequested();
        return seasons.DistinctBy(s => s.Number).ToDictionary(s => s.Number, s => Episodes(s, said.GetValueOrDefault(new(t.Id, s.Number)) ?? []));
    }

    public async Task<IReadOnlyList<(EpisodeRef Ref, bool Out, DateOnly? Airs)>> Episodes(TitleInfo t, SeasonInfo s, CancellationToken cancel) => (await Episodes(t, [s], cancel))[s.Number];

    IReadOnlyList<(EpisodeRef Ref, bool Out, DateOnly? Airs)> Episodes(SeasonInfo s, IReadOnlyList<EpisodeInfo> all)
    {
        if (all.Count == 0) all = [.. Enumerable.Range(1, s.Episodes).Select(n => new EpisodeInfo(s.Number, n, "", s.Airs))];
        var today = book.Today;
        // An episode without a date is out when a later one is, or when the whole season has no dates and has begun
        var last = all.Where(e => e.Airs <= today).Select(e => e.Number).DefaultIfEmpty(0).Max();
        var undated = all.All(e => e.Airs is null) && s.Airs is { } first && first <= today;
        return [.. all.Select(e => (new EpisodeRef(s.Number, e.Number), e.Airs is null ? undated || e.Number < last : e.Airs <= today, e.Airs))];
    }

    public async Task<IReadOnlyDictionary<int, string>> Names(TitleInfo t, int season, CancellationToken cancel)
    {
        try { return (await catalogue.Episodes(t.Id, season, cancel)).DistinctBy(e => e.Number).ToDictionary(e => e.Number, e => e.Name); }
        catch (Problem) { return new Dictionary<int, string>(); }
    }

    public async Task<Resolved> Resolve(TitleInfo t, RequestWish wish, bool swap, CancellationToken cancel)
    {
        var today = book.Today;
        HashSet<EpisodeRef> here = swap ? [] : await Here(t, cancel);
        if (t.Kind is TitleKind.Movie)
        {
            var later = t.Released > today ? t.Released : null;
            return new(t, wish with { Seasons = [], Episodes = [] }, here.Count > 0 ? [] : [Planner.Movie], [], later);
        }

        List<int> seasons = [], gone = [];
        List<EpisodeRef> episodes = [], pieces = [];
        List<DateOnly?> dates = [];
        var single = wish.Episodes.Where(e => !wish.Seasons.Contains(e.Season)).ToLookup(e => e.Season);
        List<SeasonInfo> wanted = [.. t.Seasons.Where(s => wish.Seasons.Contains(s.Number) || single.Contains(s.Number)).OrderBy(s => s.Number)];
        var said = await Episodes(t, wanted, cancel);
        foreach (var s in wanted)
        {
            var all = said[s.Number];
            var asked = wish.Seasons.Contains(s.Number) ? all : [.. all.Where(e => single[s.Number].Contains(e.Ref))];
            var left = asked.Where(e => !here.Contains(e.Ref)).ToList();
            var whole = asked.Count == all.Count && left.Count == all.Count;
            // What is still to come of a season that is here so far is a matter of following it
            if (left.Count == 0 || (asked.Count == all.Count && left.Count < all.Count && left.All(e => !e.Out)))
            {
                gone.Add(s.Number);
                continue;
            }

            if (whole) seasons.Add(s.Number);
            else episodes.AddRange(left.Select(e => e.Ref));
            pieces.AddRange(left.Where(e => e.Out || !whole).Select(e => e.Ref));
            dates.AddRange(left.Where(e => !e.Out).Select(e => e.Airs));
        }

        return new(t, wish with { Seasons = seasons, Episodes = episodes }, pieces, gone, dates.Count == 0 ? null : dates.Min() ?? today.AddDays(7));
    }

    /// <summary>Which of these are out, and the first day another one comes.</summary>
    public async Task<(IReadOnlyList<EpisodeRef> Out, DateOnly? Next)> Out(TitleInfo t, IReadOnlyList<EpisodeRef> pieces, CancellationToken cancel)
    {
        if (t.Kind is TitleKind.Movie) return t.Released > book.Today ? ([], t.Released) : (pieces, null);
        var all = await Episodes(t, [.. pieces.Select(p => p.Season).Distinct().Select(n => t.Seasons.FirstOrDefault(s => s.Number == n) ?? new(n, 0, null))], cancel);
        var later = all.Values.SelectMany(e => e).Where(e => !e.Out && pieces.Contains(e.Ref)).ToList();
        return ([.. pieces.Except(later.Select(e => e.Ref))], later.Count == 0 ? null : later.Min(e => e.Airs) ?? book.Today.AddDays(7));
    }

    public static IReadOnlyList<int> AllSeasons(TitleInfo t) => [.. t.Seasons.Where(s => s.Number > 0).Select(s => s.Number)];

    /// <summary>
    /// The qualities a request can ask for, and the one that counts when nobody chose one for this title: the quality of the folder it goes into, or else the household's. This is
    /// the only place that knows the order. Folder is the one somebody chose for the request.
    /// </summary>
    public async Task<QualityChoices> Choices(TitleInfo t, string? folder, CancellationToken cancel)
    {
        var c = await releases.Choices(t.Kind, cancel);
        return await downloads.FolderOf(t, folder, cancel) is { QualityId: { } own } f && c.All.Any(q => q.Id == own) ? c with { Default = own, Folder = f.Path } : c;
    }

    /// <summary>The same for a request. When the catalogue can't say what it is about, the household's quality counts.</summary>
    public async Task<QualityChoices> Choices(Request r, CancellationToken cancel)
    {
        TitleInfo t;
        try { t = await Title(r.TitleId, cancel); }
        catch (Exception e) when (e is Problem or HttpRequestException) { return await releases.Choices(r.Kind, cancel); }
        return await Choices(t, r.Wish.FolderId, cancel);
    }

    /// <summary>The wish with the quality that counts written into it, to judge releases by. It is never saved like this, so a request follows its folder and the settings until somebody chooses.</summary>
    public async Task<RequestWish> Counts(TitleInfo t, RequestWish wish, CancellationToken cancel)
    {
        var c = await Choices(t, wish.FolderId, cancel);
        return c.All.Any(q => q.Id == wish.QualityId) ? wish : wish with { QualityId = c.Default };
    }

    /// <summary>What the look has for these episodes, judged by this wish. Refused and used-up releases are only left out for the engine.</summary>
    public IReadOnlyList<Weighed> Rank(TitleInfo t, IReadOnlyCollection<EpisodeRef> pieces, RequestWish wish, Look? look, IReadOnlySet<string>? without = null) =>
        look is null || pieces.Count == 0 ? [] : Planner.Rank(t, pieces, wish, without is null ? look.Offers : look.Offers.Where(o => !without.Contains(Planner.Key(o))), releases.Judge);

    public Forecast Forecast(TitleInfo t, IReadOnlyCollection<EpisodeRef> pieces, RequestWish wish, Look? look, IReadOnlySet<string> without, long? speed)
    {
        var ranked = Rank(t, pieces, wish, look, without);
        var plan = Planner.Choose(pieces, ranked);
        var size = plan.Size;
        return new(plan.Picks.MaxBy(p => p.Brings.Count)?.Offer, plan.Picks.Count, size, size > 0 ? Minutes(size, speed) : null, Planner.Listed(pieces, ranked, plan).Count, pieces.Count, plan.Short.Count);
    }

    public static int? Minutes(long size, long? speed) => speed is > 0 and var s ? (int)Math.Clamp(Math.Round(size / (double)s / 60), 1, int.MaxValue) : null;

    /// <summary>Asks the indexers one question. The answer is kept with the title, whoever wanted to know. When nobody answers nothing is kept, so it is asked again.</summary>
    public async Task<Found> Ask(TitleInfo t, Scope scope, CancellationToken cancel)
    {
        // The widest wish: every choice on the page is judged from the same answer
        Found found;
        try { found = await releases.Search(new(t, scope.Seasons, scope.Episodes, null, []), cancel); }
        catch (Exception e) when (e is Problem or HttpRequestException or TaskCanceledException && !cancel.IsCancellationRequested) { found = new([], 1, 0); }

        if (found.Asked > 0) await book.Heard(found.Answered > 0);
        if (found.Answered > 0) await book.Write(async db =>
        {
            var look = await db.Set<Look>().FindAsync([t.Id], cancel) ?? db.Add(new Look { TitleId = t.Id, At = book.Now }).Entity;
            if (look.Scopes.Count == 0) look.At = book.Now;
            look.Scopes = [.. look.Scopes.Union(scope.Marks)];
            look.Offers = [.. found.Offers.Concat(look.Offers).DistinctBy(o => (o.IndexerId, Planner.Key(o))).Take(500)];
            (look.Asked, look.Answered) = (found.Asked, found.Answered);
        }, cancel);
        return found;
    }

    /// <summary>For somebody who has the page open. An answer that is young enough is left alone.</summary>
    public async Task Peek(string titleId, IReadOnlyList<EpisodeRef> pieces, RequestWish wish, Eyes eyes, CancellationToken cancel)
    {
        var none = false;
        try
        {
            var t = await Title(titleId, cancel);
            var look = await book.Read(db => Of(db, titleId, cancel), cancel);
            if (look?.At < book.Now - Eyes.Old || (look?.At < book.Now - Fresh && !Seen(look, pieces)))
            {
                await Forget(titleId, cancel);
                look = null;
            }

            if (Planner.Next(t, pieces, wish, look?.Scopes ?? [], [], false) is { } scope) none = (await Ask(t, scope, cancel)).Asked == 0;
        }
        finally
        {
            eyes.Done(titleId, pieces, none);
            await book.Said();
        }
    }

    /// <summary>The indexers were asked about all of these.</summary>
    public static bool Seen(Look? look, IReadOnlyCollection<EpisodeRef> pieces) => look is not null && pieces.All(p => look.Scopes.Contains(p == Planner.Movie ? "m" : $"s{p.Season}+"));

    /// <summary>The next episode with a date.</summary>
    public async Task<EpisodeInfo?> Next(TitleInfo t, CancellationToken cancel)
    {
        foreach (var s in t.Seasons.Where(s => s.Number > 0).OrderByDescending(s => s.Number).Take(2).Reverse())
        {
            try { if ((await catalogue.Episodes(t.Id, s.Number, cancel)).Where(e => e.Airs > book.Today).MinBy(e => e.Airs) is { } next) return next; }
            catch (Problem) { return null; }
        }

        return null;
    }

    public Task Forget(string titleId, CancellationToken cancel) => book.Write(async db => { if (await db.Set<Look>().FindAsync([titleId], cancel) is { } old) db.Remove(old); }, cancel);

    public static Task<Look?> Of(Db db, string titleId, CancellationToken cancel) => db.Set<Look>().FirstOrDefaultAsync(l => l.TitleId == titleId, cancel);

    public static async Task<IReadOnlySet<string>> Refused(Db db, string titleId, CancellationToken cancel) => (await db.Set<Refusal>().Where(r => r.TitleId == titleId).Select(r => r.Key).ToListAsync(cancel)).ToHashSet();

    /// <summary>For another copy: what is here or was here once isn't another one.</summary>
    public static async Task<IReadOnlySet<string>> Had(Db db, string titleId, CancellationToken cancel) =>
        (await db.Requests().Where(x => x.TitleId == titleId).ToListAsync(cancel)).SelectMany(x => x.Fetches).Where(f => f.State is FetchState.Landed).Select(f => f.Key).Concat(await Refused(db, titleId, cancel)).ToHashSet();
}

/// <summary>Titles somebody has open on a screen, so movo looks what is out there before anybody says yes. It is careful: an old answer is used for hours, and there is a limit for an hour.</summary>
public sealed class Eyes(TimeProvider clock)
{
    public static readonly TimeSpan Old = TimeSpan.FromHours(12);
    static readonly TimeSpan Again = TimeSpan.FromMinutes(10);
    const int MostAnHour = 40;
    /// <summary>When a look ended and what it asked for, so one that brought nothing isn't repeated each time the page draws itself. None: there was no indexer to ask, so asking again costs nothing.</summary>
    readonly ConcurrentDictionary<string, (DateTimeOffset At, bool None, IReadOnlySet<EpisodeRef> Pieces)> done = new();
    readonly ConcurrentDictionary<string, (IReadOnlyList<EpisodeRef> Pieces, RequestWish Wish)> open = new();
    readonly ConcurrentQueue<DateTimeOffset> looks = new();

    public bool Looking(string titleId) => open.ContainsKey(titleId);
    public bool NoIndexer(string titleId) => done.TryGetValue(titleId, out var d) && d.None;

    /// <summary>False when there were too many already. Then the page says nothing instead of something untrue.</summary>
    public bool Want(string titleId, IReadOnlyList<EpisodeRef> pieces, RequestWish wish)
    {
        if (done.TryGetValue(titleId, out var d) && d.At > clock.GetUtcNow() - (d.None ? TimeSpan.FromMinutes(1) : Again) && (d.None || pieces.All(d.Pieces.Contains))) return false;
        while (looks.TryPeek(out var first) && first < clock.GetUtcNow().AddHours(-1)) looks.TryDequeue(out _);
        if (!open.ContainsKey(titleId))
        {
            if (looks.Count >= MostAnHour) return false;
            looks.Enqueue(clock.GetUtcNow());
        }

        open[titleId] = (pieces, wish);
        return true;
    }

    public IReadOnlyList<(string TitleId, IReadOnlyList<EpisodeRef> Pieces, RequestWish Wish)> All => [.. open.Select(o => (o.Key, o.Value.Pieces, o.Value.Wish))];
    /// <summary>A look counts only for what it asked for. When somebody chose more seasons meanwhile, that wish stays open.</summary>
    public void Done(string titleId, IReadOnlyList<EpisodeRef> pieces, bool none)
    {
        foreach (var (id, d) in done) if (d.At < clock.GetUtcNow() - Again) done.TryRemove(id, out _);
        done[titleId] = (clock.GetUtcNow(), none, done.TryGetValue(titleId, out var before) ? before.Pieces.Union(pieces).ToHashSet() : pieces.ToHashSet());
        if (open.TryGetValue(titleId, out var o) && ReferenceEquals(o.Pieces, pieces)) open.TryRemove(new(titleId, o));
    }

    public void Clear()
    {
        open.Clear();
        done.Clear();
    }
}
