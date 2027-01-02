using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>Where each person is in what they watch. Everything here is about whoever asks, and nobody else is ever told.</summary>
/// <summary>People has one place for each of them.</summary>
internal sealed record Household(IReadOnlyList<ChoiceRow?> People, string? Own);

public sealed class Places(IDbContextFactory<Db> dbs, ILibrary library, ICatalogue catalogue, IEngine engine, Live live, TimeProvider clock, ILogger<Places> log)
{
    /// <summary>Less than a minute is only a look, and at 92 % the rest is the credits.</summary>
    public const double Look = 60, Seen = 0.92;
    /// <summary>Somebody who comes back hears the last sentence again.</summary>
    public const double Back = 10;
    const int Most = 30;

    DateTimeOffset Now => clock.GetUtcNow();

    /// <summary>Only to this person's own screens. Nobody else learns that something was watched.</summary>
    public Task Tell(string personId) => live.Tell(personId, "play");

    public static TitleKind Kind(string titleId) => titleId is ['m' or 's', '-', .. { Length: > 0 and < 12 } number] && number.All(char.IsAsciiDigit) ? titleId[0] == 'm' ? TitleKind.Movie : TitleKind.Series
        : throw Problem.Missing("movo doesn't know this title.");

    /// <summary>To change.</summary>
    static async Task<Dictionary<(int, int), PlaceRow>> Rows(Db db, string personId, string titleId, CancellationToken cancel) =>
        await db.Set<PlaceRow>().Where(p => p.PersonId == personId && p.TitleId == titleId).ToDictionaryAsync(p => (p.Season, p.Episode), cancel);

    /// <summary>To read. What was taken out of the row has no place, and Undo brings it back.</summary>
    async Task<Dictionary<(int Season, int Number), PlaceRow>> Read(string personId, string titleId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var gone = await db.Set<TakenOutRow>().AsNoTracking().FirstOrDefaultAsync(t => t.PersonId == personId && t.TitleId == titleId, cancel);
        var rows = await db.Set<PlaceRow>().AsNoTracking().Where(p => p.PersonId == personId && p.TitleId == titleId).ToListAsync(cancel);
        foreach (var row in rows) if (row.PlayedAt <= gone?.At) row.At = null;
        return rows.ToDictionary(r => (r.Season, r.Episode));
    }

    /// <summary>Without the catalogue, the numbers of the files have to do.</summary>
    internal async Task<IReadOnlyList<Step>> Line(string titleId, IReadOnlyList<HeldFile> files, CancellationToken cancel) =>
        Story.Line(await Try(async () => (await catalogue.Title(titleId, cancel)).Seasons, cancel) ?? [], files);

    internal async Task<EpisodeInfo?> About(string titleId, int season, int number, CancellationToken cancel) =>
        (await Try(() => catalogue.Episodes(titleId, season, cancel), cancel))?.FirstOrDefault(e => e.Number == number);

    static async Task<T?> Try<T>(Func<Task<T>> ask, CancellationToken cancel) where T : class
    {
        try { return await ask(); }
        catch (Exception e) when (!cancel.IsCancellationRequested && e is Problem or HttpRequestException or OperationCanceledException) { return null; }
    }

    /// <summary>The database says it in whole minutes, so what the file says comes first.</summary>
    double? Length(Step step, EpisodeInfo? about, PlaceRow? row) => row?.Length ?? engine.Known(step.File!)?.Length ?? about?.Minutes * 60;

    PlayNext AsNext(Step step, EpisodeInfo? about, PlaceRow? row) => new(step.Season, step.Number, about?.Name, Length(step, about, row), about?.Picture is true);

    internal async Task<PlayNext?> After(string titleId, IReadOnlyList<Step> line, int season, int number, string personId, CancellationToken cancel)
    {
        if (Story.After(line, season, number) is not { Here: true } step) return null;
        return AsNext(step, await About(titleId, step.Season, step.Number, cancel), (await Read(personId, titleId, cancel)).GetValueOrDefault((step.Season, step.Number)));
    }

    // ---------- What the pages show ----------

    /// <summary>What is in a file is nice to know here. Without ffmpeg movo can't play, but how far somebody got it still knows.</summary>
    async Task<VideoLook?> Inside(string path, CancellationToken cancel)
    {
        try { return await engine.Look(path, cancel); }
        catch (Problem) { return null; }
    }

