using Movo.Contracts;

namespace Movo;

// What one part of movo may ask of another. The part named in the heading implements it.

// ---------- Catalogue: what exists in the world, and what is in the library ----------

public sealed record TitleInfo(string Id, TitleKind Kind, string Name, string OriginalName, int? Year, IReadOnlyList<string> OtherNames, IReadOnlyList<SeasonInfo> Seasons, string OriginalLanguage, string? ImdbId, int? TvdbId, int? Minutes, DateOnly? Released)
{
    /// <summary>English names, as TMDB gives them: Family, Animation, Documentary. Downloads makes its tags from them.</summary>
    public IReadOnlyList<string> Genres { get; init; } = [];

    /// <summary>What it is about. A letter that asks for approval says it.</summary>
    public string Overview { get; init; } = "";

    /// <summary>A series that goes on. Also when nobody knows yet when the next episode comes.</summary>
    public bool Running { get; init; }
}

public sealed record SeasonInfo(int Number, int Episodes, DateOnly? Airs);

public sealed record EpisodeInfo(int Season, int Number, string Name, DateOnly? Airs, bool Picture = false, int? Minutes = null);

public interface ICatalogue
{
    /// <summary>Throws a <see cref="Problem"/> when there is no such title, or when the catalogue can't be reached and movo doesn't have it yet.</summary>
    Task<TitleInfo> Title(string titleId, CancellationToken cancel = default);

