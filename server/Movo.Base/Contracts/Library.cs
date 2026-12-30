namespace Movo.Contracts;

// ---------- The movie database ----------

public enum CatalogueState { Missing, Fine, Refused, Away }

/// <summary>Key is masked. Fixed: it was given when movo was started, so it can't be changed on a screen.</summary>
public sealed record CatalogueView(CatalogueState State, string? Key, bool Fixed, string Region, string? Says);

public sealed record CatalogueKey(string Key, string? Region);

public sealed record CatalogueRegion(string Region);

// ---------- Folders on the server ----------

/// <summary>Things is how many folders and files are in it, or null when it can't be counted quickly.</summary>
public sealed record FolderPlace(string Name, string Path, string? Says, long? Free, bool IsDisk, int? Things = null);

/// <summary>One folder and what is in it. Path is empty for the list of disks. Things counts files too, like the one of a place. UsedFor says what movo already uses it for. Problem says in plain words why movo can't use it.</summary>
public sealed record FolderList(string Path, string Name, string? Parent, IReadOnlyList<FolderPlace> Folders, bool CanRead, bool CanWrite, long? Free, long? Total, string? UsedFor, string? Problem, bool InContainer, int? Things = null);

public sealed record NewFolder(string In, string Name);

// ---------- The library ----------

/// <summary>Gone: the disk isn't there. Emptied: many files vanished at once, so movo keeps them until somebody says it is right.</summary>
public enum FolderState { Waiting, Reading, Fine, Gone, Emptied, NoRead, NoWrite }

/// <summary>Tag is the tag of the only downloads that go here. Vanished is for Emptied.</summary>
public sealed record LibraryFolderView(string Id, string Path, TitleKind Kind, string? Tag, int Titles, long? Free, long? Total, FolderState State, string? Says, int Vanished, DateTimeOffset? ReadAt)
{
    /// <summary>The quality new titles in this folder get. Null means the one the household chose for all of them.</summary>
    public string? QualityId { get; init; }

    /// <summary>False when the folder's tag depends on the file, such as 4K. There the quality comes first and the folder after it.</summary>
    public bool MayHaveQuality { get; init; }
}

/// <summary>QualityId: null leaves it as it is, and nothing between the quotes means the one the household chose.</summary>
public sealed record LibraryFolderForm(string Path, TitleKind Kind, string? Tag, string? QualityId = null);

public sealed record PosterView(string Id, string Name, bool HasPoster);

/// <summary>How far movo is with reading the folders. Wall holds the first titles it found, always in the same order. Problem says why it had to stop for now.</summary>
public sealed record ScanView(bool Running, string? Reading, int Movies, int Series, long Size, int Waiting, int Unsure, IReadOnlyList<PosterView> Wall, string? Problem);

/// <summary>Files movo can't name by itself. File is the first of them. Read is the title it saw in the name.</summary>
public sealed record UnsureView(string Id, string File, int Files, long Size, TitleKind Kind, string Read, IReadOnlyList<TitleCard> Guesses);

/// <summary>TitleId null leaves the files out.</summary>
public sealed record UnsureAnswer(string? TitleId);

/// <summary>EpisodesMissing counts what is out and not here. GoneAt is set when its files vanished from the disk.</summary>
public sealed record LibraryTitle(TitleCard Title, int? Resolution, long Size, DateTimeOffset AddedAt, int EpisodesMissing, DateTimeOffset? GoneAt)
{
    /// <summary>The seasons of which something is here, without the specials.</summary>
    public IReadOnlyList<int> Seasons { get; init; } = [];
    /// <summary>The subtitles it lacks. Null when it lacks none, and when movo doesn't look for subtitles.</summary>
    public SubtitleLack? Lacks { get; init; }
}

/// <summary>Total and Size count everything that fits, not only this page of it.</summary>
public sealed record LibraryView(IReadOnlyList<LibraryTitle> Titles, int Total, long Size, IReadOnlyList<string> Genres)
{
    /// <summary>The title that came last and has a poster, whatever the page shows. It lights the page.</summary>
    public string? Newest { get; init; }
    /// <summary>What movo looked for, when nothing has the words as they were typed.</summary>
    public string? Instead { get; init; }
    /// <summary>How many titles of the whole library lack subtitles, for the filter subtitles=true. 0 also when movo doesn't look for any, and then there is no filter.</summary>
    public int Lacking { get; init; }
}

/// <summary>A file that couldn't be deleted, and why in plain words.</summary>
public sealed record KeptFile(string Path, string Why);

/// <summary>What deleting a title did. Free is the room that is there now because of it.</summary>
public sealed record Removal(long Free, IReadOnlyList<KeptFile> Kept);
