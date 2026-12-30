using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>What people do to a request, and whether they may. Every rule about rights is in here, never only on a screen.</summary>
public sealed class Desk(Book book, Looker looker, Eyes eyes, IReleases releases, IDownloads downloads, ILibrary library, IPeople people, TimeProvider clock)
{
    const int LongestText = 300;
    static Problem Gone => Problem.Missing("This request is gone. It was cancelled or removed.");

    // ---------- Who may ----------

    public static bool Sees(Caller who, Request r) => who.RunsMovo || r.Askers.Any(a => a.PersonId == who.Id);

    /// <summary>Somebody else's request looks the same as one that never was.</summary>
    static async Task<Request> Mine(Db db, Caller who, string id, CancellationToken cancel) =>
        await db.Find(id, cancel) is { } r && Sees(who, r) ? r : throw Gone;

    static void Run(Caller who)
    {
        if (!who.RunsMovo) throw Problem.NotAllowed();
    }

    static TimeSpan Span(Limit limit) => limit.Per is LimitPer.Week ? TimeSpan.FromDays(7) : TimeSpan.FromDays(30);
    /// <summary>What counts against a limit. A declined or withdrawn request doesn't.</summary>
    static IQueryable<Request> Counted(Db db, DateTimeOffset from) => db.Set<Request>().Where(r => r.GoneAt == null && r.State != RequestState.Declined && r.AskedAt > from);

    /// <summary>The same number for several people at once. Whoever has no limit isn't in it.</summary>
    public static async Task<IReadOnlyDictionary<string, int>> Left(Db db, IReadOnlyList<PersonView> all, DateTimeOffset now, CancellationToken cancel)
    {
        var some = all.Where(p => p.Limit is not null && !Folk.Runs(p.Role)).ToDictionary(p => p.Id, p => p.Limit!);
        if (some.Count == 0) return new Dictionary<string, int>();
        var ids = some.Keys.ToList();
        var used = await Counted(db, now - some.Values.Max(Span)).Where(r => r.AskedBy != null && ids.Contains(r.AskedBy)).Select(r => new { r.AskedBy, r.AskedAt }).ToListAsync(cancel);
        return some.ToDictionary(p => p.Key, p => Math.Max(0, p.Value.Count - used.Count(u => u.AskedBy == p.Key && u.AskedAt > now - Span(p.Value))));
    }

    public static async Task<AsksLeft> Left(Db db, PersonView p, DateTimeOffset now, CancellationToken cancel)
    {
        if (p.Limit is not { } limit || Folk.Runs(p.Role)) return new(null, null, null);
        var span = Span(limit);
        var used = await Counted(db, now - span).Where(r => r.AskedBy == p.Id).OrderBy(r => r.AskedAt).Select(r => r.AskedAt).ToListAsync(cancel);
        var left = Math.Max(0, limit.Count - used.Count);
        return new(left, limit, left > 0 || limit.Count == 0 ? null : used[used.Count - limit.Count] + span);
    }

    /// <summary>"Seasons 1 and 2". Nothing for a movie.</summary>
    public static string? Part(Request r) => Words.What(r.Wish.Seasons, r.Wish.Episodes) is { Length: > 0 } what ? Words.Cap(what) : null;

    /// <summary>"Movie, 2023", "Series, 2022, seasons 1 and 2"</summary>
    internal static string Kind(Request r, string? part) => string.Join(", ", new[] { r.Kind is TitleKind.Movie ? "Movie" : "Series", r.Year?.ToString(), part is null ? null : char.ToLowerInvariant(part[0]) + part[1..] }.OfType<string>());

    // ---------- Asking ----------

    public async Task<AskAnswer> Ask(Caller who, AskFor ask, CancellationToken cancel)
    {
        var me = await people.Get(who.Id, cancel) ?? throw Problem.NotAllowed();
        if (me.Role is Role.Viewer) throw Problem.NotAllowed("Your account can look around and watch, but not ask.");
        var t = await looker.Title(ask.TitleId, cancel);
        Known(t, ask.Seasons, ask.Episodes);
        var all = ask.Seasons is not { Count: > 0 } && ask.Episodes is not { Count: > 0 };
        var choices = await looker.Choices(t, null, cancel);
        if (who.RunsMovo) Quality(choices, ask.QualityId);
        var want = await looker.Resolve(t, Looker.Usual with { Seasons = all ? Looker.AllSeasons(t) : [.. (ask.Seasons ?? []).Distinct()], Episodes = [.. (ask.Episodes ?? []).Distinct()], QualityId = who.RunsMovo ? ask.QualityId : null }, false, cancel);
        if (t.Kind is TitleKind.Movie ? want.Pieces.Count == 0 : want.Wish is { Seasons.Count: 0, Episodes.Count: 0 }) throw new Problem("here", $"{(t.Kind is TitleKind.Movie || all ? t.Name : Words.Cap(Words.What(ask.Seasons ?? [], ask.Episodes ?? [])))} is in the library already.");
        var folk = await book.Folk(cancel);
        var yes = who.RunsMovo || me.SkipsApproval;

        return await book.Write(async db =>
        {
            var now = book.Now;
            if (await db.Open(t.Id, cancel) is { } r) return await Join(db, r, who, want, yes, folk, now, cancel);
            if (await Left(db, me, now, cancel) is { Count: 0, Limit: { } limit } left)
                throw new Problem("limit", $"No requests left this {(limit.Per is LimitPer.Week ? "week" : "month")}. {(left.FreesAt is { } at ? $"The next one frees up {Words.Day(Local(at), book.Today)}." : "Whoever runs movo can change that.")}");

            r = new() { Id = Ids.New(), TitleId = t.Id, Kind = t.Kind, TitleName = t.Name, Year = t.Year, AskedAt = now, AskedBy = who.Id, Wish = want.Wish, Pieces = want.Pieces, State = RequestState.Asked, OpenFor = t.Id, Rest = Rest(want) };
            r.Askers.Add(new() { RequestId = r.Id, PersonId = who.Id, At = now });
            await Undo.Keep(db, r, who.Id, now, existed: false, cancel);
            db.Add(r);
            db.Log(r, now, $"{who.Name} asked for it", $"{who.Name} asked for it");
            if (yes) Start(db, r, now, "Approved without asking", "No approval needed");
            else db.Tell(r, now, NoteKind.Asked, folk.Admins, $"{who.Name} asks for {t.Name}", more: Part(r), line: Kind(r, Part(r)));
            return new AskAnswer(r.Id, yes ? AskOutcome.Started : AskOutcome.Asked);
        }, cancel);
    }

