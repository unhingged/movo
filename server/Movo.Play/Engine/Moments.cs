namespace Movo.Play;

/// <summary>What of a picture belongs to the film, in parts of its width and height. Around it a disc has black bars.</summary>
sealed record Inside(double Left, double Top, double Wide, double High)
{
    public static readonly Inside All = new(0, 0, 1, 1);
    public bool Whole => this == All;
}

/// <summary>A piece among pictures: its first one, and how many. AtCut: the scene changes right before it. Kinds is how many clearly different pictures it has, and Same the longest time in seconds in which hardly anything changes.</summary>
sealed record Moment(int First, int Count, double Worth, bool AtCut, int Kinds, double Same)
{
    /// <summary>So good that no other place has to be looked at.</summary>
    public bool Good => AtCut && Kinds >= 3 && Same <= 10 && Worth >= 1.4;
}

/// <summary>
/// Which twenty seconds of a film can stand for themselves. All of it works on small grey pictures, 160 by 90 whatever shape the film has, from 0 for black to 255 for white. It knows nothing
/// about what a film shows, only what a picture is like: how light, how different from the one before, and whether it looks like words on black.
/// </summary>
static class Moments
{
    public const int Wide = 160, High = 90, Size = Wide * High;
    public const double Lasts = 20, Least = 18;
    /// <summary>In the first half second nothing may jump. It would look like a mistake.</summary>
    public const double Calm = 0.5;
    /// <summary>Two pictures of one scene differ by less, whoever moves in it.</summary>
    const double Another = 16;

    readonly record struct Look(double Mean, double Spread, double Dark, double Light)
    {
        /// <summary>A few light points on black: words, or a lamp in the night.</summary>
        public bool Card => Dark > 0.72 && Light is > 0.003 and < 0.2;
        public bool Black => Mean < 5;
    }

    static Look Of(ReadOnlySpan<byte> p)
    {
        long sum = 0, squares = 0;
        int dark = 0, light = 0;
        foreach (var b in p)
        {
            sum += b;
            squares += b * b;
            if (b < 10) dark++;
            else if (b > 180) light++;
        }

        var mean = sum / (double)p.Length;
        return new(mean, Math.Sqrt(Math.Max(0, squares / (double)p.Length - mean * mean)), dark / (double)p.Length, light / (double)p.Length);
    }

    /// <summary>How much two pictures differ, as the middle of all their points.</summary>
    public static double Apart(ReadOnlySpan<byte> a, ReadOnlySpan<byte> b)
    {
        long sum = 0;
        for (var i = 0; i < a.Length; i++) sum += Math.Abs(a[i] - b[i]);
        return sum / (double)a.Length;
    }

    /// <summary>
    /// From one picture every ten seconds: where to look closely, the best place first. A place is good when it and the next two are light enough to see something, and when the three are
    /// different, because then something happens there. Places are at least forty seconds apart.
    /// </summary>
    public static IReadOnlyList<int> Places(IReadOnlyList<byte[]> shots)
    {
        if (shots.Count == 0) return [];
        var good = shots.Select(s => Of(s) is var l && (l.Mean < 20 || l.Spread < 14 || l.Dark > 0.65 || l.Card) ? 0 : Math.Min(l.Mean, 110) / 110 * Math.Min(l.Spread, 50) / 50).ToList();
        int Next(int i, int by) => Math.Min(i + by, shots.Count - 1);
        double Worth(int i)
        {
            var (b, c) = (Next(i, 1), Next(i, 2));
            var least = Math.Min(good[i], Math.Min(good[b], good[c]));
            if (least <= 0) return good[i] * 0.1;
            var change = Math.Min(Apart(shots[i], shots[b]), Math.Min(Apart(shots[b], shots[c]), Apart(shots[i], shots[c])));
            return least + 0.3 * (good[i] + good[b]) + Math.Min(change, 30) / 30;
        }

        List<int> all = [];
        foreach (var (i, worth) in Enumerable.Range(0, shots.Count).Select(i => (i, Worth: Worth(i))).OrderByDescending(x => x.Worth))
            if (worth > 0 && all.All(j => Math.Abs(i - j) >= 4)) all.Add(i);
        return all;
    }

