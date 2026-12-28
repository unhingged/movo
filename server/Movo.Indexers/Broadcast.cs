using System.Text.Json;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>BroadcasTheNet, a site for series with an interface of its own. Written from its public documentation, apidocs.broadcasthe.net. It lets in only computers whose address somebody allowed on the site.</summary>
public sealed class Broadcast(Web web) : ISite
{
    const int Most = 1000;

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        steps.Plan("Reach the address", "Check the key with a real search");
        var started = web.Clock.GetTimestamp();
        var page = await steps.Do("Reach the address", () => Ask(new { series = "Slow Horses" }, 50, cancel), _ => $"{web.Home.Host} answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        await steps.Do("Check the key with a real search", () => { web.MaySearch(); return Task.FromResult(web.Found = Read(page).Count); }, n => n == 0 ? "It answers, with nothing for Slow Horses" : $"{Say.Many(n, "result")} for Slow Horses");
    }

    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        if (ask.Title.Kind is not TitleKind.Series) return [];
        Dictionary<string, object> what = [];
        if (ask.Season is not null) what["category"] = ask.Episode is null ? "Season" : "Episode";
        var part = ask.Season is { } s ? ask.Episode is { } e ? $"S{s:00}E{e:00}" : $"S{s:00}" : null;
        foreach (var (key, value) in ask.Title.TvdbId is { } tvdb ? [("tvdb", (object)tvdb)] : Titles.Names(ask.Title).Select(n => ("series", (object)n)))
        {
            what[key] = value;
            // % stands for anything. Without the part it is a long answer, so that comes second
            foreach (var release in part is null ? (string?[])[null] : [$"%{part}%", null])
            {
                if (!web.MaySearch()) return [];
                if (release is null) what.Remove("release"); else what["release"] = release;
                var found = Read(await Ask(what, Most, cancel)).Select(r => ToHit(r, ask.Title)).OfType<Hit>().Where(h => ask.Season is not { } n || ReleaseName.Read(h.Name) is var f && f.Seasons.Contains(n) && (ask.Episode is not { } m || f.Episodes.Contains(m))).ToList();
                if (found.Count > 0) return found;
            }
        }

        return [];
    }

    public Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel) => web.Download(new(link), cancel);

    Task<Page> Ask(object search, int most, CancellationToken cancel) =>
        web.Ask(web.Home, JsonSerializer.Serialize(new { id = "movo", method = "getTorrents", @params = new { key = web.Secret.Key ?? "", search, results = most, offset = 0 } }), Along.Json, cancel);

    IReadOnlyList<JsonElement> Read(Page page)
    {
        var answer = Answers.Json(page);
        if (answer is { } a && Answers.In(a, "error") is { ValueKind: JsonValueKind.Object } no) throw Refusal(Answers.Text(no, "code"));
        web.Check(page);
        if (answer is not { } all || Answers.In(all, "result") is not { ValueKind: JsonValueKind.Object } result) throw Answers.Unread(web.Name);
        // Left out when there is nothing
        return Answers.In(result, "torrents") is { ValueKind: JsonValueKind.Object } torrents ? [.. torrents.EnumerateObject().Select(t => t.Value)] : [];
    }

    SiteTrouble Refusal(string? code) => code switch
    {
        "-32001" => SiteTrouble.BadKey(web.Name),
        "-32002" => new(TroubleKind.Limit, $"{web.Name} asks for a break", "Too many questions came from your account.", until: web.Clock.GetUtcNow().AddHours(1), fix: SiteTrouble.AnyWay),
        "-32003" => new(TroubleKind.Key, $"{web.Name} turned your account off", "Sign in there in your browser and look whether it says why."),
        "-32004" => new(TroubleKind.Down, $"{web.Name} doesn't know your server yet", "It only answers computers you allowed. Open your notices on the site, allow the new address, and try again.", fix: SiteTrouble.AnyWay),
        _ => Answers.Unread(web.Name),
    };

    static Hit? ToHit(JsonElement row, TitleInfo title)
    {
        if (Answers.Name(row, "ReleaseName") is not { } name || !Uri.TryCreate(Answers.Text(row, "DownloadURL"), UriKind.Absolute, out var link) || link.Scheme is not "https") return null;
        var tvdb = Rss.Number(Answers.Text(row, "TvdbID")) is > 0 and var n ? n : null as long?;
        if (tvdb is not null && title.TvdbId is not null && tvdb != title.TvdbId) return null;
        return new(name, link.AbsoluteUri, Answers.Bytes(row, "Size"), Answers.Count(row, "Seeders"), Answers.At(row, "Time"), Sure: tvdb is not null && tvdb == title.TvdbId, Hash: Answers.Hash(row, "InfoHash"), Protocol: Protocol.Torrent);
    }
}
