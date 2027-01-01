using Movo;
using Movo.Contracts;
using Movo.Play;
using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Staging;

/// <summary>
/// Plays in the stage. The films on its disks are only headers, so everybody gets the same clip: four hours of one colour, made when the image was built. How long a film is comes from its
/// own header, and the sounds, subtitles and chapters are those of the prototype (demo/play.js). A smaller picture counts as converted. Subtitles in another language that movo finds while
/// somebody watches are the real ones beside the film. The small pictures count the seconds, so a wrong one is seen at once.
/// </summary>
public sealed partial class Film(TimeProvider clock) : IEngine
{
    const string Clip = "/var/stage/film.mp4", Small = "/var/stage/strip";

    /// <summary>Why the next start fails, "gone" or "busy". Only that one, so "Try again" works.</summary>
    public string? Wrong { get; set; }

    sealed record On(string Path, Wish Wish, bool Evens, DateTimeOffset At);
    readonly ConcurrentDictionary<string, On> all = new();
    readonly ConcurrentDictionary<(string, long, DateTime), double> lengths = new();

    public int Converting => all.Values.Count(o => o.Wish.Most is not null);

    /// <summary>Nothing here reads from a disk, so nobody has to wait for anybody.</summary>
    public IDisposable Opens() => new MemoryStream();

    public VideoLook? Known(string path)
    {
        if (new FileInfo(path) is not { Exists: true } file) return null;
        var length = lengths.GetOrAdd((path, file.Length, file.LastWriteTimeUtc), _ => Length(path));
        var large = path.Contains("2160p", StringComparison.Ordinal);
        return new(length, large ? 2160 : 1080, large ? ["4K", "HDR10"] : [path.Contains("720p", StringComparison.Ordinal) ? "720p" : "1080p", "5.1"], ["English", "Hungarian"], ["English", "Hungarian"], Chapters(path, length)) { Sounds = Sounds(null) };
    }

    public Task<VideoLook?> Look(string path, CancellationToken cancel = default) => Task.FromResult(Known(path));

    public Task<PlayHow?> Weigh(string path, PlayScreen screen, int? most, CancellationToken cancel = default) => Task.FromResult<PlayHow?>(most is null ? PlayHow.AsIs : PlayHow.Convert);

    public Task<Playing> Start(string id, string path, PlayScreen screen, Wish wish, CancellationToken cancel = default)
    {
        // Here and not in Look: Home and the page of a film look at the file too, and would take the failure away from the player
        var why = Wrong;
        Wrong = null;
        if (why is "busy") throw new Problem("busy", "movo is converting as many films as this server can. Try again when somebody has finished, or choose a film that plays as it is.");
        if (why is not null) throw new Problem("file", "movo can't read this file. It may be damaged, or its disk is away.");
        all[id] = new(path, wish, screen.Evens, clock.GetUtcNow());
        return Task.FromResult(Say(id));
    }

    public Task<Playing> Change(string id, Wish wish, CancellationToken cancel = default)
    {
        if (!all.TryGetValue(id, out var o)) throw new Problem("late", "This isn't playing any more. Press Watch again.", status: 404);
        all[id] = o with { Wish = wish };
        return Task.FromResult(Say(id));
    }

    public Task<Playing?> Again(string id, double from, CancellationToken cancel = default) => Task.FromResult(all.ContainsKey(id) ? Say(id) with { From = from } : null);

    /// <summary>Nothing is drawn here while somebody watches.</summary>
    public event Action<string>? Drawn { add { } remove { } }

    public bool Touch(string id) => all.ContainsKey(id);

    public Task End(string id)
    {
        all.TryRemove(id, out _);
        return Task.CompletedTask;
    }

