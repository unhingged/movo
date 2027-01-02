using System.Diagnostics.CodeAnalysis;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>What each screen shows. Somebody who doesn't run movo gets plain words, and no names of releases, indexers or folders.</summary>
public sealed class Pages(Book book, Looker looker, Eyes eyes, ILibrary library, IDownloads downloads, IPeople people)
{
    // ---------- One request, in its different sizes ----------

    [return: NotNullIfNotNull(nameof(o))]
    static OfferView? Bare(OfferView? o) => o is null ? null : o with { Id = "", Name = "", IndexerId = "", IndexerName = "", Seeds = null, PublishedAt = null, Why = [], WhyNot = [], Score = 0, Facts = o.Facts with { Title = null, Group = null } };

    static Forecast Bare(Forecast f) => f with { Offer = Bare(f.Offer) };

    Stuck? Trouble(Request r, Folk folk, bool runs)
    {
        if (r.Trouble() is not { } s) return null;
        if (!runs) return Words.Plain(s, folk.Boss);
        // How long it has been standing still is only true at this moment
        if (s.Code is not StuckCode.Stalled || r.Fetches.Where(Course.Active).Min(f => f.StalledAt) is not { } since) return s;
        var m = (int)(book.Now - since).TotalMinutes;
        return s with { Text = $"No progress for {(m < 2 ? "a few minutes" : m < 60 ? $"{m} minutes" : Words.Many(m / 60, "hour"))}. At 6 hours movo takes the next best release by itself." };
    }

    /// <summary>A request that waits for a day looks the same whichever way movo remembers it.</summary>
    DateTimeOffset? Hold(Request r) => r.State.Finished() || r.State is RequestState.Asked ? null : r.HoldUntil > book.Now ? r.HoldUntil : r.State is RequestState.Approved && r.LookAt > book.Now ? r.LookAt : null;

    static IReadOnlyList<PersonRef> By(Request r, Folk folk) => [.. r.Askers.OrderBy(a => a.At).Select(a => folk.Ref(a.PersonId))];

    static RequestMore? More(Request r, Folk folk) => r.More is { } m ? new([.. m.By.Select(folk.Ref)], m.Seasons, m.Episodes, m.At) : null;

    RequestLine Line(Request r, Folk folk, bool runs) => new(
        r.Id, r.TitleId, r.Kind, r.TitleName, r.Year, By(r, folk), r.AskedAt, r.State, r.Progress(), r.Minutes(), Trouble(r, folk, runs), Hold(r), r.IsPaused(),
        r.Wish.Seasons, r.Wish.Episodes, r.DeclinedBecause, r.Followed, More(r, folk)) { Copy = Copy(r) };

    RequestView View(Request r, IReadOnlyList<Step> steps, Folk folk, bool runs) => new(
        r.Id, r.TitleId, r.Kind, r.TitleName, r.Year, By(r, folk), r.AskedAt, r.State, r.Progress(), r.Minutes(), Trouble(r, folk, runs), Hold(r), r.IsPaused(),
        r.Wish.Seasons, r.Wish.Episodes, r.Wish.QualityId, r.Wish.Languages, runs ? r.Main()?.Offer : Bare(r.Main()?.Offer), r.DeclinedBecause,
        [.. steps.Where(s => runs || s.Plain is not null).Select(s => new RequestStep(s.At, runs ? s.Text : s.Plain!))]) { Copy = Copy(r) };

    /// <summary>How far movo is with copying it into the library. Null when nothing has to be copied, or it isn't its turn.</summary>
    CopyingView? Copy(Request r) => r.State is not RequestState.Importing ? null : r.Parts().Select(f => f.DownloadId is { } id ? downloads.Copying(id) : null).FirstOrDefault(c => c is not null);

    // ---------- Lists ----------

    static readonly RequestState[] OnItsWay = [RequestState.Approved, RequestState.Searching, RequestState.Nothing, RequestState.Found, RequestState.Downloading, RequestState.Importing];

    static IQueryable<Request> Seen(Db db, Caller who, string? person) =>
        db.Requests().Where(r => r.GoneAt == null && (who.RunsMovo || r.Askers.Any(a => a.PersonId == who.Id)) && (person == null || r.Askers.Any(a => a.PersonId == person)));

