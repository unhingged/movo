using Movo;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Movo.Downloads;

namespace Staging;

/// <summary>The addresses under /stage, for tools/look.mjs, tools/cases.mjs and for people. tools/README.md lists them.</summary>
static class Doors
{
    public static void Map(WebApplication app, World w)
    {
        app.UseExceptionHandler(e => e.Run(async c =>
        {
            var what = c.Features.Get<Microsoft.AspNetCore.Diagnostics.IExceptionHandlerFeature>()?.Error;
            c.Response.StatusCode = what is KeyNotFoundException ? 404 : 500;
            await c.Response.WriteAsync($"{what?.Message}\n{(what is KeyNotFoundException ? "" : what?.StackTrace)}\n");
        }));
        app.UseRouting();
        var at = app.MapGroup("/stage");

        foreach (var kind in new[] { "world", "case" })
            at.MapMethods($"/{kind}/{{what}}", ["GET", "POST"], async (string what, HttpContext c, bool? stay) =>
            {
                var (path, who) = await w.Fill(what);
                if (who is null) Sessions.TakeCookie(c); else await SignIn(w, c, who);
                // Somebody who types the address wants to see it
                return HttpMethods.IsGet(c.Request.Method) && stay != true && c.Request.Headers.Accept.ToString().Contains("text/html") ? Results.Redirect(path) : Results.Json(new { path, @as = who });
            });

        at.MapGet("/as/{who}", async (string who, HttpContext c, string? to) =>
        {
            if (who is "nobody") Sessions.TakeCookie(c); else await SignIn(w, c, who);
            return to is not null ? Results.Redirect(to) : Results.Content($"<!doctype html><meta charset=utf-8><title>{who}</title><p>Signed in: {who}. <a href=\"/\">Open movo</a>", "text/html");
        });

        at.MapGet("/path/{view}", (string view, HttpContext c) => new { path = Path(w, view, new JsonObject(c.Request.Query.Select(q => KeyValuePair.Create(q.Key, (JsonNode?)q.Value.ToString())))) });

        // The same, and opens it. For pages whose address has a number that is new after every reset
        at.MapGet("/go/{view}", (string view, HttpContext c) => Results.Redirect(Path(w, view, new JsonObject(c.Request.Query.Select(q => KeyValuePair.Create(q.Key, (JsonNode?)q.Value.ToString()))))));

        at.MapPost("/time/{steps:int}", async (int steps) =>
        {
            for (var i = 0; i < steps; i++)
            {
                w.Clock.Skip(w.Outside.Programs.Step());
                await w.Rounds.Settle();
            }

            return new { now = w.Clock.GetUtcNow() };
        });

        // For what waits for an hour of the day, such as a download at night: /stage/clock/320 is 320 minutes later
        at.MapPost("/clock/{minutes:double}", async (double minutes) => { w.Clock.Skip(TimeSpan.FromMinutes(minutes)); await w.Rounds.Settle(); return new { now = w.Clock.GetUtcNow() }; });

        // The made-up OpenSubtitles answers at once, and what movo says meanwhile is gone before anybody sees it. From now on each answer takes this long
        at.MapPost("/slow/{ms:int}", (int ms) => { w.Outside.Words.Before = _ => Task.Delay(Math.Min(ms, 5000)); return new { ms }; });
        at.MapPost("/break/{what}", async (string what, string? path, double? free, bool settle = true) => await Break(w, what, path, free, true, settle));
        at.MapPost("/mend/{what}", async (string what, string? path, double? free, bool settle = true) => await Break(w, what, path, free, false, settle));

        at.MapGet("/clock.js", (HttpContext c) =>
        {
            c.Response.Headers.CacheControl = "no-store";
            return Results.Text(Clock(w.Clock.GetUtcNow().ToUnixTimeMilliseconds()), "text/javascript");
        });

        at.MapGet("/pushes", () => w.Outside.Ntfy.Messages.Values.Select(m => new { m.Title, m.Text, m.Buttons }));
        at.MapGet("/letters", () => w.Outside.Resend.Inbox.Select(m => new { m.To, m.Subject, m.Text, m.Html }));
        // What "movo new-password owner" says in a terminal
        at.MapPost("/owner", async (HttpContext c) =>
        {
            var (link, code) = await w.Use<IPeople, (string, string)>(p => p.OwnerKey((w.State["server"].Text("url") ?? $"{c.Request.Scheme}://{c.Request.Host}").TrimEnd('/')));
            return new { link, code };
        });

        at.MapGet("/state", () => new { what = w.What, asked = w.Outside.Movies.Asked, now = w.Clock.GetUtcNow(), database = File.Exists($"{World.Data}/movo.db"), torrents = w.Outside.Programs.Torrents.Select(t => new { t.Name, t.Done, t.Folder, t.Tags }), jobs = w.Outside.Programs.Jobs.Select(t => new { t.Name, t.Done }) });
        at.MapGet("/files", (string? path) => Directory.Exists(path ?? "/media") ? Directory.EnumerateFileSystemEntries(path ?? "/media", "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal).Take(5000).Select(f => new { path = f, id = File.Exists(f) ? Movo.Downloads.Disk.Number(f) : null, size = File.Exists(f) ? new FileInfo(f).Length : (long?)null }) : []);
        at.MapFallback(() => Results.NotFound("The stage has nothing at this address. tools/README.md lists them.\n"));
    }

    static async Task SignIn(World w, HttpContext c, string who)
    {
        // The device the person has in the prototype. Signing in again changes nothing, so it can't end anybody else's
        var token = await w.Use<Db, string>(async db =>
        {
            if (!await db.People.AnyAsync(p => p.Id == who)) throw new KeyNotFoundException($"Nobody here is called {who}.");
            return w.Devices.TryGetValue(who, out var t) && Ids.Hash(t) is var hash && await db.Sessions.AnyAsync(s => s.TokenHash == hash) ? t : w.Devices[who] = await new Sessions(db, new Seen(), w.Clock).Start(who, "This browser");
        });
        Sessions.GiveCookie(c, token);
    }

    /// <summary>Where a screen of the prototype is in the real app.</summary>
    public static string Path(World w, string view, JsonObject? p)
    {
        string? P(string key) => p?[key]?.ToString();
        var id = P("id") ?? "";
        return view switch
        {
            "discover" or "search" or "library" or "overview" or "requests" or "mine" or "people" or "indexers" or "settings" or "health" or "server" or "setup" or "signin" or "forgot" => $"/{view}{(P("q") is { } q ? $"?q={Uri.EscapeDataString(q)}" : "")}",
            "title" => $"/title/{Worlds.Title(id).MovoId}",
            "request" => $"/requests/{id}",
            "person" => $"/people/{id}",
            "activity" => "/downloads",
            "check" => w.Use<Db, string>(async db => $"/checks?id={(await db.Set<Job>().Where(j => j.RequestId == id && j.Stage == Stage.Checking).FirstOrDefaultAsync())?.Id ?? id}").GetAwaiter().GetResult(),
            "indexer" => $"/indexers/{IndexerId(w, id)}",
            "settings-folders" or "settings-quality" or "settings-downloads" or "settings-backup" or "settings-about" or "settings-places" or "settings-tags" or "settings-scores" => $"/settings/{view.Replace("settings-", "")}",
            "settings-player" => "/settings/jellyfin",
            "settings-playing" => "/settings/playing",
            "tv" => "/tv",
            "watch" => $"/watch/{Worlds.Title(id).MovoId}{(P("s") is { } season ? $"?season={season}&episode={P("n")}{(P("at") is { } from ? $"&from={from}" : "")}" : P("at") is { } since ? $"?from={since}" : "")}",
            "settings-subtitles" => "/settings/subtitles",
            "settings-subtitles-log" => "/settings/subtitles/history",
            "settings-alerts" => "/settings/notifications",
            "join" => $"/join#{w.Secrets.GetValueOrDefault(P("code") ?? "old") ?? P("code") ?? "old"}",
            "notes" or "account" => $"/{view}",
            "inbox" => "/stage/letters",
            "motion" => "/discover",
            "start" => w.State["setup"].Is("done") ? "/" : "/setup",
            _ => throw new KeyNotFoundException($"The prototype has no screen \"{view}\", or the stage doesn't know it."),
        };
    }

    static string IndexerId(World w, string id)
    {
        var name = w.State.Each("indexers").FirstOrDefault(i => i.Text("id") == id)?.Text("name");
        return w.Ask("nora", "GET", "/indexers").GetAwaiter().GetResult()?.AsArray().FirstOrDefault(i => i.Text("name") == name)?.Text("id") ?? id;
    }

    /// <summary>Trouble in the middle of a use case, and its end. Without settle it answers at once, before movo can notice, so that a test can be the first to look.</summary>
    static async Task<object> Break(World w, string what, string? path, double? free, bool on, bool settle)
    {
        var o = w.Outside;
        switch (what)
        {
            case "qbittorrent": o.Programs.QBittorrentDown = on; break;
            case "sabnzbd": o.Programs.SabnzbdDown = on; break;
            case "jellyfin": o.Player.Down = on; break;
            case "tmdb": o.Movies.Down = on; break;
            case "imdb": o.Scores.ImdbDown = on; break;
            case "omdb": o.Scores.OmdbDown = on; break;
            case "opensubtitles": o.Words.Down = on; break;
            case "slow": o.Movies.Slow = on ? (int)(free ?? 400) : 0; break;
            case "mail": o.Resend.UsedToday = on ? 100 : 3; break;
            case "sharing": foreach (var t in o.Programs.Torrents) t.Alone = on; break;
            case "disk": Machine.Room(path ?? "/media", free ?? (on ? 0.5 : 1840), path == "/ssd" ? 1000 : 8000); break;
            case "gone": if (on) Machine.Gone(path ?? "/ssd"); else { Machine.Disk(path ?? "/ssd"); Directory.CreateDirectory("/ssd/unfinished"); } break;
            case "data": if (on) throw new KeyNotFoundException("Only the use case data-folder begins with it."); await w.Unlock(); return new { what, on };
            case "site": o.Web.Set(path ?? "northlight.example", new(Out: on)); break;
            case "key": o.Web.Set(path ?? "northlight.example", new(Wrong: on)); break;
            default: throw new KeyNotFoundException($"The stage can't break \"{what}\". It knows qbittorrent, sabnzbd, jellyfin, tmdb, imdb, omdb, slow, mail, sharing, disk, gone, site and key.");
        }

        if (settle) await w.Rounds.Settle();
        return new { what, on };
    }

    /// <summary>The page shows the stage's time, and like the prototype it shows it as UTC, wherever the browser is.</summary>
    static string Clock(long now) => $$"""
        (() => {
          const Real = Date, start = performance.now(); let at = {{now}}, since = start;
          const time = () => Math.round(at + performance.now() - since), bare = /^\d{4}-\d\d-\d\dT[\d:.]+$/;
          class Stage extends Real {
            constructor(...a) { if (!a.length) super(time()); else if (a.length > 1) super(Real.UTC(...a)); else super(typeof a[0] === 'string' && bare.test(a[0]) ? `${a[0]}Z` : a[0]); }
            static now() { return time(); }
            getTimezoneOffset() { return 0; }
          }
          for (const k of ['Date', 'Day', 'FullYear', 'Hours', 'Milliseconds', 'Minutes', 'Month', 'Seconds']) { Stage.prototype[`get${k}`] = Real.prototype[`getUTC${k}`]; if (k !== 'Day') Stage.prototype[`set${k}`] = Real.prototype[`setUTC${k}`]; }
          for (const k of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']) Stage.prototype[k] = function (l, o) { return Real.prototype[k].call(this, l, { timeZone: 'UTC', ...o }); };
          const Format = Intl.DateTimeFormat; Intl.DateTimeFormat = function (l, o) { return new Format(l, { timeZone: 'UTC', ...o }); }; Object.assign(Intl.DateTimeFormat, { supportedLocalesOf: Format.supportedLocalesOf }); Intl.DateTimeFormat.prototype = Format.prototype;
          window.Date = Stage;
          const ask = window.fetch; window.fetch = async (...a) => { const r = await ask(...a), t = +r.headers.get('Stage-Time'); if (t) [at, since] = [t, performance.now()]; return r; };
        })();
        """;
}
