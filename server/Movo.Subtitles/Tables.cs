using Movo.Contracts;

namespace Movo.Subtitles;

public enum Kind { Full, Foreign }

/// <summary>What is there already. Stopped: somebody took them away, so movo leaves it until somebody asks.</summary>
public enum Has { Nothing, Inside, File, NotNeeded, Stopped }

/// <summary>Writing: movo is about to put it there, or was when the power went. Gone: it was replaced, taken away or went with its film. Its words may still be in the store.</summary>
public enum FileStage { Writing, Here, Gone }

/// <summary>A subtitle track inside a video, or a file next to it. Language is a code, or null when nobody says. Words is false for pictures.</summary>
public sealed record Track(long Number, string? Language, bool Foreign, bool Sounds, bool Words);
public sealed record Beside(string Name, string? Language, bool Foreign, bool Sounds, string Stamp);

/// <summary>What movo saw in one video of the library, so that it opens the file only once.</summary>
public sealed class VideoRow
{
    public required string Path { get; init; }
    public required string TitleId { get; set; }
    public int? Season { get; set; }
    public int? Episode { get; set; }
    /// <summary>The last episode, for a file with several.</summary>
    public int? Last { get; set; }
    /// <summary>Size and time. Another one is another copy.</summary>
    public required string Stamp { get; set; }
    public long Size { get; set; }
    public DateTimeOffset SeenAt { get; set; }
    public double? Minutes { get; set; }
    public double? Speed { get; set; }
    public string? Fingerprint { get; set; }
    public IReadOnlyList<string> Speaks { get; set; } = [];
    public IReadOnlyList<Track> Inside { get; set; } = [];
    public IReadOnlyList<Beside> Beside { get; set; } = [];
}

/// <summary>One video in one language: what is there, and when movo looks again.</summary>
public sealed class PieceRow
{
    public required string Id { get; init; }
    public required string VideoPath { get; set; }
    public required string TitleId { get; set; }
    public int? Season { get; set; }
    public int? Episode { get; set; }
    public required string Language { get; init; }
    public Kind Kind { get; init; }
    public Has Has { get; set; }
    /// <summary>movo's own file. Name is the file next to the film when it is somebody else's.</summary>
    public string? FileId { get; set; }
    public string? Name { get; set; }
    public bool Sounds { get; set; }
    /// <summary>movo looks by itself: the home or whoever asked for the title reads it, and it isn't from before.</summary>
    public bool Auto { get; set; }
    public bool Old { get; set; }
    public int Tries { get; set; }
    public int PassedOver { get; set; }
    public DateTimeOffset? BeganAt { get; set; }
    public DateTimeOffset? LastAt { get; set; }
    public DateTimeOffset? NextAt { get; set; }
    public DateTimeOffset? AskedAt { get; set; }
    /// <summary>Somebody wants them although the film speaks it, or although there are some inside.</summary>
    public bool Anyway { get; set; }
    /// <summary>Somebody said that the ones that are here are no good.</summary>
    public bool Replace { get; set; }
    /// <summary>Found and counted, and the folder is locked. The words are in the store.</summary>
    public Ready? Held { get; set; }
    public string? WrongBy { get; set; }
    public DateTimeOffset? WrongAt { get; set; }
}

/// <summary>Words in the store that go next to a film. Keep: somebody chose them, so movo never takes others by itself. Says is the line for the history.</summary>
public sealed record Ready(string Hash, SubtitleFrom From, SubtitleFit Fit, string Says, bool Sounds = false, double? Moved = null, string? Offer = null, string? By = null, bool Keep = false);