    public async Task<PlayTitle> Title(string titleId, string personId, CancellationToken cancel)
    {
        var (kind, files) = (Kind(titleId), (await library.Of(titleId, cancel))?.Files ?? []);
        var rows = await Read(personId, titleId, cancel);
        if (kind is TitleKind.Movie)
        {
            var (film, best) = (rows.GetValueOrDefault((PlaceRow.Film, PlaceRow.Film)), Best(files));
            var look = best is null ? null : await Inside(best.Path, cancel);
            var copies = new List<PlayCopy>();
            if (files.Count > 1) foreach (var f in files) copies.Add(new(CopyId(f), f.Size, (await Inside(f.Path, cancel))?.Facts ?? []));
            return new(titleId, film?.At, look?.Length ?? film?.Length, film?.Times > 0, look?.Facts ?? [], look?.Sound ?? [], look?.Subtitles ?? [], null, []) { Files = copies, Tracks = look?.Tracks };
        }

        var line = await Line(titleId, files, cancel);
        var episodes = line.Select(s => (Step: s, Row: rows.GetValueOrDefault((s.Season, s.Number)))).Select(e =>
            new PlayEpisode(e.Step.Season, e.Step.Number, e.Step.Here, e.Row?.At, e.Row?.Length ?? (e.Step.File is { } f ? engine.Known(f)?.Length : null), e.Row?.Times > 0)).ToList();
        var next = Story.Next(line, rows);
        var (place, inside) = (next is null ? null : rows.GetValueOrDefault((next.Season, next.Number)), next?.File is { } file ? await Inside(file, cancel) : null);
        return new(titleId, next?.Here is true ? place?.At : null, inside?.Length ?? place?.Length, episodes.Any(e => e.Here) && episodes.Where(e => e.Here).All(e => e.Watched), inside?.Facts ?? [], inside?.Sound ?? [],
            inside?.Subtitles ?? [], next?.Here is true ? AsNext(next, await About(titleId, next.Season, next.Number, cancel), place) : null, episodes) { Waits = next is { Here: false } ? new(next.Season, next.Number) : null, Tracks = inside?.Tracks };
    }

    /// <summary>The newest first, each title once, and only what is here.</summary>
    public async Task<IReadOnlyList<CarryOn>> CarryOn(string personId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var titles = (await db.Set<PlaceRow>().AsNoTracking().Where(p => p.PersonId == personId).ToListAsync(cancel)).GroupBy(p => p.TitleId).Select(g => (Id: g.Key, Rows: g.ToList(), At: g.Max(p => p.MovedAt)));
        var gone = await db.Set<TakenOutRow>().AsNoTracking().Where(t => t.PersonId == personId).ToDictionaryAsync(t => t.TitleId, t => t.At, cancel);
        var all = new List<CarryOn>();
        var open = new List<(string Id, List<PlaceRow> Rows, DateTimeOffset At)>();
        foreach (var one in titles.OrderByDescending(t => t.At))
        {
            // Only watching brings it back, and not a mark
            if (gone.TryGetValue(one.Id, out var since) && !one.Rows.Any(r => r.PlayedAt > since)) continue;
            foreach (var row in one.Rows) if (row.PlayedAt <= since) row.At = null;
            // A film that was seen to its end needs no look into the library, and somebody may have seen thousands
            if (Kind(one.Id) is TitleKind.Series || one.Rows[0].At is not null) open.Add(one);
        }

        // As many at once as the row has room for. Who has finished a lot of series needs a second look, hardly anybody a third
        foreach (var some in open.Chunk(Most))
        {
            if (all.Count >= Most) break;
            var held = await library.Of([.. some.Select(o => o.Id)], cancel);
            var seasons = await catalogue.Seasons([.. held.Keys.Where(id => Kind(id) is TitleKind.Series)], cancel);
            var next = new Dictionary<string, Step>();
            foreach (var (id, rows, _) in some)
                if (Kind(id) is TitleKind.Series && held.GetValueOrDefault(id) is { Files.Count: > 0 } holding
                    && Story.Next(Story.Line(seasons.GetValueOrDefault(id) ?? [], holding.Files), rows.ToDictionary(r => (r.Season, r.Episode))) is { Here: true } step) next[id] = step;

            // The names of episodes may have to be fetched, and the page doesn't wait long for them
            using var soon = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            soon.CancelAfter(TimeSpan.FromSeconds(4));
            var names = await catalogue.Episodes([.. next.Select(n => new SeasonRef(n.Key, n.Value.Season))], soon.Token);
            cancel.ThrowIfCancellationRequested();
            foreach (var (id, rows, moved) in some)
            {
                if (held.GetValueOrDefault(id) is not { Files.Count: > 0 }) continue;
                if (Kind(id) is TitleKind.Movie) all.Add(new(id, "", TitleKind.Movie, null, null, null, rows[0].At!.Value, rows[0].Length, moved));
                else if (next.GetValueOrDefault(id) is { } step)
                {
                    var place = rows.Find(r => (r.Season, r.Episode) == (step.Season, step.Number));
                    var episode = names.GetValueOrDefault(new(id, step.Season))?.FirstOrDefault(e => e.Number == step.Number);
                    all.Add(new(id, "", TitleKind.Series, step.Season, step.Number, episode?.Name, place?.At ?? 0, Length(step, episode, place), moved) { HasStill = episode?.Picture is true });
                }
            }
        }

        all = [.. all.Take(Most)];
        var known = await catalogue.Known([.. all.Select(c => c.TitleId)], cancel);
        return [.. all.Where(c => known.ContainsKey(c.TitleId)).Select(c => c with { Name = known[c.TitleId].Name })];
    }

