using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// Where one person is in a film or an episode. A film has Season and Episode -1, because specials are season 0. At is where they stopped, and null when there is nothing to go on
/// from. Times is how often they saw it to the end, or said that they did. PlayedAt is only there when they watched it here.
/// </summary>
public sealed class PlaceRow
{
    public const int Film = -1;

    public required string PersonId { get; init; }
    public required string TitleId { get; init; }
    public required int Season { get; init; }
    public required int Episode { get; init; }
    public double? At { get; set; }
    public double? Length { get; set; }
    public int Times { get; set; }
    public DateTimeOffset? WatchedAt { get; set; }
    public DateTimeOffset? PlayedAt { get; set; }

    public DateTimeOffset MovedAt => PlayedAt > WatchedAt || WatchedAt is null ? PlayedAt ?? default : WatchedAt.Value;
}

/// <summary>The languages somebody chose last for a title, as English names. The row with an empty TitleId is what they chose last of all. An empty Subtitle is none.</summary>
public sealed class ChoiceRow
{
    public required string PersonId { get; init; }
    public required string TitleId { get; init; }
    public string? Sound { get; set; }
    /// <summary>The kind that says what is to be seen, for people who don't see it.</summary>
    public bool Describes { get; set; }
    public string? Subtitle { get; set; }
    /// <summary>The kind that describes sounds, for people who don't hear them.</summary>
    public bool Sounds { get; set; }
}

/// <summary>
/// How even the sound is for one person on one device, whatever they watch. A sign-in is exactly that, so it goes with it. It isn't kept with the languages, because those belong to a film, and a TV
/// needs something else than headphones do. No row is off.
/// </summary>
public sealed class EvenRow
{
    public required string SessionId { get; init; }
    public required PlayEven Even { get; set; }
}

/// <summary>Somebody took this title out of "Carry on". Places from before that don't count any more, and it comes back when they watch it again.</summary>
public sealed class TakenOutRow
{
    public required string PersonId { get; init; }
    public required string TitleId { get; init; }
    public required DateTimeOffset At { get; set; }
}
