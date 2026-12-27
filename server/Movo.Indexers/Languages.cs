using System.Text.RegularExpressions;

namespace Movo.Indexers;

/// <summary>The languages movo knows: the English name, its code in the catalogue, and how release names write it.</summary>
static class Languages
{
    const string Table = """
        English|en|english|eng
        Hungarian|hu|hungarian|magyar|hun
        German|de|german|deutsch|ger|deu
        French|fr|truefrench|french|vff|vfq|vfi|vf2|vof|fre|fra
        Spanish|es|spanish|castellano|latino|espanol|spa|esp
        Italian|it|italian|ita
        Portuguese|pt|portuguese|brazilian|dublado|pt-br|por
        Polish|pl|polish|pldub|lektor|pol|pl
        Czech|cs|czech|cze|ces|cz
        Slovak|sk|slovak|slo|sk
        Romanian|ro|romanian|rum
        Dutch|nl|dutch|flemish|dut|nld
        Danish|da|danish|dan
        Swedish|sv|swedish|swe
        Norwegian|no,nb,nn|norwegian|nor
        Finnish|fi|finnish|fin
        Russian|ru|russian|rus
        Ukrainian|uk|ukrainian|ukr
        Turkish|tr|turkish|tur
        Greek|el|greek|gre
        Hebrew|he|hebrew|heb
        Arabic|ar|arabic|ara
        Hindi|hi|hindi|hin
        Tamil|ta|tamil|tam
        Telugu|te|telugu|tel
        Japanese|ja|japanese|jpn|jap
        Korean|ko|korean|kor
        Chinese|zh,cn|chinese|mandarin|cantonese|chi
        Thai|th|thai
        Vietnamese|vi|vietnamese|vie
        Serbian|sr|serbian|srb
        Croatian|hr|croatian|hrv
        Bulgarian|bg|bulgarian|bul
        """;

    static readonly string[][] Rows = [.. Table.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(l => l.Split('|'))];
    static readonly Dictionary<string, string> Codes = Rows.SelectMany(r => r[1].Split(',').Select(c => (c, r[0]))).ToDictionary(x => x.c, x => x.Item2);
    static readonly Dictionary<string, string> Tags = Rows.SelectMany(r => r[2..].Select(t => (t, r[0]))).ToDictionary(x => x.t, x => x.Item2, StringComparer.OrdinalIgnoreCase);

    public static readonly IReadOnlyList<string> All = [.. Rows.Select(r => r[0])];

    /// <summary>For a pattern: every way a release name writes a language, the longest first.</summary>
    public static readonly string Any = string.Join('|', Tags.Keys.OrderByDescending(t => t.Length).Select(Regex.Escape));

    /// <summary>"hu" gives Hungarian. Null for a language movo has no name for.</summary>
    public static string? OfCode(string? code) => code is not null && Codes.TryGetValue(code.ToLowerInvariant(), out var name) ? name : null;

    public static string OfTag(string tag) => Tags[tag];

    /// <summary>
    /// Every language in what an indexer says: "English - Hungarian", "hun, eng", "hu-HU" or "Magyar (5.1)". A word movo doesn't know is left out. Two letters count only where nothing longer
    /// is written, because "HI" next to a name means hearing impaired.
    /// </summary>
    public static IReadOnlyList<string> In(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return [];
        var words = Regex.Split(Regex.Replace(text.Length > 500 ? text[..500] : text, @"\([^)]*\)|\[[^\]]*\]", " "), @"[^\p{L}]+").Where(w => w.Length > 1).ToList();
        var codes = words.All(w => w.Length < 4);
        return [.. words.Where(w => codes || w.Length > 2).Select(Of).OfType<string>().Distinct()];
    }

    /// <summary>What a site calls a language: its name, its code, or the short form of release names.</summary>
    public static string? Of(string text) => All.FirstOrDefault(a => a.Equals(text.Trim(), StringComparison.OrdinalIgnoreCase)) ?? OfCode(text.Trim()) ?? Tags.GetValueOrDefault(text.Trim());
}
