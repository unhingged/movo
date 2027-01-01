using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>What people hear about subtitles: once with the film, and once more when they come later. Only whoever asked for the title, or pressed "Tell me when they're here".</summary>
sealed class News(IDbContextFactory<Db> dbs, Others others, ICatalogue catalogue, TimeProvider clock)
{
    static readonly TimeSpan Quiet = TimeSpan.FromMinutes(2);

    /// <summary>The turn of the title is held.</summary>
    public async Task Arrived(PieceRow piece, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var after = clock.GetUtcNow() + Quiet;
        foreach (var tell in await db.Set<TellRow>().Where(t => t.TitleId == piece.TitleId && t.Language == piece.Language && t.On).ToListAsync(cancel))
        {
            var row = await db.Set<NewsRow>().FindAsync([tell.PersonId, tell.TitleId, tell.Language], cancel) ?? db.Add(new NewsRow { PersonId = tell.PersonId, TitleId = tell.TitleId, Language = tell.Language, Key = Ids.New() }).Entity;
            (row.Count, row.After) = (row.Count + 1, after);
        }

        await db.SaveChangesAsync(cancel);
    }

    /// <summary>The line goes only after it was told. Told again after a crash, it carries the same key, and nobody hears it twice.</summary>
    public async Task Send(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var now = clock.GetUtcNow();
        foreach (var row in await db.Set<NewsRow>().Where(n => n.After <= now).ToListAsync(cancel))
        {
            var (name, film) = (Tongues.Need(row.Language).Name, row.TitleId.StartsWith("m-", StringComparison.Ordinal));
            var title = (await catalogue.Known([row.TitleId], cancel)).GetValueOrDefault(row.TitleId)?.Name;
            var line = film ? $"{name} subtitles are here now" : $"{name} subtitles for {(row.Count == 1 ? "1 episode" : $"{row.Count} episodes")} are here now";
            await others.Tell<INotify>(n => n.Tell(new(NoteKind.Ready, [row.PersonId], title is null ? line : $"{title}: {line}", row.TitleId, Key: $"subtitles-{row.Key}", More: line, Short: line), cancel));
            db.Remove(row);
            await db.SaveChangesAsync(cancel);
        }
    }

    public static string And(IReadOnlyList<string> names) => names.Count == 1 ? names[0] : $"{string.Join(", ", names.Take(names.Count - 1))} and {names[^1]}";
}

/// <summary>What the message about a new title says, and what the library shows.</summary>
sealed class Tells(IDbContextFactory<Db> dbs, ISite site, Survey survey, Views views, ILibrary library, TimeProvider clock) : ISubtitles
{
    /// <summary>What most people read comes before the alphabet.</summary>
    static readonly string[] Often = ["en", "de", "fr", "es"];

