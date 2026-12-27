using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>A feed of new things. There is nothing to ask it: movo reads it again and again and keeps what it saw, and a search looks through that.</summary>
public sealed class Feed(Web web) : ISite
{
    public Protocol? Protocol { get; private set; }

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        steps.Plan("Open the feed", "See what is in it");
        web.MaySearch();
        var hits = await steps.Do("Open the feed", () => Read(cancel), h => $"{Say.Many(h.Count, "entry").Replace("entrys", "entries")}{(h.Max(x => x.At) is { } newest && web.Clock.GetUtcNow() - newest is { TotalMinutes: >= 0 } age ? $", the newest is {Age(age)} old" : "")}");
        web.Found = hits.Count;
        await steps.Do("See what is in it", () => Task.FromResult(hits.Select(h => ReleaseName.Read(h.Name)).ToList()), all =>
        {
            var series = all.Count(f => f.Seasons.Count + f.Episodes.Count > 0 || f.Aired is not null);
            var movies = all.Count(f => f.Seasons.Count + f.Episodes.Count == 0 && f is { Aired: null, Year: not null, Resolution: not null });
            return $"{(Protocol is Contracts.Protocol.Usenet ? "Usenet" : "Torrents")}. {Say.Many(movies, "movie")}, {series} series, {Say.Many(all.Count - movies - series, "other thing")} movo skips";
        });
    }

    static string Age(TimeSpan t) => t.TotalMinutes < 60 ? $"{t.TotalMinutes:0} minutes" : t.TotalHours < 48 ? $"{t.TotalHours:0} hours" : $"{t.TotalDays:0} days";

    public async Task<IReadOnlyList<Hit>> Read(CancellationToken cancel)
    {
        var page = await web.Get(new Uri(web.Secret.Feed!), cancel);
        web.Check(page);
        if (page.LooksLikeHtml) throw new SiteTrouble(TroubleKind.Page, "This is a page, not a feed", "Look for a link called RSS on the site, often on your profile page, and copy the address of that.", "address");
        var answer = Rss.Read(page.Body);
        if (answer.ErrorCode is not null) throw new SiteTrouble(TroubleKind.Key, $"{web.Name} refuses this address", "The key in it may be an old one.", "address");
        if (!answer.IsFeed) throw new SiteTrouble(TroubleKind.Page, "There is no feed at this address", "Look for a link called RSS on the site, often on your profile page, and copy the address of that.", "address");
        var hits = answer.Items.Select(i => Newznab.ToHit(i, web.Home, null)).OfType<Hit>().ToList();
        if (hits.Count == 0) throw new SiteTrouble(TroubleKind.Page, "The feed is there, but nothing in it can be downloaded", "Look for another feed on the site.", "address");
        Protocol = hits.GroupBy(h => h.Protocol).MaxBy(g => g.Count())!.Key;
        return hits;
    }

    public Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel) => Task.FromResult<IReadOnlyList<Hit>>([]);

    public Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel) => web.Download(new Uri(link), cancel);
}