    /// <summary>For the covers of a library: what this person has seen, and how far they are in the rest. A title they have watched nothing of isn't in it.</summary>
    public async Task<IReadOnlyList<TitleSeen>> Marks(string personId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var titles = (await db.Set<PlaceRow>().AsNoTracking().Where(p => p.PersonId == personId).ToListAsync(cancel)).GroupBy(p => p.TitleId).ToList();
        var gone = await db.Set<TakenOutRow>().AsNoTracking().Where(t => t.PersonId == personId).ToDictionaryAsync(t => t.TitleId, t => t.At, cancel);
        var all = new List<TitleSeen>();
        var held = await library.Of([.. titles.Select(t => t.Key).Where(id => Kind(id) is TitleKind.Series)], cancel);
        var seasons = await catalogue.Seasons([.. held.Keys], cancel);
        foreach (var title in titles)
        {
            var away = gone.TryGetValue(title.Key, out var since) && !title.Any(r => r.PlayedAt > since);
            foreach (var row in title) if (row.PlayedAt <= since) row.At = null;
            if (Kind(title.Key) is TitleKind.Movie)
            {
                // Whoever watches a film again is somewhere in it, and that says more than that they know it
                var film = title.First();
                if (film.At is { } at) all.Add(new(title.Key, false, film.Length is > 0 and var length ? Math.Clamp(at / length, 0, 1) : null));
                else if (film.Times > 0) all.Add(new(title.Key, true, null));
                continue;
            }

            if (held.GetValueOrDefault(title.Key) is not { Files.Count: > 0 } holding) continue;
            var line = Story.Line(seasons.GetValueOrDefault(title.Key) ?? [], holding.Files);
            var rows = title.ToDictionary(r => (r.Season, r.Episode));
            double part = 0;
            if (!away && Story.Next(line, rows) is { Here: true } next)
            {
                var season = line.Where(s => s.Season == next.Season).ToList();
                var into = rows.GetValueOrDefault((next.Season, next.Number)) is { At: { } from, Length: > 0 and var whole } ? Math.Clamp(from / whole, 0, 1) : 0;
                part = (season.FindIndex(s => s.Number == next.Number) + into) / season.Count;
            }

            if (part > 0) all.Add(new(title.Key, false, part));
            else if (line.Any(s => s.Here) && line.Where(s => s.Here).All(s => rows.GetValueOrDefault((s.Season, s.Number))?.Times > 0)) all.Add(new(title.Key, true, null));
        }

        return all;
    }

    /// <summary>What is here and this person has watched nothing of, the newest first, or the best rated first. Whoever says that they haven't seen a title gets it back in here.</summary>
    public async Task<IReadOnlyList<TitleCard>> Unseen(int take, bool best, Caller me, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var seen = await db.Set<PlaceRow>().AsNoTracking().Where(p => p.PersonId == me.Id && (p.At != null || p.Times > 0)).Select(p => p.TitleId).Distinct().ToListAsync(cancel);
        take = Math.Clamp(take, 1, 60);
        return best ? await catalogue.Best(take, seen, me, cancel) : await catalogue.Newest(take, seen, me, cancel);
    }

