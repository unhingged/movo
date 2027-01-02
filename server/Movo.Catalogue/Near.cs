using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>
/// How much what somebody typed is like a name: 1 for the same, 0 for nothing in common. It forgives typing mistakes, accents, small words, another order and
/// missing words. web/src/slices/catalogue/near.ts and prototype/demo/search.js do the same, so what is shown at once and what follows agree. Change all three.
/// </summary>
public static class Near
{
    /// <summary>From here on it's what somebody meant. From Maybe on too, but only when nothing else fits. Below Fair it has nothing to do with it.</summary>
    public const double Good = .78, Maybe = .68, Fair = .62;

    static readonly HashSet<string> Small = ["the", "a", "an", "and", "of", "az", "egy", "es", "le", "la", "les", "der", "die", "das", "el", "il", "movie", "film", "series", "sorozat"];
    static readonly Dictionary<string, string> Numbers = new()
    {
        ["two"] = "2", ["three"] = "3", ["four"] = "4", ["five"] = "5", ["six"] = "6", ["seven"] = "7", ["eight"] = "8", ["nine"] = "9", ["ten"] = "10", ["eleven"] = "11", ["twelve"] = "12", ["thirteen"] = "13", ["ii"] = "2", ["iii"] = "3", ["iv"] = "4", ["vi"] = "6", ["vii"] = "7", ["viii"] = "8", ["ix"] = "9",
        ["mister"] = "mr", ["doctor"] = "dr", ["saint"] = "st",
    };

    /// <summary>A word as it is written, as it counts ("four" is "4"), and as it sounds. TMDB has to be asked the way it is written.</summary>
    internal sealed class Word(string plain)
    {
        public string Plain { get; } = plain;
        public string Main { get; } = Numbers.GetValueOrDefault(plain, plain);
        public string Sound { get; } = Sound(Numbers.GetValueOrDefault(plain, plain));
    }

    /// <summary>The words of many names. The same ones are in thousands of them, so each is in memory only once.</summary>
    public sealed class Words
    {
        readonly ConcurrentDictionary<string, Word> all = new(StringComparer.Ordinal);
        internal Word this[string word] => all.GetOrAdd(word, w => new(w));
    }

    /// <summary>A name taken apart once, because thousands are compared with every search. They all stay in memory, so nothing is in it that can be told from its words.</summary>
    public sealed class Name
    {
        readonly Word[] all, main;
        public string Text { get; }
        /// <summary>Without the small words, when there are others.</summary>
        internal ReadOnlySpan<Word> Main => main;
        internal int Letters { get; }

        /// <param name="words">For a name that stays. What somebody types doesn't.</param>
        public Name(string text, Words? words = null)
        {
            Text = text;
            all = [.. Titles.Fold(text).Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w => words?[w] ?? new Word(w))];
            main = all.Where(w => !Small.Contains(w.Plain)).ToArray() is { Length: > 0 } some && some.Length < all.Length ? some : all;
            Letters = main.Sum(w => w.Main.Length);
        }

        internal bool IsEmpty => all.Length == 0;

        internal bool Same(Name other)
        {
            if (all.Length != other.all.Length) return false;
            for (var i = 0; i < all.Length; i++) if (all[i].Main != other.all[i].Main) return false;
            return true;
        }

        /// <summary>The words without the small ones, written together.</summary>
        internal void Join(Span<char> into)
        {
            foreach (var w in main) { w.Main.CopyTo(into); into = into[w.Main.Length..]; }
        }

