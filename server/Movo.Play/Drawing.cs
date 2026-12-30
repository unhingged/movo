using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// When small pictures are made. What somebody has just started comes first. All others follow one after the other while nobody watches, the newest first, and between two films movo rests as
/// long as it worked. Nothing is made while a film is being converted. What has begun stops at once then, and goes on later from the same place.
/// </summary>
sealed class Drawing : Loop, IHandle<LibraryChanged>
{
    static readonly TimeSpan Longest = TimeSpan.FromMinutes(1), Anew = TimeSpan.FromHours(12);
    readonly Queue<string> others = new();
    readonly Strips strips;
    readonly Engine engine;
    readonly TimeProvider clock;
    readonly ILogger<Drawing> log;
    volatile bool changed = true;
    DateTimeOffset lookedAt;
    volatile Work? now;

    sealed record Work(string? Path, CancellationTokenSource Stop);

    public Drawing(Strips strips, Engine engine, TimeProvider clock, IServiceScopeFactory scopes, ILogger<Drawing> log) : base(scopes, log)
    {
        (this.strips, this.engine, this.clock, this.log) = (strips, engine, clock, log);
        engine.Converts += () => Stop(null);
        strips.Asked += path =>
        {
            Stop(path);
            Nudge();
        };
    }

    protected override TimeSpan Every => TimeSpan.FromSeconds(30);

    /// <summary>What is being made stops, unless it is this one. A rest ends as well.</summary>
    void Stop(string? but)
    {
        if (now is not { } work || but is not null && work.Path == but) return;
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
            var path = strips.Next();
            if (path is null && !engine.IsWatched) path = await Other(services.GetRequiredService<ILibrary>(), cancel);
            if (path is null) return;
            var began = clock.GetTimestamp();
            using (var stop = CancellationTokenSource.CreateLinkedTokenSource(cancel))
                try
                {
                    now = new(path, stop);
                    // Somebody may have started one between the question and here
                    if (engine.IsConverting || strips.Next() is { } first && first != path) continue;
                    if (await strips.Make(path, stop.Token)) engine.Ready(path);
                    if (others.TryPeek(out var next) && next == path) others.Dequeue();
                }
                catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { continue; }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException or Problem)
                {
                    // The disk is full, or ffmpeg isn't there. The next film would fail in the same way, so all of them wait until movo looks at the library anew
                    log.LogWarning("The small pictures of a film couldn't be made: {Kind}", e is Problem p ? p.Code : e.GetType().Name);
                    strips.Leave(path);
                    others.Clear();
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
        now = new(null, enough);
        try { if (strips.Next() is null) await Task.Delay(took < Longest ? took : Longest, clock, enough.Token); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { }
        finally { now = null; }
    }

    async Task<string?> Other(ILibrary library, CancellationToken cancel)
    {
        if (changed || clock.GetUtcNow() - lookedAt > Anew)
        {
            (changed, lookedAt) = (false, clock.GetUtcNow());
            var all = (await library.All(cancel)).SelectMany(h => h.Files).Select(f => f.Path).Distinct().ToList();
            strips.Sweep(all);
            others.Clear();
            foreach (var path in all.Where(strips.Lacks).OrderByDescending(Written)) others.Enqueue(path);
        }

        while (!strips.Full && others.TryPeek(out var path))
            if (strips.Lacks(path)) return path;
            else others.Dequeue();
        return null;
    }

    static DateTime Written(string path)
    {
        try { return File.GetLastWriteTimeUtc(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return default; }
    }
}
