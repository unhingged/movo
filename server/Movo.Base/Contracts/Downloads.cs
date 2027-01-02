using System.Text.Json.Serialization;


namespace Movo.Contracts;

public enum AppKind { QBittorrent, Sabnzbd }

/// <summary>What somebody types to connect a download app. A null secret keeps the one movo has.</summary>
public sealed record AppSignIn(string Address, string? User, string? Password, string? Key);

/// <summary>One step of a test, in the order they ran. The last one is the one that failed, when there is a problem.</summary>
public sealed record TrialStep(string Text, string? Say, bool Ok);

/// <summary>A test, step by step. Fix is an address or a folder that does work, when movo found one.</summary>
public sealed record Trial(IReadOnlyList<TrialStep> Steps, ProblemView? Problem, string? Fix);

/// <summary>How a download app and movo call the same folder.</summary>
public sealed record SameFolder(string Theirs, string Ours);

/// <summary>What came out of signing in. Ours is null when movo couldn't find their folder by itself.</summary>
public sealed record AppTrial(Trial Trial, string? Version, string? Theirs, string? Ours, bool Linked, IReadOnlyList<string> Guesses);

public sealed record FolderTry(AppSignIn SignIn, string Theirs, string Ours);

/// <summary>Trouble says in a few words what is wrong, and Help what to do about it. Refused: it answers, but it doesn't let movo in.</summary>
public sealed record AppView(AppKind Kind, string Name, string Address, string? User, bool UsesKey, bool Answers, string? Trouble, string? Help, bool Refused, string? Version, SameFolder? Folder, bool Linked);

public sealed record Addresses(IReadOnlyList<string> Found);

public enum AfterDownload { Auto, Link, Copy, Move }

public enum CheckWhen { Unsure, Always, Never }

/// <summary>What is wrong with a folder. Code: gone, locked, inside, same, small.</summary>
public sealed record Fault(string Code, string Title, string Text);

/// <summary>One stop on the way of a download. There is false for a folder movo would make. Disk and DiskKind are null where the system doesn't say.</summary>
public sealed record PlaceView(string? Path, bool There, long? Free, long? Total, string? Disk, string? DiskKind, Fault? Fault);

/// <summary>Linked: the finished folder and the library are on one disk. OneDisk: the temporary folder and the finished one are. UsenetSoon: the folder SABnzbd gets when its queue is empty.</summary>
public sealed record PlacesView(
    PlaceView Unfinished, PlaceView Finished, PlaceView Movies, PlaceView Series, bool Temp, bool SkipFull, AfterDownload After, bool Linked, bool OneDisk, int ByTag,
    string? TorrentApp, bool TempWorks, string? Suggested, PlaceView? Usenet, string? UsenetSuggested, string? UsenetSoon, bool Docker)
{
    /// <summary>Null when nothing is kept apart.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public ApartView? Apart { get; init; }
}

/// <summary>
/// Library folders on the same disk as the finished one, which Docker keeps apart because each has a line of its own in the compose file. So movo has to copy every film. Above is the folder that
/// all of them are in: with one line for that, every path stays as it is. Null when they have none in common. Kept: whoever runs movo saw this and keeps it, so nobody is told again.
/// </summary>
public sealed record ApartView(IReadOnlyList<string> Folders, string? Above, bool Kept);

public sealed record PlacesChange(bool? Temp, bool? SkipFull, AfterDownload? After)
{
    /// <summary>The answer to ApartView: true keeps it.</summary>
    [Newer] public bool? Apart { get; init; }
}

/// <summary>What: "unfinished" or "finished". Theirs is only needed when the download app has another name for it and movo couldn't find out.</summary>
public sealed record PlaceTry(string What, string Path, string? Theirs);

public sealed record TagCount(string Tag, string Name, string From, int Titles);

/// <summary>A library folder that asks for a tag. The upper one wins. Fits: how many titles of the library do. Elsewhere: how many of them are in another folder. Shared: how many another rule wants too.</summary>
public sealed record RuleView(string FolderId, TitleKind Kind, string Tag, string Says, string Path, int Fits, int Elsewhere, int Shared);

public sealed record TagsView(IReadOnlyList<RuleView> Rules, IReadOnlyList<TagCount> Tags, bool UpperWins, CheckWhen Ask, IReadOnlyList<PlaceChoice> Folders);

public sealed record TagsChange(bool? UpperWins, CheckWhen? Ask, IReadOnlyList<string>? Order);