    async Task<RequestGroup> Group(IQueryable<Request> of, int take, Folk folk, bool runs, CancellationToken cancel) =>
        new([.. (await of.Take(take).ToListAsync(cancel)).Select(r => Line(r, folk, runs))], await of.CountAsync(cancel));

    /// <summary>Take is for each group, so a household with thousands of finished requests still gets a short answer.</summary>
    public async Task<RequestLists> Lists(Caller who, string? person, int take, CancellationToken cancel)
    {
        take = Math.Clamp(take, 1, 500);
        var folk = await book.Folk(cancel);
        var me = await people.Get(who.Id, cancel) ?? throw Problem.NotAllowed();
        return await book.Read(async db =>
        {
            var all = Seen(db, who, person);
            return new RequestLists(
                await Group(all.Where(r => r.State == RequestState.Asked).OrderBy(r => r.AskedAt), take, folk, who.RunsMovo, cancel),
                await Group(all.Where(r => OnItsWay.Contains(r.State)).OrderByDescending(r => r.AskedAt), take, folk, who.RunsMovo, cancel),
                await Group(all.Where(r => r.State == RequestState.Ready).OrderByDescending(r => r.DoneAt), take, folk, who.RunsMovo, cancel),
                await Group(all.Where(r => r.State == RequestState.Declined).OrderByDescending(r => r.AskedAt), take, folk, who.RunsMovo, cancel),
                await Desk.Left(db, me, book.Now, cancel), folk.Boss,
                await all.OrderByDescending(r => r.OpenFor != null).ThenByDescending(r => r.AskedAt).Select(r => r.TitleId).FirstOrDefaultAsync(cancel));
        }, cancel);
    }

    /// <summary>For the page of a person: the newest things they asked for.</summary>
    public async Task<IReadOnlyList<RequestLine>> Newest(Caller who, string personId, CancellationToken cancel)
    {
        if (!who.RunsMovo && who.Id != personId) throw Problem.NotAllowed();
        var folk = await book.Folk(cancel);
        return await book.Read(async db => (IReadOnlyList<RequestLine>)[.. (await Seen(db, who, personId).OrderByDescending(r => r.AskedAt).Take(4).ToListAsync(cancel)).Select(r => Line(r, folk, who.RunsMovo))], cancel);
    }

    public async Task<IReadOnlyDictionary<string, int>> Left(IReadOnlyCollection<string> personIds, CancellationToken cancel)
    {
        var some = (await people.All(cancel)).Where(p => personIds.Contains(p.Id)).ToList();
        return await book.Read(db => Desk.Left(db, some, book.Now, cancel), cancel);
    }

    /// <summary>The numbers that move every few seconds. How far a title is may be known to the whole household; whose request it is, not.</summary>
    public Task<IReadOnlyList<RequestProgress>> Progress(Caller who, CancellationToken cancel) => book.Read(async db =>
        (IReadOnlyList<RequestProgress>)[.. (await db.Requests().Where(r => (r.State == RequestState.Downloading || r.State == RequestState.Importing) && r.GoneAt == null).ToListAsync(cancel))
            .Select(r => (Of: r, Copy: Copy(r)))
            .Where(r => r.Of.State is RequestState.Downloading || r.Copy is not null).Select(r => (Desk.Sees(who, r.Of)
                ? new RequestProgress(r.Of.Id, r.Of.TitleId, r.Of.Progress(), r.Of.Minutes(), r.Of.Parts().ToDictionary(f => f.Id, f => f.State >= FetchState.Importing ? 100 : f.Percent))
                : new("", r.Of.TitleId, r.Of.Progress(), r.Of.Minutes(), new Dictionary<string, double>())) with { Copy = r.Copy })], cancel);

    public async Task<RequestCounts> Counts(Caller who, CancellationToken cancel)
    {
        var waiting = await book.Read(db => db.Set<Request>().CountAsync(r => r.OpenFor != null && (r.State == RequestState.Asked || r.More != null), cancel), cancel);
        return new(waiting);
    }

    // ---------- What needs somebody ----------

    static readonly StuckCode[] Alone = [StuckCode.Stalled, StuckCode.Nothing, StuckCode.Sites];

