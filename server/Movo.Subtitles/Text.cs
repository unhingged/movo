using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Movo.Subtitles;

/// <summary>One thing that is said, in seconds from the start.</summary>
public sealed record Said(double At, double End, string Text);

/// <summary>Fixed counts the letters that were put right, Lost those nobody can read any more.</summary>
sealed record SubtitleText(IReadOnlyList<Said> Lines, int Fixed, int Lost);

/// <summary>
/// Reads .srt, .vtt and .ass, and writes .srt. Everything that comes in is from a stranger: it is read line by line, there is a limit for everything, and of its markup only slanted, bold and
/// underlined words and the place on the screen stay. Jellyfin shows subtitles in a web page, so nothing else that looks like a tag may be in them.
/// </summary>
static partial class Text
{
    public const int Largest = 5 << 20, MostLines = 10_000;
    const int LongestLine = 300, MostRows = 8;
    const double Longest = 12 * 3600;

    [GeneratedRegex(@"^\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})", RegexOptions.CultureInvariant)] private static partial Regex Times();
    [GeneratedRegex(@"^(\d{1,2}):(\d{1,2}):(\d{1,2})[.:](\d{1,3})$", RegexOptions.CultureInvariant)] private static partial Regex AssTime();
    [GeneratedRegex("<(/?)([ibu])>|<[^<>]{0,200}>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)] private static partial Regex Tag();
    [GeneratedRegex(@"\{(\\an[1-9])[^{}]{0,200}\}|\{[^{}]{0,200}\}", RegexOptions.CultureInvariant)] private static partial Regex Brace();

    static Problem Kind => new("kind", "This isn't a subtitle file.");

    public static SubtitleText Read(byte[] bytes, Tongue? tongue)
    {
        if (bytes.Length == 0) throw new Problem("empty", "This file is empty.");
        if (bytes.Length > Largest) throw new Problem("large", "This file is too large for subtitles.");
        // A film, a picture or a packed file has zeros in it. Text in two bytes for each letter says so at its start
        if (bytes is not [0xFF, 0xFE, ..] and not [0xFE, 0xFF, ..] && bytes.AsSpan().Contains((byte)0)) throw Kind;
        var (text, put, lost) = Alphabet.Repair(Alphabet.Read(bytes, tongue), tongue);
        var rows = text.ReplaceLineEndings("\n").Split('\n');
        var said = rows.Any(r => r.StartsWith("Dialogue:", StringComparison.Ordinal)) ? Ass(rows) : Srt(rows);
        if (said.Count == 0) throw Kind;
        return new([.. said.OrderBy(s => s.At)], put, lost);
    }

    static List<Said> Srt(string[] rows)
    {
        var said = new List<Said>();
        (double At, double End)? now = null;
        var words = new List<string>();
        foreach (var row in rows)
            if (row.Length < 100 && Times().Match(row) is { Success: true } m)
            {
                // The line above the times is only the number of what comes
                while (words.Count > 0 && words[^1].Trim().Length == 0) words.RemoveAt(words.Count - 1);
                if (words.Count > 0 && words[^1].Trim().All(char.IsAsciiDigit)) words.RemoveAt(words.Count - 1);
                Put();
                now = (Seconds(m, 1), Seconds(m, 5));
            }
            else if (now is not null && words.Count < 100) words.Add(row);
        Put();
        return said;

        void Put()
        {
            if (now is { } t) Add(said, t.At, t.End, words);
            words.Clear();
        }
    }

    static double Seconds(System.Text.RegularExpressions.Match m, int first)
    {
        double N(int i) => m.Groups[i] is { Success: true } g ? int.Parse(g.ValueSpan, CultureInfo.InvariantCulture) : 0;
        return N(first) * 3600 + N(first + 1) * 60 + N(first + 2) + N(first + 3) / Math.Pow(10, m.Groups[first + 3].Length);
    }

    static List<Said> Ass(string[] rows)
    {
        var said = new List<Said>();
        foreach (var row in rows)
        {
            if (!row.StartsWith("Dialogue:", StringComparison.Ordinal) || row.Length > 4000 || row[9..].Split(',', 10) is not { Length: 10 } parts) continue;
            if (AssTime().Match(parts[1].Trim()) is not { Success: true } from || AssTime().Match(parts[2].Trim()) is not { Success: true } to) continue;
            Add(said, Seconds(from, 1), Seconds(to, 1), Plain(parts[9]).Split('\n'));
        }

        return said;
    }

    /// <summary>What .ass writes for a new line and a space.</summary>
    public static string Plain(string ass) => ass.Replace("\\N", "\n").Replace("\\n", "\n").Replace("\\h", " ");

    static void Add(List<Said> said, double at, double end, IEnumerable<string> words)
    {
        if (at > Longest || Clean(words) is not { Length: > 0 } text) return;
        if (said.Count >= MostLines) throw new Problem("large", "This file has more lines than any film.");
        said.Add(new(at, end > at ? Math.Min(end, at + 30) : at + 2, text));
    }

    /// <summary>What may stand on a screen. The same for a line from a file and from inside a film.</summary>
    public static string Clean(IEnumerable<string> words)
    {
        var rows = new List<string>();
        foreach (var word in words)
        {
            var row = new string([.. (word.Length > 2000 ? word[..2000] : word).Where(c => !char.IsControl(c) && c is not ('\u202a' or '\u202d' or '\u202e' or '\ufeff' or '\u2028' or '\u2029' or >= '\u2066' and <= '\u2069'))]);
            row = Brace().Replace(row, m => m.Groups[1] is { Success: true } place && rows.Count == 0 && m.Index == 0 ? $"{{{place.Value}}}" : "");
            // What is left of < and > afterwards was no tag, and becomes a sign that never can be one
            row = Tag().Replace(row, m => m.Groups[2].Success ? $"\u0001{m.Groups[1].Value}{m.Groups[2].Value.ToLowerInvariant()}\u0002" : "").Replace('<', '\u2039').Replace('>', '\u203a').Replace('\u0001', '<').Replace('\u0002', '>').Trim();
            if (row.Length > LongestLine) row = row[..(char.IsHighSurrogate(row[LongestLine - 1]) ? LongestLine - 1 : LongestLine)];
            if (row.Length > 0 && rows.Count < MostRows) rows.Add(row);
        }

        return Bare(rows).Length == 0 ? "" : string.Join('\n', rows);
    }

    [GeneratedRegex(@"</?[ibu]>|\{\\an[1-9]\}", RegexOptions.CultureInvariant)] private static partial Regex Ours();

    /// <summary>For a page of movo: the words alone.</summary>
    public static string Bare(string text) => Ours().Replace(text, "").Trim();
    static string Bare(IEnumerable<string> rows) => Bare(string.Join('\n', rows));

    public static byte[] Write(IEnumerable<Said> lines)
    {
        var (srt, n) = (new StringBuilder(), 0);
        foreach (var l in lines)
            srt.Append(CultureInfo.InvariantCulture, $"{++n}\r\n{Time(l.At)} --> {Time(l.End)}\r\n{l.Text.Replace("\n", "\r\n")}\r\n\r\n");
        return Encoding.UTF8.GetBytes(srt.ToString());
    }

    static string Time(double seconds) => TimeSpan.FromMilliseconds(Math.Round(Math.Max(0, seconds) * 1000)) is var t ? $"{(int)t.TotalHours:00}:{t.Minutes:00}:{t.Seconds:00},{t.Milliseconds:000}" : "";
}