/// <summary>Enough to name a title and draw its poster.</summary>
public sealed record TitleRef(string Id, TitleKind Kind, string Name, int? Year);

public sealed record PlaceChoice(string Id, TitleKind Kind, string Path, string? Tag, string? Says);

public sealed record TagView(string Tag, string Name, bool On);

public enum DownloadState { Starting, Downloading, Filing, Checking }

/// <summary>Way is the folders it goes through, and At which one it is in now.</summary>
public sealed record DownloadView(
    string Id, string? RequestId, TitleRef Title, string What, string Release, ReleaseFacts Facts, string? App, DownloadState State, double Percent, long Size, long Speed, int? SecondsLeft,
    bool Paused, string Detail, Stuck? Stuck, IReadOnlyList<string> Way, int At, IReadOnlyList<string> Tags, string? CheckId)
{
    /// <summary>Only while movo copies it into the library. Detail says the same in words.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public CopyingView? Copy { get; init; }
}

/// <summary>How far a copy is on its way into the library. MinutesLeft is null until movo knows how fast it goes.</summary>
public sealed record CopyingView(double Percent, int? MinutesLeft);

/// <summary>Something movo put in the library, the latest first.</summary>
public sealed record FiledView(string Id, TitleRef Title, string Path, IReadOnlyList<string> Tags, long Size, DateTimeOffset At);

public sealed record DownloadsView(IReadOnlyList<DownloadView> Now, IReadOnlyList<FiledView> Filed, IReadOnlyList<AppView> Silent);

public sealed record ClueView(bool Ok, string Text);

/// <summary>Title is what the name of a film says, when there are several.</summary>
public sealed record CheckFile(string Path, string Name, long Size, string Kind, string? Title, string? Goes, bool Chosen);

/// <summary>Code: name, length, two, missing, other, more, extra, lang, rules, hand, always, program, archive, broken, empty. Sure: the title isn't in doubt. CanFile is false when there is nothing to put in the library. Stays: the folder where the files stay for good when they are left out, because no download app cleans them up.</summary>
public sealed record CheckView(
    string Id, string? RequestId, string Code, string Why, bool Sure, bool CanFile, TitleRef Title, TitleRef Asked, string What, IReadOnlyList<PersonRef> By, string Release, string? App,
    IReadOnlyList<ClueView> Clues, string? Goes, string? HowTitle, string? HowText, IReadOnlyList<TagView> Tags, string? FolderId, string? ByTags, IReadOnlyList<PlaceChoice> Folders,
    IReadOnlyList<PlaceChoice> Rules, string? RuleId, IReadOnlyList<CheckFile> Files, bool ByHand, string? Stays = null);

/// <summary>A change to what movo would do. Null leaves it as it is. An empty FolderId goes back to the tags.</summary>
public sealed record CheckChange(string? TitleId, IReadOnlyList<string>? Tags, string? FolderId, string? Film);

/// <summary>Yes, as it stands, or with a change that is part of the same press: another title, another file or another folder. Undo then takes both back.</summary>
public sealed record CheckAnswer(bool Always, CheckChange? Change = null);

/// <summary>What putting it right would do. Busy: movo is working on the files right now, so this is how it stands, and nothing can be changed yet.</summary>
public sealed record FixView(string Id, TitleRef Title, long Size, string Path, IReadOnlyList<TagView> Tags, string? FolderId, string? ByTags, IReadOnlyList<PlaceChoice> Folders, string Goes, bool Moves, bool OneDisk, bool Changed, string Says, bool Busy = false);

public sealed record FixChange(string? TitleId, IReadOnlyList<string>? Tags, string? FolderId);

public sealed record PlayerSignIn(string Address, string? User, string? Password, string? Key);

public sealed record PlayerLibrary(string Id, string Name, string Kind, IReadOnlyList<string> Folders, bool On);

/// <summary>Nothing is kept until somebody chose the libraries. Ticket is what the page saves it with.</summary>
public sealed record PlayerTrial(Trial Trial, string? Ticket, IReadOnlyList<PlayerLibrary> Libraries);

public sealed record PlayerSave(string Ticket, IReadOnlyList<string> Libraries);

public sealed record PlayerView(bool Connected, bool Answers, string? Trouble, string? Name, string? Address, string? OpensAt, string? Version, IReadOnlyList<PlayerLibrary> Libraries);

public sealed record PlayerChange(IReadOnlyList<string>? Libraries, string? OpensAt);

/// <summary>Type this code in Jellyfin, under Quick Connect. Ticket is what the page asks again with.</summary>
public sealed record QuickCode(string Ticket, string Code);