/// <summary>A subtitle file of movo's, now or before.</summary>
public sealed class FileRow
{
    public required string Id { get; init; }
    public required string TitleId { get; init; }
    public int? Season { get; init; }
    public int? Episode { get; init; }
    public required string Language { get; init; }
    public Kind Kind { get; init; }
    public required string VideoPath { get; set; }
    public required string VideoStamp { get; set; }
    public required string Path { get; set; }
    /// <summary>Of its content. By it movo knows whether somebody changed the file, finds it after a move, and has the words in its store.</summary>
    public required string Hash { get; init; }
    public SubtitleFrom From { get; init; }
    public SubtitleFit Fit { get; set; }
    public bool Sounds { get; init; }
    public double? Moved { get; init; }
    /// <summary>The service and its number for it.</summary>
    public string? Offer { get; init; }
    public string? By { get; init; }
    /// <summary>Somebody chose it, so movo never takes another one by itself.</summary>
    public bool Keep { get; set; }
    public DateTimeOffset At { get; init; }
    public FileStage Stage { get; set; }
    /// <summary>The one it takes the place of.</summary>
    public string? Takes { get; init; }
    /// <summary>What the history says once it is in its place.</summary>
    public string? Says { get; init; }
    public DateTimeOffset? GoneAt { get; set; }
    /// <summary>It went because its film did, so it may come back with it.</summary>
    public bool WithFilm { get; set; }
}

public sealed class ChangeRow
{
    public required string Id { get; init; }
    public DateTimeOffset At { get; init; }
    public required string TitleId { get; init; }
    public int? Season { get; init; }
    public int? Episode { get; init; }
    public required string Language { get; init; }
    public required string Text { get; init; }
    public string? By { get; init; }
    /// <summary>The files before and after. Null is none.</summary>
    public string? Before { get; init; }
    public string? After { get; init; }
    public bool Undone { get; set; }
}

/// <summary>What movo doesn't take again for this film or episode. Stamp is the copy it didn't fit, or null when somebody said that it is no good at all.</summary>
public sealed class RefusalRow
{
    public int Id { get; init; }
    public required string Place { get; init; }
    public required string Offer { get; init; }
    public string? Stamp { get; init; }
    /// <summary>For the list of who chooses by hand: "14 minutes longer than this film, so it can't fit".</summary>
    public string? Why { get; init; }
    public DateTimeOffset At { get; init; }

    public static string Of(string titleId, int? season, int? episode) => season is null ? titleId : $"{titleId}/{season}x{episode}";
}

/// <summary>What was counted already. Until the words are in the store, the address they wait at.</summary>
public sealed class TakenRow
{
    public required string Offer { get; init; }
    public DateTimeOffset At { get; set; }
    public string? Link { get; set; }
    public string? Hash { get; set; }
}

/// <summary>Whether somebody wants to hear when they come.</summary>
public sealed class TellRow
{
    public required string PersonId { get; init; }
    public required string TitleId { get; init; }
    public required string Language { get; init; }
    public bool On { get; set; }
}

/// <summary>A message that waits a moment, so that ten episodes are one message.</summary>
public sealed class NewsRow
{
    public required string PersonId { get; init; }
    public required string TitleId { get; init; }
    public required string Language { get; init; }
    public required string Key { get; set; }
    public int Count { get; set; }
    public DateTimeOffset After { get; set; }
}

/// <summary>Somebody who reads something else than the home.</summary>
public sealed class ReaderRow
{
    public required string PersonId { get; init; }
    public IReadOnlyList<string> Languages { get; set; } = [];
    public bool Sounds { get; set; }
}

public sealed class SubtitleChoices
{
    /// <summary>Null until somebody chose: then what the household wants to hear.</summary>
    public IReadOnlyList<string>? Home { get; set; }
    public bool Skip { get; set; } = true;
    public bool Foreign { get; set; }
    public bool Sounds { get; set; }
    public bool Old { get; set; }
    /// <summary>How many titles from before lacked something when that was switched on.</summary>
    public int OldOf { get; set; }
}

/// <summary>When the finding was switched on for the first time. Whatever was here by then is from before.</summary>
public sealed class SubtitleStarted
{
    public DateTimeOffset? At { get; set; }
}
