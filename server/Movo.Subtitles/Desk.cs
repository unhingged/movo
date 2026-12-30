using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>What people do. Everybody who may ask for a title can get subtitles, say what is wrong with them and move them. The rest is for people who run movo, and the addresses say so.</summary>
sealed class Desk(IDbContextFactory<Db> dbs, ISite site, Survey survey, Views views, Finder finder, Shelving shelving, TitleTurns turns, Store store, Others others, ILibrary library, ICatalogue catalogue, Live live, TimeProvider clock)
{
    sealed record Chosen(DateTimeOffset Until, string Piece, Offered Offer);
    sealed record Put(DateTimeOffset Until, string TitleId, IReadOnlyList<Said> Lines, double? Moved, SubtitleFit Fit, int Fixed);

    readonly ConcurrentDictionary<string, Chosen> offers = new();
    readonly ConcurrentDictionary<string, Put> puts = new();
    static readonly TimeSpan Hour = TimeSpan.FromHours(1);
    DateTimeOffset Now => clock.GetUtcNow();

    async Task<(PieceRow Piece, VideoRow Video)> Need(Db db, string titleId, string language, int? season, int? episode, CancellationToken cancel) =>
        await Views.Find(db, titleId, Tongues.Need(language).Code, season, episode, cancel) ?? throw Problem.Missing(season is null ? "This film isn't here." : "This episode isn't here.");

    async Task<SubtitlePiece> Piece(Db db, string id, Caller me, CancellationToken cancel)
    {
        var p = await db.Set<PieceRow>().AsNoTracking().FirstAsync(x => x.Id == id, cancel);
        var video = await db.Set<VideoRow>().AsNoTracking().FirstAsync(v => v.Path == p.VideoPath, cancel);
        var file = p.FileId is { } f ? await db.Set<FileRow>().AsNoTracking().FirstOrDefaultAsync(x => x.Id == f, cancel) : null;
        var foreign = await db.Set<PieceRow>().AnyAsync(x => x.VideoPath == p.VideoPath && x.Language == p.Language && x.Kind == Kind.Foreign && x.Has == Has.File, cancel);
        return views.Piece(p, video, file, foreign, await site.State(cancel), me, await db.People.AsNoTracking().ToDictionaryAsync(x => x.Id, x => new PersonRef(x.Id, x.Name), cancel));
    }

    /// <summary>The line of the history for whoever may undo it.</summary>
    async Task<SubtitleDone> Done(Db db, string piece, FileRow file, Caller me, CancellationToken cancel) =>
        new(me.RunsMovo ? await db.Set<ChangeRow>().Where(c => c.After == file.Id).Select(c => c.Id).FirstOrDefaultAsync(cancel) : null, await Piece(db, piece, me, cancel));

    // ---------- Getting some ----------