    public async Task<IReadOnlyList<PlayFind>?> Finds(string titleId, int? season, int? episode, Caller who, CancellationToken cancel = default)
    {
        if (who.Role is Role.Viewer || (await site.State(cancel)).Service is SubtitleService.Off or SubtitleService.Refused) return null;
        var home = await survey.Household(cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var known = (await views.Title(db, titleId, who, cancel)).Languages.Select(l => (l.Language.Code, Piece: l.Pieces.FirstOrDefault(p => p.Season == season && p.Episode == episode))).Where(l => l.Piece is not null).ToDictionary(l => l.Code, l => l.Piece!);
        var asked = (await db.Set<PieceRow>().AsNoTracking().Where(p => p.TitleId == titleId && p.Kind == Kind.Full && p.AskedAt != null).Select(p => p.Language).ToListAsync(cancel)).ToHashSet();
        var mine = home.Of(who.Id);
        List<PlayFind> all = [];
        foreach (var code in mine.Concat(home.Home).Concat(Often).Concat(Tongues.All.OrderBy(t => t.Name, StringComparer.Ordinal).Select(t => t.Code)).Distinct())
        {
            var piece = known.GetValueOrDefault(code);
            if (piece?.State is SubtitleState.Inside or SubtitleState.Here or SubtitleState.Wrong) continue;
            var (state, why) = piece?.State switch
            {
                SubtitleState.Looking => (FindState.Looking, null),
                SubtitleState.NoneYet => (FindState.None, $"Nothing fits this copy yet. movo looks again {Again(piece.NextAt)}."),
                SubtitleState.NotSaved => (FindState.Waits, "movo found some and can't save them next to the film. Whoever runs movo sees why."),
                // Nobody asked for these yet, so there is nothing to explain
                SubtitleState.UsedUp when asked.Contains(code) => (FindState.Waits, $"The subtitles for today are used up. movo goes on {When(piece.NextAt)}."),
                SubtitleState.Away when asked.Contains(code) => (FindState.Waits, $"{site.Name} doesn't answer. movo tries again by itself."),
                _ => (FindState.Missing, (string?)null),
            };
            // Whoever hears their own language doesn't have to be offered it first
            all.Add(new(Tongues.Need(code).View, mine.Contains(code) && piece?.State is not SubtitleState.NotNeeded, state, why));
        }

        return [.. all.OrderBy(f => !f.Reads)];
    }

    public async Task<IReadOnlyDictionary<string, (bool Any, bool Sounds)>> Beside(string titleId, CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return (await db.Set<VideoRow>().AsNoTracking().Where(v => v.TitleId == titleId).Select(v => new { v.Path, v.Beside }).ToListAsync(cancel))
            .ToDictionary(v => v.Path, v => v.Beside.Where(b => Shelf.Readable(b.Name) && !b.Foreign).ToList() is var some ? (some.Count > 0, some.Any(b => b.Sounds)) : default);
    }

    string Again(DateTimeOffset? at) => at is null ? "later" : ((TimeZoneInfo.ConvertTime(at.Value, clock.LocalTimeZone).Date - clock.GetLocalNow().Date).Days) switch { <= 0 => "today", 1 => "tomorrow", < 7 and var n => $"in {n} days", < 14 => "in a week", var n => $"in {n / 7} weeks" };

    string When(DateTimeOffset? at) => at is not { } utc ? "later" : TimeZoneInfo.ConvertTime(utc, clock.LocalTimeZone) is var then && then.Date == clock.GetLocalNow().Date ? $"today at {then:HH:mm}" : $"tomorrow at {then:HH:mm}";

    public async Task<IReadOnlyDictionary<string, string>?> Behind(string titleId, IReadOnlyCollection<string> personIds, bool now, CancellationToken cancel = default)
    {
        var said = new Dictionary<string, string>();
        var service = (await site.State(cancel)).Service;
        if (service is SubtitleService.Off) return said;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var videos = await db.Set<VideoRow>().AsNoTracking().Where(v => v.TitleId == titleId).ToListAsync(cancel);
        // It is in the library, and movo hasn't looked at it yet
        if ((await library.Of(titleId, cancel))?.Files.Any(f => File.Exists(f.Path) && videos.All(v => v.Path != f.Path || v.Stamp != Shelf.Stamp(f.Path))) is true) { survey.Soon([titleId]); return now ? said : null; }

        // Of a series only what came now
        var today = clock.GetUtcNow();
        if (videos.Where(v => today - v.SeenAt < TimeSpan.FromDays(2)).ToList() is { Count: > 0 } fresh) videos = fresh;
        var paths = videos.Select(v => v.Path).ToHashSet();
        var pieces = (await db.Set<PieceRow>().AsNoTracking().Where(p => p.TitleId == titleId && p.Kind == Kind.Full).ToListAsync(cancel)).Where(p => paths.Contains(p.VideoPath)).ToList();
        var home = await survey.Household(cancel);
        var read = personIds.SelectMany(home.Of).ToHashSet();
        if (!now && service is SubtitleService.Fine && pieces.Any(p => read.Contains(p.Language) && p is { Has: Has.Nothing, Auto: true, Tries: 0, Held: null } && p.NextAt <= today)) return null;

        foreach (var person in personIds.Distinct())
        {
            var languages = home.Of(person);
            // Somebody who hears their own language needs no subtitles, and for an English home that is no news
            if (languages is [not "en" and var first, ..] && videos.Count > 0 && videos.All(v => v.Speaks.Contains(first))) { said[person] = $", in {Tongues.Need(first).Name}"; continue; }
            var (with, later) = (new List<string>(), new List<(string Name, string Code, int Lacks)>());
            foreach (var code in languages)
            {
                var of = pieces.Where(p => p.Language == code && p.Has is not (Has.NotNeeded or Has.Stopped)).ToList();
                var lacks = of.Count(p => p.Has is Has.Nothing);
                if (of.Count > 0 && lacks == 0) with.Add(Tongues.Need(code).Name);
                else if (lacks > 0 && of.Any(p => p is { Has: Has.Nothing, Auto: true })) later.Add((Tongues.Need(code).Name, code, lacks == of.Count ? 0 : lacks));
            }

            foreach (var l in later)
                if (await db.Set<TellRow>().FindAsync([person, titleId, l.Code], cancel) is null) db.Add(new TellRow { PersonId = person, TitleId = titleId, Language = l.Code, On = true });
            var text = $"{(with.Count > 0 ? $", with {News.And(with)} subtitles" : "")}{(later.Count > 0 ? $". {News.And([.. later.Select(l => l.Name)])} subtitles {(later is [{ Lacks: > 0 and var n }] ? $"for {(n == 1 ? "1 episode" : $"{n} episodes")} " : "")}come later" : "")}";
            if (text.Length > 0) said[person] = text;
        }

        await db.SaveChangesAsync(cancel);
        return said;
    }

    public async Task<IReadOnlyDictionary<string, SubtitleLack>> Lacking(Caller who, CancellationToken cancel = default)
    {
        if ((await site.State(cancel)).Service is SubtitleService.Off) return new Dictionary<string, SubtitleLack>();
        var home = await survey.Household(cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var rows = await db.Set<PieceRow>().AsNoTracking().Where(p => p.Kind == Kind.Full && p.Auto && p.Has == Has.Nothing).Select(p => new { p.TitleId, p.Language, p.Season, p.Episode }).ToListAsync(cancel);
        var mine = home.Of(who.Id);
        var order = mine.Concat(home.Home).Distinct().ToList();
        return rows.Where(p => who.RunsMovo || mine.Contains(p.Language)).GroupBy(p => p.TitleId).ToDictionary(g => g.Key, g => g.GroupBy(p => p.Language).OrderBy(l => order.IndexOf(l.Key) is >= 0 and var i ? i : 99).ThenBy(l => l.Key, StringComparer.Ordinal).First() is var l
            ? new SubtitleLack(Tongues.Need(l.Key).View, l.Where(p => p.Season is not null).Select(p => (p.Season, p.Episode)).Distinct().Count()) : null!);
    }
}
