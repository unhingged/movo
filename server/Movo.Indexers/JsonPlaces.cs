using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Movo.Indexers;

/// <summary>Where something stands in a JSON answer: data.items[0].name, $ for all of it, and after a colon what has to be true there: has(…), not(…) or contains(…).</summary>
public static partial class JsonPlaces
{
    [GeneratedRegex(@"^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)?$")] private static partial Regex Moment();

    public static IReadOnlyList<JsonElement> Find(JsonElement from, string path)
    {
        if (path.Length > 2000) throw new NotSupportedException("a place in the answer is far too long");
        List<JsonElement> here = [from];
        var at = path.StartsWith('$') ? 1 : 0;
        while (at < path.Length && here.Count > 0)
        {
            switch (path[at])
            {
                case '.': at++; break;
                case '[':
                    var end = path.IndexOf(']', at) is > 0 and var e ? e : path.Length;
                    var inside = path[(at + 1)..end].Trim('\'', '"', ' ');
                    here = inside == "*" ? [.. here.SelectMany(Items)] : int.TryParse(inside, out var n) ? [.. here.Where(h => h.ValueKind is JsonValueKind.Array && n >= 0 && n < h.GetArrayLength()).Select(h => h[n])] : [.. here.SelectMany(h => Under(h, inside))];
                    at = end + 1;
                    break;
                case ':':
                    var open = path.IndexOf('(', at);
                    if (open < 0) return [];
                    var (deep, close) = (0, open);
                    for (; close < path.Length; close++) if (path[close] == '(') deep++; else if (path[close] == ')' && --deep == 0) break;
                    var (word, say) = (path[(at + 1)..open], path[(open + 1)..Math.Min(close, path.Length)].Trim());
                    // A list stands for each thing in it
                    here = [.. here.SelectMany(h => h.ValueKind is JsonValueKind.Array ? Items(h) : [h]).Where(h => Fits(h, word, say))];
                    at = close + 1;
                    break;
                default:
                    var stop = path.IndexOfAny(['.', '[', ':'], at) is >= 0 and var s ? s : path.Length;
                    var name = path[at..stop];
                    here = [.. here.SelectMany(h => Under(h, name))];
                    at = stop;
                    break;
            }
        }

        return here;
    }

    static bool Fits(JsonElement e, string word, string say) => word switch
    {
        "contains" => Text(e)?.Contains(say.Trim('"', '\''), StringComparison.Ordinal) == true,
        "has" => say.StartsWith(':') ? Find(e, say).Count > 0 : Find(e, say).Any(Is),
        "not" => say.StartsWith(':') ? Find(e, say).Count == 0 : !Find(e, say).Any(Is),
        _ => throw new NotSupportedException($"movo doesn't know \":{word}\""),
    };

    static IEnumerable<JsonElement> Items(JsonElement e) => e.ValueKind is JsonValueKind.Array ? e.EnumerateArray() : e.ValueKind is JsonValueKind.Object ? e.EnumerateObject().Select(p => p.Value) : [];
    static IEnumerable<JsonElement> Under(JsonElement e, string name) => e.ValueKind is JsonValueKind.Object && e.TryGetProperty(name, out var v) ? [v] : [];
    public static bool Is(JsonElement e) => e.ValueKind is not (JsonValueKind.Null or JsonValueKind.Undefined);

    /// <summary>As the files expect it: True and False, a list with commas, and a moment as month, day and year.</summary>
    public static string? Text(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.String => e.GetString() is { } s && Moment().IsMatch(s) && DateTimeOffset.TryParse(s, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at.UtcDateTime.ToString("MM/dd/yyyy HH:mm:ss", CultureInfo.InvariantCulture) : e.GetString(),
        JsonValueKind.True => "True",
        JsonValueKind.False => "False",
        JsonValueKind.Null or JsonValueKind.Undefined => null,
        JsonValueKind.Array => string.Join(",", e.EnumerateArray().Select(Text)),
        _ => e.GetRawText(),
    };
}
