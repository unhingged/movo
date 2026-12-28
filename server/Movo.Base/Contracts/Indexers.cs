namespace Movo.Contracts;

// ---------- Quality ----------

/// <summary>What movo takes. Resolutions are the ones it accepts, the favourite first. Sizes are in GB: Best is what it aims for, Most is the limit. Ready ones come with movo and can't be changed.</summary>
public sealed record QualityView(
    string Id, string Name, string MovieText, string EpisodeText, bool Ready, IReadOnlyList<int> Resolutions, bool WantsHdr,
    double MovieBest, double MovieMost, double EpisodeBest, double EpisodeMost);

/// <summary>Movies and Series are quality ids. Original: a title made in another language may come in that language. Chosen: somebody has looked at this and said yes.</summary>
public sealed record QualitySettings(IReadOnlyList<QualityView> All, string Movies, string Series, IReadOnlyList<string> Languages, bool Original, IReadOnlyList<string> KnownLanguages, bool Chosen);

/// <summary>Accept and Drop are one language each. The list as a whole would take back what somebody else changed a moment ago.</summary>
public sealed record QualityChange(string? Movies, string? Series, IReadOnlyList<string>? Languages, bool? Original, string? Accept = null, string? Drop = null);

public sealed record QualityDraft(string Name, IReadOnlyList<int> Resolutions, bool WantsHdr, double MovieBest, double MovieMost, double EpisodeBest, double EpisodeMost);

public sealed record ExampleTitle(string Id, string Name);

/// <summary>What movo would take, on made-up releases of the title with this id. Titles are the others it can be tried on.</summary>
public sealed record QualityExample(string TitleName, IReadOnlyList<OfferView> Offers, string TitleId = "", IReadOnlyList<ExampleTitle>? Titles = null);

// ---------- Sites ----------

public enum SiteHow { Newznab, Torznab, Feed, BuiltIn, File }

/// <summary>How a site lets movo in.</summary>
public enum SiteWay { Nothing, Key, Login, Cookie }

public enum SiteAccess { Open, Free, Members }

/// <summary>What a site asks for before somebody stops sharing: a ratio, or a number of days, whichever comes first.</summary>
public sealed record ShareRule(double? Ratio, double? Days);

public enum FieldKind { Text, Secret, Switch, Choice, Note }

public sealed record FieldChoice(string Id, string Label);

/// <summary>
/// What a site of the public list asks for besides name, password, key and cookie. Start: what it holds until somebody changes it, "true" or "false" for a
/// switch, the id of a choice, and null for a note. Main: needed to sign in. The others have a good start value and sit behind "More for this site". Text: what a note says.
/// </summary>
public sealed record SiteField(string Id, string Label, FieldKind Kind, string? Start, IReadOnlyList<FieldChoice>? Choices, bool Main, string? Text = null);

/// <summary>
/// A site movo can be connected to. NotReady says what movo can't do there yet. Checks: it wants to see a real browser. Lasts: how long a cookie from
/// there usually works, such as "30 days". Alike: how many other sites in the list run the same program.
/// Fields: what else it asks for, null when nothing. Addresses: all it has, the usual one first, null when there is only one.
/// NameOnly: movo knows nothing but the name, so it has no address, isn't counted, and is only for somebody who types it.
/// </summary>
public sealed record SiteView(
    string Id, string Name, string Text, string Address, SiteHow How, SiteWay Way, SiteAccess Access, Protocol Protocol, bool Movies, bool Series,
    string? Language, bool AsksCode, ShareRule? Rule, string? NotReady, bool Checks = false, string? Lasts = null, int Alike = 0,
    IReadOnlyList<SiteField>? Fields = null, IReadOnlyList<string>? Addresses = null, bool NameOnly = false);

/// <summary>Whoever makes the list, for the credit on the screens.</summary>
public sealed record SiteListFrom(string Name, string Address);

/// <summary>The public list of sites, unless it is turned off. Report has {site} in it. At is null as long as it was never read. Problem: why the last try didn't work, a whole sentence or two, null when it did.</summary>
public sealed record SiteListView(DateTimeOffset? At, string? Version, string? Write, string? Report, string? Offer, SiteListFrom? From = null, string? Problem = null);

/// <summary>Every site movo knows. List is null when no list is set up, and then only the sites that come with movo are here. Programs: what many sites run and movo can read, so that an address is enough.</summary>
public sealed record SitesView(IReadOnlyList<SiteView> Sites, SiteListView? List, IReadOnlyList<string>? Programs = null);

/// <summary>Mended: names of the indexers that can be read again with the new list.</summary>
public sealed record ListRefreshed(IReadOnlyList<string> Mended);

/// <summary>A site file somebody chose: what it says, and the site it describes.</summary>
public sealed record SiteFile(string Text);

/// <summary>An address of a site somebody has an account at. Program: what runs there, when the site doesn't let movo look.</summary>
public sealed record SiteLook(string Address, string? Program = null);

/// <summary>What runs there. File is the site file movo made of it, to add it with. A site with a key has none, and one of the list comes with its own id.</summary>
public sealed record SiteLooked(SiteView Site, string? File, string Runs);

/// <summary>What a site file says, or why movo doesn't use it.</summary>
public sealed record SiteFileRead(SiteView? Site, string? Problem);

// ---------- Indexers: the sites this movo uses ----------

public enum TroubleKind { Key, Cookie, SignIn, Code, Locked, Moved, Page, Limit, Down }

