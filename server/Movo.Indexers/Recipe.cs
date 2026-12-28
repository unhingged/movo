using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using AngleSharp.Css.Parser;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>What movo needs to know of a site before it is asked, whichever of the two kinds of site files says it.</summary>
public interface ISiteText
{
    string Name { get; }
    Uri Address { get; }
    IReadOnlyList<Uri> Others { get; }
    Protocol Protocol { get; }
    /// <summary>The open standard it speaks, or null.</summary>
    string? Speaks { get; }
    int? PerDay { get; }
    /// <summary>Addresses it had once.</summary>
    IReadOnlyList<Uri> Once => [];
    /// <summary>It runs UNIT3D and lets movo in with a key. movo's own reader for that program knows more than any file.</summary>
    bool Unit3d => false;
    SiteView View(string id);
}

/// <summary>A file of either kind.</summary>
public static class AnyFile
{
    public static ISiteText Read(string text) => Recipe.Is(text) ? Recipe.Known(text) : SiteText.Read(text);
}

/// <summary>The same without how it is read. The whole list would take a lot of memory otherwise.</summary>
public sealed record Brief(string Name, Uri Address, IReadOnlyList<Uri> Others, IReadOnlyList<Uri> Once, Protocol Protocol, string? Speaks, int? PerDay, bool Unit3d, SiteView Seen) : ISiteText
{
    public SiteView View(string id) => Seen with { Id = id };
}

/// <summary>What a setting of a file is for movo. Name, password, key, cookie and code have their own places, and everything else is a field of the site.</summary>
public enum Use { User, Password, Key, Cookie, Code, Agent, Field, Nothing }

public sealed record Setting(string Name, Use Use, SiteField Field);

/// <summary>
/// Where one thing stands in a line of the results. Fixed: what it always is. Without: what is taken out before it is read. Cases: what it is when something else is there.
/// Before: it is in the answer to the question that comes before the download.
/// </summary>
public sealed record Find(Template? Fixed, Template? Where, string? Attribute, string? Without, IReadOnlyList<(string Is, Template Then)> Cases, IReadOnlyList<Filter> Filters, bool Optional, Template? Usual, bool Before)
{
    public IEnumerable<string> Uses => new[] { Fixed, Where, Usual }.OfType<Template>().Concat(Cases.Select(c => c.Then)).Concat(Filters.SelectMany(f => f.With)).SelectMany(t => t.Uses);
}

public enum Knock { Form, Post, Get, Cookie, Once }

/// <summary>How somebody gets in. Wrong: what a page says that didn't let them. In: what only somebody who is signed in sees.</summary>
public sealed record Entry(
    Knock Way, Template Path, Template? To, string Form, bool ByPlace, IReadOnlyList<(string Name, Template Value)> Sends, IReadOnlyList<(string Name, Find Where)> Reads, IReadOnlyList<(string Name, Find Where)> InAddress,
    IReadOnlyList<string> Cookies, IReadOnlyDictionary<string, Template> Headers, string? Picture, IReadOnlyList<(string Where, Find? Says)> Wrong, Template? Look, string? In);

public enum Speech { Page, Json, Xml }

/// <summary>One address to ask. Only and Not are the kinds of the site it is for.</summary>
public sealed record Way(Template Path, bool Post, bool Follow, IReadOnlyList<(string Name, Template Value)> Sends, IReadOnlyList<string>? Only, bool Not, Speech Speech, string? Nothing);

/// <summary>What a line of the results is. After: how many more belong to each. Day: a line above that says when. Inside: where in a line the release is, and with Many several of them.</summary>
public sealed record ResultRows(Template Where, int After, Find? Day, string? Inside, bool Many, Find? Count);

public sealed record Before(Template? Path, Find? Where, bool Post, IReadOnlyList<(string Name, Template Value)> Sends, string Between);

public sealed record Fetching(bool Post, IReadOnlyDictionary<string, Template>? Headers, Before? Before, IReadOnlyList<Find> Links, (Find Hash, Find Title)? Hash);

/// <summary>A kind the site sorts by, and the number the open standards have for it.</summary>
public sealed record Kind(string Id, int Number, string? Says, bool Usual);