    /// <summary>What somebody said is wrong. Not while another copy is on its way: when that one never comes, it is here again. Who said it also hears that it isn't solved when movo finds no good copy, which whoever runs movo sees at the request.</summary>
    static IQueryable<Wrong> Unsolved(Db db, string? saidBy = null) => db.Set<Wrong>().Where(w => w.DoneAt == null && (saidBy == null || w.PersonId == saidBy) && !db.Set<Request>().Any(r => r.OpenFor == w.TitleId && r.Swap && r.AskedAt >= w.At && (saidBy == null || r.State != RequestState.Nothing)));

    /// <summary>What waits for the download app, for space or for a check is for Downloads to say.</summary>
    public async Task<RequestNeeds> Needs(CancellationToken cancel)
    {
        var folk = await book.Folk(cancel);
        var (open, wrong) = await book.Read(async db => (
            await db.Requests().Where(r => OnItsWay.Contains(r.State) && r.GoneAt == null).OrderBy(r => r.AskedAt).ToListAsync(cancel),
            await Unsolved(db).OrderBy(w => w.At).ToListAsync(cancel)), cancel);
        return new([.. wrong.Select(w => new WrongView(w.Id, w.TitleId, w.TitleName, w.Kind, folk.Ref(w.PersonId), w.At))],
            [.. open.Select(r => Line(r, folk, true)).Where(r => r.Stuck is { } s && Alone.Contains(s.Code)).OrderBy(r => Array.IndexOf(Alone, r.Stuck!.Code))]);
    }

    public async Task<OverviewView> Overview(Caller who, CancellationToken cancel)
    {
        var lists = await Lists(who, null, 50, cancel);
        return new(lists.Waiting with { Lines = [.. lists.Waiting.Lines.Take(5)] }, lists.Moving, lists.Newest);
    }

    // ---------- The page of a request ----------

    public async Task<IReadOnlyList<AskEpisode>> Episodes(string titleId, int season, CancellationToken cancel)
    {
        var t = await looker.Title(titleId, cancel);
        var s = t.Seasons.FirstOrDefault(s => s.Number == season) ?? throw Problem.Missing("There is no such season.");
        var here = await looker.Here(t, cancel);
        var names = await looker.Names(t, season, cancel);
        return [.. (await looker.Episodes(t, s, cancel)).Select(e => new AskEpisode(e.Ref.Number, names.GetValueOrDefault(e.Ref.Number, ""), e.Out, here.Contains(e.Ref), e.Airs))];
    }

    async Task<IReadOnlyList<AskSeason>> Seasons(TitleInfo t, Request? r, CancellationToken cancel)
    {
        var here = await looker.Here(t, cancel);
        var l = new List<AskSeason>();
        List<SeasonInfo> seasons = [.. t.Seasons.Where(s => s.Number > 0 || here.Any(e => e.Season == 0) || r?.Wish.Seasons.Contains(0) == true).OrderBy(s => s.Number)];
        var said = await looker.Episodes(t, seasons, cancel);
        foreach (var s in seasons)
        {
            var all = said[s.Number];
            var have = all.Count(e => here.Contains(e.Ref));
            l.Add(new(s.Number, all.Count, all.Count(e => e.Out), have, r is not null && (r.Wish.Seasons.Contains(s.Number) || r.More?.Seasons.Contains(s.Number) == true), s.Airs, have == 0 ? [] : [.. all.Where(e => e.Out && !here.Contains(e.Ref)).Select(e => e.Ref.Number)]));
        }

        return l;
    }

