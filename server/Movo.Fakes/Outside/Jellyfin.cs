using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Movo.Contracts;
namespace Movo.Fakes;

/// <summary>A Jellyfin with three accounts: Nora runs it, Aron watches, Old is switched off. Every password is "right". A Quick Connect code is typed in by itself at the third look.</summary>
public sealed class FakeJellyfin : IOutside
{
    public string Name => "jellyfin";
    public ConcurrentDictionary<string, string> Tokens { get; } = new();
    public ConcurrentDictionary<string, string> Keys { get; } = new();
    public ConcurrentQueue<(string Path, string Kind)> Heard { get; } = new();
    public ConcurrentQueue<string> Asked { get; } = new();
    public int Looks { get; private set; }
    public int LookedAtAll { get; private set; }
    public bool Quick { get; set; } = true;
    /// <summary>Nobody has gone through its own setup yet, so it has no account to sign in with.</summary>
    public bool Fresh { get; set; }
    public bool Away { get; set; }

    /// <summary>The folders of its libraries, by its own names.</summary>
    public string Movies { get; set; } = "/media/Movies";
    public string Series { get; set; } = "/media/Series";

    /// <summary>Whether it says what is in a library.</summary>
    public bool Lists { get; set; } = true;

    /// <summary>A second folder in its library of movies.</summary>
    public string? MoreMovies { get; set; }

    /// <summary>Folders that were empty when it first read them. 12.4 skips them until somebody lets it look at everything, also when their library has another folder.</summary>
    public ConcurrentDictionary<string, bool> Skipped { get; } = new();

    /// <summary>Where the things it shows are, by its own names, when that isn't the usual place in the library.</summary>
    public ConcurrentDictionary<string, string> Paths { get; } = new();
    string At((string Id, string Kind, string Name, int Year, string? Tmdb) i) => Paths.GetValueOrDefault(i.Id) ?? (i.Kind == "Movie" ? $"{Movies}/{i.Name} ({i.Year})/{i.Name} ({i.Year}).mkv" : $"{Series}/{i.Name} ({i.Year})");

    /// <summary>What it shows: the kind, the name, the year and the number of TMDB.</summary>
    public List<(string Id, string Kind, string Name, int Year, string? Tmdb)> Items { get; } = [("a1", "Movie", "Past Lives", 2023, "666277"), ("a2", "Movie", "Past Lives", 2019, "999999"), ("b1", "Series", "Slow Horses", 2022, "95480")];

    /// <summary>Which episodes an account has seen, by account and series, with the one that is next for it and how much of that one it has seen.</summary>
    public ConcurrentDictionary<(string Person, string Series), (EpisodeRef Next, double Percent, EpisodeRef[] Seen)> Places { get; } = new();

    static readonly (string Id, string Name, bool Admin, bool Off)[] People = [("j-nora", "Nora", true, false), ("j-aron", "Aron", false, false), ("j-old", "Old", false, true), ("j-guest", "Guest", false, false)];

    static object View((string Id, string Name, bool Admin, bool Off) p) => new { p.Id, p.Name, Policy = new { IsAdministrator = p.Admin, IsDisabled = p.Off } };
    static object Part(string series, EpisodeRef e, double percent) => new { Id = $"{series}-{e.Season}-{e.Number}", ParentIndexNumber = e.Season, IndexNumber = e.Number, UserData = new { PlayedPercentage = percent } };
    static IResult Say(object? value) => Results.Json(value, new JsonSerializerOptions());

