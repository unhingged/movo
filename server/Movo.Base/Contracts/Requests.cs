using System.Text.Json.Serialization;


namespace Movo.Contracts;

public enum RequestState { Asked, Approved, Searching, Nothing, Found, Downloading, Importing, Ready, Declined }

public enum StuckCode { Nothing, Stalled, Client, Space, Check, Sites }

/// <summary>Unfinished: the download can't begin, because the folder for unfinished files has no room. That isn't the library, so other things help. Missing: no download app is connected at all.</summary>
public sealed record Stuck(StuckCode Code, string Text, bool Unfinished = false, bool Missing = false);

public sealed record RequestStep(DateTimeOffset At, string Text);

public sealed record RequestView(
    string Id, string TitleId, TitleKind Kind, string TitleName, int? Year, IReadOnlyList<PersonRef> By, DateTimeOffset AskedAt,
    RequestState State, double Percent, int? MinutesLeft, Stuck? Stuck, DateTimeOffset? HoldUntil, bool Paused,
    IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, string? QualityId, IReadOnlyList<string> Languages,
    OfferView? Release, string? DeclinedBecause, IReadOnlyList<RequestStep> Steps)
{
    /// <summary>It is complete, and movo copies it into the library.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public CopyingView? Copy { get; init; }
}

/// <summary>A quality one request can ask for. Text is one line about it, such as "1080p or 4K, about 6 to 20 GB a movie".</summary>
public sealed record QualityChoice(string Id, string Name, string Text);

/// <summary>Default is what counts when nobody chose one for this title: the quality of its folder, or the one the settings choose. Languages are the ones the household uses, as English names.</summary>
public sealed record QualityChoices(IReadOnlyList<QualityChoice> All, string Default, IReadOnlyList<string> Languages)
{
    /// <summary>The folder Default comes from. Null when it comes from the settings.</summary>
    public string? Folder { get; init; }

    public static readonly QualityChoices Usual = new(
        [new("small", "Small files", "1080p, about 2 to 5 GB a movie"), new("tv", "Good on a TV", "1080p or 4K, about 6 to 20 GB a movie"), new("best", "Best there is", "4K with HDR, up to 80 GB a movie")], "tv", ["English", "Hungarian"]);
}

// ---------- Asking ----------

/// <summary>Empty Seasons and Episodes on a series means all of it that isn't here yet. Quality only counts from somebody who runs movo.</summary>
public sealed record AskFor(string TitleId, IReadOnlyList<int>? Seasons, IReadOnlyList<EpisodeRef>? Episodes, string? QualityId);

/// <summary>Asked: somebody has to say yes. Started: no yes was needed. Joined: somebody else had asked already. Added: more of what this person had asked for. Already: nothing changed.</summary>
public enum AskOutcome { Asked, Started, Joined, Added, Already }

public sealed record AskAnswer(string RequestId, AskOutcome Outcome);

/// <summary>Count is null when there is no limit. FreesAt says when the next one comes back, once none is left.</summary>
public sealed record AsksLeft(int? Count, Limit? Limit, DateTimeOffset? FreesAt);

/// <summary>Here counts the episodes in the library, Out the ones that have aired. Missing are the numbers of those that are out and not here, when others of the season are.</summary>
public sealed record AskSeason(int Number, int Episodes, int Out, int Here, bool Asked, DateOnly? Airs, IReadOnlyList<int> Missing);

/// <summary>One episode to choose. Name is empty when nobody knows it yet.</summary>
public sealed record AskEpisode(int Number, string Name, bool Out, bool Here, DateOnly? Airs);

/// <summary>The unfinished request for a title, as everybody in the household may see it. Id is only there for the people it belongs to and for those who run movo.</summary>
public sealed record TitleRequest(
    string? Id, RequestState State, double Percent, int? MinutesLeft, Stuck? Stuck, DateTimeOffset? HoldUntil, bool Paused,
    IReadOnlyList<PersonRef> By, IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, bool Swap);

/// <summary>Everything a title page needs to offer asking. Boss is the owner's name. Comes is the day a title that isn't out yet arrives.</summary>
public sealed record TitleAsk(
    string TitleId, TitleKind Kind, string TitleName, int? Year, bool MayAsk, bool NeedsYes, string Boss, bool Here, DateOnly? Comes,
    TitleRequest? Request, bool Mine, bool MayWithdraw, bool WasDeclined, string? DeclinedBecause, AsksLeft Left, IReadOnlyList<AskSeason> Seasons,
    Forecast? Forecast, bool Looking, QualityChoices? Choices);

// ---------- Lists ----------

