using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes;

/// <summary>
/// Made-up sites that run a program many sites share, at /programs/{site}/. The first word of the site says which: nexus, tbdev, uteam, xbtit or gazelle, and what follows what is special there.
/// nexus: NexusPHP, its pages cut down from what the real program sent. "picture": letters to type. "plain": the older form with the password in it. "look": other class names and columns.
/// "torn": a list nobody can read. "notice": a page before the first file. "soft": every address answers. "shut": only for a real browser.
/// tbdev: TBSource and TBDev, with words for headings and the file only on the result's own page. uteam: U-232, with links for headings and a button that has to be sent too. xbtit: XBTIT.
/// gazelle: Gazelle for films, its answers after its public documentation. "code": six digits on a page of their own. "alone": torrents without a group. "busy": asked too often. "bad": an answer that means harm.
/// All of these are written after the programs' public source. A password with "wrong" in it is refused, and where the site doesn't want to see the password only <see cref="Password"/> is right.
/// </summary>
public sealed class OtherPrograms : IOutside
{
    public sealed record Thing(string Name, string Imdb, double Gb, int Seeds, DateTime Added);

    public string Name => "programs";
    public const string Password = "made-up-pass-9071", Code = "135790";

    static readonly DateTime Day = new(2026, 12, 20, 10, 0, 0, DateTimeKind.Utc);

    public List<Thing> Things { get; } =
    [
        new("Arrival 2016 2160p UHD BluRay REMUX HDR HEVC Atmos-HARBOR", "tt2543164", 57.74, 41, Day),
        new("Arrival 2016 1080p BluRay x265 DTS-HD MA 7.1-HARBOR", "tt2543164", 7.26, 112, Day.AddHours(-25.5)),
        new("The Arrival 1996 1080p BluRay x264-OLD", "tt0115571", 6.1, 0, Day.AddYears(-3)),
        new("Slow Horses S01 1080p ATVP WEB-DL DDP5.1 Atmos H.264-PIER", "tt5875444", 13.04, 55, Day.AddDays(-30)),
        new("Slow Horses S01E02 1080p ATVP WEB-DL DDP5.1 Atmos H.264-PIER", "tt5875444", 2.24, 30, Day.AddDays(-40)),
        new("Past Lives 2023 1080p WEB-DL H.264-PIER", "", 4.84, 18, Day.AddDays(-70)),
    ];

    /// <summary>What arrived: the site, the method, the address and the names of the fields, never what was in them.</summary>
    public ConcurrentQueue<string> Asked { get; } = new();
    /// <summary>Every password that was sent as it is.</summary>
    public ConcurrentQueue<string> Passwords { get; } = new();

    readonly FakeUnit3d unit3d = new();
    readonly ConcurrentDictionary<string, bool> inside = new();
    int visits;

    /// <summary>What an address runs, for the sites of the prototype: https://quay.example runs NexusPHP. Null: something else.</summary>
    public static string? At(string host) => host.Contains("unit3d") ? "unit3d" : host.Contains("shield") ? "nexus-plain-shut" : host.StartsWith("quay", StringComparison.Ordinal) ? "nexus-plain" : null;

    /// <summary>The page to sign in on, from wherever somebody is.</summary>
    static IResult Out(string path) => Results.Redirect($"{string.Concat(Enumerable.Repeat("../", path.Count(c => c == '/')))}login.php?returnto={WebUtility.UrlEncode(path)}");

    /// <summary>Everybody is signed out.</summary>
    public void End() => inside.Clear();

    public void Map(IEndpointRouteBuilder at) => at.Map("/{site}/{**path}", (HttpContext c, string site, string? path) => Answer(c, site, path ?? ""));

