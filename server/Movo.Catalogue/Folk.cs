using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>Where the movie database keeps somebody's picture. Who has none isn't in here. Each person once, however many titles they are in.</summary>
public sealed class Face
{
    public required int Id { get; init; }
    public required string Path { get; set; }
    public DateTimeOffset At { get; set; }
}

/// <summary>Somebody in a title. Short names, because a library has a hundred thousand of them.</summary>
public sealed record Somebody([property: JsonPropertyName("i")] int Id, [property: JsonPropertyName("n")] string Name, [property: JsonPropertyName("a")] string? As);

/// <summary>Everybody movo keeps of a title. It lies beside the answer about the title and not in it, because that one is read for every card and nobody needs sixty names there.</summary>
public sealed record Crowd(IReadOnlyList<Somebody> Cast, IReadOnlyList<Somebody> Crew)
{
    [JsonIgnore] public int Count => Cast.Concat(Crew).Select(s => s.Id).Distinct().Count();
}

/// <summary>What an answer says about people. TitleId and All are only there when it was about a title. A face without a path means that there is no picture any more.</summary>
public sealed record Company(string? TitleId, Crowd? All, IReadOnlyDictionary<int, string?> Faces);

/// <summary>Who made a title and who plays in it, in words for people.</summary>
public static class Folk
{
    public const int MostCast = 60, MostCrew = 40, Row = 15;
    const int MostOfOne = 8;

    public static string Key(string titleId) => $"people/{titleId}";

    /// <summary>TMDB's jobs that people want to read about, in the order in which they stand, with what somebody is called who does it. The others are a few hundred.</summary>
    static readonly (string Job, string Word, string Noun)[] Jobs =
    [
        ("Creator", "Created by", "Creator"), ("Showrunner", "Runs the series", "Creator"), ("Director", "Director", "Director"), ("Co-Director", "Co-director", "Director"),
        ("Writer", "Writer", "Writer"), ("Teleplay", "Writer", "Writer"), ("Screenplay", "Screenplay", "Writer"), ("Story", "Story", "Writer"), ("Original Story", "Story", "Writer"),
        ("Novel", "Novel", "Writer"), ("Book", "Book", "Writer"), ("Short Story", "Short story", "Writer"), ("Comic Book", "Comic book", "Writer"), ("Graphic Novel", "Comic book", "Writer"),
        ("Original Music Composer", "Music", "Composer"), ("Music", "Music", "Composer"), ("Director of Photography", "Camera", "Camera"), ("Editor", "Editor", "Editor"),
        ("Producer", "Producer", "Producer"), ("Executive Producer", "Executive producer", "Producer"),
    ];
    static readonly Dictionary<string, int> Places = Jobs.Select((j, i) => (j.Job, i)).ToDictionary(x => x.Job, x => x.i, StringComparer.OrdinalIgnoreCase);
    static readonly Dictionary<string, string> Departments = new() { ["Acting"] = "Actor", ["Directing"] = "Director", ["Writing"] = "Writer", ["Production"] = "Producer", ["Editing"] = "Editor", ["Camera"] = "Camera", ["Creator"] = "Creator" };

    /// <summary>Several jobs as one line: "Director, writer".</summary>
    static string? Line(IEnumerable<string> words)
    {
        var all = words.Distinct().ToList();
        if (all.Contains("Writer")) all.Remove("Screenplay");
        if (all.Contains("Producer")) all.Remove("Executive producer");
        return all.Count == 0 ? null : string.Join(", ", all.Take(3).Select((w, i) => i == 0 ? w : char.ToLowerInvariant(w[0]) + w[1..]));
    }

    static string? Clean(string? text) => text?.Trim() is { Length: > 0 } t ? t.Length > 120 ? $"{t[..119].TrimEnd()}…" : t : null;

    /// <summary>In a series somebody can be several people. The one they are most often.</summary>
    public static string? Part(Player p) => Clean(p.Character) ?? Clean(p.Roles?.OrderByDescending(r => r.EpisodeCount ?? 0).FirstOrDefault(r => Clean(r.Character) is not null)?.Character);

    static IEnumerable<Player> Cast(Full f) => ((f.AggregateCredits ?? f.Credits)?.Cast ?? []).Where(Named).OrderBy(p => p.Order ?? 999).DistinctBy(p => (p.Id, p.Name));
    static bool Named(Player p) => !string.IsNullOrWhiteSpace(p.Name);