/// <summary>More seasons or episodes of a series that is on its way already. They wait for a yes of their own.</summary>
public sealed record RequestMore(IReadOnlyList<PersonRef> By, IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, DateTimeOffset At);

public sealed record RequestLine(
    string Id, string TitleId, TitleKind Kind, string TitleName, int? Year, IReadOnlyList<PersonRef> By, DateTimeOffset AskedAt,
    RequestState State, double Percent, int? MinutesLeft, Stuck? Stuck, DateTimeOffset? HoldUntil, bool Paused,
    IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, string? DeclinedBecause, bool Followed, RequestMore? More)
{
    /// <summary>It is complete, and movo copies it into the library.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public CopyingView? Copy { get; init; }
}

/// <summary>Count is all of them, Lines only the first ones.</summary>
public sealed record RequestGroup(IReadOnlyList<RequestLine> Lines, int Count);

public sealed record RequestLists(RequestGroup Waiting, RequestGroup Moving, RequestGroup Ready, RequestGroup Declined, AsksLeft Left, string Boss, string? Newest);

/// <summary>What changes every few seconds while something is on its way. Parts has the percentage of each download, by its id.</summary>
public sealed record RequestProgress(string Id, string TitleId, double Percent, int? MinutesLeft, IReadOnlyDictionary<string, double> Parts)
{
    /// <summary>It is complete, and movo copies it into the library.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public CopyingView? Copy { get; init; }
}

public sealed record RequestCounts(int Waiting);

/// <summary>Newest is the title whose poster lights the page: the last one asked for that is still open, or else the last one of all.</summary>
public sealed record OverviewView(RequestGroup Waiting, RequestGroup Moving, string? Newest);

/// <summary>What the overview says about requests and titles under "Needs you": what somebody said is wrong, and what movo can't get on with by itself.</summary>
public sealed record RequestNeeds(IReadOnlyList<WrongView> Wrong, IReadOnlyList<RequestLine> Stuck);

// ---------- One request ----------

public enum StartWhen { Now, Tonight, At }

/// <summary>What a request asks for. Seasons are whole ones, Episodes single ones of other seasons. No quality means the one from the settings, no languages means any the household uses, no folder means movo chooses.</summary>
public sealed record RequestWish(IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, string? QualityId, IReadOnlyList<string> Languages, StartWhen Start, DateTimeOffset? StartAt, string? FolderId);

/// <summary>What a wish would get. Offer is the best release and null when nothing fits. Size and Minutes count every download it takes. Short is how many episodes no release brings.</summary>
public sealed record Forecast(OfferView? Offer, int Downloads, long Size, int? Minutes, int Found, int Episodes, int Short);

public sealed record QualityEffect(string QualityId, Forecast Forecast);

/// <summary>Language is null for any the household uses.</summary>
public sealed record LanguageEffect(string? Language, Forecast Forecast);

/// <summary>Something to give up when nothing fits: another quality, any language, or both.</summary>
public sealed record RequestFix(string? QualityId, bool AnyLanguage, Forecast Forecast);

/// <summary>What the indexers had, and when. Again is when movo looks the next time by itself.</summary>
public sealed record RequestLook(bool Looking, DateTimeOffset? At, int Found, int Asked, int Answered, DateTimeOffset? Again, bool NoIndexer);

public enum QuestionKind { FirstSeason, SmallerFile, English, StillWanted }

/// <summary>A question with a ready answer. Yes is what a yes means, in words.</summary>
public sealed record QuestionChoice(QuestionKind Kind, string Text, string Yes);

/// <summary>Answer is null while the person hasn't answered.</summary>
public sealed record RequestTalk(string Id, PersonRef From, PersonRef To, string Text, string Yes, bool? Answer, DateTimeOffset At);

public sealed record FolderChoice(string Id, string Path);

/// <summary>One of the downloads that belong to a request. Several seasons can come as several.</summary>
public sealed record RequestPart(string Id, IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, RequestState State, double Percent, Stuck? Stuck, string? CheckId, long Size, OfferView? Release);