    /// <summary>The titles a file or release name could mean, the likeliest first.</summary>
    Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel = default);

    Task<IReadOnlyList<EpisodeInfo>> Episodes(string titleId, int season, CancellationToken cancel = default);

    /// <summary>The seasons of many series, as far as movo has them already. Nobody outside is asked, and a series that isn't known yet isn't in it.</summary>
    async Task<IReadOnlyDictionary<string, IReadOnlyList<SeasonInfo>>> Seasons(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default)
    {
        var all = new Dictionary<string, IReadOnlyList<SeasonInfo>>();
        foreach (var id in titleIds.Distinct())
            try { all[id] = (await Title(id, cancel)).Seasons; }
            catch (Exception e) when (e is Problem or HttpRequestException) { }
        return all;
    }

    /// <summary>The same as <see cref="Episodes(string, int, CancellationToken)"/> for many seasons, with one look into movo's own tables. A season that can't be had, or not in time, isn't in it.</summary>
    async Task<IReadOnlyDictionary<SeasonRef, IReadOnlyList<EpisodeInfo>>> Episodes(IReadOnlyCollection<SeasonRef> seasons, CancellationToken cancel = default)
    {
        var all = new Dictionary<SeasonRef, IReadOnlyList<EpisodeInfo>>();
        foreach (var s in seasons.Distinct())
            try { all[s] = await Episodes(s.TitleId, s.Season, cancel); }
            catch (Exception e) when (e is Problem or HttpRequestException or OperationCanceledException) { }
        return all;
    }

    /// <summary>
    /// What movo knows about many titles already, for a page that shows a whole library. The answer comes from movo's own tables and never from outside. A title that isn't
    /// in it is not known yet.
    /// </summary>
    async Task<IReadOnlyDictionary<string, TitleBrief>> Known(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default)
    {
        var known = new Dictionary<string, TitleBrief>();
        foreach (var id in titleIds.Distinct())
            try { known[id] = await Title(id, cancel) is var t ? new(t.Id, t.Kind, t.Name, t.Year, t.Genres) : null!; }
            catch (Exception e) when (e is Problem or HttpRequestException) { }
        return known;
    }

    /// <summary>What a list by name goes by: small letters without accents, and "The Quiet Harbor" under Q.</summary>
    string Order(string name) => name.ToLowerInvariant();

    /// <summary>What is in the library, the newest first, as the pages show it to this person. Without the titles somebody names. From movo's own tables, and never from outside.</summary>
    Task<IReadOnlyList<TitleCard>> Newest(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<TitleCard>>([]);

    /// <summary>The same, the best rated first, and what only a few people rated after that. Each says how long it is and whether there is a lettering, as far as movo knows.</summary>
    Task<IReadOnlyList<TitleCard>> Best(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<TitleCard>>([]);

    /// <summary>The file with the poster on this server's disk, for a letter. Null when there is none, or when it can't be fetched now.</summary>
    Task<string?> Poster(string titleId, CancellationToken cancel = default) => Task.FromResult<string?>(null);

    /// <summary>The same for ffmpeg, which opens more than a letter does: it can be the smaller one, an AVIF.</summary>
    Task<string?> Cover(string titleId, CancellationToken cancel = default) => Poster(titleId, cancel);
}

public readonly record struct SeasonRef(string TitleId, int Season);

/// <summary>Enough to name a title and to give it its tags. Genres are English, as in <see cref="TitleInfo.Genres"/>.</summary>
public sealed record TitleBrief(string Id, TitleKind Kind, string Name, int? Year, IReadOnlyList<string> Genres);

/// <summary>Sure goes from 0 to 1.</summary>
public sealed record TitleGuess(TitleInfo Title, double Sure);

/// <summary>Tag is null for the ordinary folder of its kind; otherwise only downloads with that tag go there.</summary>
public sealed record LibraryFolder(string Id, string Path, TitleKind Kind, string? QualityId, string? Tag)
{
    /// <summary>Whether it is sure what goes into a folder with this tag before there is a release. Only such a folder can have a quality of its own: with 4K, HDR or a language the release comes first.</summary>
    public static bool Sure(string? tag) => tag is null or "kids" or "animation" or "documentary";

    /// <summary>The disk with its films wasn't there when movo looked the last time. What answers at its place is another one.</summary>
    public bool Away { get; init; }
}

/// <summary>Path is the whole path as movo sees it.</summary>
public sealed record HeldFile(string Path, long Size, ReleaseFacts Facts, IReadOnlyList<EpisodeRef> Episodes);

public sealed record Holding(string TitleId, IReadOnlyList<HeldFile> Files)
{
    /// <summary>The largest file says what quality a title is. Of two that are as large, the first.</summary>
    public Outline Outline() => new(TitleId, [.. Files.Select(f => f.Path)], Files.MaxBy(f => f.Size)!.Facts);
}

/// <summary>A title of the library as far as its tags need it: where its files are, and the facts of the largest.</summary>
public sealed record Outline(string TitleId, IReadOnlyList<string> Paths, ReleaseFacts Facts);

/// <summary>One file as movo saw it the last time it looked. TitleId is null while nobody knows what it is. Lies is where it really is, when a link leads out of its folder.</summary>
public sealed record SizedFile(string? TitleId, string FolderId, string Path, long Size, DateTimeOffset ChangedAt, DateTimeOffset AddedAt, int? Resolution, string? Lies = null);

/// <summary>What a person saw of a title before they decided to delete it: how many files, and their size together in bytes.</summary>
public sealed record Shown(int Files, long Size);

public interface ILibrary
{
    Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default);
    Task<Holding?> Of(string titleId, CancellationToken cancel = default);

    /// <summary>The same for many titles, in one question. A title that isn't here isn't in it.</summary>
    async Task<IReadOnlyDictionary<string, Holding>> Of(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default)
    {
        var all = new Dictionary<string, Holding>();
        foreach (var id in titleIds.Distinct()) if (await Of(id, cancel) is { } held) all[id] = held;
        return all;
    }

    /// <summary>Files that were just put in a library folder. A file that took the place of an older one says which.</summary>
    Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default);

    /// <summary>Everything in the library. Downloads asks which titles a rule fits.</summary>
    Task<IReadOnlyList<Holding>> All(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<Holding>>([]);

    /// <summary>The same titles in the same order, for a page that needs the tags of every one. With thousands of titles it takes half as long as <see cref="All"/>.</summary>
    async Task<IReadOnlyList<Outline>> Outlines(CancellationToken cancel = default) => [.. (await All(cancel)).Where(h => h.Files.Count > 0).Select(h => h.Outline())];

    /// <summary>
    /// How large everything is, without a look at the disk: with thousands of titles that takes minutes on some of them. Without titleIds it is the whole library,
    /// also what has no title yet. What somebody left out isn't in it.
    /// </summary>
    async Task<IReadOnlyList<SizedFile>> Sizes(IReadOnlyCollection<string>? titleIds = null, CancellationToken cancel = default)
    {
        var folders = await Folders(cancel);
        return [.. from h in await All(cancel) where titleIds?.Contains(h.TitleId) != false from f in h.Files
            let at = File.Exists(f.Path) ? DateTimeOffset.FromUnixTimeMilliseconds(new DateTimeOffset(File.GetLastWriteTimeUtc(f.Path)).ToUnixTimeMilliseconds()) : default
            select new SizedFile(h.TitleId, folders.FirstOrDefault(x => f.Path.StartsWith(x.Path, StringComparison.Ordinal))?.Id ?? "", f.Path, f.Size, at, at, f.Facts.Resolution)];
    }

    /// <summary>Somebody saw that the disk isn't as the library remembers it. It looks again, soon.</summary>
    void LookAgain() { }

    /// <summary>
    /// Deletes a title from the disk for good: the files the library has for it, the subtitles beside them and the folders that are empty then. Never outside the
    /// library folders, never through a link, and never a file that isn't the one movo knows. What stays is named with its reason. The library knows at once.
    /// When the title isn't what the person saw any more, nothing is deleted and it throws a Problem with the code "changed".
    /// </summary>
    Task<Removal> Remove(string titleId, Shown shown, CancellationToken cancel = default) => throw new Problem("delete", "movo can't delete titles yet.");

    /// <summary>The bytes that deleting each of these titles would free now. A file the download app still shares has a second name on the disk, so deleting it frees nothing.</summary>
    Task<IReadOnlyDictionary<string, long>> Frees(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default) => Task.FromResult<IReadOnlyDictionary<string, long>>(new Dictionary<string, long>());

    /// <summary>While somebody holds a title, nothing of it is deleted. Hold it from before the first file is put in place until after Add, and dispose it then. Waits while it is being deleted.</summary>
    Task<IDisposable> Hold(string titleId, CancellationToken cancel = default) => Task.FromResult<IDisposable>(new MemoryStream());
}

