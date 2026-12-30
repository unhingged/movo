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

    /// <summary>A name taken apart once, because thousands are compared with every search.</summary>
    public sealed class Name
    {
        public string Text { get; }
        internal string[] All { get; }
        internal string[] Main { get; }
        /// <summary>The same words as they are written, so "four" and not "4". That is how TMDB has to be asked.</summary>
        internal string[] Plain { get; }
        internal string[] Sounds { get; }
        internal string Joined { get; }
        /// <summary>All of it, with the small words and the spaces.</summary>
        internal string Written { get; }
        internal int Letters { get; }

        public Name(string text)
        {
            Text = text;
            var words = Titles.Fold(text).Split(' ', StringSplitOptions.RemoveEmptyEntries);
            Plain = words.Where(w => !Small.Contains(w)).ToArray() is { Length: > 0 } some ? some : words;
            (All, Main) = ([.. words.Select(Plainly)], [.. Plain.Select(Plainly)]);
            Sounds = [.. Main.Select(Sound)];
            Joined = string.Concat(Main);
            Written = string.Join(' ', words);
            Letters = Joined.Length;
        }

        static string Plainly(string word) => Numbers.GetValueOrDefault(word, word);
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
        if (typed.All.Length == 0 || name.All.Length == 0) return 0;
        if (typed.All.SequenceEqual(name.All)) return 1;
        if (typed.Joined == name.Joined) return .98;
        Span<bool> used = stackalloc bool[name.Main.Length];
        double all = 0, got = 0, covered = 0;
        int last = -1, turned = 0;
        for (var i = 0; i < typed.Main.Length; i++)
        {
            var (best, at) = (0.0, -1);
            for (var j = 0; j < name.Main.Length; j++)
                if (!used[j] && One(typed.Main[i], typed.Sounds[i], name.Main[j], name.Sounds[j]) is var s && s > best) (best, at) = (s, j);
            slip |= at < 0 || !name.Main[at].StartsWith(typed.Main[i], StringComparison.Ordinal);
            // A short word that fits nothing says little: "lord teh rings". A number says a lot: "Paddington 2"
            var much = typed.Main[i].Any(char.IsDigit) ? Math.Max(4, typed.Main[i].Length) : typed.Main[i].Length * (at < 0 && typed.Main[i].Length < 4 ? .4 : 1);
            (all, got) = (all + much, got + best * much);
            if (at < 0) continue;
            used[at] = true;
            covered += name.Main[at].Length;
            if (at < last) turned = 1;
            last = at;
        }

        var like = got / all * (.72 + .26 * covered / name.Letters) - .02 * turned;
        // "spiderman" and "Spider-Man", "walle" and "WALL·E"
        var (p, q) = (typed.Joined, name.Joined);
        if (p.Length < 4 || name.Main.Length == 1 && typed.Main.Length == 1) return like;
        var whole = q.StartsWith(p, StringComparison.Ordinal) ? .8 + .15 * p.Length / q.Length : p.Where(char.IsDigit).SequenceEqual(q.Where(char.IsDigit)) && Far(p, q, Slips(p)) is > 0 and var d ? .97 - 1.1 * d / Math.Max(p.Length, q.Length) : 0;
        if (whole <= like) return like;
        slip = !q.StartsWith(p, StringComparison.Ordinal);
        return whole;
    }

    /// <summary>What was typed, spelled as in this name. The whole name when it was typed as one word.</summary>
    public static string Spelled(Name typed, string name) => typed.Main.Select(w => Closest(w, [new Name(name)])).OfType<string>().ToList() is { Count: > 0 } right ? string.Join(' ', right) : name;

    /// <summary>The word in these names that was most likely meant, or null when none is close.</summary>
    public static string? Closest(string word, IEnumerable<Name> names)
    {
        var (sound, best, by) = (Sound(word), .7, (string?)null);
        foreach (var n in names)
            for (var i = 0; i < n.Main.Length; i++)
            {
                if (n.Main[i] == word) return n.Plain[i];
                if (n.Main[i].Length + 3 > word.Length && One(word, sound, n.Main[i], n.Sounds[i]) is var s && s > best) (best, by) = (s, n.Plain[i]);
            }

        return by;
    }

    static double One(string p, string soundsP, string q, string soundsQ)
    {
        if (p == q) return 1;
        if (q.StartsWith(p, StringComparison.Ordinal)) return .9 + .09 * p.Length / q.Length;
        // One digit more or less is another film
        if (p.Length < 4 || q.Length < 3 || p.Any(char.IsDigit) || q.Any(char.IsDigit)) return 0;
        if (soundsP == soundsQ) return .93;
        var (slips, other) = (Slips(p), p[0] == q[0] ? 0 : .06);
        if (Far(soundsP, soundsQ, slips) is > 0 and var d) return 1 - 1.2 * d / Math.Max(p.Length, q.Length) - other;
        // Still typing, and already one letter wrong
        return soundsP.Length > 4 && soundsQ.Length > soundsP.Length && Far(soundsP, soundsQ[..soundsP.Length], slips) is > 0 and var e ? .88 - 1.2 * e / p.Length - other : 0;
    }

    static int Slips(string word) => word.Length < 4 ? 0 : word.Length < 8 ? 1 : word.Length < 13 ? 2 : 3;

    /// <summary>How many letters are wrong, missing, too many or swapped. -1 when that is more than this.</summary>
    static int Far(string p, string q, int most)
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
    public bool Begins(IReadOnlyList<Near.Name> names) => words.Written.Length > 0 && names.Any(n => n.Written.StartsWith(words.Written, StringComparison.Ordinal));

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