    /// <summary>One open request for a title: a second person joins it, and more seasons are added to it. What needs a yes waits for one, also when the rest is on its way.</summary>
    async Task<AskAnswer> Join(Db db, Request r, Caller who, Resolved want, bool yes, Folk folk, DateTimeOffset now, CancellationToken cancel)
    {
        var mine = r.Askers.Any(a => a.PersonId == who.Id);
        var seasons = want.Wish.Seasons.Except(r.Wish.Seasons).ToList();
        var episodes = want.Wish.Episodes.Where(e => !r.Wish.Seasons.Contains(e.Season)).Except(r.Wish.Episodes).ToList();
        var asked = r.More is { } m && seasons.All(m.Seasons.Contains) && episodes.All(e => m.Episodes.Contains(e) || m.Seasons.Contains(e.Season));
        var more = seasons.Count + episodes.Count > 0 && (yes || !asked);
        var approves = yes && r.State is RequestState.Asked;
        if (mine && !more && !approves) return new(r.Id, AskOutcome.Already);

        await Undo.Keep(db, r, who.Id, now, cancel: cancel);
        if (!mine)
        {
            r.Askers.Add(new() { RequestId = r.Id, PersonId = who.Id, At = now });
            db.Log(r, now, $"{who.Name} asked for it too", $"{who.Name} asked for it too");
        }

        if (more)
        {
            var (what, before) = (Words.What(seasons, episodes), r.Waits());
            if (yes || r.State is RequestState.Asked)
            {
                Merge(r, seasons, episodes, want);
                db.Log(r, now, $"{who.Name} added {what}", $"{who.Name} added {what}");
                if (r.State is not RequestState.Asked) Again(r);
                else if (!yes) await db.Grew(r, before, who.Id, now, cancel);
            }
            else
            {
                r.More = new([.. (r.More?.By ?? []).Append(who.Id).Distinct()], [.. (r.More?.Seasons ?? []).Union(seasons).Order()], [.. (r.More?.Episodes ?? []).Union(episodes)], r.More?.At ?? now);
                db.Log(r, now, $"{who.Name} asked for {what} too", $"{who.Name} asked for {what} too");
                if (before is not { Seasons.Count: 0, Episodes.Count: 0 }) await db.Grew(r, before, who.Id, now, cancel);
                else db.Tell(r, now, NoteKind.Asked, folk.Admins, $"{who.Name} asks for {what} of {r.TitleName}", line: Kind(r, Words.What(r.More.Seasons, r.More.Episodes)));
            }
        }

        if (approves) Start(db, r, now, $"{who.Name} doesn't need approval, so it starts", "No approval needed");
        return new(r.Id, mine ? AskOutcome.Added : AskOutcome.Joined);
    }

    void Merge(Request r, IReadOnlyList<int> seasons, IReadOnlyList<EpisodeRef> episodes, Resolved want)
    {
        var all = r.Wish.Seasons.Union(seasons).Order().ToList();
        r.Wish = r.Wish with { Seasons = all, Episodes = [.. r.Wish.Episodes.Union(episodes).Where(e => !all.Contains(e.Season)).OrderBy(e => e.Season).ThenBy(e => e.Number)] };
        r.Rest ??= Rest(want);
        r.Pieces = [.. r.Pieces.Union(want.Pieces.Where(p => seasons.Contains(p.Season) || episodes.Contains(p))).OrderBy(p => p.Season).ThenBy(p => p.Number)];
    }

    /// <summary>A season that is still running comes as far as it is out. The rest is fetched by following the series.</summary>
    DateOnly? Rest(Resolved want) => want.Later is not null && want.Wish.Seasons.Count > 0 ? book.Today : null;

    /// <summary>The engine looks again from the start, with whatever changed.</summary>
    static void Again(Request r)
    {
        r.Turn++;
        (r.Looking, r.Stuck, r.LookAt, r.Looks) = (false, null, null, 0);
    }

    static void Known(TitleInfo t, IReadOnlyList<int>? seasons, IReadOnlyList<EpisodeRef>? episodes)
    {
        if (seasons is { Count: > 200 } || episodes is { Count: > 2000 }) throw new Problem("seasons", "That is too much for one request.", "seasons");
        if ((seasons ?? []).Concat((episodes ?? []).Select(e => e.Season)).FirstOrDefault(s => t.Seasons.All(x => x.Number != s), -1) is >= 0 and var s) throw new Problem("seasons", t.Kind is TitleKind.Movie ? "A movie has no seasons." : $"{t.Name} has no season {s}.", "seasons");
    }

    static void Quality(QualityChoices c, string? id)
    {
        if (!string.IsNullOrEmpty(id) && c.All.All(q => q.Id != id)) throw new Problem("quality", "This quality isn't there any more. Choose another one.", "qualityId");
    }

    // ---------- Yes and no ----------

    /// <summary>Somebody said yes. From here on the engine goes on by itself.</summary>
    void Start(Db db, Request r, DateTimeOffset now, string text, string plain)
    {
        r.State = RequestState.Approved;
        r.DeclinedBecause = null;
        Again(r);
        db.Log(r, now, text, plain);
        var hold = r.Wish.Start switch { StartWhen.Tonight => Tonight(now), StartWhen.At => r.Wish.StartAt, _ => null };
        r.HoldUntil = hold > now ? hold : null;
        if (hold > now) db.Log(r, now, $"Waits until {TimeZoneInfo.ConvertTime(hold.Value, clock.LocalTimeZone):H:mm}", null);
    }

