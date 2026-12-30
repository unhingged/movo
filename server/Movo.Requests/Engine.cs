using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>Takes every request one saved step further, sends what people have to hear, and looks for new episodes.</summary>
public sealed class Engine : Loop
{
    const int Most = 40, AtOnce = 4;
    static readonly TimeSpan Rest = TimeSpan.FromMinutes(1), Tidy = TimeSpan.FromHours(1), Soon = TimeSpan.FromSeconds(3), Patience = TimeSpan.FromMinutes(2);
    readonly IServiceScopeFactory scopes;
    readonly ILogger<Engine> log;
    readonly Book book;
    readonly Eyes eyes;
    /// <summary>A step that broke on something nobody expected waits a minute, so it doesn't break a hundred times.</summary>
    readonly ConcurrentDictionary<string, DateTimeOffset> resting = new();
    DateTimeOffset tidied;

    public Engine(IServiceScopeFactory scopes, ILogger<Engine> log, Book book, Eyes eyes) : base(scopes, log)
    {
        (this.scopes, this.log, this.book, this.eyes) = (scopes, log, book, eyes);
        book.Wanted += Nudge;
    }

    protected override TimeSpan Every => TimeSpan.FromSeconds(3);

    /// <summary>When a round last came to its end, for the health page.</summary>
    public DateTimeOffset? Round { get; private set; }

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        await Send(services.GetRequiredService<INotify>(), services.GetService<ISubtitles>(), cancel);
        var now = book.Now;
        foreach (var (id, until) in resting) if (until <= now) resting.TryRemove(id, out _);
        var tired = resting.Keys.ToList();
        var due = await book.Read(db => db.Set<Request>().Where(r => r.DueAt <= now && !tired.Contains(r.Id)).OrderBy(r => r.DueAt).Select(r => r.Id).Take(Most).ToListAsync(cancel), cancel);
        var follows = await book.Read(db => db.Set<Follow>().Where(f => f.Get && (f.LookAt == null || f.LookAt <= now)).OrderBy(f => f.LookAt).Select(f => f.TitleId).Take(Most).ToListAsync(cancel), cancel);
        var open = eyes.All;
        var watched = (await book.Read(db => new Settings(db).Get<Watches>(cancel), cancel)).Titles.Where(w => w.Value.LookAt <= now).Take(3).Select(w => w.Key).ToList();

        var jobs = new List<(string Id, Func<IServiceProvider, Task<bool>> Run)>();
        jobs.AddRange(due.Select(id => (id, (Func<IServiceProvider, Task<bool>>)(s => s.GetRequiredService<Work>().Step(id, cancel)))));
        jobs.AddRange(follows.Where(f => !tired.Contains(f)).Select(f => (f, (Func<IServiceProvider, Task<bool>>)(s => s.GetRequiredService<Follows>().Look(f, cancel)))));
        jobs.AddRange(open.Select(o => ($"eye {o.TitleId}", (Func<IServiceProvider, Task<bool>>)(async s => { await s.GetRequiredService<Looker>().Peek(o.TitleId, o.Pieces, o.Wish, eyes, cancel); return false; }))));
        jobs.AddRange(watched.Where(id => !tired.Contains($"watch {id}")).Select(id => ($"watch {id}", (Func<IServiceProvider, Task<bool>>)(async s => { await s.GetRequiredService<Desk>().LookAgain(id, cancel); return false; }))));
        var did = 0;
        await Parallel.ForEachAsync(jobs,
            new ParallelOptions { MaxDegreeOfParallelism = AtOnce, CancellationToken = cancel }, async (job, _) =>
            {
                try
                {
                    await using var scope = scopes.CreateAsyncScope();
                    if (await job.Run(scope.ServiceProvider)) Interlocked.Increment(ref did);
                }
                catch (Exception e) when (!cancel.IsCancellationRequested)
                {
                    // The message of what failed may hold an address with a key, so only its kind is written down
                    log.LogError("A step for {Id} failed with {Kind} and is tried again in a minute", job.Id, e.GetType().Name);
                    resting[job.Id] = book.Now + Rest;
                }
            });

