using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>A site this movo uses. Site is "ncore", "archive", "newznab", "torznab", "unit3d", "feed", "file", the id of a <see cref="BuiltIn"/> site, or "listed" for one that a file of the public list describes.</summary>
public sealed class Indexer
{
    public required string Id { get; init; }
    public required string Site { get; set; }
    public required string Name { get; set; }
    /// <summary>For a feed only the host: the rest is in the secret.</summary>
    public required string Address { get; set; }
    /// <summary>Its id in the public list of sites, when it came from there.</summary>
    public string? ListId { get; set; }
    /// <summary>The site file, when it came from one or from the list. One of the public list stays as it was when somebody said yes to it, until movo has looked at a newer one.</summary>
    public string? File { get; set; }
    public Protocol Protocol { get; set; }
    /// <summary>A <see cref="Secret"/>, locked.</summary>
    public string? Secret { get; set; }
    public string? User { get; set; }
    public bool ByCookie { get; set; }
    /// <summary>The address of a program of theirs that opens the site in a real browser.</summary>
    public string? Helper { get; set; }
    public ProxyView? Proxy { get; set; }
    public DateTimeOffset? SecretAt { get; set; }
    public DateTimeOffset AddedAt { get; init; }

    public bool On { get; set; } = true;
    public bool Movies { get; set; } = true;
    public bool Series { get; set; } = true;
    public AskWhen When { get; set; } = AskWhen.Normal;
    public int LeastSeeds { get; set; } = 5;
    public ShareHow Share { get; set; }
    public ShareRule? Own { get; set; }
    public int? Cap { get; set; }
    public int? SiteCap { get; set; }
    /// <summary>How many of the searches the site counted weren't movo's. Another app may use the same account.</summary>
    public int? OthersAsked { get; set; }
    public DateTimeOffset? OthersAskedAt { get; set; }
    public List<int> Skipped { get; set; } = [];
    public int EveryMinutes { get; set; } = 15;

    public Caps? Caps { get; set; }
    public int? Milliseconds { get; set; }
    public DateTimeOffset? ReadAt { get; set; }

    public TroubleKind? Trouble { get; set; }
    public DateTimeOffset? TroubleAt { get; set; }
    public string? Note { get; set; }
    public string? MovedTo { get; set; }
    /// <summary>When movo asks again by itself. Null with a trouble: not before somebody does something.</summary>
    public DateTimeOffset? Until { get; set; }
    public int Failures { get; set; }
}

/// <summary>What one indexer did on one day.</summary>
public sealed class IndexerCount
{
    public required string IndexerId { get; init; }
    public required DateOnly Day { get; init; }
    public int Asked { get; set; }
    public int Found { get; set; }
    public int Taken { get; set; }
}

/// <summary>An offer somebody may still take. Link is locked, because it often holds a key.</summary>
public sealed class KeptOffer
{
    public required string Id { get; init; }
    public string? IndexerId { get; init; }
    public required OfferView Offer { get; init; }
    public required string Link { get; init; }
    public ShareRule? Rule { get; init; }
    public DateTimeOffset At { get; init; }
}

/// <summary>Something a feed had.</summary>
public sealed class FeedItem
{
    /// <summary>A hash of the indexer and the link, so the same thing isn't kept twice.</summary>
    public required string Id { get; init; }
    public required string IndexerId { get; init; }
    /// <summary>Its link is empty here, and locked in Link.</summary>
    public required Hit Hit { get; init; }
    public required string Link { get; init; }
    public DateTimeOffset At { get; init; }
}
