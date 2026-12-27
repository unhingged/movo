namespace Movo.Downloads;

/// <summary>
/// What a download app says about one download. <c>State</c> is one of: getting, waiting, checking, done, paused, failed.
/// </summary>
public sealed record Download(string Id, string Name, double Progress, long Size, long Speed, int? SecondsLeft, string State, string Detail)
{
    public string Category { get; init; } = "";

    /// <summary>Where the finished files are, by the app's own name for it.</summary>
    public string? Folder { get; init; }
    public double Ratio { get; init; }
    public TimeSpan Shared { get; init; }

    /// <summary>Others can get it from the app right now. One that waits its turn doesn't count.</summary>
    public bool Shares { get; init; }

    /// <summary>The app itself stopped sharing it.</summary>
    public bool Stopped { get; init; }
    public bool Full { get; init; }

    /// <summary>Nobody it could come from is connected.</summary>
    public bool Alone { get; init; }

    /// <summary>It can never finish, whatever anybody does with the disk or the app.</summary>
    public bool Broken { get; init; }
}

public sealed record AppFile(string Path, long Size);

/// <summary>What an app has on the disk, by its own name for the path. Whole: nothing is missing and nothing is being moved.</summary>
public sealed record Held(string Id, string Path, bool Whole);

/// <summary>What a download app gets. Folder and Unfinished are in its own names. MovoEndsSharing: a site has a rule, so the app may not stop by itself.</summary>
public sealed record Handover(string Name, byte[]? File, string? Magnet, IReadOnlyList<string> Tags, string? Folder, string? Unfinished, bool MovoEndsSharing)
{
    /// <summary>It waits in the app until somebody lets it go on.</summary>
    public bool Paused { get; init; }
}

/// <summary>A download app. Only downloads in the category "movo" are ever listed or touched. <see cref="Holds"/> only looks where the others lie.</summary>
public interface IApp : IDisposable
{
    Task<IReadOnlyList<Download>> List(CancellationToken cancel = default);

    /// <summary>Gives back the app's id for it. Handing over the same thing twice makes one download.</summary>
    Task<string> Add(Handover what, CancellationToken cancel = default);
    Task Pause(string id, CancellationToken cancel = default);
    Task Resume(string id, CancellationToken cancel = default);

    /// <summary>Tries again after an error, and gives back the id it has now.</summary>
    Task<string> Retry(string id, CancellationToken cancel = default);

    /// <summary>Takes the download off the app's list, with the files the app holds for it or without them.</summary>
    Task Remove(string id, bool files, CancellationToken cancel = default);

    /// <summary>The files of a finished download relative to its folder, or null when the whole folder is one download.</summary>
    Task<IReadOnlyList<AppFile>?> Files(string id, CancellationToken cancel = default);

    /// <summary>Where everything lies that the app has, so nobody takes half a file for a whole one.</summary>
    Task<IReadOnlyList<Held>> Holds(CancellationToken cancel = default);

    /// <summary>The first of these names under which the app finds a small file movo wrote, or null.</summary>
    Task<string?> Sees(string file, IReadOnlyList<string> folders, CancellationToken cancel = default);

    /// <summary>Whether the app has a folder of this name. Null when it can't say.</summary>
    Task<bool?> Has(string folder, CancellationToken cancel = default) => Task.FromResult<bool?>(null);

    /// <summary>Gives running downloads another folder. The app moves what is there already and carries on. False when it didn't.</summary>
    Task<bool> Shift(IReadOnlyCollection<string> ids, string folder, bool unfinished, CancellationToken cancel = default) => Task.FromResult(false);

    Task Tag(string id, IReadOnlyList<string> tags, IReadOnlyList<string> before, CancellationToken cancel = default);
}
