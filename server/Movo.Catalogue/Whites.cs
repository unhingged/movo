using System.Collections.Concurrent;
using System.Diagnostics;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>
/// The names of titles in white, each made once and kept beside TMDB's drawing. A page says which there are, and that makes movo make the others: one after the other, never while a film plays. Nobody waits for
/// one. Until it is there an app shows the name as it always did.
/// </summary>
public sealed class Whites(Art art, IServiceProvider services, TimeProvider clock, ILogger<Whites> log)
{
    /// <summary>1 is the number of the rule in <see cref="White"/>. With a better rule it goes up, and every name is made anew.</summary>
    public const string Made = ".white1", Keeps = ".colours1", Unread = ".unread1";
    const int Most = 200;
    static readonly TimeSpan Glance = TimeSpan.FromMilliseconds(50), Rest = TimeSpan.FromSeconds(1), Longest = TimeSpan.FromSeconds(20), Again = TimeSpan.FromHours(1);
    /// <summary>What is decided already. A page asks for every title on it, and that mustn't wait for a slow disk.</summary>
    readonly Lazy<ConcurrentDictionary<string, LetteringInk?>> done = new(() => new(new (string Ending, LetteringInk? Ink)[] { (Keeps, LetteringInk.Colours), (Made, LetteringInk.White), (Unread, null) }.SelectMany(e => art.Having(e.Ending).Select(n => KeyValuePair.Create(n, e.Ink))).DistinctBy(n => n.Key)));
    readonly LinkedList<Sign> wanted = [];
    readonly Dictionary<string, DateTimeOffset> vain = [];

    /// <summary>A name to make. The loop fills this in.</summary>
    public Action Soon { get; set; } = () => { };

    /// <summary>What a page says about the name of this title. Null while movo doesn't know: then it finds out. And null for a drawing it can't read: a black one would stay black on a dark picture, so the app decides by itself.</summary>
    public LetteringInk? Of(Full title) => Art.Sign(title, Tmdb.Ours) is { } sign ? Of(sign) : null;

    LetteringInk? Of(Sign sign)
    {
        // Off, movo only shows TMDB's own files
        if (!art.MakesSmaller || services.GetService<IPress>() is null) return null;
        if (done.Value.TryGetValue(sign.Name, out var ink)) return ink;
        lock (wanted)
        {
            if (vain.TryGetValue(sign.Name, out var until) && clock.GetUtcNow() < until || wanted.Any(w => w.Name == sign.Name)) return null;
            wanted.AddLast(sign);
            if (wanted.Count > Most) wanted.RemoveFirst();
        }

        Soon();
        return null;
    }

    /// <summary>The white one, or the one in colour while there is none, or for good when the name keeps its colours.</summary>
    public async Task<Picture?> Any(string titleId, string language, Opens opens, CancellationToken cancel)
    {
        if (await art.Sign(titleId, language, cancel) is not { } sign) return null;
        var ink = Of(sign);
        if (ink is LetteringInk.White)
        {
            if (art.Beside(sign.Name + Made) is { } file) return new(file, "image/png", sign.Name[1..] + Made);
            // It had to make room, or was too old. So it is made again
            done.Value.TryRemove(sign.Name, out _);
            ink = Of(sign);
        }

        return await art.Lettering(sign, opens, cancel) is { } coloured ? coloured with { Soon = ink is null } : null;
    }

    /// <summary>One after the other, until none is wanted any more or somebody watches a film. After each it rests as long as it took, and
    /// clears up: one name needs up to 140 MB, and left to itself .NET would keep that and more for hours, on a small computer where others need it.</summary>
    public async Task Work(CancellationToken cancel)
    {
        if (services.GetService<IPress>() is not { } press) return;
        while (true)
        {
            Sign next;
            lock (wanted)
            {
                if (wanted.First is not { } first) return;
                next = first.Value;
            }

            // Only a film counts. In a new library movo makes small pictures of every film for days, and the names don't wait for that
            if (!press.Quiet) return;
            var began = Stopwatch.GetTimestamp();
            Pressed went;
            try { went = await Make(next, press, cancel); }
            // Also when a film begins in this moment: what stays lying here makes .NET let everything else take more, too
            finally { GC.Collect(2, GCCollectionMode.Aggressive, blocking: true, compacting: true); }
            if (went is Pressed.Later) return;
            lock (wanted)
            {
                wanted.Remove(next);
                if (went is Pressed.Broken) vain[next.Name] = clock.GetUtcNow() + Again;
                if (wanted.Count == 0) return;
            }

            var took = Stopwatch.GetElapsedTime(began);
            await Task.Delay(took > Longest ? Longest : took > Rest ? took : Rest, clock, cancel);
        }
    }

    async Task<Pressed> Make(Sign sign, IPress press, CancellationToken cancel)
    {
        try
        {
            // TMDB's own drawing, which comes again when only the smaller one is here
            if (await art.Lettering(sign, default, cancel) is not { } drawing) return Pressed.Broken;
            var bytes = await File.ReadAllBytesAsync(drawing.Path, cancel);
            using var film = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            // It counts for seconds, so it gets a thread of its own
            var work = Task.Factory.StartNew(() => White.Of(bytes, film.Token), film.Token, TaskCreationOptions.LongRunning, TaskScheduler.Default);
            do if (!press.Quiet) await film.CancelAsync();
            while (await Task.WhenAny(work, Task.Delay(Glance, CancellationToken.None)) != work);
            WhiteName? name = null;
            try { name = await work; }
            catch (OperationCanceledException) { cancel.ThrowIfCancellationRequested(); return Pressed.Later; }
            catch (OutOfMemoryException) { return Pressed.Broken; }
            catch (Exception e) { log.LogWarning("movo can't make the name {Name} white: {Kind}", sign.Name, e.GetType().Name); }

            var (ending, ink) = name is null ? (Unread, (LetteringInk?)null) : name.White is null ? (Keeps, LetteringInk.Colours) : (Made, LetteringInk.White);
            await art.Lay(sign.Name + ending, name?.White ?? [], File.GetLastWriteTimeUtc(drawing.Path), cancel);
            done.Value[sign.Name] = ink;
            return Pressed.Made;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return Pressed.Broken; }
    }
}

public sealed class WhiteLoop : Loop
{
    readonly Whites whites;

    public WhiteLoop(IServiceScopeFactory scopes, ILogger<WhiteLoop> log, Whites whites) : base(scopes, log)
    {
        this.whites = whites;
        whites.Soon = Nudge;
    }

    protected override TimeSpan Begins => TimeSpan.FromMinutes(6);
    /// <summary>When a film is over, the rest is made.</summary>
    protected override TimeSpan Every => TimeSpan.FromMinutes(2);
    protected override string What => "making names white";

    /// <summary>A page that was opened nudges, but nobody asked for this, and it takes the processor. So right after the start it waits like everything else.</summary>
    public override Task Once(IServiceProvider services, CancellationToken cancel) => Early ? Task.CompletedTask : whites.Work(cancel);
}
