using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>Asks the other parts of movo. Some of them only live as long as one question.</summary>
sealed class Others(IServiceScopeFactory scopes)
{
    public async Task<T> Ask<TPart, T>(Func<TPart, Task<T>> ask) where TPart : notnull
    {
        await using var scope = scopes.CreateAsyncScope();
        return await ask(scope.ServiceProvider.GetRequiredService<TPart>());
    }

    public Task Tell<TPart>(Func<TPart, Task> tell) where TPart : notnull => Ask<TPart, bool>(async p => { await tell(p); return true; });
}

/// <summary>
/// Puts subtitles next to a film and takes them away. Whoever calls it has the title's turn. Each change is written down first, then done, then written down as done: after a power cut
/// <see cref="Recover"/> ends what was begun, or leaves everything as it was. A file that isn't movo's is never written over.
/// </summary>
sealed class Shelving(IDbContextFactory<Db> dbs, Others others, ILibrary library, ITracks tracks, Store store, Between between, Live live, Bus bus, TimeProvider clock, ILogger<Shelving> log)
{
    public static Problem Locked => new("locked", "movo can't write in this folder.");
    static Problem Vanished => new("film", "This isn't there any more, or it's another copy by now. Look again.", status: 409);

    public static PieceRow? Main(IEnumerable<PieceRow> pieces) => pieces.OrderBy(p => p.Has is Has.File ? 0 : 1).FirstOrDefault();

    /// <summary>Undoes is the line of the history that this takes back or does again. Then no new line is written.</summary>
    public async Task<FileRow> Save(string pieceId, Ready ready, CancellationToken cancel, ChangeRow? undoes = null)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var piece = await db.Set<PieceRow>().FindAsync([pieceId], cancel) ?? throw Vanished;
        // While it is held, nobody deletes the film
        using var hold = await library.Hold(piece.TitleId, cancel);
        var video = await db.Set<VideoRow>().FindAsync([piece.VideoPath], cancel) ?? throw Vanished;
        if (Shelf.Stamp(video.Path) != video.Stamp) throw Vanished;
        var old = piece.FileId is { } id ? await db.Set<FileRow>().FindAsync([id], cancel) : null;
        // Somebody worked on it since, so it is theirs now
        if (old is not null && Shelf.HashOf(old.Path) != old.Hash) old = null;
        var path = Shelf.Paths(video.Path, piece.Language, piece.Kind, ready.Sounds).FirstOrDefault(p => !Path.Exists(p) || Shelf.HashOf(p) is { } there && (there == ready.Hash || there == old?.Hash && Shelf.Same.Equals(p, old.Path)))
            ?? throw new Problem("there", "There are subtitles of somebody else at this place already, so movo leaves them alone.");
        // Somebody put some there while movo was looking. By itself it only finds what is missing
        if (ready is { From: SubtitleFrom.Service, By: null } && !Shelf.Same.Equals(path, Shelf.Paths(video.Path, piece.Language, piece.Kind, ready.Sounds).First())) throw Vanished;
        if (old is not null && Shelf.Read(old.Path) is { } words) store.Put(words);

