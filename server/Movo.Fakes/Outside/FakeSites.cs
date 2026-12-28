using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Routing;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>One thing on a made-up site. Days is how old it is. File is its .torrent or .nzb. Sound and Subs are languages the site tells beside the name.</summary>
public sealed record SiteThing(string Name, long Size, int? Seeds, int Days, string? Imdb, string? Tvdb, int Category, Func<bool, byte[]> File, IReadOnlyList<string>? Sound = null, IReadOnlyList<string>? Subs = null);

/// <summary>What somebody asks a made-up site: by number, or by words. Part and Of: which share of everything this site has, so that several sites don't all have the same.</summary>
public sealed record SiteAsk(string Host, string? Imdb, string? Tvdb, string? Words, int? Season, int? Episode, int Part, int Of);

/// <summary>What arrived at a made-up site.</summary>
public sealed record SiteVisit(string Method, string Path, string? Key, string? User, string? Password, string? Code, string? Cookie, string? Agent, bool Proxied);

/// <summary>What is wrong at a site. Wrong: what let somebody in until now doesn't any more. Used and Most: its count of today's searches. Until: when it answers again. Moved: where it is now.</summary>
public sealed record SiteState(bool? Wrong = null, int? Used = null, int? Most = null, DateTimeOffset? Until = null, bool? Out = null, bool? Changed = null, string? Moved = null, int? Ms = null);

/// <summary>
/// Every site of the prototype, made up, for --Outside:Sites http://localhost:7704/sites/. A site is known by its host, so https://northlight.example/torznab is at /sites/northlight.example/torznab.
/// Its rules are those of the prototype: a key, a name, a password or a cookie works unless it has "wrong" in it. A key needs 8 characters. "limit" in a key means none are left today.
/// "person" in a password shows a test for people, "refused" in a visit turns movo away, 000000 is never the code. A host with "down" or "offline" in it doesn't answer, one with
/// "nowhere" or "typo" doesn't exist. POST /sites/_set/{host} breaks one, GET /sites/_seen/{host} tells what arrived there, POST /sites/_reset puts everything back.
/// </summary>
public sealed class FakeSites : IOutside
{
    public const string ListHost = "sites.movo.example";
    public string Name => "sites";

    public TimeProvider Clock { get; set; } = TimeProvider.System;
    /// <summary>Without the time a real site takes.</summary>
    public bool Quick { get; set; }
    /// <summary>Where the releases come from. The stage puts its own in, so that its download apps know them.</summary>
    public Func<SiteAsk, IReadOnlyList<SiteThing>> Things { get; set; } = MadeUpReleases.Of;

    sealed class House
    {
        public SiteState State = new();
        public ConcurrentQueue<SiteVisit> Seen { get; } = new();
        /// <summary>What was good here, and what stopped being good.</summary>
        public ConcurrentDictionary<string, bool> Good { get; } = new();
        public HashSet<string> Ended { get; } = [];
        public ConcurrentDictionary<string, string> Asking { get; } = new();
        public int Used;
        public bool Known;
    }

    readonly ConcurrentDictionary<string, House> houses = new();
    readonly ConcurrentDictionary<string, SiteThing> files = new();
    readonly OtherPrograms programs = new();
    /// <summary>The real sites that movo knows from their own documentation, with made-up answers.</summary>
    public DocumentedSites Documented { get; } = new();
    /// <summary>The public list of site files, and the sites in it.</summary>
    public FileSites Files { get; } = new();
    IReadOnlyList<MoreSite> more = [];
    Dictionary<string, MoreSite> moreByHost = [];

    /// <summary>Reads the long tail of the list, one site on each line.</summary>
    public void More(string path) => moreByHost = (more = MoreSite.Read(path)).ToDictionary(m => new Uri(m.Site.Address).Host);

    MadeUpSite? Of(string host) => MadeUpList.Of(host) ?? moreByHost.GetValueOrDefault(host)?.Site;
    int sessions;

    House At(string host) => houses.GetOrAdd(Home(host), _ => new());

    /// <summary>kinotar.example.com is another address of kinotar.example, and so are .net and .org.</summary>
    static string Home(string host) => new[] { ".com", ".net", ".org" }.Any(e => host.EndsWith($".example{e}", StringComparison.Ordinal)) ? host[..^4] : host;

