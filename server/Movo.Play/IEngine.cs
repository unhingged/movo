using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// What is in a video. Length in seconds. Facts are short and for people: "4K", "HDR10", "Dolby Atmos". Sound and Subtitles are languages as English names, each once, also of the
/// subtitles that lie beside the file. Height is of the picture.
/// </summary>
public sealed record VideoLook(double Length, int Height, IReadOnlyList<string> Facts, IReadOnlyList<string> Sound, IReadOnlyList<string> Subtitles, IReadOnlyList<PlayChapter> Chapters)
{
    /// <summary>The same as in <see cref="Playing.Sounds"/>, with the same ids, so a remembered language can be chosen before it begins.</summary>
    public IReadOnlyList<PlaySound> Sounds { get; init; } = [];
    /// <summary>For the page of a title, before anything plays.</summary>
    public PlayTracks? Tracks { get; init; }
}

/// <summary>What somebody wants to see of a file. Sound and Burn are ids the engine gave before. Most is in kbit a second, and null is no limit.</summary>
public sealed record Wish(double From, string? Sound = null, int? Most = null, string? Burn = null, PlayEven Even = PlayEven.Off);

/// <summary>Url begins with /api/play/s/ and holds the token.</summary>
public sealed record Playing(
    PlayHow How, IReadOnlyList<string> Why, string Url, bool Hls, double From, double Length, IReadOnlyList<string> Facts,
    IReadOnlyList<PlaySound> Sounds, IReadOnlyList<PlaySubtitle> Subtitles, IReadOnlyList<PlayChapter> Chapters)
{
    /// <summary>What the file itself needs, in kbit a second.</summary>
    public int Rate { get; init; }
    /// <summary>Null as long as they aren't made.</summary>
    public PlayStrip? Strip { get; init; }
    /// <summary>Another sound needs another address.</summary>
    public bool OneSound { get; init; }
    /// <summary>How even the sound is now. Null when it can't be for this film or this screen.</summary>
    public PlayEven? Even { get; init; }
}

/// <summary>How many films may be converted at the same time. The engine reads it whenever somebody starts or changes something, and what runs already goes on.</summary>
public sealed class Limits
{
    public const int Most = 8;
    volatile int own = First(Environment.ProcessorCount), chosen = -1;

    public int AtOnce => chosen < 0 ? own : chosen;

    /// <summary>What movo thinks is good here, as long as nobody chose. The engine says so when a graphics card works, because that does more than the processor.</summary>
    public int Own { get => own; set => own = Math.Clamp(value, 0, Most); }

    internal int? Chosen { set => chosen = value is { } n ? Math.Clamp(n, 0, Most) : -1; }

    /// <summary>One film in HD keeps about four cores busy. A small computer still gets one, and nobody gets more than four without asking.</summary>
    public static int First(int cores) => Math.Clamp(cores / 4, 1, 4);
}

/// <summary>
/// Looks into files and sends them (<c>Engine/</c>). It knows nothing about titles, places or who may see what: whoever calls it has looked at that. Every path given to it
/// comes from movo's library. It is a singleton, registered with <c>services.AddEngine(settings)</c>.
/// </summary>
public interface IEngine
{
    /// <summary>Null when it isn't a video movo can read. Remembers a file by its size and time, so the second time costs nothing.</summary>
    Task<VideoLook?> Look(string path, CancellationToken cancel = default);

    /// <summary>What it already knows, without touching the disk. For pages with many titles.</summary>
    VideoLook? Known(string path);

    /// <summary>How much work this file would be for this screen. Null when it can't be played at all. movo takes the copy with the least work, and the largest picture among those.</summary>
    Task<PlayHow?> Weigh(string path, PlayScreen screen, int? most, CancellationToken cancel = default);

    /// <summary>Somebody pressed Watch. Until this is thrown away, work nobody waits for doesn't read and doesn't count. <see cref="Start"/> does so by itself, this is for whoever looks into files before.</summary>
    IDisposable Opens();

    /// <summary>
    /// Begins. Id is new and only known to this person's screen. Throws a <see cref="Problem"/> with a sentence for people: "file" when it can't be read, "busy" when too much is being
    /// converted already, "ffmpeg" when the program is missing.
    /// </summary>
    Task<Playing> Start(string id, string path, PlayScreen screen, Wish wish, CancellationToken cancel = default);

    /// <summary>The whole new wish, not only what changed. The address may be another one afterwards. Throws "late" when it has ended.</summary>
    Task<Playing> Change(string id, Wish wish, CancellationToken cancel = default);

    /// <summary>
    /// What plays, told once more with everything that has come since: subtitles beside the file, and the small pictures. Nothing begins again, and the address stays. Null when it has ended.
    /// </summary>
    Task<Playing?> Again(string id, double from, CancellationToken cancel = default);

    /// <summary>The small pictures of what plays are there now. With its id.</summary>
    event Action<string>? Drawn;

    /// <summary>Somebody still watches, or has paused. False when it has ended.</summary>
    bool Touch(string id);

    /// <summary>The address stops working at once, and what was made for it goes. Nothing happens when it has ended already.</summary>
    Task End(string id);

    /// <summary>How many pictures are being converted now.</summary>
    int Converting { get; }

    /// <summary>GET s/{token}/... below /api/play, for people who aren't signed in.</summary>
    void Endpoints(IEndpointRouteBuilder play);
}
