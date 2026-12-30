using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>What the pages show. A member never gets a path, a file's name, or who reads what.</summary>
sealed class Views(IDbContextFactory<Db> dbs, ISite site, Survey survey, Looking looking, Others others, ILibrary library, ICatalogue catalogue, ITracks tracks, Store store, TimeProvider clock)
{
    public static SubtitleLanguage View(string code) => Tongues.Need(code).View;
    static IReadOnlyList<SubtitleLanguage> Of(IEnumerable<string> codes) => [.. codes.Select(View)];

    async Task<IReadOnlyDictionary<string, PersonRef>> People(Db db, CancellationToken cancel) => await db.People.AsNoTracking().ToDictionaryAsync(p => p.Id, p => new PersonRef(p.Id, p.Name), cancel);

    public async Task<SubtitlesView> Now(Caller who, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var boss = await db.People.AsNoTracking().Where(p => p.Role == Role.Owner).Select(p => p.Name).FirstOrDefaultAsync(cancel) ?? "";
        var (home, state) = (await survey.Household(cancel), await site.State(cancel));
        return new(state.Service, state.Left, state.Most, state.GoesOnAt, state.Since, boss, Of(home.Home), Of(home.Of(who.Id)), site.Credit) { KeyRefused = state.KeyRefused };
    }

    // ---------- One title ----------

    public async Task<TitleSubtitles> Title(string titleId, Caller who, CancellationToken cancel)
    {
        if (await library.Of(titleId, cancel) is not { } holding)
        {
            // It doesn't have to be here to say what would come with it
            var (all, title) = (await survey.Household(cancel), await catalogue.Title(titleId, cancel));
            var spoken = Tongues.Of(title.OriginalLanguage)?.Code;
            var off = (await site.State(cancel)).Service is SubtitleService.Off;
            return new(titleId, title.Kind, false, [], off ? [] : Of(all.Home.Concat(all.Of(who.Id)).Distinct().Where(c => !all.Choices.Skip || c != spoken)));
        }

        await using var db = await dbs.CreateDbContextAsync(cancel);
        var known = await db.Set<VideoRow>().AsNoTracking().Where(v => v.TitleId == titleId).Select(v => v.Path).ToListAsync(cancel);
        // It has only just arrived. Otherwise a look at the disk can wait for the next round, because a disk that sleeps would hold up the page
        if (holding.Files.Any(f => !known.Contains(f.Path))) await survey.Title(titleId, cancel);
        else survey.Soon([titleId]);
        return await Title(db, titleId, who, cancel);
    }

