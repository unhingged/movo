using System.Text.Json.Serialization;
namespace Movo.Contracts;

public enum StandingKind { None, OnTheWay, Part, Here }

/// <summary>Where a title stands for the household. SeasonsHere and SeasonsMissing are for a series that is only partly here: seasons with every episode that is out, and seasons with none.</summary>
public sealed record Standing(StandingKind Kind, string? RequestId, RequestState? State, int SeasonsHere, int SeasonsMissing)
{
    /// <summary>How far its request is, so a card says the same as the request's own page. The words of Stuck are only for people who run movo.</summary>
    public double Percent { get; init; }
    public Stuck? Stuck { get; init; }
    public DateTimeOffset? HoldUntil { get; init; }
    public bool Paused { get; init; }
}

/// <summary>White: its name in white is at /api/art/{id}/lettering?white=1. Colours: it keeps its own, whatever they are, because in white nobody could read it well.</summary>
public enum LetteringInk { White, Colours }

/// <summary>Id is "m-603" for a movie and "s-1399" for a series. The poster is at /api/art/{id}/poster, the wide picture at /api/art/{id}/backdrop, and with ?size=large as large as there is.</summary>
public sealed record TitleCard(string Id, TitleKind Kind, string Name, int? Year, string Overview, double? Rating, IReadOnlyList<string> Genres, Standing Standing)
{
    /// <summary>Whether there is a poster at all. When there isn't, don't ask for it: movo draws its own cover.</summary>
    public bool HasPoster { get; init; }
    public bool HasBackdrop { get; init; }

    /// <summary>Only on the titles that lead Discover, and on the best rated that somebody hasn't seen: its name in the film's own lettering, at /api/art/{id}/lettering. It comes in movo's own language, English, when there is one.</summary>
    public bool HasLettering { get; init; }

    /// <summary>Whether its lettering is shown in white. Missing while movo hasn't looked at it, and from an older one: then whoever shows it decides, as before.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public LetteringInk? Ink { get; init; }

    /// <summary>How long the movie is, or how many seasons the series has. Only on the titles that lead Discover, on the best rated that somebody hasn't seen, and in a search on what is in the library.</summary>
    public int? Minutes { get; init; }
    public int? Seasons { get; init; }

    /// <summary>The day a movie comes out that isn't out yet. Null for everything else.</summary>
    public DateOnly? Comes { get; init; }

    /// <summary>There is a short piece of it, at /api/art/glimpse/{id}, with sound unless the film has none. One that an older movo made has none until movo has made it again. When there isn't, don't ask for it: the picture stays. Every list says it.</summary>
    [Newer] public bool Glimpse { get; init; }

    /// <summary>Only in Discover: one line of news about it, ready to be shown, such as "Here since yesterday". Null when movo knows none for sure.</summary>
    [Newer] public string? News { get; init; }

    /// <summary>Only in Discover, on the titles that lead it and on what is new in the library: the same as on its page. Missing when movo knows none.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public AgeRating? Age { get; init; }

    /// <summary>
    /// Only on the best rated that somebody hasn't seen: "Won 4 Oscars", as on its page. movo asks for it when somebody opens the page of a title, and only in a home with a key at OMDb, so many
    /// don't have it.
    /// </summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Awards { get; init; }
}

// ---------- Discover ----------

/// <summary>All of a row is at /api/discover/rows/{key}, page after page.</summary>
public sealed record DiscoverRow(string Key, string Name, IReadOnlyList<TitleCard> Titles)
{
    /// <summary>There is more than these titles, so the row is worth opening. Popular titles that lead Discover, or stand in another row, count as more.</summary>
    [Newer] public bool More { get; init; }
}

/// <summary>OldSince is set when TMDB doesn't answer and this is what movo still knew.</summary>
public sealed record DiscoverView(IReadOnlyList<TitleCard> Lead, IReadOnlyList<DiscoverRow> Rows, DateTimeOffset? OldSince)
{
    /// <summary>All that is popular this week, for the page Search. In the rows of Discover no title stands twice, so there a part of it is missing.</summary>
    public IReadOnlyList<TitleCard> Popular { get; init; } = [];
}

public sealed record TitlePage(IReadOnlyList<TitleCard> Titles, int Page, int Pages, int Total, DateTimeOffset? OldSince);

public sealed record Choice(string Id, string Name);

/// <summary>What Discover can be narrowed down by. Region is the country the streaming services are for.</summary>
public sealed record DiscoverFilters(IReadOnlyList<string> Genres, IReadOnlyList<Choice> Languages, IReadOnlyList<Choice> Services, string Region);

/// <summary>Somebody who made or plays in titles. KnownFor is a short line such as "Dune, Her".</summary>
public sealed record MakerView(int Id, string Name, string KnownFor)
{
    /// <summary>In how many titles. Null when nobody can tell right now.</summary>
    public int? Titles { get; init; }
}

/// <summary>A title that was found because of the people in it.</summary>
public sealed record TitleWith(TitleCard Title, IReadOnlyList<string> Names);

