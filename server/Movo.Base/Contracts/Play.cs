using System.Text.Json.Serialization;

namespace Movo.Contracts;

// Watching in movo itself. Seconds are numbers with a fraction, such as 3842.5.

// ---------- What a screen can do ----------

public enum ScreenKind { Browser, Iphone, Ipad, Android, AppleTv, AndroidTv }

/// <summary>Codec is h264, hevc, av1, vp9, mpeg2, mpeg4 or vc1. Bits is how many a colour may have: 8, 10 or 12.</summary>
public sealed record ScreenVideo(string Codec, int Bits, int Height);

/// <summary>Codec is aac, ac3, eac3, dts, trueHd, flac, opus, mp3 or pcm.</summary>
public sealed record ScreenSound(string Codec, int Channels);

/// <summary>
/// What a screen says it can play. Containers: mp4, mov, mkv, webm, ts, hls. Hdr: hdr10, hdr10Plus, dolbyVision, hlg. Most is the largest picture and sound it wants, in
/// kbit a second, and null is no limit.
/// </summary>
public sealed record PlayScreen(ScreenKind Kind, IReadOnlyList<string> Containers, IReadOnlyList<ScreenVideo> Video, IReadOnlyList<string> Hdr, IReadOnlyList<ScreenSound> Sound, int? Most = null)
{
    /// <summary>It has no HDR, but makes a normal picture of it by itself, as long as picture and sound come in one list. Then movo needn't convert the film.</summary>
    [Newer] public bool Calms { get; init; }
    /// <summary>It knows <see cref="PlayStart.Even"/>, and finds every sound three times in the list. Without this movo neither offers even sound nor remembers it here.</summary>
    [Newer] public bool Evens { get; init; }
}

// ---------- Playing ----------

/// <summary>From is where to begin, and null is where this person stopped. FileId is one of <see cref="PlayTitle.Files"/>, and null lets movo choose. Most goes before the one of the screen, and 0 is no limit.</summary>
public sealed record PlayAsk(string TitleId, PlayScreen Screen, int? Season = null, int? Episode = null, string? FileId = null, double? From = null, string? Sound = null, int? Most = null);

/// <summary>
/// Another sound, other subtitles, a smaller picture, another place, or subtitles that are pictures in the picture (Burn). What is null stays as it is. Most 0 is no limit, and an empty
/// Subtitle or Burn is none. movo remembers the languages of Sound and Subtitle for this person and this title.
/// </summary>
public sealed record PlayChange(string? Sound = null, int? Most = null, double? From = null, string? Burn = null, string? Subtitle = null)
{
    /// <summary>How even the sound is. movo remembers it for this person on this device, for every film. An older movo doesn't know it and changes nothing.</summary>
    [Newer] public PlayEven? Even { get; init; }
}

/// <summary>Voices come forward, and loud scenes and music go down: not at all, a little or a lot. Little still sounds like a film, and Lot is for the night.</summary>
public enum PlayEven { Off, Little, Lot }

/// <summary>AsIs is the file itself. Repack only puts it into parts, and Convert makes another picture of it, which is work for the server.</summary>
public enum PlayHow { AsIs, Repack, Convert }

/// <summary>Language is an English name, such as Hungarian. Null when the file doesn't say.</summary>
public sealed record PlaySound(string Id, string? Language, string Name, string Codec, int Channels, bool On);

/// <summary>Forced: only the foreign words. Sounds: they describe sounds. Picture: they are pictures, so Url is null and they only come burnt in. Url is WebVTT.</summary>
public sealed record PlaySubtitle(string Id, string? Language, string Name, bool Forced, bool Sounds, bool Picture, string? Url)
{
    /// <summary>They came after this film was started: movo found them just now, or somebody put them there.</summary>
    public bool Fresh { get; init; }
}