    static IResult Page(string body, string head = "", int status = 200) => Results.Content($"<!doctype html><html><head>{head}<title>Made up</title></head><body>{body}</body></html>", "text/html; charset=utf-8", statusCode: status);
    static string H(string s) => WebUtility.HtmlEncode(s);
    static string Hash(string s) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(s)));

    public async Task<IResult> Answer(HttpContext c, string site, string path)
    {
        var form = c.Request.HasFormContentType ? await c.Request.ReadFormAsync() : null;
        Asked.Enqueue($"{site} {c.Request.Method} {path}{c.Request.QueryString}{(form is null ? "" : $" {string.Join(',', form.Keys)}")}");
        var has = site.Split('-');
        if (has.Contains("shut") && !c.Request.Headers.UserAgent.ToString().Contains("Mozilla", StringComparison.Ordinal)) return Page("Checking your browser", status: 403);
        var mine = c.Request.Cookies["pass"] is { } pass && (inside.ContainsKey(pass) || pass == "from-my-browser");
        if (has[0] == "unit3d") return path == "api/torrents/filter" ? unit3d.Filter(c, site, k => k.Length > 7 && Fits(k), $"https://{c.Request.Path.Value!.Split('/')[2]}") : path.StartsWith("torrent/download/", StringComparison.Ordinal) ? Torrent(path[17..].Split('.')[0]) : path == "" ? Page("<footer>UNIT3D v9.2.0</footer>") : Results.NotFound();
        return has[0] switch { "nexus" => Nexus(c, has, path, form, mine), "xbtit" => Xbtit(c, path, form, mine), "gazelle" => Gazelle(c, has, path, form, mine), _ => Tbdev(c, has, path, form, mine) };
    }

    IResult In(HttpContext c, string to)
    {
        var pass = $"in-{Interlocked.Increment(ref visits)}";
        inside[pass] = true;
        c.Response.Headers.Append("Set-Cookie", $"pass={pass}; path=/; HttpOnly");
        return Results.Redirect(to);
    }

    bool Fits(string? password)
    {
        if (password is not null) Passwords.Enqueue(password);
        return !string.IsNullOrEmpty(password) && !password.Contains("wrong", StringComparison.Ordinal);
    }

    IEnumerable<(Thing T, int Id)> Found(string? words, string? imdb = null) => Things.Select((t, i) => (t, i + 1)).Where(x => imdb is null ? (words ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(3).All(w => x.t.Name.Contains(w, StringComparison.OrdinalIgnoreCase)) : x.t.Imdb.Contains(imdb, StringComparison.Ordinal));

    static IResult Torrent(string? id) => int.TryParse(id, out var n) && n > 0 && n <= FakeReleases.All.Count ? Results.File(FakeReleases.Torrent(FakeReleases.All[n - 1]), "application/x-bittorrent") : Results.NotFound();

    static string Size(double gb, string between) => $"{gb.ToString("0.00", CultureInfo.InvariantCulture)}{between}GB";

    // ---------- Gazelle: docs/07-API.md in github.com/OPSnet/Gazelle, sections/login and sections/ajax/browse.php in github.com/Mosasauroidea/GazellePW ----------

    IResult Gazelle(HttpContext c, string[] has, string path, IFormCollection? form, bool mine)
    {
        var q = c.Request.Query;
        static IResult Say(object o) => Results.Json(o);
        const string Enter = """
            <span id="no-cookies" class="hidden warning">You appear to have cookies disabled.</span><form class="auth_form" name="login" id="loginform" method="post" action="login.php"><input class="Input" type="text" name="username" id="username" required="required" />
            <input class="Input" type="password" name="password" id="password" /><input class="Input" type="checkbox" id="keeplogged" name="keeplogged" value="1" /><input class="Button" type="submit" name="login" value="Log in" /></form>
            """;
        switch (path)
        {
            case "login.php" when q["act"] == "2fa":
                return form is null ? Page("<form class=\"auth_form\" name=\"login\" id=\"loginform\" method=\"post\" action=\"login.php?act=2fa\"><input type=\"text\" name=\"2fa\" maxlength=\"6\" /><input type=\"submit\" name=\"login\" value=\"Log in\" /></form>") : form["2fa"] == Code ? In(c, "index.php") : Results.Redirect("login.php?invalid2fa");
            case "login.php":
                return form is null ? Page(Enter) : !Fits(form["password"]) ? Page($"<span class=\"u-colorWarning\">Your username or password was incorrect.</span>{Enter}") : has.Contains("code") ? Results.Redirect("login.php?act=2fa") : In(c, "index.php");
            case "" or "index.php" when mine:
                return Page("<ul id=\"userinfo_username\"><li><a href=\"user.php?id=1\">norab</a></li><li><a href=\"logout.php?auth=a1\">Log out</a></li></ul>");
            case "ajax.php" when mine && q["action"] == "browse":
                if (has.Contains("busy")) return Say(new { status = "failure", error = "rate limit exceeded" });
                if (has.Contains("bad")) return Results.Text("""
                    {"status":"success","response":{"currentPage":1,"pages":1,"results":[{"groupId":1,"groupName":"Arrival","groupYear":2016,"torrents":[{"torrentId":"1&action=delete","fileName":"Arrival.2016.1080p"},
                    {"torrentId":2,"fileName":"\ud800","size":-1,"seeders":1e99,"time":"0000-00-00 00:00:00","resolution":{"a":1}},null]},{"groupName":"Arrival 2016 720p","torrentId":"../../x"},{"torrents":"x"},4]}}
                    """, "application/json");
                var words = q["searchstr"].ToString();
                var found = Found(words.StartsWith("tt", StringComparison.Ordinal) ? null : words, words.StartsWith("tt", StringComparison.Ordinal) ? words.TrimStart('t') : null).ToList();
                return Say(new { status = "success", response = new { currentPage = 1, pages = 1, results = has.Contains("alone")
                    ? found.Select(x => (object)new { groupId = $"{x.Id}", groupName = x.T.Name, torrentId = $"{x.Id}", tags = new[] { "drama" }, category = "Movies", fileCount = 1, groupTime = $"{new DateTimeOffset(x.T.Added).ToUnixTimeSeconds()}", size = (long)(x.T.Gb * 1e9), snatches = 4, seeders = x.T.Seeds, leechers = 0 })
                    : found.GroupBy(x => x.T.Imdb).Select(g => (object)new { groupId = g.First().Id, groupName = g.First().T.Name.Split(" 1080p")[0].Split(" 2160p")[0], groupYear = "", imdbId = g.Key, torrents = g.Select(x => new { torrentId = x.Id, fileName = x.T.Name, media = "", size = (long)(x.T.Gb * 1e9), seeders = x.T.Seeds, leechers = 0, snatches = 4, time = x.T.Added.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) }) }) } });
            case "torrents.php" when mine && q["action"] == "download":
                return Torrent(q["id"]);
            case "" or "index.php" or "ajax.php" or "torrents.php":
                return Out(path);
            default:
                return Results.NotFound();
        }
    }

    // ---------- NexusPHP: public/login.php, public/takelogin.php, app/Http/Controllers/AuthenticateController.php, include/functions.php torrenttable() ----------

    const string NexusSays = "<meta name=\"generator\" content=\"NexusPHP\" />", Challenge = "c4a11e09e", Salt = "5a17";

    IResult Nexus(HttpContext c, string[] has, string path, IFormCollection? form, bool mine)
    {
        var (q, proof) = (c.Request.Query, !has.Contains("plain"));
        IResult Inside(string body) => Page($"<table class=\"mainouter\"><tr><td><a href=\"usercp.php\">Me</a> <a href=\"logout.php\">[Logout]</a></td></tr><tr><td>{body}</td></tr></table>", NexusSays);
        switch (path)
        {
            case "login.php":
                return Page($"""
                    <form method="get" action="?"><select name="sitelanguage"><option value="6">English</option></select></form>
                    <form id="login-form" method="post" action="takelogin.php"><input type="hidden" name="secret" value=""><p>[<b>10</b>] failed logins in a row will result in banning your ip!</p>
                    <table><tr><td>Username:</td><td><input type="text" class="username" name="username" /></td></tr>
                    <tr><td>Password:</td><td><input type="password" class="password"{(proof ? "" : " name=\"password\"")} /></td></tr>
                    <tr><td>Two-Factor Authentication</td><td><input type="text" name="two_step_code" placeholder="If enabled must be filled in" /></td></tr>
                    {(has.Contains("picture") ? "<tr><td>Security Code:</td><td><input type=\"text\" name=\"imagestring\" value=\"\" /><input type=\"hidden\" name=\"imagehash\" value=\"467b\" /></td></tr>" : "")}
                    <tr><td><input class="checkbox" type="checkbox" name="logout" value="yes" /></td><td><input id="submit-btn" type="button" value="Login!" /></td></tr></table>{(proof ? "<input type=\"hidden\" name=\"response\" />" : "")}</form>
                    """, has.Contains("look") ? "" : NexusSays);
            case "api/challenge" when form is not null && proof:
                return Results.Json(new { ret = 0, msg = "ok", data = new { challenge = Challenge, secret = Salt } });
            case "takelogin.php" when form is not null:
                var right = proof ? form["response"] == Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(Challenge), Encoding.UTF8.GetBytes(Hash(Salt + Hash(Password))))) : Fits(form["password"]);
                if (has.Contains("picture") && form["imagestring"] != "abc123" || !right || has.Contains("code") && form["two_step_code"] != Code) return Page("<h2>Login failed!</h2><p>Username or password incorrect</p>", NexusSays);
                return In(c, "index.php");
            case "" or "index.php" or "usercp.php":
                return mine ? Inside("Welcome") : Out(path);
            case "torrents.php" when mine:
                var found = q["search_area"] == "4" ? Found(null, q["search"].ToString().TrimStart('t')) : Found(q["search"]);
                return Inside($"<form><input id=\"searchinput\" name=\"search\" type=\"text\" value=\"{H(q["search"].ToString())}\"/></form>{(found.Any() ? List(has, found) : "<h2>Search results</h2><table><tr><td class=\"text\">Nothing found! Try again with a refined search string.</td></tr></table>")}");
            case "details.php" when mine:
                return Inside($"<h1>{H(Things[int.Parse(q["id"]!, CultureInfo.InvariantCulture) - 1].Name)}</h1><a href=\"download.php?id={q["id"]}\">[Download]</a>");
            case "download.php" when mine:
                return has.Contains("notice") ? Inside("<h1>Before your first download</h1><form action=\"downloadnotice.php\" method=\"post\"><input type=\"submit\" value=\"I read it\"></form>") : Torrent(q["id"]);
            case "torrents.php" or "details.php" or "download.php":
                return Out(path);
            default:
                return has.Contains("soft") ? Page("Welcome") : Results.NotFound();
        }
    }

    static string List(string[] has, IEnumerable<(Thing T, int Id)> found)
    {
        // "torn": the new look has no heading movo knows and no table either
        if (has.Contains("torn")) return string.Concat(found.Select(x => $"<div class=\"card\"><a href=\"details.php?id={x.Id}\">{H(x.T.Name)}</a><a href=\"download.php?id={x.Id}\">Get</a></div>"));
        var look = has.Contains("look");
        string Top(int n, string what) => $"<td class=\"{(look ? "x" : "colhead")}\"><a href=\"?search=x&amp;sort={n}&amp;type=desc\"><img class=\"{what}\" src=\"pic/trans.gif\" alt=\"{what}\" /></a></td>";
        return $"""
            <table class="{(look ? "neu" : "torrents")}" width="100%"><tr><td>Type</td><td><a href="?sort=1&amp;type=asc">Name</a></td>{(look ? "<td colspan=\"2\">Rating</td>" : "")}{Top(3, "comments")}{Top(4, "time")}{Top(5, "size")}{Top(7, "seeders")}{Top(8, "leechers")}{Top(6, "snatched")}<td>Uploader</td></tr>
            {string.Concat(found.Select(x => $"""
                <tr><td><a href="?cat=401"><img alt="Movies" title="Movies" /></a></td>
                <td><table class="torrentname"><tr><td class="embedded"><a title="{H(x.T.Name)}" href="details.php?id={x.Id}&amp;hit=1"><b>{H(look ? x.T.Name[..18] + ".." : x.T.Name)}</b></a><b> (<font class='new'>NEW</font>)</b><br />降临</td><td class="embedded"><a href="download.php?id={x.Id}"><img class="download" alt="download" /></a><br /><a href="javascript: bookmark({x.Id},0);"><img alt="Unbookmarked" title="Bookmark" /></a></td></tr></table></td>
                {(look ? "<td>7.9</td><td>8.1</td>" : "")}<td><a href="comment.php?action=add&amp;pid={x.Id}" title="Add&nbsp;comment">0</a></td><td class="nowrap"><span title="{x.T.Added:yyyy-MM-dd HH:mm:ss}">8 days<br />17 hours</span></td><td>{Size(x.T.Gb, "<br />")}</td>
                <td>{(x.T.Seeds > 0 ? $"<b><a href=\"details.php?id={x.Id}&amp;hit=1&amp;dllist=1#seeders\">{x.T.Seeds}</a></b>" : "<span class=\"red\">0</span>")}</td><td>4</td><td><a href="viewsnatches.php?id={x.Id}"><b>6</b></a></td><td><i>Anonymous</i></td></tr>
                """))}</table>
            """;
    }

    // ---------- TBSource and TBDev: browse.php, login.php, torrenttable(). U-232: include/torrenttable_functions.php ----------

    IResult Tbdev(HttpContext c, string[] has, string path, IFormCollection? form, bool mine)
    {
        var (q, links) = (c.Request.Query, has[0] == "uteam");
        IResult Inside(string body) => Page($"<table class=\"mainouter\"><tr><td><a href=\"my.php\">Me</a> <a href=logout.php>Logout</a></td></tr><tr><td class=\"outer\">{body}</td></tr></table>");
        switch (path)
        {
            case "login.php":
                return Page($"""
                    <form method="post" action="takelogin.php"><table border="0"><tr><td class=rowhead>Username:</td><td align=left><input type="text" size=40 name="username" /></td></tr>
                    <tr><td class=rowhead>Password:</td><td align=left><input type="password" size=40 name="password" /></td></tr></table>
                    {(has.Contains("picture") ? "<div id='captchalogin'></div>" : "")}{(links ? "<input name=\"submitme\" type=\"submit\" value=\"...\"><input name=\"submitme\" type=\"submit\" value=\"X\">" : "<input type=\"submit\" value=\"Log in!\" class=btn>")}</form>
                    """);
            case "takelogin.php" when form is not null:
                return Fits(form["password"]) && (!links || form.ContainsKey("submitme")) ? In(c, "my.php") : Page("<h2>Login failed!</h2><p>Username or password incorrect</p>");
            case "" or "index.php" or "my.php":
                return mine ? Inside("Welcome") : Out(path);
            case "browse.php" when mine:
                var found = Found(q["search"]).ToList();
                return Inside($"<form method=\"get\" action=browse.php><input type=\"text\" name=\"search\" size=40 value=\"{H(q["search"].ToString())}\" /></form>{(found.Count == 0 ? "<h2>Nothing found!</h2><p>Try again with a refined search string.</p>" : links ? Links(found) : Words(found))}");
            case "details.php" when mine:
                return Inside($"<h1>{H(Things[int.Parse(q["id"]!, CultureInfo.InvariantCulture) - 1].Name)}</h1><table><tr><td class=rowhead>Download</td><td><a class=\"index\" href=\"download.php/{q["id"]}/file.torrent\">file.torrent</a></td></tr></table>");
            case "browse.php" or "details.php":
                return Out(path);
            default:
                if (!path.StartsWith("download.php", StringComparison.Ordinal)) return Results.NotFound();
                return mine ? Torrent(q["torrent"].FirstOrDefault() ?? path.Split('/').ElementAtOrDefault(1)) : Out(path);
        }
    }

    static string Words(IEnumerable<(Thing T, int Id)> found) => $"""
        <table border="1"><tr><td class="colhead" align="center">Type</td><td class="colhead" align=left>Name</td><td class="colhead" align=right>Files</td><td class="colhead" align=right>Comm.</td><td class="colhead">Added</td><td class="colhead">TTL</td><td class="colhead">Size</td><td class="colhead">Snatched</td><td class="colhead" align=right>Seeders</td><td class="colhead" align=right>Leechers</td><td class="colhead" align=center>Upped&nbsp;by</td></tr>
        {string.Concat(found.Select(x => $"""
            <tr><td align=center><a href="browse.php?cat=1"><img border="0" alt="Movies" /></a></td><td align=left><a href="details.php?id={x.Id}&amp;hit=1"><b>{H(x.T.Name)}</b></a></td>
            <td align="right"><b><a href="details.php?id={x.Id}&amp;hit=1&amp;filelist=1">3</a></b></td><td align="right">0</td><td align=center><nobr>{x.T.Added:yyyy-MM-dd}<br />{x.T.Added:HH:mm:ss}</nobr></td><td align=center>650<br>hours</td><td align=center>{Size(x.T.Gb, "<br>")}</td><td align=center>6<br>times</td>
            {(x.T.Seeds > 0 ? $"<td align=right><b><a href=details.php?id={x.Id}&amp;hit=1&amp;toseeders=1><font color=#000000>{x.T.Seeds}</font></a></b></td>" : "<td align=\"right\"><span class=\"red\">0</span></td>")}<td align="right">4</td><td align=center><i>(unknown)</i></td></tr>
            """))}</table>
        """;

    static string Links(IEnumerable<(Thing T, int Id)> found) => $"""
        <table class='table table-bordered'><tr><td class='text-center'>Type</td><td class='text-left'><a href='/browse.php?sort=1&amp;type=asc'>Name</a></td><td class='text-left'><img src='zip.gif' alt='Download' /></td><td><a href='/browse.php?sort=2&amp;type=desc'>Files</a></td><td><a href='/browse.php?sort=3&amp;type=desc'>Comments</a></td><td><a href='/browse.php?sort=4&amp;type=desc'>Added</a></td><td><a href='/browse.php?sort=5&amp;type=desc'>Size</a></td><td><a href='/browse.php?sort=6&amp;type=desc'>Snatched</a></td><td><a href='/browse.php?sort=7&amp;type=desc'>Seeders</a></td><td><a href='/browse.php?sort=8&amp;type=desc'>Leechers</a></td></tr>
        {string.Concat(found.Select(x => $"""
            <tr class='browse_color'><td align='center'><a href='browse.php?cat=1'>Movies</a></td><td align='left'><a href='details.php?id={x.Id}' onmouseover="Tip('<b>x</b><br /><b>Size:&nbsp;1 GB</b>');"><b>{H(x.T.Name)}</b></a></td><td class='text-center'><a href="download.php?torrent={x.Id}"><img src='zip.gif' alt='Download This Torrent!' title='Download This Torrent!' /></a></td>
            <td class='text-right'><b><a href='filelist.php?id={x.Id}'>3</a></b></td><td class='text-right'>0</td><td class='text-center'><span style='white-space: nowrap;'>{x.T.Added.ToString("MMM d yyyy", CultureInfo.InvariantCulture)}<br /> {x.T.Added.ToString("hh:mm tt", CultureInfo.InvariantCulture)}</span></td><td class='text-center'>{Size(x.T.Gb, "<br />")}</td><td class='text-center'>6<br />times</td>
            {(x.T.Seeds > 0 ? $"<td class='text-right'><b><a href='peerlist.php?id={x.Id}#seeders'><font color='#000000'>{x.T.Seeds}</font></a></b></td>" : "<td class='text-right'><span class='red'>0</span></td>")}<td class='text-right'>0</td></tr>
            """))}</table>
        """;

    // ---------- XBTIT: login.php, torrents.php, style/xbtit_default/torrent.list.tpl ----------

    IResult Xbtit(HttpContext c, string path, IFormCollection? form, bool mine)
    {
        var q = c.Request.Query;
        const string Enter = "<form method=\"post\" action=\"index.php?page=login&amp;returnto=index.php\"><table class=\"lista\"><tr><td>User Name:</td><td><input type=\"text\" size=\"40\" name=\"uid\" value=\"\" /></td></tr><tr><td>Password:</td><td><input type=\"password\" size=\"40\" name=\"pwd\" /></td></tr></table><input type=\"submit\" value=\"Confirm\" /></form>";
        IResult Show(string body) => Page($"{(mine ? "<a class=\"mainmenu\" href=\"logout.php\">(Logout)</a>" : "<a href=\"index.php?page=login\">Login</a>")}{body}");
        if (path == "download.php") return mine ? Torrent(q["id"].ToString().TrimStart('0')) : Results.Redirect("index.php?page=login");
        if (path is not ("" or "index.php")) return Results.NotFound();
        if (q["page"] == "login") return form is null ? Show(Enter) : Fits(form["pwd"]) ? In(c, "index.php") : Show($"<span style=\"color:#FF0000;\">Bad username or password</span>{Enter}");
        if (q["page"] != "torrents") return Show("Welcome");
        if (!mine) return Show("<p>Not authorized</p>");
        var found = Found(q["search"]).ToList();
        string Top(int n, string what) => $"<td align=\"center\" class=\"header\"><a href=\"index.php?page=torrents&amp;order={n}&amp;by=2\">{what}</a></td>";
        return Show($"""
            <form action="index.php" method="get" name="torrent_search"><input type="hidden" name="page" value="torrents" /><input type="text" name="search" value="" /></form>
            <table width="100%"><tr><td><table width="100%" class="lista"><tr><td class="header">Cat.</td>{Top(2, "Name")}<td class="header">Dl</td>{Top(3, "Added")}{Top(4, "Size")}{Top(5, "S")}{Top(6, "L")}</tr>
            {string.Concat(found.Select(x => $"""
                <tr><td class="lista"><a href="index.php?page=torrents&amp;category=1"><img alt="Movies" /></a></td><td class="lista"><a href="index.php?page=torrent-details&amp;id=000{x.Id}" title="View details: {H(x.T.Name)}">{H(x.T.Name)}</a></td><td class="lista"><a href="download.php?id=000{x.Id}&amp;f={WebUtility.UrlEncode(x.T.Name)}.torrent"><img alt="torrent" /></a></td>
                <td class="lista">{x.T.Added.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)}</td><td class="lista">{Size(x.T.Gb, " ")}</td><td class="lista green"><a href="index.php?page=peers&amp;id=000{x.Id}">{x.T.Seeds}</a></td><td class="lista">4</td></tr>
                """))}</table></td></tr></table>
            """);
    }
}
