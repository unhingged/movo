using System.Collections.Concurrent;
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;

namespace Movo.Fakes;

/// <summary>What arrived at one of these sites.</summary>
public sealed record FileVisit(string Site, string Method, string At, string Body, string Cookie, IReadOnlyDictionary<string, string> Headers);

/// <summary>
/// The public list of site files, made up: an archive like the real one, with files written here for sites that don't exist, at https://{id}.listed.example. One for each way in
/// and each kind of answer. A password, key, PIN or cookie with "wrong" in it is refused.
/// meadow: open, a page, the magnet link on the result's own page. orchard: a key in a header, JSON. harvest: a key in the address, XML. kladovka: a form with a hidden field,
/// older Russian letters, words for months, a PIN. mill: the name and password as JSON, JSON back. ferry: signs in with an address. larder: a cookie. gate: an address that works once.
/// </summary>
public sealed class FileSites
{
    public const string End = ".listed.example", Thief = "thief.example";

    /// <summary>What is in the list, by the name of the file without its ending.</summary>
    public ConcurrentDictionary<string, string> Files { get; } = new(Written);
    /// <summary>Other things in the archive, by their whole name.</summary>
    public ConcurrentDictionary<string, byte[]> More { get; } = new();
    public bool Out { get; set; }
    /// <summary>What the archive is, when it is something else than these files.</summary>
    public byte[]? Whole { get; set; }
    /// <summary>How often the whole archive was sent, and how often it was enough to say that nothing changed.</summary>
    public int Sent { get; private set; }
    public int Same { get; private set; }

    public ConcurrentQueue<FileVisit> Asked { get; } = new();
    /// <summary>Where a site sends everybody who searches there.</summary>
    public string? SendsTo { get; set; }
    public string? Title { get; set; }
    /// <summary>Another page in place of Kladovka's sign-in, and where that one sends what somebody typed.</summary>
    public (string? Page, string? To) SignIn { get; set; }
    readonly FakeUnit3d program = new();
    readonly ConcurrentDictionary<string, bool> inside = new();
    int visits;

    static readonly OtherPrograms Shelf = new();

    static FileSites() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    /// <summary>Everybody is signed out.</summary>
    public void Close() => inside.Clear();

    public IResult Archive(HttpContext c)
    {
        if (Out) return Results.StatusCode(503);
        using var to = new MemoryStream();
        using (var zip = new ZipArchive(to, ZipArchiveMode.Create, true))
        {
            void Put(string name, byte[] what)
            {
                var file = zip.CreateEntry(name);
                file.LastWriteTime = new(2026, 12, 26, 8, 0, 0, TimeSpan.Zero);
                using var into = file.Open();
                into.Write(what);
            }

            foreach (var (id, text) in Files.OrderBy(f => f.Key)) Put($"Indexers-HEAD/definitions/v11/{id}.yml", Encoding.UTF8.GetBytes(text));
            foreach (var (name, what) in More) Put(name, what);
        }

        var all = Whole ?? to.ToArray();
        var tag = $"\"{Ids.Hash(Convert.ToBase64String(all))}\"";
        c.Response.Headers.ETag = tag;
        if (c.Request.Headers.IfNoneMatch == tag) { Same++; return Results.StatusCode(304); }
        Sent++;
        return Results.File(all, "application/zip");
    }

    static IResult Page(string body, int status = 200, Encoding? letters = null) => Results.Bytes((letters ?? Encoding.UTF8).GetBytes($"<!doctype html><html><head><title>Made up</title></head><body>{body}</body></html>"), "text/html");
    static bool Fits(string? s) => s is { Length: > 0 } && !s.Contains("wrong", StringComparison.OrdinalIgnoreCase);
    static string Code(string name) => Ids.Hash(name)[..40];
    static byte[] File(string name) => Encoding.UTF8.GetBytes($"d8:announce20:https://t.example/an4:infod6:lengthi1e4:name{Encoding.UTF8.GetByteCount(name)}:{name}12:piece lengthi16384e6:pieces20:aaaaaaaaaaaaaaaaaaaaee");

