using Movo.Contracts;

namespace Movo.Requests;

/// <summary>One request. State is worked out from the fetches below it by <see cref="Course.Settle"/>, never set by hand once somebody said yes.</summary>
public sealed class Request
{
    public required string Id { get; init; }
    public required string TitleId { get; init; }
    public required TitleKind Kind { get; init; }
    public required string TitleName { get; set; }
    public int? Year { get; set; }

    /// <summary>The title while the request is unfinished, otherwise null. Unique, so there is never a second open one.</summary>
    public string? OpenFor { get; set; }
    public List<Asker> Askers { get; } = [];
    /// <summary>Whose limit this one counts for.</summary>
    public string? AskedBy { get; set; }
    public DateTimeOffset AskedAt { get; init; }
    public RequestState State { get; set; }
    public required RequestWish Wish { get; set; }
    /// <summary>What was asked for, kept before the first change by somebody who runs movo.</summary>
    public RequestWish? Was { get; set; }
    /// <summary>The episodes this request brings: out already, and not here when they were asked for. A movie has one, 0x0.</summary>
    public IReadOnlyList<EpisodeRef> Pieces { get; set; } = [];
    /// <summary>More of a series that is on its way already, from somebody who needs a yes for it.</summary>
    public MoreWish? More { get; set; }
    /// <summary>Another copy of something that is here.</summary>
    public bool Swap { get; set; }
    /// <summary>Nobody asked: movo follows this series.</summary>
    public bool Followed { get; init; }
    public DateTimeOffset? HoldUntil { get; set; }
    public bool Paused { get; set; }
    /// <summary>Only Nothing or Sites. The rest is said by the fetches.</summary>
    public Stuck? Stuck { get; set; }
    public bool Looking { get; set; }
    /// <summary>When movo looks (again). Null: now.</summary>
    public DateTimeOffset? LookAt { get; set; }
    public int Looks { get; set; }
    public string? DeclinedBecause { get; set; }
    /// <summary>Why the file somebody chose couldn't be used, in the words of Downloads.</summary>
    public string? FileProblem { get; set; }
    /// <summary>Two copies are here although somebody wanted only the new one, and this is why. Null: nobody has to answer anything.</summary>
    public string? Both { get; set; }
    public string? Note { get; set; }
    public DateTimeOffset? DoneAt { get; set; }
    /// <summary>Cancelled. The row stays a day, so it can be undone and late events find it.</summary>
    public DateTimeOffset? GoneAt { get; set; }
    /// <summary>The day the pieces were counted, when some of what is wanted wasn't out yet. movo follows the series from then on.</summary>
    public DateOnly? Rest { get; set; }
    /// <summary>Goes up when somebody changes the course, so an answer to an older question is thrown away.</summary>
    public int Turn { get; set; }
    public Kept? Before { get; set; }
    /// <summary>Until then nothing leaves movo: no download starts or ends, and nobody is told.</summary>
    public DateTimeOffset? UndoUntil { get; set; }
    public string? UndoBy { get; set; }
    /// <summary>A backup was restored: until then nothing starts, and then movo compares this with what is really there.</summary>
    public DateTimeOffset? CompareAt { get; set; }
    /// <summary>When the engine has something to do here. Null: nothing by itself.</summary>
    public DateTimeOffset? DueAt { get; set; }
    public List<Fetch> Fetches { get; } = [];
    public List<Step> Steps { get; } = [];
    public List<Question> Questions { get; } = [];
}

public sealed class Asker
{
    public required string RequestId { get; init; }
    public required string PersonId { get; init; }
    public DateTimeOffset At { get; init; }
}

public enum FetchState { Picked, Held, Handing, Downloading, Importing, Landed }

/// <summary>One release on its way for a request: Picked, Held (movo has the file for the download app), Handing, Downloading, Importing, Landed.</summary>
public sealed class Fetch
{
    public required string Id { get; init; }
    public required string RequestId { get; init; }
    public required OfferView Offer { get; set; }
    public required IReadOnlyList<EpisodeRef> Brings { get; set; }
    public FetchState State { get; set; }
    public bool ByHand { get; init; }
    /// <summary>What the download app gets, locked: a torrent file can hold a key.</summary>
    public string? Grab { get; set; }
    /// <summary>A file that is on the disk already, in place of a release.</summary>
    public string? File { get; init; }
    /// <summary>The film from before movo that somebody wants replaced with this very release. One that movo chose by itself never has it. Null again once that is settled.</summary>
    public OldFilm? Old { get; set; }
    public string? DownloadId { get; set; }
    public double Percent { get; set; }
    public long BytesPerSecond { get; set; }
    public int? SecondsLeft { get; set; }
    public bool Paused { get; set; }
    /// <summary>Somebody pressed Pause or Resume, and the download app hasn't said that it did.</summary>
    public bool? PauseWanted { get; set; }
    public DateTimeOffset? PauseSentAt { get; set; }
    public Stuck? Stuck { get; set; }
    public string? CheckId { get; set; }
    public DateTimeOffset? StalledAt { get; set; }
    public DateTimeOffset? TryAt { get; set; }
    public int Tries { get; set; }
    public DateTimeOffset At { get; init; }
    /// <summary>It has to go. The row stays until the download app has let go of it.</summary>
    public DateTimeOffset? LeaveAt { get; set; }