/// <summary>
/// Small pictures of the film, for looking for a place. Sheets are at Url/0.jpg, Url/1.jpg and so on, below the same address as the film. Picture n shows the film at n * Every seconds. It is
/// Wide by High points large and lies on sheet n / (Across * Down), row by row from the upper left. The last sheet has as many rows as it needs. Count is how many pictures there are.
/// Every picture is 16:9, and a film with another shape is cut at its edges.
/// </summary>
public sealed record PlayStrip(string Url, double Every, int Wide, int High, int Across, int Down, int Count);

/// <summary>Missing: movo can look for them when somebody asks. Looking: it does. None: it looked, and nothing fits this copy yet. Waits: it can't look right now, and does so by itself as soon as it can.</summary>
public enum FindState { Missing, Looking, None, Waits }

/// <summary>
/// Subtitles in a language that this film doesn't have. Reads: the person who asks reads it, so it is offered at once. The others stand behind "Another language". Why is a sentence for None and
/// Waits. To look for them: POST /subtitles/titles/{titleId}/{language code}/look with the season and the episode.
/// </summary>
public sealed record PlayFind(SubtitleLanguage Language, bool Reads, FindState State, string? Why);

public sealed record PlayChapter(double At, string Name);

public sealed record PlaySpan(double From, double To);

/// <summary>The episode that comes after, and only when it is here. Its picture is at /api/art/{titleId}/{season}/{episode}, when HasStill is true.</summary>
public sealed record PlayNext(int Season, int Episode, string? Name, double? Length, bool HasStill);

