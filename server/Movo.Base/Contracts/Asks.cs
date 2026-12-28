namespace Movo.Contracts;

// ---------- What movo asks about the files in the library ----------

/// <summary>
/// One question. Files that belong together are one: the same name and the same guesses, or one folder movo knows nothing about. Lead is the one good guess among the guesses. Same is the only
/// guess that runs as long as the file, when there is no lead. Minutes is how long the file runs and Runs how long the lead does, as far as movo knows. File begins with the name of the library
/// folder. Together says what these files have in common, to ask about them one by one. Near are the first files next to it. Was is set when somebody corrects a file that is in the library: the title it has, which is then the only guess.
/// </summary>
public sealed record AskView(string Id, IReadOnlyList<string> Sets, TitleKind Kind, string Read, int? Year, int? Season, string File, int Files, long Size, int? Resolution, IReadOnlyList<TitleCard> Guesses, string? Lead, string? Same, string Why)
{
    public int? Minutes { get; init; }
    public int? Runs { get; init; }
    public string? Together { get; init; }
    /// <summary>Where the first file is.</summary>
    public required string Folder { get; init; }
    public IReadOnlyList<string> Near { get; init; } = [];
    public int NearMore { get; init; }
    /// <summary>The first hundred files.</summary>
    public IReadOnlyList<AskFile> Inside { get; init; } = [];
    public AskFolder? Leave { get; init; }
    public string? Was { get; init; }
    /// <summary>movo filed it itself, so it can also give it another folder and name.</summary>
    public bool Ours { get; init; }
}

public sealed record AskFile(string Name, long Size);

/// <summary>A folder that can be left out as a whole, because nothing in it is in the library. Files counts everything movo would stop asking about.</summary>
public sealed record AskFolder(string Path, string Name, int Files);

/// <summary>Questions counts them all, and Files the files they are about. Items are only the next ones.</summary>
public sealed record AsksView(int Questions, int Files, IReadOnlyList<AskView> Items);

/// <summary>These files are that title. TitleId null leaves them out. Was is the title they have now, when somebody corrects one.</summary>
public sealed record FileAnswer(IReadOnlyList<string> Sets, string? TitleId, string? Was = null);

public sealed record FileAnswers(IReadOnlyList<FileAnswer> Answers);

public sealed record AskLeave(string Path);

/// <summary>Undo takes the whole press back. Late counts the questions somebody else had answered already: they stay as they are.</summary>
public sealed record AskDone(string Undo, int Files, int Late);

/// <summary>What movo was told to leave out. MoreFiles counts the ones that aren't in the list.</summary>
public sealed record LeftView(IReadOnlyList<LeftOutView> Folders, IReadOnlyList<LeftOutView> Files, int MoreFiles);

public sealed record LeftOutView(string Id, string Path, int Files);
