using System.Text;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// Reads what the name of a release or a file says. A name has two halves: the title, and the tags. Words such as Web, French or Real can be in both,
/// so they only count as tags where the tags are: after the year of a movie, and next to a tag nobody would put in a title.
/// </summary>
static partial class ReleaseName
{
    /// <summary>Whole: it says it holds the whole series, without saying how many seasons that is.</summary>
    public readonly record struct Reading(ReleaseFacts Facts, bool Whole);

    const string Cinema = "HD ?CAM(?:Rip)?|HQ ?CAM|CAM(?:Rip)?|HD ?TS|TELE ?SYNC|TS|HD ?TC|TELE ?CINE|TC|P(?:re)?DVD(?:Rip)?";
    const string Shops = "AMZN|NF|DSNP|HMAX|MAX|ATVP|HULU|PCOK|PMTP|STAN|SHO|iP|iT|CR|MA|RED|SKST|VDL";
    const string Extras = "PROPER|REPACK\\d?|RERIP|REAL|INTERNAL|iNT|EXTENDED|UNCUT|UNRATED|UNCENSORED|DIRECTOR'?S|THEATRICAL|CUT|EDITION|REMASTERED|RESTORED|COMPLETE|LIMITED|FESTIVAL|IMAX|CRITERION|OPEN|MATTE|HYBRID|READNFO|RETAIL|SUBBED|SUBS?|HUNSUBS?|ENGSUBS?|MULTISUBS?|DUBBED|DUB|DUAL(?:-?AUDIO)?|AUDIO|DL|ML|MULTI\\d?|NORDIC|HDR(?:10)?(?:\\+|P|Plus)?|DV|DoVi|HLG|SDR|WEB|DVD|UHD|4K|BD|TV|10bit|8bit|SCR|DVDSCR|R5|3D|H-?SBS|FS|WS";

    [GeneratedRegex(@"\.(?:mkv|mp4|m4v|avi|ts|m2ts|mov|wmv|mpe?g|iso|webm|nzb|torrent|srt|rar)$", RegexOptions.IgnoreCase)] private static partial Regex Extension();
    [GeneratedRegex(@"^\s*(?:\[\s*(?:www\.)?[\w-]+\.[a-z]{2,8}(?:\.[a-z]{2,3})?\s*\]|www\.[\w-]+\.[a-z]{2,8})[\s_-]*", RegexOptions.IgnoreCase)] private static partial Regex Advert();
    [GeneratedRegex(@"^\[(?<g>[^\]]{2,40})\][ _.]?")] private static partial Regex FirstGroup();
    [GeneratedRegex(@" ?- ?(?<g>[A-Za-z0-9][A-Za-z0-9@_&$!]{1,30})(?: ?[\[(][^\])]{1,30}[\])])*$")] private static partial Regex LastGroup();
    [GeneratedRegex(@"[\[( ](?<g>[A-Za-z][A-Za-z0-9.@_&-]{1,30})[\])]$")] private static partial Regex BoxedGroup();
    [GeneratedRegex(@"^(?:DL|RIP|RAY|HD|MA|HRA?|X|ES|\d+|[SE]\d+|\d{3,4}[pi]|\d+bit|HI10P?|END|FINAL)$", RegexOptions.IgnoreCase)] private static partial Regex NoGroup();
    [GeneratedRegex(@"[._\[\](){}\s,]+")] private static partial Regex Gaps();

