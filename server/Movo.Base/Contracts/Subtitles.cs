namespace Movo.Contracts;

// ---------- Subtitles that movo finds by itself ----------

/// <summary>Off: nobody signed in yet. UsedUp: no more today, and movo goes on by itself. Refused: the key, the name or the password isn't accepted any more. Away: no answer.</summary>
public enum SubtitleService { Off, Fine, UsedUp, Refused, Away }

/// <summary>Code is what stands in the name of a file, such as hu. Name is English, such as Hungarian.</summary>
public sealed record SubtitleLanguage(string Code, string Name);

/// <summary>
/// The one thing every page asks first. Service is Off until somebody signs in: then there is only what comes with a film, and movo asks the service nothing. Home is what the household reads and Mine what the person who asks reads, their own choice or the home's.
/// Left and Most count today's, and are null while nobody signed in. GoesOnAt is when movo may take more, and is only set while Left is 0. The service says when that is,
/// and it doesn't have to be midnight. KeyRefused: while Refused, it is about the key. Boss is the owner's name. Credit has to stand, with its link, wherever subtitles are searched or picked.
/// </summary>
public sealed record SubtitlesView(
    SubtitleService Service, int? Left, int? Most, DateTimeOffset? GoesOnAt, DateTimeOffset? Since, string Boss,
    IReadOnlyList<SubtitleLanguage> Home, IReadOnlyList<SubtitleLanguage> Mine, SubtitleCredit? Credit)
{
    public bool KeyRefused { get; init; }
}

/// <summary>"Subtitles provided by" and then the name as a link.</summary>
public sealed record SubtitleCredit(string Text, string Name, string Url);

// ---------- One title ----------

/// <summary>
/// Inside: in the video file. Here: a file next to it. Wrong: here, and somebody said that it is still out of step. Looking: movo is at it now, see Step. NotNeeded: the film speaks this
/// language. NotSaved: found, but the folder is locked. NoneYet: there are no good ones, see NextAt. Waiting: movo looks for them by itself soon, see NextAt. UsedUp, Refused, Away: as for the
/// service. Off: movo has nowhere to look. Older: movo leaves this one alone and only looks when somebody asks. It was here before movo
/// looked for subtitles and nobody switched on that these get them too, or nobody who asked for it reads this language, or somebody took the subtitles away.
/// </summary>
public enum SubtitleState { Inside, Here, Wrong, Looking, NotNeeded, NotSaved, NoneYet, Waiting, UsedUp, Refused, Away, Off, Older }

public enum SubtitleStep { Asking, Comparing, Saving }

/// <summary>Service: movo found them. Film: they came with the download, or were there before. Hand: somebody chose them. File: somebody put in a file. Copy: a corrected copy of ones that aren't movo's own.</summary>
public enum SubtitleFrom { Service, Film, Hand, File, Copy }

/// <summary>Sure: made for exactly this copy, or compared with other subtitles in the film. Likely: made for another copy of the same length, so movo keeps looking for better ones.</summary>
public enum SubtitleFit { Sure, Likely }

/// <summary>The subtitles of one film or one episode in one language. Season and Episode are null for a film.</summary>
public sealed record SubtitlePiece(int? Season, int? Episode, SubtitleState State)
{
    /// <summary>While Looking: what movo is doing, and how many it found. Found is null until it knows.</summary>
    public SubtitleStep? Step { get; init; }
    public int? Found { get; init; }

    public SubtitleFrom? From { get; init; }
    public SubtitleFit? Fit { get; init; }
    /// <summary>By how many seconds movo or somebody here moved them. Less than 0 is earlier. Null when nobody did.</summary>
    public double? MovedBy { get; init; }
    public DateTimeOffset? At { get; init; }
    /// <summary>They also describe sounds, for people who don't hear well.</summary>
    public bool Sounds { get; init; }
    /// <summary>There is a file with only the foreign words and signs, too.</summary>
    public bool Foreign { get; init; }

    /// <summary>How often movo asked, when it asked last and when it asks again. PassedOver counts what there was and didn't fit.</summary>
    public int Tries { get; init; }
    public int PassedOver { get; init; }
    public DateTimeOffset? LastAt { get; init; }
    public DateTimeOffset? NextAt { get; init; }

    /// <summary>For Wrong: whether the person who asks said so. Who said it is only for people who run movo.</summary>
    public bool Mine { get; init; }
    public PersonRef? SaidBy { get; init; }
    /// <summary>The name of the file, without its folder. Only for people who run movo.</summary>
    public string? File { get; init; }
}

