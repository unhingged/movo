using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Movo;
using Movo.Contracts;
using Movo.Fakes;

namespace Staging;

/// <summary>One release, the same the prototype would show: Movo.releases in prototype/demo/core.js.</summary>
public sealed record Release(string Key, Title Title, IReadOnlyList<int> Seasons, string Name, int Lines, double Gb, int Seeds, int Days, int? Episode = null)
{
    public long Size => (long)Math.Round(Gb * 1e9);

    /// <summary>What lies inside: one film, or a file for each episode.</summary>
    public IReadOnlyList<(string Path, long Size)> Files => Episode is not null ? [($"{Name}.mkv", Size)] : Seasons.Count == 0 ? [($"{Name}.mkv", Size), ("English.srt", 40_000)]
        : [.. Seasons.SelectMany(s => Title.Seasons[s - 1].Select((_, i) => ($"{Name.Replace($".{Sites.Tag(Seasons)}.", $".S{s:00}E{i + 1:00}.")}.mkv", Size / Episodes)))];

    // The prototype's M.sound and M.subs. The number at the end of the key says which of the seven it is
    // The prototype's title page calls English "Korean" for Past Lives, and its request page and its checks don't. With a film that is only Korean movo would ask whether that's right
    public string[] Sound => Key[^1] is '1' or '3' ? ["English", "Hungarian"] : [Name.Contains(".GERMAN.") ? "German" : "English"];
    public string[] Subs => Key[^1] is '0' or '1' or '3' ? ["English", "Hungarian"] : ["English"];

    /// <summary>What the first download of a title brings. The prototype made five of them odd on purpose, so there is something to check: M.files in files.js.</summary>
    public IReadOnlyList<(string Path, long Size)> Odd => Episode is not null ? Files : Title.Id switch
    {
        "dune" => [($"{Regex.Replace(Name, @"\.(19|20)\d\d", ".Part.One$0")}.mkv", Size), Files[1]],
        "paddington-2" => [($"{Regex.Replace(Name, @"^.*?\.(19|20)\d\d", "Paddington.2014")}.mkv", (long)(Size * .48)), ($"{Regex.Replace(Name, @"^.*?\.(19|20)\d\d", "Paddington.2.2017")}.mkv", (long)(Size * .52))],
        "the-bear" => [.. Files.Where(f => !f.Path.Contains($".S{Seasons[0]:00}E05."))],
        "shogun" => [.. Files, ("Making.of.Shogun.1080p.mkv", 900_000_000)],
        _ => Files,
    };

    /// <summary>One episode of this season, by the same group.</summary>
    public Release Only(int episode) => this with { Episode = episode, Gb = Math.Max(.1, Math.Round(Gb / Episodes, 1)), Name = Name.Replace($".{Sites.Tag(Seasons)}.", $".{Sites.Tag(Seasons)}E{episode:00}.") };

    int Episodes => Seasons.Sum(s => Title.Seasons[s - 1].Count);

    public byte[] Torrent()
    {
        static string S(string s) => $"{Encoding.UTF8.GetByteCount(s)}:{s}";
        var info = $"d5:filesl{string.Concat(Files.Select(f => $"d6:lengthi{f.Size}e4:pathl{S(f.Path)}ee"))}e4:name{S(Name)}";
        return Encoding.UTF8.GetBytes($"d8:announce{S("http://localhost:1/none/announce")}4:info{info}12:piece lengthi16777216e6:pieces20:{Ids.Hash(Name)[..20]}ee");
    }

    public string Nzb() => $"""
        <?xml version="1.0" encoding="UTF-8"?>
        <nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><head><meta type="title">{Name}</meta></head>
        <file poster="somebody@example.com" date="1750000000" subject="{Name}"><groups><group>alt.binaries.example</group></groups><segments><segment bytes="{Size}" number="1">one@example</segment></segments></file></nzb>
        """;
}

/// <summary>What the made-up sites of server/Movo.Fakes have on the stage: the prototype's releases, dealt out among the sites that let movo in.</summary>
public sealed class Sites(TimeProvider clock)
{
    static readonly (string Q, string Source, string Codec, double Gb, string Group, int Seeds)[] Makes =
        [("2160p", "WEB-DL", "HDR.x265", 15.4, "NORTH", 84), ("1080p", "BluRay", "x265", 7.8, "HARBOR", 212), ("1080p", "WEB-DL", "x264", 4.9, "LUMEN", 340), ("2160p", "Remux", "HDR.HEVC", 58, "VAULT", 31), ("720p", "WEB-DL", "x264", 2.1, "LUMEN", 96), ("1080p", "CAM", "x264", 2.4, "QUICK", 871), ("1080p", "WEB-DL", "GERMAN.x264", 5.2, "KINO", 57)];