        /// <summary>Whether it begins with exactly these words, small ones too. The last one may be unfinished.</summary>
        internal bool Begins(Name with)
        {
            if (with.all.Length > all.Length) return false;
            for (var i = 0; i < with.all.Length; i++)
                if (i < with.all.Length - 1 ? all[i].Plain != with.all[i].Plain : !all[i].Plain.StartsWith(with.all[i].Plain, StringComparison.Ordinal)) return false;
            return true;
        }
    }

    /// <summary>What sounds the same is the most common mistake: "Fillosofers" for "Philosopher's".</summary>
    static string Sound(string word)
    {
        var s = word.Replace("ph", "f", StringComparison.Ordinal).Replace("ck", "k", StringComparison.Ordinal).Replace('y', 'i').Replace('w', 'v');
        return Regex.Replace(s, @"(\D)\1", "$1");
    }

    public static double Like(Name typed, Name name) => Like(typed, name, out _);

    /// <summary>Slip: it only fits because movo looked past a mistake.</summary>
    public static double Like(Name typed, Name name, out bool slip)
    {
        slip = false;
        if (typed.IsEmpty || name.IsEmpty) return 0;
        if (typed.Same(name)) return 1;
        Span<char> p = typed.Letters <= 200 ? stackalloc char[typed.Letters] : new char[typed.Letters], q = name.Letters <= 200 ? stackalloc char[name.Letters] : new char[name.Letters];
        typed.Join(p);
        name.Join(q);
        if (p.SequenceEqual(q)) return .98;
        Span<bool> used = stackalloc bool[name.Main.Length];
        double all = 0, got = 0, covered = 0;
        int last = -1, turned = 0;
        for (var i = 0; i < typed.Main.Length; i++)
        {
            var (best, at) = (0.0, -1);
            for (var j = 0; j < name.Main.Length; j++)
                if (!used[j] && One(typed.Main[i], name.Main[j]) is var s && s > best) (best, at) = (s, j);
            slip |= at < 0 || !name.Main[at].Main.StartsWith(typed.Main[i].Main, StringComparison.Ordinal);
            // A short word that fits nothing says little: "lord teh rings". A number says a lot: "Paddington 2"
            var length = typed.Main[i].Main.Length;
            var much = HasDigit(typed.Main[i].Main) ? Math.Max(4, length) : length * (at < 0 && length < 4 ? .4 : 1);
            (all, got) = (all + much, got + best * much);
            if (at < 0) continue;
            used[at] = true;
            covered += name.Main[at].Main.Length;
            if (at < last) turned = 1;
            last = at;
        }

        var like = got / all * (.72 + .26 * covered / name.Letters) - .02 * turned;
        // "spiderman" and "Spider-Man", "walle" and "WALL·E"
        if (p.Length < 4 || name.Main.Length == 1 && typed.Main.Length == 1) return like;
        var whole = q.StartsWith(p) ? .8 + .15 * p.Length / q.Length : SameDigits(p, q) && Far(p, q, Slips(p)) is > 0 and var d ? .97 - 1.1 * d / Math.Max(p.Length, q.Length) : 0;
        if (whole <= like) return like;
        slip = !q.StartsWith(p);
        return whole;
    }

    /// <summary>What was typed, spelled as in this name. The whole name when it was typed as one word.</summary>
    public static string Spelled(Name typed, string name) => typed.Main.ToArray().Select(w => Closest(w, [new Name(name)])).OfType<string>().ToList() is { Count: > 0 } right ? string.Join(' ', right) : name;

    /// <summary>The word in these names that was most likely meant, or null when none is close.</summary>
    internal static string? Closest(Word word, IEnumerable<Name> names)
    {
        var (best, by) = (.7, (string?)null);
        foreach (var n in names)
            for (var i = 0; i < n.Main.Length; i++)
            {
                if (n.Main[i].Main == word.Main) return n.Main[i].Plain;
                if (n.Main[i].Main.Length + 3 > word.Main.Length && One(word, n.Main[i]) is var s && s > best) (best, by) = (s, n.Main[i].Plain);
            }

        return by;
    }

    static bool HasDigit(ReadOnlySpan<char> word)
    {
        foreach (var c in word) if (char.IsDigit(c)) return true;
        return false;
    }

    static bool SameDigits(ReadOnlySpan<char> p, ReadOnlySpan<char> q)
    {
        for (var (i, j) = (0, 0); ; i++, j++)
        {
            while (i < p.Length && !char.IsDigit(p[i])) i++;
            while (j < q.Length && !char.IsDigit(q[j])) j++;
            if (i == p.Length || j == q.Length) return i == p.Length && j == q.Length;
            if (p[i] != q[j]) return false;
        }
    }

    static double One(Word typed, Word word)
    {
        var (p, q, soundsP, soundsQ) = (typed.Main, word.Main, typed.Sound, word.Sound);
        if (p == q) return 1;
        if (q.StartsWith(p, StringComparison.Ordinal)) return .9 + .09 * p.Length / q.Length;
        // One digit more or less is another film
        if (p.Length < 4 || q.Length < 3 || HasDigit(p) || HasDigit(q)) return 0;
        if (soundsP == soundsQ) return .93;
        var (slips, other) = (Slips(p), p[0] == q[0] ? 0 : .06);
        if (Far(soundsP, soundsQ, slips) is > 0 and var d) return 1 - 1.2 * d / Math.Max(p.Length, q.Length) - other;
        // Still typing, and already one letter wrong
        return soundsP.Length > 4 && soundsQ.Length > soundsP.Length && Far(soundsP, soundsQ.AsSpan(0, soundsP.Length), slips) is > 0 and var e ? .88 - 1.2 * e / p.Length - other : 0;
    }

    static int Slips(ReadOnlySpan<char> word) => word.Length < 4 ? 0 : word.Length < 8 ? 1 : word.Length < 13 ? 2 : 3;

    /// <summary>How many letters are wrong, missing, too many or swapped. -1 when that is more than this.</summary>
    static int Far(ReadOnlySpan<char> p, ReadOnlySpan<char> q, int most)
    {
        if (Math.Abs(p.Length - q.Length) > most) return -1;
        Span<int> old = stackalloc int[q.Length + 1], row = stackalloc int[q.Length + 1], next = stackalloc int[q.Length + 1];
        for (var j = 0; j <= q.Length; j++) row[j] = j;
        for (var i = 1; i <= p.Length; i++)
        {
            var least = next[0] = i;
            for (var j = 1; j <= q.Length; j++)
            {
                next[j] = Math.Min(Math.Min(next[j - 1], row[j]) + 1, row[j - 1] + (p[i - 1] == q[j - 1] ? 0 : 1));
                if (i > 1 && j > 1 && p[i - 1] == q[j - 2] && p[i - 2] == q[j - 1]) next[j] = Math.Min(next[j], old[j - 2] + 1);
                least = Math.Min(least, next[j]);
            }

            if (least > most) return -1;
            var free = old;
            old = row;
            row = next;
            next = free;
        }

        return row[q.Length] <= most ? row[q.Length] : -1;
    }
}