/// <summary>The short pieces of films that movo makes for the top of Home on a TV. Only titles of the library have one.</summary>
public interface IGlimpses
{
    /// <summary>Whether this title has one now. No disk and no database is asked, because pages with hundreds of titles want to know.</summary>
    bool Has(string titleId);

    /// <summary>Somebody is looking at these. Those that have none come next, the first one first.</summary>
    void Miss(IReadOnlyCollection<string> titleIds);
}

/// <summary>
/// What movo found in a video when it read it. Resolution goes by the wider side, as in the player. Channels is the most that a sound track has. AudioDescription is null when movo read the file
/// before it looked for that. Sdh and Subtitles are about the whole film, and not only its foreign words.
/// </summary>
public sealed record FilmFacts(int Resolution, bool Hdr, bool DolbyVision, bool Atmos, int Channels, bool Sdh, bool? AudioDescription, bool Subtitles);

/// <summary>What movo has read in the videos of the library. It reads each of them once, when nobody watches.</summary>
public interface IFilms
{
    /// <summary>
    /// False when movo hasn't read this file yet, or when it has changed since. Found is null for a file that movo can't play. No disk and no database is asked, because this is for pages that
    /// somebody only looks at.
    /// </summary>
    bool Read(string path, long size, DateTimeOffset changedAt, out FilmFacts? found);
}

/// <summary>Whether somebody watches. For whoever moves large files on the disks the films are on: the one that is being watched comes first.</summary>
public interface IWatched
{
    /// <summary>Somebody watches, or is about to.</summary>
    bool Now { get; }

    /// <summary>A player waits for the next part of its film at this moment.</summary>
    bool Waits { get; }
}

// ---------- Indexers: finding a release and choosing one ----------

/// <summary>What is wanted. Empty Seasons and Episodes on a series means all of it. Empty Languages means the household's own choice.</summary>
public sealed record Wanted(TitleInfo Title, IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, string? QualityId, IReadOnlyList<string> Languages);

