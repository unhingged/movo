using System.Text.Json;
using Microsoft.AspNetCore.WebUtilities;
using System.Xml;
using System.Xml.Linq;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>What a site says it can do.</summary>
public sealed record Caps(int Most, IReadOnlyList<string> Movie, IReadOnlyList<string> Series, bool Movies, bool HasSeries);

/// <summary>Newznab for Usenet and Torznab for torrents: the two open standards. Written from their public documents.</summary>
public sealed class Newznab(Web web, bool torrents, Caps? known) : ISite
{
    static readonly (int Id, bool Movie)[] Categories = [(2010, true), (2020, true), (2030, true), (2040, true), (2045, true), (2050, true), (2060, true), (5020, false), (5030, false), (5040, false), (5045, false), (5050, false), (5070, false), (5080, false)];

    /// <summary>What the site said it can do, for next time.</summary>
    public Caps? Caps { get; private set; } = known;

    /// <summary>Today's searches, where the site counts them.</summary>
    public int? Used { get; private set; }
    public int? Most { get; private set; }

    /// <summary>Set by a first test when the site has neither standard but runs UNIT3D, so that nobody has to know what their site runs.</summary>
    public Unit3d? Other { get; private set; }

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        var started = web.Clock.GetTimestamp();
        var last = web.Secret.Key is null ? "Search for something" : "Check the key with a real search";
        steps.Plan("Reach the address", "Read what it can search", last);
        Page? other = null;
        var page = await steps.Do("Reach the address", async () =>
        {
            try { return await Call([("t", "caps")], cancel); }
            // A site that turns strangers away may still answer the question it was made for
            catch (SiteTrouble e) when (Caps is null && (e.Kind is TroubleKind.Page || e.Title.EndsWith("turned movo away", StringComparison.Ordinal)))
            {
                other = await Unit3d.Knock(web, cancel);
                if (other is not null) return other;
                if (e.Fix is null && await Runs(cancel) is { } program) throw new SiteTrouble(TroubleKind.Page, $"{web.Name} has no key for apps", $"It runs {program}, so movo signs in there with your name and password.", "address", fix: new(FixKind.Account, "Use name and password"));
                throw;
            }
        }, _ => $"{web.Home.Host} answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        if (other is not null)
        {
            await (Other = new(web)).Finish(steps, other);
            return;
        }

        Caps = await steps.Do("Read what it can search", () => Task.FromResult(ReadCaps(page)), c => Abilities(c));
        await steps.Do(last, async () =>
        {
            web.MaySearch();
            (string, string)[] what = Caps.Movies ? Caps.Movie.Contains("imdbid") ? [("t", "movie"), ("imdbid", "2543164")] : [("t", "search"), ("q", "Arrival")] : Caps.Series.Contains("tvdbid") ? [("t", "tvsearch"), ("tvdbid", "370524"), ("season", "1")] : [("t", "search"), ("q", "Slow Horses")];
            var answer = Good(await Call([.. what, ("cat", Caps.Movies ? "2000" : "5000"), ("limit", $"{Caps.Most}"), ("extended", "1")], cancel));
            if (Used >= Most) throw NoneLeft();
            web.Found = answer.Items.Count;
            return answer.Total ?? answer.Items.Count;
        }, n => $"{(n == 0 ? $"It answers, with nothing for {Film}" : $"{Say.Many(n, "result")} for {Film}")}{(Most is { } m ? $". It allows {m:N0} searches a day" : "")}");
    }

    async Task<string?> Runs(CancellationToken cancel)
    {
        try { return await Programs.At(web, cancel); }
        catch (SiteTrouble) { return null; }
    }

    string Film => Caps is { Movies: false } ? "Slow Horses" : "Arrival";

    SiteTrouble NoneLeft() => new(TroubleKind.Limit, web.Secret.Key is null ? $"{web.Name} has no searches left today" : "The key works, but today's searches are used up", $"{web.Name} answers again after midnight. Until then movo asks the others.", fix: SiteTrouble.AnyWay);

    static string Abilities(Caps c)
    {
        var by = new List<string>();
        if (c.Movies) by.Add(c.Movie.Contains("imdbid") ? "movies by IMDb number" : "movies by name");
        if (c.HasSeries) by.Add((c.Series.Contains("tvdbid") ? "series by TheTVDB number" : c.Series.Contains("imdbid") ? "series by IMDb number" : "series by name") + (c.Series.Contains("season") ? c.Series.Contains("ep") ? ", season and episode" : " and season" : ""));
        return by.Count == 0 ? "Neither movies nor series" : string.Join(", ", by) is var s ? $"{char.ToUpperInvariant(s[0])}{s[1..]}" : null!;
    }

    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        Caps ??= ReadCaps(await Call([("t", "caps")], cancel));
        var found = new List<Hit>();
        foreach (var (query, byNumber) in Queries(ask, Caps))
        {
            for (var (offset, page) = (0, 0); page < 3; page++)
            {
                if (!web.MaySearch()) return found;
                var answer = Good(await Call([.. query, ("cat", Wanted(ask)), ("extended", "1"), ("limit", $"{Caps.Most}"), .. offset > 0 ? new[] { ("offset", $"{offset}") } : []], cancel));
                found.AddRange(answer.Items.Select(i => Hit(i, ask.Title)).OfType<Hit>());
                offset += answer.Items.Count;
                if (answer.Items.Count == 0 || answer.Total is not { } total || offset >= total) break;
            }

            // Asking by name only makes sense when the number found nothing that fits it
            if (found.Any(h => h.Sure || Titles.Is(ReleaseName.Read(h.Name), ask.Title, false))) break;
        }