/// <summary>
/// A file of the public list that says how one site works, in the YAML format many people keep up together. movo reads it while it runs and keeps none of its own. It is written
/// by strangers, so it is only a description: what somebody typed goes to the site itself, whatever the file says, and <see cref="Web"/> sees to that once more.
/// Written from the public description of the format.
/// </summary>
public sealed partial class Recipe : ISiteText
{
    public const string NoLock = "Its address has no encryption, so movo doesn't send a sign-in there.", AtHome = "This is a program for your own network and not a site. Add it by its address, with Torznab.",
        Unknown = "The list describes it in a way this version of movo can't read yet.", Apart = "It wants the sign-in at another address than its own, so movo doesn't send one there.";

    [GeneratedRegex(@"^https?://(?<host>(?:[^/{}]|\{\{.*?\}\})+)", RegexOptions.IgnoreCase)] private static partial Regex Host();
    [GeneratedRegex(@"\bUNIT3D\b|api/torrents/filter")] private static partial Regex Unit();
    [GeneratedRegex("<a\\b[^>]*?href=\"https?://(?<host>[^/\"]+)[^\"]*\"[^>]*>(?<text>.*?)</a>", RegexOptions.IgnoreCase | RegexOptions.Singleline)] private static partial Regex Link();
    [GeneratedRegex(@"<\s*(?:br|/?p|/?li|/?[ou]l|/?div)\b[^>]*>", RegexOptions.IgnoreCase)] private static partial Regex Break();
    [GeneratedRegex("<[^>]*>")] private static partial Regex Tag();

    public required string Id { get; init; }
    public required string Name { get; init; }
    public required Uri Address { get; init; }
    public required IReadOnlyList<Uri> Others { get; init; }
    /// <summary>Addresses it had once. Whoever still has one of these gets the usual one.</summary>
    public required IReadOnlyList<Uri> Once { get; init; }
    public required SiteAccess Access { get; init; }
    public required Encoding Letters { get; init; }
    public CultureInfo? Spoken { get; private init; }
    public string? Language { get; private init; }
    /// <summary>What it is there for, when that is more than films and series.</summary>
    public string? For { get; private init; }
    public TimeSpan Wait { get; private init; }
    public IReadOnlyList<Setting> Settings { get; private init; } = [];
    public IReadOnlyList<Kind> Kinds { get; private init; } = [];
    public IReadOnlyDictionary<string, IReadOnlySet<string>> Modes { get; private init; } = new Dictionary<string, IReadOnlySet<string>>();
    public SiteWay Lets { get; private init; }
    public bool Checks { get; private init; }

    public Entry? Entry { get; private set; }
    public IReadOnlyList<Way> Ways { get; private set; } = [];
    public bool SendsEmpty { get; private set; }
    public IReadOnlyDictionary<string, Template> Headers { get; private set; } = new Dictionary<string, Template>();
    public IReadOnlyList<Filter> Words { get; private set; } = [];
    public IReadOnlyList<Filter> Body { get; private set; } = [];
    /// <summary>What an answer says when it is no list of results.</summary>
    public IReadOnlyList<(string Where, Find? Says)> Wrong { get; private set; } = [];
    public ResultRows? Rows { get; private set; }
    public IReadOnlyList<(string Name, bool Adds, Find Where)> Fields { get; private set; } = [];
    public Fetching? Fetching { get; private set; }
    public ShareRule? Rule { get; private set; }
    public string? NotReady { get; private set; }
    /// <summary>Why, for the log.</summary>
    public string? Why { get; private set; }
    public bool Unit3d { get; private set; }

    public Protocol Protocol => Protocol.Torrent;
    public string? Speaks => null;
    public int? PerDay => null;
    public bool Movies => Kinds.Any(k => k.Number is >= 2000 and < 3000);
    /// <summary>Sport alone makes no series.</summary>
    public bool Series => Kinds.Any(k => k.Number is >= 5000 and < 6000 and not 5060);
    /// <summary>Something is typed for it that nobody else may see.</summary>
    public bool Secret => Settings.Any(s => s.Use is not (Use.Field or Use.Nothing or Use.Agent) || s.Field.Kind is FieldKind.Secret);

    static readonly ConcurrentDictionary<string, Recipe> read = new();

    /// <summary>The same file again costs nothing.</summary>
    public static Recipe Known(string text)
    {
        if (read.TryGetValue(text, out var there)) return there;
        if (read.Count > 300) read.Clear();
        return read[text] = Read(text);
    }