/// <summary>Offers are the best first, and those that don't fit last. Asked 0 means there is no indexer for this kind of title.</summary>
public sealed record Found(IReadOnlyList<OfferView> Offers, int Asked, int Answered);

/// <summary>What the download app gets: a file, or a magnet link. The sharing rule is what the site asks for.</summary>
public sealed record Grab(Protocol Protocol, string Name, byte[]? File, string? Magnet, Sharing? Sharing);

public sealed record Sharing(double? Ratio, TimeSpan? Time);

public interface IReleases
{
    ReleaseFacts Read(string name);
    Task<Found> Search(Wanted wanted, CancellationToken cancel = default);

    /// <summary>The same offers judged by another quality or other languages, without asking the indexers again.</summary>
    IReadOnlyList<OfferView> Judge(IReadOnlyList<OfferView> offers, Wanted wanted);

    Task<Grab> Fetch(string offerId, CancellationToken cancel = default);

    /// <summary>A link somebody pasted: a page or file of a site movo knows, a .torrent or .nzb address, or a magnet link.</summary>
    Task<OfferView> FromLink(string link, Wanted wanted, CancellationToken cancel = default);

    /// <summary>The qualities one request can ask for, the one the settings choose for this kind, and the household's languages.</summary>
    Task<QualityChoices> Choices(TitleKind kind, CancellationToken cancel = default) => Task.FromResult(QualityChoices.Usual);
}

// ---------- Downloads: the download apps, the folders, and what happens to a finished file ----------

/// <summary>FolderId is a library folder somebody chose for this request. Null when movo chooses.</summary>
public sealed record Order(string RequestId, TitleInfo Title, IReadOnlyList<int> Seasons, IReadOnlyList<EpisodeRef> Episodes, string? FolderId = null)
{
    /// <summary>The film from before movo that goes once this one is in its place. Only there when somebody who runs movo looked at that very file and said so.</summary>
    public OldFilm? Old { get; init; }
}

/// <summary>A film that was in the library before movo, as it lay on the disk when somebody saw it. Stamp is how Downloads knows it again, By the name of whoever wants it gone.</summary>
public sealed record OldFilm(string Path, long Size, DateTimeOffset ChangedAt, string Stamp, string By = "");

/// <summary>Free is null when nobody can tell.</summary>
public sealed record Room(string Folder, long? Free, bool Enough);

/// <summary>A film or a folder of episodes in the finished folder that no request belongs to.</summary>
public sealed record LooseFile(string Path, long Size);

public interface IDownloads
{
    /// <summary>Hands the release over and gives back the download's id. Throws a <see cref="Problem"/> "client" or "space" when it can't. What happens next arrives as events.</summary>
    Task<string> Start(Grab grab, Order order, CancellationToken cancel = default);

    /// <summary>A file that is already on the disk goes through the same checks and into the library.</summary>
    Task<string> Use(string path, Order order, CancellationToken cancel = default);

    /// <summary>The id Start or Use gave, or would have given, for this request and this release name or path. Null when nothing was handed over. Requests asks after a crash, so nothing starts twice.</summary>
    Task<string?> Find(string requestId, string name, CancellationToken cancel = default) => throw new NotSupportedException();

    Task Pause(string downloadId, CancellationToken cancel = default);
    Task Resume(string downloadId, CancellationToken cancel = default);
    Task Remove(string downloadId, CancellationToken cancel = default);
    Task<Room> RoomFor(TitleKind kind, long size, CancellationToken cancel = default);

    /// <summary>
    /// The library folder a title goes into, as far as that is sure before there is a release: the one somebody chose for it, one for kids, animation or documentaries, or the
    /// ordinary one of its kind. Its QualityId is only there when the folder has a quality of its own that counts.
    /// </summary>
    Task<LibraryFolder?> FolderOf(TitleInfo title, string? chosen, CancellationToken cancel = default) => Task.FromResult<LibraryFolder?>(null);

