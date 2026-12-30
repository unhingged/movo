using System.Globalization;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>What a title could be called, from one name on the disk.</summary>
public sealed record Called(string Name, int? Year);

/// <summary>Which episodes a file holds. Season is null when the name counts through all seasons, as anime often does. Day is for shows that are named by their date.</summary>
public sealed record Holds(int? Season, IReadOnlyList<int> Episodes, DateOnly? Day);

/// <summary>Reads the names people and programs give to files and folders. What a release name says about quality and language comes from <see cref="IReleases.Read"/>.</summary>
public static partial class Names
{
    const RegexOptions Any = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;

    // S01E02, s1.e2, S01E02E03, S01E02-E05, S01E02-05
    [GeneratedRegex(@"(?<![a-z0-9])s(?<s>\d{1,4})[ ._-]{0,3}e(?<e>\d{1,4})(?<more>(?:[ ._+&-]{0,2}(?:s\d{1,4})?e\d{1,4}|-\d{2,4}(?![\dpix]))*)", Any)] private static partial Regex Coded();
    // 1x02, 1x02-03, 1x02-1x03
    [GeneratedRegex(@"(?<!\d)(?<s>\d{1,2})x(?<e>\d{2,3})(?!\d)(?<more>(?:-(?:\d{1,2}x)?\d{2,3}(?!\d))*)", Any)] private static partial Regex Crossed();
    [GeneratedRegex(@"(?<!\d)(?<y>(?:19|20)\d\d)[ ._-](?<m>0[1-9]|1[0-2])[ ._-](?<d>0[1-9]|[12]\d|3[01])(?!\d)", Any)] private static partial Regex Dated();
    [GeneratedRegex(@"(?<![a-z])(?:episode|episodio|folge|epizód|ep|e)[ ._-]?(?<e>\d{1,4})(?!\d)|(?<!\d)(?<e>\d{1,4})\. ?(?:rész|epizód)", Any)] private static partial Regex Spelled();
    [GeneratedRegex(@"^(?<e>\d{1,4})(?:-(?<to>\d{1,4}))?(?=[ ._-]|$)", Any)] private static partial Regex Leading();
    [GeneratedRegex(@"[ ._]-[ ._](?<e>\d{1,4})(?:-(?<to>\d{1,4}))?(?:v\d)?(?=[ ._\[(]|$)", Any)] private static partial Regex Counted();
    [GeneratedRegex(@"(?:(?<![a-z])(?:season|series|staffel|saison|temporada|évad|evad)[ ._-]*|(?<![a-z0-9])s)(?<s>\d{1,4})(?![\da-z])|(?<!\d)(?<s>\d{1,3})\. ?(?:évad|evad|staffel)|^(?<special>specials?|különkiadás(?:ok)?)$", Any)] private static partial Regex InSeason();

    [GeneratedRegex(@"[\[{(](?<at>tmdb|imdb|tvdb)(?:id)?[-=: ]?(?<id>tt\d{6,10}|\d{1,9})[\]})]", Any)] private static partial Regex Numbered();
    [GeneratedRegex(@"[\[(](?<y>(?:18|19|20)\d\d)[\])]")] private static partial Regex YearInBrackets();
    [GeneratedRegex(@"(?<!\d)(?<y>(?:19|20)\d\d)(?![\dpi])")] private static partial Regex PlainYear();
    // 2015 - Paper Lions, (2015) Paper Lions
    [GeneratedRegex(@"^(?:[\[(](?<y>(?:18|19|20)\d\d)[\])][ ._-]*|(?<y>(?:19|20)\d\d) - )(?=[^\s._-])")] private static partial Regex YearFirst();
    [GeneratedRegex(@"(?<![a-z0-9])(?:2160p|1080[pi]|720p|576p|480p|4k|uhd|blu-?ray|b[dr]-?rip|web-?dl|web-?rip|hdtv|dvd-?(?:rip|r|scr)|remux|x26[45]|h[ .]?26[45]|hevc|avc|xvid|divx|cd\d|disc ?\d)(?![a-z0-9])", Any)] private static partial Regex Technical();
    [GeneratedRegex(@"^\s*\[[^\]]*\]\s*")] private static partial Regex Team();

