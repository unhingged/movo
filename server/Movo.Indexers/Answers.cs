using System.Text.Json;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>Reads what a site answers in JSON. Nothing in it is believed: what has another form than it should have counts as not there.</summary>
static partial class Answers
{
    [GeneratedRegex(@"[\p{C}\s]+")] private static partial Regex Gaps();
    [GeneratedRegex("^[0-9A-Fa-f]{40}$")] private static partial Regex Hash();

    public static JsonElement? Json(Page page)
    {
        if (page.LooksLikeHtml) return null;
        try
        {
            using var json = JsonDocument.Parse(page.Body);
            return json.RootElement.Clone();
        }
        catch (JsonException) { return null; }
    }

    public static SiteTrouble Unread(string site) => new(TroubleKind.Page, $"{site} answered with something movo can't read", "It may have changed.");

    public static JsonElement? In(JsonElement from, string name)
    {
        try { return from.ValueKind is JsonValueKind.Object && from.TryGetProperty(name, out var v) ? v : null; }
        catch (InvalidOperationException) { return null; }
    }

    public static IReadOnlyList<JsonElement>? Rows(JsonElement from, string name) => In(from, name) is { ValueKind: JsonValueKind.Array } rows ? [.. rows.EnumerateArray()] : null;

    /// <summary>Words or a number.</summary>
    public static string? Text(JsonElement from, string name)
    {
        try { return In(from, name) is { } v ? v.ValueKind switch { JsonValueKind.String => v.GetString() is { Length: > 0 } s ? s : null, JsonValueKind.Number => v.GetRawText(), _ => null } : null; }
        // Half a letter
        catch (InvalidOperationException) { return null; }
    }

    public static string? Name(JsonElement from, string name) => Text(from, name) is { Length: < 500 } s && Gaps().Replace(s, " ").Trim() is { Length: > 0 } clean ? clean : null;

    public static int? Count(JsonElement from, string name) => Rss.Number(Text(from, name)) is { } n and < 5_000_000 ? (int)n : null;

    public static long Bytes(JsonElement from, string name) => Rss.Decimal(Text(from, name)) is > 0 and < 5e13 and var n ? (long)n : 0;

    /// <summary>Seconds since 1970, or a day as people write it.</summary>
    public static DateTimeOffset? At(JsonElement from, string name) => Rss.Number(Text(from, name)) is { } n ? n is > 631152000 and < 7258118400 ? DateTimeOffset.FromUnixTimeSeconds(n) : null : Rss.Date(Text(from, name));

    /// <summary>What a torrent is called among those who share it.</summary>
    public static string? Hash(JsonElement from, string name) => Text(from, name) is { } s && Hash().IsMatch(s) ? s.ToLowerInvariant() : null;
}