    public async Task<TitleSubtitles> Look(string titleId, string language, SubtitleLook what, Caller me, CancellationToken cancel)
    {
        var code = Tongues.Need(language).Code;
        if (await library.Of(titleId, cancel) is null) throw Problem.Missing("This isn't in the library.");
        await survey.Title(titleId, cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        using (await turns.Take(titleId, cancel))
        {
            var videos = (await db.Set<VideoRow>().AsNoTracking().Where(v => v.TitleId == titleId).ToListAsync(cancel)).Where(v => what.Season is null || v.Season == what.Season && (what.Episodes is not { Count: > 0 } some || some.Any(n => v.Episode <= n && n <= (v.Last ?? v.Episode)))).ToList();
            if (videos.Count == 0) throw Problem.Missing(what.Season is null ? "This isn't in the library." : "This episode isn't here.");
            var pieces = await db.Set<PieceRow>().Where(p => p.TitleId == titleId && p.Language == code && p.Kind == Kind.Full).ToDictionaryAsync(p => p.VideoPath, cancel);
            foreach (var v in videos)
            {
                if (!pieces.TryGetValue(v.Path, out var p))
                    db.Add(p = new() { Id = Ids.New(), VideoPath = v.Path, TitleId = titleId, Season = v.Season, Episode = v.Episode, Language = code, Has = v.Inside.Any(t => t.Language == code && !t.Foreign) ? Has.Inside : v.Speaks.Contains(code) ? Has.NotNeeded : Has.Nothing });
                if (p.Has is Has.Inside || p.Has is Has.File && p.NextAt is null) continue;
                if (p.Has is Has.NotNeeded) p.Anyway = true;
                if (p.Has is Has.NotNeeded or Has.Stopped) p.Has = Has.Nothing;
                // Pressing twice, or two people at once: it is one question
                (p.AskedAt, p.NextAt) = (p.AskedAt ?? Now, p.Held is null ? Now : null);
            }

            if ((await survey.Household(cancel)).Of(me.Id).Contains(code) && await db.Set<TellRow>().FindAsync([me.Id, titleId, code], cancel) is null) db.Add(new TellRow { PersonId = me.Id, TitleId = titleId, Language = code, On = true });
            await db.SaveChangesAsync(cancel);
        }

        finder.Nudge();
        await live.Changed("subtitles");
        return await views.Title(db, titleId, me, cancel);
    }

    public async Task<TitleSubtitles> Tell(string titleId, string language, bool on, Caller me, CancellationToken cancel)
    {
        var code = Tongues.Need(language).Code;
        if (await library.Of(titleId, cancel) is null) throw Problem.Missing("This isn't in the library.");
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var row = await db.Set<TellRow>().FindAsync([me.Id, titleId, code], cancel) ?? db.Add(new TellRow { PersonId = me.Id, TitleId = titleId, Language = code }).Entity;
            row.On = on;
            await db.SaveChangesAsync(cancel);
            if (!on) await db.Set<NewsRow>().Where(n => n.PersonId == me.Id && n.TitleId == titleId && n.Language == code).ExecuteDeleteAsync(cancel);
        }, cancel);
        return await views.Title(db, titleId, me, cancel);
    }

    // ---------- Something is wrong ----------

    static Problem Inside(VideoRow v, string code) => v.Inside.Any(t => t.Language == code && !t.Foreign && t.Words)
        ? new("inside", "These are inside the video file, and movo doesn't change that. It can look for others instead.") : new("pictures", "These are pictures inside the video file and not words, so movo can't change them. It can look for others instead.");

    static Problem None => Problem.Missing("There are no subtitles in this language yet.");

    public async Task<WrongAnswered> Wrong(string titleId, string language, SayWrong say, Caller me, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (piece, video) = await Need(db, titleId, language, say.Season, say.Episode, cancel);
        if (piece.Has is not (Has.File or Has.Inside)) throw None;
        if (say.What is SubtitleWrong.Step or SubtitleWrong.Letters && piece.Has is Has.Inside) throw Inside(video, piece.Language);
        if (say.What is SubtitleWrong.Step) return new(WrongOutcome.Timing, 0, await Piece(db, piece.Id, me, cancel));

        using var turn = await turns.Take(titleId, cancel);
        (piece, video) = await Need(db, titleId, language, say.Season, say.Episode, cancel);
        var was = piece.FileId is { } id ? await db.Set<FileRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, cancel) : null;
        if (say.What is SubtitleWrong.Letters)
        {
            var (path, tongue) = (await Views.PathOf(db, piece, video, cancel) ?? throw None, Tongues.Need(piece.Language));
            if (!Shelf.Readable(path)) throw Inside(video, "");
            var bytes = Shelf.Read(path) ?? throw None;
            var text = await Task.Run(() => Text.Read(bytes, tongue), cancel);
            // A file in the old alphabet looks right to movo and wrong on a television
            var old = !IsUtf8(bytes);
            if (text.Fixed > 0 || old)
            {
                var ready = new Ready(store.Put(Text.Write(text.Lines)), was?.From ?? SubtitleFrom.Copy, was?.Fit ?? SubtitleFit.Likely, $"Fixed the letters in the {tongue.Name} subtitles", piece.Sounds, was?.Moved, was?.Offer, me.Id, was?.Keep ?? true);
                await shelving.Save(piece.Id, ready, cancel);
                return new(WrongOutcome.Fixed, Math.Max(text.Fixed, old ? text.Lines.Sum(l => l.Text.Count(c => c > 0x7f && char.IsLetter(c))) : 0), await Piece(db, piece.Id, me, cancel));
            }

            if (text.Lost == 0) return new(WrongOutcome.Right, 0, await Piece(db, piece.Id, me, cancel));
        }

        // Never the same again, and these stay until others are here
        var now = await site.State(cancel);
        await db.InTurn(async () =>
        {
            if (was?.Offer is { } offer) db.Add(new RefusalRow { Place = RefusalRow.Of(titleId, piece.Season, piece.Episode), Offer = offer, Why = "Somebody here said that it is no good", At = Now });
            var row = await db.Set<PieceRow>().FirstAsync(p => p.Id == piece.Id, cancel);
            if (row.Has is Has.Inside) (row.Anyway, row.Has) = (true, Has.Nothing);
            else row.Replace = true;
            (row.AskedAt, row.NextAt) = (Now, Now);
            await db.SaveChangesAsync(cancel);
        }, cancel);
        finder.Nudge();
        await live.Changed("subtitles");
        return new(now.Service is SubtitleService.Fine && now.Left != 0 ? WrongOutcome.Replacing : WrongOutcome.Noted, 0, await Piece(db, piece.Id, me, cancel));
    }

    static bool IsUtf8(byte[] bytes)
    {
        try { new System.Text.UTF8Encoding(false, true).GetCharCount(bytes); return true; }
        catch (System.Text.DecoderFallbackException) { return false; }
    }

    async Task<(PieceRow Piece, VideoRow Video, FileRow? File, IReadOnlyList<Said> Lines, Shelving.Compared? Other)> Words(Db db, string titleId, string language, int? season, int? episode, CancellationToken cancel)
    {
        var (piece, video) = await Need(db, titleId, language, season, episode, cancel);
        if (piece.Has is Has.Inside) throw Inside(video, piece.Language);
        var path = await Views.PathOf(db, piece, video, cancel) ?? throw None;
        if (!Shelf.Readable(path)) throw Inside(video, "");
        var lines = await Task.Run(() => Text.Read(Shelf.Read(path) ?? throw None, Tongues.Need(piece.Language)).Lines, cancel);
        var file = piece.FileId is { } id ? await db.Set<FileRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, cancel) : null;
        return (piece, video, file, lines, await shelving.Reference(db, video, path, piece.Language, cancel));
    }

    public async Task<TimingView> Timing(string titleId, string language, int? season, int? episode, Caller me, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (_, _, _, lines, other) = await Words(db, titleId, language, season, episode, cancel);
        return await Task.Run(() => Timing(lines, other), cancel);
    }

    static TimingView Timing(IReadOnlyList<Said> lines, Shelving.Compared? other)
    {
        const double reach = 10, stretch = 40;
        // Something to look at: forty seconds in the first third where people talk
        var from = Math.Max(0, Math.Floor(lines[lines.Count / 3].At) - 5);
        IReadOnlyList<WordSpan> Drawn(IEnumerable<WordSpan> all) => [.. all.Where(w => w.At + w.Long > from - 30 && w.At < from + stretch + 30).Take(120)];
        var words = lines.Select(l => new WordSpan(l.At, l.End - l.At));
        if (other is null) return new(null, 0, 0, 0, 0, 1, from, from + stretch, [], Drawn(words), 0, []);
        var starts = lines.Select(l => l.At).ToList();
        var match = Subtitles.Timing.Find(starts, other.Starts);
        var (low, high) = (Math.Round(Math.Min(0, match.Move) - reach, 1), Math.Max(0, match.Move) + reach);
        return new(other.Language?.View ?? new("", "Unknown"), match.Lines, match.Before, match.After, match.Move, match.Stretch, from, from + stretch, Drawn(other.Spans), Drawn(words), low,
            [.. Enumerable.Range(0, (int)Math.Round((high - low) * 10) + 1).Select(i => Subtitles.Timing.Count(starts, other.Starts, low + i / 10.0, match.Stretch))]);
    }

    public async Task<SubtitleDone> Move(string titleId, string language, SaveTiming to, Caller me, CancellationToken cancel)
    {
        if (!double.IsFinite(to.Move) || Math.Abs(to.Move) > 3600 || !(to.Stretch is > .9 and < 1.1)) throw new Problem("move", "That is too far to move them.", "move");
        if (Math.Abs(to.Move) < .05 && Math.Abs(to.Stretch - 1) < .00001) throw new Problem("same", "They are there already.", "move");
        await using var db = await dbs.CreateDbContextAsync(cancel);
        using var turn = await turns.Take(titleId, cancel);
        var (piece, _, file, lines, other) = await Words(db, titleId, language, to.Season, to.Episode, cancel);
        var fit = SubtitleFit.Likely;
        if (other is not null)
        {
            var starts = lines.Select(l => l.At).ToList();
            var (before, after) = (Subtitles.Timing.Count(starts, other.Starts, 0, 1), Subtitles.Timing.Count(starts, other.Starts, to.Move, to.Stretch));
            if (after < before) throw new Problem("worse", $"Then only {after} of {lines.Count} lines begin with the others. Now it's {before}.", "move");
            if (after * 2 >= lines.Count) fit = SubtitleFit.Sure;
        }

        if (Subtitles.Timing.Shift(lines, to.Move, to.Stretch) is not { Count: > 0 } moved) throw new Problem("move", "That is too far to move them.", "move");
        var by = Judge.Moved(lines, new(0, 0, 0, to.Move, to.Stretch));
        var name = Tongues.Need(piece.Language).Name;
        var saved = await shelving.Save(piece.Id, new(store.Put(Text.Write(moved)), file?.From ?? SubtitleFrom.Copy, fit, $"Moved the {name} subtitles by {Math.Abs(by).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)} seconds", piece.Sounds, Math.Round((file?.Moved ?? 0) + by, 1), file?.Offer, me.Id, true), cancel);
        return await Done(db, piece.Id, saved, me, cancel);
    }

    /// <summary>"It's still wrong". Whoever runs movo hears it, and nobody twice for the same.</summary>
    public async Task<SubtitleDone> Still(string titleId, string language, int? season, int? episode, Caller me, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (piece, _) = await Need(db, titleId, language, season, episode, cancel);
        if (piece.Has is not (Has.File or Has.Inside)) throw None;
        var now = Now;
        var first = await db.Set<PieceRow>().Where(p => p.Id == piece.Id && p.WrongAt == null).ExecuteUpdateAsync(u => u.SetProperty(p => p.WrongAt, now).SetProperty(p => p.WrongBy, me.Id), cancel) > 0;
        if (first)
        {
            var name = Tongues.Need(piece.Language).Name;
            db.Add(new ChangeRow { Id = Ids.New(), At = now, TitleId = titleId, Season = piece.Season, Episode = piece.Episode, Language = piece.Language, Text = $"Said the {name} subtitles are still out of step", By = me.Id });
            await db.SaveChangesAsync(cancel);
            var title = (await catalogue.Known([titleId], cancel)).GetValueOrDefault(titleId)?.Name;
            var run = await db.People.AsNoTracking().Where(p => (p.Role == Role.Owner || p.Role == Role.Admin) && p.Id != me.Id).Select(p => p.Id).ToListAsync(cancel);
            var where = piece.Season is null ? "" : $", season {piece.Season}, episode {piece.Episode}";
            if (run.Count > 0) await others.Tell<INotify>(n => n.Tell(new(NoteKind.Problem, run, $"{me.Name}: subtitles are out of step", titleId, Key: $"subtitles-wrong-{piece.Id}-{now.ToUnixTimeMilliseconds()}", More: $"The {name} ones of {title ?? "this title"}{where}. Moving the words didn't help."), cancel));
            await live.Changed("subtitles", "titles");
        }

        return new(null, await Piece(db, piece.Id, me, cancel));
    }

    // ---------- By hand ----------

    static Problem Trouble(SiteTrouble t, SiteState state) => t.Why switch
    {
        SubtitleService.UsedUp => new("used-up", $"Today's {(state.Most is { } most ? $"{most} are" : "subtitles are")} used up."),
        SubtitleService.Refused when t.Key => new("refused", "OpenSubtitles.com doesn't accept the key any more. movo needs another one first."),
        SubtitleService.Refused => new("refused", "OpenSubtitles.com doesn't accept the sign-in any more. Sign in again first."),
        SubtitleService.Off => new("off", "movo has no service to ask yet."),
        _ => new("away", "OpenSubtitles.com doesn't answer right now. Try again in a few minutes."),
    };

    public async Task<SubtitleOffers> Offers(string titleId, string language, int? season, int? episode, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (piece, video) = await Need(db, titleId, language, season, episode, cancel);
        IReadOnlyList<Offered> found;
        try { found = await finder.All(video, Tongues.Need(language), cancel); }
        catch (SiteTrouble t) { throw Trouble(t, await site.State(cancel)); }
        var now = piece.FileId is { } id ? await db.Set<FileRow>().AsNoTracking().Where(f => f.Id == id).Select(f => f.Offer).FirstOrDefaultAsync(cancel) : null;
        var order = (await finder.Order(db, video, piece, found, cancel)).Take(100).ToList();
        foreach (var old in offers.Where(o => o.Value.Until < Now).Select(o => o.Key).ToList()) offers.TryRemove(old, out _);
        if (offers.Count > 5000) offers.Clear();
        var state = await site.State(cancel);
        return new([.. order.Select((v, i) =>
        {
            var key = Ids.New();
            offers[key] = new(Now + Hour, piece.Id, v.Offer);
            return new SubtitleOffer(key, v.Title, i == 0 && v.Fits, v.Offer.Id == now, v.Why);
        })], order.Count > 0 && order.All(v => !v.Fits), state.Left ?? 0, state.GoesOnAt);
    }

    public async Task<SubtitleDone> Choose(string titleId, string language, string offer, Caller me, CancellationToken cancel)
    {
        if (!offers.TryGetValue(offer, out var chosen) || chosen.Until < Now) throw new Problem("late", "This list is more than an hour old. Look again.");
        await using var db = await dbs.CreateDbContextAsync(cancel);
        using var turn = await turns.Take(titleId, cancel);
        var piece = await db.Set<PieceRow>().AsNoTracking().FirstOrDefaultAsync(p => p.Id == chosen.Piece && p.TitleId == titleId && p.Language == language, cancel) ?? throw Problem.Missing("This isn't here any more.");
        var video = await db.Set<VideoRow>().AsNoTracking().FirstAsync(v => v.Path == piece.VideoPath, cancel);
        // Pressed twice: it is here already
        if (piece.FileId is { } id && await db.Set<FileRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == id, cancel) is { From: SubtitleFrom.Hand } here && here.Offer == chosen.Offer.Id) return await Done(db, piece.Id, here, me, cancel);
        byte[] bytes;
        try { bytes = await site.Take(chosen.Offer.Id, cancel); }
        catch (SiteTrouble t) { throw Trouble(t, await site.State(cancel)); }
        var tongue = Tongues.Need(language);
        var weighed = await Judge.Weigh(bytes, chosen.Offer.Exact, video, tongue, Kind.Full, () => shelving.Reference(db, video, null, language, cancel));
        if (weighed.Lines.Count == 0) throw new Problem("broken", "There is nothing in this file.");
        var saved = await shelving.Save(piece.Id, new(store.Put(Text.Write(weighed.Lines)), SubtitleFrom.Hand, weighed.Why is null ? weighed.Fit : SubtitleFit.Likely, $"Chose {tongue.Name} subtitles by hand", chosen.Offer.Sounds, weighed.Moved, chosen.Offer.Id, me.Id, true), cancel);
        return await Done(db, piece.Id, saved, me, cancel);
    }

    public async Task<SubtitleFile> Read(string titleId, string language, int? season, int? episode, string? name, byte[] bytes, CancellationToken cancel)
    {
        var tongue = Tongues.Need(language);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var video = await Video(db, titleId, season, episode, cancel);
        // Only for the page. The file gets the film's name
        name = Path.GetFileName((name ?? "").Replace('\\', '/')) is { Length: > 0 } n ? new string([.. n.Where(c => !char.IsControl(c)).Take(120)]) : "This file";
        SubtitleFile No(string code, string text) => new(null, name, new(code, text, null), null, [], [], null);
        SubtitleText text;
        try
        {
            if (Path.GetExtension(name) is { Length: > 0 } end && !Shelf.Readable(name) || bytes is [(byte)'%', (byte)'P', ..] or [(byte)'P', (byte)'K', ..]) throw new Problem("kind", "This isn't a subtitle file.");
            text = await Task.Run(() => Text.Read(bytes, tongue), cancel);
            // When it isn't what was said, its letters may have been read with the wrong alphabet
            if (Tongues.Guess(text.Lines.Select(l => l.Text)) is { } guess && guess.Page != tongue.Page) text = await Task.Run(() => Text.Read(bytes, guess), cancel);
        }
        catch (Problem p) { return No(p.Code, p.Code is "kind" ? $"This isn't a subtitle file. {name} is {What(name)}. Look for a file that ends in .srt, .ass or .vtt." : p.Message); }

        if (text.Lost * 50 > text.Lines.Count) return No("letters", "Some letters in this file can't be read any more. Look for another one.");
        var series = video.Season is not null;
        if (Subtitles.Timing.Length(text.Lines, video.Minutes, series) is not null && video.Minutes is { } minutes)
            return No("length", $"This is for something else. Its last line comes after {Long(text.Lines[^1].At / 60)}, and {(await catalogue.Known([titleId], cancel)).GetValueOrDefault(titleId)?.Name ?? (series ? "this episode" : "this film")} is {Long(minutes)} long.");

        var looks = Tongues.Guess(text.Lines.Select(l => Text.Bare(l.Text)));
        var other = await shelving.Reference(db, video, null, language, cancel);
        var match = other is null || text.Lines.Count < Subtitles.Timing.Enough ? null : await Task.Run(() => Subtitles.Timing.Find([.. text.Lines.Select(l => l.At)], other.Starts), cancel);
        var move = match is { } m && Subtitles.Timing.Fits(m) is true && (m.Move != 0 || m.Stretch != 1);
        var lines = move ? Subtitles.Timing.Shift(text.Lines, match!.Move, match.Stretch) : text.Lines;
        double? moved = move ? Judge.Moved(text.Lines, match!) : null;
        var before = video.Minutes is { } all ? Math.Round(all - text.Lines[^1].At / 60) : (double?)null;
        var count = text.Lines.Count.ToString("#,##0", System.Globalization.CultureInfo.InvariantCulture);
        List<TrialStep> steps =
        [
            new(series ? "It fits this episode" : "It fits this film", before is null ? $"{count} lines" : $"{count} lines, and the last one comes {(before >= 1 ? $"{(before == 1 ? "1 minute" : $"{before} minutes")} before" : "right at")} the end", true),
            new("The letters are right", text.Fixed > 0 && tongue.Code == "hu" ? "The file was saved the old way. movo turned õ into ő and û into ű" : text.Fixed > 0 || !IsUtf8(bytes) ? "The file was saved the old way. movo put the letters right" : "Saved the way every player reads it", true),
        ];
        if (match is not null)
            steps.Add(new($"They begin together with the {other!.Language?.Name ?? "other"} ones", moved is { } far ? $"They begin {Math.Abs(far).ToString("0.0", System.Globalization.CultureInfo.InvariantCulture)} seconds too {(far < 0 ? "late" : "early")}. movo moves them, so {match.After:#,##0} of {count} lines fit" : $"{match.After.ToString("#,##0", System.Globalization.CultureInfo.InvariantCulture)} of {count} lines", Subtitles.Timing.Fits(match) is not false));

        foreach (var old in puts.Where(p => p.Value.Until < Now).Select(p => p.Key).ToList()) puts.TryRemove(old, out _);
        // Each can be a few megabytes
        while (puts.Count >= 10) puts.TryRemove(puts.MinBy(p => p.Value.Until).Key, out _);
        var ticket = Ids.New();
        puts[ticket] = new(Now + Hour, titleId, lines, moved, match is not null && Subtitles.Timing.Fits(match) is true ? SubtitleFit.Sure : SubtitleFit.Likely, text.Fixed);
        return new(ticket, name, null, looks?.View, steps, Views.Some(lines, 4), Path.GetFileNameWithoutExtension(video.Path));
    }

    static string Long(double minutes) => Math.Max(1, Math.Round(minutes)) is var m && m < 60 ? $"{m} minute{(m == 1 ? "" : "s")}" : $"{Math.Floor(m / 60)} h {m % 60} min";

    static string What(string name) => Path.GetExtension(name).ToLowerInvariant() switch
    {
        ".pdf" or ".doc" or ".docx" or ".odt" or ".txt" or ".rtf" => "a document",
        ".zip" or ".rar" or ".7z" or ".gz" => "a packed file, so unpack it first",
        ".jpg" or ".jpeg" or ".png" or ".webp" or ".gif" => "a picture",
        ".mkv" or ".mp4" or ".avi" or ".mov" or ".m4v" => "a video",
        ".sub" or ".idx" or ".sup" => "made of pictures",
        _ => "something else",
    };

    public async Task<SubtitleDone> PutIn(string titleId, string language, string ticket, PutSubtitleFile where, Caller me, CancellationToken cancel)
    {
        if (!puts.TryGetValue(ticket, out var put) || put.Until < Now || put.TitleId != titleId) throw new Problem("late", "That was too long ago. Choose the file again.");
        var tongue = Tongues.Need(language);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        using var turn = await turns.Take(titleId, cancel);
        var piece = await PieceFor(db, titleId, tongue.Code, where.Season, where.Episode, cancel);
        var saved = await shelving.Save(piece, new(store.Put(Text.Write(put.Lines)), SubtitleFrom.File, put.Fit, $"Put in {tongue.Name} subtitles from a file", false, put.Moved, null, me.Id, true), cancel);
        puts.TryRemove(ticket, out _);
        return await Done(db, piece, saved, me, cancel);
    }

    static async Task<VideoRow> Video(Db db, string titleId, int? season, int? episode, CancellationToken cancel) =>
        (await db.Set<VideoRow>().AsNoTracking().Where(v => v.TitleId == titleId && v.Season == season).ToListAsync(cancel)).Where(v => v.Episode == episode || v.Episode < episode && v.Last >= episode).MaxBy(v => v.Size) ?? throw Problem.Missing("This isn't in the library.");

    /// <summary>A language that nobody reads has no row yet.</summary>
    async Task<string> PieceFor(Db db, string titleId, string code, int? season, int? episode, CancellationToken cancel)
    {
        if (await Views.Find(db, titleId, code, season, episode, cancel) is var (piece, _)) return piece.Id;
        var video = await Video(db, titleId, season, episode, cancel);
        var row = db.Add(new PieceRow { Id = Ids.New(), VideoPath = video.Path, TitleId = titleId, Season = video.Season, Episode = video.Episode, Language = code }).Entity;
        await db.SaveChangesAsync(cancel);
        return row.Id;
    }

    public async Task<SubtitleDone> Remove(string titleId, string language, int? season, int? episode, Caller me, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        PieceRow piece;
        using (await turns.Take(titleId, cancel))
        {
            (piece, var video) = await Need(db, titleId, language, season, episode, cancel);
            if (piece.Has is Has.Inside) throw Inside(video, piece.Language);
            await shelving.Remove(piece.Id, me.Id, $"Removed the {Tongues.Need(language).Name} subtitles", cancel);
        }

        // Ones that movo only had a corrected copy of are there again
        await survey.Title(titleId, cancel);
        return new(await db.Set<ChangeRow>().Where(c => c.TitleId == titleId && c.Language == piece.Language && c.Season == piece.Season && c.Episode == piece.Episode && c.After == null && c.Before != null).OrderByDescending(c => c.At).Select(c => c.Id).FirstOrDefaultAsync(cancel), await Piece(db, piece.Id, me, cancel));
    }

    // ---------- Undo ----------

    /// <summary>Back to what was there before this line, or on again. Only while nothing else happened to the same subtitles since.</summary>
    public async Task<SubtitleChange> Undo(string id, bool again, Caller me, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var line = await db.Set<ChangeRow>().AsNoTracking().FirstOrDefaultAsync(c => c.Id == id, cancel) ?? throw Problem.Missing("This isn't in the history any more.");
        using (await turns.Take(line.TitleId, cancel)) await Undo(db, id, again, me, cancel);
        await survey.Title(line.TitleId, cancel);
        finder.Nudge();
        return (await views.Changes(db, [await db.Set<ChangeRow>().AsNoTracking().FirstAsync(c => c.Id == id, cancel)], cancel))[0];
    }

    async Task Undo(Db db, string id, bool again, Caller me, CancellationToken cancel)
    {
        var line = await db.Set<ChangeRow>().AsNoTracking().FirstAsync(c => c.Id == id, cancel);
        if ((line.Before ?? line.After) is null) throw new Problem("nothing", "There is nothing to undo here.");
        if (line.Undone != again) return;
        if (Now - line.At > Store.Keeps) throw Shelving.Late;
        async Task<FileRow?> File(string? file) => file is null ? null : await db.Set<FileRow>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == file, cancel);
        var (from, to) = again ? (await File(line.Before), await File(line.After)) : (await File(line.After), await File(line.Before));
        var kind = (from ?? to)!.Kind;
        var piece = await db.Set<PieceRow>().AsNoTracking().Where(p => p.TitleId == line.TitleId && p.Language == line.Language && p.Season == line.Season && p.Episode == line.Episode && p.Kind == kind).OrderByDescending(p => p.VideoPath == (from ?? to)!.VideoPath).FirstOrDefaultAsync(cancel) ?? throw Problem.Missing("This isn't in the library any more.");
        var video = await db.Set<VideoRow>().AsNoTracking().FirstAsync(v => v.Path == piece.VideoPath, cancel);
        var here = await Views.PathOf(db, piece, video, cancel) is { } path ? Shelf.HashOf(path) : null;
        // A corrected copy lies beside a file that isn't movo's, and without it that one counts again
        if (here != from?.Hash && !(from is null && piece.FileId is null)) throw new Problem("changed", "These subtitles changed again since then, so undo the newer line first.", status: 409);
        if (to is null) await shelving.Remove(piece.Id, me.Id, null, cancel, line);
        else if (store.Read(to.Hash) is null) throw Shelving.Late;
        else if (to.From is SubtitleFrom.Film) await shelving.PutBack(piece.Id, to, line, cancel);
        else await shelving.Save(piece.Id, new(to.Hash, to.From, to.Fit, "", to.Sounds, to.Moved, to.Offer, to.By, true), cancel, line);

        // What somebody took back, movo doesn't bring again
        if (!again && from?.Offer is { } offer && offer != to?.Offer) db.Add(new RefusalRow { Place = RefusalRow.Of(line.TitleId, line.Season, line.Episode), Offer = offer, Why = "Somebody here took it back", At = Now });
        else if (again && to?.Offer is { } wanted) await db.Set<RefusalRow>().Where(r => r.Offer == wanted && r.Place == RefusalRow.Of(line.TitleId, line.Season, line.Episode) && r.Stamp == null).ExecuteDeleteAsync(cancel);
        await db.SaveChangesAsync(cancel);
    }

    // ---------- Languages ----------

    static IReadOnlyList<string> Codes(IReadOnlyList<string> said) => [.. said.Select(l => Tongues.All.FirstOrDefault(t => t.Code == l)?.Code ?? throw new Problem("language", "movo doesn't know this language.", "languages")).Distinct()];

    public async Task<MySubtitles> Read(Caller me, SaveMySubtitles? say, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var codes = say is null ? [] : Codes(say.Languages);
        if (say is not null && codes.Count == 0) throw new Problem("languages", "Choose at least one language, or the same as the home.", "languages");
        await db.InTurn(async () =>
        {
            var row = await db.Set<ReaderRow>().FindAsync([me.Id], cancel);
            if (say is null) { if (row is not null) db.Remove(row); }
            else
            {
                row ??= db.Add(new ReaderRow { PersonId = me.Id }).Entity;
                (row.Languages, row.Sounds) = (codes, say.Sounds);
            }

            await db.SaveChangesAsync(cancel);
        }, cancel);
        await Everything();
        return await views.Mine(me, cancel);
    }

    async Task Everything()
    {
        survey.All();
        finder.Nudge();
        await live.Changed("subtitles", "library", "titles");
    }

    public async Task<SubtitleSettings> Save(SaveSubtitleSettings say, CancellationToken cancel)
    {
        var codes = say.Home is null ? null : Codes(say.Home);
        if (codes is { Count: 0 }) throw new Problem("home", "Choose at least one language for the home.", "home");
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var settings = new Settings(db);
            var c = await settings.Get<SubtitleChoices>(cancel);
            (c.Home, c.Skip, c.Foreign, c.Sounds) = (codes ?? c.Home, say.Skip ?? c.Skip, say.Foreign ?? c.Foreign, say.Sounds ?? c.Sounds);
            c.Old = say.Old ?? c.Old;
            await settings.Save(c, cancel);
        }, cancel);
        // The page shows at once what this changes
        await Counted(say.Old is true, cancel);
        await Everything();
        return await views.Settings(cancel);
    }

    async Task Counted(bool begins, CancellationToken cancel)
    {
        survey.All();
        await survey.Go(cancel);
        if (!begins) return;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var of = await db.Set<PieceRow>().Where(p => p.Kind == Kind.Full && p.Has == Has.Nothing && p.Old && p.Auto && p.Tries == 0).Select(p => p.TitleId).Distinct().CountAsync(cancel);
        await db.InTurn(async () =>
        {
            var settings = new Settings(db);
            var c = await settings.Get<SubtitleChoices>(cancel);
            c.OldOf = of;
            await settings.Save(c, cancel);
        }, cancel);
    }

    // ---------- The service ----------

    public async Task<SubtitleTrial> Try(SubtitleSignIn say, CancellationToken cancel)
    {
        var (user, steps, key) = (say.User.Trim(), new List<TrialStep>(), say.Key?.Trim());
        if (key is not null && site.Fixed) throw new Problem("fixed", "The key was given when movo was started, so it can only be changed there.", "key");
        if (key is "") throw new Problem("key", "Put in a key from OpenSubtitles first.", "key");
        if (key is not null && !OpenSubtitles.IsKey(key)) throw new Problem("key", "A key is one word without spaces. Copy only the key, not the whole line.", "key");
        if (user.Length is 0 or > 100) throw new Problem("user", "Type the name of the account.", "user");
        if (say.Password.Length is 0 or > 200) throw new Problem("password", "Type the password of the account.", "password");
        var (ticket, most, trouble) = await site.SignIn(user, say.Password, key, cancel);
        var right = site.Fixed ? [] : new[] { new TrialStep("The key is right", null, true) };
        if (trouble is not null)
        {
            var (refused, barred) = (trouble.Code is "refused", trouble.Code is "key");
            if (refused || barred) steps.Add(new("OpenSubtitles answers", null, true));
            if (refused) steps.AddRange(right);
            steps.Add(barred ? new(site.Fixed ? "The key of this movo is wrong" : "The key is wrong", site.Fixed ? "OpenSubtitles doesn't accept it. It was given when movo was started, so it can only be changed there." : "OpenSubtitles doesn't accept it. Copy it again from its own page.", false)
                : refused ? new("The name or the password is wrong", "OpenSubtitles doesn't accept them. Try both on its own page first.", false) : new("OpenSubtitles doesn't answer", "Try again in a few minutes.", false));
            return new(new(steps, new(trouble.Code, trouble.Message, trouble.Field), null), null, null);
        }

        steps.Add(new("OpenSubtitles answers", null, true));
        steps.AddRange(right);
        steps.Add(new("The name and password are right", null, true));
        steps.Add(new(most is { } n ? $"You get {n} a day" : "OpenSubtitles counts what you take", "movo counts along and never asks for more", true));
        if (await Sample(ticket!, cancel) is { } sample) steps.Add(sample);
        var folders = await library.Folders(cancel);
        var locked = folders.Where(f => !Directory.Exists(f.Path) || !Shelf.CanWrite(f.Path)).Select(f => f.Path).ToList();
        if (folders.Count > 0) steps.Add(locked.Count == 0 ? new("movo can save next to your films", $"In {News.And([.. folders.Select(f => f.Path)])}", true) : new("movo can't save next to all your films", $"It can't write in {News.And(locked)}. The subtitles wait until it can", false));
        return new(new(steps, null, null), ticket, most);
    }

    /// <summary>One search for a title that is here, to show that there are some. A film nobody made any for is no fault, so then it says nothing.</summary>
    async Task<TrialStep?> Sample(string ticket, CancellationToken cancel)
    {
        var home = await survey.Household(cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        foreach (var code in home.Home.OrderBy(c => c == "en"))
            foreach (var v in await db.Set<VideoRow>().AsNoTracking().Where(v => v.Season == null).OrderByDescending(v => v.SeenAt).Take(3).ToListAsync(cancel))
                try
                {
                    var name = (await catalogue.Title(v.TitleId, cancel)).Name;
                    if (await site.Sample(ticket, await finder.Quest(v, [Tongues.Need(code)], false, false, cancel), cancel) is > 0 and var n) return new($"It has {Tongues.Need(code).Name} ones", $"Tried with {name}. {n} found, nothing taken", true);
                }
                catch (Exception e) when (e is SiteTrouble or Problem or HttpRequestException) { return null; }
        return null;
    }

    public async Task<SubtitleSettings> Start(SubtitleStart say, CancellationToken cancel)
    {
        await site.Keep(say.Ticket, cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var settings = new Settings(db);
            // Whatever is here now is from before. Somebody who only signs in again changes nothing about that
            if (await settings.Get<SubtitleStarted>(cancel) is { At: null }) await settings.Save(new SubtitleStarted { At = Now }, cancel);
            if (say.Old is not { } old) return;
            var c = await settings.Get<SubtitleChoices>(cancel);
            c.Old = old;
            await settings.Save(c, cancel);
        }, cancel);
        await Counted(say.Old is true, cancel);
        await Everything();
        return await views.Settings(cancel);
    }

    public async Task<SubtitleSettings> End(bool undo, CancellationToken cancel)
    {
        await (undo ? site.Remember(cancel) : site.Forget(cancel));
        await Everything();
        return await views.Settings(cancel);
    }

    public async Task<SubtitleSettings> Check(CancellationToken cancel)
    {
        await site.Check(cancel);
        finder.Nudge();
        return await views.Settings(cancel);
    }

    public async Task<SubtitleSettings> Folders(CancellationToken cancel)
    {
        await finder.SaveHeld(cancel);
        finder.Nudge();
        return await views.Settings(cancel);
    }

    public void Forget() { offers.Clear(); puts.Clear(); }
}