    public void Map(IEndpointRouteBuilder at)
    {
        at = ((RouteGroupBuilder)at).AddEndpointFilter(async (context, next) =>
        {
            Asked.Enqueue($"{context.HttpContext.Request.Method} {context.HttpContext.Request.Path}");
            return Away ? Results.StatusCode(503) : await next(context);
        });
        string? Token(HttpRequest r) => Regex.Match(r.Headers.Authorization.ToString(), "Token=\"(\\w+)\"") is { Success: true } m ? m.Groups[1].Value : null;
        bool Admin(HttpRequest r) => Token(r) is { } t && (Keys.ContainsKey(t) || Tokens.TryGetValue(t, out var id) && People.Any(p => p.Id == id && p.Admin));
        IResult Signed((string Id, string Name, bool Admin, bool Off) p)
        {
            var token = Guid.NewGuid().ToString("N");
            Tokens[token] = p.Id;
            return Say(new { User = View(p), AccessToken = token, ServerId = "server1" });
        }

        at.MapGet("/System/Info/Public", () => Say(new { Id = "server1", ServerName = "Living room", Version = "12.4.0", ProductName = "Jellyfin Server", StartupWizardCompleted = !Fresh }));
        at.MapGet("/System/Info", (HttpRequest r) => Admin(r) ? Say(new { Id = "server1", ServerName = "Living room", Version = "12.4.0" }) : Results.Unauthorized());
        at.MapPost("/Users/AuthenticateByName", async (HttpRequest r) =>
        {
            var body = await JsonDocument.ParseAsync(r.Body);
            string Of(string key) => body.RootElement.EnumerateObject().First(p => p.Name.Equals(key, StringComparison.OrdinalIgnoreCase)).Value.GetString() ?? "";
            var (name, password) = (Of("username"), Of("pw"));
            if (Fresh) return Results.Unauthorized();
            var person = People.FirstOrDefault(p => p.Name.Equals(name, StringComparison.OrdinalIgnoreCase));
            // Guest has no password, as Jellyfin allows
            return person.Id is not null && !person.Off && password == (person.Id == "j-guest" ? "" : "right") ? Signed(person) : Results.Unauthorized();
        });
        at.MapGet("/QuickConnect/Enabled", () => Say(Quick));
        at.MapPost("/QuickConnect/Initiate", () => { Looks = 0; return Say(new { Secret = "quicksecret", Code = "482913", Authenticated = false }); });
        at.MapGet("/QuickConnect/Connect", (string secret) => secret == "quicksecret" ? Say(new { Secret = secret, Code = "482913", Authenticated = ++Looks >= 3 }) : Results.NotFound());
        at.MapPost("/Users/AuthenticateWithQuickConnect", () => Looks >= 3 ? Signed(People[0]) : Results.Unauthorized());
        at.MapPost("/Sessions/Logout", (HttpRequest r) => { if (Token(r) is { } t) Tokens.TryRemove(t, out _); return Results.NoContent(); });
        at.MapGet("/Auth/Keys", (HttpRequest r) => Admin(r) ? Say(new { Items = Keys.Select(k => new { AccessToken = k.Key, AppName = k.Value, DateCreated = DateTimeOffset.UtcNow }) }) : Results.Unauthorized());
        at.MapPost("/Auth/Keys", (HttpRequest r, string app) => { if (!Admin(r)) return Results.Unauthorized(); Keys[Guid.NewGuid().ToString("N")] = app; return Results.NoContent(); });
        at.MapGet("/Users", (HttpRequest r) => Admin(r) ? Say(People.Select(View)) : Results.Unauthorized());
        at.MapGet("/Library/VirtualFolders", (HttpRequest r) => Admin(r) ? Say(new object[]
        {
            new { Name = "Movies", Locations = MoreMovies is null ? [Movies] : new[] { Movies, MoreMovies }, CollectionType = "movies", ItemId = "l1" }, new { Name = "Series", Locations = new[] { Series }, CollectionType = "tvshows", ItemId = "l2" }, new { Name = "Home videos", Locations = new[] { "/media/Home" }, CollectionType = "homevideos", ItemId = "l3" },
        }) : Results.Unauthorized());
        at.MapPost("/Library/Media/Updated", async (HttpRequest r) =>
        {
            if (!Admin(r)) return Results.Unauthorized();
            foreach (var u in (await JsonDocument.ParseAsync(r.Body)).RootElement.EnumerateObject().First().Value.EnumerateArray())
            {
                var parts = u.EnumerateObject().ToDictionary(p => p.Name.ToLowerInvariant(), p => p.Value.GetString()!);
                // It says yes and does nothing, for a library that was empty when it first read it
                if (Skipped.Keys.Any(f => parts["path"].StartsWith($"{f}/", StringComparison.Ordinal))) continue;
                Heard.Enqueue((parts["path"], parts["updatetype"]));
            }

            return Results.NoContent();
        });
        at.MapPost("/Library/Refresh", (HttpRequest r) => { if (!Admin(r)) return Results.Unauthorized(); LookedAtAll++; Skipped.Clear(); return Results.NoContent(); });
        // Like the real one, it calls the first episode next for somebody who never began
        at.MapGet("/Shows/NextUp", (HttpRequest r, string userId, string seriesId) => !Admin(r) ? Results.Unauthorized() : People.All(p => p.Id != userId) ? Results.NotFound()
            : Say(new { Items = Places.TryGetValue((userId, seriesId), out var p) ? new[] { Part(seriesId, p.Next, p.Percent) } : [Part(seriesId, new(1, 1), 0)] }));
        at.MapGet("/Items", (HttpRequest r, string? parentId, string? searchTerm, string? includeItemTypes, int? limit, string? userId, bool? isPlayed) =>
        {
            if (!Admin(r)) return Results.Unauthorized();
            if (isPlayed is true) return Say(new { Items = Places.TryGetValue((userId ?? "", parentId ?? ""), out var p) ? p.Seen.Select(e => Part(parentId!, e, 0)).ToArray() : [] });
            if (parentId is not null && !Lists) return Results.BadRequest();
            var fit = Items.Where(i => (parentId is null || i.Kind == (parentId == "l1" ? "Movie" : "Series")) && (includeItemTypes is null || includeItemTypes.Split(',').Contains(i.Kind)) && (searchTerm is null || i.Name.Contains(searchTerm, StringComparison.OrdinalIgnoreCase))).ToList();
            return Say(new { Items = fit.Take(limit ?? int.MaxValue).Select(i => new { i.Id, i.Name, ProductionYear = i.Year, ProviderIds = i.Tmdb is null ? new Dictionary<string, string>() : new() { ["Tmdb"] = i.Tmdb }, Path = At(i) }), TotalRecordCount = fit.Count });
        });
        at.MapGet("/web/", () => Results.Content("<!doctype html><title>Jellyfin</title><h1>Jellyfin</h1><p>This one is made up.</p>", "text/html"));
    }
}