    /// <summary>What lies in the finished folder and belongs to no request, for "Use a file you have".</summary>
    Task<IReadOnlyList<LooseFile>> Loose(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LooseFile>>([]);

    /// <summary>Which of these library files movo filed itself, and nobody changed since. Only they go when a newer copy comes. One that was there before movo stays beside it.</summary>
    Task<IReadOnlyList<string>> Ours(IReadOnlyCollection<string> paths, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<string>>([.. paths]);

    /// <summary>The one file of this movie that was there before movo, as it lies on the disk now. Null when movo would leave it alone: there are several, it is reached through a link, it belongs to another title too, or a download app uses it right there.</summary>
    Task<OldFilm?> FromBefore(string titleId, CancellationToken cancel = default) => Task.FromResult<OldFilm?>(null);

    /// <summary>Two copies are here, and somebody looked at both and wants the older one gone. The same checks as when a new one arrives. Throws a <see cref="Problem"/> with the reason when it stays.</summary>
    Task LetGo(string downloadId, OldFilm film, CancellationToken cancel = default) => throw new NotSupportedException();

    /// <summary>How far movo is with copying the files of this download into the library. Null when it copies nothing of it right now. Asks no disk and no database.</summary>
    CopyingView? Copying(string downloadId) => null;

    /// <summary>Whether everything is paused, from the small menu next to the clock.</summary>
    Task<bool> AllPaused(CancellationToken cancel = default) => Task.FromResult(false);

    /// <summary>Pauses every download, and those that start later, until it is called with false. What somebody paused on its own stays paused then.</summary>
    Task PauseAll(bool on, CancellationToken cancel = default) => throw new Problem("downloads", "movo can't pause everything at once yet.");
}

// ---------- Downloads, too: Jellyfin, where people watch ----------

public sealed record JellyfinPerson(string Id, string Name);

public interface IPlayer
{
    /// <summary>Whether a Jellyfin is connected.</summary>
    Task<bool> Connected(CancellationToken cancel = default);

    /// <summary>Asks Jellyfin whether this name and password are right. Null when they aren't.</summary>
    Task<JellyfinPerson?> SignIn(string name, string password, CancellationToken cancel = default);

    Task<IReadOnlyList<JellyfinPerson>> People(CancellationToken cancel = default);

    /// <summary>The address that opens this title in Jellyfin, or null when Jellyfin doesn't have it yet.</summary>
    Task<string?> LinkTo(string titleId, CancellationToken cancel = default);

    /// <summary>Whether it answered the last time movo asked. A title page that got no link says why.</summary>
    bool Answers => true;

    /// <summary>Where one person is in a series. Null before they began it, after its last episode, and when Jellyfin doesn't say.</summary>
    Task<WatchView?> PlaceIn(string titleId, string jellyfinId, CancellationToken cancel = default) => Task.FromResult<WatchView?>(null);

    /// <summary>Something about these videos changed, or these are gone, so Jellyfin looks at them again. What it doesn't hear now it hears later.</summary>
    Task Changed(IReadOnlyList<string> here, IReadOnlyList<string> gone, CancellationToken cancel = default) => Task.CompletedTask;
}

// ---------- Every part: how it is doing, for the health page ----------

/// <summary>Register as many as you like. Look has to be quick: say what you already know, and check slow things in a <see cref="Loop"/>.</summary>
public interface IHealth
{
    Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default);

    /// <summary>Asks the slow things again now, because somebody pressed Check again on the health page. Look then says what came out. It has 20 seconds.</summary>
    Task Check(CancellationToken cancel = default) => Task.CompletedTask;
}

// ---------- Requests ----------

public interface IRequests
{
    /// <summary>The unfinished requests for these titles, by title.</summary>
    Task<IReadOnlyDictionary<string, RequestView>> Open(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default);

    /// <summary>
    /// Somebody pressed Approve or Decline in a message on their phone. The same as on the page, with the same rules. About comes from the note that the button stands in (<see cref="Note.About"/>).
    /// Throws a <see cref="Problem"/> when they may not, when it is decided already, or "changed" when the request asks for something else by now, so nobody says yes to more than they saw.
    /// </summary>
    Task Decide(string requestId, string personId, bool approve, string about, CancellationToken cancel = default) => throw new Problem("requests", "Open movo to answer this one.");

