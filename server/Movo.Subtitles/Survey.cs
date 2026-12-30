using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>One at a time for each title. The finder, a page and a person can want to change the same subtitles in the same moment.</summary>
sealed class TitleTurns
{
    readonly ConcurrentDictionary<string, SemaphoreSlim> all = new();

    public async Task<IDisposable> Take(string titleId, CancellationToken cancel)
    {
        var one = all.GetOrAdd(titleId, _ => new(1));
        await one.WaitAsync(cancel);
        return new Turn(one);
    }

    sealed class Turn(SemaphoreSlim one) : IDisposable
    {
        int over;
        public void Dispose() { if (Interlocked.Exchange(ref over, 1) == 0) one.Release(); }
    }
}

/// <summary>What everybody here reads, and what counts for a title.</summary>
sealed record Household(SubtitleChoices Choices, IReadOnlyList<string> Home, IReadOnlyDictionary<string, ReaderRow> Readers, DateTimeOffset? StartedAt)
{
    public IReadOnlyList<string> Of(string personId) => Readers.GetValueOrDefault(personId)?.Languages ?? Home;
    public bool Hears(string personId) => Readers.GetValueOrDefault(personId)?.Sounds ?? Choices.Sounds;
}

/// <summary>
/// Looks at what is there: which videos the library has, what they speak, what lies inside and next to them, and what that leaves to find. It also follows movo's own files when their film
/// gets another name or makes way for a better copy. It never asks an outside service.
/// </summary>
sealed class Survey(IDbContextFactory<Db> dbs, Others others, ILibrary library, ICatalogue catalogue, ITracks tracks, TitleTurns turns, Shelving shelving, Live live, TimeProvider clock, ILogger<Survey> log)
{
    readonly ConcurrentDictionary<string, byte> due = new();
    bool everything = true;

    public void Soon(IEnumerable<string> titleIds) { foreach (var id in titleIds) due[id] = 0; }
    public void All() => everything = true;

    public async Task<Household> Household(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var settings = new Settings(db);
        var choices = await settings.Get<SubtitleChoices>(cancel);
        var home = choices.Home ?? await Usual(cancel);
        return new(choices, home, await db.Set<ReaderRow>().AsNoTracking().ToDictionaryAsync(r => r.PersonId, cancel), (await settings.Get<SubtitleStarted>(cancel)).At);
    }

    /// <summary>Until somebody chooses: the languages the household wants to hear.</summary>
    async Task<IReadOnlyList<string>> Usual(CancellationToken cancel)
    {
        try { if ((await others.Ask<IReleases, QualityChoices>(r => r.Choices(TitleKind.Movie, cancel))).Languages.Select(l => Tongues.Of(l)?.Code).OfType<string>().Distinct().ToList() is { Count: > 0 } heard) return heard; }
        catch (Problem) { }
        return ["en"];
    }

    /// <summary>Everything that changed since the last time. After a start, after a backup and once a day that is the whole library.</summary>
    public async Task Go(CancellationToken cancel)
    {
        var whole = everything;
        everything = false;
        var ids = due.Keys.ToList();
        foreach (var id in ids) due.TryRemove(id, out _);
        if (whole)
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            ids = [.. ids.Union((await library.All(cancel)).Select(h => h.TitleId)).Union(await db.Set<VideoRow>().Select(v => v.TitleId).Distinct().ToListAsync(cancel))];
        }