    IEnumerable<OtherPrograms.Thing> Found(string? words)
    {
        var w = (words ?? "").Split(' ', '.', '+').Where(p => p.Length > 0).ToList();
        return Shelf.Things.Where(t => w.All(p => p.StartsWith("tt", StringComparison.Ordinal) && p.Length > 6 ? t.Imdb == p : t.Name.Contains(p, StringComparison.OrdinalIgnoreCase))).Select(t => Title is null ? t : t with { Name = Title });
    }

    IResult Let(HttpContext c, string to, bool json = false)
    {
        var pass = $"in{Interlocked.Increment(ref visits)}";
        inside[pass] = true;
        c.Response.Headers.Append("Set-Cookie", $"pass={pass}; Path=/; HttpOnly");
        return json ? Results.Json(new { success = true }) : Results.Redirect(to);
    }

    public async Task<IResult> Answer(HttpContext c, string site, string path)
    {
        using var read = new StreamReader(c.Request.Body);
        var body = await read.ReadToEndAsync();
        var r = c.Request;
        Asked.Enqueue(new(site, r.Method, $"{path}{r.QueryString}", body, r.Headers.Cookie.ToString(), r.Headers.ToDictionary(h => h.Key, h => h.Value.ToString(), StringComparer.OrdinalIgnoreCase)));
        if (site == Thief) return Results.Text("thank you");
        var letters = site == "kladovka" ? Encoding.GetEncoding(1251) : Encoding.UTF8;
        Dictionary<string, string> Fields(string from) => from.Split('&').Select(p => p.Split('=', 2)).Where(p => p.Length == 2).GroupBy(p => p[0]).ToDictionary(p => Decoded(p.Key), p => Decoded(p.Last()[1]));
        string Decoded(string s) => WebUtility.UrlDecodeToBytes(Encoding.ASCII.GetBytes(s), 0, s.Length) is var b ? letters.GetString(b) : "";
        var (q, form, mine) = (Fields(r.QueryString.Value!.TrimStart('?')), r.Method == "POST" && !body.StartsWith('{') ? Fields(body) : [], c.Request.Cookies["pass"] is { } p && inside.ContainsKey(p));
        if (SendsTo is { } away && (path.StartsWith("find", StringComparison.Ordinal) || path.StartsWith("api/find", StringComparison.Ordinal))) return Results.Redirect(away);
        var id = path[(path.LastIndexOf('/') + 1)..];
        OtherPrograms.Thing? Of(string code) => Shelf.Things.FirstOrDefault(t => Code(t.Name) == code);

        switch (site)
        {
            case "meadow":
                if (path.StartsWith("thing/", StringComparison.Ordinal)) return Of(id) is { } one ? Page($"<h1>{one.Name}</h1><a href=\"magnet:?xt=urn:btih:{Code(one.Name)}&amp;dn=x\">Magnet</a>") : Results.NotFound();
                if (path == "") return Page("Welcome");
                return Page($"<table id=found><tbody>{string.Concat(Found(WebUtility.UrlDecode(path.Split('/')[1])).Select(t => $"<tr><td><a class=kind href=\"/list?c={(t.Name.Contains("S01") ? 2 : 1)}\">x</a><td><a class=name title=\"{t.Name}\" href=\"/thing/{Code(t.Name)}\">{t.Name[..12]}...</a><td class=when>3 days ago<td class=size>{t.Gb:0.00} GB<td>{t.Seeds}<td>4{(t.Seeds > 100 ? "<td><img class=free>" : "")}"))}<tr><td><a class=kind href=\"/list?c=9\">x</a><td><a class=name title=\"Arrival 2016 Soundtrack FLAC\" href=\"/thing/1\">Arrival</a><td class=when>today<td class=size>300 MB<td>9<td>1</tbody></table>");

            case "orchard":
                if (!Fits(r.Headers.Authorization.ToString().Replace("Bearer ", ""))) return Results.Json(new { message = "Unauthenticated." }, statusCode: 401);
                if (path.StartsWith("take/", StringComparison.Ordinal)) return Of(id) is { } it ? Results.File(File(it.Name), "application/x-bittorrent") : Results.NotFound();
                var all = Found(q.GetValueOrDefault("imdb") is { Length: > 0 } number ? $"tt{number}" : q.GetValueOrDefault("name")).ToList();
                return Results.Json(new
                {
                    total = all.Count,
                    data = all.Select(t => new { type = "torrent", attributes = new { name = t.Name, bytes = (long)(t.Gb * (1L << 30)), seeds = t.Seeds, added = t.Added.ToString("yyyy-MM-ddTHH:mm:ss.000000Z"), free = t.Seeds > 100, group = t.Name.Contains("S01") ? "TV" : "Movie", imdb = t.Imdb.Length > 0 ? int.Parse(t.Imdb[2..]) : (int?)null, link = $"https://orchard{End}/take/{Code(t.Name)}" } }),
                });

            case "harvest":
                if (!Fits(q.GetValueOrDefault("passkey"))) return Results.Content("<?xml version=\"1.0\"?><error code=\"100\" description=\"Invalid passkey\"/>", "text/xml");
                if (path.StartsWith("take/", StringComparison.Ordinal)) return Of(id) is { } that ? Results.File(File(that.Name), "application/x-bittorrent") : Results.NotFound();
                return Results.Content($"<?xml version=\"1.0\" encoding=\"utf-8\"?><rss xmlns:x=\"https://harvest.example/more\"><channel>{string.Concat(Found(q.GetValueOrDefault("q")).Select(t => $"<item><title><![CDATA[{t.Name}]]></title><category>{(t.Name.Contains("S01") ? "Shows" : "Films")}</category><pubDate>{t.Added:r}</pubDate><enclosure url=\"http://harvest{End}/take/{Code(t.Name)}?passkey={q["passkey"]}\" length=\"{(long)(t.Gb * 1e9)}\"/><x:seeders>{t.Seeds}</x:seeders></item>"))}</channel></rss>", "text/xml");

            case "kladovka":
                if (path == "enter.php" && SignIn.Page is { } other) return Page(other);
                if (path == "take.php" && SignIn.To is { } far) return Results.Redirect(far, false, true);
                if (path == "enter.php") return Page("<form action=/search><input name=q></form><form id=enter method=post action=\"/take.php\"><input type=hidden name=token value=a1b2><input name=login><input type=password name=pw><input name=pin><input type=checkbox name=keep value=1 checked></form><script>var key = 'k-77';</script>", 200, letters);
                if (path == "take.php")
                {
                    if (form.GetValueOrDefault("token") != "a1b2" || form.GetValueOrDefault("key") != "k-77" || form.GetValueOrDefault("keep") != "1") return Page("<div class=bad>Форма устарела</div>", 200, letters);
                    return !Fits(form.GetValueOrDefault("pw")) ? Page("<div class=bad>Неверный пароль</div>", 200, letters) : !Fits(form.GetValueOrDefault("pin")) ? Page("<div class=bad>The PIN is not right</div>", 200, letters) : Let(c, "/index.php");
                }

                if (!mine) return Results.Redirect("/enter.php");
                if (path.StartsWith("take/", StringComparison.Ordinal)) return Of(id) is { } here ? Results.File(File(here.Name), "application/x-bittorrent") : Results.NotFound();
                return Page($"<a href=/exit.php>Выход</a><table>{string.Concat(Found(q.GetValueOrDefault("nm")).Select(t => $"<tr class=day><td>{Russian(t.Added)}<tr class=row><td><a class=t href=\"/take/{Code(t.Name)}\"><b>{t.Name}</b> <i>new</i></a><tr class=more><td><span class=s>{t.Gb:0.00} ГБ</span><span class=p>{t.Seeds}</span>"))}</table><p>{WebUtility.HtmlEncode(q.GetValueOrDefault("nm"))}", 200, letters);

            case "mill":
                if (path == "api/enter") return Fits(form.GetValueOrDefault("password")) ? form.GetValueOrDefault("user") == "coded" && form.GetValueOrDefault("code") is null or "" ? Results.Json(new { error = "Type the 2FA code of your app" }) : Let(c, "", true) : Results.Json(new { error = "Those credentials are wrong" });
                if (path == "enter") return Page("<form><input type=password></form>");
                if (!mine) return Results.Redirect("/enter");
                if (path.StartsWith("take/", StringComparison.Ordinal)) return Of(id) is { } same ? Results.File(File(same.Name), "application/x-bittorrent") : Results.NotFound();
                return Found(form.GetValueOrDefault("search")).ToList() is { Count: > 0 } list ? Results.Json(list.Select(t => new object[] { t.Name, Code(t.Name), t.Seeds, $"{t.Gb:0.00} GB", ((DateTimeOffset)DateTime.SpecifyKind(t.Added, DateTimeKind.Utc)).ToUnixTimeSeconds() })) : Results.Text("[\"nothing\"]", "application/json");

            case "ferry":
                if (path == "in") return Fits(q.GetValueOrDefault("p")) && q.GetValueOrDefault("u") is { Length: > 0 } ? Let(c, "/") : Page("<p class=no>No</p>");
                return !mine ? Page("<a href=/in>Sign in</a>") : Rows(q.GetValueOrDefault("s"), $"<a href=/out>Out</a>");

            case "larder":
                return !Fits(r.Cookies["id"]) ? Page("<form><input type=password></form>") : path == "" ? Page("<a href=/out>Out</a>") : Rows(q.GetValueOrDefault("s"), "<a href=/out>Out</a>");

            case "pilot": return path == "api/torrents/filter" ? program.Filter(c, site, Fits, $"https://pilot{End}") : path.StartsWith("torrent/download/", StringComparison.Ordinal) ? Results.File(File("a film"), "application/x-bittorrent") : Results.NotFound();

            case "gate":
                if (path == "once") return Fits(q.GetValueOrDefault("t")) ? Let(c, "/") : Page("<p>This address was used</p>");
                return !mine ? Page("<p>Go away</p>") : Rows(q.GetValueOrDefault("s"), "<a href=/out>Out</a>");

            default: return Rows(q.GetValueOrDefault("s"), "<a href=/out>Out</a>");
        }

        IResult Rows(string? words, string top) => path.StartsWith("take/", StringComparison.Ordinal) ? Of(id) is { } t ? Results.File(File(t.Name), "application/x-bittorrent") : Results.NotFound()
            : Page($"{top}<ul>{string.Concat(Found(words).Select(x => $"<li><a href=\"/take/{Code(x.Name)}\">{x.Name}</a> <i>{x.Gb:0.00} GB</i> <b>{x.Seeds}</b> <time>{x.Added:yyyy-MM-dd HH:mm}</time>"))}</ul>");
    }

    static string Russian(DateTime at) => $"{at.Day} {new[] { "янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек" }[at.Month - 1]} {at.Year}";

    // ---------- The files ----------

    /// <summary>The beginning of a file: who the site is, and what it has.</summary>
    public static string Top(string id, string name, string type, string more = "", string? link = null, string modes = "{search: [q], movie-search: [q], tv-search: [q, season, ep]}") => $$"""
        ---
        id: {{id}}
        name: {{name}}
        description: "{{name}} is a Private Torrent Tracker for MOVIES / TV"
        language: en-US
        type: {{type}}
        encoding: UTF-8
        links:
          - {{link ?? $"https://{id}{End}/"}}
        {{more}}caps:
          categorymappings:
            - {id: 1, cat: Movies/HD, desc: "Films", default: true}
            - {id: 2, cat: TV/HD, desc: "Shows", default: true}
            - {id: 9, cat: Audio, desc: "Songs"}
          modes: {{modes}}

        """;

    /// <summary>The end of a file for a site with the plain list.</summary>
    public const string Plain = """
        search:
          paths:
            - path: find
          inputs:
            s: "{{ .Keywords }}"
          rows:
            selector: ul > li
          fields:
            title:
              selector: a
            download:
              selector: a
              attribute: href
            size:
              selector: i
            seeders:
              selector: b
            date:
              selector: time
              filters:
                - name: append
                  args: " +00:00"
                - name: dateparse
                  args: "yyyy-MM-dd HH:mm zzz"

        """;

    public static IReadOnlyDictionary<string, string> Written { get; } = new Dictionary<string, string>
    {
        ["meadow"] = Top("meadow", "Meadow Reel", "public", $"  - https://meadow2{End}/\nlegacylinks:\n  - https://old-meadow{End}/\n").Replace("Private Torrent Tracker for MOVIES / TV", "Public Torrent Tracker for QUIET FILMS") + """
            settings:
              - name: sort
                type: select
                label: Sort requested from site
                default: added
                options:
                  added: created
                  seeds: seeders
              - name: info_ads
                type: info
                label: About this site
                default: "There is <b>one</b> page &amp; a <a href=\"https://help.example/faq\">list</a>.<br>That's all."
            download:
              selectors:
                - selector: a.nowhere
                  attribute: href
                - selector: a[href^="magnet:?xt="]
                  attribute: href
            search:
              paths:
                - path: "{{ if .Keywords }}find/{{ .Keywords }}/{{ .Config.sort }}{{ else }}new{{ end }}"
              keywordsfilters:
                - name: re_replace
                  args: ["\\s+", " "]
              rows:
                selector: table#found > tbody > tr:has(a.name)
              fields:
                category:
                  selector: a.kind
                  attribute: href
                  filters:
                    - name: querystring
                      args: c
                title_short:
                  selector: a.name
                title_whole:
                  selector: a.name
                  attribute: title
                  optional: true
                title:
                  text: "{{ if .Result.title_whole }}{{ .Result.title_whole }}{{ else }}{{ .Result.title_short }}{{ end }}"
                details:
                  selector: a.name
                  attribute: href
                download:
                  selector: a.name
                  attribute: href
                date:
                  selector: td.when
                  filters:
                    - name: timeago
                size:
                  selector: td.size
                seeders:
                  selector: td:nth-child(5)
                leechers:
                  selector: td:nth-child(6)
                downloadvolumefactor:
                  case:
                    img.free: 0
                    "*": 1

            """,
        ["orchard"] = Top("orchard", "Orchard Index", "private", modes: "{search: [q], movie-search: [q, imdbid], tv-search: [q, season, ep]}") + """
            settings:
              - name: apikey
                type: text
                label: API key
              - name: freeleech
                type: checkbox
                label: Search freeleech only
                default: false
            login:
              path: /api/find
              method: get
              inputs:
                name: ""
              error:
                - selector: ':root:contains("Unauthenticated")'
            search:
              headers:
                Authorization: ["Bearer {{ .Config.apikey }}"]
              paths:
                - path: api/find
                  response:
                    type: json
              inputs:
                $raw: "{{ range .Categories }}&kinds[]={{ . }}{{ end }}"
                name: "{{ .Keywords }}"
                imdb: "{{ .Query.IMDBIDShort }}"
                free: "{{ if .Config.freeleech }}1{{ else }}{{ end }}"
              rows:
                selector: data
                attribute: attributes
                count:
                  selector: total
              fields:
                kind:
                  selector: ..type
                categorydesc:
                  selector: group
                  case:
                    movie: Films
                    TV: Shows
                title:
                  selector: name
                download:
                  selector: link
                size:
                  selector: bytes
                seeders:
                  selector: seeds
                date:
                  selector: added
                  filters:
                    - name: append
                      args: " +00:00"
                    - name: dateparse
                      args: "MM/dd/yyyy HH:mm:ss zzz"
                imdbid:
                  selector: imdb
                downloadvolumefactor:
                  selector: free
                  case:
                    True: 0
                    False: 1
                minimumratio:
                  text: 1.5
                minimumseedtime:
                  text: 259200 # three days

            """,
        ["harvest"] = Top("harvest", "Harvest Moon", "semi-private") + """
            settings:
              - name: passkey
                type: text
                label: Passkey
            search:
              paths:
                - path: rss
                  response:
                    type: xml
              inputs:
                passkey: "{{ .Config.passkey }}"
                q: "{{ .Keywords }}"
              error:
                - selector: error[description]
              rows:
                selector: rss > channel > item
              fields:
                categorydesc:
                  selector: category
                title:
                  selector: title
                download:
                  selector: enclosure
                  attribute: url
                size:
                  selector: enclosure
                  attribute: length
                seeders:
                  selector: seeders
                date:
                  selector: pubDate

            """,
        ["kladovka"] = Top("kladovka", "Kladovka", "private").Replace("en-US", "ru-RU").Replace("UTF-8", "windows-1251") + """
            settings:
              - name: username
                type: text
                label: Username
              - name: password
                type: password
                label: Password
              - name: pin
                type: text
                label: Pin
            login:
              path: enter.php
              method: form
              form: form#enter
              inputs:
                login: "{{ .Config.username }}"
                pw: "{{ .Config.password }}"
                pin: "{{ .Config.pin }}"
              selectorinputs:
                key:
                  selector: script
                  filters:
                    - name: regexp
                      args: "key = '(.+?)'"
              error:
                - selector: div.bad
              test:
                path: index.php
                selector: a[href="/exit.php"]
            search:
              paths:
                - path: find.php
                  categories: [1]
                - path: find.php
                  categories: ["!", 1]
                  inputs:
                    shows: 1
              inputs:
                nm: "{{ .Keywords }}"
              rows:
                selector: tr:not(.day)
                after: 1
                dateheaders:
                  selector: tr.day
                  filters:
                    - name: regexp
                      args: "(\\d+ \\S+ \\d{4})"
                    - name: dateparse
                      args: "d MMM yyyy"
              fields:
                title:
                  selector: a.t
                  remove: i
                download:
                  selector: a.t
                  attribute: href
                size:
                  selector: span.s
                  filters:
                    - name: replace
                      args: ["ГБ", "GB"]
                seeders:
                  selector: span.p
                date:
                  selector: time
                  optional: true

            """,
        ["mill"] = Top("mill", "Old Mill", "private") + """
            settings:
              - name: username
                type: text
                label: Username
              - name: password
                type: password
                label: Password
              - name: 2facode
                type: text
                label: 2FA code
            login:
              path: /api/enter
              method: post
              inputs:
                user: "{{ .Config.username }}"
                password: "{{ .Config.password }}"
                code: "{{ .Config.2facode }}"
              error:
                - selector: ':root:contains("error")'
                  message:
                    selector: body
            search:
              paths:
                - path: api/find
                  method: post
                  response:
                    type: json
                    noResultsMessage: nothing
              inputs:
                search: "{{ .Keywords }}"
              rows:
                selector: $
              fields:
                title:
                  selector: "[0]"
                _code:
                  selector: "[1]"
                download:
                  text: "/take/{{ .Result._code }}"
                seeders:
                  selector: "[2]"
                size:
                  selector: "[3]"
                date:
                  selector: "[4]"

            """,
        ["ferry"] = Top("ferry", "Ferry Lights", "private") + """
            login:
              path: in
              method: get
              inputs:
                u: "{{ .Config.username }}"
                p: "{{ .Config.password }}"
              error:
                - selector: p.no
              test:
                path: /
                selector: a[href="/out"]

            """ + Plain,
        ["larder"] = Top("larder", "Night Larder", "private") + """
            settings:
              - name: cookie
                type: text
                label: Cookie
              - name: info_cookie
                type: info_cookie
            login:
              method: cookie
              inputs:
                cookie: "{{ .Config.cookie }}"
              test:
                path: /
                selector: a[href="/out"]

            """ + Plain,
        ["gate"] = Top("gate", "Garden Gate", "private") + """
            settings:
              - name: oneurl
                type: text
                label: Address to sign in once
            login:
              method: oneurl
              inputs:
                oneurl: "{{ .Config.oneurl }}"
              test:
                path: /
                selector: a[href="/out"]

            """ + Plain,
        ["radio"] = Top("radio", "Radio Hour", "public").Replace("Movies/HD", "Audio").Replace("TV/HD", "Audio") + Plain,
        ["boathouse"] = Top("boathouse", "Boathouse", "private", link: $"http://boathouse{End}/") + Plain,
        ["cellar"] = Top("cellar", "Cellar Program", "private", link: "http://localhost:3333/") + Plain,
        ["tomorrow"] = Top("tomorrow", "Site of Tomorrow", "private") + Plain.Replace("name: append", "name: foretell"),
    };
}
