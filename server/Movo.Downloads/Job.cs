using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>
/// Where a download is on its way. Each step is saved before the next one starts, so after a power cut movo looks at the row and carries on.
/// Sending: saved, and perhaps with the download app. Finished: whole, nobody has looked inside. Checking: somebody has to look.
/// Placing: there is a plan for every file. Placed: all files are in the library folder. Landed: the library knows, and the download app may still share.
/// </summary>
public enum Stage { Sending, Downloading, Finished, Checking, Placing, Placed, Landed, Failed, Removed }

public enum How { Link, Copy, Move }

/// <summary>One thing movo gets, or puts in its place. A row is never deleted, so "filed lately" and "never this one again" can be read from it.</summary>
public sealed class Job
{
    public required string Id { get; init; }

    /// <summary>Empty for what nobody asked for: added by hand in the download app, or moved inside the library.</summary>
    public required string RequestId { get; init; }

    /// <summary>The download whose files these are too, when it brought more than somebody asked for. That one is filed and done, and this is the question about the rest.</summary>
    public string? From { get; init; }

    /// <summary>The name of the release, or the path of a file that was already on the disk.</summary>
    public required string Name { get; init; }

    public required TitleInfo Title { get; set; }
    public IReadOnlyList<int> Seasons { get; set; } = [];
    public IReadOnlyList<EpisodeRef> Episodes { get; set; } = [];

    /// <summary>The library folder somebody chose. Null when the rules decide.</summary>
    public string? FolderId { get; set; }

    public Protocol Protocol { get; init; }

    /// <summary>What the app gets. Kept until it has it.</summary>
    public byte[]? File { get; set; }
    public string? Magnet { get; set; }
    public double? ShareRatio { get; init; }
    public long? ShareMinutes { get; init; }

    /// <summary>Null when no download app is involved.</summary>
    public AppKind? App { get; init; }

    /// <summary>Its hash in qBittorrent or its job in SABnzbd. Known before the handover for a torrent, after it for Usenet.</summary>
    public string? AppId { get; set; }

    /// <summary>The download app may still have it, so it isn't cleaned up yet.</summary>
    public bool InApp { get; set; }

    /// <summary>Goes straight to the finished folder, because the temporary one is full.</summary>
    public bool Direct { get; set; }

    public Stage Stage { get; set; }
    public DateTimeOffset At { get; init; }

    /// <summary>When it last came closer to being whole.</summary>
    public DateTimeOffset MovedAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
    public double Percent { get; set; }
    public long Size { get; set; }
    public long Speed { get; set; }
    public int? SecondsLeft { get; set; }
    public bool Paused { get; set; }

    /// <summary>True: movo paused it together with everything else. False: somebody let this one go on while everything else is paused. Null: neither.</summary>
    public bool? Held { get; set; }

    /// <summary>What the download app says about it, in plain words.</summary>
    public string Detail { get; set; } = "";
    public StuckCode? Stuck { get; set; }

    /// <summary>Why it is stuck, or why it failed.</summary>
    public string? Trouble { get; set; }

    public IReadOnlyList<Inside> Files { get; set; } = [];
    public IReadOnlyList<string> Tags { get; set; } = [];
    public Doubt? Doubt { get; set; }

    /// <summary>Another title than the one that was asked for, chosen in a check.</summary>
    public TitleInfo? Instead { get; set; }

    /// <summary>Which of several films it is, chosen in a check: the path of the file inside.</summary>
    public string? Film { get; set; }
    public string? CheckedBy { get; set; }

    public IReadOnlyList<Placement> Plan { get; set; } = [];

    /// <summary>The files are already in the library and only change their place or their name. Before is the title they had.</summary>
    public string? Before { get; set; }

    /// <summary>How it was before somebody pressed something they can still take back.</summary>
    public Back? Back { get; set; }

    /// <summary>Which files couldn't be moved the last time, and why.</summary>
    public string? Stayed { get; set; }

    /// <summary>Another download brought something newer, and these files are gone from the library.</summary>
    public bool Replaced { get; set; }

    /// <summary>The film from before movo that goes once this one is in its place, because somebody who runs movo said so.</summary>
    public Leaving? Old { get; set; }

    /// <summary>Events that still have to be said. Saved together with the step they belong to.</summary>
    public IReadOnlyList<string> Say { get; set; } = [];

    public TitleInfo Real => Instead ?? Title;

    /// <summary>What of a series it is, so that two downloads of one request don't look the same. Null for a film.</summary>
    public string? Part
    {
        get
        {
            static string Few(IEnumerable<int> of) => of.Order().ToArray() is [.. var first, var last] all && all.Length > 1 ? $"s {string.Join(", ", first)} and {last}" : $" {of.First()}";
            if (Real.Kind is TitleKind.Movie || Seasons.Count + Episodes.Count == 0) return null;
            if (Seasons.Count > 0) return Seasons is [0] ? "specials" : $"season{Few(Seasons)}";
            var one = Episodes.All(e => e.Season == Episodes[0].Season);
            return !one ? $"{Episodes.Count} episodes" : Episodes.Count > 4 ? $"season {Episodes[0].Season}, {Episodes.Count} episodes" : $"season {Episodes[0].Season}, episode{Few(Episodes.Select(e => e.Number))}";
        }
    }

    public string Of(Doubt doubt) => Part is { } part && !doubt.Why.Contains("season ", StringComparison.OrdinalIgnoreCase) && From is null ? $"{char.ToUpperInvariant(part[0])}{part[1..]}: {doubt.Why}" : doubt.Why;

    public bool Alive => Stage is not (Stage.Failed or Stage.Removed) && !Replaced;
}