/// <summary>
/// Home: the household gets it. Mine: the person who asks reads it. Told: that person hears when they are here. Pieces has one for a film, and one for each episode that is here for a series.
/// </summary>
public sealed record TitleLanguage(SubtitleLanguage Language, bool Home, bool Mine, bool Told, IReadOnlyList<SubtitlePiece> Pieces);

/// <summary>
/// Here is false for a title that isn't in the library: then Gets says which subtitles would come with it if this person asks, and Languages is empty. A member doesn't see a language that is only
/// missing for somebody else.
/// </summary>
public sealed record TitleSubtitles(string TitleId, TitleKind Kind, bool Here, IReadOnlyList<TitleLanguage> Languages, IReadOnlyList<SubtitleLanguage> Gets);

/// <summary>Something that is said, At seconds into the film. Plain text, with a line break where there is one.</summary>
public sealed record SubtitleLine(double At, string Text);

/// <summary>One press on a language. Lines are a few from different places, for "Another line". They are empty when nothing is here, and when what is inside the film is pictures and not words.</summary>
public sealed record SubtitleDetail(TitleLanguage Language, SubtitlePiece Piece, IReadOnlyList<SubtitleLine> Lines);

/// <summary>Null for a film. For a series: some episodes of one season, or without Episodes everything in it that is missing.</summary>
public sealed record SubtitleLook(int? Season = null, IReadOnlyList<int>? Episodes = null);

public sealed record SubtitleTell(bool On);

/// <summary>What was changed. Undo is the line in the history, for people who run movo. Null for everybody else.</summary>
public sealed record SubtitleDone(string? Undo, SubtitlePiece Piece);

// ---------- Something is wrong ----------

public enum SubtitleWrong { Step, Letters, Other, Poor }

public sealed record SayWrong(SubtitleWrong What, int? Season = null, int? Episode = null);

/// <summary>Timing: open the page for it. Fixed: the letters are right now, Letters of them were wrong. Right: movo found no wrong letters. Replacing: movo looks for others now. Noted: it does as soon as it may ask again, and these stay until then.</summary>
public enum WrongOutcome { Timing, Fixed, Right, Replacing, Noted }

public sealed record WrongAnswered(WrongOutcome Outcome, int Letters, SubtitlePiece Piece);

/// <summary>A stretch of words, in seconds from the start of the film.</summary>
public sealed record WordSpan(double At, double Long);

/// <summary>
/// How the words lie next to other subtitles of this film that fit. Against is the language of those, or null when there are none: then nobody can count, the numbers are 0, and the words can only be moved by
/// hand. movo doesn't listen to the voices yet. Of Lines, Before begin together with the others now, and After would once they are moved by Move seconds. Less than 0 is earlier, and 0 means that
/// movo found nothing better. Stretch is 1 unless they were made for another speed. From and To are a stretch of the film to draw, Others what is said there and Words where these lie now.
/// Counts says how many would begin together for each tenth of a second from CountsFrom on.
/// </summary>
public sealed record TimingView(
    SubtitleLanguage? Against, int Lines, int Before, int After, double Move, double Stretch, double From, double To,
    IReadOnlyList<WordSpan> Others, IReadOnlyList<WordSpan> Words, double CountsFrom, IReadOnlyList<int> Counts);

/// <summary>Refused with "worse" when fewer lines would fit than before.</summary>
public sealed record SaveTiming(double Move, double Stretch = 1, int? Season = null, int? Episode = null);

// ---------- By hand ----------

public enum ReasonTone { Good, Know, Bad }

public sealed record SubtitleReason(ReasonTone Tone, string Text);

/// <summary>The best one first. Taken: it is the one that is here now.</summary>
public sealed record SubtitleOffer(string Id, string Title, bool Best, bool Taken, IReadOnlyList<SubtitleReason> Why);

/// <summary>NoneFits: these are the ones movo passed over. Id stays valid for an hour.</summary>
public sealed record SubtitleOffers(IReadOnlyList<SubtitleOffer> Offers, bool NoneFits, int Left, DateTimeOffset? GoesOnAt);