    [GeneratedRegex(@"^(?:extras?|featurettes?|behind the scenes|deleted scenes|interviews?|scenes|shorts|trailers?|samples?|subs?|subtitles|bonus|other|proof|screens|screenshots|feliratok?|extrák)$", Any)] private static partial Regex ExtraFolder();
    [GeneratedRegex(@"(?:-(?:trailer|sample|behindthescenes|deleted|featurette|interview|scene|short|other)|(?:^|[ ._-])(?:sample|trailer))$|^sample[ ._-]", Any)] private static partial Regex ExtraFile();
    // The.Quiet.Harbor.2021.Trailer.1080p. Before the year such a word can belong to the title: Trailer Park Boys
    [GeneratedRegex(@"(?<!\d)(?:19|20)\d\d(?!\d).*[ ._-](?:sample|trailer|teaser|featurette)(?=[ ._-]|$)", Any)] private static partial Regex ExtraAfterYear();

    /// <summary>Folders in a title's own folder that hold no film or episode. A title may itself be called Extras, so its own folder doesn't count.</summary>
    public static bool IsExtraFolder(string name) => ExtraFolder().IsMatch(name);

    /// <summary>A sample is small. A film can have the word in its name.</summary>
    public static bool IsExtra(string stem, long size) => size < 400_000_000 && (ExtraFile().IsMatch(stem) || ExtraAfterYear().IsMatch(stem));

    /// <summary>
    /// Folders that tools make for themselves and fill with thousands of small files. movo doesn't go in. Only names nobody gives a film are here:
    /// "build", "target" or "vendor" can be a title, so what lies in those is judged file by file.
    /// </summary>
    public static readonly IReadOnlyList<string> ToolFolders = ["node_modules", "bower_components", "site-packages", "__pycache__"];

    public static bool IsToolFolder(string name) => ToolFolders.Contains(name, StringComparer.OrdinalIgnoreCase);

    /// <summary>The number TMDB, IMDb or TheTVDB gives a title, when somebody wrote it into a name: "Dune (2021) {tmdb-438631}".</summary>
    public static (string At, string Number)? Number(string path) => Numbered().Match(path) is { Success: true } m ? (m.Groups["at"].Value.ToLowerInvariant(), m.Groups["id"].Value.ToLowerInvariant()) : null;

    /// <summary>What one name says the title is called. Null when it only says something like "Season 2".</summary>
    public static Called? Title(string raw, TitleKind kind, Func<string, ReleaseFacts> read, int thisYear)
    {
        var name = Numbered().Replace(raw, " ").Trim();
        if (YearFirst().Match(name) is { Success: true } first) return Title(name[first.Length..], kind, read, thisYear) is { } rest ? rest with { Year = rest.Year ?? Int(first.Groups["y"]) } : null;

        // In a plain name such as "Final Cut" every word belongs to the title. Only a release name has words that don't
        if (read(name) is { Title.Length: > 0 } facts && facts is not { Year: null, Resolution: null, Source: null, Codec: null, Aired: null, Seasons.Count: 0, Episodes.Count: 0 }) return new(facts.Title, facts.Year);

        name = Team().Replace(name, "");
        // "Mr. Robot" keeps its dot, "Mr.Robot.S01" doesn't
        if (!name.Contains(' ')) name = name.Replace('.', ' ').Replace('_', ' ');
        // "Open Season 2" is a film, so only a series is cut off at its season
        Regex[] ends = kind is TitleKind.Movie ? [Technical()] : [Technical(), Coded(), Crossed(), Dated(), InSeason(), Counted()];
        var end = ends.Select(e => e.Match(name)).Where(m => m.Success).Select(m => m.Index).DefaultIfEmpty(name.Length).Min();
        int? year = null;
        if (YearInBrackets().Match(name) is { Success: true } b) (year, end) = (Int(b.Groups["y"]), Math.Min(end, b.Index));
        // The last year in the name is the one that says when: 2012 2009, Blade Runner 2049 2017
        else if (PlainYear().Matches(name).LastOrDefault(m => m.Index > 0 && m.Index < end && Int(m.Groups["y"]) <= thisYear + 1) is { } p) (year, end) = (Int(p.Groups["y"]), p.Index);
        name = name[..end].Trim(' ', '-', '.', '_', '(', '[', ',');
        return name.Length > 0 ? new(name, year) : null;
    }

