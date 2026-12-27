using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>
/// nCore, made up, with pages built like the real ones: --Outside:NCore http://localhost:7704/ncore/. Nora77 with "right" gets in, Aron77 needs the code 123456 too.
/// Everybody else gets in with any password that has no "wrong" in it. nora_b, who the use cases are about, needs any six digits but 000000 as well. "person" in a password shows a test for people.
/// </summary>
public sealed class FakeNCore : IOutside
{
    public string Name => "ncore";
    /// <summary>Ends every session that a password began, as nCore does now and then.</summary>
    public int Round { get; set; } = 1;
    public int SignIns;
    /// <summary>No password is right any more.</summary>
    public bool Refuses { get; set; }
    /// <summary>The list has another look, and movo can't read it.</summary>
    public bool Changed { get; set; }
    /// <summary>What was searched for, as "imdb tt2543164".</summary>
    public List<string> Searches { get; } = [];

    /// <summary>Everything the made-up sites have, and the film that a test asks for.</summary>
    static readonly FakeRelease[] All = [.. FakeReleases.All, .. new[] { ("Arrival.2016.1080p.BluRay.x265.DTS.HUN.ENG-PELIKAN", 9.4, 71), ("Arrival.2016.2160p.WEB-DL.DV.HDR.DDP5.1.H.265-LANTERN", 16.2, 44) }
        .Select((r, n) => new FakeRelease(FakeReleases.All.Count + 1 + n, r.Item1, r.Item2, r.Item3, 300, new("m-329865", TitleKind.Movie, "Arrival", "Arrival", 2016, [], [], "en", "tt2543164", null, 116, null), 2040))];

    bool In(HttpContext c)
    {
        var cookies = c.Request.Headers.Cookie.ToString();
        return cookies.Length > 0 && !cookies.Contains("wrong") && !cookies.Contains("expired") && (c.Request.Cookies["visit"] is not { } visit || visit == $"{Round}");
    }