    /// <summary>For this title only this release, while the past is made.</summary>
    public Dictionary<string, string> Only { get; } = [];

    /// <summary>Titles nobody has anything good for.</summary>
    public HashSet<string> Poor { get; } = [];

    static uint Hash(string s) => s.Aggregate(5381u, (n, c) => unchecked((uint)((int)n * 33)) ^ c);
    public static string Plain(string name) => string.Join('.', new string([.. name.Normalize(NormalizationForm.FormD).Where(c => CharUnicodeInfo.GetUnicodeCategory(c) is not UnicodeCategory.NonSpacingMark).Select(c => char.IsAsciiLetterOrDigit(c) ? c : ' ')]).Split(' ', StringSplitOptions.RemoveEmptyEntries));
    static string Fold(string s) => Plain(s).Replace(".", "").ToLowerInvariant();

    /// <summary>The seasons somebody wants of a series right now. The prototype has one release for all of them, so the sites have a pack of exactly these.</summary>
    public Func<Title, IReadOnlyList<int>> Wanted { get; set; } = _ => [];

    /// <summary>S02, S01-S03, or S01+S03.</summary>
    public static string Tag(IReadOnlyList<int> seasons) => seasons.Count > 1 && seasons[^1] - seasons[0] == seasons.Count - 1 ? $"S{seasons[0]:00}-S{seasons[^1]:00}" : string.Join('+', seasons.Select(s => $"S{s:00}"));

    /// <summary>All of them, whoever has them. No season is a movie. A pack is as large as all its episodes, and each of them is as large as in the first season alone.</summary>
    static IReadOnlyList<Release> Of(Title t, IReadOnlyList<int> seasons)
    {
        var (h, k) = (Hash(t.Id), t.Kind is TitleKind.Series ? 1.7 : 1);
        var share = seasons.Count > 1 ? (double)seasons.Sum(s => t.Seasons[s - 1].Count) / t.Seasons[seasons[0] - 1].Count : 1;
        return [.. Makes.Select((m, i) =>
        {
            var gb = Math.Round(Math.Round((i == 5 ? m.Gb : m.Gb * k) * (0.9 + (h >> i) % 20 / 100.0), 1, MidpointRounding.AwayFromZero) * share, 1, MidpointRounding.AwayFromZero);
            return new Release($"{t.Id}-{Tag(seasons)}-{i}", t, seasons, $"{Plain(t.Name)}.{(seasons.Count > 0 ? Tag(seasons) : t.Year)}.{m.Q}.{m.Source}.{m.Codec}-{m.Group}", int.Parse(m.Q[..^1], CultureInfo.InvariantCulture), gb, (int)Math.Max(2, (m.Seeds + h % 40) % 900), (int)(3 + (h >> (i + 2)) % 400));
        })];
    }

    /// <summary>Nobody has an episode before it is out.</summary>
    IEnumerable<Release> One(Title t, int season, int episode) => season < 1 || season > t.Seasons.Count || episode < 1 || episode > t.Seasons[season - 1].Count || string.CompareOrdinal(t.Seasons[season - 1][episode - 1].Date, $"{clock.GetUtcNow():yyyy-MM-dd}") > 0 ? [] : Of(t, [season]).Select(r => r.Only(episode));