    [GeneratedRegex(@"(?<![a-z0-9])(?:(?<p>4320|2160|1440|1080|720|576|540|480|360)[pi](?:\d\d)?|(?<w>\d{3,4}) ?x ?(?<h>\d{3,4}))(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Resolution();
    [GeneratedRegex(@"(?<![a-z0-9])(?:4K|UHD)(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Ultra();
    [GeneratedRegex(@"(?<![a-z0-9])(?:(?<a>[xh] ?265|HEVC)|(?<b>[xh] ?264|AVC)|(?<c>AV1)|(?<d>XviD|DivX)|(?<e>VC-?1)|(?<f>MPEG-?2)|(?<g>VP9))(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Codec();
    [GeneratedRegex(@"(?<![a-z0-9])(?:(?<remux>(?:BD|UHD|DVD)?-?Remux)|(?<disc>Blu-?Ray|BD-?Rip|BR-?Rip|BD(?:25|50|66|100)|HD-?DVD)|(?<rip>WEB-?Rip)|(?<web>WEB-?DL|WEB-?HD)|(?<tv>[HPSD]DTV(?:Rip)?|DVB(?:Rip)?|(?:HD|SAT|TV)Rip)|(?<dvd>DVD-?Rip|DVD-?R|DVD[59]|MDVDR)|(?<scr>(?:DVD|BD|WEB)-?SCR(?:eener)?|SCREENER)|(?<cam>HDCAM|CAMRip|HQCAM|HDTS|TELESYNC|HDTC|TELECINE))(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Source();
    [GeneratedRegex(@"(?<![a-z0-9])(?:(?<cam>" + Cinema + @")|(?<scr>SCR|R5)|(?<web>WEB)|(?<disc>BD)|(?<dvd>DVD)|(?<shop>" + Shops + @"))(?![a-z0-9'])", RegexOptions.IgnoreCase)] private static partial Regex WeakSource();
    [GeneratedRegex(@"(?<![a-z0-9])(?:(?<x>DTS[ :-]?X)|(?<ma>DTS[ -]?HD(?:[ -]?(?:MA|HRA?))?)|(?<th>True-?HD)|(?<dts>DTS(?:[ -]?ES)?)|(?<ddp>E-?AC-?3|DDPA?|DD\+|DDPlus)|(?<dd>AC-?3|DD)|(?<flac>FLAC)|(?<pcm>L?PCM)|(?<opus>Opus)|(?<aac>(?:HE-?)?AAC)|(?<mp3>MP3))(?:[ -]?(?<n>[1-9])[ .]?(?<l>[0-2])(?!\d))?(?![a-z])", RegexOptions.IgnoreCase)] private static partial Regex Audio();
    [GeneratedRegex(@"(?<![a-z0-9])(?<n>[2567])[ .](?<l>[01])(?![0-9])(?= ?(?:ch|Atmos| |$))", RegexOptions.IgnoreCase)] private static partial Regex Channels();
    [GeneratedRegex(@"(?<![a-z])Atmos(?![a-z])", RegexOptions.IgnoreCase)] private static partial Regex Atmos();
    [GeneratedRegex(@"(?<![a-z0-9])(?:HDR(?:10)?(?:\+|P(?:lus)?)?|HLG|PQ10)(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Hdr();
    [GeneratedRegex(@"(?<![a-z0-9])(?:DV|DoVi|Dolby ?Vision)(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Vision();
    [GeneratedRegex(@"(?<![a-z0-9])(?:PROPER|REPACK\d?|RERIP|REAL)(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Fixed();
    [GeneratedRegex(@"(?<![a-z0-9])(?:DUAL(?:[ -]?AUDIO)?|MULTI\d?|2AUDIO)(?![a-z0-9]| ?-?SUB)", RegexOptions.IgnoreCase)] private static partial Regex Several();

    [GeneratedRegex(@"(?<![a-z0-9])S(?<s>\d{1,2}|(?:19|20)\d\d)(?:(?: ?[-+&] ?| )S(?<t>\d{1,2})(?![\dE])|-(?<t>\d{1,2})(?![\dpix]))?(?<more>(?: S\d{1,2}(?![\dE]))*)(?<e>(?: ?[-+&]? ?EP? ?\d{1,4})+)?(?:(?<=\d) ?- ?(?:S\d{1,2})?E?(?<to>\d{1,4})(?![\dpix]| ?bit))?(?:v\d)?(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex SeasonTag();
    [GeneratedRegex(@"(?<![a-z0-9])(?<s>\d{1,2})x(?<e>\d{2,3})(?: ?- ?(?:\d{1,2}x)?(?<to>\d{2,3}))?(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Crossed();
    [GeneratedRegex(@"(?<![a-z0-9])(?:Seasons?|Series|Staffel|Saison) ?(?<s>\d{1,2})(?: ?(?:-|to|&|and) ?(?<t>\d{1,2})(?![\dpix]))?(?: ?-? ?(?:Episodes?|Ep|Folge) ?(?<e>\d{1,4})(?: ?(?:-|to|&|and) ?(?<to>\d{1,4}))?)?(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex SeasonWord();
    [GeneratedRegex(@"(?<![a-z0-9])(?<s>\d{1,2})(?: ?- ?(?<t>\d{1,2}))? ?-?[ée]vad(?:[ -]*(?<e>\d{1,3})(?: ?- ?(?<to>\d{1,3}))? ?-?r[ée]sz)?(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Evad();
    [GeneratedRegex(@"(?<![a-z0-9])(?:(?:E|(?:EP|Episodes?) ?)(?<e>\d{1,4})(?: ?- ?E?(?<to>\d{1,4}))?|(?<e>\d{1,3})(?: ?- ?(?<to>\d{1,3}))? ?-?r[ée]sz(?! .*(?:19|20)\d\d )|(?<e>\d{1,2}) ?of ?\d{1,2})(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex EpisodeOnly();
    [GeneratedRegex(@" - (?<e>\d{1,4})(?: ?- ?(?<to>\d{1,4}))?(?:v\d)?(?= |$)")] private static partial Regex AnimeEpisode();
    [GeneratedRegex(@"(?<!\d)(?<y>(?:19|20)\d\d)[ -](?<m>0[1-9]|1[0-2])[ -](?<d>0[1-9]|[12]\d|3[01])(?!\d)")] private static partial Regex Day();
    [GeneratedRegex(@"(?<![a-z\d-])(?<y>19\d\d|20\d\d)(?![\dpix])", RegexOptions.IgnoreCase)] private static partial Regex Year();
    [GeneratedRegex(@"(?<![a-z0-9])(?:Complete ?(?:TV ?)?Series|The ?Complete ?Collection|Teljes ?sorozat|Int[ée]grale|All ?Seasons)(?![a-z0-9])", RegexOptions.IgnoreCase)] private static partial Regex Everything();

    static readonly Regex Spoken = new($"(?<![a-z0-9])(?:{Languages.Any})(?![a-z0-9])", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex Written = new($@"(?<![a-z0-9])(?:(?:{Languages.Any})(?: ?[+&/] ?(?:{Languages.Any}))*[ -]?(?:sub(?:s|bed|titles?|titled)?|felirat\w*)|(?:subs?|felirat)[ :-]+(?:{Languages.Any})|VOSTFR|SUBFRENCH|PLSUBS?|NORDIC ?SUBS?|MULTI ?-?SUBS?)(?![a-z0-9])", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    static readonly Regex Tag = new($"^(?:{Extras}|{Cinema}|{Shops}|{Languages.Any})$", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    public static ReleaseFacts Read(string name) => ReadAll(name).Facts;

    public static Reading ReadAll(string name)
    {
        var raw = (name.Length > 400 ? name[..400] : name).Normalize(NormalizationForm.FormC).Trim();
        raw = Advert().Replace(Extension().Replace(raw, ""), "");
        string? group = null;
        var boxed = FirstGroup().Match(raw);
        if (boxed.Success && !Resolution().IsMatch(boxed.Value)) (group, raw) = (boxed.Groups["g"].Value.Trim(), raw[boxed.Length..]);
        var last = LastGroup().Match(raw);
        if (last.Success && !NoGroup().IsMatch(last.Groups["g"].Value) && (Strong(raw, 0) is { } before && before < last.Index)) (group, raw) = (last.Groups["g"].Value, raw[..last.Index]);
        else if (group is null && BoxedGroup().Match(raw) is { Success: true } end && Strong(raw, 0) < end.Index && !IsTag(end.Groups["g"].Value)) (group, raw) = (end.Groups["g"].Value, raw[..end.Index]);

        var text = Gaps().Replace(raw, " ").Trim();
        text = SplitWebDl(text);

        // Where the title ends: the season, the day, the last year, or the first tag that can't be part of a title
        var parts = Parts(text, group is not null && boxed.Success);
        var strong = Strong(text, parts.At >= 0 ? parts.End : 0) ?? text.Length;
        var day = Day().Match(text);
        DateOnly? aired = null;
        if (parts.Seasons.Count == 0 && day.Success && DateOnly.TryParse($"{day.Groups["y"]}-{day.Groups["m"]}-{day.Groups["d"]}", out var on)) aired = on;

        int? year = null;
        var (yearAt, yearEnd) = (-1, -1);
        if (aired is null)
            foreach (Match m in Year().Matches(text))
                if (m.Index > 0 && m.Index < strong && int.Parse(m.ValueSpan) <= TimeProvider.System.GetUtcNow().Year + 1) (year, yearAt, yearEnd) = (int.Parse(m.ValueSpan), m.Index, m.Index + m.Length);

        var whole = parts.Seasons.Count == 0 && Everything().Match(text) is { Success: true, Index: > 0 } all ? all.Index : -1;
        var ends = new[] { parts.At, yearAt, aired is null ? -1 : day.Index, whole, strong }.Where(i => i >= 0).Min();
        var anchored = parts.At >= 0 || yearAt >= 0 || aired is not null || whole >= 0;
        string? title = text[..ends].Trim(' ', '-', '+');
        if (!anchored) title = WithoutTags(title);
        if (title.Length == 0) title = null;

        // Where the tags are. After an episode comes its own name, so only words next to other tags count there
        var from = parts.At >= 0 || aired is not null ? Back(text, strong, Math.Max(parts.End, aired is null ? 0 : day.Index + day.Length)) : yearEnd >= 0 ? yearEnd : Math.Min(strong, title?.Length ?? 0);
        var tags = (parts.At >= 0 ? Front(text, parts.End) + " " : "") + text[from..];

        var facts = new ReleaseFacts(title, year, ResolutionOf(tags), SourceOf(tags), CodecOf(tags), Hdr().IsMatch(tags), Vision().IsMatch(tags), AudioOf(tags), Sounds(tags), parts.Seasons, parts.Episodes, group, Fixed().IsMatch(tags), aired) { Subtitles = Texts(tags) };
        return new(facts, whole >= 0);
    }

    /// <summary>The first tag nobody would put in a title.</summary>
    static int? Strong(string text, int from)
    {
        int? first = null;
        foreach (var pattern in new[] { Resolution(), Source(), Codec() })
            if (pattern.Match(text, from) is { Success: true } m && (first is null || m.Index < first)) first = m.Index;
        return first;
    }

    static string SplitWebDl(string text) => Regex.Replace(text, @"(?<![a-z])WEB (DL|Rip)(?![a-z])", "WEB-$1", RegexOptions.IgnoreCase);

    static bool IsTag(string word) => Tag.IsMatch(word) || Resolution().IsMatch(word) || Source().IsMatch(word) || Codec().IsMatch(word) || Audio().IsMatch(word) || NoGroup().IsMatch(word) || Year().IsMatch(word);

    static string WithoutTags(string title)
    {
        var words = title.Split(' ').ToList();
        while (words.Count > 1 && Tag.IsMatch(words[^1])) words.RemoveAt(words.Count - 1);
        return string.Join(' ', words).Trim(' ', '-');
    }

    /// <summary>Where the tags before the first strong one begin. "The French Web 1080p" is an episode's name, "The Name FRENCH WEB 1080p" isn't.</summary>
    static int Back(string text, int strong, int least)
    {
        if (text[least..strong].Split(' ', StringSplitOptions.RemoveEmptyEntries).All(IsTag)) return least;
        var at = strong;
        while (at > least)
        {
            var end = text[at - 1] == ' ' ? at - 1 : at;
            var start = end == 0 ? 0 : text.LastIndexOf(' ', end - 1) + 1;
            if (start < least || end <= start || !Loud(text[start..end])) break;
            at = start;
        }

        return at;
    }

    static string Front(string text, int from) => string.Join(' ', text[from..].Split(' ', StringSplitOptions.RemoveEmptyEntries).TakeWhile(Loud));

    static bool Loud(string word) => IsTag(word) && !(char.IsUpper(word[0]) && word.Skip(1).All(char.IsLower));

    // ---------- Seasons and episodes ----------

    readonly record struct Place(int At, int End, IReadOnlyList<int> Seasons, IReadOnlyList<int> Episodes);

    static Place Parts(string text, bool anime)
    {
        if (SeasonTag().Match(text) is { Success: true } a)
        {
            List<int> seasons = Range(a.Groups["s"], a.Groups["t"], 60), episodes = [];
            seasons.AddRange(Regex.Matches(a.Groups["more"].Value, @"\d+").Select(m => int.Parse(m.ValueSpan)));
            episodes.AddRange(Regex.Matches(a.Groups["e"].Value, @"\d+").Select(m => int.Parse(m.ValueSpan)));
            // E01-E03 is three episodes, E01E03 is two
            if (episodes.Count == 2 && Regex.IsMatch(a.Groups["e"].Value, @"\d ?- ?E", RegexOptions.IgnoreCase)) episodes = Fill(episodes[0], episodes[1], 400);
            if (a.Groups["to"].Success && episodes.Count > 0) episodes = [.. episodes[..^1], .. Fill(episodes[^1], int.Parse(a.Groups["to"].ValueSpan), 400)];
            var end = a.Index + a.Length;
            if (episodes.Count == 0 && anime && AnimeEpisode().Match(text, a.Index) is { Success: true } n) (episodes, end) = (Range(n.Groups["e"], n.Groups["to"], 400), n.Index + n.Length);
            return new(a.Index, end, [.. seasons.Distinct()], [.. episodes.Distinct()]);
        }

        foreach (var pattern in new[] { Evad(), SeasonWord(), Crossed() })
            if (pattern.Match(text) is { Success: true, Index: > 0 } b)
                return new(b.Index, b.Index + b.Length, Range(b.Groups["s"], b.Groups["t"], 60), Range(b.Groups["e"], b.Groups["to"], 400));

        if (anime && AnimeEpisode().Match(text) is { Success: true } c) return new(c.Index, c.Index + c.Length, [], Range(c.Groups["e"], c.Groups["to"], 400));
        if (EpisodeOnly().Match(text) is { Success: true, Index: > 0 } d) return new(d.Index, d.Index + d.Length, [], Range(d.Groups["e"], d.Groups["to"], 400));
        return new(-1, 0, [], []);
    }

    static List<int> Range(Group from, Group to, int most) => !from.Success ? [] : to.Success ? Fill(int.Parse(from.ValueSpan), int.Parse(to.ValueSpan), most) : [int.Parse(from.ValueSpan)];

    static List<int> Fill(int from, int to, int most) => to > from && to - from <= most ? [.. Enumerable.Range(from, to - from + 1)] : [from];

    // ---------- Tags ----------

    static int? ResolutionOf(string tags)
    {
        if (Resolution().Match(tags) is { Success: true } m)
        {
            var (w, h) = (m.Groups["w"].Success ? int.Parse(m.Groups["w"].ValueSpan) : 0, int.Parse((m.Groups["p"].Success ? m.Groups["p"] : m.Groups["h"]).ValueSpan));
            return w >= 3000 || h >= 1600 ? 2160 : w >= 1800 || h >= 900 ? 1080 : w >= 1200 || h >= 700 ? 720 : 480;
        }

        if (Ultra().IsMatch(tags)) return 2160;
        return SourceOf(tags) is "DVD" || Codec().Match(tags).Groups["d"].Success ? 480 : null;
    }

    static string? SourceOf(string tags)
    {
        foreach (var pattern in new[] { Source(), WeakSource() })
        {
            var found = pattern.Matches(tags);
            bool Has(string kind) => found.Any(m => m.Groups[kind].Success);
            if (found.Count == 0) continue;
            if (Has("cam")) return "CAM";
            if (Has("scr")) return "Screener";
            // A camera copy says so even next to the name of a better source
            if (pattern == Source() && WeakSource().Matches(tags).Any(m => m.Groups["cam"].Success && m.Value.ToUpperInvariant() is not ("TS" or "TC"))) return "CAM";
            if (Has("remux")) return "Remux";
            if (Has("disc")) return "BluRay";
            if (Has("rip")) return "WEBRip";
            if (Has("web")) return "WEB-DL";
            if (Has("tv")) return "HDTV";
            if (Has("dvd")) return "DVD";
            if (pattern == WeakSource() && Has("shop")) return "WEB-DL";
        }

        return null;
    }

    static string? CodecOf(string tags) => Codec().Match(tags) is not { Success: true } m ? null
        : m.Groups["a"].Success ? "x265" : m.Groups["b"].Success ? "x264" : m.Groups["c"].Success ? "AV1" : m.Groups["d"].Success ? "XviD" : m.Groups["e"].Success ? "VC-1" : m.Groups["f"].Success ? "MPEG-2" : "VP9";

    static readonly (string Key, string Name)[] Sound = [("x", "DTS:X"), ("th", "TrueHD"), ("ma", "DTS-HD"), ("flac", "FLAC"), ("pcm", "PCM"), ("dts", "DTS"), ("ddp", "DD+"), ("dd", "DD"), ("opus", "Opus"), ("aac", "AAC"), ("mp3", "MP3")];

    static string? AudioOf(string tags)
    {
        var all = Audio().Matches(tags);
        var atmos = Atmos().IsMatch(tags);
        foreach (var (key, name) in Sound)
            if (all.FirstOrDefault(m => m.Groups[key].Success) is { } m)
            {
                var n = m.Groups["n"].Success ? m : Channels().Match(tags);
                return string.Join(' ', new[] { name, n.Success ? $"{n.Groups["n"]}.{n.Groups["l"]}" : null, atmos ? "Atmos" : null }.OfType<string>());
            }

        return atmos ? "Atmos" : null;
    }

    /// <summary>Only what is spoken. "HUNSUB" is about reading. A name with two sounds that tells only one has English as the other.</summary>
    static IReadOnlyList<string> Sounds(string tags)
    {
        var spoken = Written.Replace(tags, " ");
        var all = Spoken.Matches(spoken).Select(m => Languages.OfTag(m.Value)).Distinct().ToList();
        var two = Several().IsMatch(spoken) || Regex.IsMatch(spoken, $"(?:{Languages.Any}) DL(?![a-z])", RegexOptions.IgnoreCase);
        if (two && all is [not "English"]) all.Add("English");
        return all;
    }

    /// <summary>What "HUNSUB", "ENG+HUN Subs" and "VOSTFR" are about.</summary>
    static IReadOnlyList<string> Texts(string tags) => [.. Written.Matches(tags).SelectMany(m => m.Value.Equals("VOSTFR", StringComparison.OrdinalIgnoreCase) ? ["French"]
        : Spoken.Matches(Regex.Replace(m.Value, @"sub(?:s|bed|titles?|titled)?|felirat\w*", " ", RegexOptions.IgnoreCase)).Select(x => Languages.OfTag(x.Value))).Distinct()];
}
