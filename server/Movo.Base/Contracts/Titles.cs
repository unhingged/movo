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

/// <summary>Id is "m-603" for a movie and "s-1399" for a series. The poster is at /api/art/{id}/poster, the wide picture at /api/art/{id}/backdrop.</summary>
public sealed record TitleCard(string Id, TitleKind Kind, string Name, int? Year, string Overview, double? Rating, IReadOnlyList<string> Genres, Standing Standing)
{
    /// <summary>Whether there is a poster at all. When there isn't, don't ask for it: movo draws its own cover.</summary>
    public bool HasPoster { get; init; }

    /// <summary>Only on the titles that lead Discover: how long the movie is, or how many seasons the series has.</summary>
    public int? Minutes { get; init; }
    public int? Seasons { get; init; }
}

// ---------- Discover ----------

public sealed record DiscoverRow(string Key, string Name, IReadOnlyList<TitleCard> Titles);

/// <summary>OldSince is set when TMDB doesn't answer and this is what movo still knew.</summary>
public sealed record DiscoverView(IReadOnlyList<TitleCard> Lead, IReadOnlyList<DiscoverRow> Rows, DateTimeOffset? OldSince);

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
}

public sealed record MakerTitles(int Id, string Name, IReadOnlyList<TitleCard> Titles);

// ---------- The page of a title ----------

public sealed record Credit(int Id, string Name, string? As);

/// <summary>Missing: the season is here and this one isn't. None: nothing of its season is here.</summary>
public enum EpisodeMark { Here, OnTheWay, Soon, Missing, None }

/// <summary>Marks has one entry for each episode, in order.</summary>
public sealed record SeasonView(int Number, int Episodes, DateOnly? Airs, IReadOnlyList<EpisodeMark> Marks);

/// <summary>Its picture is at /api/art/{titleId}/{season}/{number}, when Picture is true.</summary>
public sealed record EpisodeView(int Season, int Number, string Name, DateOnly? Airs, int? Minutes, bool Picture, EpisodeMark Mark);

/// <summary>What the copy is like, as far as the file names say. Coming is true when it is still on its way.</summary>
public sealed record CopyView(bool Coming, int? Resolution, bool Hdr, bool DolbyVision, string? Source, IReadOnlyList<string> Sound, IReadOnlyList<string> Subtitles, long Size);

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
}

/// <summary>Link is null while Jellyfin doesn't have the title, or while it doesn't answer.</summary>
public sealed record PlayView(bool Connected, string? Link)
{
    public bool Answers { get; init; } = true;
}
