using System.Text.RegularExpressions;
using AngleSharp.Dom;
using AngleSharp.Html;
using AngleSharp.Html.Parser;

namespace Movo.Indexers;

/// <summary>A copy of a site's page with the private parts taken out, for writing the site's file. <c>Results</c> is how many list entries it kept.</summary>
public sealed record PageCopy(string Html, int Results, int Removed)
{
    const string Gone = "removed";
    static readonly HashSet<string> Keep = ["class", "id", "name", "type", "action", "method", "for", "href", "src", "value", "title", "alt", "colspan", "rowspan", "selected", "checked", "multiple", "size", "lang", "charset"];

    /// <summary>
    /// What stays: the shape of the page, the forms, and the list of results. Outside those two every word is blanked, because that is where a site
    /// writes your name, your numbers and your messages. Everywhere, scripts, keys, addresses and the names of people are taken out.
    /// </summary>
    public static PageCopy Of(IDocument source, string? person)
    {
        var page = new HtmlParser().ParseDocument(source.DocumentElement.OuterHtml);
        var removed = 0;

        foreach (var e in page.QuerySelectorAll("script, noscript, style, iframe, object, embed, meta, link, base, template").ToList()) { e.Remove(); removed++; }
        foreach (var c in page.Descendants<IComment>().ToList()) { c.Remove(); removed++; }

        var (list, results) = FindResults(page);
        var name = string.IsNullOrWhiteSpace(person) ? null : new Regex(Regex.Escape(person.Trim()), RegexOptions.IgnoreCase);

        foreach (var text in page.Descendants<IText>().ToList())
        {
            if (string.IsNullOrWhiteSpace(text.Data)) continue;
            var by = text.ParentElement;
            var clean = by is not null && Known(by, list) && !IsPerson(by) && by.Closest("textarea") is null ? Scrub(text.Data) : "…";
            if (clean != text.Data) { text.Data = clean; removed++; }
        }

        foreach (var e in page.All)
            foreach (var a in e.Attributes.ToList())
            {
                if (!Keep.Contains(a.Name)) { e.RemoveAttribute(a.Name); removed += a.Name is "style" ? 0 : 1; continue; }
                var clean = a.Name switch
                {
                    "href" or "src" or "action" => Address(a.Value, e, list),
                    "title" or "alt" => Known(e, list) && !IsPerson(e) ? Scrub(a.Value) : "…",
                    "value" when IsTyped(e) => "",
                    _ => Scrub(a.Value),
                };
                if (clean != a.Value) { e.SetAttribute(a.Name, clean); removed++; }
            }

        using var text2 = new StringWriter();
        page.ToHtml(text2, new PrettyMarkupFormatter { Indentation = " ", NewLine = "\n" });
        return new(text2.ToString(), results, removed);

        string Scrub(string s)
        {
            if (name is not null) s = name.Replace(s, Gone);
            s = Regex.Replace(s, @"[^\s@<>""']+@[^\s@<>""']+\.[a-z]{2,}", Gone, RegexOptions.IgnoreCase);
            s = Regex.Replace(s, @"\b\d{1,3}(\.\d{1,3}){3}\b", Gone);
            // Keys and sessions: long runs of hex, or long runs that mix letters and digits. Release names have dots, so they stay
            s = Regex.Replace(s, @"(?<![A-Za-z0-9])[A-Fa-f0-9]{16,}(?![A-Za-z0-9])", Gone);
            return Regex.Replace(s, @"(?<![A-Za-z0-9._\-])(?=[A-Za-z0-9_\-]*\d)(?=[A-Za-z0-9_\-]*[A-Za-z])[A-Za-z0-9_\-]{24,}(?![A-Za-z0-9._\-])", Gone);
        }

        string Address(string s, IElement e, IElement? inside)
        {
            if (s.StartsWith("data:", StringComparison.OrdinalIgnoreCase) || s.StartsWith("javascript:", StringComparison.OrdinalIgnoreCase)) return s[..(s.IndexOf(':') + 1)] + Gone;
            var cut = s.IndexOf('?');
            if (cut < 0) return Scrub(s);
            var open = Known(e, inside) && !IsPerson(e);
            var query = Regex.Split(s[(cut + 1)..], "&(?:amp;)?").Select(part =>
            {
                var eq = part.IndexOf('=');
                if (eq < 0) return Scrub(part);
                var (key, value) = (part[..eq], part[(eq + 1)..]);
                return !open || Regex.IsMatch(key, "key|pass|token|hash|auth|sid|sess|user|uid|secret|sign", RegexOptions.IgnoreCase) ? $"{key}={Gone}" : $"{key}={Scrub(value)}";
            });
            return $"{Scrub(s[..cut])}?{string.Join('&', query)}";
        }
    }

    /// <summary>A field people type in. A site may fill it with a name or an address.</summary>
    static bool IsTyped(IElement e) => e.LocalName == "input" && (e.GetAttribute("type") ?? "").ToLowerInvariant() is ("" or "text" or "search" or "email" or "password");

    static bool IsPerson(IElement e) => e.Closest("a[href]")?.GetAttribute("href") is { } h && Regex.IsMatch(h, "profile|user|member|uploader|message|mail", RegexOptions.IgnoreCase);

    static bool Known(IElement? e, IElement? list) => e is not null && (e.Closest("form") is not null || list is not null && (e == list || list.Contains(e)));

    /// <summary>The results are the biggest set of links that differ only in their number. The list is the smallest part of the page that holds them all.</summary>
    static (IElement? List, int Count) FindResults(IDocument page)
    {
        var most = page.QuerySelectorAll("a[href]").Where(a => !IsPerson(a)).Select(a => (a, Href: a.GetAttribute("href")!)).Where(x => Regex.IsMatch(x.Href, @"[?&]\w*id=\d+", RegexOptions.IgnoreCase))
            .GroupBy(x => Regex.Replace(Regex.Replace(x.Href, @"([?&]\w*(key|pass|hash|token)\w*=)[^&]*", "$1", RegexOptions.IgnoreCase), @"\d+", "0"))
            .Select(g => (Links: g.Select(x => x.a).ToList(), Different: g.Select(x => x.Href).Distinct().Count())).OrderByDescending(g => g.Different).FirstOrDefault();
        if (most.Links is null || most.Different < 3) return (null, 0);

        var around = most.Links[0].ParentElement;
        while (around is not null && !most.Links.All(around.Contains)) around = around.ParentElement;
        return around is null || around.LocalName is "body" or "html" ? (null, most.Different) : (around, most.Different);
    }
}
