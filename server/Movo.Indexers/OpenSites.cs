using System.Text.Json;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>A site that is asked with words and answers in JSON with magnet links. Nobody needs an account there.</summary>
public abstract class OpenSite(Web web) : ISite
{
    protected Web Web => web;

    protected abstract Task<IReadOnlyList<Hit>> Find(string words, bool movie, CancellationToken cancel);

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        steps.Plan("Reach the address", "Search for something");
        var started = web.Clock.GetTimestamp();
        await steps.Do("Reach the address", async () => { if ((int)(await web.Get(web.Home, cancel)).Status is >= 500 and var status) throw new SiteTrouble(TroubleKind.Down, $"{web.Name} has a problem of its own", $"It answered with the number {status}. You can add it and movo tries again every hour.", fix: SiteTrouble.AnyWay); return 0; },
            _ => $"{web.Home.Host} answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        web.Found = (await steps.Do("Search for something", () => Find("Arrival 2016", true, cancel), found => found.Count == 0 ? "It answers, with nothing for Arrival" : $"{Say.Many(found.Count, "result")} for Arrival")).Count;
    }

    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        var (found, movie) = (new List<Hit>(), ask.Title.Kind is TitleKind.Movie);
        var part = movie ? $"{ask.Title.Year}" : ask.Season is { } s ? ask.Episode is { } e ? $"S{s:00}E{e:00}" : $"S{s:00}" : "";
        foreach (var name in Titles.Names(ask.Title))
        {
            found.AddRange(await Find($"{name} {part}".Trim(), movie, cancel));
            if (found.Any(h => Titles.Is(ReleaseName.Read(h.Name), ask.Title, false))) break;
        }

        return found;
    }

    public Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel) => Task.FromResult<(byte[]?, string?)>((null, link));

    protected JsonElement Read(Page page)
    {
        web.Check(page);
        return Answers.Json(page) ?? throw Answers.Unread(web.Name);
    }
}

/// <summary>
/// Torrents.csv, an open list of torrents. Written from the README and the source of its own server, codeberg.org/heretic/torrents-csv-server.
/// It gives 25 at a time, in the order in which it got them and not by how many share them, so movo reads on.
/// </summary>
public sealed class TorrentsCsv(Web web) : OpenSite(web)
{
    const int Pages = 4;

    protected override async Task<IReadOnlyList<Hit>> Find(string words, bool movie, CancellationToken cancel)
    {
        List<Hit> found = [];
        // It refuses a shorter question
        if (words.Length < 3) return found;
        long? after = null;
        for (var page = 0; page < Pages && Web.MaySearch(); page++)
        {
            var answer = Read(await Web.Get(new(Web.Home, $"service/search?q={Uri.EscapeDataString(words)}{(after is null ? "" : $"&after={after}")}"), cancel, "application/json"));
            var rows = Answers.Rows(answer, "torrents") ?? throw Answers.Unread(Web.Name);
            // It has everything, also music and books, and doesn't say what is what
            found.AddRange(rows.Select(r => Answers.Name(r, "name") is { } name && Answers.Hash(r, "infohash") is { } hash && ReleaseName.Read(name) is { } f && (f.Resolution is not null || f.Source is not null || f.Codec is not null)
                ? new Hit(name, RecipeSite.Magnet(hash, name), Answers.Bytes(r, "size_bytes"), Answers.Count(r, "seeders"), Answers.At(r, "created_unix"), Hash: hash, Protocol: Protocol.Torrent) : null).OfType<Hit>());
            var next = Rss.Number(Answers.Text(answer, "next"));
            if (rows.Count == 0 || next is null || next <= after) break;
            after = next;
        }

        return found;
    }
}

/// <summary>Knaben, which looks through many open sites at once. Written from its own documentation, knaben.org/api/v1. The second form of its interface doesn't say yet what an answer looks like.</summary>
public sealed class Knaben(Web web) : OpenSite(web)
{
    static readonly string[] Others = ["Audio", "PC", "XXX", "Console", "Mobile", "Books"];

    protected override async Task<IReadOnlyList<Hit>> Find(string words, bool movie, CancellationToken cancel)
    {
        if (!Web.MaySearch()) return [];
        var question = JsonSerializer.Serialize(new { search_type = "100%", search_field = "title", query = words, order_by = "seeders", order_direction = "desc", from = 0, size = 150, hide_unsafe = true, hide_xxx = true });
        var rows = Answers.Rows(Read(await Web.Ask(new(Web.Home, "v1"), question, Along.Json, cancel)), "hits") ?? throw Answers.Unread(Web.Name);
        return [.. rows.Select(r =>
        {
            if (Answers.Name(r, "title") is not { } name || Others.Contains(Answers.Text(r, "category")?.Split('/')[0].Trim())) return null;
            var (hash, magnet) = (Answers.Hash(r, "hash"), Answers.Text(r, "magnetUrl"));
            // Its other links lead to the sites it found something on, which movo doesn't visit
            var link = magnet?.StartsWith("magnet:?xt=urn:btih:", StringComparison.OrdinalIgnoreCase) == true ? magnet : hash is null ? null : RecipeSite.Magnet(hash, name);
            return link is null ? null : new Hit(name, link, Answers.Bytes(r, "bytes"), Answers.Count(r, "seeders"), Answers.At(r, "date"), Hash: hash, Protocol: Protocol.Torrent);
        }).OfType<Hit>()];
    }
}