    /// <summary>How many titles these people may still ask for now, by person. Whoever has no limit isn't in it. The list of people shows it.</summary>
    Task<IReadOnlyDictionary<string, int>> Left(IReadOnlyCollection<string> personIds, CancellationToken cancel = default) => Task.FromResult<IReadOnlyDictionary<string, int>>(new Dictionary<string, int>());

    /// <summary>Who asked for these titles, by title, also when they are here for long. Subtitles gets what these people read.</summary>
    Task<IReadOnlyDictionary<string, IReadOnlyList<string>>> Askers(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default) => Task.FromResult<IReadOnlyDictionary<string, IReadOnlyList<string>>>(new Dictionary<string, IReadOnlyList<string>>());

    /// <summary>Adds a line to what happened on the last request for this title. Runs is for people who run movo, Plain for everybody. Nothing happens when nobody asked for it.</summary>
    Task Log(string titleId, string runs, string plain, CancellationToken cancel = default) => Task.CompletedTask;
}

// ---------- Subtitles ----------

public interface ISubtitles
{
    /// <summary>
    /// What belongs behind "… is ready to watch" for each of these people: ", with Hungarian subtitles" or ". Hungarian subtitles come later". Whoever there is nothing to say to isn't in
    /// it. Null while movo is still at it: ask again in a few seconds. With now it always says something, and whoever hears "come later" gets a message when they come.
    /// </summary>
    Task<IReadOnlyDictionary<string, string>?> Behind(string titleId, IReadOnlyCollection<string> personIds, bool now, CancellationToken cancel = default);

    /// <summary>What titles in the library lack, by title, as this person may know it. Empty when movo doesn't look for subtitles.</summary>
    Task<IReadOnlyDictionary<string, SubtitleLack>> Lacking(Caller who, CancellationToken cancel = default);

    /// <summary>
    /// The languages of subtitles that this film or episode lacks and that somebody can have movo look for while they watch, the ones they read first. Null when movo doesn't look for
    /// subtitles, or when this person may not ask.
    /// </summary>
    Task<IReadOnlyList<PlayFind>?> Finds(string titleId, int? season, int? episode, Caller who, CancellationToken cancel = default);

    /// <summary>
    /// By the path of each video of a title: whether subtitles for all of it lie beside it that movo can show, and whether some of them also describe sounds. Those only for the foreign words
    /// don't count. What movo hasn't looked at yet isn't in it.
    /// No disk is asked.
    /// </summary>
    Task<IReadOnlyDictionary<string, (bool Any, bool Sounds)>> Beside(string titleId, CancellationToken cancel = default) =>
        Task.FromResult<IReadOnlyDictionary<string, (bool Any, bool Sounds)>>(new Dictionary<string, (bool Any, bool Sounds)>());
}

// ---------- People ----------

public interface IPeople
{
    Task<PersonView?> Get(string id, CancellationToken cancel = default);
    Task<IReadOnlyList<PersonView>> All(CancellationToken cancel = default);

    /// <summary>A link that chooses a new password for the owner, for whoever sits at the server and presses it in the small menu next to the clock. It starts with the address given.</summary>
    Task<string> OwnerLink(string at, CancellationToken cancel = default) => throw new Problem("owner", "movo can't make this link yet.");

