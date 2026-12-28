using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// Reads an answer of a site the way its file says: a page, XML or JSON. It asks nobody anything. What isn't there is left out, and a line that makes no sense takes no other with it.
/// </summary>
public static partial class Reading
{
    const int Most = 2000;

    [GeneratedRegex("""(?:<meta[^>]*charset|<\?xml[^>]*encoding)\s*=\s*["']?(?<c>[\w-]+)""", RegexOptions.IgnoreCase)] private static partial Regex Charset();
    [GeneratedRegex(@"\s+")] private static partial Regex Gaps();

    /// <summary>The site says itself what is wrong. Nobody has looked yet at what is in there.</summary>
    public sealed class Said(string? words) : Exception { public string Words => words ?? ""; }

    /// <summary>The lines of an answer. Each has its texts under ".Result." and the names in the file.</summary>
    public static IReadOnlyList<Values> Read(Recipe about, Way way, Page page, Values values, Filter.Place place)
    {
        var where = about.Rows!.Where.Fill(values);
        if (way.Speech is Speech.Json) return Json(about, page, where, values, place);
        var text = Text(page, place);
        if (about.Body.Count > 0) text = Filter.Run(about.Body, text, values, place);
        var document = way.Speech is Speech.Xml ? Xml(text) : Html(text);
        foreach (var (sign, says) in about.Wrong) if (document.QuerySelector(sign) is { } wrong) throw new Said(says is null ? wrong.GetAttribute("description") ?? wrong.TextContent : One(document, says, values, place));
        // The open standards for XML say it like this
        if (document.DocumentElement is { LocalName: "error" } no) throw new Said($"{no.GetAttribute("description")} ({no.GetAttribute("code")})");
        IReadOnlyList<IElement> rows = [.. document.QuerySelectorAll(where).Take(Most)];
        // Some show one release in several lines
        if (about.Rows.After is > 0 and var more)
            rows = [.. rows.Chunk(more + 1).Select(c => { foreach (var next in c.Skip(1)) c[0].Append([.. next.ChildNodes]); return c[0]; })];
        return [.. rows.Select(row =>
        {
            var line = Line(about, values, place, (f, line) => In(row, f, line));
            if (about.Rows.Day is { Where: { } sign } day && line.Text(".Result.date") is null or "")
                for (var above = row.PreviousElementSibling; above is not null; above = above.PreviousElementSibling)
                    if (sign.Fill(values) is var s && (above.Matches(s) || above.QuerySelector(s) is not null)) { line[".Result.date"] = Of(day, line, place, (f, line) => In(above, f, line)); break; }
            return line;
        })];
    }

    static Values Line(Recipe about, Values values, Filter.Place place, Func<Find, Values, string?> read)
    {
        var line = new Values(values);
        foreach (var (name, adds, f) in about.Fields)
        {
            var (key, value) = ($".Result.{name}", Of(f, line, place, read));
            if (name == "size" && Bytes(value) is { } bytes) value = $"{bytes}";
            line[key] = adds ? line.Text(key) + value : value;
        }

        return line;
    }

    /// <summary>One thing, from where it stands to what it means.</summary>
    static string? Of(Find f, Values line, Filter.Place place, Func<Find, Values, string?> read)
    {
        var value = f.Fixed?.Fill(line) ?? read(f, line);
        if (value is null) return f.Optional ? f.Usual?.Fill(line) : null;
        return Filter.Run(f.Filters, value, line, place);
    }

    /// <summary>One thing in a page on its own, such as a hidden mark in a sign-in form or the link on the page of a download.</summary>
    public static string? One(IDocument page, Find f, Values values, Filter.Place place) => Of(f, values, place, (f, line) => page.DocumentElement is { } all ? In(all, f, line) : null);

    // ---------- Pages and XML ----------

    static string? In(IElement row, Find f, Values line)
    {
        var at = row;
        if (f.Where is not null)
        {
            var where = Recipe.Sane(f.Where.Fill(line));
            at = where.StartsWith(":root", StringComparison.Ordinal) ? row.Owner?.QuerySelector(where) : row.QuerySelector(where) ?? (row.Matches(where) ? row : null);
        }

        if (at is null) return null;
        if (f.Without is not null) foreach (var gone in at.QuerySelectorAll(f.Without).ToList()) gone.Remove();
        if (f.Cases.Count > 0) return f.Cases.Where(c => c.Is == "*" || at.Matches(c.Is) || at.QuerySelector(c.Is) is not null).Select(c => c.Then.Fill(line)).FirstOrDefault();
        return (f.Attribute is null ? at.TextContent : at.GetAttribute(f.Attribute)) is { } text ? Gaps().Replace(text, " ").Trim() : null;
    }