/// <summary>LookAgain: movo finds another release. Otherwise only this download ends, and the request is changed on its own page.</summary>
public sealed record RemoveDownload(bool LookAgain);

public sealed record CheckCount(int Waiting);

/// <summary>How many titles in the library a rule fits, the first few of them, and how many another rule wants too.</summary>
public sealed record FitsView(int Count, IReadOnlyList<TitleRef> First, int Shared);

/// <summary>Titles a rule fits that are in another folder: how many, and the first of them with their folder.</summary>
public sealed record StraysView(int Count, IReadOnlyList<StrayView> First);

public sealed record StrayView(TitleRef Title, string Path);

/// <summary>What became of a press. Here: it is done. Coming: it takes longer and goes on by itself. Undo: what can still be taken back, for a few seconds. Stayed: what couldn't be moved, and why. Folder: where it is now.</summary>
public sealed record Settled(int Here, int Coming, IReadOnlyList<string> Undo, string? Stayed, string? Folder);

/// <summary>Takes back what <see cref="Settled.Undo"/> named.</summary>
public sealed record UndoPress(IReadOnlyList<string> Ids);

/// <summary>A title that could go to make room. Frees is what deleting it gives back now. Why: it can't go, or it would free nothing. Seen comes back with the answer, so nothing goes that changed since.</summary>
public sealed record RoomTitle(TitleRef Title, long Size, string Quality, DateTimeOffset? AddedAt, long Frees, string? Why, string Seen);

/// <summary>Titles is one part of the list, the largest first. Total and Size are everything on that disk, and Path is a folder on it.</summary>
public sealed record RoomView(long? Free, IReadOnlyList<RoomTitle> Titles)
{
    public int Total { get; init; } = Titles.Count;
    public long Size { get; init; } = Titles.Sum(t => t.Size);
    public string? Path { get; init; }
}

public sealed record RoomPick(string TitleId, string Seen);

public sealed record RoomPress(IReadOnlyList<RoomPick> Titles);

public sealed record RoomKept(string Title, string Why);

/// <summary>What is gone, what isn't and why, and the room there is more than before.</summary>
public sealed record RoomDone(long Freed, IReadOnlyList<string> Gone, IReadOnlyList<RoomKept> Kept);

// ---------- Storage ----------

/// <summary>Fine: movo knows how large it is. Unknown: it is there, and doesn't say how large it is. Gone: its folders aren't there right now. Silent: it doesn't answer in time.</summary>
public enum DiskState { Fine, Unknown, Gone, Silent }

public enum StorageUse { Movies, Series, Unfinished, Finished }

/// <summary>
/// What takes the room, on every disk movo uses. It comes from what the library knows already, and of the disks only their folders are asked. Titles, Movies, Series and Size
/// are the whole library, and a file with two names counts once.
/// </summary>
public sealed record StorageView(IReadOnlyList<StorageDisk> Disks, int Titles, int Movies, int Series, long Size, IReadOnlyList<StorageQuality> Qualities);

/// <summary>
/// One disk. Movies, Series, Unnamed and Downloads are bytes: Unnamed are films movo has no title for yet, Downloads what isn't in the library yet. Other is what lies there
/// and isn't movo's, and like Free and Total it is null when movo can't see how large the disk is. A title on two disks counts on both. Lately came in the last 30 days.
/// </summary>
public sealed record StorageDisk(string Path, string? Name, string? Kind, DiskState State, long? Free, long? Total, long Movies, long Series, long Unnamed, long Downloads, long? Other, int Titles, long Lately, int LatelyTitles, IReadOnlyList<StorageFolder> Folders);

public sealed record StorageFolder(string Path, StorageUse Use, int Titles, long Size);

/// <summary>Resolution is null where the file's name doesn't say it. A series with two qualities counts in both, with its part.</summary>
public sealed record StorageQuality(int? Resolution, int Titles, long Size, int Movies, long MoviesSize);

/// <summary>Titles is one part of the list. Total and Size are the whole of it.</summary>
public sealed record StoragePage(IReadOnlyList<StorageTitle> Titles, int Total, long Size);

/// <summary>AddedAt is its newest file. Parts is empty for a title on one disk, as nearly all are.</summary>
public sealed record StorageTitle(TitleRef Title, long Size, int? Resolution, DateTimeOffset AddedAt, IReadOnlyList<StoragePart> Parts);

/// <summary>What of a title is on one disk. Path is a folder on it.</summary>
public sealed record StoragePart(string Path, long Size);
