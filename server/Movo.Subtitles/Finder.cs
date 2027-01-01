using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>What movo is doing right now, for the pages. By piece.</summary>
sealed class Looking
{
    readonly ConcurrentDictionary<string, (SubtitleStep Step, int? Found)> now = new();
    public (SubtitleStep Step, int? Found)? At(string piece) => now.TryGetValue(piece, out var at) ? at : null;
    public void Set(string piece, SubtitleStep step, int? found = null) => now[piece] = (step, found);
    public void Done(string piece) => now.TryRemove(piece, out _);
}

/// <summary>
/// Finds what is missing, one film after the other: what somebody asked for first, then what is new, then what was here before, and of a series the first episodes first. It asks the service
/// again every day for two weeks, then every week, then every month.
/// </summary>
sealed class Finder(IServiceScopeFactory scopes, ISite site, IDbContextFactory<Db> dbs, Survey survey, Shelving shelving, TitleTurns turns, Store store, Looking looking, News news, Others others, ICatalogue catalogue, ILibrary library, Live live, Bus bus, TimeProvider clock, ILogger<Finder> log) : Loop(scopes, log)
{
    /// <summary>How many files movo takes for one film in one go when they turn out not to fit. Each counts.</summary>
    const int AtOnce = 3;
    public const int Foreign = 3;
    DateTimeOffset tidied, looked;

