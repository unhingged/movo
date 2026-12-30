using Movo.Contracts;

namespace Movo;

// What happened, said through the Bus. Said by the part in the comment, heard by whoever registers an IHandle.

/// <summary>Downloads. Every few seconds while something moves. SecondsLeft is null when nobody can tell.</summary>
public sealed record DownloadMoved(string DownloadId, string RequestId, double Percent, long BytesPerSecond, int? SecondsLeft, bool Paused);

/// <summary>Downloads. The download app is finished and movo starts to put the files in place.</summary>
public sealed record DownloadFinished(string DownloadId, string RequestId);

/// <summary>Downloads. It can't go on by itself. Code Stalled: nobody shares it. Client: the app doesn't answer or reports an error. Space: the disk is full.</summary>
public sealed record DownloadStuck(string DownloadId, string RequestId, StuckCode Code, string Text);

/// <summary>Downloads. What was stuck moves again by itself.</summary>
public sealed record DownloadFreed(string DownloadId, string RequestId);

/// <summary>Downloads. This release never arrives: it is broken, incomplete, or somebody looked and it is something else. Requests never takes it again and looks for another. Text says why.</summary>
public sealed record DownloadFailed(string DownloadId, string RequestId, string Text);

/// <summary>Downloads. movo isn't sure what this is, so somebody has to look. Text says why.</summary>
public sealed record CheckNeeded(string DownloadId, string RequestId, string CheckId, string Text);

/// <summary>Downloads. The files are in the library.</summary>
public sealed record DownloadLanded(string DownloadId, string RequestId, string TitleId, IReadOnlyList<HeldFile> Files);

/// <summary>Downloads. Somebody wanted this film from before movo replaced, and that is settled now. Stays is null when it is gone. Otherwise both are here, and it says why.</summary>
public sealed record OldFilmSettled(string DownloadId, string RequestId, OldFilm Film, string? Stays);

public enum ReachableKind { DownloadApp, Indexer, Folder }

/// <summary>Downloads, Indexers and Catalogue. Something that others wait for is there now: a download app or an indexer was connected, a library folder was added, or one answers again after it didn't. What waits for it goes on at once.</summary>
public sealed record Reachable(ReachableKind Kind);

/// <summary>Indexers and Catalogue. What movo takes is another now: the quality for movies or series, one of the household's own, a language, or the quality of a folder.</summary>
public sealed record TasteChanged;

/// <summary>Catalogue. The library has something new, or something is gone.</summary>
public sealed record LibraryChanged(IReadOnlyList<string> TitleIds);

/// <summary>Subtitles. movo has looked for some for this title, or somebody put some there. Whether there are any now is for whoever hears it to see.</summary>
public sealed record SubtitlesLooked(string TitleId);

/// <summary>Requests.</summary>
public sealed record RequestMoved(string RequestId, string TitleId, RequestState From, RequestState To);

/// <summary>People.</summary>
public sealed record PersonJoined(string PersonId);

/// <summary>People. Whatever another part keeps about this person has to go.</summary>
public sealed record PersonLeft(string PersonId);

/// <summary>Notify. A backup took the place of everything in the database. Whoever keeps something in memory has to forget it.</summary>
public sealed record DataRestored;

/// <summary>Updates. The new version runs and everything answered.</summary>
public sealed record Updated(string From, string To);

/// <summary>Updates. The new version didn't start or didn't answer, and Back runs again with its data as it was. Why is a sentence for the page.</summary>
public sealed record UpdateFailed(string To, string Back, string Why);

public enum StartedAfter { Asked, PowerCut, Crash }

/// <summary>Updates. movo started again. Not said after an ordinary stop and start.</summary>
public sealed record Started(StartedAfter After);

/// <summary>Anybody. Something that whoever runs movo may want to look up later, under What happened on the Server page: "Northlight didn't answer for 12 minutes", "movo tried again and it worked". Problem: it went wrong. No keys, no passwords.</summary>
public sealed record Happened(string Title, string Text, bool Problem = false);