        // From here on it ends what it began, also when the browser that asked is closed
        var row = new FileRow
        {
            Id = Ids.New(), TitleId = piece.TitleId, Season = piece.Season, Episode = piece.Episode, Language = piece.Language, Kind = piece.Kind, VideoPath = video.Path, VideoStamp = video.Stamp, Path = path, Hash = ready.Hash,
            From = ready.From, Fit = ready.Fit, Sounds = ready.Sounds, Moved = ready.Moved, Offer = ready.Offer, By = ready.By, Keep = ready.Keep, At = clock.GetUtcNow(), Stage = FileStage.Writing, Takes = old?.Id, Says = ready.Says,
        };
        db.Add(row);
        await db.SaveChangesAsync(default);
        between.Here("noted");
        await Finish(db, row, piece, old, undoes, default);
        return row;
    }

    async Task Finish(Db db, FileRow row, PieceRow piece, FileRow? old, ChangeRow? undoes, CancellationToken cancel)
    {
        try
        {
            if (Shelf.HashOf(row.Path) is var there && there != row.Hash)
            {
                if (Path.Exists(row.Path) && there != old?.Hash) throw new IOException("There is a file by now.");
                Shelf.Write(row.Path, row.Id, store.Read(row.Hash) ?? throw new IOException("The words are gone."), free: there is null, between);
            }

            between.Here("in place");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            db.Remove(row);
            await db.SaveChangesAsync(cancel);
            if (Shelf.HashOf(row.Path) is { } now && now != old?.Hash) throw Vanished;
            throw Shelf.CanWrite(Path.GetDirectoryName(row.Path)!) ? new Problem("save", "movo couldn't save them. Check whether the disk is full, then try again.") : Locked;
        }

        if (old is not null && !Shelf.Same.Equals(old.Path, row.Path) && Shelf.HashOf(old.Path) == old.Hash) Delete(old.Path);
        between.Here("old one gone");
        if (old is not null) (old.Stage, old.GoneAt) = (FileStage.Gone, row.At);
        row.Stage = FileStage.Here;
        (piece.Has, piece.FileId, piece.Name, piece.Sounds, piece.Held, piece.Replace, piece.WrongBy, piece.WrongAt, piece.NextAt) = (Has.File, row.Id, null, row.Sounds, null, false, null, null, null);
        // A guess goes on looking, beginning again tomorrow
        if (row is { Fit: SubtitleFit.Likely, From: SubtitleFrom.Service, Keep: false }) (piece.Tries, piece.BeganAt, piece.LastAt, piece.NextAt) = (1, row.At, row.At, row.At.AddDays(1));
        if (undoes is null) db.Add(new ChangeRow { Id = Ids.New(), At = row.At, TitleId = row.TitleId, Season = row.Season, Episode = row.Episode, Language = row.Language, Text = row.Says ?? "", By = row.By, Before = old?.Id, After = row.Id });
        else if (await db.Set<ChangeRow>().FindAsync([undoes.Id], cancel) is { } line) line.Undone = !line.Undone;
        await db.SaveChangesAsync(cancel);
        await Said(row.TitleId, row.VideoPath, cancel);
    }

    /// <summary>What was begun when movo was stopped. Without the film, or when somebody put something there meanwhile, it never began.</summary>
    public async Task Recover(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        foreach (var row in await db.Set<FileRow>().Where(f => f.Stage == FileStage.Writing).ToListAsync(cancel))
        {
            File.Delete(Shelf.Part(row.Path, row.Id));
            var piece = await db.Set<PieceRow>().FirstOrDefaultAsync(p => p.VideoPath == row.VideoPath && p.Language == row.Language && p.Kind == row.Kind, cancel);
            var old = row.Takes is { } id ? await db.Set<FileRow>().FindAsync([id], cancel) : null;
            if (piece is not null && Shelf.Stamp(row.VideoPath) == row.VideoStamp)
                try { await Finish(db, row, piece, old, null, cancel); continue; }
                catch (Problem p) { log.LogInformation("Subtitles that were being saved when movo stopped were left out: {Why}", p.Code); }
            else db.Remove(row);
            await db.SaveChangesAsync(cancel);
        }
    }

    /// <summary>Takes a file away. Its words stay in the store. Written down first: when the power goes in between, the file is still there, and nothing is lost.</summary>
    public async Task Remove(string pieceId, string? by, string? says, CancellationToken cancel, ChangeRow? undoes = null)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var piece = await db.Set<PieceRow>().FindAsync([pieceId], cancel) ?? throw Vanished;
        using var hold = await library.Hold(piece.TitleId, cancel);
        var video = await db.Set<VideoRow>().FindAsync([piece.VideoPath], cancel) ?? throw Vanished;
        var row = piece.FileId is { } id ? await db.Set<FileRow>().FindAsync([id], cancel) : null;
        var path = row?.Path ?? (piece.Name is { } name ? Path.Combine(Path.GetDirectoryName(video.Path)!, name) : throw new Problem("none", "There is no file to remove."));
        if (row is null && !Shelf.Readable(path)) throw new Problem("kind", "These are pictures and not words, so movo can't keep them for an undo. Delete the file yourself.");
        var words = Shelf.Read(path) ?? throw Vanished;
        if (!Shelf.CanWrite(Path.GetDirectoryName(path)!)) throw Locked;
        var (hash, now) = (store.Put(words), clock.GetUtcNow());
        if (row is null || row.Hash != hash)
            db.Add(row = new() { Id = Ids.New(), TitleId = piece.TitleId, Season = piece.Season, Episode = piece.Episode, Language = piece.Language, Kind = piece.Kind, VideoPath = video.Path, VideoStamp = video.Stamp, Path = path, Hash = hash, From = SubtitleFrom.Film, Fit = SubtitleFit.Likely, Sounds = piece.Sounds, At = now });
        (row.Stage, row.GoneAt) = (FileStage.Gone, now);
        (piece.Has, piece.FileId, piece.Name, piece.Replace, piece.WrongBy, piece.WrongAt, piece.NextAt, piece.AskedAt, piece.Anyway) = (Has.Stopped, null, null, false, null, null, null, null, false);
        if (undoes is null) db.Add(new ChangeRow { Id = Ids.New(), At = now, TitleId = piece.TitleId, Season = piece.Season, Episode = piece.Episode, Language = piece.Language, Text = says!, By = by, Before = row.Id });
        else if (await db.Set<ChangeRow>().FindAsync([undoes.Id], cancel) is { } line) line.Undone = !line.Undone;
        await db.SaveChangesAsync(default);
        between.Here("removal noted");
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw Locked; }
        await Said(piece.TitleId, video.Path, default);
    }

    /// <summary>Puts back a file that wasn't movo's, under the name it had. It isn't movo's afterwards either.</summary>
    public async Task PutBack(string pieceId, FileRow was, ChangeRow undoes, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var piece = await db.Set<PieceRow>().FindAsync([pieceId], cancel) ?? throw Vanished;
        using var hold = await library.Hold(piece.TitleId, cancel);
        if (Path.Exists(was.Path) || Shelf.Stamp(was.VideoPath) != was.VideoStamp) throw Vanished;
        try { Shelf.Write(was.Path, was.Id, store.Read(was.Hash) ?? throw Late, free: true, between); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw Locked; }
        (piece.Has, piece.FileId, piece.Name, piece.Sounds, piece.NextAt) = (Has.File, null, Path.GetFileName(was.Path), was.Sounds, null);
        if (await db.Set<ChangeRow>().FindAsync([undoes.Id], cancel) is { } line) line.Undone = !line.Undone;
        await db.SaveChangesAsync(default);
        await Said(was.TitleId, was.VideoPath, default);
    }

    public static Problem Late => new("late", "That was more than 30 days ago, so the old file is gone.");

    /// <summary>
    /// Another copy of the film took the place of the one that these were for, or the film is gone. They stay when they fit the new copy: next to other subtitles inside it, or because it is as
    /// long to the second. Otherwise they go into the store, and come back when that copy does.
    /// </summary>
    public async Task Follow(Db db, FileRow row, VideoRow? video, VideoRow? was, CancellationToken cancel)
    {
        if (Shelf.Read(row.Path) is not { } bytes) return;
        SubtitleFit? fit = video?.Stamp == row.VideoStamp ? row.Fit : null;
        if (video is not null && fit is null)
            try
            {
                var lines = Text.Read(bytes, Tongues.Need(row.Language)).Lines;
                var match = await Reference(db, video, row.Path, row.Language, cancel) is { } other ? Timing.Find([.. lines.Select(l => l.At)], other.Starts) : null;
                fit = match is not null && match.Before * 2 >= match.Lines ? SubtitleFit.Sure
                    : (match is null || Timing.Fits(match) is null) && Timing.Length(lines, video.Minutes, false) is null && was?.Minutes is { } a && video.Minutes is { } b && Math.Abs(a - b) * 60 < 2 ? SubtitleFit.Likely : null;
            }
            catch (Problem) { }

        store.Put(bytes);
        if (fit is null || Shelf.Paths(video!.Path, row.Language, row.Kind, row.Sounds).FirstOrDefault(p => !Path.Exists(p) || Shelf.HashOf(p) == row.Hash) is not { } path)
        {
            (row.Stage, row.GoneAt, row.WithFilm) = (FileStage.Gone, clock.GetUtcNow(), true);
            await db.SaveChangesAsync(cancel);
            Delete(row.Path);
            return;
        }

        var from = row.Path;
        if (!Path.Exists(path)) Shelf.Write(path, row.Id, bytes, free: true, between);
        between.Here("follows");
        (row.Path, row.VideoPath, row.VideoStamp, row.Fit) = (path, video.Path, video.Stamp, fit.Value);
        await db.SaveChangesAsync(cancel);
        if (!Shelf.Same.Equals(from, path)) Delete(from);
        await Said(video.TitleId, video.Path, cancel);
    }

    static void Delete(string path)
    {
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    async Task Said(string titleId, string video, CancellationToken cancel)
    {
        await live.Changed("subtitles", "titles", "library");
        await bus.Say(new SubtitlesLooked(titleId), cancel);
        // Jellyfin hears it later when it doesn't answer now
        try { await others.Tell<IPlayer>(p => p.Changed([video], [], cancel)); }
        catch (Exception e) when (e is Problem or HttpRequestException) { }
    }

    // ---------- What others can be compared with ----------

    public sealed record Compared(Tongue? Language, IReadOnlyList<double> Starts, IReadOnlyList<WordSpan> Spans);

    /// <summary>Other subtitles of this very copy that fit for sure: inside the film, or next to it and made for it. Null when there are none.</summary>
    public async Task<Compared?> Reference(Db db, VideoRow video, string? except, string language, CancellationToken cancel)
    {
        foreach (var t in video.Inside.Where(t => t.Words && !t.Foreign).OrderBy(t => t.Sounds).ThenBy(t => t.Language == language))
            if (tracks.Lines(video.Path, t.Number, 0) is { Count: >= Timing.Enough } lines) return new(Tongues.Of(t.Language), [.. lines.Select(l => l.At)], [.. lines.Select(l => new WordSpan(l.At, l.Long))]);
        foreach (var f in await db.Set<FileRow>().AsNoTracking().Where(f => f.VideoPath == video.Path && f.VideoStamp == video.Stamp && f.Stage == FileStage.Here && f.Fit == SubtitleFit.Sure && f.Kind == Kind.Full && f.Language != language).ToListAsync(cancel))
            if (!Shelf.Same.Equals(f.Path, except) && Shelf.Read(f.Path) is { } bytes)
                try { if (Text.Read(bytes, Tongues.Need(f.Language)).Lines is { Count: >= Timing.Enough } lines) return new(Tongues.Of(f.Language), [.. lines.Select(l => l.At)], [.. lines.Select(l => new WordSpan(l.At, l.End - l.At))]); }
                catch (Problem) { }
        return null;
    }
}
