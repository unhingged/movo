using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// When films are read, and when small pictures and short pieces of them are made: one thing at a time. The small pictures of what somebody has just started come first. Everything else follows
/// while nobody watches: the pieces of the titles somebody saw at the top of Home, reading what is in each film, which takes a moment and is done once, the pieces that are still without sound, and
/// then in turns the small pictures of one film and the piece of another, each from the newest to the oldest. Between two of them movo rests as long as it worked. Nothing is made while a film is being converted, and a piece and the reading also stop when
/// somebody only starts one. Small pictures go on later from the same place, a piece begins anew.
/// </summary>
sealed class Drawing : Loop, IHandle<LibraryChanged>
{
    static readonly TimeSpan Longest = TimeSpan.FromMinutes(1), Anew = TimeSpan.FromHours(12);
    readonly Queue<string> unread = new(), others = new(), pieces = new();
    /// <summary>Pieces that are still without sound although movo has just tried. They wait until it looks at the library anew.</summary>
    readonly HashSet<string> still = new(StringComparer.Ordinal);
    bool piece = true;
    readonly Strips strips;
    readonly Glimpses glimpses;
    readonly Engine engine;
    readonly Films reader;
    readonly Live live;
    readonly TimeProvider clock;
    readonly ILogger<Drawing> log;
    IReadOnlyDictionary<string, string> films = new Dictionary<string, string>();
    volatile bool changed = true;
    DateTimeOffset lookedAt;
    volatile Work? now;

    /// <summary>Title is null for small pictures and while movo reads a film, and both are null while movo rests.</summary>
    sealed record Work(string? Path, string? Title, bool Reads, CancellationTokenSource Stop);

    public Drawing(Strips strips, Glimpses glimpses, Engine engine, Films reader, Live live, TimeProvider clock, IServiceScopeFactory scopes, ILogger<Drawing> log) : base(scopes, log)
    {
        (this.strips, this.glimpses, this.engine, this.reader, this.live, this.clock, this.log) = (strips, glimpses, engine, reader, live, clock, log);
        engine.Converts += () => Stop(null);
        engine.Begins += () => { if (now is { Title: not null } or { Reads: true }) Stop(null); };
        strips.Asked += path =>
        {
            Stop(path);
            Nudge();
        };
    }

    protected override TimeSpan Begins => TimeSpan.FromMinutes(6);
    protected override TimeSpan Every => TimeSpan.FromSeconds(30);
    protected override string What => "looking after films";

    /// <summary>What is being made stops, unless it is the small pictures of this one. A rest ends as well.</summary>
    void Stop(string? but)
    {
        if (now is not { } work || but is not null && work is { Title: null, Reads: false } && work.Path == but) return;
        try { work.Stop.Cancel(); }
        catch (ObjectDisposedException) { }
    }

    public Task Handle(LibraryChanged happened, CancellationToken cancel)
    {
        changed = true;
        return Task.CompletedTask;
    }

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        while (!cancel.IsCancellationRequested && !engine.IsConverting)
        {
            var (path, title, reads) = (strips.Next(), (string?)null, false);
            if (path is null && !Early && !engine.IsWatched) (path, title, reads) = await Other(services.GetRequiredService<ILibrary>(), cancel);
            if (path is null) return;
            var began = clock.GetTimestamp();
            using (var stop = CancellationTokenSource.CreateLinkedTokenSource(cancel))
                try
                {
                    now = new(path, title, reads, stop);
                    using var doing = Doing.Start(reads ? "reading what is in a film" : title is not null ? "making a short piece of a film" : "making the preview pictures of a film");
                    // Somebody may have started one between the question and here
                    if (engine.IsConverting || (title is not null || reads) && engine.IsWatched || strips.Next() is { } first && (first != path || title is not null || reads)) continue;
                    if (reads)
                    {
                        told |= await reader.Of(path, stop.Token, whole: true) is not null;
                        if (unread.TryPeek(out var read) && read == path) unread.Dequeue();
                    }
                    else if (title is not null)
                    {
                        var home = services.GetService<Places>() is { } places ? await places.Everybody(title, stop.Token) : null;
                        await glimpses.Make(title, path, stop.Token, home is null ? null : new Func<IReadOnlyList<PlaySound>, string?>(sounds => Watching.ForMost(sounds, home)));
                        if (glimpses.Mute(title)) still.Add(title);
                        if (pieces.TryPeek(out var same) && same == title) pieces.Dequeue();
                    }
                    else
                    {
                        if (await strips.Make(path, stop.Token)) engine.Ready(path);
                        if (others.TryPeek(out var next) && next == path) others.Dequeue();
                    }
                }
                catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { continue; }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException or Problem)
                {
                    // The disk is full, or ffmpeg isn't there. The next film would fail in the same way, so all of them wait until movo looks at the library anew
                    log.LogWarning("{What} couldn't be made: {Kind}", reads ? "The list of what is in a film" : title is null ? "The small pictures of a film" : "The short piece of a film", e is Problem p ? p.Code : e.GetType().Name);
                    if (title is null && !reads) strips.Leave(path);
                    unread.Clear();
                    others.Clear();
                    pieces.Clear();
                    broken = true;
                    return;
                }
                finally { now = null; }

