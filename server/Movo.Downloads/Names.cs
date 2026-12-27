using System.Globalization;
using System.Text;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>The names files get in the library, the way Jellyfin reads them. The same name is safe on Linux, Windows and a Mac.</summary>
public static class Names
{
    static readonly HashSet<string> Taken = new(["CON", "PRN", "AUX", "NUL", .. Enumerable.Range(0, 10).SelectMany(n => new[] { $"COM{n}", $"LPT{n}" })], StringComparer.OrdinalIgnoreCase);

    /// <summary>One part of a path: no signs a system keeps for itself, no dot or space at either end, and short enough for every disk.</summary>
    public static string Safe(string name, int most = 180)
    {
        var text = new StringBuilder();
        foreach (var c in name.Normalize(NormalizationForm.FormC))
            if (c is '/' or '\\' or '|') text.Append('-');
            else if (c is not (':' or '*' or '?' or '"' or '<' or '>') && !char.IsControl(c) && char.GetUnicodeCategory(c) is not UnicodeCategory.Format) text.Append(c);
        // Disks count bytes, and a Korean letter has three
        while (Encoding.UTF8.GetByteCount(text.ToString()) > most) text.Length -= char.IsLowSurrogate(text[^1]) ? 2 : 1;
        var safe = string.Join(' ', text.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries)).Trim('.', ' ');
        return safe.Length == 0 ? "Untitled" : Taken.Contains(safe.Split('.')[0]) ? $"{safe}_" : safe;
    }

    public static string Folder(TitleInfo title) => title.Year is { } year ? $"{Safe(title.Name, 160)} ({year})" : Safe(title.Name, 160);

    /// <summary>For a second title with the same name and year. Jellyfin then knows which is which.</summary>
    public static string FolderWithNumber(TitleInfo title) => $"{Folder(title)} [tmdbid-{title.Id[2..]}]";

    public static string Season(int number) => $"Season {number:00}";

    /// <summary>S01E01, S01E01-E03 for a run, S01E01E05 for episodes that don't follow each other.</summary>
    public static string Code(IReadOnlyList<EpisodeRef> episodes)
    {
        var all = episodes.OrderBy(e => e.Season).ThenBy(e => e.Number).ToArray();
        var run = all.Length > 1 && all[^1].Number - all[0].Number == all.Length - 1 && all.All(e => e.Season == all[0].Season);
        return $"S{all[0].Season:00}" + (run ? $"E{all[0].Number:00}-E{all[^1].Number:00}" : string.Concat(all.Select(e => $"E{e.Number:00}")));
    }

    public static string Quality(ReleaseFacts facts) => string.Join(' ', new[] { facts.Resolution is { } p ? $"{p}p" : null, facts.Hdr || facts.DolbyVision ? "HDR" : null, facts.Source is { } s && s != "WEB-DL" ? Safe(s) : null }.OfType<string>()) is { Length: > 0 } says ? says : "Other copy";

    /// <summary>"Hungarian.forced.srt" next to a film becomes ".hu.forced.srt" behind the film's own name.</summary>
    public static string SubtitleEnding(string fileName)
    {
        var stem = Path.GetFileNameWithoutExtension(fileName);
        var words = stem.Split(' ', '.', '_', '-', '[', ']', '(', ')').Where(w => w.Length > 0).ToArray();
        // The last words of a name say what the subtitles are; a title may have the word Danish in it
        var language = words.Reverse().Take(4).Select(w => w.Equals("magyar", StringComparison.OrdinalIgnoreCase) ? "Hungarian" : w.Length > 3 || w.All(char.IsLower) || w.All(char.IsUpper) ? Languages.OfWord(w) : null).FirstOrDefault(l => l is not null);
        bool Says(params string[] any) => words.TakeLast(4).Any(w => any.Contains(w, StringComparer.OrdinalIgnoreCase));
        return (language is null ? "" : $".{Languages.Code(language)}") + (Says("forced") ? ".forced" : "") + (Says("sdh", "cc", "hi") && language is not null && !(Says("hi") && language == "Hindi") ? ".sdh" : "") + Path.GetExtension(fileName).ToLowerInvariant();
    }

    /// <summary>Lower case, no accents, only letters and numbers, so that "Dune: Part One" and "dune.part.one" are the same.</summary>
    public static string Plain(string text)
    {
        var plain = new StringBuilder();
        foreach (var c in text.Replace("&", " and ").Normalize(NormalizationForm.FormD))
            if (char.IsLetterOrDigit(c)) plain.Append(char.ToLowerInvariant(c));
        return plain.ToString();
    }

    static string Bare(string text) => Plain(string.Join(' ', text.Split(' ', '.', '_').Where((w, i) => i > 0 || !(w.Equals("the", StringComparison.OrdinalIgnoreCase) || w.Equals("a", StringComparison.OrdinalIgnoreCase)))));

    public static bool Fits(string name, TitleInfo title) => ((string[])[title.Name, title.OriginalName, .. title.OtherNames]).Any(n => Plain(n).Length > 0 && (Plain(n) == Plain(name) || Bare(n) == Bare(name)));
}