/// <summary>
/// What movo saw in a file of somebody's own, before anything is saved. With a Problem there is no Ticket: "kind" is no subtitle file, "length" is for something else, "letters" can't be read,
/// "large", "several" and "empty". Looks is the language it seems to be in. It is saved as {Stem}.{code}.srt.
/// </summary>
public sealed record SubtitleFile(string? Ticket, string Name, ProblemView? Problem, SubtitleLanguage? Looks, IReadOnlyList<TrialStep> Steps, IReadOnlyList<SubtitleLine> Lines, string? Stem);

public sealed record PutSubtitleFile(int? Season = null, int? Episode = null);

// ---------- What each person reads ----------

/// <summary>Same: they get what the home gets. All is what there is to choose from.</summary>
public sealed record MySubtitles(IReadOnlyList<string> Languages, bool Sounds, bool Same, IReadOnlyList<SubtitleLanguage> Home, IReadOnlyList<SubtitleLanguage> All);

public sealed record SaveMySubtitles(IReadOnlyList<string> Languages, bool Sounds);

// ---------- For whoever runs movo ----------

public sealed record SubtitleReader(PersonRef Person, IReadOnlyList<SubtitleLanguage> Languages, bool Sounds);

/// <summary>How far movo is with what was there before. Of is what it had to look for when it began.</summary>
public sealed record SubtitleSweep(int Done, int Of);

/// <summary>A library folder movo can read and not write to. InContainer and RunsAs are for the sentence that says how to put it right.</summary>
public sealed record LockedFolder(string Path, int Titles, bool InContainer, string RunsAs);

/// <summary>
/// Skip: nothing in a language the film speaks. Foreign: also a file for foreign words and signs. Sounds: ones that describe sounds, for the whole home. Old: titles from before, too, and OldCount how many of those
/// have none. Waiting is how many titles lack something and get it by themselves. Key is the one somebody put in, masked. KeyFixed: it was given when movo was started, so nobody is asked for one.
/// </summary>
public sealed record SubtitleSettings(
    SubtitleService Service, string? User, int Used, int Most, DateTimeOffset? GoesOnAt, DateTimeOffset? Since,
    IReadOnlyList<string> Home, bool Skip, bool Foreign, bool Sounds, bool Old, IReadOnlyList<SubtitleLanguage> All, IReadOnlyList<SubtitleReader> Readers,
    int Waiting, int OldCount, SubtitleSweep? Sweep, IReadOnlyList<LockedFolder> Locked, SubtitleChange? Last, SubtitleCredit Credit)
{
    public string? Key { get; init; }
    public bool KeyFixed { get; init; }
    public bool KeyRefused { get; init; }
}

/// <summary>Null stays as it is.</summary>
public sealed record SaveSubtitleSettings(IReadOnlyList<string>? Home = null, bool? Skip = null, bool? Foreign = null, bool? Sounds = null, bool? Old = null);

/// <summary>Key is null for somebody who signs in again with the key movo has.</summary>
public sealed record SubtitleSignIn(string User, string Password, string? Key = null);

/// <summary>Nothing is kept until somebody switches it on with the Ticket, which stays valid for an hour. Most is how many a day this account gets.</summary>
public sealed record SubtitleTrial(Trial Trial, string? Ticket, int? Most);

/// <summary>Old: titles from before get them too. Null leaves it as it is, for somebody who only signs in again.</summary>
public sealed record SubtitleStart(string Ticket, bool? Old = null);

/// <summary>By is null when movo did it. CanUndo is false once it was taken back, after 30 days, and when the film is gone.</summary>
public sealed record SubtitleChange(string Id, DateTimeOffset At, TitleRef Title, int? Season, int? Episode, SubtitleLanguage Language, string Text, PersonRef? By, bool Undone, bool CanUndo);

public sealed record SubtitleHistory(IReadOnlyList<SubtitleChange> Changes, int Total);

public enum SubtitleNeedKind { SignIn, Folder, OutOfStep, Key }

/// <summary>What stands under Needs you. Titles is how many wait for it. The rest is there where it belongs: Path for Folder, and what it is about for OutOfStep.</summary>
public sealed record SubtitleNeed(string Id, SubtitleNeedKind Kind, int Titles, string? Path, TitleRef? Title, int? Season, int? Episode, SubtitleLanguage? Language, PersonRef? By);

/// <summary>What a title in the library lacks, in a language the person who asks reads, or for people who run movo in one somebody here reads. Episodes is 0 for a film.</summary>
public sealed record SubtitleLack(SubtitleLanguage Language, int Episodes);