    /// <summary>From an answer as it comes, before anything is taken out of it.</summary>
    public static Company Of(Full f, TitleKind kind)
    {
        var cast = Cast(f).Take(MostCast).ToList();
        var did = ((f.AggregateCredits ?? f.Credits)?.Crew ?? []).Where(Named).SelectMany(p => (p.Jobs ?? [new(p.Job, null)]).Select(j => (Who: p, At: j.Job is { } job && Places.TryGetValue(job, out var at) ? at : -1, Often: j.EpisodeCount ?? 0)))
            // A film has a dozen of these, and in a series it is often who runs it
            .Where(x => x.At >= 0 && (kind is TitleKind.Series || Jobs[x.At].Job != "Executive Producer"));
        var makers = kind is TitleKind.Series ? (f.CreatedBy ?? []).Where(Named).Select(p => (Who: p, At: 0, Often: 0)) : [];
        var crew = makers.Concat(did).GroupBy(x => Jobs[x.At].Word).SelectMany(g => g.OrderByDescending(x => x.Often).DistinctBy(x => x.Who.Id).Take(MostOfOne)).OrderBy(x => x.At).ThenByDescending(x => x.Often)
            .GroupBy(x => x.Who.Id).Take(MostCrew).Select(g => (g.First().Who, As: Line(g.Select(x => Jobs[x.At].Word)))).ToList();
        var faces = new Dictionary<int, string?>();
        foreach (var p in cast.Concat(crew.Select(c => c.Who)).Where(p => p.Id > 0)) faces[p.Id] = p.ProfilePath ?? faces.GetValueOrDefault(p.Id);
        return new($"{(kind is TitleKind.Movie ? 'm' : 's')}-{f.Id}", new([.. cast.Select(p => new Somebody(p.Id, p.Name!, Part(p)))], [.. crew.Select(c => new Somebody(c.Who.Id, c.Who.Name!, c.As))]), faces);
    }

    /// <summary>What stays in the answer about the title: enough for the row on its page.</summary>
    public static Full Few(Full f) => f with
    {
        Credits = Few(f.Credits), AggregateCredits = f.AggregateCredits is { } all ? Few(all with { Cast = [.. Cast(f)] }) : null,
        CreatedBy = f.CreatedBy is { } by ? [.. by.Where(Named).DistinctBy(p => p.Id).Take(3).Select(p => new Player(p.Id, p.Name, null, null, null, null))] : null,
    };

    static Credits? Few(Credits? c) => c is null ? null : new(
        [.. (c.Cast ?? []).Where(Named).OrderBy(p => p.Order ?? 999).DistinctBy(p => (p.Id, p.Name)).Take(Row).Select(p => new Player(p.Id, p.Name, Part(p), null, p.Order, null))],
        [.. (c.Crew ?? []).Where(p => p.Job == "Director" && Named(p)).Take(6).Select(p => new Player(p.Id, p.Name, null, p.Job, null, null))]);

    /// <summary>The row "Cast and crew": who directed or created it first, and somebody who also plays stands there once.</summary>
    public static IReadOnlyList<Somebody> Shown(Full f, TitleKind kind)
    {
        var play = Cast(f).Select(p => new Somebody(p.Id, p.Name!, Part(p))).ToList();
        var by = Makers(f, kind).Select(p => play.FirstOrDefault(q => q.Id == p.Id)?.As is { } part ? new Somebody(p.Id, p.Name!, $"{(kind is TitleKind.Movie ? "Director" : "Creator")}, {part}") : new(p.Id, p.Name!, kind is TitleKind.Movie ? "Director" : "Created by")).ToList();
        return [.. by.Concat(play.Where(p => by.All(b => b.Id != p.Id))).Take(Row)];
    }

    public static IEnumerable<Player> Makers(Full f, TitleKind kind) => ((kind is TitleKind.Movie ? f.Credits?.Crew?.Where(p => p.Job == "Director") : f.CreatedBy) ?? []).Where(Named).DistinctBy(p => p.Id).Take(3);

