using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// A site that runs UNIT3D, an open source program for torrent sites. It has a search for apps of its own: the site's address and a person's key are enough.
/// Written from the program's own source. movo recognizes it when somebody adds a site by its address, see <see cref="Newznab"/>.
/// </summary>
public sealed class Unit3d(Web web) : ISite
{
    /// <summary>What such a site is saved as.</summary>
    public const string Name = "unit3d";

    /// <summary>It allows 30 questions a minute for each account.</summary>
    public static readonly TimeSpan Pause = TimeSpan.FromSeconds(2);

    const int Most = 100, Pages = 3;

    /// <summary>The answer of a UNIT3D site to a first search, also when it refuses the key. Null when something else runs there.</summary>
    public static async Task<Page?> Knock(Web web, CancellationToken cancel)
    {
        try
        {
            var page = await Ask(web, [("name", "Arrival")], 1, cancel);
            return Answers.Json(page) is { } o && ((int)page.Status == 401 ? Answers.In(o, "message") is not null : Rows(o) is not null) ? page : null;
        }
        // It leads to a sign-in page or to somewhere else, so it isn't one
        catch (SiteTrouble e) when (e.Kind is TroubleKind.Page or TroubleKind.Down or TroubleKind.Moved) { return null; }
    }

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        var started = web.Clock.GetTimestamp();
        steps.Plan(Steps);
        var page = await steps.Do(Steps[0], () => Ask(web, [("name", "Arrival")], 1, cancel), _ => $"{web.Home.Host} answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        await Finish(steps, page);
    }

    static readonly string[] Steps = ["Reach the address", "Read what it can search", "Check the key with a real search"];

    /// <summary>The last two steps, with an answer that is there already.</summary>
    public async Task Finish(Steps steps, Page page)
    {
        await steps.Do(Steps[1], () => Task.FromResult(true), _ => "It runs UNIT3D: movies by IMDb number, series by TheTVDB number, season and episode");
        await steps.Do(Steps[2], () =>
        {
            web.MaySearch();
            return Task.FromResult(web.Found = Read(page).Count);
        }, n => n == 0 ? "It answers, with nothing for Arrival" : $"{Say.Many(n, "result")} for Arrival");
    }

    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        var found = new List<Hit>();
        foreach (var query in Queries(ask))
        {
            for (var page = 1; page <= Pages; page++)
            {
                if (!web.MaySearch()) return found;
                var rows = Read(await Ask(web, query, page, cancel));
                found.AddRange(rows.Select(r => ToHit(r, ask)).OfType<Hit>());
                if (rows.Count < Most) break;
            }

            // Asking by name only makes sense when the number found nothing that fits it
            if (found.Any(h => h.Sure || Titles.Is(ReleaseName.Read(h.Name), ask.Title, false))) break;
        }