    /// <summary>The season a folder is for. Specials are season 0.</summary>
    public static int? Season(string folder)
    {
        var m = InSeason().Match(folder);
        return !m.Success ? null : m.Groups["special"].Success ? 0 : Int(m.Groups["s"]);
    }

    /// <summary>A folder that is only a season, so its name says nothing about the title.</summary>
    public static bool IsOnlySeason(string folder) => InSeason().Match(folder) is { Success: true } m && !folder.Remove(m.Index, m.Length).Any(char.IsLetter);

    /// <summary>The episodes in a file, or null when its name has none.</summary>
    public static Holds? Episodes(string stem, IReadOnlyList<string> folders, Func<string, ReleaseFacts> read)
    {
        var name = Team().Replace(Numbered().Replace(stem, " ").Trim(), "");
        foreach (var way in new[] { Coded(), Crossed() })
            if (way.Match(name) is { Success: true } m) return new(Int(m.Groups["s"]), Run(Int(m.Groups["e"]), m.Groups["more"].Value), null);

        var season = folders.Reverse().Select(Season).FirstOrDefault(s => s is not null) ?? Season(name);
        if (Dated().Match(name) is { Success: true } d && DateOnly.TryParse($"{d.Groups["y"]}-{d.Groups["m"]}-{d.Groups["d"]}", CultureInfo.InvariantCulture, out var day)) return new(season, [], day);
        if (Spelled().Match(name) is { Success: true } spelled) return new(season, [Int(spelled.Groups["e"])], null);
        var facts = read(name);
        if (facts.Episodes.Count > 0) return new(facts.Seasons.Count > 0 ? facts.Seasons[0] : season, facts.Episodes, null);
        if (facts.Aired is not null) return new(season, [], facts.Aired);

        var number = Leading().Match(name) is { Success: true } l && !(l.Length == 4 && PlainYear().IsMatch(l.Value)) ? l : Counted().Match(name);
        if (!number.Success) return null;
        var (from, to) = (Int(number.Groups["e"]), number.Groups["to"].Success ? Int(number.Groups["to"]) : 0);
        // 304 in the folder of season 3 is episode 4
        if (season is > 0 and var s && from / 100 == s && from % 100 > 0) (from, to) = (from % 100, to / 100 == s ? to % 100 : to);
        return new(season, to > from && to - from < 60 ? [.. Enumerable.Range(from, to - from + 1)] : [from], null);
    }

    /// <summary>What comes after the first number. "-E05" goes up to it, "E03" is one more.</summary>
    static IReadOnlyList<int> Run(int first, string more)
    {
        var all = new List<int> { first };
        foreach (Match m in MoreNumbers().Matches(more))
        {
            var next = Int(m.Groups["n"]);
            if (m.Value.StartsWith('-') && next > all[^1] && next - all[^1] < 60) while (all[^1] < next) all.Add(all[^1] + 1);
            else if (!all.Contains(next)) all.Add(next);
        }

        return all;
    }

    [GeneratedRegex(@"[ ._+&-]{0,2}(?:s\d{1,4}|\d{1,2}(?=x))?[ex]?(?<n>\d{1,4})", Any)] private static partial Regex MoreNumbers();

    static int Int(Group g) => int.Parse(g.Value, NumberStyles.None, CultureInfo.InvariantCulture);