    protected override TimeSpan Begins => TimeSpan.FromMinutes(2);
    protected override TimeSpan Every => TimeSpan.FromMinutes(1);
    DateTimeOffset Now => clock.GetUtcNow();

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        await shelving.Recover(cancel);
        if (Now - looked > TimeSpan.FromDays(1)) { looked = Now; survey.All(); }
        await survey.Go(cancel);
        await SaveHeld(cancel);
        var state = await site.State(cancel);
        // A new day has begun, or enough time has passed since it last didn't answer or didn't take the key
        if (state.Service is SubtitleService.Fine && state.Left is null || state.AgainAt <= Now) await site.Check(cancel);
        var said = new Dictionary<(string Title, string Language), (int Found, int Not)>();
        while ((await site.State(cancel)).Service is SubtitleService.Fine && await Next(cancel) is { } video)
            try { await Look(video, said, cancel); }
            catch (SiteTrouble) { break; }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // One film that can't be done never holds up the others
                log.LogWarning("Subtitles couldn't be looked for: {Error}", e.GetType().Name);
                await using var db = await dbs.CreateDbContextAsync(cancel);
                await Due(db, Now).Where(p => p.VideoPath == video).ExecuteUpdateAsync(u => u.SetProperty(p => p.NextAt, Now.AddHours(1)), cancel);
            }
        await Log(said, cancel);
        await news.Send(cancel);
        if (Now - tidied > TimeSpan.FromHours(6)) { tidied = Now; await Tidy(cancel); }
    }

    static IQueryable<PieceRow> Due(Db db, DateTimeOffset now) => db.Set<PieceRow>().Where(p => p.NextAt <= now && p.Held == null && (p.Auto || p.AskedAt != null || p.Replace));

    async Task<string?> Next(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await Due(db, Now).OrderBy(p => p.AskedAt == null && !p.Replace).ThenBy(p => p.Old).ThenBy(p => p.Tries > 0).ThenBy(p => p.Season == 0).ThenBy(p => p.Season).ThenBy(p => p.Episode).ThenBy(p => p.Id).Select(p => p.VideoPath).FirstOrDefaultAsync(cancel);
    }

    async Task Look(string path, Dictionary<(string, string), (int Found, int Not)> said, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var video = await db.Set<VideoRow>().AsNoTracking().FirstOrDefaultAsync(v => v.Path == path, cancel);
        var pieces = await Due(db, Now).AsNoTracking().Where(p => p.VideoPath == path).ToListAsync(cancel);
        // Some may be settled before the service is asked, and those aren't being looked for any more either
        var began = pieces;
        try
        {
            if (video is null || Shelf.Stamp(path) != video.Stamp)
            {
                // The film went while this waited. The next look at the library says what is there now
                await db.Set<PieceRow>().Where(p => p.VideoPath == path).ExecuteUpdateAsync(u => u.SetProperty(p => p.NextAt, Now.AddHours(1)), cancel);
                if (pieces.Count > 0) survey.Soon([pieces[0].TitleId]);
                return;
            }

            foreach (var p in pieces) looking.Set(p.Id, SubtitleStep.Asking);
            await live.Changed("subtitles");
            pieces = await Again(db, video, pieces, said, cancel);
            if (pieces.Count == 0) return;
            // First what was made for exactly this file, and the rest only for what that leaves
            var offers = new List<Offered>();
            try
            {
                foreach (var print in video.Fingerprint is null ? new[] { false } : [true, false])
                    if (await Lacks(db, video, pieces, offers, cancel) is { Count: > 0 } left) offers.AddRange(await site.Search(await Quest(video, left, print, false, cancel), cancel));
                offers = [.. offers.DistinctBy(o => o.Id)];
            }
            catch (Problem)
            {
                // Without the film's number there is nothing to ask for. The movie database may be away
                await db.Set<PieceRow>().Where(p => p.VideoPath == path && p.NextAt <= Now).ExecuteUpdateAsync(u => u.SetProperty(p => p.NextAt, Now.AddHours(1)), cancel);
                return;
            }

            foreach (var p in pieces) await One(db, video, p, offers, said, cancel);
        }
        finally
        {
            foreach (var p in began) looking.Done(p.Id);
            await live.Changed("subtitles");
            if (began.Count > 0) await bus.Say(new SubtitlesLooked(began[0].TitleId), cancel);
        }
    }

    /// <summary>The same copy of the film is back, so what it had comes back, too. That costs nothing.</summary>
    async Task<List<PieceRow>> Again(Db db, VideoRow video, List<PieceRow> pieces, Dictionary<(string, string), (int, int)> said, CancellationToken cancel)
    {
        var left = new List<PieceRow>();
        foreach (var p in pieces)
        {
            var was = p.Has is not Has.Nothing ? null : await db.Set<FileRow>().AsNoTracking().Where(f => f.TitleId == p.TitleId && f.VideoStamp == video.Stamp && f.Language == p.Language && f.Kind == p.Kind && f.Stage == FileStage.Gone && f.WithFilm).OrderByDescending(f => f.At).FirstOrDefaultAsync(cancel);
            if (was is null || !store.Has(was.Hash) || !await Save(p, new(was.Hash, was.From, was.Fit, $"Put the {Tongues.Need(p.Language).Name} subtitles back", was.Sounds, was.Moved, was.Offer, was.By, was.Keep), said, cancel)) left.Add(p);
        }

        return left;
    }

    /// <summary>The languages for which nothing is there yet that movo would take.</summary>
    async Task<IReadOnlyList<Tongue>> Lacks(Db db, VideoRow video, List<PieceRow> pieces, List<Offered> offers, CancellationToken cancel)
    {
        var lacks = new List<Tongue>();
        foreach (var p in pieces)
            if (offers.Count == 0 || Good(await Order(db, video, p, offers, cancel), p, null).Count == 0) lacks.Add(Tongues.Need(p.Language));
        return [.. lacks.Distinct()];
    }

    static List<Judge.Verdict> Good(IReadOnlyList<Judge.Verdict> all, PieceRow p, FileRow? now) => [.. all.Where(v => v.Fits && v.Offer.Id != now?.Offer && (p.Has is Has.Nothing || p.Replace || v.Offer.Exact))];

    /// <summary>Everything there is, for somebody who chooses.</summary>
    public async Task<IReadOnlyList<Offered>> All(VideoRow video, Tongue language, CancellationToken cancel)
    {
        var made = video.Fingerprint is null ? [] : await site.Search(await Quest(video, [language], true, true, cancel), cancel);
        return [.. made.Concat(await site.Search(await Quest(video, [language], false, true, cancel), cancel)).DistinctBy(o => o.Id)];
    }

    public async Task<Quest> Quest(VideoRow video, IReadOnlyList<Tongue> languages, bool print, bool all, CancellationToken cancel)
    {
        var title = await catalogue.Title(video.TitleId, cancel);
        return new(title.Kind, int.TryParse(video.TitleId.AsSpan(2), out var id) ? id : 0, title.ImdbId, video.Season, video.Episode, print ? video.Fingerprint : null, Path.GetFileNameWithoutExtension(video.Path), languages, all);
    }

    /// <summary>The offers for one language, the best first, with what movo learned about them before.</summary>
    public async Task<IReadOnlyList<Judge.Verdict>> Order(Db db, VideoRow video, PieceRow piece, IReadOnlyList<Offered> offers, CancellationToken cancel)
    {
        var place = RefusalRow.Of(piece.TitleId, piece.Season, piece.Episode);
        var refused = (await db.Set<RefusalRow>().AsNoTracking().Where(r => r.Place == place && (r.Stamp == null || r.Stamp == video.Stamp)).ToListAsync(cancel)).GroupBy(r => r.Offer).ToDictionary(g => g.Key, g => g.Last().Why ?? "Somebody here said that it is no good");
        var copy = (await library.Of(piece.TitleId, cancel))?.Files.FirstOrDefault(f => f.Path == video.Path)?.Facts;
        return await others.Ask<IReleases, IReadOnlyList<Judge.Verdict>>(r => Task.FromResult(Judge.Order(offers.Where(o => o.Language.Code == piece.Language), video, copy, r.Read, refused, piece.Kind, piece.Sounds)));
    }

    async Task One(Db db, VideoRow video, PieceRow piece, IReadOnlyList<Offered> offers, Dictionary<(string, string), (int Found, int Not)> said, CancellationToken cancel)
    {
        var tongue = Tongues.Need(piece.Language);
        var now = piece.FileId is { } id ? await db.Set<FileRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, cancel) : null;
        // Whether sounds should be described is about the people, and the row says it for what is there
        var home = await survey.Household(cancel);
        var askers = (await others.Ask<IRequests, IReadOnlyDictionary<string, IReadOnlyList<string>>>(r => r.Askers([piece.TitleId], cancel))).GetValueOrDefault(piece.TitleId) ?? [];
        piece.Sounds = home.Choices.Sounds || askers.Any(a => home.Of(a).Contains(piece.Language) && home.Hears(a));
        var all = await Order(db, video, piece, offers, cancel);
        var good = Good(all, piece, now);
        looking.Set(piece.Id, SubtitleStep.Comparing, all.Count);
        await live.Changed("subtitles");

        foreach (var v in good.Take(AtOnce))
        {
            Judge.Weighed weighed;
            try
            {
                var bytes = await site.Take(v.Offer.Id, cancel);
                weighed = await Judge.Weigh(bytes, v.Offer.Exact, video, tongue, piece.Kind, () => shelving.Reference(db, video, now?.Path, piece.Language, cancel));
            }
            catch (Problem p) { weighed = new([], SubtitleFit.Likely, null, p.Code is "broken" ? "The file couldn't be taken" : "The file can't be read", null, null, 0); }

            if (weighed.Why is { } why)
            {
                db.Add(new RefusalRow { Place = RefusalRow.Of(piece.TitleId, piece.Season, piece.Episode), Offer = v.Offer.Id, Stamp = video.Stamp, Why = why, At = Now });
                await db.SaveChangesAsync(cancel);
                continue;
            }

            looking.Set(piece.Id, SubtitleStep.Saving, all.Count);
            await live.Changed("subtitles");
            var says = piece.Has is not Has.File ? $"Found {tongue.Name} subtitles{(weighed.Fit is SubtitleFit.Sure ? " made for this copy" : "")}" : piece.Replace ? $"Replaced the {tongue.Name} subtitles" : "Replaced with better ones, made for this copy";
            var ready = new Ready(store.Put(Text.Write(weighed.Lines)), SubtitleFrom.Service, weighed.Fit, says, v.Offer.Sounds, weighed.Moved, v.Offer.Id);
            if (await Save(piece, ready, said, cancel)) return;
            // The folder is locked, or the film is another one by now. Another file wouldn't change that
            return;
        }

        using var turn = await turns.Take(piece.TitleId, cancel);
        var began = piece.BeganAt ?? Now;
        await db.Set<PieceRow>().Where(p => p.Id == piece.Id).ExecuteUpdateAsync(u => u.SetProperty(p => p.Tries, piece.Tries + 1).SetProperty(p => p.PassedOver, all.Count).SetProperty(p => p.BeganAt, began).SetProperty(p => p.LastAt, Now).SetProperty(p => p.NextAt, piece.Kind is Kind.Foreign && piece.Tries + 1 >= Foreign ? null : Later(began, Now, piece.Kind)), cancel);
        if (piece is { Has: Has.Nothing, Kind: Kind.Full, Tries: 0 }) Add(said, piece, 0, 1);
    }

    static DateTimeOffset? Later(DateTimeOffset began, DateTimeOffset now, Kind kind) => (now - began).TotalDays switch
    {
        var days when kind is Kind.Foreign => now.AddDays(days < 1 ? 7 : 30),
        < 13.5 => now.AddDays(1),
        < 90 => now.AddDays(7),
        _ => now.AddDays(30),
    };

    static void Add(Dictionary<(string, string), (int Found, int Not)> said, PieceRow p, int found, int not) =>
        said[(p.TitleId, p.Language)] = said.GetValueOrDefault((p.TitleId, p.Language)) is var was ? (was.Found + found, was.Not + not) : default;

    /// <summary>True when they are in their place. Locked: they wait in the store, and don't have to be taken again.</summary>
    async Task<bool> Save(PieceRow piece, Ready ready, Dictionary<(string, string), (int, int)> said, CancellationToken cancel)
    {
        using var turn = await turns.Take(piece.TitleId, cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        // Somebody may have chosen others by hand while the service was thinking
        if (await db.Set<PieceRow>().AsNoTracking().FirstOrDefaultAsync(p => p.Id == piece.Id, cancel) is not { } now || now.Has != piece.Has || now.FileId != piece.FileId) return false;
        try
        {
            await shelving.Save(piece.Id, ready, cancel);
            if (piece.Kind is Kind.Full && piece.Has is Has.Nothing) { Add(said, piece, 1, 0); await news.Arrived(piece, cancel); }
            return true;
        }
        catch (Problem p)
        {
            var held = p.Code is "locked" or "save" ? ready : null;
            await db.Set<PieceRow>().Where(x => x.Id == piece.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.Held, held).SetProperty(x => x.LastAt, Now).SetProperty(x => x.NextAt, held is null ? Now.AddHours(1) : null), cancel);
            if (held is null) survey.Soon([piece.TitleId]);
            await live.Changed("subtitles", "health");
            return false;
        }
    }

    /// <summary>What was found while a folder was locked. True when nothing waits any more.</summary>
    public async Task SaveHeld(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var waits = await db.Set<PieceRow>().AsNoTracking().Where(p => p.Held != null).ToListAsync(cancel);
        var said = new Dictionary<(string, string), (int Found, int Not)>();
        foreach (var folder in waits.GroupBy(p => Path.GetDirectoryName(p.VideoPath)!))
        {
            if (!Directory.Exists(folder.Key) || !Shelf.CanWrite(folder.Key)) continue;
            foreach (var p in folder)
                if (store.Has(p.Held!.Hash)) await Save(p, p.Held, said, cancel);
                else await db.Set<PieceRow>().Where(x => x.Id == p.Id).ExecuteUpdateAsync(u => u.SetProperty(x => x.Held, (Ready?)null).SetProperty(x => x.NextAt, Now), cancel);
        }

        if (waits.Count > 0) await live.Changed("health");
        await Log(said, cancel);
    }

    /// <summary>One line on the request, also for ten episodes.</summary>
    async Task Log(Dictionary<(string Title, string Language), (int Found, int Not)> said, CancellationToken cancel)
    {
        foreach (var ((title, language), (found, not)) in said)
        {
            var (name, film) = (Tongues.Need(language).Name, title.StartsWith("m-", StringComparison.Ordinal));
            var sure = !film || await Sure(title, language, cancel);
            var text = found > 0 ? film ? $"{name} subtitles found{(sure ? ", made for this copy" : "")}" : $"{name} subtitles found for {(found == 1 ? "1 episode" : $"{found} episodes")}"
                : film ? $"No good {name} subtitles yet. movo looks again tomorrow" : $"No good {name} subtitles yet for {(not == 1 ? "1 episode" : $"{not} episodes")}. movo looks again tomorrow";
            await others.Tell<IRequests>(r => r.Log(title, text, text, cancel));
        }

        said.Clear();
    }

    async Task<bool> Sure(string titleId, string language, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<FileRow>().Where(f => f.TitleId == titleId && f.Language == language && f.Stage == FileStage.Here).OrderByDescending(f => f.At).Select(f => f.Fit).FirstOrDefaultAsync(cancel) is SubtitleFit.Sure;
    }

    async Task Tidy(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var old = Now - Store.Keeps;
        await db.Set<TakenRow>().Where(t => t.At < old).ExecuteDeleteAsync(cancel);
        // A year of history. What can still be taken back is much younger
        var year = Now.AddDays(-365);
        await db.Set<ChangeRow>().Where(c => c.At < year).ExecuteDeleteAsync(cancel);
        await db.Set<FileRow>().Where(f => f.Stage == FileStage.Gone && f.GoneAt < year).ExecuteDeleteAsync(cancel);
        store.Sweep((await db.Set<PieceRow>().AsNoTracking().Where(p => p.Held != null).Select(p => p.Held!).ToListAsync(cancel)).Select(h => h.Hash).ToHashSet());
        if (site is OpenSubtitles o) await o.Tidy(cancel);
    }
}