    /// <summary>The same link together with its six digits, for `movo new-password owner`: the sign-in page takes them too. Both work once, for 30 minutes, and a new one ends the one before.</summary>
    Task<(string Link, string Code)> OwnerKey(string at, CancellationToken cancel = default) => throw new Problem("owner", "movo can't make this link yet.");
}

/// <summary>Who may act while movo belongs to nobody yet. Whatever makes somebody the owner asks here first: making the account, or putting a backup back.</summary>
public interface INewServer
{
    /// <summary>
    /// Passes on movo's own computer. From anywhere else it takes the code that movo shows in its own window. Throws a <see cref="Problem"/> "code" when
    /// that is missing or wrong, "wait" after too many tries, and "taken" as soon as somebody has an account.
    /// </summary>
    Task Check(HttpContext c, string? code, CancellationToken cancel = default);
}

// ---------- Notify: what people are told, on their screens, their devices and by email ----------

public enum NoteKind { Asked, Approved, Declined, Ready, Stuck, Check, Question, Answer, Problem, Joined, System }

/// <summary>To is a list of person ids. Each person chose which kinds reach them, and how. A note that is told again after a crash has the same Key, so it reaches nobody twice.
/// More is the sentence under it in a letter: "7 found, none fits. movo looks again every few hours.", 'Nóra wrote: "We have it on disc"', "Seasons 1 and 2".
/// Short is the line on a phone, where the title stands above it: "Declined: We have it on disc". Without it Notify makes one from the kind.
/// About belongs to the request and says which seasons and episodes the message names. A button in it hands it back to <see cref="IRequests.Decide"/>.</summary>
public sealed record Note(NoteKind Kind, IReadOnlyList<string> To, string Text, string? TitleId = null, string? RequestId = null, string? Link = null, string? Key = null, string? More = null, string? Short = null, string? About = null)
{
    /// <summary>
    /// This one says what is asked for now, so it takes the place of what these people were told about the same request since then: in movo, and on a phone. An email that is out can't be
    /// taken back, so after the first one at most one more goes.
    /// </summary>
    public DateTimeOffset? Since { get; init; }
}

public enum LetterKind { Invite, NewPassword, PasswordChanged }

/// <summary>Link is the whole address the button opens. EndsAt and Times say how long and how often it works. Code is six digits somebody can type instead, where they asked for a new password.</summary>
public sealed record Letter(LetterKind Kind, string Email, string Name, string Link, string? From = null, DateTimeOffset? EndsAt = null, int Times = 1, string? Code = null);

public interface INotify
{
    Task Tell(Note note, CancellationToken cancel = default);

    /// <summary>Whether email is set up and can be sent now.</summary>
    Task<bool> CanWrite(CancellationToken cancel = default);

    /// <summary>Whether email is set up, also when today's emails are used up. Somebody who forgot their password may ask then too: Write fails, and whoever runs movo sees that they need a link.</summary>
    Task<bool> Writes(CancellationToken cancel = default) => CanWrite(cancel);

    /// <summary>Somebody made a link for this person's new password and gives it to them, so nobody has to think of it any more.</summary>
    Task Helped(string personId, CancellationToken cancel = default) => Task.CompletedTask;

    /// <summary>Throws a <see cref="Problem"/> when the letter can't be sent.</summary>
    Task Write(Letter letter, CancellationToken cancel = default);
}

// ---------- Updates: a newer movo, and starting again ----------

public enum UpdateStep { Backup, Download, Start, Check }

/// <summary>News are the lines under "movo 0.2.0 is ready".</summary>
public sealed record NewerMovo(string Version, IReadOnlyList<string> News);

/// <summary>
/// ByButton is false in Docker, and when nothing would start the new version. Then Command is what to type, one command on each line, or null when there is none.
/// Step is set while an update runs. Failed is the version that didn't start, and Why the sentence for the page. Trouble says why the last look for a newer version didn't work.
/// </summary>
public sealed record UpdateState(NewerMovo? Newer, bool ByButton, string? Command, UpdateStep? Step, string? Failed, string? Why, DateTimeOffset? LookedAt, string? Trouble)
{
    /// <summary>False when this movo has no key to tell a real release from another one. Then it asks nobody, and the page leads to the versions on GitHub.</summary>
    public bool CanCheck { get; init; } = true;
}

public interface IUpdates
{
    Task<UpdateState> State(CancellationToken cancel = default);

    /// <summary>Asks now whether there is a newer version. Throws nothing when it can't: Trouble says why.</summary>
    Task<UpdateState> Look(CancellationToken cancel = default);

    /// <summary>Backs up, downloads, checks what came, and hands over. Comes back once it has begun. The steps are in State, with the live topic "settings".</summary>
    Task Start(CancellationToken cancel = default);