    public async Task<RequestPage> Page(Caller who, string id, CancellationToken cancel)
    {
        var runs = who.RunsMovo;
        var (r, steps, talk, look, refused, pace) = await book.Read(async db =>
        {
            var r = await db.Find(id, cancel);
            if (r is null || !Desk.Sees(who, r)) throw Problem.Missing("This request is gone. It was cancelled or removed.");
            return (r, await db.Set<Step>().Where(s => s.RequestId == id).OrderBy(s => s.Id).ToListAsync(cancel), await db.Set<Question>().Where(q => q.RequestId == id).OrderBy(q => q.At).ToListAsync(cancel),
                await Looker.Of(db, r.TitleId, cancel), await Looker.Refused(db, r.TitleId, cancel), await Desk.Pace(db, cancel));
        }, cancel);
        var folk = await book.Folk(cancel);
        var t = await looker.Title(r.TitleId, cancel);
        var choices = await looker.Choices(t, r.Wish.FolderId, cancel);
        // The household can delete a quality of its own. The engine does the same when it gets there
        var lost = r.Wish.QualityId is { } quality && choices.All.All(q => q.Id != quality);
        if (lost) r.Wish = r.Wish with { QualityId = null };
        // What was asked for first may name another folder, and with it another quality
        var before = runs && r.Was is not null ? await looker.Counts(t, r.Was, cancel) : null;
        var first = r.Askers.OrderBy(a => a.At).FirstOrDefault()?.PersonId;
        var mine = r.Askers.Any(a => a.PersonId == who.Id);
        var open = runs ? r.Changeable() : r.State is RequestState.Asked;

        var all = r.Pieces.Count > 0 && !r.State.Finished() ? r.Pieces : (await looker.Resolve(t, r.Wish, r.Swap || r.State is RequestState.Ready, cancel)).Pieces;
        // Asked again when nobody looked yet, and for somebody who can take a release, when the old offers have run out
        var seen = Looker.Seen(look, all);
        var looking = r.Looking || eyes.Looking(r.TitleId);
        var (now, comes) = r.State.Finished() ? (all, null) : await looker.Out(t, all, cancel);
        if (now.Count > 0) comes = null;
        if (!looking && comes is null && all.Count > 0 && (r.State is RequestState.Asked or RequestState.Nothing || (runs && r.State is not (RequestState.Declined or RequestState.Importing))) && Hold(r) is null && (!seen || look!.At < book.Now - (runs ? Looker.Fresh : Eyes.Old)))
        {
            looking = eyes.Want(r.TitleId, all, r.Wish);
            if (looking) book.Wake();
        }

        Forecast Get(RequestWish wish, IReadOnlyList<EpisodeRef>? pieces = null)
        {
            var f = looker.Forecast(t, pieces ?? all, wish.QualityId is null ? wish with { QualityId = choices.Default } : wish, look, refused, pace);
            return runs ? f : Bare(f);
        }

        Forecast? gets = null, asked = null;
        List<QualityEffect> qualities = [];
        List<LanguageEffect> languages = [];
        List<RequestFix> fixes = [];
        if (open && seen)
        {
            gets = Get(r.Wish);
            qualities = [.. choices.All.Select(q => new QualityEffect(q.Id, Get(r.Wish with { QualityId = q.Id })))];
            languages = [new(null, Get(r.Wish with { Languages = [] })), .. choices.Languages.Select(l => new LanguageEffect(l, Get(r.Wish with { Languages = [l] })))];
            if (before is not null) asked = Get(before, (await looker.Resolve(t, before, r.Swap, cancel)).Pieces);
            if (gets.Offer is null && gets.Found > 0)
            {
                // Which single choice, given up, gets something? Only then two at once
                var others = choices.All.Select(q => q.Id).Where(q => q != (r.Wish.QualityId ?? choices.Default)).ToList();
                if (r.Wish.Languages.Count > 0 && languages[0].Forecast.Offer is not null) fixes.Add(new(null, true, languages[0].Forecast));
                fixes.AddRange(others.Select(q => new RequestFix(q, false, qualities.First(x => x.QualityId == q).Forecast)).Where(f => f.Forecast.Offer is not null));
                if (fixes.Count == 0 && r.Wish.Languages.Count > 0) fixes.AddRange(others.Select(q => new RequestFix(q, true, Get(r.Wish with { QualityId = q, Languages = [] }))).Where(f => f.Forecast.Offer is not null));
            }
        }

        string? goes = null;
        long? free = null;
        IReadOnlyList<FolderChoice> folders = [];
        if (runs)
        {
            folders = [.. (await library.Folders(cancel)).Where(f => f.Kind == r.Kind).Select(f => new FolderChoice(f.Id, f.Path))];
            var room = await downloads.RoomFor(r.Kind, gets?.Size ?? 0, cancel);
            goes = folders.FirstOrDefault(f => f.Id == r.Wish.FolderId)?.Path ?? room.Folder;
            free = goes == room.Folder ? room.Free : null;
            if (r.State is RequestState.Ready && (await library.Of(r.TitleId, cancel))?.Files.Select(f => f.Path).FirstOrDefault() is { } path) goes = path[..Math.Max(0, path.LastIndexOfAny(['/', '\\']))];
        }

        // A film from before movo: what another copy would replace, or that it stays beside it
        OldFile? old = null;
        var (stays, both) = (false, (string?)null);
        if (runs && r.Kind is TitleKind.Movie && (r.State is RequestState.Ready || r.Swap) && (await library.Of(r.TitleId, cancel))?.Files is { Count: > 0 } held)
        {
            old = await downloads.FromBefore(r.TitleId, cancel) is { } film ? new(film.Path, film.Size, film.ChangedAt) : null;
            stays = old is null && (await downloads.Ours([.. held.Select(f => f.Path)], cancel)).Count < held.Count;
            both = r.State is RequestState.Ready && held.Count > 1 ? r.Both : null;
        }

        var ranked = looker.Rank(t, all, r.Wish.QualityId is null ? r.Wish with { QualityId = choices.Default } : r.Wish, look);
        var listed = Planner.Listed(all, ranked, Planner.Choose(all, [.. ranked.Where(w => !refused.Contains(Planner.Key(w.Offer)))]));
        AsksLeft? left = null;
        if (first is not null && await people.Get(first, cancel) is { } asker && (runs || first == who.Id)) left = await book.Read(db => Desk.Left(db, asker, book.Now, cancel), cancel);
        return new(
            View(r, steps, folk, runs), mine, open, runs ? !r.State.Finished() : mine && (r.Askers.Count > 1 ? !r.State.Finished() : Desk.MayWithdraw(r)), r.UndoBy == who.Id && r.UndoUntil > book.Now, r.Followed, r.Swap, folk.Boss, r.Note, left, More(r, folk),
            runs ? r.Wish : r.Wish with { FolderId = null }, runs ? r.Was : null, t.Kind is TitleKind.Series ? await Seasons(t, r, cancel) : [], choices, folders,
            new(looking, look?.At, listed.Count, look?.Asked ?? 0, look?.Answered ?? 0, r.State is RequestState.Nothing ? r.LookAt : null, look is null && eyes.NoIndexer(r.TitleId)),
            gets, asked, qualities, languages, fixes, runs && seen ? [.. listed.Select(w => refused.Contains(Planner.Key(w.Offer)) ? w.Offer with { Fits = false, WhyNot = [.. w.Offer.WhyNot, "movo tried this one already"] } : w.Offer).OrderByDescending(o => o.Fits).Take(100)] : [],
            Parts(r, folk, runs), [.. talk.Select(q => new RequestTalk(q.Id, folk.Ref(q.FromId), folk.Ref(q.ToId), q.Text, q.Yes, q.Answer, q.At))],
            runs && first is not null && first != who.Id && !r.State.Finished() && talk.All(q => q.Answer is not null) ? Desk.Questions(r, choices) : [], pace, goes, free, comes, runs && !r.State.Finished() ? r.FileProblem : null, lost && !r.State.Finished(), old, stays, both);
    }

