using Movo;
using System.Text.Json;
using System.Text.Json.Nodes;
using Movo.Contracts;

namespace Staging;

/// <summary>A title of the prototype, with the number the made-up movie database gives it.</summary>
public sealed record Title(string Id, TitleKind Kind, int Number, string Name, int Year, int Minutes, string[] Genres, double Rating, string By, string[] Cast, string Text, string Status, IReadOnlyList<IReadOnlyList<Part>> Seasons)
{
    public string MovoId => $"{(Kind is TitleKind.Movie ? 'm' : 's')}-{Number}";
    /// <summary>What it is called in Hungarian and where it was made.</summary>
    public string[] Also { get; init; } = [];
    /// <summary>The day a film that isn't out yet comes to the cinema, and the services that have it.</summary>
    public string? Out { get; init; }
    public string[] On { get; init; } = [];
    public string Imdb => $"tt{1_000_000 + Number:0000000}";
    /// <summary>What its page says besides: scores, votes, age, countries, who made it. The movie database and the two sources of scores say it to movo.</summary>
    public JsonObject? Facts { get; init; }
    /// <summary>Whether there is a trailer.</summary>
    public bool Trailer => !Facts.Is("mute") && Id != "glass-harbour";

    /// <summary>The language it was made in, as movo writes it, and as the movie database does.</summary>
    public string Language => Id switch { "parasite" or "past-lives" => "Korean", "spirited-away" or "shogun" => "Japanese", "amelie" or "portrait-lady-fire" => "French", _ => "English" };
    public string LanguageCode => Language switch { "Korean" => "ko", "Japanese" => "ja", "French" => "fr", _ => "en" };
}

public sealed record Part(string Name, string Date, int Minutes, bool HasStill);

/// <summary>What the prototype holds, as read.mjs wrote it down.</summary>
public static class Worlds
{

    static readonly string At = Environment.GetEnvironmentVariable("STAGE_DATA") ?? "/var/stage/c/data";
    static readonly JsonObject All = JsonNode.Parse(File.ReadAllText(Path.Combine(At, "worlds.json")))!.AsObject();

    /// <summary>The prototype has no TMDB numbers for series.</summary>
    static readonly Dictionary<string, int> Series = new() { ["severance"] = 95396, ["slow-horses"] = 95480, ["the-bear"] = 136315, ["shogun"] = 126308, ["andor"] = 83867, ["bluey"] = 82728, ["arcane"] = 94605, ["only-murders"] = 107113 };

    /// <summary>The long tail of the prototype's list of sites, one on each line.</summary>
    public static readonly string MoreSites = Path.Combine(At, "more-sites.txt");

    /// <summary>Two series only have the smaller wide picture. movo takes no second dot in a name.</summary>
    public static string Picture(string file) => Path.Combine(At, "pictures", File.Exists(Path.Combine(At, "pictures", file)) ? file : file.Replace("-wide.", ".wide.", StringComparison.Ordinal));

    public static readonly IReadOnlyList<Title> Titles = [.. All["titles"]!.AsArray().Select(t => Read(t!.AsObject()))];
    static readonly Dictionary<string, Title> ById = Titles.ToDictionary(t => t.Id);

    /// <summary>Films that aren't out yet, and the services that stream the others.</summary>
    public static readonly IReadOnlyList<Title> Soon = [.. All["soon"] is JsonArray soon ? soon.Select(t => Read(t!.AsObject())) : []];
    public static readonly IReadOnlyList<string> Services = [.. All.Texts("services")];

    public static Title Title(string id) => ById.TryGetValue(id, out var t) ? t : Soon.Single(s => s.Id == id);

    static Title Read(JsonObject t)
    {
        var id = t.Text("id")!;
        var series = t.Text("kind") == "series";
        var more = All["episodes"]![id];
        return new(id, series ? TitleKind.Series : TitleKind.Movie, series ? Series[id] : (int)t["tmdb"]!, t.Text("t")!, (int)t["y"]!, t["min"] is { } m ? (int)m : 0, [.. t["g"]!.AsArray().Select(g => (string)g!)], (double)t["r"]!, t.Text("by")!,
            t.Text("cast")!.Split(", "), t.Text("s")!, more?["status"]?.GetValue<string>() ?? "Released",
            more is null ? [] : [.. more["seasons"]!.AsArray().Select(s => (IReadOnlyList<Part>)[.. s!.AsArray().Select(e => new Part((string)e![0]!, (string)e[1]!, (int)e[2]!, e.AsArray().Count > 3 && (int)e[3]! == 1))])]) { Facts = All["facts"]?[id] as JsonObject, Out = t.Text("out"), On = t.Texts("on"), Also = t.Texts("also") };
    }

    public static IEnumerable<string> Names => All["worlds"]!.AsObject().Select(w => w.Key);
    public static JsonObject? Case(string id) => All["cases"]![id]?.AsObject();
    public static JsonObject? World(string name) => All["worlds"]![name]?.AsObject();
}

static class Reading
{
    public static string? Text(this JsonNode? n, string key) => n?[key] is JsonValue v && v.GetValueKind() is JsonValueKind.String ? v.GetValue<string>() : null;
    public static bool Is(this JsonNode? n, string key) => n?[key] is JsonValue v && v.GetValueKind() is JsonValueKind.True;
    public static double? Number(this JsonNode? n, string key) => n?[key] is JsonValue v && v.GetValueKind() is JsonValueKind.Number ? v.GetValue<double>() : null;
    public static DateTimeOffset? Moment(this JsonNode? n, string key) => n.Number(key) is { } at ? DateTimeOffset.FromUnixTimeMilliseconds((long)at) : null;
    public static IEnumerable<JsonObject> Each(this JsonNode? n, string key) => n?[key] is JsonArray a ? a.OfType<JsonObject>() : [];
    public static int[] Numbers(this JsonNode? n, string key) => n?[key] is JsonArray a ? [.. a.Select(x => (int)x!)] : [];
    public static string[] Texts(this JsonNode? n, string key) => n?[key] is JsonArray a ? [.. a.Select(x => (string)x!)] : [];
}

/// <summary>The stage's own time. It starts where the prototype's does, runs as fast as ours, and jumps when somebody says so.</summary>
public sealed class StageClock : TimeProvider
{
    readonly Lock one = new();
    DateTimeOffset at = DateTimeOffset.FromUnixTimeMilliseconds(1798400400000);
    long since = System.GetTimestamp();

    public override DateTimeOffset GetUtcNow() { lock (one) return at + System.GetElapsedTime(since); }

    public void Set(DateTimeOffset to) { lock (one) (at, since) = (to, System.GetTimestamp()); }
    public void Skip(TimeSpan time) => Set(GetUtcNow() + time);
    public override TimeZoneInfo LocalTimeZone => TimeZoneInfo.Utc;
}