    /// <summary>The best piece among all pictures of a short time, so many a second. Null when none can be shown.</summary>
    public static Moment? Best(IReadOnlyList<byte[]> all, double speed)
    {
        var (n, length, least) = (all.Count, (int)Math.Round(Lasts * speed), (int)Math.Round(Least * speed));
        if (n < least + 1) return null;
        var looks = all.Select(p => Of(p)).ToArray();
        var moves = Moves(all);
        var cuts = CutsIn(moves);
        var begins = cuts.Where(c => c + length <= n).Select(c => (At: c, Cut: true)).Concat(Enumerable.Range(0, n).Where(i => i % 6 == 0 && i + length <= n && !cuts.Contains(i)).Select(i => (At: i, Cut: false)));
        Moment? best = null;
        foreach (var (from, cut) in begins)
        {
            // Right before the end nothing new begins
            var until = cuts.Where(c => c > from + length - (int)(0.7 * speed) && c <= from + length).DefaultIfEmpty(from + length).Min();
            var inside = cuts.Where(c => c > from && c < until).ToList();
            if (until - from < least || inside.Count > 0 && inside[0] - from < Calm * speed) continue;
            var some = looks[from..until];
            var (black, card, dim) = (some.Count(l => l.Black), some.Count(l => l.Card) / (double)some.Length, some.Count(l => l.Mean < 18) / (double)some.Length);
            if (black > 0.08 * some.Length || card > 0.3 || dim > 0.7) continue;
            var (kinds, same) = Different(all, from, until, speed);
            var moved = moves[(from + 1)..until].Order().ToArray();
            var middle = moved[moved.Length / 2];
            var worth = (cut ? 1 : 0.6) + Math.Min(some.Average(l => l.Mean), 110) / 110 * 0.5 + Math.Min(some.Average(l => l.Spread), 55) / 55 * 0.4 + Math.Min(middle, 5) / 5 * 0.3
                + 0.2 * (Math.Min(kinds, 4) - 1) - 0.06 * Math.Max(0, same - 7) - 4d * black / some.Length - 0.03 * black - 2.5 * card - dim - Math.Max(0, middle - 10) / 10
                - (inside.Count > 0 && inside[0] - from < 1.2 * speed ? 0.25 : 0) - 0.05 * Math.Max(0, inside.Count - 10);
            if (best is null || worth > best.Worth) best = new(from, until - from, worth, cut, kinds, same);
        }

        return best;
    }

    /// <summary>How much each picture differs from the one before.</summary>
    public static double[] Moves(IReadOnlyList<byte[]> all) => [.. Enumerable.Range(0, all.Count).Select(i => i == 0 ? 0 : Apart(all[i - 1], all[i]))];

    /// <summary>The first picture of each new scene. A jump is only one when the pictures around it are much calmer: somebody who runs past the camera isn't a new scene.</summary>
    public static List<int> CutsIn(double[] moves)
    {
        List<int> cuts = [];
        for (var i = 1; i < moves.Length; i++)
        {
            if (moves[i] <= 10) continue;
            var around = moves[Math.Max(1, i - 7)..i].Concat(moves[(i + 1)..Math.Min(moves.Length, i + 8)]).Order().ToArray();
            if (around.Length == 0 || moves[i] > 3.2 * (around[around.Length / 2] + 0.4)) cuts.Add(i);
        }

        return cuts;
    }

    /// <summary>One picture a second: how many of them are unlike all others, and for how long one of them stands nearly still.</summary>
    static (int Kinds, double Same) Different(IReadOnlyList<byte[]> all, int from, int until, double speed)
    {
        var some = new List<byte[]>();
        for (double at = from; at < until; at += speed) some.Add(all[(int)at]);
        List<byte[]> kinds = [];
        foreach (var one in some)
            if (kinds.All(k => Apart(k, one) > Another)) kinds.Add(one);
        var longest = 0;
        for (var (first, i) = (0, 1); i <= some.Count; i++)
        {
            if (i < some.Count && Apart(some[first], some[i]) <= Another * 0.75) continue;
            (longest, first) = (Math.Max(longest, i - first), i);
        }

        return (kinds.Count, longest);
    }

    /// <summary>
    /// Whether what came out is what was chosen: long enough, nothing black, no jump at the beginning, and the first picture belongs to the new scene and not to the one before. Before and first are
    /// the pictures around that cut, as they were when it was chosen.
    /// </summary>
    public static bool Right(IReadOnlyList<byte[]> made, double speed, byte[]? before, byte[] first, Inside inside)
    {
        if (made.Count < Least * speed * 0.97 || made.Count(p => Of(p).Black) > 0.08 * made.Count) return false;
        if (CutsIn(Moves(made)).Any(c => c < Calm * speed)) return false;
        return before is null || Apart(made[0], Within(first, inside)) < Apart(made[0], Within(before, inside));
    }

    /// <summary>The same picture without its bars, stretched to the size it had.</summary>
    static byte[] Within(byte[] p, Inside inside)
    {
        if (inside.Whole) return p;
        var all = new byte[Size];
        for (var y = 0; y < High; y++)
            for (var x = 0; x < Wide; x++)
                all[y * Wide + x] = p[Math.Min(High - 1, (int)((inside.Top + (y + 0.5) / High * inside.High) * High)) * Wide + Math.Min(Wide - 1, (int)((inside.Left + (x + 0.5) / Wide * inside.Wide) * Wide))];
        return all;
    }

    /// <summary>How long a player has to wait before it can begin and never stop again, when so many bits come in a second. Each packet is what has to be there, up to its last byte, and when.</summary>
    public static double Wait(IEnumerable<(long Until, double At)> packets, double bits) => packets.Select(p => p.Until * 8 / bits - p.At).DefaultIfEmpty(0).Max();
}