    public string Name => File ?? Offer.Name;
    public string Key => Planner.Key(Offer);
}

/// <summary>What happened. Text is for people who run movo, Plain for everybody else, and null when it isn't for them.</summary>
public sealed class Step
{
    public int Id { get; init; }
    public required string RequestId { get; init; }
    public DateTimeOffset At { get; init; }
    public required string Text { get; init; }
    public string? Plain { get; init; }
}

public sealed class Question
{
    public required string Id { get; init; }
    public required string RequestId { get; init; }
    public required string FromId { get; init; }
    public required string ToId { get; init; }
    public QuestionKind Kind { get; init; }
    public required string Text { get; init; }
    public required string Yes { get; init; }
    public bool? Answer { get; set; }
    public DateTimeOffset At { get; init; }
}

/// <summary>Something to tell people, saved together with what it is about and sent by the engine.</summary>
public sealed class Telling
{
    public int Id { get; init; }
    public string? RequestId { get; init; }
    public required Note Note { get; init; }
    public DateTimeOffset At { get; init; }
    public DateTimeOffset After { get; set; }
    /// <summary>Set when it is about an addition. Then the note is only written when it goes out.</summary>
    public Grown? Grown { get; init; }
}

/// <summary>
/// Somebody added to a request that waits since then. Seasons and Episodes were asked for before, Told says whether anybody heard of those, By are the people who added, and From is when
/// the first of them did.
/// </summary>
public sealed record Grown(DateTimeOffset Since, IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, bool Told, IReadOnlyList<string> By, DateTimeOffset From);

/// <summary>What the indexers had for a title. Scopes are the questions that were asked, so none is asked twice.</summary>
public sealed class Look
{
    public required string TitleId { get; init; }
    public DateTimeOffset At { get; set; }
    public IReadOnlyList<string> Scopes { get; set; } = [];
    public IReadOnlyList<OfferView> Offers { get; set; } = [];
    public int Asked { get; set; }
    public int Answered { get; set; }
}

/// <summary>A release movo never takes again for this title.</summary>
public sealed class Refusal
{
    public required string TitleId { get; init; }
    public required string Key { get; init; }
    public DateTimeOffset At { get; init; }
}

/// <summary>A series movo follows. New episodes from Since on are fetched when Get is on.</summary>
public sealed class Follow
{
    public required string TitleId { get; init; }
    public bool Get { get; set; }
    public DateOnly Since { get; set; }
    public IReadOnlyList<string> Tell { get; set; } = [];
    public DateTimeOffset? LookAt { get; set; }
}

public sealed class Wrong
{
    public required string Id { get; init; }
    public required string TitleId { get; init; }
    public required string TitleName { get; init; }
    public required string PersonId { get; init; }
    public WrongKind Kind { get; init; }
    public DateTimeOffset At { get; init; }
    /// <summary>Somebody said it's fine, or another copy arrived.</summary>
    public DateTimeOffset? DoneAt { get; set; }
}

/// <summary>Titles somebody wants another copy of and nobody has one yet. The page says that movo looks again, so it does, for a month.</summary>
public sealed class Watches
{
    public Dictionary<string, Watch> Titles { get; set; } = [];
}

public sealed record Watch(int? Season, WrongKind Kind, DateTimeOffset LookAt, DateTimeOffset Until);

/// <summary>How fast downloads usually are, from the ones that finished.</summary>
public sealed class Pace
{
    public long BytesPerSecond { get; set; }
}

/// <summary>How a request was before the last press, for Undo.</summary>
public sealed record Kept(
    bool Existed, string? OpenFor, IReadOnlyList<KeptAsker> Askers, string? AskedBy, RequestState State, RequestWish Wish, RequestWish? Was, IReadOnlyList<EpisodeRef> Pieces, MoreWish? More, bool Swap,
    DateTimeOffset? HoldUntil, bool Paused, Stuck? Stuck, bool Looking, DateTimeOffset? LookAt, int Looks, string? DeclinedBecause, DateTimeOffset? DoneAt, DateTimeOffset? GoneAt,
    IReadOnlyList<string> Staying, IReadOnlyList<string> Fetches, int LastStep)
{
    public string? Both { get; init; }
}

public sealed record KeptAsker(string PersonId, DateTimeOffset At);

/// <summary>By is who asked for more, the first one first.</summary>
public sealed record MoreWish(IReadOnlyList<string> By, IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, DateTimeOffset At);