    public Brief Brief() => new(Name, Address, Others, Once, Protocol, Speaks, PerDay, Unit3d, View(Id));

    [GeneratedRegex(@"^links:\s*(?:#.*)?$", RegexOptions.Multiline)] private static partial Regex Marked();

    /// <summary>Whether a text is one of these and not a site file of movo's own.</summary>
    public static bool Is(string text) => Marked().IsMatch(text);

    static Problem Bad(string text) => new("site-file", text, "file");

    public static Recipe Read(string text)
    {
        var top = Yaml.Read(text);
        string Need(string name) => top[name].Text?.Trim() is { Length: > 0 and < 300 } said ? said : throw Bad($"It has no usable {name}.");
        var (id, name) = (Need("id"), Need("name"));
        var settings = top["settings"].Is ? [.. top["settings"].List.Select(s => One(s, top)).OfType<Setting>()] : new List<Setting> { Usual(Use.User), Usual(Use.Password) };
        var lets = top["login"]["method"].Text == "cookie" ? SiteWay.Cookie : settings.Any(s => s.Use is Use.Password) ? SiteWay.Login : settings.Any(s => s.Use is Use.Key) ? SiteWay.Key : settings.Any(s => s.Use is Use.Cookie) ? SiteWay.Cookie : SiteWay.Nothing;
        // Without a password a name is only one more field
        if (lets is not SiteWay.Login) settings = [.. settings.Select(s => s.Use is Use.User ? s with { Use = Use.Field } : s)];
        var typed = lets is not SiteWay.Nothing || settings.Any(s => s.Field.Kind is FieldKind.Secret);

        List<Uri> links = [.. Links(top["links"])], once = [.. Links(top["legacylinks"])];
        if (links.Count == 0) throw Bad("It has no address.");
        var (atHome, noLock) = (links.All(IsHome), typed && links.All(l => l.Scheme != "https"));
        links = [.. links.Where(l => atHome || !IsHome(l) && (noLock || !typed || l.Scheme == "https"))];

        List<Kind> kinds = [.. top["caps"]["categorymappings"].List.Select(c => (Id: c["id"].Text, Is: Number(c["cat"].Text), Says: c["desc"].Text, Usual: c["default"].Yes))
            .Concat(top["caps"]["categories"].Under.Select(c => (Id: (string?)c.Key, Is: Number(c.Value.Text), Says: (string?)null, Usual: false))).Where(c => c.Id is not null && c.Is > 0).Select(c => new Kind(c.Id!, c.Is, c.Says, c.Usual)).Take(1000)];
        var culture = Culture(top["language"].Text);
        var recipe = new Recipe
        {
            Id = id, Name = name.Length > 60 ? name[..60] : name, For = What(top["description"].Text), Address = links[0], Others = links[1..], Once = once, Settings = settings, Kinds = kinds, Lets = lets, Spoken = culture,
            Access = top["type"].Text switch { "public" => SiteAccess.Open, "private" => SiteAccess.Members, _ => SiteAccess.Free },
            Letters = Indexers.Letters.Named(top["encoding"].Text) ?? Encoding.UTF8, Wait = TimeSpan.FromSeconds(Math.Clamp(top["requestDelay"].Number ?? 0, typed ? 1 : 0.5, 30)),
            Language = culture is null ? null : Languages.OfCode(culture.TwoLetterISOLanguageName) ?? (culture.IsNeutralCulture ? culture : culture.Parent).EnglishName,
            Modes = top["caps"]["modes"].Under.ToDictionary(m => m.Key, m => (IReadOnlySet<string>)m.Value.Texts.ToHashSet()), Checks = top["settings"].List.Any(s => s["type"].Text == "info_flaresolverr"),
        };
        if (!recipe.Movies && !recipe.Series) return recipe;
        try { recipe.How(top); }
        catch (NotSupportedException e) { (recipe.NotReady, recipe.Why) = (Unknown, e.Message); }
        if (atHome) recipe.NotReady = AtHome;
        else if (noLock) recipe.NotReady = NoLock;
        return recipe;
    }

    static IEnumerable<Uri> Links(Yaml from) => from.Texts.Take(100).Select(l => Uri.TryCreate(l.Trim().TrimEnd('/') + "/", UriKind.Absolute, out var at) && at.Scheme is "http" or "https" && at.UserInfo.Length == 0 && at.Host.Length > 0 ? at : null).OfType<Uri>();