    /// <summary>What one site answers. Part and Of say which share of everything is its own.</summary>
    public IReadOnlyList<SiteThing> Has(SiteAsk ask)
    {
        var title = Worlds.Titles.FirstOrDefault(t => ask.Imdb is { } i ? (t.Imdb[2..].TrimStart('0') == i.TrimStart('0') || t.Id == "arrival" && i == "2543164" /* Its real number, which movo asks for in a test */) : ask.Tvdb is { } n ? t.Kind is TitleKind.Series && $"{t.Number}" == n : ask.Words is { Length: > 0 } w && Fold(w).StartsWith(Fold(t.Name)));
        if (title is null) return [];
        var usenet = ask.Host.Contains("nzb") || ask.Host.Contains("usenet");
        var wanted = title.Kind is TitleKind.Series ? Wanted(title) : [];
        IEnumerable<Release> all = title.Kind is TitleKind.Movie ? Of(title, []) : ask.Episode is { } e ? One(title, ask.Season ?? 0, e) : ask.Season is not { } s ? Of(title, wanted.Count > 0 ? wanted : [.. Enumerable.Range(1, title.Seasons.Count)])
            : s < 1 || s > title.Seasons.Count ? [] : wanted.Count > 1 && wanted.Contains(s) ? Of(title, wanted).Concat(Of(title, [s])) : Of(title, [s]);
        return [.. all.Where((r, i) => (Hash(title.Id) + i % 7) % ask.Of == ask.Part && (!Only.TryGetValue(title.Id, out var one) || r.Name == one))
            .Select(r => Poor.Contains(title.Id) && r.Key[^1] is >= '0' and <= '3' ? Worse(r) : r)
            .Select(r => new SiteThing(r.Name, r.Size, usenet ? null : r.Seeds, r.Days, title.Imdb[2..], title.Kind is TitleKind.Series ? $"{title.Number}" : null, (r.Seasons.Count > 0 ? 5000 : 2000) + (r.Lines == 2160 ? 45 : 40), nzb => nzb ? Encoding.UTF8.GetBytes(r.Nzb()) : r.Torrent(), r.Sound, r.Subs))];
    }

    /// <summary>M.found in prototype/demo/admin.js: where nothing is good enough, what would fit is there in 720p only.</summary>
    static Release Worse(Release r) => r with { Name = Regex.Replace(r.Name, @"(2160p|1080p)\..*-", "720p.WEB-DL.x264-").Replace("LUMEN", "LUMENS"), Lines = 720, Gb = Math.Round(1.6 + r.Gb % 3, 1) };

    /// <summary>The release with this name.</summary>
    public static Release? Named(string name)
    {
        var plain = Regex.Replace(name, @"\.movo-[a-z0-9]+|\.mkv$", "");
        if (Regex.Match(plain, @"\.(S\d\d)E(\d\d)\.") is { Success: true } one) return Named(plain.Replace(one.Value, $".{one.Groups[1].Value}."))?.Only(int.Parse(one.Groups[2].Value, CultureInfo.InvariantCulture));
        // The seasons stand in the name: S02, S01-S03 or S01+S03
        int[] seasons = Regex.Match(plain, @"\.(S\d\d(?:[-+]S\d\d)*)\.") is { Success: true } m ? [.. Regex.Matches(m.Groups[1].Value, @"\d\d").Select(x => int.Parse(x.Value, CultureInfo.InvariantCulture))] : [];
        if (plain.Contains($"S{seasons.FirstOrDefault():00}-")) seasons = [.. Enumerable.Range(seasons[0], seasons[^1] - seasons[0] + 1)];
        return Worlds.Titles.Where(t => (t.Kind is TitleKind.Series) == seasons.Length > 0 && plain.StartsWith($"{Plain(t.Name)}.") && seasons.All(x => x >= 1 && x <= t.Seasons.Count)).SelectMany(t => Of(t, seasons).Concat(Of(t, seasons).Where(r => r.Key[^1] <= '3').Select(Worse))).FirstOrDefault(r => r.Name == plain);
    }
}