/// <summary>
/// The page of one request. Somebody who doesn't run movo gets no names of releases or indexers, no folders and no free space.
/// Speed is bytes a second, from earlier downloads, and null until there was one. Goes is the folder, Free the room in it.
/// Comes is the first day something of it is out, when nothing is yet. FileProblem says why the file somebody chose couldn't be used.
/// Old is the film from before movo that another copy would replace. Stays: there is one, and movo leaves it alone. Both says why two copies are here although somebody wanted one.
/// </summary>
public sealed record RequestPage(
    RequestView Request, bool Mine, bool MayChange, bool MayCancel, bool MayUndo, bool Followed, bool Swap, string Boss, string? Note, AsksLeft? AskerLeft, RequestMore? More,
    RequestWish Wish, RequestWish? Was, IReadOnlyList<AskSeason> Seasons, QualityChoices Choices, IReadOnlyList<FolderChoice> Folders,
    RequestLook Look, Forecast? Gets, Forecast? AsAsked, IReadOnlyList<QualityEffect> Qualities, IReadOnlyList<LanguageEffect> Languages, IReadOnlyList<RequestFix> Fixes,
    IReadOnlyList<OfferView> Offers, IReadOnlyList<RequestPart> Parts, IReadOnlyList<RequestTalk> Talk, IReadOnlyList<QuestionChoice> Questions,
    long? Speed, string? Goes, long? Free, DateOnly? Comes, string? FileProblem, bool QualityGone, OldFile? Old = null, bool Stays = false, string? Both = null);

/// <summary>One file on the disk, exactly as the page shows it. The page sends it back as it is, so movo can tell whether it is still the same.</summary>
public sealed record OldFile(string Path, long Size, DateTimeOffset ChangedAt);

/// <summary>Two copies are here. Delete is the older one, as the page showed it. Null keeps both.</summary>
public sealed record OldChoice(OldFile? Delete);

/// <summary>Whether the download app answers now, and how many downloads that waited for it went on.</summary>
public sealed record AppTest(bool Answers, int WentOn);

/// <summary>What is wanted of one season: these episodes, none of it when there are none, and all of it when it is null.</summary>
public sealed record SeasonPick(int Season, IReadOnlyList<int>? Episodes);

/// <summary>A change to a wish. What is null stays as it is; an empty text or list means the default again. Picks changes only the seasons it names, so that quick presses one after the other can't undo each other.</summary>
public sealed record RequestChange(IReadOnlyList<int>? Seasons, IReadOnlyList<EpisodeRef>? Episodes, string? QualityId, IReadOnlyList<string>? Languages, StartWhen? Start, DateTimeOffset? StartAt, string? FolderId, IReadOnlyList<SeasonPick>? Picks = null);

public sealed record DeclineRequest(string? Reason);

public sealed record NoteRequest(string Text);

public sealed record AskPerson(QuestionKind Kind);

public sealed record AnswerRequest(bool Yes);

/// <summary>Anyway is needed for a release movo refused. Old is the film from before movo that goes once this one is in its place. Without it that one stays.</summary>
public sealed record TakeRelease(string OfferId, bool Anyway, OldFile? Old = null);

/// <summary>Anyway: somebody has seen what looks odd about it.</summary>
public sealed record TakeLink(string Link, bool Anyway = false);

/// <summary>Doubt: nothing has happened yet, because movo isn't sure this is right. Its WhyNot says why.</summary>
public sealed record LinkAnswer(OfferView? Doubt);

public sealed record TakeFile(string Path);

/// <summary>A file in the finished folder that no request belongs to, and whether its name fits.</summary>
public sealed record LooseFileView(string Path, string Name, long Size, bool Fits);

// ---------- New episodes, and a copy with something wrong ----------

/// <summary>Get: movo fetches each new episode. Tell: this person hears when one is here. Next is the next one with a date.</summary>
public sealed record FollowView(string TitleId, bool Running, bool Get, bool Tell, bool MayGet, EpisodeRef? Next, string? NextName, DateOnly? NextAirs);

public sealed record FollowChange(bool? Get, bool? Tell);

public enum WrongKind { Language, Subtitles, Picture, Other }

public sealed record WrongView(string Id, string TitleId, string TitleName, WrongKind Kind, PersonRef By, DateTimeOffset At);

public sealed record ReportWrong(string TitleId, WrongKind Kind);

/// <summary>What the title-wrong place on a title page shows. Offers are other copies and only there for people who run movo.</summary>
public sealed record WrongPage(string TitleId, bool Here, bool Mine, string Boss, IReadOnlyList<WrongView> Reports, bool Busy, int? HaveResolution, long HaveSize);

/// <summary>Old is a film from before movo that another copy would replace. Stays: some of it was there before movo, and movo leaves it where it is, also when the new one is here.</summary>
public sealed record BetterCopies(string? HaveName, int? HaveResolution, long HaveSize, IReadOnlyList<string> HaveLanguages, IReadOnlyList<OfferView> Offers, bool Looking, int Found, long? Speed, string? Language, bool Stays = false, OldFile? Old = null);

/// <summary>OfferId null: nothing fits now, so movo keeps looking. Season is for a series. Old goes once the new one is in its place.</summary>
public sealed record SwapCopy(string? OfferId, int? Season, WrongKind? Kind, OldFile? Old = null);