        return found;
    }

    static IEnumerable<((string, string)[] Query, bool ByNumber)> Queries(Ask ask, Caps caps)
    {
        var (title, names) = (ask.Title, Titles.Names(ask.Title));
        if (title.Kind is TitleKind.Movie)
        {
            if (title.ImdbId is { } id && caps.Movie.Contains("imdbid")) yield return ([("t", "movie"), ("imdbid", id.Replace("tt", ""))], true);
            foreach (var name in names) yield return ([("t", caps.Movie.Contains("q") ? "movie" : "search"), ("q", $"{name} {title.Year}".Trim())], false);
            yield break;
        }

        List<(string, string)> part = [];
        if (ask.Season is { } s && caps.Series.Contains("season")) part.Add(("season", $"{s}"));
        if (ask.Episode is { } e && caps.Series.Contains("ep")) part.Add(("ep", $"{e}"));
        if (title.TvdbId is { } tvdb && caps.Series.Contains("tvdbid")) yield return ([("t", "tvsearch"), ("tvdbid", $"{tvdb}"), .. part], true);
        else if (title.ImdbId is { } imdb && caps.Series.Contains("imdbid")) yield return ([("t", "tvsearch"), ("imdbid", imdb.Replace("tt", "")), .. part], true);
        var tag = ask.Season is { } n ? ask.Episode is { } m ? $" S{n:00}E{m:00}" : $" S{n:00}" : "";
        foreach (var name in names) yield return (caps.Series.Contains("season") && caps.Series.Contains("q") ? [("t", "tvsearch"), ("q", name), .. part] : [("t", "search"), ("q", name + tag)], false);
    }

    static string Wanted(Ask ask)
    {
        var movie = ask.Title.Kind is TitleKind.Movie;
        return ask.Skipped.Count == 0 ? movie ? "2000" : "5000" : string.Join(',', Categories.Where(c => c.Movie == movie && !ask.Skipped.Contains(c.Id)).Select(c => c.Id));
    }

    Hit? Hit(Rss.Item item, TitleInfo title)
    {
        if (ToHit(item, web.Home, torrents ? Protocol.Torrent : Protocol.Usenet) is not { } hit) return null;
        var imdb = item.More.GetValueOrDefault("imdb") ?? item.More.GetValueOrDefault("imdbid");
        var tvdb = item.More.GetValueOrDefault("tvdbid");
        // A number that says another title settles it, whatever the name is
        var (mine, other) = (Same(imdb, title.ImdbId) || Same(tvdb, title.TvdbId?.ToString()), Differs(imdb, title.ImdbId) || Differs(tvdb, title.TvdbId?.ToString()));
        return other && !mine ? null : hit with { Sure = mine };

        static string? Digits(string? s) => s?.Replace("tt", "").TrimStart('0') is { Length: > 0 } d && d.All(char.IsAsciiDigit) ? d : null;
        static bool Same(string? a, string? b) => Digits(a) is { } x && x == Digits(b);
        static bool Differs(string? a, string? b) => Digits(a) is { } x && Digits(b) is { } y && x != y;
    }

    /// <summary>An item of a feed as something to download. Null when there is nothing to fetch.</summary>
    public static Hit? ToHit(Rss.Item item, Uri home, Protocol? protocol)
    {
        var magnet = item.More.GetValueOrDefault("magneturl") ?? item.More.GetValueOrDefault("magneturi");
        var link = new[] { item.Enclosure, item.Link, magnet }.Select(l => Whole(l, home)).FirstOrDefault(l => l is not null);
        if (link is null) return null;
        var torrent = protocol switch
        {
            { } p => p is Protocol.Torrent,
            _ => link.StartsWith("magnet:", StringComparison.OrdinalIgnoreCase) || item.EnclosureType?.Contains("torrent") == true || !(item.EnclosureType?.Contains("nzb") == true || link.Contains("nzb", StringComparison.OrdinalIgnoreCase)),
        };
        var more = item.More;
        var rule = torrent && (Rss.Decimal(more.GetValueOrDefault("minimumratio")), Rss.Decimal(more.GetValueOrDefault("minimumseedtime"))) is var (ratio, seconds) && (ratio is > 0 || seconds is > 0)
            ? new ShareRule(ratio is > 0 ? ratio : null, seconds is > 0 ? Math.Round(seconds.Value / 86400, 2) : null) : null;
        var hash = more.GetValueOrDefault("infohash") is { Length: 40 or 32 } h ? h.ToLowerInvariant() : null;
        return new(item.Name, link, item.Size, torrent ? (int?)Rss.Number(more.GetValueOrDefault("seeders")) : null, item.At, Hash: hash, Rule: rule, Protocol: torrent ? Protocol.Torrent : Protocol.Usenet,
            Sound: Languages.In(more.GetValueOrDefault("language")), Subtitles: Languages.In(more.GetValueOrDefault("subs") is { } subs && !subs.Equals("no", StringComparison.OrdinalIgnoreCase) ? subs : null));
    }

    static string? Whole(string? link, Uri home) => string.IsNullOrWhiteSpace(link) ? null : link.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase) ? link : Uri.TryCreate(home, link, out var at) && at.Scheme is "http" or "https" ? at.AbsoluteUri : null;

    public Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel) => web.Download(new Uri(link), cancel);

    // ---------- The calls ----------

    async Task<Page> Call(IEnumerable<(string Key, string Value)> query, CancellationToken cancel)
    {
        var all = query.Append(("apikey", web.Secret.Key ?? "")).Where(q => q.Item2.Length > 0).Select(q => KeyValuePair.Create(q.Item1, (string?)q.Item2));
        var page = await web.Get(new Uri(QueryHelpers.AddQueryString($"{web.Home.AbsoluteUri.TrimEnd('/')}/api", all)), cancel);
        // Many send their error with a 4xx, and what it says is better than the number
        if (!page.LooksLikeHtml && Rss.Read(page.Body) is { ErrorCode: not null } said) throw Refusal(said.ErrorCode.Value, said.Error);
        web.Check(page);
        if (page.LooksLikeHtml) throw new SiteTrouble(TroubleKind.Page, "This is the site's web page", "movo needs the address the site gives to apps. It is on the site's API or profile page and often starts with api.", "address",
            fix: web.Home.Host.StartsWith("www.", StringComparison.Ordinal) && new UriBuilder(web.Home) { Host = $"api.{web.Home.Host[4..]}" }.Uri is var other ? new(FixKind.Address, $"Try {other.Host}", other.AbsoluteUri.TrimEnd('/')) : null);
        return page;
    }

    Rss.Answer Good(Page page)
    {
        var answer = Rss.Read(page.Body);
        if (!answer.IsFeed) throw new SiteTrouble(TroubleKind.Page, $"{web.Name} answered with something movo can't read", "Check the address.", "address");
        (Used, Most) = (answer.Used ?? Used, answer.Most is > 0 ? answer.Most : Most);
        return answer;
    }

    SiteTrouble Refusal(int code, string? words) => code switch
    {
        100 or 102 => web.Secret.Key is null ? new(TroubleKind.Key, $"{web.Name} wants a key", "It is on your profile page there.", "key") : SiteTrouble.BadKey(web.Name),
        101 => new(TroubleKind.Key, $"{web.Name} says this account is suspended", "Look there in your browser.", "key"),
        >= 200 and < 300 => new(TroubleKind.Page, $"{web.Name} didn't understand the question", $"It answered with error {code}."),
        500 or 501 or 429 => NoneLeft(),
        910 => new(TroubleKind.Down, $"{web.Name} has switched its interface for apps off", "Its own pages may say for how long."),
        // Not every site uses the numbers of the document, but the words are clear
        _ when words?.Contains("limit", StringComparison.OrdinalIgnoreCase) == true => NoneLeft(),
        _ when words?.Contains("api key", StringComparison.OrdinalIgnoreCase) == true || words?.Contains("apikey", StringComparison.OrdinalIgnoreCase) == true || words?.Contains("credential", StringComparison.OrdinalIgnoreCase) == true => SiteTrouble.BadKey(web.Name),
        _ => new(TroubleKind.Down, $"{web.Name} answered with an error", $"The number is {code}."),
    };

    Caps ReadCaps(Page page)
    {
        try
        {
            using var xml = XmlReader.Create(new MemoryStream(page.Body), Files.Careful);
            var root = XDocument.Load(xml).Root!;
            if (root.Name.LocalName != "caps") throw new XmlException();
            var searching = root.Element("searching");
            IReadOnlyList<string> Can(string name) => searching?.Element(name) is { } e && (string?)e.Attribute("available") is not "no" ? [.. ((string?)e.Attribute("supportedParams") ?? "q").Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(p => p.ToLowerInvariant())] : [];
            var ids = root.Descendants().Where(e => e.Name.LocalName is "category" or "subcat").Select(e => (int?)Rss.Number((string?)e.Attribute("id"))).OfType<int>().ToList();
            bool Has(int from) => ids.Count == 0 || ids.Any(i => i >= from && i < from + 1000);
            var most = root.Element("limits") is { } l && Rss.Number((string?)l.Attribute("max")) is > 0 and var n ? (int)Math.Min(n, 100) : 100;
            return new(most, Can("movie-search"), Can("tv-search"), Has(2000), Has(5000));
        }
        catch (XmlException) { throw new SiteTrouble(TroubleKind.Page, $"{web.Name} doesn't say what it can do, the way {(torrents ? "Torznab" : "Newznab")} asks for it", "Check the address.", "address"); }
    }
}