        return found;
    }

    public Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel) => web.Download(new Uri(link), cancel);

    static IEnumerable<(string, string)[]> Queries(Ask ask)
    {
        var (title, series) = (ask.Title, ask.Title.Kind is TitleKind.Series);
        List<(string, string)> part = [];
        if (series && ask.Season is { } s) part.Add(("seasonNumber", $"{s}"));
        if (series && ask.Episode is { } e) part.Add(("episodeNumber", $"{e}"));
        if (series && title.TvdbId is { } tvdb) yield return [("tvdbId", $"{tvdb}"), .. part];
        else if (Digits(title.ImdbId) is { } imdb) yield return [("imdbId", imdb), .. part];
        // Every film and series there has its number at TMDB, and not all have the other two. One number can be a film and a series, so the name decides
        if (title.Id.Split('-') is [_, var tmdb] && Digits(tmdb) is { } number) yield return [("tmdbId", number), .. part];
        foreach (var name in Titles.Names(title)) yield return [("name", series ? name : $"{name} {title.Year}".Trim()), .. part];
    }

    static async Task<Page> Ask(Web web, IEnumerable<(string Key, string Value)> query, int page, CancellationToken cancel)
    {
        var all = query.Concat([("perPage", $"{Most}"), ("page", $"{page}"), ("api_token", web.Secret.Key ?? "")]).Select(q => KeyValuePair.Create(q.Item1, (string?)q.Item2));
        return await web.Get(new Uri(QueryHelpers.AddQueryString($"{web.Home.AbsoluteUri.TrimEnd('/')}/api/torrents/filter", all)), cancel, "application/json");
    }

    static IReadOnlyList<JsonElement>? Rows(JsonElement root) => Answers.Rows(root, "data") is { } data ? [.. data.Select(d => Answers.In(d, "attributes")).OfType<JsonElement>().Where(a => a.ValueKind is JsonValueKind.Object)] : null;

    IReadOnlyList<JsonElement> Read(Page page)
    {
        if ((int)page.Status == 401) throw web.Secret.Key is null ? new(TroubleKind.Key, $"{web.Name} wants a key", "It is on your profile page there.", "key") : SiteTrouble.BadKey(web.Name);
        web.Check(page);
        // Without a sign-in some send their web page in place of an answer
        return Answers.Json(page) is { } json && Rows(json) is { } rows ? rows : throw (page.LooksLikeHtml ? SiteTrouble.BadKey(web.Name) : new SiteTrouble(TroubleKind.Page, $"{web.Name} answered with something movo can't read", "Its program may have changed."));
    }

    Hit? ToHit(JsonElement row, Ask ask)
    {
        if (Answers.Text(row, "name") is not { } name) return null;
        var link = new[] { Answers.Text(row, "download_link"), Answers.Text(row, "magnet_link") }.FirstOrDefault(l => l is not null && (l.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase) || Uri.TryCreate(l, UriKind.Absolute, out var at) && at.Scheme is "http" or "https"));
        if (link is null || Off(row, name, ask)) return null;
        var (imdb, tvdb) = (Digits(Answers.Text(row, "imdb_id")), Digits(Answers.Text(row, "tvdb_id")));
        var (myImdb, myTvdb) = (Digits(ask.Title.ImdbId), ask.Title.TvdbId?.ToString(CultureInfo.InvariantCulture));
        var mine = imdb is not null && imdb == myImdb || tvdb is not null && tvdb == myTvdb;
        // A number that says another title settles it, whatever the name is
        if (!mine && (imdb is not null && myImdb is not null || tvdb is not null && myTvdb is not null)) return null;
        var size = double.TryParse(Answers.Text(row, "size"), NumberStyles.Float, CultureInfo.InvariantCulture, out var bytes) && bytes is > 0 and < 1e15 ? (long)bytes : 0;
        return new(name, link, size, int.TryParse(Answers.Text(row, "seeders"), out var seeds) ? seeds : null,
            DateTimeOffset.TryParse(Answers.Text(row, "created_at"), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at : null, Sure: mine, Protocol: Protocol.Torrent);
    }

    /// <summary>Whether somebody turned this kind off. The site has no numbers for it as Torznab does, but it says how sharp a release is and what the series is about.</summary>
    static bool Off(JsonElement row, string name, Ask ask)
    {
        if (ask.Skipped.Count == 0) return false;
        var sharp = int.TryParse(new string([.. (Answers.Text(row, "resolution") ?? "").TakeWhile(char.IsAsciiDigit)]), out var lines) ? lines : ReleaseName.Read(name).Resolution;
        var (movie, genres) = (ask.Title.Kind is TitleKind.Movie, Answers.In(row, "meta") is { } meta ? Answers.Text(meta, "genres") ?? "" : "");
        return ask.Skipped.Contains(movie && Answers.Text(row, "type")?.Contains("disc", StringComparison.OrdinalIgnoreCase) == true ? 2050
            : !movie && genres.Contains("Animation", StringComparison.Ordinal) ? 5070 : !movie && genres.Contains("Documentary", StringComparison.Ordinal) ? 5080
            : (movie ? 2000 : 5000) + (sharp >= 2160 ? 45 : sharp >= 720 ? 40 : 30));
    }

    static string? Digits(string? s) => s?.Replace("tt", "").TrimStart('0') is { Length: > 0 } d && d.All(char.IsAsciiDigit) ? d : null;
}
