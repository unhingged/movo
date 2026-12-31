namespace Movo.Contracts;

// What the server and its screens say to each other. Movo.Types turns every type in this namespace into web/src/api/types.ts.
// Common.cs is shared: only add to it. Every other file here belongs to one part.

public enum Role { Owner, Admin, Member, Viewer }

public enum TitleKind { Movie, Series }

public enum Protocol { Torrent, Usenet }

public enum LimitPer { Week, Month }

public sealed record Limit(int Count, LimitPer Per);

public sealed record ProblemView(string Code, string Message, string? Field);

public sealed record Me(PersonView? Person, bool SetupDone, string ServerName, string Version)
{
    /// <summary>The public half of this movo's lasting key, for somebody who is signed in. An app keeps it, and asks for a proof before it sends a sign-in again.</summary>
    [Newer] public ServerKey? Key { get; init; }

    /// <summary>For somebody who is signed in: this movo makes sharp pictures of episodes, at /api/art/{titleId}/{season}/{episode}/sharp. While one isn't made yet, that address says 404, and an app asks again. Without this it never asks.</summary>
    [Newer] public bool SharpStills { get; init; }
}

/// <summary>An RSA key: N is the modulus and E the exponent, as bytes with the largest first, in base64url without "=".</summary>
public sealed record ServerKey(string N, string E);

/// <summary>Picture is the id of a drawing that the apps bring with them, such as "cat". No two people here have the same one. An app shows the letter of the name for null, and for an id that it doesn't know.</summary>
public sealed record PersonView(string Id, string Name, string? Email, Role Role, bool SkipsApproval, Limit? Limit, string Via, DateTimeOffset? SeenAt, string? Picture);

/// <summary>Enough to draw a face and a name. Picture is the one of <see cref="PersonView"/>.</summary>
public sealed record PersonRef(string Id, string Name, string? Picture);

public sealed record EpisodeRef(int Season, int Number);

/// <summary>What the name of a release or a file says about it. Resolution is 2160, 1080, 720 or 480. Languages are English names, such as Hungarian, of what is spoken. Aired is the day a daily show names in place of an episode.</summary>
public sealed record ReleaseFacts(
    string? Title, int? Year, int? Resolution, string? Source, string? Codec, bool Hdr, bool DolbyVision, string? Audio,
    IReadOnlyList<string> Languages, IReadOnlyList<int> Seasons, IReadOnlyList<int> Episodes, string? Group, bool Proper, DateOnly? Aired = null)
{
    /// <summary>The languages of its subtitles, as English names. Empty when nobody says.</summary>
    public IReadOnlyList<string> Subtitles { get; init; } = [];
}

/// <summary>A release an indexer offers for a request, with movo's judgement of it. Id stays valid for an hour.</summary>
public sealed record OfferView(
    string Id, string Name, string IndexerId, string IndexerName, Protocol Protocol, long Size, int? Seeds, DateTimeOffset? PublishedAt,
    ReleaseFacts Facts, bool Fits, int Score, IReadOnlyList<string> Why, IReadOnlyList<string> WhyNot);

public enum HealthLevel { Fine, Attention, Broken }

/// <summary>The groups of the health page, in their order: Files, Finding releases, Other programs, Safety.</summary>
public enum HealthGroup { Files, Finding, Programs, Safety }

/// <summary>The button of a line that needs a look. Open is a page in movo. Post is called right there instead, such as /clients/qbittorrent/test.</summary>
public sealed record HealthAct(string Label, string? Open = null, string? Post = null);

/// <summary>
/// One line on the health page: what it is, how it is doing in plain words, and the page in movo where it can be put right. Icon is a name from
/// web/src/kit/icons.ts. Off means there is nothing to judge, such as a paused indexer: no tag, and no trouble.
/// </summary>
public sealed record HealthLine(string Id, HealthLevel Level, string Title, string Text, string? Path, HealthGroup Group = HealthGroup.Safety, string? Icon = null, HealthAct? Act = null, bool Off = false);
