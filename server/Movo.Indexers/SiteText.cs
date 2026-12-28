using System.Net;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using AngleSharp.Html.Dom;
using AngleSharp.Html.Parser;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// Where something stands in a page: a CSS selector, and the attribute to read, or null for its words. Under: only in the column of a table whose heading holds
/// or another row holds this selector. Or: where to look when nothing is there.
/// </summary>
public sealed record Pick(string Selector, string? Attribute, string? Under = null, Pick? Or = null)
{
    /// <summary>fits: what it has to read like. When the selector is right for several places, the first one that does counts.</summary>
    public string? In(IElement row, Func<string, bool>? fits = null) => fits is null ? Read(Places(row).FirstOrDefault()) ?? Or?.In(row) : Fitting(row, fits) ?? In(row);

    string? Fitting(IElement row, Func<string, bool> fits) => Places(row).Select(Read).FirstOrDefault(s => s is not null && fits(s)) ?? Or?.Fitting(row, fits);

    IEnumerable<IElement> Places(IElement row) => (Under is null ? row : Column(row, Under)) is not { } from ? [] : Selector.Length == 0 ? [from] : from.QuerySelectorAll(Selector).Take(40);

    string? Read(IElement? at) => (Attribute is null ? Words(at) : at?.GetAttribute(Attribute))?.Trim() is { Length: > 0 } s ? Regex.Replace(s, @"\s+", " ") : null;

    static string? Words(IElement? at) => at?.QuerySelector("br") is null ? at?.TextContent : string.Concat(at.Descendants().Select(n => n switch { IText t => t.Data, IElement { LocalName: "br" } => " ", _ => "" }));

    /// <summary>Sites leave columns out and put others in between, but the heading says which is which. Without links there, a link in another row does.</summary>
    static IElement? Column(IElement row, string heading)
    {
        if (row is not IHtmlTableRowElement line || row.Closest("table") is not IHtmlTableElement table) return null;
        foreach (var top in table.Rows.Take(30))
            foreach (var (cell, at) in Placed(top)) if (cell.Matches(heading) || cell.QuerySelector(heading) is not null) return Placed(line).LastOrDefault(c => c.At <= at).Cell;
        return null;
    }

    static IEnumerable<(IElement Cell, int At)> Placed(IHtmlTableRowElement row)
    {
        var at = 0;
        foreach (var cell in row.Cells) { yield return (cell, at); at += Math.Clamp(cell is IHtmlTableCellElement c ? c.ColumnSpan : 1, 1, 100); }
    }
}

/// <summary>Stay: the box that keeps somebody signed in. Person: what only a person can answer in the form. Proof: the page with a question to which the password is the answer, for a site that doesn't want the password itself.</summary>
public sealed record SiteDoor(string Page, string? Form, string User, string Password, string? Code, string? CodePage, string? SignedIn, string? Person = null, string? Proof = null, string? Stay = null);