/// <summary>What a file is for. Junk stays where it is. Disc is a whole folder with a copied disc in it, that somebody else put in the library.</summary>
public enum InsideKind { Video, Subtitles, Extra, Program, Archive, Junk, Disc }

/// <summary>One file in a download. Path is relative to Root, and both are as movo sees them. Facts already hold what the file says about itself; Sound is only what the file says.</summary>
public sealed record Inside(string Root, string Path, long Size, InsideKind Kind, IReadOnlyList<EpisodeRef> Episodes, ReleaseFacts Facts, double? Minutes, IReadOnlyList<string> Sound)
{
    /// <summary>The file ends before it should.</summary>
    public bool Cut { get; init; }

    /// <summary>Which file it was when movo looked.</summary>
    public string? Stamp { get; init; }
    public string Full => System.IO.Path.Combine(Root, Path);
    public string FileName => System.IO.Path.GetFileName(Path);
}

/// <summary>One file and its place in the library. Was is the stamp of the file that lay at From when this was planned, Stamp that of the one movo is about to put at To, so after a crash it knows its own work.</summary>
public sealed record Placement(string From, string To, How How, long Size, InsideKind Kind, IReadOnlyList<EpisodeRef> Episodes, ReleaseFacts Facts)
{
    /// <summary>Older files of movo's own that go once this one is in place.</summary>
    public IReadOnlyList<string> Takes { get; init; } = [];
    public string? Was { get; init; }
    public string? Stamp { get; init; }
    public bool Done { get; init; }

    /// <summary>Why it stayed where it was. To is then the same as From.</summary>
    public string? Trouble { get; init; }

    public bool IsThere() => Kind is InsideKind.Disc ? Directory.Exists(To) : File.Exists(To);
}

/// <summary>One yes for one file. Over: it was used, whatever came of it, and never counts again. Stays says why both are here. Told: Requests knows.</summary>
public sealed record Leaving(OldFilm Film)
{
    public bool Over { get; init; }
    public string? Stays { get; init; }
    public bool Told { get; init; }
}

/// <summary>Everything a press changed, kept for as long as somebody can take it back. Until then nothing happens that can't be undone: older copies stay, and nobody is told that it's done.</summary>
public sealed record Back(DateTimeOffset Until, Stage Stage, TitleInfo? Instead, string? FolderId, string? Film, IReadOnlyList<string> Tags, IReadOnlyList<Placement> Plan)
{
    public Doubt? Doubt { get; init; }

    /// <summary>What somebody had corrected about the tags of this title.</summary>
    public string? Learned { get; init; }
    public Dictionary<string, bool>? WasLearned { get; init; }

    /// <summary>The order of the rules, when the press changed it.</summary>
    public TagRules? Rules { get; init; }
    public DateTimeOffset? EndedAt { get; init; }

    /// <summary>What movo read in the files, when the press said that they are another title.</summary>
    public IReadOnlyList<Inside>? Files { get; init; }

    /// <summary>The library has it already.</summary>
    public bool Shown { get; init; }

    /// <summary>Somebody pressed Undo, and movo is at it.</summary>
    public bool Taking { get; init; }
}

/// <summary>Why movo asks. Sure: the title is right, only something else is open.</summary>
public sealed record Doubt(string Code, string Why, bool Sure, IReadOnlyList<ClueView> Clues);

/// <summary>A file movo put in the library. Only these may be moved or taken away again, and only while the stamp still fits.</summary>
public sealed class Filed
{
    public required string Path { get; init; }
    public required string TitleId { get; set; }
    public required string JobId { get; set; }
    public required string Stamp { get; set; }
    public long Size { get; set; }
    public InsideKind Kind { get; set; }
    public IReadOnlyList<EpisodeRef> Episodes { get; set; } = [];
    public DateTimeOffset At { get; set; }

    /// <summary>Whether the file there is still the one movo put there.</summary>
    public bool StillOurs => Disk.Fits(Path, Stamp);
}

/// <summary>
/// A copy in the library that has its name already and isn't compared yet with what it came from. For as long as there is such a row, movo doesn't delete that one and nobody else gets it deleted
/// through movo. It is saved together with the step that says the copy is whole, and goes when both were the same to the last byte.
/// </summary>
public sealed class Copied
{
    public required string Path { get; init; }
    public required string TitleId { get; set; }
    public required string JobId { get; set; }

    /// <summary>Where it came from, and which file that was.</summary>
    public required string From { get; set; }
    public string? Was { get; set; }

    /// <summary>Which file the copy is.</summary>
    public required string Stamp { get; set; }

    /// <summary>The sum of what movo read from the first one. Null for a clone, because nothing was read for it.</summary>
    public string? Sum { get; set; }

    /// <summary>The first one goes as soon as both are the same.</summary>
    public bool Moves { get; set; }
    public DateTimeOffset At { get; set; }

    /// <summary>It can't be compared any more, so the first one stays for good. Null while it still can.</summary>
    public Kept? Kept { get; set; }
}

/// <summary>Changed: somebody put another file in the place of the copy. Wrong: the copy is different, and the first one is gone, so movo can't make a better one.</summary>
public enum Kept { Changed, Wrong }

/// <summary>What somebody corrected about the tags of a title. True: it has this tag. False: it doesn't.</summary>
public sealed class Correction
{
    public required string TitleId { get; init; }
    public Dictionary<string, bool> Tags { get; set; } = [];
}

/// <summary>When a backup last took the place of the database. What is older than this may have gone further than its row says.</summary>
public sealed class Rewound
{
    public DateTimeOffset? At { get; set; }
}

/// <summary>A place between two steps. Tests cut the power here.</summary>
public sealed class Between
{
    public Action<string>? Cut { get; set; }
    public void Here(string step) => Cut?.Invoke(step);
}
