using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>
/// One line about a title at the top of Home: "Here since yesterday". Only what movo knows for sure, so nothing about when a download will be there, and nothing about who has seen what: that is
/// nobody's business.
/// </summary>
public static class News
{
    public static string? Of(DateTimeOffset? addedAt, Episode? next, DateTimeOffset now, TimeZoneInfo zone)
    {
        DateOnly Day(DateTimeOffset at) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, zone).DateTime);
        static string Date(DateOnly day) => day.ToString("d MMMM", CultureInfo.InvariantCulture);
        static string Weekday(DateOnly day) => day.ToString("dddd", CultureInfo.InvariantCulture);
        // Season 0 is what belongs to no season
        if (next is { SeasonNumber: < 1 }) next = null;
        var (today, airs) = (Day(now), Dates.Of(next?.AirDate));
        var away = airs is { } a ? a.DayNumber - today.DayNumber : 0;
        if (next is { EpisodeNumber: 1 } && away is > 0 and <= 90) return $"{(next.SeasonNumber > 1 ? "A new season starts" : "It starts")} on {Date(airs!.Value)}";
        if (addedAt is { } at && today.DayNumber - Day(at).DayNumber is var ago and >= 0 and < 7) return "Here since " + ago switch { 0 => "today", 1 => "yesterday", _ => Weekday(Day(at)) };
        if (away is > 0 and < 7) return $"The next episode comes on {Weekday(airs!.Value)}";
        return away is >= 7 and <= 30 ? $"The next episode comes on {Date(airs!.Value)}" : null;
    }
}

public sealed partial class Pages
{
    /// <summary>What only the top of Home shows: one line of news about the titles that can stand up there. Those of the library without a short piece of film get theirs next. Nothing of it asks anybody outside.</summary>
    async Task<Func<TitleCard, TitleCard>> Top(IReadOnlyCollection<string> up, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var added = await db.Set<HeldTitle>().AsNoTracking().Where(t => up.Contains(t.TitleId) && t.GoneAt == null).ToDictionaryAsync(t => t.TitleId, t => t.AddedAt, cancel);
        var had = await tmdb.Had(up, cancel);
        glimpses?.Miss([.. up.Where(added.ContainsKey)]);
        var (now, zone) = (clock.GetUtcNow(), clock.LocalTimeZone);
        var stand = up.ToHashSet();
        return c =>
        {
            if (!stand.Contains(c.Id)) return c;
            var f = had.GetValueOrDefault(c.Id);
            return c with { News = News.Of(added.TryGetValue(c.Id, out var at) ? at : null, f?.NextEpisodeToAir, now, zone), Age = c.Age ?? (f is null ? null : Age(f)) };
        };
    }
}
