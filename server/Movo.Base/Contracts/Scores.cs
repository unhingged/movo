namespace Movo.Contracts;

// ---------- What others think of a title ----------

public enum ScoreFrom { Imdb, RottenTomatoes, Metacritic, Tmdb }

/// <summary>
/// As its source gives it: 8.7 out of 10 at IMDb, 83 out of 100 at Rotten Tomatoes. Url is where somebody reads more: the page of the title, or a search for it
/// where nobody told movo the page. OldSince is set when movo couldn't ask again for a while, and this is what it still had.
/// </summary>
public sealed record Score(ScoreFrom From, double Value, int OutOf, int? Votes, string? Url)
{
    public DateTimeOffset? OldSince { get; init; }
}

/// <summary>
/// Waiting: movo has nothing yet and gets it soon. Missing: there is no key. Untested: the key was given when movo was started, and nothing was asked with it yet.
/// Refused: the key isn't accepted. UsedUp: no more questions today. Away: no answer.
/// </summary>
public enum ScoresState { Off, Waiting, Fine, Missing, Untested, Refused, UsedUp, Away }

/// <summary>IMDb's own daily file. MadeAt is when IMDb made the one that movo has, LookedAt when movo last asked for a newer one. Bytes is the room it takes here.</summary>
public sealed record ImdbView(bool On, ScoresState State, int Titles, long Bytes, DateTimeOffset? MadeAt, DateTimeOffset? LookedAt, string? Says);

/// <summary>Key is masked. Fixed: it was given when movo was started, so it can't be changed on a screen. movo asks at most Most times a day.</summary>
public sealed record OmdbView(bool On, ScoresState State, string? Key, bool Fixed, int Asked, int Most, string? Says);

public sealed record ScoresView(ImdbView Imdb, OmdbView Omdb);

/// <summary>What isn't said stays as it is.</summary>
public sealed record ScoresSwitch(bool? Imdb, bool? Omdb);

public sealed record OmdbKey(string Key);

// ---------- More about a title ----------

/// <summary>
/// A trailer at YouTube, played in YouTube's own player and only after somebody presses:
/// <c>https://www.youtube-nocookie.com/embed/{Key}?autoplay=1&amp;playsinline=1</c> in an iframe with <c>referrerpolicy="strict-origin-when-cross-origin"</c>
/// and <c>allow="autoplay; encrypted-media; fullscreen"</c>. Without that policy the player shows its error 153. movo's own pages may frame this address and no other.
/// </summary>
public sealed record TrailerView(string Key, string Name, string? Language, bool Official);

public enum VideoKind { Trailer, Teaser, Clip, Featurette, Behind, Bloopers, Other }

/// <summary>A trailer or something else about a title. It is played as a <see cref="TrailerView"/> is. A picture of it would come from YouTube, so movo's pages show one of the title's scenes.</summary>
public sealed record VideoView(string Key, string Name, VideoKind Kind, string? Language, bool Official);

public enum TitleStatus { Rumored, Planned, InProduction, PostProduction, Pilot, Released, Returning, Ended, Canceled }

/// <summary>Label is what is printed on it, such as "16" or "PG-13". Country says whose it is, when the home's own country has none.</summary>
public sealed record AgeRating(string Label, string Country);

/// <summary>Where it can be watched in the home's country without paying for this title alone. Credit has to stand next to it: TMDB has this from JustWatch.</summary>
public sealed record StreamingView(string Country, IReadOnlyList<Choice> Services, string Credit);

/// <summary>Part 2 of 3, by the day they come out. A film nobody knows the day of isn't counted. Part and Of are null when movo couldn't ask, and when there is only one.</summary>
public sealed record CollectionPart(string Name, int? Part, int? Of);

/// <summary>The films that belong together, in the order they came out.</summary>
public sealed record CollectionView(string Name, IReadOnlyList<TitleCard> Titles);
