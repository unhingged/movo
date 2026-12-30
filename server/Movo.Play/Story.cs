namespace Movo.Play;

/// <summary>One episode in the order it is told. File is null when it isn't here.</summary>
sealed record Step(int Season, int Number, string? File)
{
    public bool Here => File is not null;
}

/// <summary>Which episode somebody watches next.</summary>
static class Story
{
    /// <summary>
    /// The seasons as the catalogue counts them, and whatever else the library has. A hole between two numbers counts as an episode that isn't here, so nobody jumps over one without
    /// noticing. Specials stand at the end and are never next by themselves.
    /// </summary>
    public static IReadOnlyList<Step> Line(IReadOnlyList<SeasonInfo> seasons, IReadOnlyList<HeldFile> files)
    {
        var here = files.SelectMany(f => f.Episodes.Select(e => (e.Season, e.Number, f.Path))).GroupBy(e => (e.Season, e.Number)).ToDictionary(g => g.Key, g => g.First().Path);
        var last = here.Keys.GroupBy(k => k.Season).ToDictionary(g => g.Key, g => g.Max(k => k.Number));
        foreach (var s in seasons) last[s.Number] = Math.Max(last.GetValueOrDefault(s.Number), s.Episodes);
        return [.. last.OrderBy(s => s.Key == 0 ? int.MaxValue : s.Key).SelectMany(s => Enumerable.Range(1, Math.Clamp(s.Value, 0, 5000)).Select(n => new Step(s.Key, n, here.GetValueOrDefault((s.Key, n)))))
            // Some shows count from 0
            .Concat(here.Where(h => h.Key.Number < 1).Select(h => new Step(h.Key.Season, h.Key.Number, h.Value))).OrderBy(s => s.Season == 0 ? int.MaxValue : s.Season).ThenBy(s => s.Number)];
    }

    /// <summary>
    /// The one they are in the middle of, otherwise the first one after the last they watched that they saw less often. So somebody who begins a series again goes through it again,
    /// and somebody who marked everything as watched is done. Null when there is nothing left.
    /// </summary>
    public static Step? Next(IReadOnlyList<Step> line, IReadOnlyDictionary<(int Season, int Number), PlaceRow> rows)
    {
        PlaceRow? Of(Step s) => rows.GetValueOrDefault((s.Season, s.Number));
        var (last, at) = (default(PlaceRow), -1);
        for (var i = 0; i < line.Count; i++)
            if (Of(line[i]) is { PlayedAt: { } played } row && (line[i].Season != 0 || row.At is not null) && (last is null || played >= last.PlayedAt)) (last, at) = (row, i);
        if (last is not null && (last.At is not null || last.Times == 0)) return line[at];
        var seen = last?.Times ?? 1;
        return line.Skip(at + 1).FirstOrDefault(s => s.Season != 0 && (Of(s)?.Times ?? 0) < seen);
    }

    /// <summary>The one right after, whether somebody has seen it or not: what follows by itself.</summary>
    public static Step? After(IReadOnlyList<Step> line, int season, int number)
    {
        var at = line.ToList().FindIndex(s => s.Season == season && s.Number == number);
        return season != 0 && at >= 0 && at + 1 < line.Count && line[at + 1] is { Season: not 0 } next ? next : null;
    }
}
