using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// What a site that runs Gazelle answers to a search. Written from the public documentation of its interface: docs/07-API.md in github.com/OPSnet/Gazelle and the wiki
/// of github.com/WhatCD/Gazelle. What a film has more is from github.com/Mosasauroidea/GazellePW. How movo signs in there stands in Programs/gazelle.txt.
/// </summary>
static partial class Gazelle
{
    [GeneratedRegex(@"^\d{1,12}$")] private static partial Regex Number();

    public static IReadOnlyList<Hit> Read(Web web, Page page, Uri home)
    {
        var answer = Answers.Json(page) ?? throw Answers.Unread(web.Name);
        if (Answers.Text(answer, "status") != "success") throw Answers.Text(answer, "error")?.Contains("rate limit", StringComparison.OrdinalIgnoreCase) == true
            ? new SiteTrouble(TroubleKind.Limit, $"{web.Name} asks for a break", "Too many questions came from your account.", until: web.Clock.GetUtcNow().AddMinutes(5), fix: SiteTrouble.AnyWay)
            : new SiteTrouble(TroubleKind.Page, $"{web.Name} didn't answer the search", "Look there in your browser whether your account may search.");
        var groups = Answers.In(answer, "response") is { } response ? Answers.Rows(response, "results") : null;
        // A torrent that belongs to no group stands there by itself
        return [.. (groups ?? throw Answers.Unread(web.Name)).SelectMany(g => (Answers.Rows(g, "torrents") ?? [g]).Select(t => ToHit(home, g, t))).OfType<Hit>()];
    }

    static Hit? ToHit(Uri home, JsonElement group, JsonElement torrent)
    {
        if (Answers.Text(torrent, "torrentId") is not { } id || !Number().IsMatch(id) || Named(group, torrent) is not { } name) return null;
        return new(name, new Uri(home, $"torrents.php?action=download&id={id}").AbsoluteUri, Answers.Bytes(torrent, "size"), Answers.Count(torrent, "seeders"), Answers.At(torrent, "time") ?? Answers.At(group, "groupTime"), Protocol: Protocol.Torrent);
    }

    /// <summary>The name of what is in it, or one made of what the site says about it.</summary>
    static string? Named(JsonElement group, JsonElement torrent)
    {
        string? Get(JsonElement from, string name) => Answers.Name(from, name) is { } s ? WebUtility.HtmlDecode(s) : null;
        if (Get(torrent, "fileName") is { } file && ReleaseName.Read(file) is { Title: not null } f && (f.Year is not null || f.Seasons.Count > 0)) return file;
        if (Get(group, "groupName") is not { } title) return null;
        var year = Answers.Text(group, "groupYear") is { Length: 4 } y && !title.Contains(y, StringComparison.Ordinal) ? y : null;
        var more = new[] { "remasterCustomTitle", "resolution", "source", "processing", "codec", "container", "media", "format", "encoding" }.Select(n => Get(torrent, n)).Where(s => s is not null && s is not ("Encode" or "Other"));
        return string.Join(' ', more.Prepend(year).Prepend(title).OfType<string>()) + (Get(torrent, "releaseGroup") is { } by ? $"-{by}" : "");
    }
}