        if (now - tidied > Tidy)
        {
            tidied = now;
            await Clean(now, cancel);
        }

        Round = book.Now;
        if (did > 0) Nudge();
    }

    /// <summary>After a long stop. What waits for an answer is worth telling for longer, but not beyond the week in which Notify knows a key.</summary>
    static bool IsNews(Telling t, DateTimeOffset now) => now - t.At < TimeSpan.FromDays(t.Note.Kind is NoteKind.Asked or NoteKind.Question or NoteKind.Check ? 6 : 1);

    /// <summary>A line leaves the list only after it was told, so a crash loses none. One that is told again carries the same key, and Notify leaves it out.</summary>
    async Task Send(INotify notify, ISubtitles? subtitles, CancellationToken cancel)
    {
        var now = book.Now;
        foreach (var t in await book.Read(db => db.Set<Telling>().Where(t => t.After <= now).OrderBy(t => t.Id).Take(100).ToListAsync(cancel), cancel))
        {
            try
            {
                var note = t.Note;
                if (t.Grown is { } grown)
                {
                    var folk = await book.Folk(cancel);
                    var r = await book.Read(db => db.Find(t.RequestId!, cancel), cancel);
                    if (r?.UndoUntil > now) continue;
                    note = r is null ? null : Growing.Say(r, t.Note.Key!, grown, folk);
                }

                if (note is not null && IsNews(t, now))
                {
                    if (await WithSubtitles(note, subtitles, now - t.At > Patience, cancel) is not { } notes)
                    {
                        await book.Write(db => db.Set<Telling>().Where(x => x.Id == t.Id).ExecuteUpdateAsync(x => x.SetProperty(y => y.After, now + Soon), cancel), cancel);
                        continue;
                    }

                    foreach (var n in notes) await notify.Tell(n, cancel);
                }
            }
            catch (Exception e) when (!cancel.IsCancellationRequested)
            {
                log.LogWarning("A message couldn't be sent: {Kind}", e.GetType().Name);
                await book.Write(db => db.Set<Telling>().Where(x => x.Id == t.Id).ExecuteUpdateAsync(x => x.SetProperty(y => y.After, now + Rest), cancel), cancel);
                continue;
            }

            await book.Write(db => db.Set<Telling>().Where(x => x.Id == t.Id).ExecuteDeleteAsync(cancel), cancel);
        }
    }

    /// <summary>"… is ready to watch" also says what each of them can read. Null while movo is still looking for subtitles: a moment later it knows, and nobody gets two messages.</summary>
    static async Task<IReadOnlyList<Note>?> WithSubtitles(Note note, ISubtitles? subtitles, bool late, CancellationToken cancel)
    {
        if (subtitles is null || note is not { Kind: NoteKind.Ready, TitleId: { } title } || !note.Text.EndsWith(" ready to watch", StringComparison.Ordinal)) return [note];
        IReadOnlyDictionary<string, string>? behind;
        try { behind = await subtitles.Behind(title, [.. note.To], late, cancel); }
        // Whatever is wrong with the subtitles, the film is here
        catch (Exception e) when (e is not OperationCanceledException) { return [note]; }
        if (behind is null) return null;
        var others = note.To.Where(p => !behind.ContainsKey(p)).ToList();
        return [.. others.Count > 0 ? [note with { To = others }] : Array.Empty<Note>(), .. behind.Select(b => note with { To = [b.Key], Text = note.Text + b.Value, Short = note.Short + b.Value, Key = $"{note.Key}-{b.Key}" })];
    }

    Task Clean(DateTimeOffset now, CancellationToken cancel) => book.Write(async db =>
    {
        var day = now.AddDays(-1);
        await db.Set<Request>().Where(r => r.GoneAt < day && r.Fetches.Count == 0).ExecuteDeleteAsync(cancel);
        await db.Set<Look>().Where(l => l.At < day).ExecuteDeleteAsync(cancel);
        await db.Set<Wrong>().Where(w => w.DoneAt < day).ExecuteDeleteAsync(cancel);
    }, cancel);
}