    public void Reset() { houses.Clear(); files.Clear(); Quick = false; }

    public void Set(string host, SiteState s)
    {
        var h = At(host);
        if (s.Wrong == true) lock (h.Ended) { h.Ended.UnionWith(h.Good.Keys); h.Good.Clear(); }
        h.Used = s.Used ?? h.Used;
        h.State = new(null, null, s.Most ?? h.State.Most, s.Until ?? h.State.Until, s.Out ?? h.State.Out, s.Changed ?? h.State.Changed, s.Moved ?? h.State.Moved, s.Ms ?? h.State.Ms);
    }

    public IReadOnlyList<SiteVisit> Seen(string host) => [.. At(host).Seen];

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapPost("/_reset", (bool? quick) => { Reset(); Quick = quick == true; });
        at.MapPost("/_quick/{on:bool}", (bool on) => { Quick = on; });
        at.MapPost("/_set/{host}", async (string host, HttpContext c) => Set(host, (await JsonSerializer.DeserializeAsync<SiteState>(c.Request.Body, Json.Options))!));
        at.MapGet("/_seen/{host}", (string host) => Results.Json(Seen(host), Json.Options));
        new FakeArchive { Free = true, Wait = () => Quick ? Task.CompletedTask : Task.Delay(410) }.Map(at.MapGroup("/archive.org"));
        at.MapGet($"/{ListHost}/list.json", () => Results.Text(MadeUpList.Json(Clock.GetUtcNow(), p => houses.Any(h => h.Value.State.Changed == true && MadeUpList.Of(h.Key)?.Program == p), id => At($"{id}.example").State.Moved, more), "application/json"));
        at.MapGet($"/{ListHost}/{{**page}}", (string? page) => Page($"<h1>movo's list of sites</h1><p>This page is made up. Here would be: {WebUtility.HtmlEncode(page)}</p>"));
        at.Map("/{host}/{**path}", Answer);
        at.Map("/{host}", Answer);
    }

    async Task<IResult> Answer(HttpContext c, string host)
    {
        var name = host.Split(':')[0];
        if (Nobody(name) is { } nobody) { c.Response.Headers["X-Nobody"] = nobody; return Results.StatusCode(599); }

        // The path as it came, without /sites/{host}
        var path = c.Request.Path.Value!;
        path = path[(path.IndexOf($"/{host}", StringComparison.Ordinal) + host.Length + 1)..] is { Length: > 0 } rest ? rest : "/";
        if (name == "codeload.github.com") return Files.Archive(c);
        if (DocumentedSites.Has(name)) return await Documented.Answer(c, name, path.TrimStart('/'));
        if (name == FileSites.Thief || name.EndsWith(FileSites.End, StringComparison.Ordinal)) return await Files.Answer(c, name == FileSites.Thief ? name : name[..^FileSites.End.Length], path.TrimStart('/'));
        var form = c.Request.HasFormContentType ? await c.Request.ReadFormAsync() : null;
        var q = c.Request.Query;
        var (h, about) = (At(name), Of(Home(name)));
        string? cookie = c.Request.Headers.Cookie is { Count: > 0 } sent ? sent.ToString() : null, agent = c.Request.Headers.UserAgent is { Count: > 0 } ua ? ua.ToString() : null;
        string? One(string key) => q[key].FirstOrDefault() ?? form?[key].FirstOrDefault();
        var key = One("apikey") ?? One("key");
        // A proxy asks for the whole address, everybody else only for its path
        var proxied = c.Features.Get<IHttpRequestFeature>()?.RawTarget.StartsWith("http", StringComparison.Ordinal) == true;
        h.Seen.Enqueue(new(c.Request.Method, $"{path}{(q.ContainsKey("t") ? $"?t={q["t"]}" : "")}", key, form?["username"].FirstOrDefault(), form?["password"].FirstOrDefault(), form?["code"].FirstOrDefault(), cookie, agent, proxied));
        while (h.Seen.Count > 200) h.Seen.TryDequeue(out _);

        if (about is null && OtherPrograms.At(name) is { } runs) return await programs.Answer(c, runs, path.TrimStart('/'));
        if (host.EndsWith(":8191", StringComparison.Ordinal)) return await HelperProgram(c, path);
        if (h.State.Out == true) return Results.Text("Back in a moment", statusCode: 503);
        if (h.State.Moved is { } moved && new Uri(moved).Host != name) return Results.Redirect(moved, permanent: true);
        if (!Quick) await Task.Delay(h.State.Ms ?? (about?.Usenet == true ? 190 : 240 + (int)(MadeUpList.Hash(about?.Id ?? name) % 160)), c.RequestAborted);
        if (Path(path, "get")) return files.TryGetValue(path[(path.LastIndexOf('/') + 1)..], out var thing) ? Results.File(thing.File(q.ContainsKey("nzb")), q.ContainsKey("nzb") ? "application/x-nzb" : "application/x-bittorrent") : Results.NotFound();
        if (q.ContainsKey("t") && path.EndsWith("/api", StringComparison.Ordinal)) return name.StartsWith("www.", StringComparison.Ordinal) ? Page("<h1>Welcome</h1>") : Standard(c, name, h, about, key);
        if (path.Contains("rss") || path.Contains("feed") || path.EndsWith(".xml", StringComparison.Ordinal)) return path.EndsWith(".html", StringComparison.Ordinal) || path.EndsWith(".php", StringComparison.Ordinal) ? Page("<h1>What's new</h1>") : NewThings(name, key, c.Request.QueryString.Value?.Contains("nzb") == true);
        return SiteItself(c, name, path, h, about, key, form, cookie, agent);
    }

    static bool Path(string path, string part) => path.Contains($"/{part}/");

    static string? Nobody(string host) => host.Contains("offline") || host.Contains("down") || IPAddress.TryParse(host, out _) && host is not ("192.168.1.20" or "192.168.1.30") ? "down"
        : !host.Contains('.') || host.Contains("nowhere") || host.Contains("typo") ? "name" : null;

    static IResult Page(string body, int status = 200) => Results.Content($"<!doctype html><html><head><title>Made up</title></head><body>{body}</body></html>", "text/html; charset=utf-8", statusCode: status);

    bool Fine(House h, string? what, int least = 1)
    {
        if (what is null || what.Length < least || new[] { "wrong", "old", "expired" }.Any(w => what.Contains(w, StringComparison.OrdinalIgnoreCase))) return false;
        lock (h.Ended) if (h.Ended.Contains(what)) return false;
        h.Good[what] = true;
        h.Known = true;
        return true;
    }

    /// <summary>The sites that let movo in share out what there is, in the order of the list.</summary>
    IReadOnlyList<SiteThing> Has(string host, string? imdb, string? tvdb, string? words, int? season, int? episode)
    {
        // A number at TheTVDB or a season is for a series
        bool Lists(string h) => Of(h) is not { } s || (tvdb is not null || season is not null ? s.Series : s.Movies);
        var all = houses.Where(x => x.Value.Known && x.Value.Good.Count > 0 && !Over(x.Value) && x.Value.State.Out != true && Lists(x.Key) || x.Key == Home(host)).Select(x => x.Key).OrderBy(MadeUpList.Place).ThenBy(x => x, StringComparer.Ordinal).ToList();
        return Things(new(Home(host), imdb, tvdb, words, season, episode, all.IndexOf(Home(host)), all.Count));
    }

    bool Over(House h) => h.State.Until > Clock.GetUtcNow();

    string Keep(SiteThing t) { var id = Ids.Hash(t.Name)[..16]; files[id] = t; return id; }

    string Day(SiteThing t) => Clock.GetUtcNow().AddDays(-t.Days).AddMinutes(-5).ToString("r", CultureInfo.InvariantCulture);

    // ---------- Newznab and Torznab ----------

    static IResult Xml(string body) => Results.Content($"<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n{body}", "application/xml; charset=utf-8");

    const string Caps = """
        <caps><server title="Made up"/><limits max="100" default="50"/>
        <searching><search available="yes" supportedParams="q"/><tv-search available="yes" supportedParams="q,season,ep,tvdbid"/><movie-search available="yes" supportedParams="q,imdbid"/></searching>
        <categories><category id="2000" name="Movies"><subcat id="2040" name="HD"/><subcat id="2045" name="UHD"/></category><category id="5000" name="TV"><subcat id="5040" name="HD"/></category></categories></caps>
        """;

    IResult Standard(HttpContext c, string host, House h, MadeUpSite? about, string? key)
    {
        var q = c.Request.Query;
        if (q["t"] == "caps") return Xml(Caps);
        if (!Fine(h, key, 8)) return Xml("<error code=\"100\" description=\"Incorrect user credentials\"/>");
        if (Over(h))
        {
            c.Response.Headers.RetryAfter = $"{(int)(h.State.Until!.Value - Clock.GetUtcNow()).TotalSeconds}";
            return Results.StatusCode(429);
        }

        var usenet = about?.Usenet ?? !c.Request.Path.Value!.Contains("torznab");
        var most = h.State.Most ?? (usenet ? 1000 : 300);
        var used = key!.Contains("limit") ? most : Interlocked.Increment(ref h.Used);
        if (used > most) return Xml("<error code=\"500\" description=\"Request limit reached\"/>");
        int? Number(string name) => int.TryParse(q[name], out var n) ? n : null;
        var kind = usenet ? "newznab" : "torznab";
        string Attr(string n, object? v) => v is null ? "" : $"<{kind}:attr name=\"{n}\" value=\"{v}\"/>";
        static string? All(IReadOnlyList<string>? languages) => languages is null ? null : string.Join(", ", languages);
        var found = int.TryParse(q["offset"], out var from) && from > 0 ? [] : Has(host, q["imdbid"].FirstOrDefault()?.Replace("tt", ""), q["tvdbid"], q["q"], Number("season"), Number("ep"));
        var items = string.Concat(found.Select(t =>
        {
            var link = $"https://{host}/get/{Keep(t)}?{(usenet ? "nzb=1&" : "")}apikey={WebUtility.UrlEncode(key)}";
            return $"<item><title>{t.Name}</title><guid>{Ids.Hash(t.Name)[..16]}</guid><pubDate>{Day(t)}</pubDate><enclosure url=\"{WebUtility.HtmlEncode(link)}\" length=\"{t.Size}\" type=\"{(usenet ? "application/x-nzb" : "application/x-bittorrent")}\"/>{Attr("category", t.Category)}{Attr("size", t.Size)}{(usenet ? Attr("usenetdate", Day(t)) : Attr("seeders", t.Seeds ?? 1) + Attr("minimumratio", about?.Rule?.Ratio) + Attr("minimumseedtime", about?.Rule?.Days * 86400))}{Attr("imdb", t.Imdb)}{Attr("tvdbid", t.Tvdb)}{Attr("language", All(t.Sound))}{Attr("subs", All(t.Subs))}</item>";
        }));
        return Xml($"<rss version=\"2.0\" xmlns:newznab=\"http://www.newznab.com/DTD/2010/feeds/attributes/\" xmlns:torznab=\"http://torznab.com/schemas/2015/feed\"><channel><title>{host}</title><newznab:response offset=\"0\" total=\"{found.Count}\"/><newznab:apilimits apicurrent=\"{used}\" apimax=\"{most}\"/>{items}</channel></rss>");
    }

    // ---------- A feed ----------

    /// <summary>31 movies, 12 series and 7 other things. The newest is 6 minutes old.</summary>
    IResult NewThings(string host, string? key, bool usenet)
    {
        if (key?.Contains("wrong") == true) return Results.Text("no", statusCode: 401);
        var now = Clock.GetUtcNow();
        string[] words = ["Long", "Quiet", "Last", "Paper", "Glass", "Cold"];
        var things = Enumerable.Range(0, 50).Select(i => i % 8 == 7 && i < 56 && i / 8 < 7 && i != 55 ? $"Some album {i} (2026) FLAC" : i % 4 == 1 ? $"Harbor.Lights.S0{1 + i % 4}E{i:00}.1080p.WEB-DL.x264-NEW" : $"The.{words[i % words.Length]}.Winter.{i}.2026.1080p.WEB-DL.x265-NEW").ToList();
        return Results.Content($"<?xml version=\"1.0\"?><rss version=\"2.0\"><channel><title>New at {host}</title>{string.Concat(things.Select((t, i) => $"<item><title>{t}</title><link>https://{host}/get/{i}.{(usenet ? "nzb" : "torrent")}</link><description>Size: 4.2 GB</description><pubDate>{now.AddMinutes(-6 - i * 11):r}</pubDate></item>"))}</channel></rss>", "application/rss+xml");
    }

    // ---------- A site with pages of its own ----------

    const string Sign = "<form id=\"enter\" method=\"post\" action=\"{0}\"><input type=\"hidden\" name=\"token\" value=\"t0k3n\"><input name=\"username\"><input type=\"password\" name=\"password\"></form>";
    const string CodeForm = "<form method=\"post\" action=\"{0}\"><input name=\"code\"></form>";
    const string Test = "<h1>Are you a person?</h1><div class=\"h-captcha\" data-sitekey=\"made-up\"></div>";

    IResult SiteItself(HttpContext c, string host, string path, House h, MadeUpSite? about, string? key, IFormCollection? form, string? cookie, string? agent)
    {
        var program = MadeUpList.Program(about?.Program ?? (host == "tidepool.example" ? "shelf" : "plain"));
        var way = about?.Way ?? (host == "tidepool.example" ? "login" : "none");
        if (about?.Checks == true)
        {
            // Only a visit that began in a real browser gets further, and only while it says it is that browser
            var visit = cookie?.Contains("visit=") == true || cookie?.Contains("session=") == true;
            if (cookie?.Contains("refused") == true || !visit && cookie is not null && !Fine(h, cookie) || agent?.Contains("Mozilla") != true) return Page(Test, 403);
            if (!Fine(h, cookie)) return Page(Test);
        }

        // Pages of a site that lets people in by name. A pasted cookie counts like a session of its own
        var (signIn, code) = (program.SignIn ?? "/login", program.Code ?? "/login/code");
        var mine = Cookies(cookie).Where(x => x.Key != "half").Select(x => $"{x.Key}={x.Value}").ToList();
        var inside = way is "none" || way is "key" || mine.Count > 0 && mine.All(m => m.StartsWith("sess=", StringComparison.Ordinal) ? h.Good.ContainsKey(m) : Fine(h, m));
        var target = $"{path}{(c.Request.QueryString.Value?.Contains("step=code") == true ? "?step=code" : "")}";

        if (c.Request.Method == "POST" && target == code)
        {
            var half = Cookies(cookie).FirstOrDefault(x => x.Key == "half").Value;
            if (half is null || !h.Asking.TryGetValue(half, out var who)) return Page(string.Format(Sign, signIn));
            if (form?["code"].ToString() is not { Length: 6 } digits || digits == "000000") return Page("<p>Wrong code</p>" + string.Format(CodeForm, code));
            h.Asking.TryRemove(half, out _);
            c.Response.Headers.Append("Set-Cookie", "half=; Max-Age=0");
            return Let(c, h, who);
        }

        if (c.Request.Method == "POST" && target == signIn)
        {
            var (user, password) = (form?["username"].ToString() ?? "", form?["password"].ToString() ?? "");
            if (password.Contains("person", StringComparison.OrdinalIgnoreCase)) return Page(Test + string.Format(Sign, signIn));
            if (moreByHost.GetValueOrDefault(Home(host)) is { } asks)
            {
                // Here everything is in one form
                string? wrong = form?["token"].ToString() != "t0k3n" || user.Length == 0 || !Fine(h, $"password {password}") ? "Wrong name or password" : asks.Asks is "pin" or "all" && !Fine(h, $"pin {form["pin"]}", 6) ? "This PIN isn't right" : asks.Site.Code && form["code"].ToString() is not { Length: 6 } ? "Type your 2FA code" : null;
                return wrong is null ? Let(c, h, user) : Page($"<p class=wrong>{wrong}</p>{string.Format(Sign, signIn)}");
            }

            if (form?["token"].ToString() != "t0k3n" || user.Length == 0 || !Fine(h, $"password {password}")) return Page("<p>Wrong name or password</p>" + string.Format(Sign, signIn));
            if (about?.Code != true) return Let(c, h, user);
            var half = $"h{Interlocked.Increment(ref sessions)}";
            h.Asking[half] = user;
            c.Response.Headers.Append("Set-Cookie", $"half={half}; Path=/");
            return Results.Redirect(code);
        }

        if (target == code) return Page(string.Format(CodeForm, code));
        if (path == signIn || !inside) return Page(string.Format(Sign, signIn));

        var words = c.Request.Query["q"].FirstOrDefault() ?? c.Request.Query["name"].FirstOrDefault() ?? c.Request.Query["search"].FirstOrDefault() ?? c.Request.Query["nm"].FirstOrDefault() ?? c.Request.Query["title"].FirstOrDefault() ?? (path.StartsWith("/search/", StringComparison.Ordinal) ? WebUtility.UrlDecode(path.Split('/')[2]) : null);
        if (words is null) return Page($"<h1>{host}</h1>{(way is "login" or "cookie" ? Leave : "")}");
        if (way is "key" && !Fine(h, key, 8)) return Results.Text("no", statusCode: 403);
        if (c.Request.Query["passkey"].ToString().Contains("wrong", StringComparison.OrdinalIgnoreCase)) return Page("<p class=wrong>This passkey isn't right</p>");
        h.Known = true;
        if (way is "none") h.Good["open"] = true;
        var tag = System.Text.RegularExpressions.Regex.Match(words, @" S(\d\d)(?:E(\d\d))?$");
        var all = Has(host, null, null, tag.Success ? words[..tag.Index] : words, tag.Success ? int.Parse(tag.Groups[1].Value) : null, tag.Groups[2].Success ? int.Parse(tag.Groups[2].Value) : null);
        var changed = houses.Any(x => x.Value.State.Changed == true && MadeUpList.Of(x.Key)?.Program == about?.Program);
        var rows = string.Concat(all.Select(t => changed
            ? $"<article><h3><a href=\"/thing/{Keep(t)}\">{t.Name}</a></h3><a class=\"take\" href=\"/get/{Keep(t)}\">Get</a><span class=\"big\">{Gb(t)} GB</span><span class=\"with\">{t.Seeds}</span><time>{t.Days} days ago</time></article>"
            : $"<tr><td class=\"name\"><a href=\"/thing/{Keep(t)}\">{t.Name}</a></td><td class=\"dl\"><a href=\"/get/{Keep(t)}\">Get</a></td><td class=\"size\">{Gb(t)} GB</td><td class=\"up\">{t.Seeds}</td><td class=\"when\">{t.Days} days ago</td></tr>"));
        return Page($"{Leave}{(all.Count == 0 && !changed ? "<p class=\"none\">Nothing here</p>" : changed ? $"<div class=\"cards\">{rows}</div>" : $"<table class=\"list\"><tbody>{rows}</tbody></table>")}");
    }

    static string Gb(SiteThing t) => (t.Size / 1e9).ToString("0.0", CultureInfo.InvariantCulture);
    const string Leave = "<a class=\"leave\" href=\"/leave\">Sign out</a>";

    IResult Let(HttpContext c, House h, string user)
    {
        var value = $"s{Interlocked.Increment(ref sessions)}";
        h.Good[$"sess={value}"] = true;
        h.Known = true;
        c.Response.Headers.Append("Set-Cookie", $"sess={value}; Path=/; HttpOnly");
        return Results.Redirect("/");
    }

    static IEnumerable<KeyValuePair<string, string>> Cookies(string? all) => (all ?? "").Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(p => p.Contains('=')).Select(p => KeyValuePair.Create(p[..p.IndexOf('=')], p[(p.IndexOf('=') + 1)..]));

    // ---------- A program that opens a site in a browser ----------

    async Task<IResult> HelperProgram(HttpContext c, string path)
    {
        if (path != "/v1" || c.Request.Method != "POST") return Results.Json(new { msg = "It is ready" });
        using var ask = await JsonDocument.ParseAsync(c.Request.Body);
        if (ask.RootElement.GetProperty("cmd").GetString() == "sessions.list") return Results.Json(new { status = "ok", message = "", sessions = Array.Empty<string>() });
        var url = new Uri(ask.RootElement.GetProperty("url").GetString()!);
        var visit = $"visit=v{Interlocked.Increment(ref sessions)}";
        Fine(At(url.Host), visit);
        return Results.Json(new { status = "ok", message = "", solution = new { url = url.AbsoluteUri, status = 200, userAgent = "Mozilla/5.0 (a made-up helper)", cookies = new[] { new { name = "visit", value = visit[6..], domain = $".{url.Host}", path = "/" } }, response = "<html></html>" } });
    }
}
