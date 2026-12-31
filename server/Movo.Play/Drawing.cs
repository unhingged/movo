using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// When small pictures and short pieces of films are made: one thing at a time. The small pictures of what somebody has just started come first. Everything else follows while nobody watches: the
/// pieces of the titles somebody saw at the top of Home, the small pictures of all films, and then the other pieces, each from the newest to the oldest. Between two of them movo rests as long as it
/// worked. Nothing is made while a film is being converted, and a piece also stops when somebody only starts one. Small pictures go on later from the same place, a piece begins anew.
/// </summary>
sealed class Drawing : Loop, IHandle<LibraryChanged>
{
    static readonly TimeSpan Longest = TimeSpan.FromMinutes(1), Anew = TimeSpan.FromHours(12);
    readonly Queue<string> others = new(), pieces = new();
    readonly Strips strips;
    readonly Glimpses glimpses;
    readonly Engine engine;
    readonly TimeProvider clock;
    readonly ILogger<Drawing> log;
    IReadOnlyDictionary<string, string> films = new Dictionary<string, string>();
    volatile bool changed = true;
    DateTimeOffset lookedAt;
    volatile Work? now;

    /// <summary>Title is null for small pictures, and both are null while movo rests.</summary>
    sealed record Work(string? Path, string? Title, CancellationTokenSource Stop);

    public Drawing(Strips strips, Glimpses glimpses, Engine engine, TimeProvider clock, IServiceScopeFactory scopes, ILogger<Drawing> log) : base(scopes, log)
    {
        (this.strips, this.glimpses, this.engine, this.clock, this.log) = (strips, glimpses, engine, clock, log);
        engine.Converts += () => Stop(null);
        engine.Begins += () => { if (now is { Title: not null }) Stop(null); };
        strips.Asked += path =>
        {
            Stop(path);
            Nudge();
        };
    }

    protected override TimeSpan Every => TimeSpan.FromSeconds(30);

    /// <summary>What is being made stops, unless it is the small pictures of this one. A rest ends as well.</summary>
    void Stop(string? but)
    {
        if (now is not { } work || but is not null && work.Title is null && work.Path == but) return;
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
            var (path, title) = (strips.Next(), (string?)null);
            if (path is null && !engine.IsWatched) (path, title) = await Other(services.GetRequiredService<ILibrary>(), cancel);
            if (path is null) return;
            var began = clock.GetTimestamp();
            using (var stop = CancellationTokenSource.CreateLinkedTokenSource(cancel))
                try
                {
                    now = new(path, title, stop);
                    // Somebody may have started one between the question and here
                    if (engine.IsConverting || title is not null && engine.IsWatched || strips.Next() is { } first && (first != path || title is not null)) continue;
                    if (title is not null)
                    {
                        await glimpses.Make(title, path, stop.Token);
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
                    log.LogWarning("{What} couldn't be made: {Kind}", title is null ? "The small pictures of a film" : "The short piece of a film", e is Problem p ? p.Code : e.GetType().Name);
                    if (title is null) strips.Leave(path);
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
        now = new(null, null, enough);
        try { if (strips.Next() is null) await Task.Delay(took < Longest ? took : Longest, clock, enough.Token); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { }
        finally { now = null; }
    }

    /// <summary>Something went wrong that isn't the fault of one film. Until movo looks at the library anew, also what somebody looks at waits.</summary>
    bool broken;

    async Task<(string? Path, string? Title)> Other(ILibrary library, CancellationToken cancel)
    {
        if (changed || clock.GetUtcNow() - lookedAt > Anew)
        {
            (changed, lookedAt, broken) = (false, clock.GetUtcNow(), false);
            var titles = await library.All(cancel);
            var all = titles.SelectMany(h => h.Files).Select(f => f.Path).Distinct().ToList();
            films = titles.Select(h => (h.TitleId, Path: Glimpses.From(h))).Where(h => h.Path is not null).DistinctBy(h => h.TitleId).ToDictionary(h => h.TitleId, h => h.Path!);
            strips.Sweep(all);
            glimpses.Sweep(films);
            others.Clear();
            pieces.Clear();
            foreach (var path in all.Where(strips.Lacks).OrderByDescending(Written)) others.Enqueue(path);
            foreach (var (title, _) in films.Where(f => glimpses.Lacks(f.Key)).OrderByDescending(f => Written(f.Value))) pieces.Enqueue(title);
        }

        if (!broken && !glimpses.Off)
            foreach (var title in glimpses.Wanted())
                if (films.TryGetValue(title, out var seen) && File.Exists(seen) && glimpses.Lacks(title, true)) return (seen, title);
        while (!strips.Full && others.TryPeek(out var path))
            if (strips.Lacks(path)) return (path, null);
            else others.Dequeue();
        while (!glimpses.Off && !glimpses.Full && pieces.TryPeek(out var title))
            if (glimpses.Lacks(title) && File.Exists(films[title])) return (films[title], title);
            else pieces.Dequeue();
        return default;
    }

    static DateTime Written(string path)
    {
        try { return File.GetLastWriteTimeUtc(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return default; }
    }
}
