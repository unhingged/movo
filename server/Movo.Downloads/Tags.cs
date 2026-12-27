using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>The tags movo gives by itself: the kind, what the genres say, the quality, and the languages somebody speaks in it.</summary>
public static class Tags
{
    static readonly Dictionary<string, string> Special = new() { ["4k"] = "4K", ["hdr"] = "HDR", ["1080p"] = "1080p", ["720p"] = "720p", ["480p"] = "480p" };

    /// <summary>Tags a rule can ask for.</summary>
    public static readonly IReadOnlyList<string> ForRules = ["kids", "animation", "documentary", "4k", "hdr", "hungarian"];

    /// <summary>Always offered as a switch, whether a title has them or not.</summary>
    public static readonly IReadOnlyList<string> Switches = ["kids", "animation", "documentary", "hungarian"];

    public static string Name(string tag) => Special.GetValueOrDefault(tag) ?? (tag.Length == 0 ? "" : char.ToUpperInvariant(tag[0]) + tag[1..]);
    public static string Kind(TitleKind kind) => kind is TitleKind.Movie ? "movie" : "series";

    /// <summary>What a rule for this tag is about, such as "Kids movies".</summary>
    public static string Says(string tag, TitleKind kind) => (tag, kind) switch
    {
        ("animation", TitleKind.Movie) => "Animated movies", ("animation", _) => "Animated series",
        ("documentary", TitleKind.Movie) => "Documentaries", ("documentary", _) => "Documentary series",
        (_, TitleKind.Movie) when Languages.Code(Name(tag)) is not null => $"Movies in {Name(tag)}", (_, _) when Languages.Code(Name(tag)) is not null => $"Series in {Name(tag)}",
        (_, TitleKind.Movie) => $"{Name(tag)} movies", _ => $"{Name(tag)} series",
    };

    public static readonly IReadOnlyList<string> Quality = ["4k", "1080p", "720p", "480p", "hdr"];

    /// <summary>The languages movo tells apart most often, and those somebody speaks in the library: "Hungarian, English and German".</summary>
    public static string AllLanguages(IEnumerable<string> tags)
    {
        string[] all = [.. new[] { "Hungarian", "English", "German", "French" }.Union(tags.Select(Name).Where(n => Languages.Code(n) is not null))];
        return $"{string.Join(", ", all[..^1])} and {all[^1]}";
    }

    public static IReadOnlyList<string> Of(TitleInfo title, ReleaseFacts facts, IReadOnlyDictionary<string, bool>? corrected = null) => Of(title.Kind, title.Genres, facts, corrected);

    public static IReadOnlyList<string> Of(TitleKind kind, IReadOnlyList<string> genres, ReleaseFacts facts, IReadOnlyDictionary<string, bool>? corrected = null)
    {
        bool Genre(params string[] any) => genres.Any(g => any.Contains(g, StringComparer.OrdinalIgnoreCase));
        var tags = new List<string?>
        {
            Kind(kind), Genre("Family", "Kids") ? "kids" : null, Genre("Animation") ? "animation" : null, Genre("Documentary") ? "documentary" : null,
            facts.Resolution switch { 2160 => "4k", { } p => $"{p}p", _ => null }, facts.Hdr || facts.DolbyVision ? "hdr" : null,
        };
        tags.AddRange(facts.Languages.Select(l => l.ToLowerInvariant()));
        return [.. tags.OfType<string>().Where(t => corrected?.GetValueOrDefault(t, true) != false).Concat(corrected?.Where(c => c.Value).Select(c => c.Key) ?? []).Distinct()];
    }
}