    static readonly Dictionary<string, string> Codes = new(StringComparer.OrdinalIgnoreCase)
    {
        ["en"] = "English", ["eng"] = "English", ["english"] = "English", ["hu"] = "Hungarian", ["hun"] = "Hungarian", ["hungarian"] = "Hungarian", ["magyar"] = "Hungarian", ["de"] = "German", ["ger"] = "German", ["deu"] = "German", ["german"] = "German",
        ["fr"] = "French", ["fre"] = "French", ["fra"] = "French", ["french"] = "French", ["es"] = "Spanish", ["spa"] = "Spanish", ["spanish"] = "Spanish", ["it"] = "Italian", ["ita"] = "Italian", ["italian"] = "Italian", ["ja"] = "Japanese", ["jpn"] = "Japanese",
        ["japanese"] = "Japanese", ["ko"] = "Korean", ["kor"] = "Korean", ["korean"] = "Korean", ["pl"] = "Polish", ["pol"] = "Polish", ["ro"] = "Romanian", ["rum"] = "Romanian", ["ron"] = "Romanian", ["sk"] = "Slovak", ["slo"] = "Slovak", ["cs"] = "Czech",
        ["cze"] = "Czech", ["pt"] = "Portuguese", ["por"] = "Portuguese", ["nl"] = "Dutch", ["dut"] = "Dutch", ["sv"] = "Swedish", ["swe"] = "Swedish", ["ru"] = "Russian", ["rus"] = "Russian", ["uk"] = "Ukrainian", ["ukr"] = "Ukrainian",
        ["zh"] = "Chinese", ["chi"] = "Chinese", ["hr"] = "Croatian", ["hrv"] = "Croatian", ["sr"] = "Serbian", ["srp"] = "Serbian", ["da"] = "Danish", ["dan"] = "Danish", ["fi"] = "Finnish", ["fin"] = "Finnish", ["no"] = "Norwegian", ["nor"] = "Norwegian", ["tr"] = "Turkish", ["tur"] = "Turkish",
        ["el"] = "Greek", ["gre"] = "Greek", ["ell"] = "Greek", ["he"] = "Hebrew", ["heb"] = "Hebrew", ["ar"] = "Arabic", ["ara"] = "Arabic", ["hi"] = "Hindi", ["hin"] = "Hindi", ["ta"] = "Tamil", ["tam"] = "Tamil", ["te"] = "Telugu", ["tel"] = "Telugu",
        ["th"] = "Thai", ["tha"] = "Thai", ["vi"] = "Vietnamese", ["vie"] = "Vietnamese", ["bg"] = "Bulgarian", ["bul"] = "Bulgarian", ["sl"] = "Slovenian", ["slv"] = "Slovenian",
    };

    static readonly HashSet<string> BesideKinds = new(StringComparer.OrdinalIgnoreCase) { ".srt", ".ass", ".ssa", ".sub", ".idx", ".vtt", ".sup", ".nfo" };

    /// <summary>A small file that belongs to one video only: Dune.srt and Dune.hu.forced.srt belong to Dune.mkv, Dune.Part.Two.srt doesn't.</summary>
    public static bool IsBeside(string file, string stem) =>
        BesideKinds.Contains(Path.GetExtension(file)) && Path.GetFileNameWithoutExtension(file) is var name && name.StartsWith(stem, StringComparison.Ordinal)
        && name[stem.Length..].Split('.', '-', '_').All(w => w.Length == 0 || Codes.ContainsKey(w) || w.ToLowerInvariant() is "forced" or "sdh" or "cc" or "default");

    /// <summary>The languages of the subtitle files next to a video, as far as their names say.</summary>
    public static IReadOnlyList<string> Languages(IEnumerable<string> endings) => [.. endings.SelectMany(e => e.Split(' ', '.', '_', '-', '[', ']', '(', ')')).Select(w => Codes.GetValueOrDefault(w)).OfType<string>().Distinct().Order(StringComparer.Ordinal)];
}