            await Rest(clock.GetElapsedTime(began), cancel);
        }
    }

    /// <summary>A film that somebody starts doesn't wait for this.</summary>
    async Task Rest(TimeSpan took, CancellationToken cancel)
    {
        using var enough = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        now = new(null, null, false, enough);
        try { if (strips.Next() is null) await Task.Delay(took < Longest ? took : Longest, clock, enough.Token); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { }
        finally { now = null; }
    }

    /// <summary>Something went wrong that isn't the fault of one film. Until movo looks at the library anew, also what somebody looks at waits.</summary>
    bool broken;

    /// <summary>movo has read something that the open pages don't know yet.</summary>
    bool told;

    async Task<(string? Path, string? Title, bool Reads)> Other(ILibrary library, CancellationToken cancel)
    {
        if (changed || clock.GetUtcNow() - lookedAt > Anew)
        {
            (changed, lookedAt, broken) = (false, clock.GetUtcNow(), false);
            var titles = await library.All(cancel);
            var all = titles.SelectMany(h => h.Files).Select(f => f.Path).Distinct().ToList();
            films = titles.Select(h => (h.TitleId, Path: Glimpses.From(h))).Where(h => h.Path is not null).DistinctBy(h => h.TitleId).ToDictionary(h => h.TitleId, h => h.Path!);
            strips.Sweep(all);
            glimpses.Sweep(films);
            unread.Clear();
            others.Clear();
            pieces.Clear();
            still.Clear();
            await reader.Remember(cancel);
            foreach (var file in (await library.Sizes(null, cancel)).Where(f => f.TitleId is not null && reader.Lacks(f)).OrderByDescending(f => f.AddedAt)) unread.Enqueue(file.Path);
            foreach (var path in all.Where(strips.Lacks).OrderByDescending(Written)) others.Enqueue(path);
            foreach (var (title, _) in films.Where(f => glimpses.Lacks(f.Key)).OrderByDescending(f => Written(f.Value))) pieces.Enqueue(title);
        }

        // Its disk is away, or it is a copied disc, which movo doesn't play
        while (unread.TryPeek(out var gone) && !File.Exists(gone)) unread.Dequeue();
        // The pages that are open ask again, but not after each of thousands
        if (told && unread.Count == 0)
        {
            told = false;
            await live.Changed("titles");
        }

        if (!broken && !glimpses.Off)
            foreach (var title in glimpses.Wanted())
                if (films.TryGetValue(title, out var seen) && File.Exists(seen) && (glimpses.Lacks(title, true) || glimpses.Mute(title) && !still.Contains(title))) return (seen, title, false);
        if (unread.TryPeek(out var film)) return (film, null, true);
        if (!broken && !glimpses.Off)
            foreach (var title in glimpses.Mutes())
                if (!still.Contains(title) && films.TryGetValue(title, out var mute) && File.Exists(mute)) return (mute, title, false);

        while (others.TryPeek(out var path) && !strips.Lacks(path)) others.Dequeue();
        while (pieces.TryPeek(out var title) && !(glimpses.Lacks(title) && File.Exists(films[title]))) pieces.Dequeue();
        var (strip, glimpse) = (strips.Full ? null : others.FirstOrDefault(), glimpses.Off || glimpses.Full ? null : pieces.FirstOrDefault());
        // In turns, or the pieces of a large library would wait for weeks. Where there is only one of the two left, it goes on alone
        piece = glimpse is not null && (strip is null || !piece);
        return piece ? (films[glimpse!], glimpse, false) : (strip, null, false);
    }

    static DateTime Written(string path)
    {
        try { return File.GetLastWriteTimeUtc(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return default; }
    }
}