    public async Task<TitleSubtitles> Title(Db db, string titleId, Caller who, CancellationToken cancel)
    {
        var (home, state, people) = (await survey.Household(cancel), await site.State(cancel), await People(db, cancel));
        var videos = await db.Set<VideoRow>().AsNoTracking().Where(v => v.TitleId == titleId).ToDictionaryAsync(v => v.Path, cancel);
        var pieces = await db.Set<PieceRow>().AsNoTracking().Where(p => p.TitleId == titleId).ToListAsync(cancel);
        var files = await db.Set<FileRow>().AsNoTracking().Where(f => f.TitleId == titleId && f.Stage == FileStage.Here).ToDictionaryAsync(f => f.Id, cancel);
        var tells = await db.Set<TellRow>().AsNoTracking().Where(t => t.TitleId == titleId && t.PersonId == who.Id).ToDictionaryAsync(t => t.Language, t => t.On, cancel);
        var askers = await Askers([titleId], cancel);
        var asked = askers.GetValueOrDefault(titleId)?.Contains(who.Id) is true;
        var (mine, all) = (home.Of(who.Id), new List<TitleLanguage>());
        var order = mine.Concat(home.Home).Distinct().ToList();
        foreach (var group in pieces.Where(p => p.Kind is Kind.Full).GroupBy(p => p.Language).OrderBy(g => order.IndexOf(g.Key) is >= 0 and var i ? i : 99).ThenBy(g => g.Key, StringComparer.Ordinal))
        {
            var (reads, homes) = (mine.Contains(group.Key), home.Home.Contains(group.Key));
            // One that only whoever asked for this title reads is for the people who run movo to see. Everybody else would learn from it who reads what
            var theirs = who.RunsMovo && Wanted(home, askers, titleId, group.Key);
            if (!reads && !homes && !theirs && group.All(p => p.Has is Has.Nothing or Has.NotNeeded or Has.Stopped && p.AskedAt is null)) continue;
            // Two copies of one film are one line, and it says what one of them still lacks
            var shown = group.Where(p => videos.ContainsKey(p.VideoPath)).GroupBy(p => (p.Season, p.Episode)).Select(g => g.OrderBy(p => p.Has is Has.Nothing ? 0 : 1).ThenByDescending(p => videos[p.VideoPath].Size).First())
                .OrderBy(p => p.Season).ThenBy(p => p.Episode).SelectMany(p => Enumerable.Range(p.Episode ?? 0, p.Episode is { } first && videos[p.VideoPath].Last is { } last && last > first && last - first < 50 ? last - first + 1 : 1)
                    .Select(n => Piece(p, videos[p.VideoPath], p.FileId is { } id ? files.GetValueOrDefault(id) : null, pieces.Any(f => f.Kind is Kind.Foreign && f.VideoPath == p.VideoPath && f.Language == p.Language && f.Has is Has.File), state, who, people) with { Episode = p.Episode is null ? null : n })).ToList();
            if (shown.Count > 0) all.Add(new(View(group.Key), homes, reads, tells.TryGetValue(group.Key, out var on) ? on : asked && reads, shown));
        }

        return new(titleId, titleId.StartsWith("m-", StringComparison.Ordinal) ? TitleKind.Movie : TitleKind.Series, true, all, []);
    }

    public SubtitlePiece Piece(PieceRow p, VideoRow video, FileRow? file, bool foreign, SiteState service, Caller who, IReadOnlyDictionary<string, PersonRef> people)
    {
        var at = looking.At(p.Id);
        var soon = p.NextAt <= clock.GetUtcNow() && (p.Auto || p.AskedAt is not null || p.Replace);
        var state = p.Has switch
        {
            _ when at is not null => SubtitleState.Looking,
            // Somebody said a moment ago that these are no good, and it is the next one
            Has.File when soon && p.Replace && p.AskedAt is not null && service is { Service: SubtitleService.Fine, Left: not 0 } => SubtitleState.Looking,
            Has.File or Has.Inside when p.WrongAt is not null => SubtitleState.Wrong,
            Has.File => SubtitleState.Here,
            Has.Inside => SubtitleState.Inside,
            Has.NotNeeded => SubtitleState.NotNeeded,
            _ when p.Held is not null => SubtitleState.NotSaved,
            _ when service.Service is SubtitleService.Off => SubtitleState.Off,
            Has.Stopped => SubtitleState.Older,
            _ when !p.Auto && p.AskedAt is null => SubtitleState.Older,
            _ when service.Service is SubtitleService.Refused => SubtitleState.Refused,
            _ when !soon && p.Tries > 0 => SubtitleState.NoneYet,
            _ when service.Service is SubtitleService.UsedUp => SubtitleState.UsedUp,
            _ when service.Service is SubtitleService.Away => SubtitleState.Away,
            // Somebody pressed a moment ago, and it is the next one
            _ when soon && p.AskedAt is not null => SubtitleState.Looking,
            _ => SubtitleState.Waiting,
        };
        var here = p.Has is Has.File;
        return new(p.Season, p.Episode, state)
        {
            Step = state is SubtitleState.Looking ? at?.Step ?? SubtitleStep.Asking : null, Found = at?.Found,
            From = !here ? null : file?.From ?? SubtitleFrom.Film, Fit = !here ? null : file?.Fit, MovedBy = here ? file?.Moved : null, At = here ? file?.At : null, Sounds = p.Sounds && p.Has is Has.File or Has.Inside, Foreign = foreign,
            Tries = p.Tries, PassedOver = p.PassedOver, LastAt = p.LastAt, NextAt = state is SubtitleState.UsedUp ? service.GoesOnAt : state is SubtitleState.Away ? service.AgainAt : state is SubtitleState.NoneYet or SubtitleState.Waiting or SubtitleState.Here ? p.NextAt : null,
            Mine = p.WrongAt is not null && p.WrongBy == who.Id, SaidBy = who.RunsMovo && p.WrongBy is { } by ? people.GetValueOrDefault(by) : null,
            File = who.RunsMovo && here ? file is not null ? Path.GetFileName(file.Path) : p.Name : null,
        };
    }