        if (ids.Count == 0) return;
        var home = await Household(cancel);
        var changed = false;
        foreach (var some in ids.Chunk(200))
        {
            var askers = await others.Ask<IRequests, IReadOnlyDictionary<string, IReadOnlyList<string>>>(r => r.Askers(some, cancel));
            foreach (var id in some)
                try { changed |= await Title(id, home, askers.GetValueOrDefault(id) ?? [], cancel); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException or DbUpdateException or Problem)
                {
                    log.LogWarning("The subtitles of {Title} couldn't be looked at: {Error}", id, e.GetType().Name);
                    due[id] = 0;
                }
            if (changed) await live.Changed("subtitles", "library");
        }
    }

    public async Task<bool> Title(string titleId, CancellationToken cancel) => await Title(titleId, await Household(cancel), (await others.Ask<IRequests, IReadOnlyDictionary<string, IReadOnlyList<string>>>(r => r.Askers([titleId], cancel))).GetValueOrDefault(titleId) ?? [], cancel);

    async Task<bool> Title(string titleId, Household home, IReadOnlyList<string> askers, CancellationToken cancel)
    {
        var holding = await library.Of(titleId, cancel);
        using var turn = await turns.Take(titleId, cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var before = await db.Set<VideoRow>().Where(v => v.TitleId == titleId).ToListAsync(cancel);
        var pieces = await db.Set<PieceRow>().Where(p => p.TitleId == titleId).ToListAsync(cancel);
        var files = await db.Set<FileRow>().Where(f => f.TitleId == titleId && f.Stage == FileStage.Here).ToListAsync(cancel);
        var folders = new Dictionary<string, IReadOnlyList<string>?>(Shelf.Same);
        IReadOnlyList<Beside>? Next(string path) => folders.TryGetValue(Path.GetDirectoryName(path)!, out var names) || folders.TryAdd(Path.GetDirectoryName(path)!, names = Shelf.Names(Path.GetDirectoryName(path)!)) ? names is null ? null : Shelf.Of(path, names) : null;

        // ---------- The videos ----------
        var now = clock.GetUtcNow();
        var was = before.ConvertAll(v => Copy(v, v.Path));
        var videos = new List<VideoRow>();
        var held = (holding?.Files ?? []).Where(f => !Directory.Exists(f.Path)).ToList();
        foreach (var file in held)
        {
            var row = before.FirstOrDefault(v => v.Path == file.Path);
            // The disk is away, or the file is on its way. What movo knew stays
            if (Shelf.Stamp(file.Path) is not { } stamp) { if (row is not null) videos.Add(row); continue; }
            if (row?.Stamp != stamp)
            {
                // The same file under another name keeps everything movo knew about it
                var moved = was.FirstOrDefault(v => v.Stamp == stamp && v.Path != file.Path && held.All(h => h.Path != v.Path));
                var fresh = moved is not null ? Copy(moved, file.Path) : await Look(file, titleId, stamp, now, cancel);
                foreach (var p in pieces.Where(p => p.VideoPath == moved?.Path)) p.VideoPath = file.Path;
                foreach (var f in files.Where(f => f.VideoPath == moved?.Path)) f.VideoPath = file.Path;
                if (row is null) db.Add(row = fresh);
                else
                {
                    // Under the same name there is another film now, so what movo tried for the old one says nothing
                    db.Entry(row).CurrentValues.SetValues(fresh);
                    foreach (var p in pieces.Where(p => p.VideoPath == file.Path)) (p.Tries, p.PassedOver, p.BeganAt, p.LastAt, p.NextAt, p.Held) = (0, 0, null, null, null, null);
                }
            }

            var (first, last) = (file.Episodes.MinBy(e => (e.Season, e.Number)), file.Episodes.MaxBy(e => (e.Season, e.Number)));
            (row.Season, row.Episode, row.Last) = (first?.Season, first?.Number, last?.Number);
            if (Next(file.Path) is { } beside) row.Beside = Known(file.Path, beside, row.Beside);
            videos.Add(row);
        }

        db.RemoveRange(before.Where(b => !videos.Contains(b)));
        await db.SaveChangesAsync(cancel);

        // ---------- movo's own files ----------
        foreach (var f in files) await Follow(f);
        await db.SaveChangesAsync(cancel);

        // ---------- What that leaves ----------
        var read = home.Home.Concat(home.Readers.Values.SelectMany(r => r.Languages)).Distinct().ToList();
        var wanted = home.Home.Concat(askers.SelectMany(home.Of)).ToHashSet();
        var loud = home.Choices.Sounds || askers.Any(home.Hears);
        foreach (var video in videos)
        {
            var own = pieces.Where(p => p.VideoPath == video.Path).ToList();
            foreach (var code in read.Union(own.Where(p => p.AskedAt is not null || p.FileId is not null || p.WrongAt is not null).Select(p => p.Language)))
            {
                Piece(video, code, Kind.Full, own, wanted.Contains(code), loud);
                // Whoever reads along sees the foreign words anyway. They are only missing where the film speaks this language and then doesn't
                if (home.Choices.Foreign && video.Speaks.Contains(code)) Piece(video, code, Kind.Foreign, own, wanted.Contains(code), false);
            }
        }

        foreach (var p in pieces)
            if (videos.FirstOrDefault(v => v.Path == p.VideoPath) is not { } on) db.Remove(p);
            else if (p.FileId is null && p.AskedAt is null && (!read.Contains(p.Language) || p.Kind is Kind.Foreign && (!home.Choices.Foreign || !on.Speaks.Contains(p.Language)))) db.Remove(p);
        return await db.SaveChangesAsync(cancel) > 0;

        void Piece(VideoRow video, string code, Kind kind, List<PieceRow> own, bool wants, bool sounds)
        {
            var p = own.FirstOrDefault(x => x.Language == code && x.Kind == kind);
            if (p is null)
            {
                // What somebody asked for goes on with a better copy of the film
                var gone = pieces.FirstOrDefault(x => x.Season == video.Season && x.Episode == video.Episode && x.Language == code && x.Kind == kind && x.AskedAt is not null && videos.All(v => v.Path != x.VideoPath));
                db.Add(p = new() { Id = Ids.New(), VideoPath = video.Path, TitleId = titleId, Language = code, Kind = kind, AskedAt = gone?.AskedAt, Anyway = gone?.Anyway ?? false });
            }

            (p.Season, p.Episode, p.Old) = (video.Season, video.Episode, home.StartedAt is not { } start || video.SeenAt < start);
            var mine = files.Where(f => f.Stage is FileStage.Here && f.VideoPath == video.Path && f.Language == code && f.Kind == kind).MaxBy(f => f.At);
            var theirs = video.Beside.Where(b => b.Language == code && b.Foreign == kind is Kind.Foreign && files.All(f => f.Stage is not FileStage.Here || !Shelf.Same.Equals(f.Path, Path.Combine(Path.GetDirectoryName(video.Path)!, b.Name)))).OrderBy(b => b.Sounds).FirstOrDefault();
            var inside = video.Inside.Where(t => t.Language == code && t.Foreign == kind is Kind.Foreign).OrderBy(t => t.Sounds != sounds).FirstOrDefault();
            (p.FileId, p.Name) = (mine?.Id, mine is null ? theirs?.Name : null);
            var has = mine is not null || theirs is not null ? Has.File : inside is not null && !p.Anyway ? Has.Inside
                : kind is Kind.Full && home.Choices.Skip && video.Speaks.Contains(code) && !p.Anyway ? Has.NotNeeded : p.Has is Has.Stopped ? Has.Stopped : Has.Nothing;
            if (has is Has.File or Has.Inside or Has.NotNeeded) p.Held = null;
            p.Sounds = has is Has.File ? mine?.Sounds ?? theirs!.Sounds : has is Has.Inside && inside!.Sounds;
            // One that is gone again is looked for from the start
            if (p.Has is Has.File && has is Has.Nothing) (p.Tries, p.BeganAt, p.NextAt) = (0, null, null);
            p.Has = has;
            p.Auto = p.AskedAt is not null || wants && (!p.Old || home.Choices.Old);
            // A guess goes on looking for one that was made for this copy, and so does one that somebody said is no good
            var looks = has is Has.Nothing && p.Held is null || has is Has.File && (p.Replace || mine is { Fit: SubtitleFit.Likely, From: SubtitleFrom.Service, Keep: false });
            // Most films have no foreign words of their own, so after three times movo leaves it
            p.NextAt = looks && (kind is Kind.Full || p.Tries < Finder.Foreign) ? p.NextAt ?? now : null;
        }

        async Task Follow(FileRow f)
        {
            var video = videos.FirstOrDefault(v => v.Path == f.VideoPath);
            if (Shelf.HashOf(f.Path) != f.Hash)
            {
                // Somebody moved it, or changed it, or took it away. By what is in it movo knows it again
                var there = videos.OrderBy(v => v.Path != f.VideoPath).SelectMany(v => v.Beside.Where(b => b.Language == f.Language && b.Name.EndsWith(".srt", StringComparison.OrdinalIgnoreCase)).Select(b => (Video: v, Path: Path.Combine(Path.GetDirectoryName(v.Path)!, b.Name))))
                    .FirstOrDefault(x => files.All(o => o == f || !Shelf.Same.Equals(o.Path, x.Path)) && Shelf.HashOf(x.Path) == f.Hash);
                if (there.Video is null)
                {
                    // While its folder is away nobody can say that it is gone
                    if (Directory.Exists(Path.GetDirectoryName(f.Path))) (f.Stage, f.GoneAt, f.WithFilm) = (FileStage.Gone, now, video is null);
                    return;
                }

                (f.Path, f.VideoPath, video) = (there.Path, there.Video.Path, there.Video);
            }

            if (video is not null && video.Stamp == f.VideoStamp)
            {
                // Somebody gave the film another name and left the subtitles behind
                if (Path.GetDirectoryName(f.Path) == Path.GetDirectoryName(video.Path) && Shelf.Of(video.Path, [Path.GetFileName(f.Path)]).Count > 0) return;
                await shelving.Follow(db, f, video, null, cancel);
                folders.Clear();
                return;
            }

            if (video is null)
            {
                // Only when the film itself is really gone. A library folder that somebody took out of movo keeps its files
                if (File.Exists(f.VideoPath) || !Directory.Exists(Path.GetDirectoryName(f.VideoPath))) return;
                video = videos.FirstOrDefault(v => v.Season == f.Season && v.Episode == f.Episode && files.All(o => o == f || o.VideoPath != v.Path || o.Language != f.Language));
            }

            // Another copy of the film is here now. The words stay if they fit it too, and otherwise movo looks for new ones
            await shelving.Follow(db, f, video, was.FirstOrDefault(v => v.Stamp == f.VideoStamp), cancel);
            folders.Clear();
            if (video is not null && Next(video.Path) is { } names) video.Beside = Known(video.Path, names, video.Beside);
        }
    }

    /// <summary>Dune.srt doesn't say what it is in, so the words do. Read once for each file.</summary>
    static IReadOnlyList<Beside> Known(string video, IReadOnlyList<Beside> all, IReadOnlyList<Beside> before) => [.. all.Select(b =>
    {
        if (b.Language is not null || !Shelf.Readable(b.Name)) return b;
        if (before.FirstOrDefault(o => o.Name == b.Name && o.Stamp == b.Stamp) is { } was) return was;
        try { return Shelf.Read(Path.Combine(Path.GetDirectoryName(video)!, b.Name)) is { } bytes ? b with { Language = Tongues.Guess(Text.Read(bytes, null).Lines.Select(l => Text.Bare(l.Text)))?.Code } : b; }
        catch (Problem) { return b; }
    })];

    async Task<VideoRow> Look(HeldFile file, string titleId, string stamp, DateTimeOffset now, CancellationToken cancel)
    {
        var facts = tracks.Read(file.Path);
        static IReadOnlyList<string> Codes(IEnumerable<string> names) => [.. names.Select(n => Tongues.Of(n)?.Code).OfType<string>().Distinct()];
        // The file knows best. When it doesn't say, its name does, and otherwise it is what the film was made in
        var speaks = Codes(facts is { Sound.Count: > 0 } ? facts.Sound : file.Facts.Languages);
        if (speaks.Count == 0)
            try { speaks = Codes([(await catalogue.Title(titleId, cancel)).OriginalLanguage]); }
            catch (Exception e) when (e is Problem or HttpRequestException) { }
        return new()
        {
            Path = file.Path, TitleId = titleId, Stamp = stamp, Size = file.Size, SeenAt = now, Minutes = facts?.Minutes, Speed = facts?.Speed, Fingerprint = Shelf.Fingerprint(file.Path),
            Speaks = speaks,
            Inside = [.. (facts?.Subtitles ?? []).Select(t => new Track(t.Number, Tongues.Of(t.Language)?.Code ?? (t.Words && t.Language is null ? Tongues.Guess((tracks.Lines(file.Path, t.Number, 40) ?? []).Select(l => l.Text).OfType<string>())?.Code : null), t.Forced, t.Sounds, t.Words))],
        };
    }

    static VideoRow Copy(VideoRow v, string path) => new() { Path = path, TitleId = v.TitleId, Stamp = v.Stamp, Size = v.Size, SeenAt = v.SeenAt, Minutes = v.Minutes, Speed = v.Speed, Fingerprint = v.Fingerprint, Speaks = v.Speaks, Inside = v.Inside, Beside = v.Beside };

    public void Restart() { due.Clear(); everything = true; }
}