    static IReadOnlyList<RequestPart> Parts(Request r, Folk folk, bool runs) => [.. r.Parts().Select(f =>
    {
        var seasons = f.Brings.GroupBy(b => b.Season).Where(g => g.Key > 0 && r.Wish.Seasons.Contains(g.Key) && r.Pieces.Where(p => p.Season == g.Key).All(g.Contains)).Select(g => g.Key).ToList();
        return new RequestPart(f.Id, seasons, [.. f.Brings.Where(b => b != Planner.Movie && !seasons.Contains(b.Season))],
            f.State switch { FetchState.Downloading => RequestState.Downloading, FetchState.Importing => RequestState.Importing, FetchState.Landed => RequestState.Ready, _ => RequestState.Found },
            f.State >= FetchState.Importing ? 100 : f.Percent, f.Stuck is null ? null : runs ? f.Stuck : Words.Plain(f.Stuck, folk.Boss), runs && f.Stuck?.Code is StuckCode.Check ? f.CheckId : null, f.Offer.Size, runs ? f.Offer : null);
    })];

    /// <summary>Somebody wants to see what else there is. The indexers are only asked when somebody says so, or when the page needs it.</summary>
    public async Task LookAgain(string id, CancellationToken cancel)
    {
        var r = await book.Read(db => db.Find(id, cancel), cancel) ?? throw Problem.Missing("This request is gone. It was cancelled or removed.");
        var t = await looker.Title(r.TitleId, cancel);
        var pieces = r.Pieces.Count > 0 ? r.Pieces : (await looker.Resolve(t, r.Wish, true, cancel)).Pieces;
        if (pieces.Count == 0) throw new Problem("not-out", "None of this is out yet.");
        if (!eyes.Want(r.TitleId, pieces, r.Wish)) throw new Problem("often", "movo asked the indexers a moment ago. Try again in a few minutes.");
        await looker.Forget(r.TitleId, cancel);
        book.Wake();
    }

