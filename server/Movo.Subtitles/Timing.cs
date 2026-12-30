namespace Movo.Subtitles;

/// <summary>By how much the words have to move so that most of them begin together with the others. Before and After count those that do.</summary>
sealed record Match(int Lines, int Before, int After, double Move, double Stretch);

/// <summary>
/// Compares when lines begin with when the lines of other subtitles of the same film begin. People split sentences differently in every language, so even good ones never fit completely: about
/// two of three begin together. Ones that don't belong to the film still hit about one of eight by chance.
/// </summary>
static class Timing
{
    /// <summary>Begins together: within a quarter of a second.</summary>
    const double Close = .25, Far = 120;
    /// <summary>Films run at 23.976, 24 or 25 pictures a second, and subtitles made for one of them drift in another.</summary>
    static readonly double[] Speeds = [1, 25 / 23.976, 23.976 / 25, 25 / 24.0, 24 / 25.0, 24 / 23.976, 23.976 / 24];

    /// <summary>With fewer lines nobody can tell.</summary>
    public const int Enough = 20;

    public static int Count(IReadOnlyList<double> words, IReadOnlyList<double> others, double move, double stretch)
    {
        var (n, i) = (0, 0);
        foreach (var w in words)
        {
            var at = w * stretch + move;
            while (i < others.Count && others[i] < at - Close) i++;
            if (i < others.Count && others[i] <= at + Close) n++;
        }

        return n;
    }

    public static Match Find(IReadOnlyList<double> words, IReadOnlyList<double> others)
    {
        var before = Count(words, others, 0, 1);
        var best = new Match(words.Count, before, before, 0, 1);
        foreach (var stretch in Speeds)
            foreach (var move in Moves(words, others, stretch))
                if (Count(words, others, move, stretch) is var n && n > best.After) best = best with { After = n, Move = move, Stretch = stretch };
        return Better(best) ? best : best with { After = before, Move = 0, Stretch = 1 };
    }

    /// <summary>A few more lines can be chance.</summary>
    static bool Better(Match m) => m.After - m.Before >= Math.Max(5, m.Lines / 20);

    /// <summary>The moves worth a closer look: those that most pairs of lines agree on.</summary>
    static IEnumerable<double> Moves(IReadOnlyList<double> words, IReadOnlyList<double> others, double stretch)
    {
        const double step = .1;
        var votes = new int[(int)(2 * Far / step) + 1];
        var from = 0;
        foreach (var w in words)
        {
            var at = w * stretch;
            while (from < others.Count && others[from] < at - Far) from++;
            for (var i = from; i < others.Count && others[i] <= at + Far; i++) votes[Math.Clamp((int)Math.Round((others[i] - at + Far) / step), 0, votes.Length - 1)]++;
        }

        int Sum(int i) => votes[i] + (i > 0 ? votes[i - 1] : 0) + (i + 1 < votes.Length ? votes[i + 1] : 0);
        return Enumerable.Range(0, votes.Length).OrderByDescending(Sum).ThenBy(i => Math.Abs(i * step - Far)).Take(12).Select(i => Math.Round(i * step - Far, 1));
    }

    /// <summary>Whether these belong to this film at all, once they are moved. Null when it is hard to say.</summary>
    public static bool? Fits(Match m) => m.After * 2 >= m.Lines ? true : m.After * 10 < m.Lines * 3 ? false : null;

    public static IReadOnlyList<Said> Shift(IEnumerable<Said> lines, double move, double stretch) =>
        [.. lines.Select(l => l with { At = Math.Max(0, l.At * stretch + move), End = l.End * stretch + move }).Where(l => l.End > .1)];

    /// <summary>What the length alone says: null when it fits, otherwise what is wrong in a few words. Some have a line of whoever made them after the end.</summary>
    public static string? Length(IReadOnlyList<Said> lines, double? minutes, bool series)
    {
        if (minutes is not { } m || lines.Count < Enough) return null;
        var (end, last, what) = (m * 60, lines[^1].At, series ? "episode" : "film");
        if (lines.Count(l => l.At > end + 5) > 2) return $"{Long((last - end) / 60)} longer than this {what}, so it can't fit";
        return last < end * .6 ? $"They end {Long((end - last) / 60)} before this {what} does" : null;
    }

    static string Long(double minutes) => Math.Max(1, Math.Round(minutes)) is var n && n == 1 ? "1 minute" : $"{n} minutes";
}