    static string Kind(FakeRelease r) => (r.Category switch { 2030 => "xvid", < 5000 => "hd", 5030 => "xvidser", _ => "hdser" }) + (r.Name.Contains(".HUN") ? "_hun" : "");

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/login.php", (HttpContext c) => Page($"""
            <form method="post" action="login.php" name="login" id="loginform"><input type="hidden" name="set_lang" value="hu"><input type="hidden" name="submitted" value="1">
            <input type="text" id="nev" name="nev"><input type="password" name="pass">{(c.Request.QueryString.Value == "?2fa" ? "<input name=\"2factor\" type=\"text\">" : "")}</form>
            """));
        at.MapPost("/login.php", async (HttpContext c) =>
        {
            Interlocked.Increment(ref SignIns);
            var form = await c.Request.ReadFormAsync();
            var (name, password, code) = (form["nev"].ToString(), form["pass"].ToString(), form["2factor"].ToString());
            if (password.Contains("person")) return Page("<form name=\"login\"><input name=\"nev\"><input type=\"password\" name=\"pass\"><div class=\"g-recaptcha\" data-sitekey=\"made-up\"></div></form>");
            if (Refuses) return Results.Redirect("login.php?problema=1");
            if (name is "Nora77" or "Aron77" ? password != "right" : password.Contains("wrong") || name.Length == 0) return Results.Redirect("login.php?problema=1");
            if (!(name switch { "Aron77" => code == "123456", "nora_b" => code is { Length: 6 } and not "000000", _ => true })) return Results.Redirect(code.Length > 0 ? "login.php?problema=1" : "login.php?2fa");
            c.Response.Cookies.Append("visit", $"{Round}");
            return Results.Redirect("index.php");
        });
        at.MapGet("/index.php", (HttpContext c) => In(c) ? Page("<a href=\"profile.php?id=77\">Nora77</a><a href=\"torrents.php\">Torrentek</a>") : Results.Redirect("login.php"));
        at.MapGet("/torrents.php", (HttpContext c) => c.Request.Query["action"].ToString() is not { Length: > 0 } what ? List(c, k => c.Request.Query[k]) : !In(c) ? Results.Redirect("login.php")
            : All.FirstOrDefault(r => $"{r.Number}" == c.Request.Query["id"]) is not { } r ? Page("<div>Nincs ilyen torrent</div>")
            : what == "download" ? c.Request.Query["key"] == "made-up" ? Results.File(FakeReleases.Torrent(r), "application/x-bittorrent") : Results.StatusCode(403)
            : Page($"<div class=\"torrent_reszletek\"><a href=\"torrents.php?action=download&amp;id=1000{r.Number}&amp;key=made-up\">Another one</a><a href=\"torrents.php?action=download&amp;id={r.Number}&amp;key=made-up\">{r.Name}</a></div>"));
        at.MapPost("/torrents.php", async (HttpContext c) => { var form = await c.Request.ReadFormAsync(); return List(c, k => form[k]); });
    }

    IResult List(HttpContext c, Func<string, Microsoft.Extensions.Primitives.StringValues> field)
    {
        if (!In(c)) return Results.Redirect("login.php");
        var (words, by, only, number) = (field("mire").ToString(), field("miben").ToString(), field("kivalasztott_tipus[]"), int.TryParse(field("oldal").ToString(), out var n) ? n : 1);
        if (words.Length > 0 && number == 1) lock (Searches) Searches.Add($"{by} {words}");
        var found = All.Where(r => (words.Length == 0 || (by == "imdb" ? r.Title.ImdbId == words : FakeReleases.Named(words).Contains(r))) && (field("tipus") != "kivalasztottak_kozott" || only.Contains(Kind(r)))).OrderBy(r => r.DaysOld).ToList();
        var kept = string.Concat(only.Select(k => $"&amp;kivalasztott_tipus[]={k}"));
        var pager = string.Concat(Enumerable.Range(1, (found.Count + 24) / 25).Where(p => p != number).Select(p => $"<a href=\"torrents.php?oldal={p}&amp;tipus={field("tipus")}{kept}&amp;mire={Uri.EscapeDataString(words)}&amp;miben={by}\"><strong>{p}</strong></a>"));
        var rows = string.Concat(found.Skip((number - 1) * 25).Take(25).Select(r => Changed ? $"<p><a href=\"torrents.php?action=details&amp;id={r.Number}\">{r.Name}</a></p>" : Row(r)));
        return Page($"<div>Hello Nora77, 3 messages</div><form method=\"post\" action=\"torrents.php\" id=\"kereses_mezo\"><input name=\"mire\"><select name=\"tipus\"><option value=\"all\">All</option></select></form><div id=\"pager_top\">{pager}</div><div class=\"box_torrent_all\">{rows}</div>");
    }

    static string Row(FakeRelease r)
    {
        var (link, day) = ($"torrents.php?action=details&amp;id={r.Number}", DateTime.Today.AddDays(-r.DaysOld));
        return $"""
            <div class="box_torrent"><div class="box_alap_img"><a href="/torrents.php?tipus={Kind(r)}"><img class="categ_link" alt="{Kind(r)}"></a></div><div class="box_nagy2">
            <div class="box_nev2"><div class="tabla_szoveg"><div class="torrent_txt"><a href="{link}" title="{r.Name}"><nobr>{r.Name[..Math.Min(20, r.Name.Length)]}...</nobr></a>
            <div class="siterank"><a class="infolink" href="https://none.st/?q=https://imdb.com/title/{r.Title.ImdbId}/"><b>[</b>imdb: 8<b>]</b></a></div></div></div><div class="torrent_ok"></div></div>
            <div class="box_feltoltve2">{day:yyyy-MM-dd}<br>12:30:15</div><div class="box_meret2">{r.Gb.ToString("0.00", System.Globalization.CultureInfo.InvariantCulture)} GiB</div><div class="box_d2">++</div>
            <div class="box_s2"><a class="torrent" href="{link}&amp;peers=1#peers">{r.Seeds}</a></div><div class="box_l2"><a class="torrent" href="{link}&amp;peers=1#peers">2</a></div><div class="box_feltolto2">Anonymous</div></div></div>
            """;
    }

    static IResult Page(string body) => Results.Content($"<!doctype html><html><body>{body}</body></html>", "text/html; charset=utf-8");
}

/// <summary>
/// Tidepool, the invented site of docs/site-files.md. mira with "right" gets in, mira2 needs the code 246810 too, the cookie tide=mira works as well.
/// "closed" as a name shows a page that wants to see a person. Changed: the site has a new look and the file doesn't fit any more.
/// </summary>
public sealed class FakeTidepool : IOutside
{
    public string Name => "tidepool";
    public bool Changed { get; set; }
    /// <summary>Ends every session, as a site does now and then.</summary>
    public int Round { get; set; } = 1;
    public int SignIns;
    public string Password { get; set; } = "right";
    public bool Down { get; set; }

    bool In(HttpContext c) => c.Request.Cookies["tide"] is { } t && (t == "mira" || t == $"in{Round}");

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/", (HttpContext c) => Page($"<h1>Tidepool</h1>{(In(c) ? Leave : "")}"));
        at.MapGet("/enter", () => Down ? Results.StatusCode(503) : Page(EnterForm));
        at.MapPost("/enter", async (HttpContext c) =>
        {
            Interlocked.Increment(ref SignIns);
            var form = await c.Request.ReadFormAsync();
            var who = form["who"].ToString();
            if (form["token"] != "t0k3n" || form["password"] != Password || who is not ("mira" or "mira2")) return Page("<p>Wrong name or password</p>" + EnterForm);
            if (who == "mira2") { c.Response.Cookies.Append("half", "yes"); return Results.Redirect("/tidepool/enter/code"); }
            c.Response.Cookies.Append("tide", $"in{Round}", new() { HttpOnly = true });
            return Results.Redirect("/tidepool/");
        });
        at.MapGet("/enter/code", (HttpContext c) => c.Request.Cookies["half"] is null ? Results.Redirect("/tidepool/enter") : Page(CodeForm));
        at.MapPost("/enter/code", async (HttpContext c) =>
        {
            if (c.Request.Cookies["half"] is null || (await c.Request.ReadFormAsync())["digits"] != "246810") return Page("<p>Wrong code</p>" + CodeForm);
            c.Response.Cookies.Append("tide", $"in{Round}", new() { HttpOnly = true });
            return Results.Redirect("/tidepool/");
        });
        at.MapGet("/browse", (HttpContext c, string? find, string? shelf) =>
        {
            if (!In(c)) return Results.Redirect("/tidepool/enter");
            var all = FakeReleases.Named(find ?? "").Where(r => shelf != "films" || r.Category < 5000).Where(r => shelf != "shows" || r.Category >= 5000).Take(30).ToList();
            var rows = string.Concat(all.Select(r => $"<tr><td class=\"name\"><a href=\"/tidepool/thing/{r.Number}\">{r.Name}</a></td><td class=\"dl\"><a href=\"/tidepool/get/{r.Number}\">Get</a></td><td class=\"size\">{(r.Gb * 1e9 / 1073741824).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture)} GiB</td><td class=\"people\">{r.Seeds} sharing</td><td class=\"when\">{r.DaysOld} days ago</td></tr>"));
            return Page(Changed ? $"{Leave}<div class=\"cards\">{all.Count} things</div>" : $"{Leave}{(all.Count == 0 ? "<p class=\"none\">Nothing here</p>" : $"<table class=\"finds\"><tbody>{rows}</tbody></table>")}");
        });
        at.MapGet("/get/{number:int}", (HttpContext c, int number) => In(c) ? Results.File(FakeReleases.Torrent(FakeReleases.All[number - 1]), "application/x-bittorrent") : Results.Redirect("/tidepool/enter"));
    }

    const string Leave = "<a class=\"leave\" href=\"/tidepool/leave\">Leave</a>";
    const string EnterForm = "<form id=\"enter\" method=\"post\" action=\"/tidepool/enter\"><input type=\"hidden\" name=\"token\" value=\"t0k3n\"><input name=\"who\"><input type=\"password\" name=\"password\"></form>";
    const string CodeForm = "<form method=\"post\" action=\"/tidepool/enter/code\"><input name=\"digits\"></form>";

    IResult Page(string body) => Results.Content($"<!doctype html><html><head><title>{WebUtility.HtmlEncode("Tidepool")}</title></head><body>{body}</body></html>", "text/html; charset=utf-8");
}

/// <summary>Internet Archive, made up, with a few films in it: --Outside:Archive http://localhost:7704/archive/</summary>
public sealed class FakeArchive : IOutside
{
    public string Name => "archive";
    public bool Down { get; set; }
    public Func<Task> Wait { get; init; } = () => Task.CompletedTask;
    /// <summary>Only the films that really are there, as in the prototype.</summary>
    public bool Free { get; init; }

    static readonly (string Id, string Title, int Year, long Size, int Height, int Width)[] Films =
    [
        ("past_lives_made_up", "Past Lives", 2023, 3_900_000_000, 1080, 1920),
        ("night_dead_made_up", "Night of the Living Dead", 1968, 700_000_000, 480, 640), ("night_dead_720", "Night of the Living Dead", 1968, 1_600_000_000, 720, 960), ("night_dead_1080", "Night of the Living Dead", 1968, 7_900_000_000, 1080, 1440), ("night_dead_sharp", "Night of the Living Dead", 1968, 4_400_000_000, 1080, 1440),
        ("nosferatu_made_up", "Nosferatu", 1922, 1_600_000_000, 720, 960), ("nosferatu_1080", "Nosferatu", 1922, 7_900_000_000, 1080, 1440), ("nosferatu_sharp", "Nosferatu", 1922, 4_400_000_000, 1080, 1440), ("nosferatu_480", "Nosferatu", 1922, 700_000_000, 480, 640),
        ("his_girl_friday_made_up", "His Girl Friday", 1940, 1_600_000_000, 720, 960), ("his_girl_friday_1080", "His Girl Friday", 1940, 7_900_000_000, 1080, 1440), ("his_girl_friday_sharp", "His Girl Friday", 1940, 4_400_000_000, 1080, 1440), ("his_girl_friday_480", "His Girl Friday", 1940, 700_000_000, 480, 640),
    ];

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/", () => Results.Text("<h1>Made up</h1>", "text/html"));
        at.MapGet("/advancedsearch.php", async (string q) => { await Wait(); return Found(q); });
        at.MapGet("/metadata/{id}/files", (string id) => Films.FirstOrDefault(f => f.Id == id) is { Id: not null } f
            ? Results.Json(new { result = new[] { new { name = $"{id}.mp4", format = "h.264", size = $"{f.Size}", height = $"{f.Height}", width = $"{f.Width}" }, new { name = $"{id}.jpg", format = "JPEG", size = "20000", height = "9000", width = "9000" } } })
            : Results.Json(new { error = "Couldn't locate item" }));
        at.MapGet("/metadata/{id}", (string id) => Films.FirstOrDefault(f => f.Id == id) is { Id: not null } f ? Results.Json(new { item_size = f.Size, metadata = new { title = f.Title, year = $"{f.Year}" } }) : Results.Json(new { }));
        at.MapGet("/download/{id}/{file}", (string id) => Results.File(FakeReleases.Torrent(FakeReleases.All[0]), "application/x-bittorrent"));
    }

    IResult Found(string q) => Down ? Results.Text("busy", statusCode: 503) : Results.Json(new
    {
        response = new { numFound = q.Contains("night of the living dead") ? 263 : q.Contains("nosferatu") ? 118 : q.Contains("girl friday") ? 74 : Free ? 0 : 1, docs = Films.Where(f => (!Free || f.Year < 1970) && q.Contains(f.Title.ToLowerInvariant())).Select(f => new { identifier = f.Id, title = f.Title, year = f.Year, item_size = f.Size, publicdate = "2011-04-02T10:00:00Z" }) },
    });
}