    public async Task<SubtitleDetail> Detail(string titleId, string language, int? season, int? episode, Caller who, CancellationToken cancel)
    {
        var title = await Title(titleId, who, cancel);
        var of = title.Languages.FirstOrDefault(l => l.Language.Code == language) ?? throw Problem.Missing("movo has nothing about this language here.");
        var piece = of.Pieces.FirstOrDefault(p => p.Season == season && p.Episode == episode) ?? (season is null ? of.Pieces[0] : throw Problem.Missing("This episode isn't here."));
        await using var db = await dbs.CreateDbContextAsync(cancel);
        if (await Find(db, titleId, language, piece.Season, piece.Episode, cancel) is not var (row, video)) return new(of, piece, []);
        var path = await PathOf(db, row, video, cancel);
        return new(of, piece, await Task.Run(() => Lines(row, video, path), cancel));
    }

    /// <summary>A few lines from different places. Out of a film only when they are words.</summary>
    IReadOnlyList<SubtitleLine> Lines(PieceRow p, VideoRow video, string? path)
    {
        const int some = 6;
        if (p.Has is Has.Inside && video.Inside.Where(t => t.Language == p.Language && !t.Foreign && t.Words).OrderBy(t => t.Sounds != p.Sounds).FirstOrDefault() is { } track)
            return [.. tracks.Lines(video.Path, track.Number, some).Where(l => l.Text is not null).Select(l => new SubtitleLine(l.At, Text.Bare(Text.Clean(Text.Plain(l.Text!).Split('\n'))))).Where(l => l.Text.Length > 0)];
        if (path is null || !Shelf.Readable(path) || Shelf.Read(path) is not { } bytes) return [];
        try { return Some(Text.Read(bytes, Tongues.Need(p.Language)).Lines, some); }
        catch (Problem) { return []; }
    }

    public static IReadOnlyList<SubtitleLine> Some(IReadOnlyList<Said> lines, int some) =>
        [.. Enumerable.Range(1, some).Select(n => lines[(int)((long)n * lines.Count / (some + 1))]).DistinctBy(l => l.At).Select(l => new SubtitleLine(l.At, Text.Bare(l.Text)))];

    /// <summary>The piece an action is about: of two copies the one that has a file, and of those the larger one.</summary>
    public static async Task<(PieceRow Piece, VideoRow Video)?> Find(Db db, string titleId, string language, int? season, int? episode, CancellationToken cancel)
    {
        var videos = (await db.Set<VideoRow>().AsNoTracking().Where(v => v.TitleId == titleId && v.Season == season).ToListAsync(cancel)).Where(v => v.Episode == episode || v.Episode < episode && v.Last >= episode).ToDictionary(v => v.Path);
        var pieces = await db.Set<PieceRow>().AsNoTracking().Where(p => p.TitleId == titleId && p.Language == language && p.Kind == Kind.Full).ToListAsync(cancel);
        return pieces.Where(p => videos.ContainsKey(p.VideoPath)).OrderByDescending(p => p.Has is Has.File).ThenByDescending(p => videos[p.VideoPath].Size).FirstOrDefault() is { } piece ? (piece, videos[piece.VideoPath]) : null;
    }