    DateOnly Local(DateTimeOffset at) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, clock.LocalTimeZone).DateTime);

    /// <summary>The next one o'clock at night.</summary>
    public DateTimeOffset Tonight(DateTimeOffset now) => book.At(Local(now), new(1, 0)) is var at && at > now ? at : book.At(Local(now).AddDays(1), new(1, 0));

    /// <summary>Approve or Decline, pressed in a message. The page shows what became of a request before it offers a button. A message can be days old, so here an answer that was given stays.</summary>
    public async Task Decide(string personId, string id, bool approve, string about, CancellationToken cancel)
    {
        var p = await people.Get(personId, cancel) ?? throw Problem.NotAllowed();
        var who = new Caller(p.Id, p.Name, p.Role, "");
        await (approve ? Approve(who, id, cancel, true, about) : Decline(who, id, null, cancel, true, about));
    }

    static void Unanswered(Request r, string? about)
    {
        if (r.State is RequestState.Asked || r.More is not null)
        {
            if (about != r.About()) throw new Problem("changed", "This request has changed. Open movo to see what it asks for now.");
            return;
        }

        throw new Problem("answered", r.State switch { RequestState.Declined => $"{r.TitleName} was declined already.", RequestState.Ready => $"{r.TitleName} is ready to watch already.", _ => $"{r.TitleName} was approved already." });
    }

    public async Task Approve(Caller who, string id, CancellationToken cancel, bool first = false, string? about = null)
    {
        Run(who);
        var r0 = await book.Read(db => db.Find(id, cancel), cancel) ?? throw Gone;
        var want = await Count(r0, cancel);
        var more = r0.More is { } m ? await looker.Resolve(await looker.Title(r0.TitleId, cancel), Looker.Usual with { Seasons = m.Seasons, Episodes = m.Episodes }, false, cancel) : null;
        await book.Write(async db =>
        {
            var r = await Mine(db, who, id, cancel);
            if (first) Unanswered(r, about);
            var now = book.Now;
            if (r.State is RequestState.Asked or RequestState.Declined)
            {
                if (r.State is RequestState.Declined) await Alone(db, r, cancel);
                await Undo.Keep(db, r, who.Id, now, cancel: cancel);
                // Episodes may have come out since somebody asked
                if (want is not null && r.Turn == r0.Turn) (r.Pieces, r.Rest) = (want.Pieces, Rest(want));
                Start(db, r, now, $"{who.Name} approved it", $"{who.Name} approved it");
                db.Tell(r, now, NoteKind.Approved, Others(r, who), $"{r.TitleName} is approved", more: Part(r));
            }
            else if (r.More is { } wants && more is not null)
            {
                await Undo.Keep(db, r, who.Id, now, cancel: cancel);
                var what = Words.What(wants.Seasons, wants.Episodes);
                r.More = null;
                Merge(r, more.Wish.Seasons, more.Wish.Episodes, more);
                Again(r);
                db.Log(r, now, $"{who.Name} approved {what} too", $"{who.Name} approved {what} too");
                db.Tell(r, now, NoteKind.Approved, wants.By.Where(p => p != who.Id), $"{Words.Cap(what)} of {r.TitleName} {(wants.Seasons.Count + wants.Episodes.Count == 1 ? "is" : "are")} approved", line: $"{Words.Cap(what)} {(wants.Seasons.Count + wants.Episodes.Count == 1 ? "is" : "are")} approved");
            }
        }, cancel);
    }

    static IEnumerable<string> Others(Request r, Caller who) => r.Askers.Select(a => a.PersonId).Where(p => p != who.Id);

    /// <summary>What is wanted, counted again. Null when the catalogue doesn't answer, or when all of it has arrived some other way.</summary>
    async Task<Resolved?> Count(Request r, CancellationToken cancel)
    {
        try { return await looker.Resolve(await looker.Title(r.TitleId, cancel), r.Wish, r.Swap, cancel) is var w && (w.Pieces.Count > 0 || w.Wish.Seasons.Count > 0) ? w : null; }
        catch (Problem) { return null; }
    }

    static async Task Alone(Db db, Request r, CancellationToken cancel)
    {
        if (await db.Set<Request>().AnyAsync(x => x.OpenFor == r.TitleId && x.Id != r.Id, cancel)) throw new Problem("open", $"There is another request for {r.TitleName} on its way already. Open that one instead.");
    }

    public Task Decline(Caller who, string id, string? reason, CancellationToken cancel, bool first = false, string? about = null) => book.Write(async db =>
    {
        Run(who);
        var why = Text(reason, "reason");
        var r = await Mine(db, who, id, cancel);
        if (first) Unanswered(r, about);
        var now = book.Now;
        if (r.State is RequestState.Declined) return;
        if (r.State is RequestState.Ready) throw new Problem("ready", $"{r.TitleName} is in the library already, so there is nothing to decline.");
        await Undo.Keep(db, r, who.Id, now, cancel: cancel);
        var because = why is null ? "" : $": {why}";
        var wrote = why is null ? null : $"{who.Name} wrote: \"{why}\"";
        if (r.State is not RequestState.Asked && r.More is { } more)
        {
            var what = Words.What(more.Seasons, more.Episodes);
            r.More = null;
            db.Log(r, now, $"{who.Name} declined {what}{because}", $"{who.Name} declined {what}{because}");
            db.Tell(r, now, NoteKind.Declined, more.By.Where(p => p != who.Id), $"{Words.Cap(what)} of {r.TitleName} {(more.Seasons.Count + more.Episodes.Count == 1 ? "was" : "were")} declined", more: wrote, line: $"{Words.Cap(what)} declined{because}");
            return;
        }

        r.State = RequestState.Declined;
        r.DeclinedBecause = why;
        r.More = null;
        Again(r);
        Leave(r, now);
        db.Log(r, now, $"{who.Name} declined it{because}", $"{who.Name} declined it{because}");
        db.Tell(r, now, NoteKind.Declined, Others(r, who), $"{r.TitleName} was declined", more: wrote, line: $"Declined{because}");
    }, cancel);

    static string? Text(string? text, string field) => text?.Trim() is { Length: > 0 } t ? t.Length <= LongestText ? t : throw new Problem(field, $"Keep it under {LongestText} letters.", field) : null;

    static void Leave(Request r, DateTimeOffset now)
    {
        foreach (var f in r.Fetches.Where(Course.Active)) f.LeaveAt = now;
    }

    /// <summary>Somebody who runs movo ends it. Somebody who asked takes it back, or leaves it to the others.</summary>
    public Task Cancel(Caller who, string id, CancellationToken cancel) => book.Write(async db =>
    {
        var r = await Mine(db, who, id, cancel);
        var now = book.Now;
        if (!who.RunsMovo && r.Askers.Count > 1)
        {
            if (r.State.Finished()) throw new Problem("late", "This one is finished already.");
            await Undo.Keep(db, r, who.Id, now, cancel: cancel);
            LeaveIt(db, r, who.Id, who.Name, now);
            return;
        }

        if (!who.RunsMovo && !MayWithdraw(r)) throw new Problem("late", r.State.Finished() ? "This one is finished already." : $"It is on its way already. {(await book.Folk(cancel)).Boss} can still stop it.");
        await Undo.Keep(db, r, who.Id, now, cancel: cancel);
        r.GoneAt = now;
        Again(r);
        Leave(r, now);
        db.Log(r, now, $"{who.Name} cancelled it", $"{who.Name} cancelled it");
    }, cancel);

    public static bool MayWithdraw(Request r) => r.State is RequestState.Asked or RequestState.Approved or RequestState.Searching or RequestState.Nothing;

    static void LeaveIt(Db db, Request r, string personId, string name, DateTimeOffset now)
    {
        r.Askers.RemoveAll(a => a.PersonId == personId);
        if (r.AskedBy == personId) r.AskedBy = null;
        if (r.More is { } m) r.More = m.By.Where(p => p != personId).ToList() is { Count: > 0 } by ? m with { By = by } : null;
        db.Log(r, now, $"{name} doesn't need it any more", $"{name} doesn't need it any more");
    }

    public Task TakeBack(Caller who, string id, CancellationToken cancel) => book.Write(async db =>
    {
        // Cancelled ones too: that is what Undo is for
        var r = await db.Requests().FirstOrDefaultAsync(x => x.Id == id, cancel);
        if (r is null || r.UndoBy != who.Id) throw Gone;
        if (r.Before is not { } was || !(r.UndoUntil > book.Now)) throw new Problem("late", "It is too late to undo this.");
        if (was.Existed && was.GoneAt is null && !was.State.Finished()) await Alone(db, r, cancel);
        await Undo.Back(db, r, book.Now, cancel);
    }, cancel);

    public Task PersonLeft(string personId, CancellationToken cancel) => book.Write(async db =>
    {
        var now = book.Now;
        foreach (var r in await db.Requests().Where(r => r.Askers.Any(a => a.PersonId == personId)).ToListAsync(cancel))
        {
            LeaveIt(db, r, personId, "Somebody who left movo", now);
            if (r.Askers.Count == 0 && r.GoneAt is null && !r.Swap && MayWithdraw(r)) (r.GoneAt, r.Turn, r.Looking) = (now, r.Turn + 1, false);
            // What was kept for Undo would bring them back
            (r.Before, r.UndoUntil, r.UndoBy) = (null, null, null);
        }

        await db.Set<Question>().Where(q => q.FromId == personId || q.ToId == personId).ExecuteDeleteAsync(cancel);
        await db.Set<Wrong>().Where(w => w.PersonId == personId).ExecuteDeleteAsync(cancel);
        foreach (var f in await db.Set<Follow>().ToListAsync(cancel)) if (f.Tell.Contains(personId)) f.Tell = [.. f.Tell.Where(p => p != personId)];
    }, cancel);

    // ---------- Changing what is asked for ----------

    public async Task Change(Caller who, string id, RequestChange c, CancellationToken cancel)
    {
        var old = await book.Read(db => Mine(db, who, id, cancel), cancel);
        var t = await looker.Title(old.TitleId, cancel);
        if (!who.RunsMovo && (c.Start ?? (object?)c.StartAt ?? c.FolderId) is not null) throw Problem.NotAllowed();
        if (c.Picks is { } picks)
        {
            var named = picks.Select(p => p.Season).ToHashSet();
            c = c with
            {
                Seasons = [.. (c.Seasons ?? old.Wish.Seasons).Where(s => !named.Contains(s)).Concat(picks.Where(p => p.Episodes is null).Select(p => p.Season)).Distinct().Order()],
                Episodes = [.. (c.Episodes ?? old.Wish.Episodes).Where(e => !named.Contains(e.Season)).Concat(picks.SelectMany(p => (p.Episodes ?? []).Select(n => new EpisodeRef(p.Season, n)))).Distinct()],
            };
        }

        Known(t, c.Seasons, c.Episodes);
        var choices = await looker.Choices(t, c.FolderId ?? old.Wish.FolderId, cancel);
        Quality(choices, c.QualityId);
        if (c.Languages?.FirstOrDefault(l => !choices.Languages.Contains(l) && !old.Wish.Languages.Contains(l)) is not null) throw new Problem("languages", "This household doesn't use that language. Add it under Quality first.", "languages");
        if (!string.IsNullOrEmpty(c.FolderId) && (await library.Folders(cancel)).All(f => f.Id != c.FolderId || f.Kind != t.Kind)) throw new Problem("folder", "This folder isn't there any more. Choose another one.", "folderId");
        if (c.Start is StartWhen.At && !(c.StartAt > book.Now && c.StartAt < book.Now.AddYears(1))) throw new Problem("start", "Choose a time that is still to come.", "startAt");

        var wish = old.Wish with
        {
            Seasons = c.Seasons ?? old.Wish.Seasons, Episodes = c.Episodes ?? old.Wish.Episodes, Languages = c.Languages ?? old.Wish.Languages, Start = c.Start ?? old.Wish.Start, StartAt = c.Start is null ? old.Wish.StartAt : c.StartAt,
            QualityId = c.QualityId is null ? old.Wish.QualityId : c.QualityId is "" ? null : c.QualityId, FolderId = c.FolderId is null ? old.Wish.FolderId : c.FolderId is "" ? null : c.FolderId,
        };
        await Change(who, old, t, wish, choices, null, cancel);
    }

    /// <summary>Back to what was asked for, before somebody who runs movo changed it.</summary>
    public async Task Reset(Caller who, string id, CancellationToken cancel)
    {
        Run(who);
        var old = await book.Read(db => Mine(db, who, id, cancel), cancel);
        if (old.Was is not null) await Change(who, old, await looker.Title(old.TitleId, cancel), old.Was, null, r => r.Was = null, cancel);
    }

    async Task Change(Caller who, Request old, TitleInfo t, RequestWish wish, QualityChoices? say, Action<Request>? then, CancellationToken cancel)
    {
        var want = await looker.Resolve(t, wish, old.Swap, cancel);
        if (t.Kind is TitleKind.Series && want.Wish is { Seasons.Count: 0, Episodes.Count: 0 }) throw new Problem("seasons", "A request needs at least one season that isn't here yet.", "seasons");
        await book.Write(async db =>
        {
            var r = await Mine(db, who, old.Id, cancel);
            if (!(who.RunsMovo ? r.Changeable() : r.GoneAt is null && r.State is RequestState.Asked)) throw new Problem("late", who.RunsMovo ? "movo has a release for it already. Choose another release instead." : "It can't be changed any more, because somebody has decided about it.");
            // Two people at once: what the other one just changed stays, unless it is the same thing
            if (r.Turn != old.Turn) throw new Problem("changed", "Somebody changed this request a moment ago. Look at it again.");
            if (who.RunsMovo && r.State is RequestState.Asked) r.Was ??= r.Wish;
            var now = book.Now;
            if (r.State is not RequestState.Asked && say is not null) foreach (var line in Changes(r.Wish, want.Wish, say)) db.Log(r, now, $"{who.Name} changed {line}", null);
            var starts = r.Wish.Start != want.Wish.Start || r.Wish.StartAt != want.Wish.StartAt;
            var before = r.Waits();
            (r.Wish, r.Pieces, r.Rest) = (want.Wish, want.Pieces, Rest(want));
            r.Turn++;
            then?.Invoke(r);
            if (r.State is RequestState.Asked)
            {
                await db.Grew(r, before, who.Id, now, cancel);
                return;
            }

            if (starts) r.HoldUntil = r.Wish.Start switch { StartWhen.Tonight => Tonight(now), StartWhen.At => r.Wish.StartAt, _ => null };
            // A request that found nothing waits for the main button, so people can try choices in peace
            if (r.State is not RequestState.Nothing) Again(r);
        }, cancel);
    }

    IEnumerable<string> Changes(RequestWish a, RequestWish b, QualityChoices c)
    {
        string Name(string? id) => (c.All.FirstOrDefault(q => q.Id == (id ?? c.Default))?.Name ?? "another one").ToLowerInvariant();
        if (a.QualityId != b.QualityId) yield return $"quality to {Name(b.QualityId)}";
        if (!a.Languages.SequenceEqual(b.Languages)) yield return $"sound to {(b.Languages.Count == 0 ? "any the household uses" : Words.List(b.Languages))}";
        if (!a.Seasons.SequenceEqual(b.Seasons) || !a.Episodes.SequenceEqual(b.Episodes)) yield return $"it to {Words.What(b.Seasons, b.Episodes)}";
        if (a.Start != b.Start || a.StartAt != b.StartAt) yield return b.Start switch { StartWhen.Now => "the start to right away", StartWhen.Tonight => "the start to 1:00", _ => $"the start to {TimeZoneInfo.ConvertTime(b.StartAt!.Value, clock.LocalTimeZone):d MMMM, H:mm}" };
        if (a.FolderId != b.FolderId) yield return "the folder";
    }

    public Task SaveNote(Caller who, string id, string? text, CancellationToken cancel) => book.Write(async db =>
    {
        var note = Text(text, "text");
        var r = await Mine(db, who, id, cancel);
        if (r.Askers.OrderBy(a => a.At).FirstOrDefault()?.PersonId != who.Id) throw Problem.NotAllowed("Only the person who asked first can write this.");
        if (r.State is not RequestState.Asked) throw new Problem("late", "Somebody has decided about it already.");
        r.Note = note;
    }, cancel);

    // ---------- Asking back ----------

    public static IReadOnlyList<QuestionChoice> Questions(Request r, QualityChoices c)
    {
        var l = new List<QuestionChoice>();
        if (r.Wish.Seasons.Count > 1) l.Add(new(QuestionKind.FirstSeason, $"Is season {r.Wish.Seasons.Min()} enough to start with?", $"Season {r.Wish.Seasons.Min()} is enough"));
        if (c.All.Count > 1 && (r.Wish.QualityId ?? c.Default) != c.All[0].Id) l.Add(new(QuestionKind.SmallerFile, "Is a smaller file fine for you?", "A smaller file is fine"));
        if (r.Wish.Languages.Count == 0 && c.Languages.Count > 1 && c.Languages.Contains("English")) l.Add(new(QuestionKind.English, "Is English sound fine for you?", "English sound is fine"));
        l.Add(new(QuestionKind.StillWanted, "Do you still want to see it?", "Still wanted"));
        return l;
    }

    public async Task AskBack(Caller who, string id, QuestionKind kind, CancellationToken cancel)
    {
        Run(who);
        var c = await looker.Choices(await book.Read(db => Mine(db, who, id, cancel), cancel), cancel);
        await book.Write(async db =>
        {
            var r = await Mine(db, who, id, cancel);
            if (r.State.Finished()) throw new Problem("late", "This request is finished already.");
            var to = r.Askers.OrderBy(a => a.At).FirstOrDefault()?.PersonId;
            if (to is null || to == who.Id) throw new Problem("nobody", "There is nobody else to ask.");
            if (await db.Set<Question>().AnyAsync(q => q.RequestId == id && q.Answer == null, cancel)) throw new Problem("waiting", "One question is still waiting for its answer.");
            var q = Questions(r, c).FirstOrDefault(q => q.Kind == kind) ?? throw new Problem("question", "This question doesn't fit any more. Choose another one.");
            var now = book.Now;
            db.Add(new Question { Id = Ids.New(), RequestId = id, FromId = who.Id, ToId = to, Kind = kind, Text = q.Text, Yes = q.Yes, At = now });
            db.Log(r, now, $"{who.Name} asked: {q.Text}", $"{who.Name} asked: {q.Text}");
            db.Tell(r, now, NoteKind.Question, [to], $"{r.TitleName}: {q.Text}", line: q.Text);
        }, cancel);
    }

    /// <summary>A yes changes the request by itself, as long as it can still be changed.</summary>
    public async Task Answer(Caller who, string id, bool yes, CancellationToken cancel)
    {
        var old = await book.Read(db => Mine(db, who, id, cancel), cancel);
        var c = await looker.Choices(old, cancel);
        await book.Write(async db =>
        {
            var r = await Mine(db, who, id, cancel);
            var q = await db.Set<Question>().FirstOrDefaultAsync(q => q.RequestId == id && q.Answer == null, cancel) ?? throw new Problem("answered", "This question has its answer already.");
            if (q.ToId != who.Id) throw Problem.NotAllowed("This question is for somebody else.");
            var now = book.Now;
            q.Answer = yes;
            var said = yes ? q.Yes : "No";
            db.Log(r, now, $"{who.Name} answered: {said}", $"{who.Name} answered: {said}");
            db.Tell(r, now, NoteKind.Answer, [q.FromId], $"{who.Name}, about {r.TitleName}: {said}");
            if (!yes || !r.Changeable()) return;
            var first = r.Wish.Seasons.DefaultIfEmpty(0).Min();
            var wish = q.Kind switch
            {
                QuestionKind.FirstSeason when first > 0 => r.Wish with { Seasons = [first], Episodes = [] },
                QuestionKind.SmallerFile => r.Wish with { QualityId = c.All[0].Id },
                QuestionKind.English => r.Wish with { Languages = ["English"] },
                _ => r.Wish,
            };
            if (wish == r.Wish) return;
            r.Wish = wish;
            if (q.Kind is QuestionKind.FirstSeason) r.Pieces = [.. r.Pieces.Where(p => p.Season == first)];
            r.Turn++;
            if (r.State is not RequestState.Asked) Again(r);
        }, cancel);
    }

    // ---------- While it is on its way ----------

    Task Running(Caller who, string id, Func<Db, Request, DateTimeOffset, Task> change, CancellationToken cancel) => book.Write(async db =>
    {
        Run(who);
        var r = await Mine(db, who, id, cancel);
        if (r.State is RequestState.Asked || r.State.Finished()) throw new Problem("late", r.State is RequestState.Asked ? "Approve it first." : "This request is finished already.");
        await change(db, r, book.Now);
    }, cancel);

    public Task StartNow(Caller who, string id, CancellationToken cancel) => Running(who, id, (db, r, now) =>
    {
        if (r.HoldUntil is null) return Task.CompletedTask;
        (r.HoldUntil, r.Wish) = (null, r.Wish with { Start = StartWhen.Now, StartAt = null });
        // One that found nothing waits for the main button, so this is only a choice
        if (r.State is RequestState.Nothing) return Task.CompletedTask;
        r.LookAt = null;
        db.Log(r, now, $"{who.Name} started it now", "It starts now");
        return Task.CompletedTask;
    }, cancel);

    public Task Pause(Caller who, string id, bool pause, CancellationToken cancel) => Running(who, id, (db, r, now) =>
    {
        if (r.IsPaused() == pause) return Task.CompletedTask;
        r.Paused = pause;
        foreach (var f in r.Fetches.Where(f => f.Active() && f.State is FetchState.Downloading)) (f.PauseWanted, f.PauseSentAt, f.StalledAt) = (pause, null, null);
        db.Log(r, now, $"{who.Name} {(pause ? "paused" : "resumed")} it", pause ? "Paused" : "It goes on");
        return Task.CompletedTask;
    }, cancel);

    /// <summary>The release that doesn't get anywhere is never taken again, and the next best takes its place.</summary>
    public Task NextBest(Caller who, string id, CancellationToken cancel) => Running(who, id, async (db, r, now) =>
    {
        var stuck = r.Fetches.Where(f => f.Active() && f.Stuck is not null).ToList();
        foreach (var f in stuck.Count > 0 ? stuck : [.. r.Fetches.Where(f => f.Active() && f.State <= FetchState.Downloading)])
        {
            await db.Refuse(r.TitleId, f.Key, now, cancel);
            f.LeaveAt = now;
            Work.Lapse(db, r, f, now);
        }

        Again(r);
        r.Paused = false;
        db.Log(r, now, $"{who.Name} chose the next best release", "movo takes another copy");
    }, cancel);

    public Task KeepWaiting(Caller who, string id, CancellationToken cancel) => Running(who, id, (db, r, now) =>
    {
        foreach (var f in r.Fetches.Where(f => f.Active() && f.Stuck?.Code is StuckCode.Stalled)) (f.StalledAt, f.Stuck) = (now, null);
        db.Log(r, now, $"{who.Name} chose to keep waiting", null);
        return Task.CompletedTask;
    }, cancel);

    /// <summary>Look again now, and try again what waited for the download app or for room.</summary>
    public async Task TryAgain(Caller who, string id, CancellationToken cancel)
    {
        Run(who);
        var titleId = (await book.Read(db => Mine(db, who, id, cancel), cancel)).TitleId;
        if (!(await book.Read(db => db.Find(id, cancel), cancel))!.Fetches.Any(Course.Active)) await looker.Forget(titleId, cancel);
        await Running(who, id, (db, r, now) =>
        {
            foreach (var f in r.Fetches.Where(f => f.Active() && f.State < FetchState.Downloading)) (f.TryAt, f.Stuck, f.Tries) = (null, null, 0);
            if (r.Missing().Count > 0 || r.Pieces.Count == 0)
            {
                Again(r);
                db.Log(r, now, "Trying again", null);
            }

            return Task.CompletedTask;
        }, cancel);
    }

    /// <summary>Everything that waits for the download app tries it now, and the answer is what came of it.</summary>
    public async Task<AppTest> TestApp(Caller who, string id, CancellationToken cancel)
    {
        Run(who);
        await book.Read(db => Mine(db, who, id, cancel), cancel);
        static bool Waits(Fetch f) => f.Active() && f.Stuck?.Code is StuckCode.Client;
        Task<List<Request>> Open() => book.Read(db => db.Requests().Where(r => r.OpenFor != null).ToListAsync(cancel), cancel);
        var before = (await Open()).Where(r => r.Fetches.Any(Waits)).Select(r => r.Id).ToList();
        if (before.Count == 0) return new(true, 0);
        await book.Write(async db =>
        {
            foreach (var r in await db.Requests().Where(r => before.Contains(r.Id)).ToListAsync(cancel))
            {
                foreach (var f in r.Fetches.Where(Waits)) f.TryAt = null;
                r.DueAt = book.Now;
            }

            return true;
        }, cancel);
        book.Wake();
        // One that was tried in vain has a new time to try again
        for (var i = 0; ; i++)
        {
            var now = (await Open()).Where(r => before.Contains(r.Id)).ToList();
            if (i >= 60 || now.All(r => r.Fetches.Where(Waits).All(f => f.TryAt is not null)))
            {
                var still = now.Where(r => r.Fetches.Any(Waits)).Select(r => r.Id).ToList();
                return new(!still.Contains(id), before.Count - still.Count);
            }

            await Task.Delay(250, cancel);
        }
    }

    // ---------- Another way to get it ----------

    /// <summary>Takes one release by hand, whatever movo thinks of it. It replaces what is on its way for the same episodes, and what is here once it has arrived.</summary>
    public async Task Take(Caller who, string id, string offerId, bool anyway, CancellationToken cancel, OldFile? old = null)
    {
        Run(who);
        var r = await book.Read(db => Mine(db, who, id, cancel), cancel);
        var look = await book.Read(db => Looker.Of(db, r.TitleId, cancel), cancel);
        var t = await looker.Title(r.TitleId, cancel);
        var offer = looker.Rank(t, r.Pieces.Count > 0 ? r.Pieces : (await looker.Resolve(t, r.Wish, true, cancel)).Pieces, await looker.Counts(t, r.Wish, cancel), look).FirstOrDefault(w => w.Offer.Id == offerId)?.Offer ?? throw new Problem("offer", "This release isn't in the list any more. Look again, then choose.");
        if (!offer.Fits && !anyway) throw new Problem("refused", $"movo wouldn't take this one by itself: {string.Join(". ", offer.WhyNot)}.");
        await Bring(who, r, t, offer, null, $"Picked by hand: {offer.Name}", cancel, await Seen(who, t, old, cancel));
    }

    /// <summary>The film from before movo, when it still is exactly what the page showed. Otherwise nothing happens at all: the yes was for another file.</summary>
    async Task<OldFilm?> Seen(Caller who, TitleInfo t, OldFile? seen, CancellationToken cancel)
    {
        if (seen is null) return null;
        if (t.Kind is not TitleKind.Movie) throw new Problem("old", "movo only replaces movies that were here before it. Episodes stay beside the new ones.");
        if (await downloads.FromBefore(t.Id, cancel) is not { } now || new OldFile(now.Path, now.Size, now.ChangedAt) != seen) throw new Problem("changed", "The film you have changed since you looked, so nothing happened. Look at it again, then choose.");
        return now with { By = who.Name };
    }

    static void Yes(Db db, Request r, OldFilm? old, DateTimeOffset now)
    {
        if (old is not null) db.Log(r, now, $"{old.By} said that {Words.File(old.Path)}, {Words.Gb(old.Size)}, goes when the new one is here", null);
    }

    /// <summary>Two copies are here and movo asked. Null keeps both. Otherwise the older one goes, when it still is the one on the page.</summary>
    public async Task Old(Caller who, string id, OldFile? gone, CancellationToken cancel)
    {
        Run(who);
        var r = await book.Read(db => Mine(db, who, id, cancel), cancel);
        if (r.Both is null) throw new Problem("late", "Somebody answered this already.");
        if (gone is not null)
        {
            var film = await Seen(who, await looker.Title(r.TitleId, cancel), gone, cancel);
            if (r.Fetches.LastOrDefault(f => f is { State: FetchState.Landed, LeaveAt: null, DownloadId: not null }) is not { DownloadId: { } download }) throw new Problem("late", "The new copy isn't here any more, so movo keeps the other one.");
            // What came of it arrives as an event, the same way as after a download
            await downloads.LetGo(download, film!, cancel);
            return;
        }

        await book.Write(async db =>
        {
            var now = await Mine(db, who, id, cancel);
            if (now.Both is null) return;
            now.Both = null;
            db.Log(now, book.Now, $"{who.Name} kept both copies", null);
        }, cancel);
    }

    /// <summary>Gives the offer back, and does nothing, when something about it looks odd and nobody has seen that yet.</summary>
    public async Task<LinkAnswer> Link(Caller who, string id, string? link, bool anyway, CancellationToken cancel)
    {
        Run(who);
        if (string.IsNullOrWhiteSpace(link)) throw new Problem("link", "Paste the link first.", "link");
        var r = await book.Read(db => Mine(db, who, id, cancel), cancel);
        var t = await looker.Title(r.TitleId, cancel);
        OfferView offer;
        try { offer = await releases.FromLink(link.Trim(), Planner.Ask(t, r.Pieces, await looker.Counts(t, r.Wish, cancel)), cancel); }
        catch (Problem p) when (p.Field is null) { throw new Problem(p.Code, p.Message, "link"); }
        // One that brings nothing of this isn't a question: Bring says so
        if (r.Pieces.Count > 0) offer = Planner.Weigh(t, r.Pieces, r.Wish, offer).Offer;
        if (!offer.Fits && !anyway && (r.Pieces.Count == 0 || Planner.Weigh(t, r.Pieces, r.Wish, offer).Brings.Count > 0)) return new(offer);
        await Bring(who, r, t, offer, null, $"{who.Name} gave a link: {offer.Name}", cancel);
        return new(null);
    }

    public async Task<IReadOnlyList<LooseFileView>> Files(Caller who, string id, CancellationToken cancel)
    {
        Run(who);
        var r = await book.Read(db => Mine(db, who, id, cancel), cancel);
        var t = await looker.Title(r.TitleId, cancel);
        return [.. (await downloads.Loose(cancel)).Select(f => new LooseFileView(f.Path, FileName(f.Path), f.Size, Fits(t, releases.Read(FileName(f.Path))))).OrderByDescending(f => f.Fits)];
    }

    static string FileName(string path) => path.TrimEnd('/', '\\').Split('/', '\\')[^1];

    static bool Fits(TitleInfo t, ReleaseFacts f)
    {
        static string Bare(string s) => string.Concat(s.Normalize(System.Text.NormalizationForm.FormD).Where(char.IsLetterOrDigit)).ToLowerInvariant();
        return f.Title is { } name && t.OtherNames.Append(t.Name).Append(t.OriginalName).Any(n => Bare(n) == Bare(name)) && (f.Year is null || t.Kind is TitleKind.Series || f.Year == t.Year);
    }

    public async Task File(Caller who, string id, string? path, CancellationToken cancel)
    {
        Run(who);
        if (string.IsNullOrWhiteSpace(path) || path.Length > 4000) throw new Problem("path", "Choose a file first.", "path");
        path = path.Trim();
        var r = await book.Read(db => Mine(db, who, id, cancel), cancel);
        var t = await looker.Title(r.TitleId, cancel);
        // Undo keeps it here for some seconds, so what Downloads will say is asked now, while the list is still open
        var loose = await downloads.Loose(cancel);
        if (loose.Count == 0) throw new Problem("client", "movo sees no file it can use right now. The download app has to answer first, so movo can tell what is complete.", "path");
        var size = loose.FirstOrDefault(f => f.Path == path)?.Size ?? throw new Problem("file", "movo can't use this one any more. It is gone, not complete, or part of another request. Choose another file.", "path");
        // The numbers in the name of a file on the disk say what it brings, if it has any. Otherwise it is taken for all that is wanted
        var offer = new OfferView("", FileName(path), "", "", Protocol.Torrent, size, null, null, releases.Read(FileName(path)), true, 0, [], []);
        await Bring(who, r, t, offer, path, $"{who.Name} chose a file that is here already: {offer.Name}", cancel);
    }

    async Task Bring(Caller who, Request seen, TitleInfo t, OfferView offer, string? file, string text, CancellationToken cancel, OldFilm? old = null)
    {
        // A finished request can only be asked for again as another copy of all of it
        var want = await looker.Resolve(t, seen.Wish, seen.Swap || seen.State is RequestState.Ready, cancel);
        var pieces = seen.State.Finished() || seen.Pieces.Count == 0 ? want.Pieces : seen.Pieces;
        var brings = Planner.Weigh(t, pieces, seen.Wish, offer).Brings;
        if (brings.Count == 0) throw new Problem("other", pieces.Count == 0 ? "None of this is out yet." : $"This one doesn't bring any of what was asked for. The name says {Says(offer.Facts)}.", file is not null ? "path" : offer.IndexerId == "" ? "link" : null);
        await book.Write(async db =>
        {
            var r = await Mine(db, who, seen.Id, cancel);
            if (r.Turn != seen.Turn) throw new Problem("changed", "Somebody changed this request a moment ago. Look at it again.");
            if (r.State is RequestState.Importing) throw new Problem("late", "movo is adding it to the library right now. Wait a moment, then choose another one.");
            var now = book.Now;
            if (r.State.Finished()) await Alone(db, r, cancel);
            await Undo.Keep(db, r, who.Id, now, cancel: cancel);
            var first = r.State is RequestState.Asked or RequestState.Declined;
            if (first) db.Tell(r, now, NoteKind.Approved, Others(r, who), $"{r.TitleName} is approved", more: Part(r));
            if (first) db.Log(r, now, $"{who.Name} approved it", $"{who.Name} approved it");
            if (r.State is RequestState.Ready) r.Swap = true;
            r.State = RequestState.Approved;
            (r.DeclinedBecause, r.FileProblem, r.Both) = (null, null, null);
            r.Pieces = pieces;
            Again(r);
            r.Paused = false;
            r.HoldUntil = r.Wish.Start switch { StartWhen.Tonight => r.HoldUntil ?? Tonight(now), StartWhen.At when r.Wish.StartAt > now => r.Wish.StartAt, _ => null };
            foreach (var f in r.Fetches.Where(f => f.Active() && f.Brings.Any(brings.Contains)))
            {
                // What the new one doesn't bring is looked for again
                f.LeaveAt = now;
            }

            r.Fetches.Add(new() { Id = Ids.New(), RequestId = r.Id, Offer = offer, Brings = brings, ByHand = true, File = file, Old = old, State = file is null ? FetchState.Picked : FetchState.Held, At = now });
            db.Log(r, now, text, "Found a good copy");
            Yes(db, r, old, now);
        }, cancel);
    }

    static string Says(ReleaseFacts f) => f.Episodes.Count > 0 ? Words.What([], [.. f.Episodes.Select(e => new EpisodeRef(f.Seasons.FirstOrDefault(1), e))]) : f.Seasons.Count > 0 ? Words.What(f.Seasons, []) : "something else";

    // ---------- Something is wrong with a copy, and another one ----------

    public async Task Report(Caller who, ReportWrong w, CancellationToken cancel)
    {
        var t = await looker.Title(w.TitleId, cancel);
        if ((await library.Of(t.Id, cancel))?.Files is not { Count: > 0 }) throw new Problem("not-here", $"{t.Name} isn't in the library.");
        var folk = await book.Folk(cancel);
        await book.Write(async db =>
        {
            var now = book.Now;
            var mine = await db.Set<Wrong>().Where(x => x.TitleId == t.Id && x.PersonId == who.Id && x.DoneAt == null).ToListAsync(cancel);
            if (mine.Any(x => x.Kind == w.Kind)) return;
            db.RemoveRange(mine);
            db.Add(new Wrong { Id = Ids.New(), TitleId = t.Id, TitleName = t.Name, PersonId = who.Id, Kind = w.Kind, At = now });
            db.Tell(null, now, NoteKind.Problem, folk.Admins.Where(a => a != who.Id), $"{who.Name}, about {t.Name}: {Words.Wrong(w.Kind).ToLowerInvariant()}", t.Id);
        }, cancel);
        await book.Said();
    }

    /// <summary>Marks every report about a title as fine, or takes that back.</summary>
    public async Task Fine(Caller who, string titleId, bool fine, CancellationToken cancel)
    {
        Run(who);
        await book.Write(async db =>
        {
            var now = book.Now;
            var since = now - Course.UndoTime;
            foreach (var w in await db.Set<Wrong>().Where(w => w.TitleId == titleId && (fine ? w.DoneAt == null : w.DoneAt > since)).ToListAsync(cancel)) w.DoneAt = fine ? now : null;
        }, cancel);
    }

    /// <summary>Another copy of something that is here. The one that is here stays until the new one has arrived, and movo never takes that release again when somebody said it is wrong.</summary>
    public async Task<AskAnswer> Swap(Caller who, string titleId, SwapCopy s, CancellationToken cancel)
    {
        Run(who);
        var (t, wish, pieces, language) = await Copy(titleId, s.Season, s.Kind, cancel);
        var look = await book.Read(db => Looker.Of(db, t.Id, cancel), cancel);
        var pick = s.OfferId is null ? null : looker.Rank(t, pieces, await looker.Counts(t, wish, cancel), look).FirstOrDefault(w => w.Offer.Id == s.OfferId) ?? throw new Problem("offer", "This release isn't in the list any more. Look again, then choose.");
        // The yes is for this very release. Without one there is nothing to say yes to
        var film = pick is null ? null : await Seen(who, t, s.Old, cancel);
        return await book.Write(async db =>
        {
            var now = book.Now;
            if (await db.Open(t.Id, cancel) is not null) throw new Problem("open", $"There is a request for {t.Name} on its way already. Open that one instead.");
            var r = new Request { Id = Ids.New(), TitleId = t.Id, Kind = t.Kind, TitleName = t.Name, Year = t.Year, AskedAt = now, Wish = wish, Pieces = pieces, Swap = true, State = RequestState.Approved, OpenFor = t.Id };
            r.Askers.Add(new() { RequestId = r.Id, PersonId = who.Id, At = now });
            await Undo.Keep(db, r, who.Id, now, existed: false, cancel);
            db.Add(r);
            db.Log(r, now, $"{who.Name} asked for another copy{(language is null ? "" : $" with {language} sound")}", $"{who.Name} asked for another copy");
            if (s.Kind is not null)
                foreach (var old in (await db.Requests().Where(x => x.TitleId == t.Id && x.State == RequestState.Ready && x.Id != r.Id).ToListAsync(cancel)).SelectMany(x => x.Fetches).Where(f => f.State is FetchState.Landed && f.File is null && f.Brings.Any(pieces.Contains))) await db.Refuse(t.Id, old.Key, now, cancel);
            // A question about an older copy of it has its answer now
            foreach (var other in await db.Set<Request>().Where(x => x.TitleId == t.Id && x.Both != null).ToListAsync(cancel)) other.Both = null;
            if (pick is not null)
            {
                r.Fetches.Add(new() { Id = Ids.New(), RequestId = r.Id, Offer = pick.Offer, Brings = pick.Brings, ByHand = true, Old = film, State = FetchState.Picked, At = now });
                db.Log(r, now, $"Picked by hand: {pick.Offer.Name}", "Found a good copy");
                Yes(db, r, film, now);
            }

            return new AskAnswer(r.Id, AskOutcome.Started);
        }, cancel);
    }

    /// <summary>What another copy has to be: as the settings say, and with the language the one that is here lacks.</summary>
    async Task<(TitleInfo Title, RequestWish Wish, IReadOnlyList<EpisodeRef> Pieces, string? Language)> Copy(string titleId, int? season, WrongKind? kind, CancellationToken cancel)
    {
        var t = await looker.Title(titleId, cancel);
        var files = (await library.Of(t.Id, cancel))?.Files ?? [];
        if (t.Kind is TitleKind.Series) files = [.. files.Where(f => f.Episodes.Any(e => season is null || e.Season == season))];
        if (files.Count == 0) throw new Problem("not-here", $"{t.Name} isn't in the library.");
        var n = season ?? files.SelectMany(f => f.Episodes).Select(e => e.Season).DefaultIfEmpty(1).Min();
        var heard = files.SelectMany(f => f.Facts.Languages).ToHashSet();
        var language = kind is WrongKind.Language ? (await looker.Choices(t, null, cancel)).Languages.LastOrDefault(l => !heard.Contains(l)) : null;
        var here = files.SelectMany(f => f.Episodes).Where(e => e.Season == n).Distinct().OrderBy(e => e.Number).ToList();
        var whole = t.Seasons.FirstOrDefault(s => s.Number == n)?.Episodes <= here.Count;
        var wish = Looker.Usual with { Seasons = t.Kind is TitleKind.Series && whole ? [n] : [], Episodes = t.Kind is TitleKind.Series && !whole ? here : [], Languages = language is null ? [] : [language] };
        return (t, wish, t.Kind is TitleKind.Movie ? [Planner.Movie] : here, language);
    }

    public async Task<BetterCopies> Better(Caller who, string titleId, int? season, WrongKind? kind, CancellationToken cancel)
    {
        Run(who);
        var (t, wish, pieces, language) = await Copy(titleId, season, kind, cancel);
        var files = ((await library.Of(t.Id, cancel))?.Files ?? []).Where(f => t.Kind is TitleKind.Movie || f.Episodes.Any(pieces.Contains)).ToList();
        var (look, refused, pace) = await book.Read(async db => (await Looker.Of(db, t.Id, cancel), await Looker.Had(db, t.Id, cancel), await Pace(db, cancel)), cancel);
        var looking = (!Looker.Seen(look, pieces) || look!.At < book.Now - Eyes.Old) && eyes.Want(t.Id, pieces, wish);
        if (looking) book.Wake();
        var have = files.Max(f => Sharp(f.Facts));
        wish = await looker.Counts(t, wish, cancel);
        var offers = looker.Rank(t, pieces, wish, look, refused).Where(w => w.Offer.Fits && w.Brings.Count == pieces.Count && (kind is not null || Sharp(w.Offer.Facts) >= have)).Take(4).Select(w => w.Offer).ToList();
        if (kind is { } k && language is not null && !looking) await Watch(t.Id, offers.Count > 0 ? null : new(season, k, book.Now + Between, book.Now + TimeSpan.FromDays(30)), cancel);
        var old = t.Kind is TitleKind.Movie && await downloads.FromBefore(t.Id, cancel) is { } film ? new OldFile(film.Path, film.Size, film.ChangedAt) : null;
        return new(files.Count == 1 ? FileName(files[0].Path) : null, files.Max(f => f.Facts.Resolution), files.Sum(f => f.Size), [.. files.SelectMany(f => f.Facts.Languages).Distinct()], offers, looking, looker.Rank(t, pieces, wish, look).Count, pace, language,
            old is null && (await downloads.Ours([.. files.Select(f => f.Path)], cancel)).Count < files.Count, old);
    }

    static readonly TimeSpan Between = TimeSpan.FromHours(4);

    async Task Watch(string titleId, Watch? w, CancellationToken cancel)
    {
        if ((await book.Read(db => new Settings(db).Get<Watches>(cancel), cancel)).Titles.GetValueOrDefault(titleId) is var old && old?.Season == w?.Season && old?.Kind == w?.Kind && (old is null) == (w is null)) return;
        await book.Write(async db => { var s = new Settings(db); var all = await s.Get<Watches>(cancel); if (w is null) all.Titles.Remove(titleId); else all.Titles[titleId] = w; await s.Save(all, cancel); }, cancel);
    }

    /// <summary>Another look for a copy nobody had. The next look is written down first, so a title that can't be looked at doesn't hold up the others.</summary>
    public async Task LookAgain(string titleId, CancellationToken cancel)
    {
        var w = await book.Write<Watch?>(async db =>
        {
            var s = new Settings(db);
            var all = await s.Get<Watches>(cancel);
            if (all.Titles.GetValueOrDefault(titleId) is not { } w) return null;
            if (w.Until <= book.Now) all.Titles.Remove(titleId);
            else all.Titles[titleId] = w with { LookAt = book.Now + Between };
            await s.Save(all, cancel);
            return w.Until <= book.Now ? null : w;
        }, cancel);
        if (w is null) return;
        try
        {
            var (t, wish, pieces, _) = await Copy(titleId, w.Season, w.Kind, cancel);
            await looker.Forget(t.Id, cancel);
            await looker.Peek(t.Id, pieces, wish, eyes, cancel);
            var (look, refused) = await book.Read(async db => (await Looker.Of(db, t.Id, cancel), await Looker.Had(db, t.Id, cancel)), cancel);
            if (looker.Rank(t, pieces, await looker.Counts(t, wish, cancel), look, refused).Any(x => x.Offer.Fits && x.Brings.Count == pieces.Count)) await Watch(titleId, null, cancel);
        }
        // It left the library, so there is nothing to replace
        catch (Problem e) when (e.Code == "not-here") { await Watch(titleId, null, cancel); }
    }

    static double Sharp(ReleaseFacts f) => (f.Resolution ?? 0) + (f.Hdr || f.DolbyVision ? 100 : 0);

    public static async Task<long?> Pace(Db db, CancellationToken cancel) => (await new Settings(db).Get<Pace>(cancel)).BytesPerSecond is > 0 and var n ? n : null;
}