    /// <summary>False when nothing would start movo again.</summary>
    bool CanRestart { get; }

    /// <summary>Comes back first. Then movo is away for about ten seconds.</summary>
    Task Restart(CancellationToken cancel = default);
}

// ---------- Notify, too: backups ----------

public interface IBackups
{
    /// <summary>Makes one now, for the list on the Server page. Why is what the history says about it, such as "Before the update". Throws a <see cref="Problem"/> when it can't.</summary>
    Task Make(string why, CancellationToken cancel = default);

    /// <summary>
    /// People calls it each time the owner's password is set, and each time the owner signs in with it. Backups are locked with it from then on, so that
    /// they open on another computer too. The password itself is never kept, and this never throws.
    /// </summary>
    Task OwnerSaid(string personId, string password, CancellationToken cancel = default) => Task.CompletedTask;
}

/// <summary>What the disks of this computer are called and what they are. Downloads knows it, and whoever shows disks asks for it. Path is where the disk begins.</summary>
public interface IDisks
{
    IReadOnlyList<NamedDisk> Named();
}

/// <summary>Kind is "SSD", "hard disk" or "network disk". Null where the system doesn't say.</summary>
public sealed record NamedDisk(string Path, string? Name, string? Kind);

/// <summary>Looks into a video for how long it runs, without reading the film. Downloads knows how, and whoever compares a file with a title asks for it. Null when the file doesn't say.</summary>
public interface ILengths
{
    int? Minutes(string path);
}

/// <summary>What a video says about its languages, as English names. Speed is in pictures a second.</summary>
public sealed record VideoFacts(double? Minutes, double? Speed, IReadOnlyList<string> Sound, IReadOnlyList<VideoText> Subtitles);

/// <summary>Subtitles inside a video. Forced: only the foreign words. Sounds: they describe sounds. Words is false for pictures.</summary>
public sealed record VideoText(long Number, string? Language, bool Forced, bool Sounds, bool Words);

/// <summary>In seconds. Text is only there for the lines that were asked for.</summary>
public sealed record VideoLine(double At, double Long, string? Text);

/// <summary>Downloads knows how to look into a video, and Subtitles asks. Nothing here reads the whole film.</summary>
public interface ITracks
{
    /// <summary>Null when it is a kind of file movo can't look into.</summary>
    VideoFacts? Read(string path);

    /// <summary>When the lines of subtitles inside a video begin, with the text of a few of them from different places. Empty when the file has no list of them.</summary>
    IReadOnlyList<VideoLine> Lines(string path, long number, int texts);
}

/// <summary>Makes a picture smaller, in a way that nobody sees. Play has the program for it and knows when it is quiet here. The catalogue has the pictures, and says which.</summary>
public interface IPress
{
    /// <summary>
    /// From is a JPEG or PNG on this server's disk, so wide and so high. To ends in .avif, or in .webp for a picture one can see through. Most: a wider picture is made that wide. Works only while
    /// nobody watches and ffmpeg has nothing else to do, on one picture at a time, and stops at once when that changes. Doesn't throw when it doesn't work out.
    /// </summary>
    Task<Pressed> Press(string from, string to, int wide, int high, int most = int.MaxValue, CancellationToken cancel = default);

    /// <summary>Whether it could begin now. For whoever has to fetch a large picture first.</summary>
    Task<bool> Ready(CancellationToken cancel = default);

    /// <summary>Nobody watches, and nobody is about to. For whoever is in the middle of something that would have to begin anew.</summary>
    bool Quiet { get; }
}

/// <summary>Same: it doesn't get smaller, so it stays as it is. Broken: this one can't be read. Later: not now, and that goes for every picture.</summary>
public enum Pressed { Made, Same, Broken, Later }

public static class PictureSettings
{
    /// <summary>Pictures:Smaller. Off, movo only shows TMDB's own files: nothing is made smaller, and no picture of an episode sharper.</summary>
    public static bool SmallerPictures(this IConfiguration config) => config.GetValue("Pictures:Smaller", true);
}
