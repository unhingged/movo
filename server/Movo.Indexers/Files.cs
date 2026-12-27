using System.Text;
using System.Text.RegularExpressions;
using System.Xml;

namespace Movo.Indexers;

/// <summary>Whether a file is what the site says it is, and what it says about itself.</summary>
public static partial class Files
{
    public readonly record struct About(string? Name, long Size);

    static Problem NotTorrent() => new("not-a-torrent", "The file that came back isn't a torrent. Try another release.");
    static Problem NotNzb() => new("not-an-nzb", "The file that came back isn't an NZB. Try another release.");

    // ---------- .torrent ----------

    public static About Torrent(byte[] file)
    {
        try
        {
            var at = 0;
            if (Value(file, ref at, 0) is not Dictionary<string, object> all || all.GetValueOrDefault("info") is not Dictionary<string, object> info || !info.ContainsKey("pieces") && !info.ContainsKey("file tree")) throw NotTorrent();
            var name = Text(info.GetValueOrDefault("name.utf-8")) ?? Text(info.GetValueOrDefault("name"));
            var size = info.GetValueOrDefault("length") is long one ? one
                : info.GetValueOrDefault("files") is List<object> many ? many.OfType<Dictionary<string, object>>().Sum(f => f.GetValueOrDefault("length") is long n and > 0 ? n : 0)
                : Tree(info.GetValueOrDefault("file tree"));
            return new(name, Math.Max(0, size));
        }
        catch (Exception e) when (e is IndexOutOfRangeException or ArgumentException or OverflowException or FormatException) { throw NotTorrent(); }
    }

    static long Tree(object? node) => node is not Dictionary<string, object> d ? 0 : d.Sum(x => x.Key == "" && x.Value is Dictionary<string, object> leaf ? leaf.GetValueOrDefault("length") is long n and > 0 ? n : 0 : Tree(x.Value));

    static string? Text(object? value) => value is byte[] b ? Encoding.UTF8.GetString(b) : null;

    static object Value(byte[] file, ref int at, int depth)
    {
        if (depth > 40) throw NotTorrent();
        switch (file[at])
        {
            case (byte)'i':
                var end = Array.IndexOf(file, (byte)'e', at);
                var number = long.Parse(Encoding.ASCII.GetString(file, at + 1, end - at - 1));
                at = end + 1;
                return number;
            case (byte)'l':
                var list = new List<object>();
                for (at++; file[at] != 'e';) list.Add(Value(file, ref at, depth + 1));
                at++;
                return list;
            case (byte)'d':
                var all = new Dictionary<string, object>();
                for (at++; file[at] != 'e';)
                {
                    var key = Encoding.UTF8.GetString(Bytes(file, ref at));
                    all[key] = Value(file, ref at, depth + 1);
                }
                at++;
                return all;
            default: return Bytes(file, ref at);
        }
    }

    static byte[] Bytes(byte[] file, ref int at)
    {
        var colon = at;
        while (file[colon] != ':') if (file[colon++] is < (byte)'0' or > (byte)'9' || colon - at > 10) throw NotTorrent();
        var length = int.Parse(Encoding.ASCII.GetString(file, at, colon - at));
        var text = file.AsSpan(colon + 1, length).ToArray();
        at = colon + 1 + length;
        return text;
    }

    // ---------- .nzb ----------

    /// <summary>No DTD is read and nothing outside is fetched: an NZB usually names one.</summary>
    public static readonly XmlReaderSettings Careful = new() { DtdProcessing = DtdProcessing.Ignore, XmlResolver = null, CheckCharacters = false, IgnoreComments = true, IgnoreProcessingInstructions = true, MaxCharactersInDocument = 200_000_000 };

    public static About Nzb(byte[] file)
    {
        try
        {
            using var xml = XmlReader.Create(new MemoryStream(file), Careful);
            if (xml.MoveToContent() != XmlNodeType.Element || xml.LocalName != "nzb") throw NotNzb();
            string? name = null;
            var (size, segments) = (0L, 0);
            while (xml.Read())
            {
                if (xml.NodeType != XmlNodeType.Element) continue;
                if (xml.LocalName == "segment") { segments++; if (long.TryParse(xml.GetAttribute("bytes"), out var n) && n > 0) size += n; }
                else if (xml.LocalName == "meta" && xml.GetAttribute("type") is "title" or "name" && !xml.IsEmptyElement && xml.Read()) name ??= xml.Value.Trim();
            }

            return segments > 0 ? new(name, size) : throw NotNzb();
        }
        catch (XmlException) { throw NotNzb(); }
    }

    // ---------- Magnet links ----------

    [GeneratedRegex(@"[?&]xt=urn:(?:btih:(?:[a-f0-9]{40}|[a-z2-7]{32})|btmh:1220[a-f0-9]{64})(?:&|$)", RegexOptions.IgnoreCase)] private static partial Regex Hash();

    public static About Magnet(string link)
    {
        if (!link.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase) || link.Length > 16_000 || !Hash().IsMatch(link)) throw new Problem("not-a-torrent", "This magnet link isn't complete. Copy all of it.", "link");
        var said = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(link["magnet:".Length..]);
        return new(said.TryGetValue("dn", out var name) ? name.ToString() : null, said.TryGetValue("xl", out var size) && long.TryParse(size, out var n) && n > 0 ? n : 0);
    }
}
