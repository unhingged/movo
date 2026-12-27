using System.Text.Json;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>Internet Archive, through its public search and the .torrent it makes for everything it keeps. Only its collection of films. It has no release names, so movo looks at the files to see how sharp they are.</summary>
public sealed class Archive(Web web) : ISite
{
    /// <summary>Films it has, for somebody who tries a search.</summary>
    public static readonly TitleInfo[] Free = [Of("free-1", "Night of the Living Dead", 1968, 96), Of("free-2", "Nosferatu", 1922, 94), Of("free-3", "His Girl Friday", 1940, 92)];

    static TitleInfo Of(string id, string name, int year, int minutes) => new(id, TitleKind.Movie, name, name, year, [], [], "en", null, null, minutes, null);

    const int Looked = 6;

    /// <summary>How many the last search found altogether.</summary>
    int all;

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        steps.Plan("Reach the address", "Search for something");
        var started = web.Clock.GetTimestamp();
        await steps.Do("Reach the address", async () => { web.Check(await web.Get(web.Home, cancel)); return 0; }, _ => $"archive.org answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        await steps.Do("Search for something", async () => { web.Found = (await Find("Night of the Living Dead", 5, cancel)).Count; return all; }, n => $"{Say.Many(n, "result")} for Night of the Living Dead");
    }

    sealed record Film(string Id, string Name, int? Year, long Size, DateTimeOffset? At);

    async Task<IReadOnlyList<Film>> Find(string words, int rows, CancellationToken cancel)
    {
        web.MaySearch();
        // Only letters and digits are left in the words, so they can't change the question
        var query = Uri.EscapeDataString($"title:({Titles.Words(words).ToLowerInvariant()}) AND mediatype:(movies) AND collection:(feature_films)");
        var fields = string.Concat(new[] { "identifier", "title", "year", "item_size", "publicdate" }.Select(f => $"&fl%5B%5D={f}"));
        using var json = await Json($"advancedsearch.php?q={query}{fields}&sort%5B%5D=downloads+desc&rows={rows}&page=1&output=json", cancel);
        if (!(json.RootElement is { ValueKind: JsonValueKind.Object } root && root.TryGetProperty("response", out var response) && response.TryGetProperty("docs", out var docs) && docs.ValueKind is JsonValueKind.Array)) throw Unread();
        all = response.TryGetProperty("numFound", out var n) && n.TryGetInt32(out var many) ? many : docs.GetArrayLength();
        return [.. docs.EnumerateArray().Select(d => Text(d, "identifier") is { } id && Safe(id) && Text(d, "title") is { } name ? new Film(id, name, (int?)Rss.Number(Text(d, "year")), Rss.Number(Text(d, "item_size")) ?? 0, Rss.Date(Text(d, "publicdate"))) : null).OfType<Film>()];
    }

    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        if (ask.Title.Kind is not TitleKind.Movie) return [];
        foreach (var name in Titles.Names(ask.Title))
        {
            var films = (await Find(name, 40, cancel)).Select(f => (Film: f, Facts: ReleaseName.Read(f.Name))).Select(f => f with { Facts = f.Facts with { Year = f.Film.Year ?? f.Facts.Year } }).Where(f => f.Facts.Year is not null && Titles.Is(f.Facts, ask.Title, false)).Take(Looked).ToList();
            if (films.Count == 0) continue;
            return await Task.WhenAll(films.Select(async f =>
            {
                var (sharp, codec) = await Sharpness(f.Film.Id, cancel);
                var facts = f.Facts with { Resolution = sharp ?? f.Facts.Resolution, Codec = codec ?? f.Facts.Codec, Group = null };
                return new Hit($"{f.Facts.Title} ({f.Facts.Year}){(facts.Resolution is { } r ? $" {r}p" : "")}, {f.Film.Id}", $"{web.Home}download/{f.Film.Id}/{f.Film.Id}_archive.torrent", f.Film.Size, null, f.Film.At, true, Facts: facts);
            }));
        }

        return [];
    }

    /// <summary>The largest video in it. Nothing is lost when this doesn't work: then nobody says how sharp it is.</summary>
    async Task<(int? Resolution, string? Codec)> Sharpness(string id, CancellationToken cancel)
    {
        try
        {
            using var json = await Json($"metadata/{id}/files", cancel);
            if (!json.RootElement.TryGetProperty("result", out var files) || files.ValueKind is not JsonValueKind.Array) return default;
            var best = files.EnumerateArray().Select(f => (Height: Rss.Number(Text(f, "height")) ?? 0, Width: Rss.Number(Text(f, "width")) ?? 0, Size: Rss.Number(Text(f, "size")) ?? 0, Format: Text(f, "format") ?? "")).Where(f => f.Height > 0 && f.Size > 50_000_000).OrderByDescending(f => f.Height).FirstOrDefault();
            if (best.Height == 0) return default;
            var sharp = best.Width >= 3000 || best.Height >= 1600 ? 2160 : best.Width >= 1800 || best.Height >= 900 ? 1080 : best.Width >= 1200 || best.Height >= 700 ? 720 : 480;
            return (sharp, best.Format.Contains("264") ? "x264" : best.Format.Contains("HEVC", StringComparison.OrdinalIgnoreCase) || best.Format.Contains("265") ? "x265" : null);
        }
        catch (SiteTrouble) { return default; }
    }

    async Task<JsonDocument> Json(string path, CancellationToken cancel)
    {
        var page = await web.Get(new Uri(web.Home, path), cancel);
        web.Check(page);
        try { return JsonDocument.Parse(page.Body); }
        catch (JsonException) { throw Unread(); }
    }

    SiteTrouble Unread() => new(TroubleKind.Page, $"{web.Name} answered with something movo can't read");

    static bool Safe(string id) => id.Length < 120 && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or '-');

    static string? Text(JsonElement e, string name) => e.ValueKind is JsonValueKind.Object && e.TryGetProperty(name, out var v) ? v.ValueKind switch { JsonValueKind.String => v.GetString(), JsonValueKind.Number => v.GetRawText(), JsonValueKind.Array when v.GetArrayLength() > 0 => v[0].ToString(), _ => null } : null;

    public Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel) => web.Download(new Uri(link), cancel);

    /// <summary>archive.org/details/{id}</summary>
    public async Task<Hit?> Open(Uri page, CancellationToken cancel)
    {
        if (page.AbsolutePath.Trim('/').Split('/') is not ["details" or "download", var id, ..] || !Safe(id)) return null;
        using var json = await Json($"metadata/{id}", cancel);
        if (json.RootElement is not { ValueKind: JsonValueKind.Object } all || !all.TryGetProperty("metadata", out var about) || Text(about, "title") is not { } name) return null;
        var (sharp, codec) = await Sharpness(id, cancel);
        var facts = ReleaseName.Read(name) with { Resolution = sharp, Codec = codec, Group = null };
        facts = facts with { Year = (int?)Rss.Number(Text(about, "year")) ?? facts.Year };
        return new($"{facts.Title} ({facts.Year}){(sharp is { } r ? $" {r}p" : "")}, {id}", $"{web.Home}download/{id}/{id}_archive.torrent", Rss.Number(Text(all, "item_size")) ?? 0, null, null, Facts: facts);
    }
}
