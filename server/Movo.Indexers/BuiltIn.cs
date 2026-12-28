using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>A site movo knows by itself. Asks: the address that answers programs. Make: null for a site that only has a feed of what is new.</summary>
public sealed record BuiltIn(SiteView View, string Asks, Func<Web, ISite>? Make = null)
{
    /// <summary>None of them says how often it may be asked, so movo takes its time. A search has 20 seconds for each site.</summary>
    public static readonly TimeSpan Pause = TimeSpan.FromSeconds(1);

    static SiteView Of(string id, string name, string about, string address, bool movies, bool series, string? language, SiteWay way = SiteWay.Nothing) =>
        new(id, name, about, address, SiteHow.BuiltIn, way, way is SiteWay.Nothing ? SiteAccess.Open : SiteAccess.Members, Protocol.Torrent, movies, series, language, false, null, null);

    /// <summary>Each is written from what the site itself has published: the documentation of its interface, its source, or its own feed.</summary>
    public static readonly IReadOnlyList<BuiltIn> All =
    [
        new(Of("broadcasthenet", "BroadcasTheNet", "Series", "https://broadcasthe.net", false, true, "English", SiteWay.Key), "https://api.broadcasthe.net", w => new Broadcast(w)),
        new(Of("eztv", "EZTV", "New episodes only", "https://eztvx.to", false, true, "English"), "https://eztvx.to/ezrss.xml"),
        new(Of("knaben", "Knaben", "Looks through many open sites", "https://knaben.org", true, true, null), "https://api.knaben.org", w => new Knaben(w)),
        new(Of("subsplease", "SubsPlease", "New anime only", "https://subsplease.org", true, true, "English"), "https://subsplease.org/rss/"),
        new(Of("torrentscsv", "Torrents.csv", "An open list of torrents", "https://torrents-csv.com", true, true, null), "https://torrents-csv.com", w => new TorrentsCsv(w)),
    ];

    public static BuiltIn? Find(string? id) => All.FirstOrDefault(b => b.View.Id == id);

    /// <summary>The site whose feed this is.</summary>
    public static BuiltIn? Feed(string address) => All.FirstOrDefault(b => b.Make is null && new Uri(b.Asks).Host == new Uri(address).Host);
}
