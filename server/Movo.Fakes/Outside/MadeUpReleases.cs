using System.Globalization;
using System.Text;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>What the made-up sites have: for every title the seven releases of the prototype, dealt out among the sites. An episode is a part of its season.</summary>
public static class MadeUpReleases
{
    static readonly (string Q, string Source, string Codec, double Gb, string Group, int Seeds)[] Makes =
        [("2160p", "WEB-DL", "HDR.x265", 15.4, "NORTH", 84), ("1080p", "BluRay", "x265", 7.8, "HARBOR", 212), ("1080p", "WEB-DL", "x264", 4.9, "LUMEN", 340), ("2160p", "Remux", "HDR.HEVC", 58, "VAULT", 31), ("720p", "WEB-DL", "x264", 2.1, "LUMEN", 96), ("1080p", "CAM", "x264", 2.4, "QUICK", 871), ("1080p", "WEB-DL", "GERMAN.x264", 5.2, "KINO", 57)];

    /// <summary>What a test looks for, whatever the catalogue knows.</summary>
    static readonly TitleInfo[] Always =
    [
        new("m-329865", TitleKind.Movie, "Arrival", "Arrival", 2016, [], [], "en", "tt2543164", null, 116, null),
        new("s-95480", TitleKind.Series, "Slow Horses", "Slow Horses", 2022, [], [new(1, 6, null), new(2, 6, null), new(3, 6, null), new(4, 6, null)], "en", "tt5875444", 370524, 47, null),
    ];

    static readonly IReadOnlyList<TitleInfo> Titles = [.. Always.Concat(FakeReleases.All.Select(r => r.Title)).DistinctBy(t => t.Id)];

    static uint Hash(string s) => s.Aggregate(5381u, (n, c) => unchecked(n * 33) ^ c);

    static string Plain(string name) => string.Join('.', new string([.. name.Normalize(NormalizationForm.FormD).Where(c => CharUnicodeInfo.GetUnicodeCategory(c) is not UnicodeCategory.NonSpacingMark).Select(c => char.IsAsciiLetterOrDigit(c) ? c : ' ')]).Split(' ', StringSplitOptions.RemoveEmptyEntries));

    static string Fold(string s) => Plain(s).Replace(".", "").ToLowerInvariant();

    public static IReadOnlyList<SiteThing> Of(SiteAsk a)
    {
        var title = Titles.FirstOrDefault(t => a.Imdb is { Length: > 0 } imdb ? t.ImdbId?.TrimStart('t').TrimStart('0') == imdb.TrimStart('0') : a.Tvdb is { Length: > 0 } tvdb ? $"{t.TvdbId}" == tvdb : a.Words is { Length: > 0 } words && Fold(words).StartsWith(Fold(t.Name), StringComparison.Ordinal));
        if (title is null) return [];
        var series = title.Kind is TitleKind.Series;
        if (series && a.Season is { } s && title.Seasons.All(x => x.Number != s)) return [];
        var (h, season) = (Hash(title.Id), a.Season ?? 1);
        var part = !series ? $".{title.Year}" : a.Episode is { } e ? $".S{season:00}E{e:00}" : $".S{season:00}";
        var k = !series ? 1 : a.Episode is null ? 1.7 : 0.25;
        return [.. Makes.Select((m, i) =>
        {
            var gb = Math.Round((i == 5 && a.Episode is null ? m.Gb : m.Gb * k) * (0.9 + (h >> i) % 20 / 100.0), 1, MidpointRounding.AwayFromZero);
            var name = $"{Plain(title.Name)}{part}.{m.Q}.{m.Source}.{m.Codec}-{m.Group}";
            var release = new FakeRelease(0, name, gb, 0, 0, title, 0);
            return (i, thing: new SiteThing(name, (long)Math.Round(gb * 1e9), (int)Math.Max(2, (m.Seeds + h % 40) % 900), (int)(3 + (h >> (i + 2)) % 400), series ? null : title.ImdbId?.TrimStart('t'), series ? $"{title.TvdbId}" : null, (series ? 5000 : 2000) + (m.Q == "2160p" ? 45 : 40), nzb => nzb ? Encoding.UTF8.GetBytes(FakeReleases.Nzb(release)) : FakeReleases.Torrent(release),
                // A copy from disc has Hungarian sound too, and its name doesn't say so
                i is 1 or 3 ? ["English", "Hungarian"] : [i == 6 ? "German" : "English"], i is 0 or 1 or 3 ? ["English", "Hungarian"] : ["English"]));
        }).Where(x => a.Of < 2 || (h + x.i) % a.Of == a.Part).Select(x => x.thing)];
    }
}