    static bool IsHome(Uri at) => at.IsLoopback || !at.Host.Contains('.') || at.Host.EndsWith(".local", StringComparison.OrdinalIgnoreCase) || at.Host.EndsWith(".lan", StringComparison.OrdinalIgnoreCase) || IPAddress.TryParse(at.Host, out var ip) && !Lines.IsPublic(ip);

    [GeneratedRegex(@"\b(?:tracker|site|index|indexer)s?\s+for\s+(?<what>.+?)\.?\s*$", RegexOptions.IgnoreCase | RegexOptions.Singleline)] private static partial Regex Purpose();
    [GeneratedRegex(@"[\s/,&+]+|\band\b")] private static partial Regex Between();
    static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase) { "", "movies", "movie", "films", "tv", "series", "shows", "general", "hd", "uhd", "0day", "all", "kinds", "of", "content", "torrents", "everything", "music", "games", "books", "xxx" };

    static string? What(string? description)
    {
        if (description is null || Purpose().Match(description) is not { Success: true } m || m.Groups["what"].Value is not { Length: < 80 } what || Between().Split(what).All(Common.Contains)) return null;
        what = string.Join(' ', what.Split(' ').Select(w => w.Length > 3 && w.Any(char.IsLetter) && w == w.ToUpperInvariant() ? w.ToLowerInvariant() : w));
        return char.ToUpperInvariant(what[0]) + what[1..];
    }

    static CultureInfo? Culture(string? code)
    {
        try { return code is { Length: >= 2 and < 12 } ? CultureInfo.GetCultureInfo(code) : null; }
        catch (CultureNotFoundException) { return null; }
    }

    // ---------- What a person is asked ----------

    static readonly string[] Keys = ["apikey", "api_key", "apitoken", "api_token", "token", "rsskey", "passkey", "key"];

    static Setting Usual(Use use) => new(use is Use.User ? "username" : "password", use, new("", "", FieldKind.Text, null, null, true));

    static Setting? One(Yaml s, Yaml top)
    {
        if (s["name"].Text is not { Length: > 0 and < 60 } name) return null;
        var (type, low) = (s["type"].Text ?? "text", name.ToLowerInvariant());
        if (type.StartsWith("info", StringComparison.Ordinal))
            return type == "info" && s["default"].Text is { Length: > 0 } note ? new(name, Use.Nothing, new(name, Short(s["label"].Text ?? ""), FieldKind.Note, null, null, SignIn().IsMatch(low), Plain(note))) : null;
        var label = Short(s["label"].Text ?? name);
        if (type == "checkbox") return new(name, Use.Field, new(name, label, FieldKind.Switch, s["default"].Yes ? "true" : "false", null, false));
        if (type == "select")
        {
            IReadOnlyList<FieldChoice> all = [.. s["options"].Under.Take(300).Select(o => new FieldChoice(o.Key, Short(o.Value.Text ?? o.Key)))];
            return new(name, Use.Field, new(name, label, FieldKind.Choice, s["default"].Text is { } start && all.Any(a => a.Id == start) ? start : all.FirstOrDefault()?.Id, all, false));
        }

        var key = Keys.FirstOrDefault(k => top["settings"].List.Any(o => o["name"].Text == k && !(o["type"].Text ?? "text").StartsWith("info", StringComparison.Ordinal)));
        var use = low switch { "username" or "user" or "email" => Use.User, "password" or "pass" => Use.Password, "cookie" => Use.Cookie, "2facode" or "2fa_code" or "2fa" => Use.Code, "useragent" => Use.Agent, _ => name == key ? Use.Key : Use.Field };
        var secret = type == "password" || SignIn().IsMatch(low) || top["login"]["method"].Text == "oneurl" && low == "oneurl";
        var start2 = s["default"].Text;
        return new(name, use, new(name, label, secret ? FieldKind.Secret : FieldKind.Text, secret ? null : start2 ?? "", null, secret && !low.Contains("2fa")));
    }

    [GeneratedRegex("key|pass|pin$|token|2fa|cookie")] private static partial Regex SignIn();

    static string Short(string s) => Plain(s) is var p && p.Length > 120 ? p[..120] : p;

    /// <summary>A note without its markup. A link becomes its words and the name of the site it leads to.</summary>
    static string Plain(string html)
    {
        var text = Link().Replace(html, m => Tag().Replace(m.Groups["text"].Value, "") is var words && words.Contains(m.Groups["host"].Value, StringComparison.OrdinalIgnoreCase) ? words : $"{words} ({m.Groups["host"].Value})");
        text = Break().Replace(text, "\n");
        text = WebUtility.HtmlDecode(Tag().Replace(text, ""));
        text = string.Join('\n', text.Split('\n').Select(l => Regex.Replace(l, @"\s+", " ").Trim()).Where(l => l.Length > 0));
        return text.Length > 2000 ? text[..2000] : text;
    }

    // ---------- How it is asked ----------

    void How(Yaml top)
    {
        var (login, search) = (top["login"], top["search"]);
        Headers = Heads(search["headers"]);
        SendsEmpty = search["allowEmptyInputs"].Yes;
        (Words, Body) = (Filter.All(search["keywordsfilters"]), Filter.All(search["preprocessingfilters"]));
        Wrong = Errors(search["error"]);
        if (login.Is) Entry = In(login);
        var shared = Sends(search["inputs"]);
        IEnumerable<Yaml> paths = search["path"].Text is not null ? [search, .. search["paths"].List] : search["paths"].List;
        Ways = [.. paths.Take(20).Select(p =>
        {
            var (own, only) = (ReferenceEquals(p, search) ? [] : Sends(p["inputs"]), p["categories"].Texts);
            var speech = p["response"]["type"].Text switch { null or "html" => Speech.Page, "json" => Speech.Json, "xml" => Speech.Xml, var other => throw new NotSupportedException($"movo doesn't read {other}") };
            return new Way(new(p["path"].Text ?? ""), p["method"].Text?.ToLowerInvariant() == "post", p["followredirect"].Yes, p["inheritinputs"].Text is "false" ? own : [.. shared, .. own], only.Count == 0 ? null : [.. only.Where(c => c != "!")], only is ["!", ..], speech, p["response"]["noResultsMessage"].Is ? p["response"]["noResultsMessage"].Text ?? "" : null);
        })];
        if (Ways.Count == 0) throw Bad("It doesn't say where to search.");
        var rows = search["rows"];
        Rows = new(new(rows["selector"].Text ?? throw Bad("It doesn't say what a line of the results is.")), int.TryParse(rows["after"].Text, out var after) ? Math.Clamp(after, 0, 20) : 0, rows["dateheaders"].Is ? Where(rows["dateheaders"]) : null,
            rows["attribute"].Text, rows["multiple"].Yes, rows["count"].Is ? Where(rows["count"]) : null);
        // They only leave lines out that aren't about the title, and movo looks at every name itself
        Filter.All(rows["filters"]);
        Fields = [.. search["fields"].Under.Take(200).Select(f => (f.Key.Split('|'), Where(f.Value)) is var (parts, at) ? (parts[0], parts.Contains("append"), at with { Optional = at.Optional || parts.Contains("optional") || AlwaysOptional.Contains(parts[0]) }) : default)];
        if (Fields.All(f => f.Name != "title") || !Fields.Any(f => f.Name is "download" or "magnet" or "infohash")) throw Bad("It doesn't say where the name or the file of a result is.");
        // A mistake shows here and not in the middle of a search. A place with something to fill in can only be looked at then
        foreach (var place in Fields.SelectMany(f => new[] { f.Where.Where, f.Where.Without is { } gone ? new Template(gone) : null }.Concat(f.Where.Cases.Where(c => c.Is != "*" && Ways[0].Speech is not Speech.Json).Select(c => new Template(c.Is)))).Append(Rows.Where).OfType<Template>().Where(t => t.Uses.Count == 0))
            if (Ways[0].Speech is Speech.Json) Sane(place.Source); else Css(place.Source);
        if (top["download"] is { Is: true } d) Fetching = new(d["method"].Text == "post", d["headers"].Is ? Heads(d["headers"]) : null,
            d["before"] is { Is: true } b ? new(b["path"].Text is { } path ? new(path) : null, b["pathselector"].Is ? Where(b["pathselector"]) : null, b["method"].Text == "post", Sends(b["inputs"]), b["queryseparator"].Text ?? "&") : null,
            [.. d["selectors"].List.Take(20).Select(Where)], d["infohash"] is { Is: true } h ? (Where(h["hash"]) with { Before = h["usebeforeresponse"].Yes }, Where(h["title"]) with { Before = h["usebeforeresponse"].Yes }) : null);
        Rule = Always("minimumratio") is var ratio && Always("minimumseedtime") is var time && (ratio ?? time) is not null ? new(ratio, time / 86400) : null;
        Unit3d = Lets is SiteWay.Key && Ways is [{ Speech: Speech.Json, Path.Source: var only2 }] && only2.TrimStart('/') == "api/torrents/filter" && Settings.All(s => s.Use is not Use.Field || s.Field.Kind is not FieldKind.Secret);

        double? Always(string field) => Fields.FirstOrDefault(f => f.Name == field).Where is { Fixed: { Uses.Count: 0 } said } && Rss.Decimal(said.Source) is > 0 and var n ? n : null;

        // Where something somebody typed goes. Whatever is filled in at a host is looked at again when it is
        foreach (var at in Asked()) if (Secret && at is { } host && !Address.Host.Equals(host, StringComparison.OrdinalIgnoreCase) && !Belongs(host, Address)) { NotReady = Apart; Why = host; }
    }

    /// <summary>Whether something with this name goes out with a question.</summary>
    public bool Fills(string name) => Ways.SelectMany(w => w.Sends.Select(s => s.Value).Append(w.Path)).Concat(Words.SelectMany(f => f.With)).Any(t => t.Uses.Any(u => u.StartsWith(name, StringComparison.Ordinal)));

    static readonly HashSet<string> AlwaysOptional = ["imdb", "imdbid", "tmdbid", "rageid", "tvdbid", "tvmazeid", "traktid", "doubanid", "poster", "banner", "description", "genre"];

    static Entry In(Yaml l)
    {
        var way = l["method"].Text switch { null or "form" => Knock.Form, "post" => Knock.Post, "get" => Knock.Get, "cookie" => Knock.Cookie, "oneurl" => Knock.Once, var other => throw new NotSupportedException($"movo doesn't know the way in \"{other}\"") };
        return new(way, new(l["path"].Text ?? ""), l["submitpath"].Text is { } to ? new(to) : null, l["form"].Text ?? "form", l["selectors"].Yes, Sends(l["inputs"]), Reads(l["selectorinputs"]), Reads(l["getselectorinputs"]), l["cookies"].Texts, Heads(l["headers"]),
            l["captcha"]["selector"].Text, Errors(l["error"]), l["test"]["path"].Text is { } look ? new(look) : null, l["test"]["selector"].Text is { } sign ? Css(sign) : null);
        static IReadOnlyList<(string, Find)> Reads(Yaml from) => [.. from.Under.Take(50).Select(i => (i.Key, Where(i.Value)))];
    }

    static IReadOnlyList<(string, Find?)> Errors(Yaml from) => [.. from.List.Take(30).Where(e => e["selector"].Text is not null).Select(e => (Css(e["selector"].Text!), e["message"].Is ? Where(e["message"]) : null))];
    static IReadOnlyList<(string, Template)> Sends(Yaml from) => [.. from.Under.Take(100).Select(i => (i.Key, new Template(i.Value.Text ?? "")))];
    static Dictionary<string, Template> Heads(Yaml from) => from.Under.Take(20).Where(h => h.Value.Texts.Count > 0).ToDictionary(h => h.Key, h => new Template(h.Value.Texts[0]), StringComparer.OrdinalIgnoreCase);

    static Find Where(Yaml f) => new(f["text"].Is ? new(f["text"].Text ?? "") : null, f["selector"].Text is { } where ? new(where) : null, f["attribute"].Text, f["remove"].Text, [.. f["case"].Under.Take(100).Select(c => (c.Key, new Template(c.Value.Text ?? "")))], Filter.All(f["filters"]), f["optional"].Yes, f["default"].Is ? new(f["default"].Text ?? "") : null, f["usebeforeresponse"].Yes);

    static readonly CssSelectorParser parser = new();

    /// <summary>A place that is nested without end would take movo down with it.</summary>
    public static string Sane(string place) => place.Length < 3000 && place.Count(c => c == '(') < 40 ? place : throw new NotSupportedException("a place in its pages is far too long");

    /// <summary>A place in a page, checked before anybody relies on it.</summary>
    public static string Css(string selector) => parser.ParseSelector(Sane(selector)) is not null ? selector : throw new NotSupportedException($"movo can't read the place \"{selector}\"");

    // ---------- Where it may ask ----------

    /// <summary>The hosts it names besides its addresses, as they stand in the file. A field may stand for one, and then what it starts with counts.</summary>
    IEnumerable<string?> Asked() => new[] { Entry?.Path, Entry?.To, Entry?.Look, Fetching?.Before?.Path }.Concat(Ways.Select(w => w.Path)).OfType<Template>().Select(t => HostIn(t, Start()));

    Values Start()
    {
        var v = new Values { [".Config.sitelink"] = Address.AbsoluteUri };
        foreach (var s in Settings) v[$".Config.{s.Name}"] = s.Field.Kind is FieldKind.Switch ? s.Field.Start == "true" ? "True" : null : s.Field.Start;
        return v;
    }

    static string? HostIn(Template path, Values values) => Host().Match(path.Source) is { Success: true } m ? new Template(m.Groups["host"].Value).Fill(values).Split(':')[0].Trim().ToLowerInvariant() : null;

    /// <summary>The hosts movo may ask for this site when it is used at that address: its own, with and without www, and those the file names that belong to it. A site for which nobody types anything may name others.</summary>
    public IReadOnlySet<string> Hosts(Uri home, Values values)
    {
        var to = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { home.Host, home.Host.StartsWith("www.", StringComparison.OrdinalIgnoreCase) ? home.Host[4..] : $"www.{home.Host}" };
        foreach (var path in new[] { Entry?.Path, Entry?.To, Entry?.Look, Fetching?.Before?.Path }.Concat(Ways.Select(w => w.Path)).OfType<Template>())
            if (HostIn(path, values) is { Length: > 0 } host && Uri.TryCreate($"https://{host}/", UriKind.Absolute, out var at) && !IsHome(at) && (!Secret || Belongs(host, home) || Belongs(host, Address))) to.Add(host);
        return to;
    }

    public IReadOnlySet<string> Hosts(Uri home) => Hosts(home, Start());

    static bool Belongs(string host, Uri site) => site.Host.StartsWith("www.", StringComparison.OrdinalIgnoreCase) is var www && (www ? site.Host[4..] : site.Host) is var own && (host.Equals(own, StringComparison.OrdinalIgnoreCase) || host.EndsWith($".{own}", StringComparison.OrdinalIgnoreCase));

    public SiteView View(string id)
    {
        IReadOnlyList<SiteField> fields = Unit3d ? [] : [.. Settings.Where(s => s.Use is Use.Field or Use.Nothing).Select(s => s.Field)];
        return new(id, Name, For ?? (Movies && Series ? "Movies and series" : Movies ? "Movies" : "Series"), Address.AbsoluteUri.TrimEnd('/'), SiteHow.BuiltIn, Lets, Access, Protocol, Movies, Series, Language, Settings.Any(s => s.Use is Use.Code), Rule, NotReady, Checks,
            Fields: fields.Count > 0 ? fields : null, Addresses: Others.Count > 0 ? [.. Others.Prepend(Address).Select(a => a.AbsoluteUri.TrimEnd('/'))] : null);
    }

    // ---------- The numbers of the open standards ----------

    static readonly Dictionary<string, int> Numbers = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Movies"] = 2000, ["Movies/Foreign"] = 2010, ["Movies/Other"] = 2020, ["Movies/SD"] = 2030, ["Movies/HD"] = 2040, ["Movies/UHD"] = 2045, ["Movies/BluRay"] = 2050, ["Movies/3D"] = 2060, ["Movies/DVD"] = 2070, ["Movies/WEB-DL"] = 2080,
        ["TV"] = 5000, ["TV/WEB-DL"] = 5010, ["TV/Foreign"] = 5020, ["TV/SD"] = 5030, ["TV/HD"] = 5040, ["TV/UHD"] = 5045, ["TV/Other"] = 5050, ["TV/Sport"] = 5060, ["TV/Anime"] = 5070, ["TV/Documentary"] = 5080,
        ["Console"] = 1000, ["Audio"] = 3000, ["PC"] = 4000, ["XXX"] = 6000, ["Books"] = 7000, ["Other"] = 8000,
    };

    static int Number(string? name) => name is null ? 0 : Numbers.TryGetValue(name, out var n) || Numbers.TryGetValue(name.Split('/')[0], out n) ? n : 0;
}
