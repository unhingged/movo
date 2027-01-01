using Microsoft.Net.Http.Headers;
using Movo.Contracts;

namespace Movo.Catalogue;

static class CatalogueApi
{
    public static void Map(IEndpointRouteBuilder api)
    {
        var catalogue = api.MapGroup("/catalogue").RunsMovo();
        catalogue.MapGet("", View);
        catalogue.MapPut("/key", async (CatalogueKey body, Tmdb tmdb, Scan scan, DoorWall wall, Live live, CancellationToken cancel) =>
        {
            await tmdb.UseKey(body.Key ?? "", body.Region, cancel);
            await live.Changed("settings", "titles", "health");
            scan.Ask();
            wall.Soon();
            return await View(tmdb, cancel);
        }).OwnerOnly();
        catalogue.MapPut("/region", async (CatalogueRegion body, Tmdb tmdb, Settings settings, Live live, CancellationToken cancel) =>
        {
            if (!Tmdb.IsRegion(body.Region)) throw new Problem("region", "Choose a country from the list.", "region");
            var saved = await settings.Get<CatalogueSettings>(cancel);
            saved.Region = body.Region;
            await settings.Save(saved, cancel);
            await live.Changed("settings", "titles");
            return await View(tmdb, cancel);
        });

        var discover = api.MapGroup("/discover");
        discover.MapGet("", (Pages pages, Caller who, CancellationToken cancel) => pages.Discover(who, cancel));
        discover.MapGet("/rows/{key}", (string key, int? page, Pages pages, Caller who, CancellationToken cancel) => pages.Row(key, page ?? 1, who, cancel));
        discover.MapGet("/filters", (Pages pages, CancellationToken cancel) => pages.Filters(cancel));
        discover.MapGet("/find", (string? kind, string? genre, int? year, int? until, double? rating, string? language, string? service, string? sort, int? page, Pages pages, Caller who, CancellationToken cancel) => pages.Find(Kind(kind), genre, year, until, rating, language, service, sort == "rating", page ?? 1, who, cancel));
        discover.MapGet("/search", (string? q, string? kind, string? only, bool? exact, int? page, Pages pages, Caller who, CancellationToken cancel) => pages.Search(q ?? "",
            only == "people" ? FindIn.People : Kind(kind) switch { TitleKind.Movie => FindIn.Movies, TitleKind.Series => FindIn.Series, _ => FindIn.All }, only == "library", exact is true, page ?? 1, who, cancel));
        discover.MapGet("/known", (Pages pages, Caller who, CancellationToken cancel) => pages.Known(who, cancel));
        discover.MapGet("/people/{id:int}", (int id, Pages pages, Caller who, CancellationToken cancel) => pages.Maker(id, who, cancel));

        var titles = api.MapGroup("/titles/{id}");
        titles.MapGet("", (string id, Pages pages, Caller who, HttpContext c, CancellationToken cancel) => pages.Title(id, who, Speaks(c), cancel));
        titles.MapGet("/seasons/{season:int}", (string id, int season, Pages pages, CancellationToken cancel) => pages.Episodes(id, season, cancel));
        titles.MapGet("/people", (string id, Pages pages, CancellationToken cancel) => pages.People(id, cancel));
        titles.MapGet("/like", (string id, Pages pages, Caller who, CancellationToken cancel) => pages.Like(id, who, cancel));
        titles.MapGet("/alike", (string id, int? page, Pages pages, Caller who, CancellationToken cancel) => pages.Alike(id, page ?? 1, who, cancel));
        titles.MapGet("/collection", (string id, Pages pages, Caller who, CancellationToken cancel) => pages.Collection(id, who, cancel));
        titles.MapGet("/play", (string id, Pages pages, CancellationToken cancel) => pages.Play(id, cancel));
        titles.MapGet("/place", (string id, Pages pages, Caller who, CancellationToken cancel) => pages.Place(id, who, cancel));

        api.MapGet("/art/door", (DoorWall wall, CancellationToken cancel) => wall.Look(cancel)).AllowAnonymous();
        // The empty pages show the same covers. This gives only what is kept, so an empty page never makes movo ask TMDB or fetch a picture
        api.MapGet("/art/door/{id}", async (string id, DoorWall wall, HttpContext c) => Show(await wall.Of(id, Opens.By(c), c.RequestAborted), c));
        // A stranger only gets the pictures beside the sign-in, and the same answer for every other address
        api.MapGet("/art/{id}/poster", async (string id, Art art, DoorWall wall, HttpContext c) => Caller.Of(c.User) is null
            ? Show(await wall.Of(id, Opens.By(c), c.RequestAborted) ?? throw new Problem("signed-out", "Sign in first.", status: 401), c)
            : Show(await Try(() => art.Of(id, false, Opens.By(c), c.RequestAborted)), c)).AllowAnonymous();
        api.MapGet("/art/{id}/backdrop", async (string id, string? size, Art art, HttpContext c) => Show(await Try(() => art.Of(id, true, Opens.By(c), c.RequestAborted, size == "large")), c));
        api.MapGet("/art/{id}/scene/{number:int}", async (string id, int number, Art art, HttpContext c) => Show(await Try(() => art.Scene(id, number, Opens.By(c), c.RequestAborted)), c));
        // ?white=1: in white, when there is a white one. An app from before never asks for it, and a movo from before gives it the one in colour
        api.MapGet("/art/{id}/lettering", async (string id, int? white, Art art, Whites whites, HttpContext c) =>
            Show(await Try(() => white == 1 ? whites.Any(id, Tmdb.Ours, Opens.By(c), c.RequestAborted) : art.Lettering(id, Tmdb.Ours, Opens.By(c), c.RequestAborted)), c));
        api.MapGet("/art/person/{id:int}", async (int id, string? size, Art art, HttpContext c) => Show(await art.Of(id, size == "small", Opens.By(c), c.RequestAborted), c));
        api.MapGet("/art/{id}/{season:int}/{number:int}", async (string id, int season, int number, string? size, Art art, Stills stills, HttpContext c) =>
            Show(await Try(() => size == "small" ? art.Of(id, season, number, Opens.By(c), c.RequestAborted) : stills.Any(id, season, number, Opens.By(c), c.RequestAborted)), c));
        // Without one yet it is a 404, and that makes movo fetch it. An address of its own, because an app keeps what an address gave it
        api.MapGet("/art/{id}/{season:int}/{number:int}/sharp", async (string id, int season, int number, Stills stills, HttpContext c) => Show(await Try(() => stills.Sharp(id, season, number, Opens.By(c), c.RequestAborted)), c));
    }

