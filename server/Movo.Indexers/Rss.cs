using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>One line a site gave back, before anybody judged it. Sure: the site itself says it is the title that was asked for. Facts: when the site knows more than the name says.</summary>
public sealed record Hit(string Name, string Link, long Size, int? Seeds, DateTimeOffset? At, bool Sure = false, string? Hash = null, ShareRule? Rule = null, ReleaseFacts? Facts = null, Protocol? Protocol = null, IReadOnlyList<string>? Sound = null, IReadOnlyList<string>? Subtitles = null)
{
    /// <summary>What its name says and what the site says next to it, the site's word first. Whole: it says that it is the complete series.</summary>
    public (ReleaseFacts Facts, bool Whole) Read()
    {
        var (facts, whole) = Facts is { } known ? new(known, false) : ReleaseName.ReadAll(Name);
        return (facts with { Languages = [.. (Sound ?? []).Union(facts.Languages)], Subtitles = [.. (Subtitles ?? []).Union(facts.Subtitles)] }, whole);
    }
}

/// <summary>The answers of Newznab and Torznab, and any other feed. Read piece by piece: an item that makes no sense is left out, and a feed that breaks off keeps what came before.</summary>
public static partial class Rss
{
    public sealed record Item(string Name, string? Link, string? Enclosure, string? EnclosureType, long Size, DateTimeOffset? At, IReadOnlyDictionary<string, string> More);

    /// <summary>Used and Most are the searches of today, where the site says them.</summary>
    public sealed record Answer(IReadOnlyList<Item> Items, int? Total, int? ErrorCode, string? Error, int? Used, int? Most, bool IsFeed);

    const int MostItems = 2000;

    [GeneratedRegex(@"(?<!\w)(?<n>\d{1,3}(?:[ ,.\u00A0]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\s*(?<u>[KMGT]i?B|bytes?|B)(?!\w)", RegexOptions.IgnoreCase)] private static partial Regex SizeText();
    [GeneratedRegex(@"seed(?:er)?s?\s*[:=]?\s*(?<n>\d{1,7})|(?<n>\d{1,7})\s*seed", RegexOptions.IgnoreCase)] private static partial Regex SeedText();

    public static Answer Read(byte[] body)
    {
        List<Item> items = [];
        int? total = null, code = null, used = null, most = null;
        string? error = null;
        var feed = false;
        try
        {
            using var xml = XmlReader.Create(new MemoryStream(body), Files.Careful);
            xml.MoveToContent();
            while (!xml.EOF && items.Count < MostItems)
            {
                if (xml.NodeType != XmlNodeType.Element) { xml.Read(); continue; }
                switch (xml.LocalName.ToLowerInvariant())
                {
                    case "rss" or "feed" or "rdf": feed = true; xml.Read(); break;
                    case "error": (code, error) = (Number(xml.GetAttribute("code")) is { } n ? (int)n : 0, xml.GetAttribute("description")); xml.Read(); break;
                    case "response": total = (int?)Number(xml.GetAttribute("total")); xml.Read(); break;
                    case "limits" or "apilimits": used = (int?)Number(Attribute(xml, "apicurrent")); most = (int?)Number(Attribute(xml, "apimax")); xml.Read(); break;
                    case "item" or "entry":
                        if (One((XElement)XNode.ReadFrom(xml)) is { } item) items.Add(item);
                        break;
                    default: xml.Read(); break;
                }
            }
        }
        catch (XmlException) { }

        return new(items, total, code, error, used, most, feed);
    }

    static string? Attribute(XmlReader xml, string name)
    {
        string? value = null;
        for (var more = xml.MoveToFirstAttribute(); more; more = xml.MoveToNextAttribute()) if (xml.LocalName.Equals(name, StringComparison.OrdinalIgnoreCase)) value = xml.Value;
        xml.MoveToElement();
        return value;
    }

