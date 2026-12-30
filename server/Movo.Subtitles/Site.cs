using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>
/// What is looked for: one film or one episode. With a Fingerprint only what was made for exactly this file, and without one everything for this title. FileName is the name of the video
/// without its folder. All also gives what machines made, for somebody who chooses by hand.
/// </summary>
sealed record Quest(TitleKind Kind, int Tmdb, string? Imdb, int? Season, int? Episode, string? Fingerprint, string FileName, IReadOnlyList<Tongue> Languages, bool All = false);

/// <summary>One subtitle file a service has. Exact: made for a video with this very fingerprint. Parts is more than 1 when it is cut into several files.</summary>
sealed record Offered(string Id, Tongue Language, string Release, string FileName)
{
    public bool Exact { get; init; }
    public bool Sounds { get; init; }
    public bool Foreign { get; init; }
    public bool Machine { get; init; }
    public bool Trusted { get; init; }
    /// <summary>It says itself that it is for another film or episode.</summary>
    public bool Another { get; init; }
    public double? Speed { get; init; }
    public int Taken { get; init; }
    public double Rating { get; init; }
    public int Votes { get; init; }
    public int Parts { get; init; } = 1;
}

/// <summary>AgainAt is when movo asks again by itself while the service is away.</summary>
sealed record SiteState(SubtitleService Service, string? User = null, int? Left = null, int? Most = null, DateTimeOffset? GoesOnAt = null, DateTimeOffset? Since = null, DateTimeOffset? AgainAt = null)
{
    /// <summary>The one somebody put in, masked. Null when it was given at the start.</summary>
    public string? Key { get; init; }
    /// <summary>While Refused: it is about the key. movo tries that again by itself now and then, and never a password.</summary>
    public bool KeyRefused { get; init; }
}

/// <summary>Why a service gave nothing. State then says more. Key: it refused the key, and not the sign-in.</summary>
sealed class SiteTrouble(SubtitleService why, bool key = false) : Exception(why.ToString())
{
    public SubtitleService Why => why;
    public bool Key => key;
}

/// <summary>A service that has subtitles. OpenSubtitles.com is the only one now; another one is a second class with this, and its name in front of the ids.</summary>
interface ISite
{
    string Name { get; }
    /// <summary>The key was given when movo was started, so nobody has to put one in, or can.</summary>
    bool Fixed { get; }
    SubtitleCredit Credit { get; }

    Task<SiteState> State(CancellationToken cancel);

    /// <summary>The steps of "Try it". Nothing is kept: with the ticket it can be. Without a key, the saved one counts.</summary>
    Task<(string? Ticket, int? Most, Problem? Trouble)> SignIn(string user, string password, string? key, CancellationToken cancel);
    /// <summary>Looks for something with an account that isn't kept yet.</summary>
    Task<int> Sample(string ticket, Quest quest, CancellationToken cancel);
    Task Keep(string ticket, CancellationToken cancel);
    Task Forget(CancellationToken cancel);
    Task Remember(CancellationToken cancel);

    /// <summary>Asks again now, whatever it said last.</summary>
    Task Check(CancellationToken cancel);

    /// <summary>Costs nothing. Throws a <see cref="SiteTrouble"/>.</summary>
    Task<IReadOnlyList<Offered>> Search(Quest quest, CancellationToken cancel);

    /// <summary>Counts once for each file, also when it breaks off in the middle and is asked again. Throws a <see cref="SiteTrouble"/>, or a <see cref="Problem"/> "broken" when it is about this file alone.</summary>
    Task<byte[]> Take(string id, CancellationToken cancel);

    /// <summary>A backup was put back.</summary>
    void Restart();
}
