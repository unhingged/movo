using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>Reads the feeds, looks again at sites that were down, and throws away what is old.</summary>
public sealed class Rounds(IServiceScopeFactory scopes, ILogger<Rounds> log) : Loop(scopes, log)
{
    protected override TimeSpan Every => TimeSpan.FromMinutes(1);

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        var (book, releases, now) = (services.GetRequiredService<Book>(), services.GetRequiredService<Releases>(), services.GetRequiredService<TimeProvider>().GetUtcNow());
        if (book.ListIsDue)
            try { await book.Refresh(cancel); }
            catch (Problem p) { log.LogWarning("{Problem}", p.Message); }

        var asked = await book.AskedToday(cancel);
        var due = (await book.Rows(cancel)).Where(r => book.MayTest(r, asked.GetValueOrDefault(r.Id))).Where(r => r.Site == "feed"
            ? r.Trouble is null ? r.ReadAt is not { } at || at.AddMinutes(r.EveryMinutes) <= now : r.Until <= now
            : r.Trouble is TroubleKind.Down or TroubleKind.Page && r.Until <= now).ToList();
        await Task.WhenAll(due.Select(r => r.Site == "feed" ? releases.ReadFeed(r, cancel) : book.LookAgain(r, asked.GetValueOrDefault(r.Id), cancel)));

        var db = services.GetRequiredService<Db>();
        var (hour, weeks, day) = (now - Releases.Valid, now.AddDays(-14), DateOnly.FromDateTime(now.UtcDateTime).AddDays(-30));
        await db.Set<KeptOffer>().Where(o => o.At < hour).ExecuteDeleteAsync(cancel);
        await db.Set<FeedItem>().Where(o => o.At < weeks).ExecuteDeleteAsync(cancel);
        await db.Set<IndexerCount>().Where(c => c.Day < day).ExecuteDeleteAsync(cancel);
    }
}

/// <summary>One line for each indexer, with the button that puts it right.</summary>
public sealed class IndexersHealth(Book book, Releases releases) : IHealth
{
    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        var all = await book.All(cancel);
        if (all.Count == 0) return [new("indexers", HealthLevel.Attention, "No indexers yet", "An indexer is a site movo searches. Without one it can't find anything.", "/indexers", HealthGroup.Finding, "indexers", new("Open indexers", "/indexers"))];
        var ready = all.Where(i => i.On && i.Site.NotReady is null).ToList();
        var none = ready.Count > 0 && ready.All(i => i.Trouble is not null and not { Kind: TroubleKind.Limit });
        return [.. all.Select(i =>
        {
            HealthLine Line(HealthLevel level, string title, string text, HealthAct? act = null) => new($"indexer-{i.Id}", level, title, text, $"/indexers/{i.Id}", HealthGroup.Finding, "indexers", act);
            if (!i.On) return Line(HealthLevel.Fine, i.Name, "Paused. movo doesn't ask it.") with { Icon = "pause", Off = true };
            // Where nothing can be searched yet, nothing depends on it either
            if (i.Trouble is { } t) return Line(none && i.Site.NotReady is null ? HealthLevel.Broken : HealthLevel.Attention, t.Title, t.Text, t.Act is null ? null : new(t.Act, $"/indexers/{i.Id}", t.Act == "Test again" ? $"/indexers/{i.Id}/again" : null));
            if (i.Site.NotReady is { } not) return Line(HealthLevel.Fine, i.Name, not) with { Off = true };
            if (i.Site.How is SiteHow.Feed) return Line(HealthLevel.Fine, i.Name, $"New things only, read every {i.EveryMinutes} minutes");
            var took = i.Milliseconds is { } ms ? $"Answers in {(Math.Max(ms, 10) / 1000d).ToString("0.##", System.Globalization.CultureInfo.InvariantCulture)} seconds" : null;
            var used = (i.Cap ?? i.SiteCap) is { } most ? $"{i.AskedToday} of {most} searches used today" : null;
            return Line(HealthLevel.Fine, i.Name, string.Join(". ", new[] { took, used }.OfType<string>()) is { Length: > 0 } said ? said : "It works. movo hasn't searched there yet.");
        })];
    }

    /// <summary>Every site that movo may test by itself, side by side. Each costs one of its searches for today.</summary>
    public async Task Check(CancellationToken cancel = default)
    {
        var asked = await book.AskedToday(cancel);
        await Task.WhenAll((await book.Rows(cancel)).Where(r => book.MayTest(r, asked.GetValueOrDefault(r.Id))).Select(r => r.Site == "feed" ? releases.ReadFeed(r, cancel) : book.LookAgain(r, asked.GetValueOrDefault(r.Id), cancel)));
    }
}