    public static async Task<string?> PathOf(Db db, PieceRow p, VideoRow video, CancellationToken cancel) => p.FileId is { } id ? (await db.Set<FileRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, cancel))?.Path
        : p is { Has: Has.File, Name: { } name } ? Path.Combine(Path.GetDirectoryName(video.Path)!, name) : null;

    // ---------- What each person reads ----------

    public async Task<MySubtitles> Mine(Caller who, CancellationToken cancel)
    {
        var home = await survey.Household(cancel);
        return new(home.Of(who.Id), home.Hears(who.Id), !home.Readers.ContainsKey(who.Id), Of(home.Home), [.. Tongues.All.Select(t => t.View)]);
    }

    // ---------- For whoever runs movo ----------

    Task<IReadOnlyDictionary<string, IReadOnlyList<string>>> Askers(IReadOnlyCollection<string> titles, CancellationToken cancel) => others.Ask<IRequests, IReadOnlyDictionary<string, IReadOnlyList<string>>>(r => r.Askers(titles, cancel));

    static bool Wanted(Household home, IReadOnlyDictionary<string, IReadOnlyList<string>> askers, string titleId, string language) => askers.GetValueOrDefault(titleId)?.Any(a => home.Of(a).Contains(language)) is true;

    public async Task<SubtitleSettings> Settings(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (home, state, people) = (await survey.Household(cancel), await site.State(cancel), await People(db, cancel));
        var lacks = await db.Set<PieceRow>().AsNoTracking().Where(p => p.Kind == Kind.Full && p.Has == Has.Nothing).Select(p => new { p.TitleId, p.Language, p.Old, p.Auto, p.Tries }).ToListAsync(cancel);
        var waiting = lacks.Where(p => p.Auto).Select(p => p.TitleId).Distinct().Count();
        var askers = await Askers([.. lacks.Where(p => p.Old && !home.Home.Contains(p.Language)).Select(p => p.TitleId).Distinct()], cancel);
        var old = lacks.Where(p => p.Old && (home.Home.Contains(p.Language) || Wanted(home, askers, p.TitleId, p.Language))).Select(p => p.TitleId).Distinct().Count();
        var left = lacks.Where(p => p.Old && p.Auto && p.Tries == 0).Select(p => p.TitleId).Distinct().Count();
        var last = await db.Set<ChangeRow>().AsNoTracking().OrderByDescending(c => c.At).FirstOrDefaultAsync(cancel);
        var c = home.Choices;
        return new(state.Service, state.User, Math.Max(0, (state.Most ?? 0) - (state.Left ?? state.Most ?? 0)), state.Most ?? 0, state.GoesOnAt, state.Since, home.Home, c.Skip, c.Foreign, c.Sounds, c.Old, [.. Tongues.All.Select(t => t.View)],
            [.. home.Readers.Values.Where(r => people.ContainsKey(r.PersonId)).Select(r => new SubtitleReader(people[r.PersonId], Of(r.Languages), r.Sounds)).OrderBy(r => r.Person.Name, StringComparer.CurrentCulture)],
            waiting, old, c.Old && left > 0 ? new(Math.Max(0, c.OldOf - left), Math.Max(c.OldOf, left)) : null, await Locked(db, cancel), last is null ? null : (await Changes(db, [last], cancel))[0], site.Credit) { Key = state.Key, KeyFixed = site.Fixed, KeyRefused = state.KeyRefused };
    }

    /// <summary>By folder of the library, because that is what somebody gives movo the right to.</summary>
    public async Task<IReadOnlyList<LockedFolder>> Locked(Db db, CancellationToken cancel)
    {
        var held = await db.Set<PieceRow>().AsNoTracking().Where(p => p.Held != null).Select(p => new { p.TitleId, p.VideoPath }).ToListAsync(cancel);
        if (held.Count == 0) return [];
        var folders = await library.Folders(cancel);
        var docker = Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true";
        return [.. held.GroupBy(h => folders.Where(f => Inside(h.VideoPath, f.Path)).MaxBy(f => f.Path.Length)?.Path ?? Path.GetDirectoryName(h.VideoPath)!).Select(g => new LockedFolder(g.Key, g.Select(h => h.TitleId).Distinct().Count(), docker, Environment.UserName)).OrderBy(f => f.Path, StringComparer.Ordinal)];
    }

    static bool Inside(string path, string folder) => path.StartsWith(Path.TrimEndingDirectorySeparator(folder) + Path.DirectorySeparatorChar, OperatingSystem.IsLinux() ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase);

    public async Task<IReadOnlyList<SubtitleNeed>> Needs(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (state, needs) = (await site.State(cancel), new List<SubtitleNeed>());
        if (state.Service is SubtitleService.Refused)
            needs.Add(new("sign-in", state.KeyRefused ? SubtitleNeedKind.Key : SubtitleNeedKind.SignIn, await db.Set<PieceRow>().Where(p => p.Kind == Kind.Full && p.Has == Has.Nothing && (p.Auto || p.AskedAt != null)).Select(p => p.TitleId).Distinct().CountAsync(cancel), null, null, null, null, null, null));
        needs.AddRange((await Locked(db, cancel)).Select(f => new SubtitleNeed($"folder-{Ids.Hash(f.Path)[..12]}", SubtitleNeedKind.Folder, f.Titles, f.Path, null, null, null, null, null)));
        var wrong = await db.Set<PieceRow>().AsNoTracking().Where(p => p.WrongAt != null).OrderBy(p => p.WrongAt).ToListAsync(cancel);
        var (titles, people) = (await Refs(wrong.Select(p => p.TitleId), cancel), await People(db, cancel));
        needs.AddRange(wrong.Select(p => new SubtitleNeed(p.Id, SubtitleNeedKind.OutOfStep, 1, null, titles[p.TitleId], p.Season, p.Episode, View(p.Language), p.WrongBy is { } by ? people.GetValueOrDefault(by) : null)));
        return needs;
    }

    async Task<IReadOnlyDictionary<string, TitleRef>> Refs(IEnumerable<string> titleIds, CancellationToken cancel)
    {
        var ids = titleIds.Distinct().ToList();
        var known = await catalogue.Known(ids, cancel);
        return ids.ToDictionary(id => id, id => known.GetValueOrDefault(id) is { } t ? new TitleRef(id, t.Kind, t.Name, t.Year) : new(id, id.StartsWith("m-", StringComparison.Ordinal) ? TitleKind.Movie : TitleKind.Series, "Unknown title", null));
    }

    public async Task<SubtitleHistory> History(int skip, int take, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var rows = await db.Set<ChangeRow>().AsNoTracking().OrderByDescending(c => c.At).ThenByDescending(c => c.Id).Skip(Math.Max(0, skip)).Take(Math.Clamp(take, 1, 200)).ToListAsync(cancel);
        return new(await Changes(db, rows, cancel), await db.Set<ChangeRow>().CountAsync(cancel));
    }

    public async Task<IReadOnlyList<SubtitleChange>> Changes(Db db, IReadOnlyList<ChangeRow> rows, CancellationToken cancel)
    {
        var (titles, people) = (await Refs(rows.Select(r => r.TitleId), cancel), await People(db, cancel));
        var ids = rows.SelectMany(r => new[] { r.Before, r.After }).OfType<string>().ToHashSet();
        var files = await db.Set<FileRow>().AsNoTracking().Where(f => ids.Contains(f.Id)).ToDictionaryAsync(f => f.Id, cancel);
        var places = rows.Select(r => r.TitleId).ToHashSet();
        var here = (await db.Set<PieceRow>().AsNoTracking().Where(p => places.Contains(p.TitleId)).Select(p => new { p.TitleId, p.Season, p.Episode, p.Language }).ToListAsync(cancel)).ToHashSet();
        var young = clock.GetUtcNow() - Store.Keeps;
        return [.. rows.Select(r => new SubtitleChange(r.Id, r.At, titles[r.TitleId], r.Season, r.Episode, View(r.Language), r.Text, r.By is { } by ? people.GetValueOrDefault(by) : null, r.Undone,
            !r.Undone && (r.Before ?? r.After) is not null && r.At > young && here.Contains(new { r.TitleId, r.Season, r.Episode, r.Language }) && (r.Before is null || files.GetValueOrDefault(r.Before) is { } was && store.Has(was.Hash))))];
    }
}
