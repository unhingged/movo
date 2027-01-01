using System.Net;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>What others think of a title, from IMDb's own file, from OMDb when the home has a key there, and from TMDB. A page never waits for any of them.</summary>
public sealed class Scores(Imdb imdb, Omdb omdb, IDbContextFactory<Db> dbs)
{
    public async Task<(IReadOnlyList<Score> Scores, IReadOnlyList<string> Credits, string? Awards)> Of(string titleId, Full full, CancellationToken cancel)
    {
        ScoreSettings settings;
        await using (var db = await dbs.CreateDbContextAsync(cancel)) settings = await new Settings(db).Get<ScoreSettings>(cancel);
        var (id, name) = (full.ExternalIds?.ImdbId, Uri.EscapeDataString(full.Shown));
        var (own, more) = (settings.Imdb ? imdb.Of(id) : null, await omdb.Of(settings, id, full.Released?.Year, cancel));
        var (page, said) = ($"https://www.imdb.com/title/{id}/", more?.Said);
        List<Score> all = [];
        if (own is not null) all.Add(new(ScoreFrom.Imdb, own.Value, 10, own.Votes, page) { OldSince = own.OldSince });
        // A title so new that it isn't in the file yet
        else if (said?.Imdb is { } value) all.Add(new(ScoreFrom.Imdb, value, 10, said.ImdbVotes, page) { OldSince = more!.OldSince });
        if (said?.Tomatoes is { } fresh) all.Add(new(ScoreFrom.RottenTomatoes, fresh, 100, null, said.TomatoesPage ?? $"https://www.rottentomatoes.com/search?search={name}") { OldSince = more!.OldSince });
        if (said?.Metacritic is { } meta) all.Add(new(ScoreFrom.Metacritic, meta, 100, null, $"https://www.metacritic.com/search/{name}/") { OldSince = more!.OldSince });
        var credits = new List<string>();
        if (own is not null) credits.Add(Imdb.Credit);
        if (all.Count > credits.Count || said?.Awards is not null) credits.Add(Omdb.Credit);
        var (kind, number) = Tmdb.Read(titleId);
        if (all.All(s => s.From is not ScoreFrom.Imdb) && Dates.Rating(full.VoteAverage, full.VoteCount) is { } rated) all.Add(new(ScoreFrom.Tmdb, rated, 10, full.VoteCount, $"https://www.themoviedb.org/{(kind is TitleKind.Movie ? "movie" : "tv")}/{number}"));
        return (all, credits, said?.Awards);
    }

    /// <summary>"Won 4 Oscars", by IMDb's number. Only what movo has already.</summary>
    public async Task<IReadOnlyDictionary<string, string>> Prizes(IReadOnlyCollection<string> imdbIds, CancellationToken cancel)
    {
        ScoreSettings settings;
        await using (var db = await dbs.CreateDbContextAsync(cancel)) settings = await new Settings(db).Get<ScoreSettings>(cancel);
        return await omdb.Prizes(settings, imdbIds, cancel);
    }

    // ---------- Settings ----------

    public static void Services(IServiceCollection services)
    {
        // An answer that points somewhere else is not followed: OMDb's key is in the address, and IMDb's file only comes from IMDb
        static SocketsHttpHandler Straight(DecompressionMethods packed) => new() { AllowAutoRedirect = false, AutomaticDecompression = packed, PooledConnectionLifetime = TimeSpan.FromMinutes(10) };
        services.AddHttpClient(Imdb.Client, c => c.Timeout = TimeSpan.FromSeconds(30)).ConfigurePrimaryHttpMessageHandler(() => Straight(DecompressionMethods.None));
        services.AddHttpClient(Omdb.Client, c => { c.Timeout = TimeSpan.FromSeconds(12); c.MaxResponseContentBufferSize = 1 << 20; }).ConfigurePrimaryHttpMessageHandler(() => Straight(DecompressionMethods.All))
            // .NET writes down every address it asks, and this one has the key in it. It leaves that part out by itself, unless somebody turns that off
            .RemoveAllLoggers();
        services.AddSingleton<Imdb>().AddSingleton<Omdb>().AddSingleton<Scores>().AddHostedService<ScoreLoop>();
    }

    public static void Map(IEndpointRouteBuilder api)
    {
        var scores = api.MapGroup("/catalogue/scores").RunsMovo();
        scores.MapGet("", View);
        scores.MapPut("", async (ScoresSwitch body, Imdb imdb, Omdb omdb, Settings settings, Live live, CancellationToken cancel) =>
        {
            await omdb.Change(s => (s.Imdb, s.Omdb) = (body.Imdb ?? s.Imdb, body.Omdb ?? s.Omdb), cancel);
            if (body.Imdb is true) imdb.Soon();
            return await Changed(imdb, omdb, settings, live, cancel);
        });
        scores.MapPut("/key", async (OmdbKey body, Imdb imdb, Omdb omdb, Settings settings, Live live, CancellationToken cancel) =>
        {
            await omdb.UseKey(body.Key, cancel);
            return await Changed(imdb, omdb, settings, live, cancel);
        });
        scores.MapDelete("/key", async (Imdb imdb, Omdb omdb, Settings settings, Live live, CancellationToken cancel) =>
        {
            await omdb.ForgetKey(cancel);
            return await Changed(imdb, omdb, settings, live, cancel);
        });
    }

    static async Task<ScoresView> Changed(Imdb imdb, Omdb omdb, Settings settings, Live live, CancellationToken cancel)
    {
        await live.Changed("settings", "titles");
        return await View(imdb, omdb, settings, cancel);
    }

    static async Task<ScoresView> View(Imdb imdb, Omdb omdb, Settings settings, CancellationToken cancel)
    {
        var saved = await settings.Get<ScoreSettings>(cancel);
        return new(imdb.View(saved.Imdb), await omdb.View(saved, cancel));
    }
}