public sealed record SearchView(IReadOnlyList<TitleCard> Titles, IReadOnlyList<MakerView> People, int Page, int Pages, DateTimeOffset? OldSince)
{
    /// <summary>Titles with the people who were found. All of them when somebody typed one whole name, which Exactly then gives. Otherwise what they are known for.</summary>
    public IReadOnlyList<TitleWith> With { get; init; } = [];
    public string? Exactly { get; init; }

    /// <summary>The words as they were typed found nothing, and these are the results for this name. Asking with exact=true takes the words as they are.</summary>
    public string? Instead { get; init; }
    /// <summary>The words found something, and yet this name may have been meant.</summary>
    public string? Meant { get; init; }
    /// <summary>What the first title is called elsewhere, when that is why it was found.</summary>
    public string? Called { get; init; }
    /// <summary>When nothing was found: the titles that come nearest.</summary>
    public IReadOnlyList<TitleCard> Near { get; init; } = [];
    /// <summary>The season somebody typed after the name of a series.</summary>
    public int? Season { get; init; }
    /// <summary>How many titles and people there are. Null while there are more pages, because then nobody can tell.</summary>
    public int? Total { get; init; }
    /// <summary>How many of them only=library would give.</summary>
    public int Here { get; init; }
}

/// <summary>A title movo has heard of, for the browser to find while somebody types. The card has no overview. Names is its own name, when that is another one.</summary>
public sealed record KnownTitle(TitleCard Title, int Votes, IReadOnlyList<string> Names);

public sealed record MakerTitles(int Id, string Name, IReadOnlyList<TitleCard> Titles)
{
    /// <summary>The picture is at /api/art/person/{id}. Without one, don't ask for it: the app draws two letters.</summary>
    [Newer] public bool HasPicture { get; init; }
    /// <summary>"Actor, Director". Null when nobody says it.</summary>
    [Newer] public string? Does { get; init; }
    /// <summary>What they are in each title, by its id: "Paul Atreides", "Director". A title where nobody says it isn't in here.</summary>
    [Newer] public IReadOnlyDictionary<string, string> Parts { get; init; } = new Dictionary<string, string>();
    /// <summary>Who they are, in English, as everything movo shows. Only words, with an empty line between two paragraphs. It can be long, and it is missing when nobody has written anything.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Biography { get; init; }
}

// ---------- The page of a title ----------

/// <summary>As is the part they play or what they do, ready to be shown: "Paul Atreides", "Director", and "Creator, Charles" for somebody who does both.</summary>
public sealed record Credit(int Id, string Name, string? As)
{
    /// <summary>The picture is at /api/art/person/{id}. Without one, don't ask for it.</summary>
    [Newer] public bool HasPicture { get; init; }
}

/// <summary>The cast in its order, and the crew: everybody once, with all they did.</summary>
public sealed record Everybody(IReadOnlyList<Credit> Cast, IReadOnlyList<Credit> Crew);

/// <summary>Missing: the season is here and this one isn't. None: nothing of its season is here.</summary>
public enum EpisodeMark { Here, OnTheWay, Soon, Missing, None }

/// <summary>Marks has one entry for each episode, in order.</summary>
public sealed record SeasonView(int Number, int Episodes, DateOnly? Airs, IReadOnlyList<EpisodeMark> Marks);

/// <summary>Its picture is at /api/art/{titleId}/{season}/{number}, when Picture is true.</summary>
public sealed record EpisodeView(int Season, int Number, string Name, DateOnly? Airs, int? Minutes, bool Picture, EpisodeMark Mark)
{
    /// <summary>What happens in it, as the movie database says it. Null when it says nothing.</summary>
    [Newer] public string? Overview { get; init; }
}

/// <summary>
/// What the copy is like. Coming is true when it is still on its way. Resolution, Hdr and DolbyVision are for a sentence: from the file once movo has read it and until then from its name, and of
/// a series the best episode. Everything below is only from the files themselves, for the small signs on the page: null means that movo doesn't know it yet, and never "no". Of a series it is
/// what all episodes that are here have in common. Of several copies of one film it is enough when one of them has it.
/// </summary>
public sealed record CopyView(bool Coming, int? Resolution, bool Hdr, bool DolbyVision, string? Source, IReadOnlyList<string> Sound, IReadOnlyList<string> Subtitles, long Size)
{
    /// <summary>4320, 2160, 1440, 1080, 720, 576, 480 or less, in the way people name it: 3840 by 1600 is 2160. Of a series the smallest.</summary>
    [Newer] public int? AllResolution { get; init; }
    /// <summary>Also true for Dolby Vision.</summary>
    [Newer] public bool? AllHdr { get; init; }
    [Newer] public bool? AllDolbyVision { get; init; }
    [Newer] public bool? Atmos { get; init; }
    /// <summary>The most that a sound track has: 6 for 5.1, 8 for 7.1, and 0 without any sound. Of a series the fewest.</summary>
    [Newer] public int? Channels { get; init; }
    /// <summary>Subtitles of the whole film for the hard of hearing, inside or beside the file.</summary>
    [Newer] public bool? Sdh { get; init; }
    /// <summary>A sound track that says what is to be seen.</summary>
    [Newer] public bool? AudioDescription { get; init; }
    /// <summary>movo can show subtitles for the whole film, from inside the file or from beside it. Those only for the foreign words don't count.</summary>
    [Newer] public bool? HasSubtitles { get; init; }
}

