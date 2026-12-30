using System.Globalization;
using Movo.Contracts;

namespace Movo.Requests;

/// <summary>The sentences the server writes itself.</summary>
public static class Words
{
    public static string List(IReadOnlyList<string> a) => a.Count < 2 ? string.Concat(a) : $"{string.Join(", ", a.Take(a.Count - 1))} and {a[^1]}";

    public static string Many(long n, string one, string? more = null) => $"{n.ToString("N0", CultureInfo.InvariantCulture)} {(n == 1 ? one : more ?? one + "s")}";

    public static string Runs(IReadOnlyList<int> a) => a.Count > 2 && a[^1] - a[0] == a.Count - 1 ? $"{a[0]} to {a[^1]}" : List([.. a.Select(n => n.ToString(CultureInfo.InvariantCulture))]);

    public static string File(string path) => path.TrimEnd('/', '\\').Split('/', '\\')[^1];

    public static string Gb(long bytes) => (bytes / 1e9) switch
    {
        >= 1000 and var n => string.Create(CultureInfo.InvariantCulture, $"{n / 1000:0.0} TB"),
        < .095 and var n => string.Create(CultureInfo.InvariantCulture, $"{Math.Max(1, Math.Round(n * 1000)):0} MB"),
        < 10 and var n => string.Create(CultureInfo.InvariantCulture, $"{n:0.0} GB"),
        var n => string.Create(CultureInfo.InvariantCulture, $"{Math.Round(n):0} GB"),
    };

    /// <summary>"season 2", "seasons 1 to 3", "episode 4 of season 2"</summary>
    public static string What(IReadOnlyList<int> seasons, IReadOnlyList<EpisodeRef> episodes) => List(
    [
        .. seasons.Count > 0 ? [$"season{(seasons.Count > 1 ? "s" : "")} {Runs([.. seasons.Order()])}"] : Array.Empty<string>(),
        .. episodes.GroupBy(e => e.Season).OrderBy(g => g.Key).Select(g => $"episode{(g.Count() > 1 ? "s" : "")} {Runs([.. g.Select(e => e.Number).Order()])} of season {g.Key}"),
    ]);

    public static string What(IReadOnlyCollection<EpisodeRef> pieces, RequestWish wish)
    {
        var whole = wish.Seasons.Where(s => pieces.Any(p => p.Season == s)).ToList();
        return What(whole, [.. pieces.Where(p => p != Planner.Movie && !whole.Contains(p.Season))]);
    }

    public static string Cap(string s) => s.Length == 0 ? s : char.ToUpperInvariant(s[0]) + s[1..];

    public static string Day(DateOnly d, DateOnly today) => d == today ? "today" : d == today.AddDays(1) ? "tomorrow" : d > today && d < today.AddDays(7) ? $"on {d.ToString("dddd", CultureInfo.InvariantCulture)}" : $"on {d.ToString(d.Year == today.Year ? "d MMMM" : "d MMMM yyyy", CultureInfo.InvariantCulture)}";

    public static string Wrong(WrongKind k) => k switch { WrongKind.Language => "The language is wrong", WrongKind.Subtitles => "Subtitles are missing", WrongKind.Picture => "Bad picture or sound", _ => "It's something else" };

    /// <summary>What is in the way, for somebody who doesn't run movo: no names of apps, sites or folders.</summary>
    public static Stuck Plain(Stuck s, string boss) => s with
    {
        Text = s.Code switch
        {
            StuckCode.Nothing => "No good copy is out there yet. movo looks again every few hours.",
            StuckCode.Stalled => "The download stopped moving. If that lasts, movo takes another copy by itself.",
            StuckCode.Client when s.Missing => $"There is no download app on the server yet. {boss} can see it, and movo carries on once there is one.",
            StuckCode.Client => $"The download app on the server is off. {boss} can see it, and movo carries on once it's back.",
            StuckCode.Space => $"The disk is full. {boss} can see it.",
            StuckCode.Sites => $"movo can't search right now. {boss} can see it.",
            _ => $"movo isn't sure this is the right one. {boss} has a look.",
        },
    };
}