/// <summary>A site file: movo's own small text format that says how one site works. docs/site-files.md explains every line. It is only text, and it may only talk to the one site it names.</summary>
public sealed partial record SiteText(
    string Name, Uri Address, IReadOnlyList<Uri> Others, Protocol Protocol, bool Movies, bool Series, string? Language, SiteAccess Access, SiteWay Way, SiteDoor? SignIn,
    string Search, string? Send, string MovieWord, string SeriesWord, string Rows, IReadOnlyDictionary<string, Pick> Row, string? DateFormat, string? Nothing, Pick? Download, ShareRule? Rule, int? PerDay, TimeSpan Wait,
    string? About, string? Speaks, string? Lasts, bool Checks, string? ByImdb = null, string? Program = null, string? KnownBy = null, bool Gazelle = false) : ISiteText
{
    public SiteView View(string id) => Book.View(this, id);

    sealed record Line(int Number, string Key, string Value, List<Line> Under);

    static readonly Dictionary<string, string[]> Known = new()
    {
        [""] = ["site", "about", "address", "other-addresses", "speaks", "kind", "has", "language", "joining", "lets-in", "sign-in", "search", "each-result", "nothing-found", "download-link", "keep-sharing", "searches-a-day", "wait", "lasts", "browser-check", "program", "known-by", "answers"],
        ["sign-in"] = ["form", "name", "password", "code", "code-page", "signed-in", "person", "proof", "stay"],
        ["search"] = ["send", "movies", "series", "by-imdb"],
        ["each-result"] = ["name", "link", "page", "size", "sharing", "added", "date-format"],
    };

    [GeneratedRegex(@"\{(\w+)\}")] private static partial Regex Places();
    static readonly string[] Fillable = ["words", "title", "part", "kind", "season", "episode", "imdb", "year", "key"];

    static Problem Bad(int line, string text) => new("site-file", line > 0 ? $"Line {line}: {text}" : text, "file");

    public static SiteText Read(string text)
    {
        if (text.Length > 20_000) throw Bad(0, "This file is too long for a site file.");
        var top = Cut(text);
        // What many sites have in common stands in one place, so that a repair there mends them all
        if (top.FirstOrDefault(l => l.Key == "program") is { } runs)
        {
            var shared = Programs.Text(runs.Value) ?? throw Bad(runs.Number, $"movo doesn't know this program. It knows {string.Join(", ", Programs.Names)}.");
            var asks = top.FirstOrDefault(l => l.Key == "lets-in")?.Value.ToLowerInvariant() ?? "name and password";
            top.AddRange(Cut(shared).Where(s => top.All(l => l.Key != s.Key) && (s.Key != "sign-in" || asks == "name and password")));
        }

        var by = top.ToDictionary(l => l.Key);
        string? Get(string key) => by.GetValueOrDefault(key)?.Value is { Length: > 0 } v ? v : null;
        Line Need(string key, string what) => by.GetValueOrDefault(key) is { Value.Length: > 0 } l ? l : throw Bad(0, $"The line \"{key}:\" is missing. It says {what}.");
        T Choice<T>(string key, T usual, params (string Word, T Is)[] all)
        {
            if (by.GetValueOrDefault(key) is not { Value.Length: > 0 } l) return usual;
            foreach (var (word, value) in all) if (word == l.Value.ToLowerInvariant()) return value;
            throw Bad(l.Number, $"\"{key}\" can be {string.Join(", ", all.Select(a => $"\"{a.Word}\""))}.");
        }

        var name = Need("site", "what the site is called");
        if (name.Value.Length > 60) throw Bad(name.Number, "The name is too long.");
        var where = Need("address", "where the site is");
        var way = Choice("lets-in", SiteWay.Nothing, ("nothing", SiteWay.Nothing), ("key", SiteWay.Key), ("name and password", SiteWay.Login), ("cookie", SiteWay.Cookie));
        var home = Home(where, where.Value, way);
        var others = by.GetValueOrDefault("other-addresses") is { } more ? more.Value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(a => Home(more, a, way)).ToList() : [];

        // Every address in the file has to be on the site itself. This is what keeps a password where it belongs
        string Own(Line l, string value)
        {
            if (!Uri.TryCreate(home, Places().Replace(value, "x"), out var at) || at.Scheme != home.Scheme || at.Host != home.Host || at.Port != home.Port)
                throw new Problem("other-address", $"It says it describes {home.Host}, but it would send {(way is SiteWay.Nothing ? "movo" : way is SiteWay.Login ? "your password" : "your sign-in")} to {(at is { Host.Length: > 0 } ? at.Host : "another address")}. A site file may only talk to its own site.", "file");
            foreach (Match m in Places().Matches(value)) if (!Fillable.Contains(m.Groups[1].Value)) throw Bad(l.Number, $"movo doesn't know {m.Value}. It can fill in {string.Join(", ", Fillable.Select(f => $"{{{f}}}"))}.");
            return value;
        }

        SiteDoor? form = null;
        if (way is SiteWay.Login)
        {
            var l = Need("sign-in", "where the sign-in page is");
            string? U(string key) => l.Under.FirstOrDefault(u => u.Key == key)?.Value;
            foreach (var key in new[] { "form", "signed-in", "person" }) if (l.Under.FirstOrDefault(u => u.Key == key) is { } s) Selector(s, s.Value);
            form = new(Own(l, l.Value), U("form"), U("name") ?? "username", U("password") ?? "password", U("code"), l.Under.FirstOrDefault(u => u.Key == "code-page") is { } c ? Own(c, c.Value) : null, U("signed-in"), U("person"), l.Under.FirstOrDefault(u => u.Key == "proof") is { } q ? Own(q, q.Value) : null, U("stay"));
        }
        else if (by.GetValueOrDefault("sign-in") is { } extra) throw Bad(extra.Number, "\"sign-in\" is only for sites that let you in with \"name and password\".");

        var speaks = Choice<string?>("speaks", null, ("newznab", "newznab"), ("torznab", "torznab"));
        var about = Get("about") is { Length: <= 120 } said ? said : by.GetValueOrDefault("about") is { Value.Length: > 120 } much ? throw Bad(much.Number, "This is too long. A few words are enough.") : null;
        var lasts = Get("lasts") is null ? null : Regex.IsMatch(Get("lasts")!, @"^\d{1,3} (day|week|month)s?$") ? Get("lasts") : throw Bad(by["lasts"].Number, "Write it like \"30 days\".");
        var checks = Choice("browser-check", false, ("yes", true), ("no", false));
        var has = Get("has")?.ToLowerInvariant() ?? "movies, series";
        var (movies, series) = (has.Contains("movie"), has.Contains("series"));
        if (!movies && !series) throw Bad(by["has"].Number, "\"has\" can be \"movies\", \"series\", or both with a comma between them.");
        if (Get("language") is { } spoken && Languages.Of(spoken) is null) throw Bad(by["language"].Number, $"movo doesn't know the language \"{spoken}\". Write its English name.");
        var (language, access) = (Get("language") is { } lang ? Languages.Of(lang) : null, Choice("joining", way is SiteWay.Nothing ? SiteAccess.Open : SiteAccess.Members, ("open to everyone", SiteAccess.Open), ("free account", SiteAccess.Free), ("members only", SiteAccess.Members)));
        var (rule, most, wait) = (Sharing(by.GetValueOrDefault("keep-sharing")), Count(by.GetValueOrDefault("searches-a-day")), Pause(by.GetValueOrDefault("wait")));

        // The two open standards say themselves how to search and what a result is
        if (speaks is not null)
        {
            if (way is SiteWay.Login or SiteWay.Cookie) throw Bad(by["lets-in"].Number, "A site with Newznab or Torznab lets movo in with a \"key\", or with \"nothing\".");
            foreach (var key in new[] { "search", "each-result", "nothing-found", "download-link" }) if (by.GetValueOrDefault(key) is { } spare) throw Bad(spare.Number, $"With \"speaks: {speaks}\" movo knows this already. Take \"{key}\" out.");
            return new(name.Value, home, others, speaks == "newznab" ? Protocol.Usenet : Protocol.Torrent, movies, series, language, access, way, null, "", null, "", "", "", new Dictionary<string, Pick>(), null, null, null, rule, most, TimeSpan.Zero, about, speaks, null, false);
        }

        var search = Need("search", "which page searches");
        Own(search, search.Value);
        var send = search.Under.FirstOrDefault(u => u.Key == "send");
        if (send is not null) Own(send, $"/?{send.Value}");
        var number = search.Under.FirstOrDefault(u => u.Key == "by-imdb");
        if (number is not null && !Own(number, number.Value).Contains("{imdb}")) throw Bad(number.Number, "This search has no {imdb}. That is where the number goes.");
        if (!$"{search.Value}{send?.Value}".Contains("{words}") && !$"{search.Value}{send?.Value}".Contains("{title}")) throw Bad(search.Number, "The search has no {words}. That is where the title goes.");
        if (way is SiteWay.Key && !$"{search.Value}{send?.Value}".Contains("{key}")) throw Bad(search.Number, "The search has no {key}, so the site wouldn't know who asks.");

        // What the answers of this program look like is always the same
        if (Choice("answers", false, ("gazelle", true)))
        {
            foreach (var key in new[] { "each-result", "nothing-found", "download-link" }) if (by.GetValueOrDefault(key) is { } spare) throw Bad(spare.Number, $"With \"answers: gazelle\" movo knows this already. Take \"{key}\" out.");
            return new(name.Value, home, others, Protocol.Torrent, movies, series, language, access, way, form, search.Value, send?.Value, "", "", "", new Dictionary<string, Pick>(), null, null, null, rule, most, wait, about, null, lasts, checks, number?.Value, by.GetValueOrDefault("program")?.Value, Get("known-by"), true);
        }

        var rows = Need("each-result", "what one line of the results is");
        Selector(rows, rows.Value);
        var picks = rows.Under.Where(u => u.Key != "date-format").ToDictionary(u => u.Key, u => Picked(u, u.Key is "link" or "page" ? "href" : null));
        if (!picks.ContainsKey("name")) throw Bad(rows.Number, "\"each-result\" needs a line \"name:\" that says where the name is.");
        var button = by.GetValueOrDefault("download-link") is { } b ? Picked(b, "href") : null;
        if (!picks.ContainsKey("link") && !(picks.ContainsKey("page") && button is not null)) throw Bad(rows.Number, "\"each-result\" needs a line \"link:\" to the file. If the file is only on the result's own page, give \"page:\" there and \"download-link:\" below.");
        if (by.GetValueOrDefault("nothing-found") is { } none) Selector(none, none.Value);

        return new(name.Value, home, others, Choice("kind", Protocol.Torrent, ("torrents", Protocol.Torrent), ("usenet", Protocol.Usenet)), movies, series, language, access, way, form,
            search.Value, send?.Value, search.Under.FirstOrDefault(u => u.Key == "movies")?.Value ?? "movies", search.Under.FirstOrDefault(u => u.Key == "series")?.Value ?? "series", rows.Value, picks,
            rows.Under.FirstOrDefault(u => u.Key == "date-format")?.Value, Get("nothing-found"), button, rule, most, wait, about, null, lasts, checks, number?.Value, by.GetValueOrDefault("program")?.Value, Get("known-by"));
    }

    /// <summary>The top lines of one text, and those of another it doesn't have. This is how many sites of the list share one description of their program.</summary>
    public static string With(string text, string more)
    {
        static List<(string Key, string All)> Parts(string t)
        {
            List<(string, string)> parts = [];
            foreach (var line in t.ReplaceLineEndings("\n").Split('\n'))
            {
                if (line.Length > 0 && line[0] is not (' ' or '\t' or '#') && line.IndexOf(':') is > 0 and var c) parts.Add((line[..c].Trim().ToLowerInvariant(), line));
                else if (parts.Count > 0 && line.Trim().Length > 0) parts[^1] = (parts[^1].Item1, $"{parts[^1].Item2}\n{line}");
            }

            return parts;
        }

        var own = Parts(text);
        return string.Join('\n', own.Concat(Parts(more).Where(m => own.All(o => o.Key != m.Key))).Select(p => p.All)) + "\n";
    }

    static List<Line> Cut(string text)
    {
        var top = new List<Line>();
        var number = 0;
        foreach (var raw in text.ReplaceLineEndings("\n").Split('\n'))
        {
            number++;
            // A # begins a remark at the start of a line or after two spaces, because selectors have it too
            var line = Regex.Replace(raw.Replace("\t", "  "), @"(^|\s{2,})#.*$", "").TrimEnd();
            if (line.Length == 0) continue;
            var inside = line[0] == ' ';
            var colon = line.IndexOf(':');
            if (colon < 0) throw Bad(number, "This line has no colon. Every line is a word, a colon, and what it is.");
            var (key, value) = (line[..colon].Trim().ToLowerInvariant(), line[(colon + 1)..].Trim());
            var above = inside ? top.LastOrDefault() ?? throw Bad(number, "This line begins with spaces, but there is nothing above it that it could belong to.") : null;
            var known = Known.GetValueOrDefault(above?.Key ?? "") ?? throw Bad(number, $"\"{above!.Key}\" has no lines of its own. Take the spaces at the beginning away.");
            if (!known.Contains(key)) throw Bad(number, $"movo doesn't know \"{key}\" here. It knows {string.Join(", ", known)}.");
            var list = above?.Under ?? top;
            if (list.Any(l => l.Key == key)) throw Bad(number, $"\"{key}\" is there twice.");
            list.Add(new(number, key, value, []));
        }

        return top;
    }

    static Uri Home(Line l, string value, SiteWay way)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var at) || at.Scheme is not ("http" or "https") || at.UserInfo.Length > 0) throw Bad(l.Number, "This isn't a whole address. It looks like https://tidepool.example.");
        var near = at.IsLoopback || IPAddress.TryParse(at.Host, out var ip) && !Lines.IsPublic(ip);
        if (at.Scheme == "http" && !near && way is not SiteWay.Nothing) throw Bad(l.Number, "The address begins with http, so others could read your sign-in on its way. Use the one with https.");
        return at.AbsolutePath.EndsWith('/') ? new(at.GetLeftPart(UriPartial.Path)) : new(at.GetLeftPart(UriPartial.Path) + "/");
    }

    static void Selector(Line l, string value)
    {
        try { new HtmlParser().ParseDocument("").QuerySelector(value); }
        catch (DomException) { throw Bad(l.Number, $"\"{value}\" isn't a selector movo can use. It is written like in CSS, such as td.name a."); }
    }

    [GeneratedRegex(@"\s+or\s+(?![^\[]*\])")] private static partial Regex Either();

    static Pick Picked(Line l, string? usual) => Either().Split(l.Value).Reverse().Aggregate((Pick?)null, (next, value) => One(l, value.Trim(), usual) with { Or = next })!;

    static Pick One(Line l, string value, string? usual)
    {
        string? under = null;
        if (value.StartsWith("under ", StringComparison.Ordinal))
        {
            var parts = value[6..].Split(" then ", 2, StringSplitOptions.TrimEntries);
            Selector(l, under = parts[0]);
            value = parts.Length > 1 ? parts[1] : "";
        }

        var at = value.LastIndexOf('@');
        // [title="a@b"] is a selector too
        var (selector, attribute) = at >= 0 && value.IndexOf(']', at) < 0 ? (value[..at].Trim(), value[(at + 1)..].Trim()) : (value, usual);
        if (selector.Length > 0) Selector(l, selector);
        else if (attribute is null && under is null) throw Bad(l.Number, "It is empty.");
        return new(selector, attribute, under);
    }

    static ShareRule? Sharing(Line? l)
    {
        if (l is null) return null;
        var (ratio, days) = (Regex.Match(l.Value, @"ratio (\d+(?:\.\d+)?)"), Regex.Match(l.Value, @"(\d+(?:\.\d+)?) (day|hour)"));
        if (!ratio.Success && !days.Success) throw Bad(l.Number, "Write it like \"ratio 1 or 5 days\".");
        return new(ratio.Success ? Rss.Decimal(ratio.Groups[1].Value) : null, days.Success ? Rss.Decimal(days.Groups[1].Value) / (days.Groups[2].Value == "hour" ? 24 : 1) : null);
    }

    static int? Count(Line? l) => l is null ? null : int.TryParse(l.Value, out var n) && n is > 0 and < 1_000_000 ? n : throw Bad(l.Number, "This has to be a number.");

    static TimeSpan Pause(Line? l) => l is null ? TimeSpan.FromSeconds(1) : Regex.Match(l.Value, @"^(\d{1,2}(?:\.\d+)?) seconds?$") is { Success: true } m ? TimeSpan.FromSeconds(Rss.Decimal(m.Groups[1].Value)!.Value) : throw Bad(l.Number, "Write it like \"2 seconds\".");

    /// <summary>Puts the words into an address or a form.</summary>
    public static string Fill(string text, IReadOnlyDictionary<string, string> values) => Places().Replace(text, m => Uri.EscapeDataString(values.GetValueOrDefault(m.Groups[1].Value) ?? "").Replace("%20", "+"));
}