    /// <summary>An address says "series", as the contracts do. The framework would only take "Series".</summary>
    public static TitleKind? Kind(string? text) => text switch { null or "" => null, "movie" => TitleKind.Movie, "series" => TitleKind.Series, _ => throw new Problem("filter", "movo only knows movies and series.") };

    /// <summary>The language the browser asks for first, as TMDB writes it.</summary>
    static string Speaks(HttpContext c) => c.Request.GetTypedHeaders().AcceptLanguage.OrderByDescending(l => l.Quality ?? 1).FirstOrDefault()?.Value.Value?.Split('-')[0].ToLowerInvariant() switch { null => "en", "nb" or "nn" => "no", var l => l };

    static async Task<CatalogueView> View(Tmdb tmdb, CancellationToken cancel)
    {
        var key = await tmdb.Key(cancel);
        if (!tmdb.Heard) await tmdb.Try(cancel);
        var state = key is null ? CatalogueState.Missing : tmdb.State is CatalogueState.Missing ? CatalogueState.Fine : tmdb.State;
        return new(state, key is null ? null : Secrets.Mask(key), tmdb.Fixed, await tmdb.Region(cancel), state switch
        {
            CatalogueState.Refused => "TMDB doesn't accept this key any more. Copy it again, or make a new one.",
            CatalogueState.Away => "TMDB doesn't answer right now. movo shows what it already knows and keeps trying.",
            _ => null,
        });
    }

    /// <summary>A missing picture is no reason for an error on the screen: the kit draws a cover of its own.</summary>
    static async Task<Picture?> Try(Func<Task<Picture?>> get)
    {
        try { return await get(); }
        catch (Problem) { return null; }
    }

    static IResult Show(Picture? picture, HttpContext c)
    {
        if (picture is null) throw Problem.Missing("There is no picture.");
        c.Response.Headers.CacheControl = picture.Soon ? "private, no-cache" : "private, max-age=86400, stale-while-revalidate=604800";
        // The same address gives an older app or browser another file
        c.Response.Headers.Append("Vary", "Accept");
        return Results.File(picture.Path, picture.Type, entityTag: new EntityTagHeaderValue($"\"{picture.Mark}\""));
    }
}