    public static IDocument Html(string text) => new HtmlParser().ParseDocument(text);

    /// <summary>What the server says about its letters, then the page itself, then the file.</summary>
    public static string Text(Page page, Filter.Place place) =>
        (Letters.Named(page.Charset) ?? (Charset().Match(System.Text.Encoding.Latin1.GetString(page.Body, 0, Math.Min(page.Body.Length, 2048))) is { Success: true } m ? Letters.Named(m.Groups["c"].Value) : null) ?? place.Letters).GetString(page.Body).TrimStart('\uFEFF');

    /// <summary>XML as a page, so that the places in it are found the same way.</summary>
    static IDocument Xml(string text)
    {
        var page = Html("");
        try
        {
            using var from = XmlReader.Create(new StringReader(text), Files.Careful);
            if (XDocument.Load(from).Root is { } root) page.ReplaceChild(Of(root, 0), page.DocumentElement);
        }
        catch (XmlException) { throw Unreadable(); }

        return page;

        IElement Of(XElement e, int deep)
        {
            var to = page.CreateElement(null, e.Name.LocalName);
            foreach (var a in e.Attributes().Where(a => !a.IsNamespaceDeclaration)) to.SetAttribute(a.Name.LocalName, a.Value);
            foreach (var n in e.Nodes())
                if (n is XText t) to.AppendChild(page.CreateTextNode(t.Value));
                else if (n is XElement under && deep < 60) to.AppendChild(Of(under, deep + 1));
            return to;
        }
    }

    // ---------- JSON ----------

    static IReadOnlyList<Values> Json(Recipe about, Page page, string where, Values values, Filter.Place place)
    {
        JsonDocument json;
        try { json = JsonDocument.Parse(Text(page, place)); }
        catch (JsonException) { throw Unreadable(); }
        using (json)
        {
            var rows = about.Rows!;
            if (rows.Count is { } count && Of(count, values, place, (f, line) => First(json.RootElement, f, line)) is var n && !(Rss.Decimal(n) >= 1)) return [];
            List<Values> lines = [];
            foreach (var row in JsonPlaces.Find(json.RootElement, where).SelectMany(Each).Take(Most))
                foreach (var release in rows.Inside is null ? [row] : JsonPlaces.Find(row, rows.Inside).Where(JsonPlaces.Is).SelectMany(r => rows.Many ? Each(r) : [r]))
                    if (lines.Count < Most) lines.Add(Line(about, values, place, (f, line) => f.Where?.Source.StartsWith("..", StringComparison.Ordinal) == true ? First(row, f, line) : First(release, f, line)));
            return lines;
        }

        static IEnumerable<JsonElement> Each(JsonElement e) => e.ValueKind is JsonValueKind.Array ? e.EnumerateArray() : [e];

        static string? First(JsonElement from, Find f, Values line)
        {
            var at = f.Where is null ? from : JsonPlaces.Find(from, Recipe.Sane(f.Where.Fill(line)).TrimStart('.')).FirstOrDefault(JsonPlaces.Is);
            var text = JsonPlaces.Text(at);
            return f.Cases.Count == 0 ? text : f.Cases.Where(c => c.Is == "*" || c.Is.Equals(text, StringComparison.OrdinalIgnoreCase)).Select(c => c.Then.Fill(line)).FirstOrDefault();
        }
    }

    static SiteTrouble Unreadable() => new(TroubleKind.Page, "The site answered with something movo can't read");

    /// <summary>A size as sites write it, or a plain number of bytes.</summary>
    public static long? Bytes(string? text) => text is null ? null : Rss.Decimal(text) is { } n ? n < 5e13 ? (long)n : null : Rss.SizeOf(text) ?? (Regex.Match(text, @"^\s*[\d.,\s]+[KMGT]\b", RegexOptions.IgnoreCase) is { Success: true } m ? Rss.SizeOf($"{m.Value.Trim()}B") : null);
}