    /// <summary>What somebody is in each of these titles: "Paul Atreides", "Director, writer", or both.</summary>
    public static Dictionary<string, string> Parts(MakerCredits? all, IEnumerable<Item> titles)
    {
        var (play, make) = ((all?.Cast ?? []).ToLookup(i => (i.Kind, i.Id)), (all?.Crew ?? []).ToLookup(i => (i.Kind, i.Id)));
        return titles.Select(t => (Id: t.Known(null)!.Id, Line: Clean(string.Join(", ", new[] { play[(t.Kind, t.Id)].Select(i => Clean(i.Character)).FirstOrDefault(c => c is not null), Line(make[(t.Kind, t.Id)].Select(i => i.Job).OfType<string>().OrderBy(Place).Select(Word)) }.OfType<string>()))))
            .Where(x => x.Line is not null).ToDictionary(x => x.Id, x => x.Line!);
    }

    static int Place(string job) => Places.GetValueOrDefault(job, 99);
    /// <summary>Somebody who makes costumes should also read what they did, on their own page.</summary>
    static string Word(string job) => Places.TryGetValue(job, out var at) ? Jobs[at].Word : char.ToUpperInvariant(job[0]) + job[1..].ToLowerInvariant();

    /// <summary>"Actor, Director": what the movie database knows them for, and then what they have done most.</summary>
    public static string? Does(string? department, MakerCredits? all)
    {
        // Somebody who is asked about their films in a documentary isn't an actor
        static bool Plays(Item i) => Clean(i.Character) is { } c && !c.StartsWith("Self", StringComparison.OrdinalIgnoreCase) && !c.StartsWith("Himself", StringComparison.OrdinalIgnoreCase) && !c.StartsWith("Herself", StringComparison.OrdinalIgnoreCase) && !c.StartsWith("Themselves", StringComparison.OrdinalIgnoreCase);
        var often = (all?.Cast ?? []).Where(Plays).Select(i => (Noun: "Actor", i.Kind, i.Id)).Concat((all?.Crew ?? []).Where(i => i.Job is { } j && Places.ContainsKey(j) && j != "Executive Producer").Select(i => (Jobs[Place(i.Job!)].Noun, i.Kind, i.Id)))
            .Distinct().GroupBy(x => x.Noun).Select(g => (Noun: g.Key, Times: g.Count())).OrderByDescending(x => x.Times).ToList();
        var first = department is not null ? Departments.GetValueOrDefault(department) : null;
        // One single time doesn't make somebody a director, unless there is hardly anything else
        var most = often.Count > 0 ? often[0].Times : 0;
        var nouns = new[] { first }.Concat(often.Where(x => x.Times > 1 || most <= 3).Select(x => x.Noun)).OfType<string>().Distinct().Take(2).ToList();
        return nouns.Count > 0 ? string.Join(", ", nouns) : null;
    }
}

/// <summary>
/// Titles movo asked about before it wanted to know the people. A page that is opened gets them at once, and everything else in the library a little at a time:
/// one question every few seconds, and none while the movie database doesn't answer.
/// </summary>
public sealed class FolkLoop(IServiceScopeFactory scopes, ILogger<FolkLoop> log, Tmdb tmdb, IDbContextFactory<Db> dbs) : Loop(scopes, log)
{
    readonly Queue<string> open = new();
    bool begun, looked;

    protected override TimeSpan Every => !looked ? TimeSpan.FromMinutes(2) : open.Count > 0 ? tmdb.State is CatalogueState.Fine ? TimeSpan.FromSeconds(5) : TimeSpan.FromMinutes(10) : TimeSpan.FromHours(12);

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        // Starting is enough work already
        if (!begun) { begun = true; return; }
        if (!looked || open.Count == 0)
        {
            open.Clear();
            foreach (var id in await Without(cancel)) open.Enqueue(id);
            looked = true;
        }

        if (!open.TryPeek(out var next)) return;
        try { await tmdb.Again(next); }
        catch (Problem) { /* It is gone from the movie database, or nobody answers */ }
        if (tmdb.State is CatalogueState.Fine) open.Dequeue();
    }

    /// <summary>In the library, asked about already, and without people. The newest first.</summary>
    public async Task<IReadOnlyList<string>> Without(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var held = await db.Set<HeldTitle>().Where(t => t.GoneAt == null).OrderByDescending(t => t.AddedAt).Select(t => t.TitleId).ToListAsync(cancel);
        var keys = (await db.Set<Answer>().Where(a => a.Key.StartsWith("people/") || a.Key.StartsWith("movie/") || a.Key.StartsWith("tv/")).Select(a => a.Key).ToListAsync(cancel)).ToHashSet();
        return [.. held.Where(id => keys.Contains(Tmdb.AboutPath(id)) && !keys.Contains(Folk.Key(id)))];
    }
}
