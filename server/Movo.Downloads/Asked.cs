using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>What of a series somebody wants. A release can hold more than its name says, and nothing goes into the library that nobody asked for or agreed to.</summary>
public sealed class Asked(IReleases releases, IRequests requests)
{
    /// <summary>Somebody added it by hand, or chose another title in a check, and saw what is inside.</summary>
    static bool All(Job job) => job.RequestId.Length == 0 || job.Instead is not null || job.Title.Kind is TitleKind.Movie || job.Seasons.Count + job.Episodes.Count == 0;

    public async Task<Func<EpisodeRef, bool>> Of(Job job, CancellationToken cancel) => Among(job, await Open([job], cancel));

    /// <summary>The open requests that <see cref="Among"/> needs for these downloads.</summary>
    public async Task<IReadOnlyDictionary<string, RequestView>> Open(IEnumerable<Job> jobs, CancellationToken cancel) =>
        jobs.Where(j => !All(j)).Select(j => j.Title.Id).Distinct().ToArray() is { Length: > 0 } ids ? await requests.Open(ids, cancel) : new Dictionary<string, RequestView>();

    public Func<EpisodeRef, bool> Among(Job job, IReadOnlyDictionary<string, RequestView> unfinished)
    {
        if (All(job)) return _ => true;
        // Another part of the same request can still be missing
        var open = unfinished.GetValueOrDefault(job.Title.Id) is { State: not (RequestState.Asked or RequestState.Declined) } r ? r : null;
        // What the name says was seen by whoever chose the release
        var name = releases.Read(job.App is null ? Path.GetFileName(job.Name) : job.Name);
        var seasons = name.Seasons.Count > 0 ? name.Seasons : name.Episodes.Count > 0 ? [.. job.Seasons, .. job.Episodes.Select(e => e.Season)] : [];
        return e => job.Seasons.Contains(e.Season) || job.Episodes.Contains(e) || open is not null && (open.Seasons.Contains(e.Season) || open.Episodes.Contains(e))
            || seasons.Contains(e.Season) && (name.Episodes.Count == 0 || name.Episodes.Contains(e.Number));
    }

    /// <summary>The seasons these episodes are, or none when one of them isn't whole.</summary>
    public static IReadOnlyList<int> Whole(TitleInfo title, IReadOnlyCollection<EpisodeRef> episodes)
    {
        var by = episodes.Distinct().GroupBy(e => e.Season).OrderBy(g => g.Key).ToArray();
        return by.All(g => g.Count() >= (title.Seasons.FirstOrDefault(s => s.Number == g.Key)?.Episodes ?? 0)) ? [.. by.Select(g => g.Key)] : [];
    }

    /// <summary>"Season 2 is", "Episodes 1 and 2 of season 3 are".</summary>
    public static string Are(TitleInfo title, IReadOnlyCollection<EpisodeRef> episodes, string one = "is", string many = "are")
    {
        EpisodeRef[] all = [.. episodes.Distinct().OrderBy(e => e.Season).ThenBy(e => e.Number)];
        return Whole(title, all).ToArray() switch
        {
            [0] => $"The specials {many}",
            [var s] => $"Season {s} {one}",
            [.. var first, var last] => $"Seasons {string.Join(", ", first)} and {last} {many}",
            _ when all.Length > 5 && all.All(e => e.Season == all[0].Season) => $"{all.Length} episodes of season {all[0].Season} {many}",
            _ => $"{Doubts.Which(all)} {(all.Length == 1 ? one : many)}",
        };
    }
}