/// <summary>What somebody typed, taken apart: "dune 2021", "severance s2", a link, a number.</summary>
public sealed partial record Typed(string Text, string Words, int? Year, int? Season, string? Imdb, TitleKind? Kind, int? Number)
{
    readonly Near.Name words = new(Words), whole = new(Text);

    public static Typed Read(string typed, int thisYear)
    {
        var text = string.Join(' ', typed.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (AnImdb().Match(text) is { Success: true } i) return new(text, text, null, null, i.Value.ToLowerInvariant(), null, null);
        if (ATmdb().Match(text) is { Success: true } t && int.TryParse(t.Groups[2].Value, NumberStyles.None, CultureInfo.InvariantCulture, out var id))
            return new(text, text, null, null, null, t.Groups[1].Value.ToLowerInvariant() switch { "movie" => TitleKind.Movie, "tv" => TitleKind.Series, _ => null }, id);
        if (text.Length is > 2 and < 9 && text.All(char.IsAsciiDigit)) return new(text, text, null, null, null, null, int.Parse(text, CultureInfo.InvariantCulture));

        var (words, season, year) = (text, (int?)null, (int?)null);
        if (ASeason().Match(words) is { Success: true, Index: > 0 } s)
            (words, season) = (words[..s.Index].Trim(), int.Parse(s.Groups.Values.Skip(1).First(g => g.Success).Value, CultureInfo.InvariantCulture));
        // The last one counts, and it can't be all there is: "1917", "2001: A Space Odyssey 1968"
        if (AYear().Matches(words).LastOrDefault(m => int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) <= thisYear + 2) is { } y && words.Remove(y.Index, y.Length).Trim(' ', ',') is { Length: > 0 } rest)
            (words, year) = (string.Join(' ', rest.Split(' ', StringSplitOptions.RemoveEmptyEntries)), int.Parse(y.Groups[1].Value, CultureInfo.InvariantCulture));
        return new(text, words, year, season, null, null, null);
    }

    /// <summary>What it's about, without the year and the season.</summary>
    public Near.Name Name => words;

    /// <summary>
    /// Whether one of these names begins with exactly what is there so far. Small words say nothing about a name, but whoever has typed "The" is on the way to one.
    /// </summary>
    public bool Begins(IReadOnlyList<Near.Name> names) => !words.IsEmpty && names.Any(n => n.Begins(words));

    /// <summary>How well the best of these names fits, which one that is, and whether movo had to look past a mistake.</summary>
    public (double Like, string? Name, bool Slip) Like(IReadOnlyList<Near.Name> names, int? when)
    {
        var (best, by, slipped) = (0.0, (string?)null, false);
        foreach (var n in names)
        {
            var like = Near.Like(words, n, out var slip);
            if (Year is { } y)
            {
                like *= when is not { } w ? .9 : Math.Abs(w - y) switch { 0 => 1, 1 => .97, _ => .8 };
                if (Near.Like(whole, n, out var also) is var all && all > like) (like, slip) = (all, also);
            }

            if (like > best) (best, by, slipped) = (like, n.Text, slip);
        }

        return (best, by, slipped);
    }

    [GeneratedRegex(@"\btt\d{7,9}\b", RegexOptions.IgnoreCase)] private static partial Regex AnImdb();
    [GeneratedRegex(@"(?:themoviedb\.org/|^)(movie|tv|tmdb)[/:] ?(\d{1,8})\b", RegexOptions.IgnoreCase)] private static partial Regex ATmdb();
    [GeneratedRegex(@"\bs(\d{1,2})(?: ?e\d{1,3})?$|\bseason (\d{1,2})$|\b(\d{1,2})\. ?évad$|\bévad (\d{1,2})$", RegexOptions.IgnoreCase)] private static partial Regex ASeason();
    [GeneratedRegex(@"\(?\b((?:18[7-9]|19\d|20[0-4])\d)\b\)?")] private static partial Regex AYear();
}