    Playing Say(string id)
    {
        var (o, look) = (all[id], Known(all[id].Path)!);
        var (how, why) = o.Wish.Most is null ? (PlayHow.AsIs, (string[])[]) : (PlayHow.Convert, ["The picture gets smaller, so that it comes through a slower line."]);
        // Another sound, size or step is another address, as in movo for a file that goes out as it is
        return new(how, why, $"/api/play/s/{id}/{o.Wish.Sound ?? "s1"}-{o.Wish.Most ?? 0}-{o.Wish.Even}.mp4", false, o.Wish.From, look.Length, look.Facts, Sounds(o.Wish.Sound),
        [
            Words(id, "en", "English", "English", false), Words(id, "hu", "Hungarian", "Hungarian", false), Words(id, "en-sounds", "English", "English, describes sounds", true),
            .. Found(o.Path).Select(w => Words(id, w.Id, w.Language!, w.Language!, w.Sounds)),
        ], look.Chapters)
        {
            Strip = new($"/api/play/s/{id}/strip", 10, 320, 180, 5, 5, Math.Clamp((int)Math.Ceiling(look.Length / 10), 1, 1440)),
            Even = o.Evens ? o.Wish.Even : null,
            Rate = look.Height == 2160 ? 40_000 : o.Path.Contains("720p", StringComparison.Ordinal) ? 4_500 : 10_000,
        };
    }

    static IEnumerable<Words> Found(string path) => Speech.Beside(path).Where(w => w.Language is not (null or "English" or "Hungarian"));

    static PlaySubtitle Words(string id, string which, string language, string name, bool sounds) => new(which, language, name, false, sounds, false, $"/api/play/s/{id}/words/{which}.vtt");

    static IReadOnlyList<PlaySound> Sounds(string? on) =>
    [
        new("s1", "English", "English, Dolby TrueHD 5.1", "trueHd", 6, on is null or "s1"), new("s2", "Hungarian", "Hungarian, Dolby Digital 5.1", "ac3", 6, on is "s2"),
        new("s3", "English", "English, Dolby Digital stereo, commentary", "ac3", 2, on is "s3"),
    ];

    static IReadOnlyList<PlayChapter> Chapters(string path, double length) => path.Contains("Interstellar", StringComparison.Ordinal)
        ? [new(0, "The farm"), new(1860, "Leaving"), new(2640, "The ring"), new(4500, "Water"), new(6720, "Ice"), new(8760, "Light"), new(9720, "Credits")]
        : Episode().IsMatch(path) ? [new(0, "Before the title"), new(42, "Intro"), new(118, "The episode"), new(length - 170, "Credits")] : [];

    /// <summary>The header says it in thousandths of a second, as a number of four or eight bytes. All of them begin with it.</summary>
    static double Length(string path)
    {
        var head = new byte[4096];
        using (var file = File.OpenRead(path)) head = head[..file.ReadAtLeast(head, head.Length, false)];
        var at = head.AsSpan().IndexOf((ReadOnlySpan<byte>)[0x44, 0x89]);
        // Behind the name of a field stands how long it is, and the zeros in front say how many bytes that takes
        var wide = at < 0 ? 0 : System.Numerics.BitOperations.LeadingZeroCount((uint)head[at + 2]) - 23;
        var said = at < 0 ? 0 : (head[at + 1 + wide] & 0x0F) == 8 ? BinaryPrimitives.ReadDoubleBigEndian(head.AsSpan(at + 2 + wide)) : BinaryPrimitives.ReadSingleBigEndian(head.AsSpan(at + 2 + wide));
        return said is > 1000 and < 4 * 3600_000 ? said / 1000 : 110 * 60;
    }

    static readonly (string En, string Hu)[] Said =
    [
        ("We should have left an hour ago.", "Egy órája el kellett volna indulnunk."), ("You said that an hour ago.", "Ezt egy órája is mondtad."), ("Listen. Do you hear that?", "Figyelj. Hallod ezt?"),
        ("I hear nothing.", "Semmit sem hallok."), ("That is what I mean.", "Épp erről beszélek."),
    ];

    static string Vtt(string which)
    {
        var text = new StringBuilder("WEBVTT\n\n");
        for (var i = 0; i < 4 * 600; i++)
        {
            var (en, hu) = Said[i % Said.Length];
            text.Append(CultureInfo.InvariantCulture, $"{TimeSpan.FromSeconds(i * 6):hh\\:mm\\:ss}.000 --> {TimeSpan.FromSeconds(i * 6 + 4.6):hh\\:mm\\:ss\\.fff}\n{(which is "hu" ? hu : which is "en-sounds" && en.Contains("nothing", StringComparison.Ordinal) ? $"[Wind]\n{en}" : en)}\n\n");
        }

        return text.ToString();
    }