    // ---------- On a title page ----------

    /// <summary>Look: somebody has the page of this title open, so movo may ask the indexers what there is.</summary>
    public async Task<TitleAsk> Title(Caller who, string titleId, bool look, CancellationToken cancel)
    {
        var t = await looker.Title(titleId, cancel);
        var me = await people.Get(who.Id, cancel) ?? throw Problem.NotAllowed();
        var folk = await book.Folk(cancel);
        var (r, last, left, seen, refused, pace) = await book.Read(async db => (
            await db.Open(titleId, cancel),
            await db.Set<Request>().Where(r => r.TitleId == titleId && r.GoneAt == null && r.Askers.Any(a => a.PersonId == who.Id)).OrderByDescending(r => r.AskedAt).FirstOrDefaultAsync(cancel),
            await Desk.Left(db, me, book.Now, cancel), await Looker.Of(db, titleId, cancel), await Looker.Refused(db, titleId, cancel), await Desk.Pace(db, cancel)), cancel);
        var viewer = me.Role is Role.Viewer;
        var rest = await looker.Resolve(t, Looker.Usual with { Seasons = Looker.AllSeasons(t) }, false, cancel);
        var here = t.Kind is TitleKind.Movie ? rest.Pieces.Count == 0 : rest.Wish is { Seasons.Count: 0, Episodes.Count: 0 };
        Forecast? f = null;
        var looking = false;
        if (!viewer && r is null && rest.Pieces.Count > 0 && rest.Later is null)
        {
            if (Looker.Seen(seen, rest.Pieces)) f = looker.Forecast(t, rest.Pieces, await looker.Counts(t, rest.Wish, cancel), seen, refused, pace);
            if (look && (f is null || seen!.At < book.Now - Eyes.Old))
            {
                looking = eyes.Want(titleId, rest.Pieces, rest.Wish);
                if (looking) book.Wake();
            }
        }

        else if (!viewer && r is { Pieces.Count: > 0 })
        {
            // What is coming: the release that was picked, or what movo would pick now
            var has = r.Parts().Where(p => p.Offer.Size > 0).ToList();
            if (has.Count > 0) f = new(has.MaxBy(p => p.Brings.Count)!.Offer, has.Count, has.Sum(p => p.Offer.Size), r.Minutes(), has.Count, r.Pieces.Count, r.Pieces.Except(has.SelectMany(p => p.Brings)).Count());
            else if (Looker.Seen(seen, r.Pieces)) f = looker.Forecast(t, r.Pieces, await looker.Counts(t, r.Wish, cancel), seen, refused, pace);
            else if (look && r.State is RequestState.Asked && (await looker.Out(t, r.Pieces, cancel)).Item1.Count > 0)
            {
                looking = eyes.Want(titleId, r.Pieces, r.Wish);
                if (looking) book.Wake();
            }
        }

        var mine = r is not null && r.Askers.Any(a => a.PersonId == who.Id);
        var no = r is null && last?.State is RequestState.Declined;
        return new(titleId, t.Kind, t.Name, t.Year, !viewer, !who.RunsMovo && !me.SkipsApproval, folk.Boss, here, t.Kind is TitleKind.Movie && t.Released > book.Today ? t.Released : null,
            r is null ? null : new(Desk.Sees(who, r) ? r.Id : null, r.State, r.Progress(), r.Minutes(), Trouble(r, folk, who.RunsMovo), Hold(r), r.IsPaused(), By(r, folk), r.Wish.Seasons, r.Wish.Episodes, r.Swap),
            mine, mine && (r!.Askers.Count > 1 || Desk.MayWithdraw(r)), no, no ? last!.DeclinedBecause : null, left, t.Kind is TitleKind.Series ? await Seasons(t, r, cancel) : [],
            f is null ? null : who.RunsMovo ? f : Bare(f), looking, who.RunsMovo ? await looker.Choices(t, null, cancel) : null);
    }