/// <summary>
/// Url needs no sign-in: it holds a secret that is good for this one time. Why says in plain words what movo does with the file. Facts are short, such as "4K" and "Dolby Atmos".
/// From is where it begins, in the time of the whole film.
/// </summary>
public sealed record PlayStart(
    string Id, PlayHow How, IReadOnlyList<string> Why, string Url, bool Hls, double From, double Length, string TitleId, string Name, int? Season, int? Episode, string? EpisodeName,
    IReadOnlyList<string> Facts, IReadOnlyList<PlaySound> Sounds, IReadOnlyList<PlaySubtitle> Subtitles, IReadOnlyList<PlayChapter> Chapters, PlayNext? Next)
{
    /// <summary>The subtitles to begin with: what this person chose before, otherwise those that are only for foreign words. Null is none.</summary>
    public string? Subtitle { get; init; }
    /// <summary>What the file itself needs, in kbit a second, also while movo makes a smaller picture of it. So 4000 are 1.8 GB an hour.</summary>
    public int Rate { get; init; }
    /// <summary>From its chapters, when they say so.</summary>
    public PlaySpan? Intro { get; init; }
    public double? Credits { get; init; }
    /// <summary>The episode that comes after and isn't here.</summary>
    public EpisodeRef? Waits { get; init; }
    /// <summary>Null as long as they aren't made. movo tells the live topic "play/now" when they are there, and GET /play/{id} says it all again.</summary>
    public PlayStrip? Strip { get; init; }
    /// <summary>Only the chosen sound is in what movo sends. Another one comes from another address, and the old one ends at once, as with another picture. Only said when it is so.</summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] public bool OneSound { get; init; }
    /// <summary>
    /// How even the sound is now. Not said by an older movo, for a screen that doesn't know it, and for a film where it can't be, so then there is nothing to choose. Another one is asked for with
    /// PUT /play/{id}. When the address stays, the player only changes its sound: the list holds all <see cref="Sounds"/> as they are, then all of them a little even, then all of them a lot, each
    /// time in the same order.
    /// </summary>
    [Newer, JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public PlayEven? Even { get; init; }
    /// <summary>Those this person reads come first. Null when movo doesn't look for subtitles, or when this person may not ask.</summary>
    public IReadOnlyList<PlayFind>? Finds { get; init; }
}

/// <summary>Said about every ten seconds, and when somebody pauses, jumps or stops.</summary>
public sealed record PlayPlace(double At, bool Playing);

/// <summary>A place from a device that couldn't reach movo at that time. It only counts when nothing newer is known.</summary>
public sealed record PlayLate(double At, double Length, DateTimeOffset When, int? Season = null, int? Episode = null);

/// <summary>For whoever runs movo: how much is going on. Never who, and never what.</summary>
public sealed record PlayBusy(int Watching, int Converting);

/// <summary>AtOnce is how many films may be converted at the same time, 0 to 8. With 0 only what a screen can play as it is, or in another wrapper, is played.</summary>
public sealed record PlaySettings(int AtOnce);

/// <summary>The two strongest colours of a poster, at /api/play/light/{titleId}: hue (0 to 360) and strength of each. They light the page of a title. For apps, which can't look into a picture.</summary>
public sealed record PosterLight(int H1, double C1, int H2, double C2);

// ---------- Where somebody is ----------

/// <summary>A film or an episode to go on with. At is 0 for an episode that comes next. Length is null while movo hasn't looked into its file yet.</summary>
public sealed record CarryOn(string TitleId, string Name, TitleKind Kind, int? Season, int? Episode, string? EpisodeName, double At, double? Length, DateTimeOffset WatchedAt)
{
    public bool HasStill { get; init; }
}

/// <summary>
/// How far the person who asks is in a title, for the covers of a library. Watched: everything of it that is here. Part goes from 0 to 1: how much of a film, and for a series how far they are in
/// the season they are in. Null when there is nothing to go on with, or when movo doesn't know how long the film is.
/// </summary>
public sealed record TitleSeen(string TitleId, bool Watched, double? Part);

/// <summary>Here is whether movo has it. At is null when there is no place to go on from.</summary>
public sealed record PlayEpisode(int Season, int Episode, bool Here, double? At, double? Length, bool Watched);

/// <summary>One of several copies of the same film.</summary>
public sealed record PlayCopy(string Id, long Size, IReadOnlyList<string> Facts);

/// <summary>
/// Where the person who asks is in a title. For a series At, Length and Next are about the episode they would watch now: Next is that one, and At is where they stopped in it.
/// Waits is the one that would come next and isn't here.
/// </summary>
public sealed record PlayTitle(
    string TitleId, double? At, double? Length, bool Watched, IReadOnlyList<string> Facts, IReadOnlyList<string> Sound, IReadOnlyList<string> Subtitles, PlayNext? Next, IReadOnlyList<PlayEpisode> Episodes)
{
    public EpisodeRef? Waits { get; init; }
    /// <summary>Only when there is more than one.</summary>
    public IReadOnlyList<PlayCopy> Files { get; init; } = [];
    /// <summary>All there is to hear and to read, one by one, of the same file as Facts, Sound and Subtitles. Null while movo hasn't read it.</summary>
    [Newer] public PlayTracks? Tracks { get; init; }
}

/// <summary>In the order of the file. Subtitles that lie beside it come first.</summary>
public sealed record PlayTracks(IReadOnlyList<TrackSound> Sounds, IReadOnlyList<TrackWords> Subtitles);

/// <summary>Name is the sentence of the player: "English, Dolby Digital Plus 5.1". Describes: it says what is to be seen. Comment: somebody talks about the film.</summary>
public sealed record TrackSound(string? Language, string Name, int Channels, bool Atmos, bool Describes, bool Comment);

/// <summary>Sounds: they describe sounds, for people who don't hear them. Forced: only the foreign words.</summary>
public sealed record TrackWords(string? Language, string Name, bool Sounds, bool Forced);

/// <summary>Without an episode it is the whole season, and without a season everything.</summary>
public sealed record WatchedForm(bool On, int? Season = null, int? Episode = null);

// ---------- Signing in with a code ----------

/// <summary>Name is what the device is called, such as "Living room".</summary>
public sealed record PairForm(ScreenKind Kind, string Name);

/// <summary>Ticket is a secret that only the device keeps, to ask how it stands. Code is what it shows.</summary>
public sealed record PairStart(string Ticket, string Code, DateTimeOffset Until);

public enum PairState { Waiting, Yes, Late }

/// <summary>Token is there once, with Yes. The device sends it as "Authorization: Bearer" from then on.</summary>
public sealed record PairView(PairState State, string? Token);

/// <summary>Who would be let in, to look at before somebody says yes.</summary>
public sealed record PairAsk(string Name, ScreenKind Kind);