/// <summary>
/// What is wrong and what to do. Note is short, for a line in the list. Act is what the button for it says, or null when nobody has to do anything.
/// Until is when movo asks again by itself. MovedTo is the new address, when the site has one. Repair: the list of sites may have mended it.
/// </summary>
public sealed record IndexerTrouble(TroubleKind Kind, string Title, string Text, string Note, string? Act, DateTimeOffset? Until, string? MovedTo, bool Repair = false);

public enum ProxyKind { Http, Socks5 }

/// <summary>A server between movo and one site. Its password never comes back.</summary>
public sealed record ProxyView(ProxyKind Kind, string Address, string? User);

/// <summary>Kind null: no proxy any more. A password that is left out keeps the saved one.</summary>
public sealed record ProxyDraft(ProxyKind? Kind, string? Address, string? User, string? Password);

public enum AskWhen { First, Normal, Last }

public enum ShareHow { Site, Longer, Own }

/// <summary>Cap is what movo allows itself per day, SiteCap what the site allows. SignedInAs is a name there, never a secret. Helper is the address of the helper program that opens the site. Fields are the values of its fields, without the secret ones.</summary>
public sealed record IndexerView(
    string Id, string Name, SiteView Site, string Address, bool On, IndexerTrouble? Trouble, int? Milliseconds, int AskedToday, int? Cap, int? SiteCap,
    bool Movies, bool Series, AskWhen When, int LeastSeeds, ShareHow Share, ShareRule Goal, IReadOnlyList<int> SkippedCategories, int EveryMinutes,
    string? SignedInAs, bool ByCookie, DateTimeOffset? SecretAt, DateTimeOffset AddedAt, IReadOnlyList<string> OtherAddresses, bool Slow, string? Helper, ProxyView? Proxy, IReadOnlyDictionary<string, string>? Fields = null);

public sealed record IndexerDay(DateOnly Day, int Asked, int Found, int Taken);

/// <summary>One indexer's page. Days are the last seven, today last. Copy is the last cleaned copy of its search page, for nCore.</summary>
public sealed record IndexerPage(IndexerView Indexer, IReadOnlyList<IndexerDay> Days, PageCopyView? Copy = null);

/// <summary>
/// Adds a site, or signs in again at one that is there. Site is the id of a known site, or "newznab", "torznab", "feed" or "file".
/// What is left out of a secret keeps the saved one. movo tests first, and saves only what works. Agent: the browser the cookie was copied from.
/// Helper: the address of a program that opens the site in a real browser. Unlock: the person can sign in there again, so movo may try again too.
/// Fields: field id to value. One that is left out keeps the saved value, or its start.
/// </summary>
public sealed record IndexerDraft(
    string? Site, string? Name, string? Address, string? File, string? Key, string? User, string? Password, string? Code, string? Cookie, bool AnyWay,
    string? Agent = null, string? Helper = null, bool Unlock = false, IReadOnlyDictionary<string, string>? Fields = null);

/// <summary>Ask: the site wants something more there, such as a code.</summary>
public enum StepState { Wait, Run, Ok, Bad, Ask }

public sealed record TestStep(string Title, string? Text, StepState State);

/// <summary>What the button under a failure does. Address: test again with Value. Cookie: sign in with a cookie. Unlock: try the password again. AnyWay: add it although it doesn't answer now. Account: the site has no key, so sign in there.</summary>
public enum FixKind { Address, Cookie, Unlock, AnyWay, Account }

public sealed record TestFix(FixKind Kind, string Label, string? Value = null);

/// <summary>Title has no full stop. Field is the field to look at, or null when it isn't about one.</summary>
public sealed record TestFailure(string Code, string Title, string Text, string? Field, TestFix? Fix);

/// <summary>
/// Indexer is there when it worked. AsksCode: the site wants the six digits. Only Problem says whether the name and password are right. With the header
/// Accept: application/x-ndjson the answer comes line by line, one of these each time a step begins or ends, and the last one is the result.
/// </summary>
public sealed record TestResult(IReadOnlyList<TestStep> Steps, IndexerView? Indexer, TestFailure? Problem, bool AsksCode);

/// <summary>Only what changes. In Own a number that is missing stays as it is. Skip and Use are one category each: the list as a whole would take back what somebody else changed a moment ago.</summary>
public sealed record IndexerChange(
    string? Name, bool? On, bool? Movies, bool? Series, AskWhen? When, int? LeastSeeds, ShareHow? Share, ShareRule? Own, int? Cap, bool? NoCap,
    IReadOnlyList<int>? SkippedCategories, int? EveryMinutes, int? Skip = null, int? Use = null);

/// <summary>A cleaned copy of a site's search page, kept on this server.</summary>
public sealed record PageCopyView(string Path, int Results, int Removed, DateTimeOffset At);

// ---------- Trying a search ----------

/// <summary>TitleId may also be free-1 to free-3, the films Internet Archive has. Give an indexer to try only that one. Offers: what an earlier try found, to judge it for another quality without asking anybody again.</summary>
public sealed record TrySearch(string TitleId, string? QualityId, int? Season, string? IndexerId, IReadOnlyList<OfferView>? Offers = null);

/// <summary>Problem is null when it answered.</summary>
public sealed record AskedSite(string Id, string Name, int Results, int Milliseconds, string? Problem);

/// <summary>A site that stayed out of a search, and why, such as "the key was refused".</summary>
public sealed record QuietSite(string Name, string Why);

/// <summary>Seasons: what the series has, empty for a movie.</summary>
public sealed record TryResult(string TitleName, IReadOnlyList<int> Seasons, string QualityId, IReadOnlyList<OfferView> Offers, IReadOnlyList<AskedSite> Asked, IReadOnlyList<QuietSite> NotAsked);