    public async Task<WrongPage> Wrong(Caller who, string titleId, CancellationToken cancel)
    {
        var files = (await library.Of(titleId, cancel))?.Files ?? [];
        var folk = await book.Folk(cancel);
        var (all, mine, busy) = await book.Read(async db => (await Unsolved(db).Where(w => w.TitleId == titleId).OrderBy(w => w.At).ToListAsync(cancel), await Unsolved(db, who.Id).AnyAsync(w => w.TitleId == titleId, cancel), await db.Set<Request>().AnyAsync(r => r.OpenFor == titleId, cancel)), cancel);
        return new(titleId, files.Count > 0, mine, folk.Boss, [.. all.Where(w => who.RunsMovo || w.PersonId == who.Id).Select(w => new WrongView(w.Id, titleId, w.TitleName, w.Kind, folk.Ref(w.PersonId), w.At))], busy, files.Max(f => f.Facts.Resolution), files.Sum(f => f.Size));
    }

    // ---------- For the other parts ----------

    /// <summary>The unfinished requests for these titles, without anything only some people may see.</summary>
    public async Task<IReadOnlyDictionary<string, RequestView>> Open(IReadOnlyCollection<string> titleIds, CancellationToken cancel)
    {
        if (titleIds.Count == 0) return new Dictionary<string, RequestView>();
        var folk = await book.Folk(cancel);
        return (await book.Read(db => db.Requests().Where(r => r.OpenFor != null && titleIds.Contains(r.OpenFor)).ToListAsync(cancel), cancel)).ToDictionary(r => r.TitleId, r => View(r, [], folk, false));
    }
}

/// <summary>For the other parts. A singleton, because some of them are.</summary>
public sealed class OpenRequests(IServiceScopeFactory scopes, Book book) : IRequests
{
    public async Task<IReadOnlyDictionary<string, RequestView>> Open(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<Pages>().Open(titleIds, cancel);
    }

    public async Task Decide(string requestId, string personId, bool approve, string about, CancellationToken cancel = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<Desk>().Decide(personId, requestId, approve, about, cancel);
    }

    public async Task<IReadOnlyDictionary<string, int>> Left(IReadOnlyCollection<string> personIds, CancellationToken cancel = default)
    {
        await using var scope = scopes.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<Pages>().Left(personIds, cancel);
    }

    public async Task<IReadOnlyDictionary<string, IReadOnlyList<string>>> Askers(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default) => await book.Read(async db =>
    {
        var asked = await db.Set<Request>().Where(r => titleIds.Contains(r.TitleId) && r.GoneAt == null && r.State != RequestState.Declined).Join(db.Set<Asker>(), r => r.Id, a => a.RequestId, (r, a) => new { r.TitleId, a.PersonId }).ToListAsync(cancel);
        var follow = await db.Set<Follow>().Where(f => titleIds.Contains(f.TitleId)).ToListAsync(cancel);
        return asked.Select(a => (a.TitleId, a.PersonId)).Concat(follow.SelectMany(f => f.Tell.Select(p => (f.TitleId, PersonId: p)))).GroupBy(a => a.TitleId).ToDictionary(g => g.Key, g => (IReadOnlyList<string>)[.. g.Select(a => a.PersonId).Distinct()]);
    }, cancel);

    public Task Log(string titleId, string runs, string plain, CancellationToken cancel = default) => book.Write(async db =>
    {
        // Only its number is needed. Loaded without its downloads and followed, it would count as unfinished and be told once more
        if (await db.Set<Request>().AsNoTracking().Where(r => r.TitleId == titleId && r.GoneAt == null && r.State != RequestState.Declined).OrderByDescending(r => r.AskedAt).FirstOrDefaultAsync(cancel) is { } r) db.Log(r, book.Now, runs, plain);
    }, cancel);
}

public sealed class RequestHealth(Engine engine, Book book) : IHealth
{
    static readonly TimeSpan Late = TimeSpan.FromMinutes(5);
    readonly DateTimeOffset since = book.Now;

    public Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<HealthLine>>(book.Now - (engine.Round ?? since) <= Late ? [] :
        [new("requests", HealthLevel.Broken, "Requests are standing still", "movo hasn't looked at them for a while. Start movo again.", null, HealthGroup.Safety)]);

    /// <summary>One round now, so Look says whether requests move.</summary>
    public async Task Check(CancellationToken cancel = default)
    {
        var last = engine.Round;
        book.Wake();
        for (var i = 0; i < 40 && engine.Round == last; i++) await Task.Delay(250, cancel);
    }
}