    public void Endpoints(IEndpointRouteBuilder play)
    {
        play.MapGet("/s/{token}/{name}.mp4", (string token) => all.ContainsKey(token) ? Results.File(Clip, "video/mp4", enableRangeProcessing: true) : Results.NotFound()).AllowAnonymous();
        play.MapGet("/s/{token}/words/{which}.vtt", async (string token, string which) => !all.TryGetValue(token, out var o) ? Results.NotFound()
            : Results.Text(Found(o.Path).FirstOrDefault(w => w.Id == which) is { } found ? Speech.Top(false) + string.Concat((await Speech.Read(found, default) ?? []).Select(Speech.Vtt)) : Vtt(which), "text/vtt", Encoding.UTF8)).AllowAnonymous();
        play.MapGet("/s/{token}/strip/{n:int}.jpg", (string token, int n) => all.ContainsKey(token) && Path.Combine(Small, $"{n}.jpg") is var sheet && File.Exists(sheet) ? Results.File(sheet, "image/jpeg") : Results.NotFound()).AllowAnonymous();
    }

    [GeneratedRegex(@"S\d\dE\d\d")] private static partial Regex Episode();

    // ---------- Filling ----------

    /// <summary>What everybody has watched, the languages they chose, who watches now, and what goes wrong at the next start.</summary>
    public static async Task Fill(World w)
    {
        var (s, now, film) = (w.State, w.State.Moment("now")!.Value, w.Films);
        film.Wrong = null;
        await w.Rows(db =>
        {
            foreach (var (person, play) in s["play"] as JsonObject ?? [])
            {
                if (!s.Each("people").Any(p => p.Text("id") == person)) continue;
                db.Add(new ChoiceRow { PersonId = person, TitleId = "", Sound = "English", Subtitle = "English" });
                foreach (var (id, rows) in play!["rows"] as JsonObject ?? [])
                    foreach (var (key, row) in rows!.AsObject())
                    {
                        var (title, at) = (Worlds.Title(id), key.Split('-'));
                        var (season, number) = at.Length == 2 ? (int.Parse(at[0], CultureInfo.InvariantCulture), int.Parse(at[1], CultureInfo.InvariantCulture)) : (PlaceRow.Film, PlaceRow.Film);
                        var (played, marked, times) = (row.Moment("played"), row.Moment("marked"), (int)(row.Number("times") ?? 0));
                        db.Add(new PlaceRow
                        {
                            PersonId = person, TitleId = title.MovoId, Season = season, Episode = number, At = row.Number("at"), Times = times, PlayedAt = played, WatchedAt = times > 0 ? marked ?? played : null,
                            Length = 60 * (number < 0 ? title.Minutes : title.Seasons[season - 1][number - 1].Minutes),
                        });
                    }

                foreach (var (id, since) in play["off"] as JsonObject ?? [])
                    db.Add(new TakenOutRow { PersonId = person, TitleId = Worlds.Title(id).MovoId, At = DateTimeOffset.FromUnixTimeMilliseconds((long)(double)since!) });
            }
        });

        // Whoever looks at it is somebody else, so nobody finds a place that isn't in the prototype
        if (s["busy"] is JsonObject busy)
        {
            var (watching, converting) = ((int)(busy.Number("watching") ?? 0), (int)(busy.Number("converting") ?? 0));
            await w.Ask("nora", "PUT", "/play/settings", new PlaySettings((int)(busy.Number("most") ?? 2)));
            var films = (s["have"] as JsonObject ?? []).Where(h => h.Value is JsonObject && Worlds.Title(h.Key).Kind is TitleKind.Movie).Select(h => Worlds.Title(h.Key).MovoId).ToList();
            for (var i = 0; i < watching && i < films.Count; i++)
            {
                var began = await w.Ask("aron", "POST", "/play", new PlayAsk(films[i], new(ScreenKind.Browser, ["mp4"], [new("h264", 8, 2160)], [], [new("aac", 6)]), From: 0, Most: i < converting ? 4000 : null));
                await w.Ask("aron", "PUT", $"/play/{began.Text("id")}/place", new PlayPlace(30, true));
            }
        }

        film.Wrong = s["film"].Text("wrong") is { Length: > 0 } wrong ? wrong : null;
    }
}