/// <summary>Set is the file's place in the library, to say that it is another title: PUT /api/library/unsure/{set}.</summary>
public sealed record TitleFile(string Path, long Size, string Set, IReadOnlyList<EpisodeRef> Episodes, ReleaseFacts Facts);

/// <summary>Files is null for somebody who doesn't run movo. Owners are the names of the people who decide.</summary>
public sealed record TitleView(
    string Id, TitleKind Kind, string Name, string OriginalName, string Overview, int? Year, int? LastYear, DateOnly? Released, bool Running, int? Minutes, double? Rating,
    IReadOnlyList<string> Genres, string Language, IReadOnlyList<Credit> By, IReadOnlyList<Credit> Cast, string? Trailer, IReadOnlyList<SeasonView> Seasons, EpisodeView? Next,
    Standing Standing, RequestView? Request, CopyView? Copy, IReadOnlyList<TitleFile>? Files, DateTimeOffset? AddedAt, DateTimeOffset? GoneAt, IReadOnlyList<string> Owners, bool HasPoster, DateTimeOffset? OldSince)
{
    /// <summary>What deleting it would free, for people who run movo. Nothing while the download app shares its files. Null when nobody can tell.</summary>
    public long? Frees { get; init; }

    /// <summary>The wide picture is at /api/art/{id}/backdrop, and its name in its own lettering at /api/art/{id}/lettering, as for the titles that lead Discover.</summary>
    public bool HasBackdrop { get; init; }
    public bool HasLettering { get; init; }
    /// <summary>The same as on its card.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public LetteringInk? Ink { get; init; }

    /// <summary>The same as on its card.</summary>
    [Newer] public bool Glimpse { get; init; }

    /// <summary>IMDb, Rotten Tomatoes and Metacritic, in this order, and only those movo knows. TMDB's own stands in when IMDb has none. What comes later is announced as "titles".</summary>
    public IReadOnlyList<Score> Scores { get; init; } = [];
    /// <summary>Lines that have to stand on the page while it shows these scores. Their sources ask for them, word for word.</summary>
    public IReadOnlyList<string> ScoreCredits { get; init; } = [];
    /// <summary>"Won 4 Oscars". Only OMDb says it, so only a home with a key there has it.</summary>
    public string? Awards { get; init; }
    /// <summary>Up to three, the best one first: in the language of the browser, in English, in the title's own.</summary>
    public IReadOnlyList<TrailerView> Trailers { get; init; } = [];
    /// <summary>The same trailers, and then up to eight in all: teasers, clips and what was filmed beside it, in a language this browser asks for, in English or in the title's own.</summary>
    [Newer] public IReadOnlyList<VideoView> Videos { get; init; } = [];
    /// <summary>How many more wide pictures there are, without any words on them, at most four. They are at /api/art/{id}/scene/1 and so on.</summary>
    [Newer] public int Scenes { get; init; }
    public string? Tagline { get; init; }
    public TitleStatus? Status { get; init; }
    public AgeRating? Age { get; init; }
    /// <summary>What could upset somebody, ready to be shown: "Violence", "Strong language". In the words of the movie database, and empty when it says nothing, which is often.</summary>
    [Newer] public IReadOnlyList<string> Warnings { get; init; } = [];
    /// <summary>All similar titles are at /api/titles/{id}/alike, page after page. Only an older movo doesn't have that address.</summary>
    [Newer] public bool Alike { get; init; }
    /// <summary>Where it was made, in English, and who made it. Networks are the channels and services a series was made for.</summary>
    public IReadOnlyList<string> Countries { get; init; } = [];
    public IReadOnlyList<string> Studios { get; init; } = [];
    public IReadOnlyList<string> Networks { get; init; } = [];
    /// <summary>The collection a film belongs to. Its films are at /api/titles/{id}/collection.</summary>
    public CollectionPart? Collection { get; init; }
    public StreamingView? Streaming { get; init; }

    /// <summary>The row "Cast and crew": who directed or created it first, then the cast, each person once. All of them are at /api/titles/{id}/people.</summary>
    [Newer] public IReadOnlyList<Credit> People { get; init; } = [];
    /// <summary>How many people that address has. Null while movo only knows the names from before it asked for more. It then asks again by itself and says "titles".</summary>
    [Newer] public int? Everybody { get; init; }
}

/// <summary>Link is null while Jellyfin doesn't have the title, or while it doesn't answer.</summary>
public sealed record PlayView(bool Connected, string? Link)
{
    public bool Answers { get; init; } = true;
}

/// <summary>Where the person who asks is in a series: the episode that is next for them, how much of it they have seen in percent, and which ones they have seen. Link opens that episode in Jellyfin.</summary>
public sealed record WatchView(EpisodeRef Next, int Percent, IReadOnlyList<EpisodeRef> Seen, string? Link);