    static Item? One(XElement e)
    {
        string? Inner(string name) => e.Elements().FirstOrDefault(x => x.Name.LocalName == name)?.Value.Trim() is { Length: > 0 } s ? s : null;
        if (Inner("title") is not { } name) return null;
        name = Regex.Replace(name, @"[\p{C}\s]+", " ").Trim();
        if (name.Length is 0 or > 500) return null;

        var more = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var a in e.Elements().Where(x => x.Name.LocalName == "attr"))
            if ((string?)a.Attribute("name") is { Length: > 0 } key && (string?)a.Attribute("value") is { } value)
                // One language each, or all of them in one
                if (!more.TryAdd(key, value.Trim()) && key.ToLowerInvariant() is "language" or "subs" && more[key].Length < 500) more[key] += $", {value}";
        // Some feeds write these as elements of their own
        foreach (var key in new[] { "seeders", "seeds", "infohash", "magneturl", "magneturi" }) if (!more.ContainsKey(key) && e.Elements().FirstOrDefault(x => x.Name.LocalName.Equals(key, StringComparison.OrdinalIgnoreCase)) is { } x) more[key] = x.Value.Trim();

        var enclosure = e.Elements().FirstOrDefault(x => x.Name.LocalName == "enclosure") ?? e.Elements().FirstOrDefault(x => x.Name.LocalName == "link" && (string?)x.Attribute("rel") == "enclosure");
        var link = Inner("link") ?? (string?)e.Elements().FirstOrDefault(x => x.Name.LocalName == "link")?.Attribute("href");
        var about = Inner("description") ?? Inner("summary") ?? "";
        var size = Positive(more.GetValueOrDefault("size")) ?? Positive(Inner("size")) ?? Positive(Inner("contentLength")) ?? Positive((string?)enclosure?.Attribute("length")) ?? SizeOf(about) ?? 0;
        if (!more.ContainsKey("seeders") && (more.GetValueOrDefault("seeds") ?? (SeedText().Match(about) is { Success: true } m ? m.Groups["n"].Value : null)) is { } seeds) more["seeders"] = seeds;
        var at = Date(more.GetValueOrDefault("usenetdate")) ?? Date(Inner("pubDate") ?? Inner("published") ?? Inner("updated") ?? Inner("date"));
        return new(name, link, (string?)enclosure?.Attribute("url") ?? (string?)enclosure?.Attribute("href"), (string?)enclosure?.Attribute("type"), size, at, more);

        // A length of a few KB is the size of the .torrent file
        static long? Positive(string? s) => Number(s) is > 1_000_000 and < 5_000_000_000_000 and var n ? n : SizeOf(s);
    }

    public static long? Number(string? s) => long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) && n >= 0 ? n : null;

    public static double? Decimal(string? s) => double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) && double.IsFinite(n) && n >= 0 ? n : null;

    public static DateTimeOffset? Date(string? s) => DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) && at.Year > 1990 ? at : null;

    /// <summary>"7.2 GiB", "7,2 GB", "1.234,5 MB" and "734 003 200 bytes" as a number of bytes.</summary>
    public static long? SizeOf(string? text)
    {
        if (text is null || SizeText().Match(text) is not { Success: true } m) return null;
        var n = Regex.Replace(m.Groups["n"].Value, @"[ \u00A0]", "");
        // The last mark is the decimal one, unless three digits follow and it isn't alone
        var mark = n.LastIndexOfAny(['.', ',']);
        if (mark >= 0) n = n.Length - mark - 1 == 3 && (n.IndexOfAny(['.', ',']) != mark || m.Groups["u"].Value[0] is 'b' or 'B') ? Regex.Replace(n, "[.,]", "") : $"{Regex.Replace(n[..mark], "[.,]", "")}.{n[(mark + 1)..]}";
        var unit = m.Groups["u"].Value.ToUpperInvariant();
        var step = unit.Contains('I') ? 1024d : 1000d;
        var bytes = (Decimal(n) ?? 0) * Math.Pow(step, "BKMGT".IndexOf(unit[0]));
        return bytes is > 0 and < 5e13 ? (long)bytes : null;
    }
}