    // ---------- What somebody says ----------

    public async Task TakeOut(string titleId, string personId, CancellationToken cancel)
    {
        Kind(titleId);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            if (!await db.Set<PlaceRow>().AnyAsync(p => p.PersonId == personId && p.TitleId == titleId, cancel)) return;
            if (await db.Set<TakenOutRow>().FindAsync([personId, titleId], cancel) is { } old) old.At = Now;
            else db.Add(new TakenOutRow { PersonId = personId, TitleId = titleId, At = Now });
            await db.SaveChangesAsync(cancel);
        }, cancel);
        await Tell(personId);
    }

    public async Task PutBack(string titleId, string personId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.Set<TakenOutRow>().Where(t => t.PersonId == personId && t.TitleId == titleId).ExecuteDeleteAsync(cancel);
        await Tell(personId);
    }

    /// <summary>For a whole season or series these are the episodes that are here, and those that were on already. One that hasn't been on yet can't have been seen.</summary>
    public async Task Mark(string titleId, WatchedForm form, string personId, CancellationToken cancel)
    {
        IReadOnlyList<(int Season, int Number)> which = [(PlaceRow.Film, PlaceRow.Film)];
        if (Kind(titleId) is TitleKind.Series)
        {
            var line = await Line(titleId, (await library.Of(titleId, cancel))?.Files ?? [], cancel);
            var asked = line.Where(s => form.Season is not { } season ? s.Season != 0 : s.Season == season && (form.Episode is not { } number || s.Number == number)).ToList();
            if (asked.Count == 0) throw Problem.Missing("movo doesn't know this episode.");
            if (form.Episode is null && form.On && asked.Any(s => !s.Here))
            {
                var today = DateOnly.FromDateTime(Now.UtcDateTime);
                var on = new HashSet<(int, int)>();
                foreach (var season in asked.Where(s => !s.Here).Select(s => s.Season).Distinct())
                    on.UnionWith((await Try(() => catalogue.Episodes(titleId, season, cancel), cancel) ?? []).Where(e => e.Airs <= today).Select(e => (e.Season, e.Number)));
                asked = [.. asked.Where(s => s.Here || on.Contains((s.Season, s.Number)))];
            }

            which = [.. asked.Select(s => (s.Season, s.Number))];
        }
        else if (form.Season is not null || form.Episode is not null) throw new Problem("episode", "A movie has no episodes.");

        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var rows = await Rows(db, personId, titleId, cancel);
            foreach (var (season, number) in which)
            {
                var row = rows.GetValueOrDefault((season, number));
                if (form.On)
                {
                    if (row is null) db.Add(row = new() { PersonId = personId, TitleId = titleId, Season = season, Episode = number });
                    if (row.Times == 0) (row.Times, row.WatchedAt) = (1, Now);
                    row.At = null;
                }
                else if (row?.At is not null) (row.Times, row.WatchedAt) = (0, null);
                else if (row is not null) db.Remove(row);
            }

            await db.SaveChangesAsync(cancel);
        }, cancel);
        await Tell(personId);
    }

    // ---------- While it plays ----------

    /// <summary>Where to begin when somebody only says "Watch".</summary>
    internal async Task<double> From(string personId, string titleId, int season, int number, CancellationToken cancel) =>
        Math.Max(0, (Unsaved(personId, titleId, (season, number)) ?? (await Read(personId, titleId, cancel)).GetValueOrDefault((season, number))?.At ?? 0) - Back);

    double? Unsaved(string personId, string titleId, (int, int) which) => unsaved.Where(u => u.Key.PersonId == personId && u.Key.TitleId == titleId && u.Key.Covers.Contains(which)).OrderByDescending(u => u.Value.When)
        .Select(u => (double?)(u.Value.At < u.Key.End ? u.Value.At : 0)).FirstOrDefault();

    /// <summary>The episode "Watch" means for a series.</summary>
    internal async Task<Step?> NextOf(string personId, string titleId, IReadOnlyList<Step> line, CancellationToken cancel) => Story.Next(line, await Read(personId, titleId, cancel));

    /// <summary>A place that comes late. Whatever happened after it stays.</summary>
    public async Task Late(string titleId, PlayLate late, Caller me, CancellationToken cancel)
    {
        var film = Kind(titleId) is TitleKind.Movie;
        if (film ? late.Season is not null || late.Episode is not null : late.Season is null || late.Episode is null) throw new Problem("episode", film ? "A movie has no episodes." : "Say the season and the episode.");
        if (late.Length is not (> 0 and < 400_000)) throw new Problem("length", "movo needs to know how long it is.");
        var files = (await library.Of(titleId, cancel))?.Files ?? [];
        var which = film ? (PlaceRow.Film, PlaceRow.Film) : (late.Season!.Value, late.Episode!.Value);
        if (film ? files.Count == 0 : !files.Any(f => f.Episodes.Contains(new(which.Item1, which.Item2)))) throw Problem.Missing("This isn't in the library any more.");
        var when = late.When > Now ? Now : late.When;
        if ((await Read(me.Id, titleId, cancel)).TryGetValue(which, out var row) && row.MovedAt >= when) return;
        var v = new Viewing { Id = "", PersonId = me.Id, SessionId = me.SessionId, TitleId = titleId, Covers = [which], Length = late.Length, End = late.Length * Seen, Wish = new(0), Say = _ => null! };
        await Write(v, Math.Clamp(late.At, 0, late.Length), when, cancel);
    }

    /// <summary>What they chose for this title, otherwise what they chose last.</summary>
    internal async Task<ChoiceRow?> Chosen(string personId, string titleId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<ChoiceRow>().AsNoTracking().Where(c => c.PersonId == personId && (c.TitleId == titleId || c.TitleId == "")).OrderByDescending(c => c.TitleId).FirstOrDefaultAsync(cancel);
    }

    /// <summary>
    /// What everybody who uses this movo chose last of all, null for those who never did, and the language the title was made in. Not what they chose for this title: everybody can hear a piece of a
    /// film, and it must not say that somebody here has watched it in Hungarian.
    /// </summary>
    internal async Task<Household> Everybody(string titleId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var people = await db.People.AsNoTracking().Select(p => p.Id).ToListAsync(cancel);
        var chose = await db.Set<ChoiceRow>().AsNoTracking().Where(c => c.TitleId == "").ToDictionaryAsync(c => c.PersonId, cancel);
        return new([.. people.Select(p => chose.GetValueOrDefault(p))], await Own(titleId, cancel));
    }

    internal async Task Choose(string personId, string titleId, Action<ChoiceRow> change, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            if (!await db.People.AnyAsync(p => p.Id == personId, cancel)) return;
            foreach (var id in new[] { titleId, "" })
            {
                var row = await db.Set<ChoiceRow>().FindAsync([personId, id], cancel);
                if (row is null) db.Add(row = new() { PersonId = personId, TitleId = id });
                change(row);
            }

            await db.SaveChangesAsync(cancel);
        }, cancel);
    }

    /// <summary>The language a film was made in, by its English name. Null when nobody knows.</summary>
    internal async Task<string?> Own(string titleId, CancellationToken cancel)
    {
        try { return await Try(async () => (await catalogue.Title(titleId, cancel)).OriginalLanguage, cancel) is { Length: 2 } code ? System.Globalization.CultureInfo.GetCultureInfo(code, predefinedOnly: true).EnglishName : null; }
        catch (System.Globalization.CultureNotFoundException) { return null; }
    }

    internal async Task<PlayEven> Even(string sessionId, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return (await db.Set<EvenRow>().AsNoTracking().FirstOrDefaultAsync(e => e.SessionId == sessionId, cancel))?.Even ?? PlayEven.Off;
    }

    internal async Task Evens(string sessionId, PlayEven even, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            // Signed out meanwhile
            if (!await db.Sessions.AnyAsync(s => s.Id == sessionId, cancel)) return;
            var row = await db.Set<EvenRow>().FindAsync([sessionId], cancel);
            if (row is null) db.Add(new EvenRow { SessionId = sessionId, Even = even });
            else row.Even = even;
            await db.SaveChangesAsync(cancel);
        }, cancel);
    }

    /// <summary>The newest place of everybody who watches, until it is saved.</summary>
    readonly ConcurrentDictionary<Viewing, (double At, DateTimeOffset When)> unsaved = [];
    readonly SemaphoreSlim saving = new(1);
    int waits;

    /// <summary>
    /// Keeps where somebody is now. The screen says it once and then may be gone, so from here on it is movo's to save: also when the asker leaves, and when the database is busy it tries again until
    /// it works. Nobody waits for that longer than a moment.
    /// </summary>
    internal async Task Keep(Viewing v, double at, CancellationToken cancel)
    {
        unsaved[v] = (at, Now);
        var saved = Task.Run(Save, CancellationToken.None);
        await Task.WhenAny(saved, Task.Delay(TimeSpan.FromSeconds(2), cancel));
    }

    /// <summary>All that isn't saved yet.</summary>
    internal async Task Save()
    {
        await saving.WaitAsync();
        try
        {
            foreach (var (v, place) in unsaved)
                try
                {
                    await Write(v, place.At, place.When, default);
                    unsaved.TryRemove(new(v, place));
                }
                catch (Exception e) when (e.Busy())
                {
                    log.SayBusy(e);
                    if (Interlocked.Exchange(ref waits, 1) == 0) Turns.Apart(Later);
                    return;
                }
                catch (Exception e)
                {
                    log.LogError(e, "The place in a film couldn't be saved");
                    unsaved.TryRemove(new(v, place));
                }
        }
        finally { saving.Release(); }
    }

    async Task Later()
    {
        await Task.Delay(TimeSpan.FromSeconds(5));
        waits = 0;
        await Save();
    }

    /// <summary>Whoever goes back from the end of it hasn't finished it after all. What happened after this moment stays.</summary>
    async Task Write(Viewing v, double at, DateTimeOffset now, CancellationToken cancel)
    {
        var (told, finished, kept) = (false, v.Finished, v.Kept);
        try { await Write(); }
        catch { (v.Finished, v.Kept) = (finished, kept); throw; }
        if (told) await Tell(v.PersonId);

        async Task Write()
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            await db.InTurn(async () =>
            {
                if (!await db.People.AnyAsync(p => p.Id == v.PersonId, cancel)) return;
                var rows = await Rows(db, v.PersonId, v.TitleId, cancel);
                if (rows.TryGetValue(v.Covers[0], out var there) && there.MovedAt > now) return;
                PlaceRow Row((int Season, int Number) of)
                {
                    if (rows.TryGetValue(of, out var row)) return row;
                    db.Add(rows[of] = row = new() { PersonId = v.PersonId, TitleId = v.TitleId, Season = of.Season, Episode = of.Number });
                    return row;
                }

                if (at >= v.End)
                {
                    foreach (var one in v.Covers)
                    {
                        var row = Row(one);
                        if (!v.Finished) v.Before[one] = (row.Times, row.WatchedAt);
                        if (!v.Finished) (row.Times, row.WatchedAt) = (row.Times + 1, now);
                        (row.At, row.PlayedAt) = (null, now);
                    }

                    Row(v.Covers[0]).Length = v.Length;
                    told = !v.Finished;
                    (v.Finished, v.Kept) = (true, true);
                }
                else
                {
                    if (v.Finished)
                    {
                        foreach (var one in v.Covers) (Row(one).Times, Row(one).WatchedAt) = v.Before.GetValueOrDefault(one);
                        (v.Finished, told) = (false, true);
                    }

                    if (at >= Look)
                    {
                        var row = Row(v.Covers[0]);
                        (row.At, row.Length, row.PlayedAt) = (at, v.Length, now);
                        told |= !v.Kept;
                        v.Kept = true;
                    }
                    else if (v.Kept)
                    {
                        // Back at the beginning: there is nothing to go on from any more
                        var row = Row(v.Covers[0]);
                        row.At = null;
                        if (row.Times == 0) row.PlayedAt = now;
                    }
                }

                await db.SaveChangesAsync(cancel);
            }, cancel);
        }
    }

    // ---------- Files ----------

    /// <summary>Tells one copy from another without saying where it lies.</summary>
    internal static string CopyId(HeldFile f) => Ids.Hash(f.Path)[..12];

    internal static HeldFile? Best(IEnumerable<HeldFile> files) => files.OrderByDescending(f => f.Facts.Resolution ?? 0).ThenByDescending(f => f.Size).FirstOrDefault();
}
