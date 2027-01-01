using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// Makes the catalogue's pictures smaller. They keep their size in points, unless somebody asks for less, and only what nobody sees goes. A picture in 4K takes about 220 MB for a moment, so this never works beside a film: when
/// somebody watches, or anything else here needs ffmpeg, it stops within a twentieth of a second.
/// </summary>
sealed class Press(Programs programs, Engine engine, ILogger<Press> log) : IPress
{
    static readonly TimeSpan Longest = TimeSpan.FromMinutes(3), Glance = TimeSpan.FromMilliseconds(50);
    /// <summary>More than any picture of TMDB has. A small file can say it is huge.</summary>
    const long MostPoints = 10_000_000;
    const string Avif = " libaom-av1 ";
    readonly SemaphoreSlim one = new(1);
    string? writes;
    bool said;

    bool IPress.Quiet => !engine.IsWatched && !engine.IsConverting;

    bool Quiet(int ours) => !engine.IsWatched && !engine.IsConverting && programs.Running <= ours;

    async Task<bool> Writes(string what, CancellationToken cancel) => (writes ??= await programs.Ask(["-encoders"], TimeSpan.FromSeconds(20), cancel) ?? "").Contains(what, StringComparison.Ordinal);

    public async Task<bool> Ready(CancellationToken cancel)
    {
        // The one that is being made now is over soon
        await one.WaitAsync(cancel);
        try { return Quiet(0) && await Writes(Avif, cancel); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or Problem || e is OperationCanceledException && !cancel.IsCancellationRequested) { return false; }
        finally { one.Release(); }
    }

    async Task<Pressed> IPress.Press(string from, string to, int wide, int high, int most, CancellationToken cancel)
    {
        if ((long)wide * high > MostPoints) return Pressed.Same;
        var size = wide > most ? (Wide: most, High: Math.Max(2, (int)Math.Round((double)high * most / wide / 2) * 2)) : (Wide: wide, High: high);
        await one.WaitAsync(cancel);
        var (clear, made) = (to.EndsWith(".webp", StringComparison.Ordinal), new List<FileInfo>());
        try
        {
            if (!Quiet(0)) return Pressed.Later;
            if (!await Writes(clear ? " libwebp " : Avif, cancel)) throw new Problem("ffmpeg", "This ffmpeg can't write the pictures.");

            async Task<Pressed> Make(params string[] how)
            {
                made.Add(new($"{to}.{Ids.New()}.part"));
                return await Run([.. Programs.In(from, Path.GetExtension(from) is ".png" ? "png_pipe" : "jpeg_pipe"), "-frames:v", "1", .. how, "-threads", "2", "-f", clear ? "webp" : "avif", "file:" + made[^1].FullName], cancel);
            }

            // A name in one colour is smallest when nothing is left out, a painted one when something is
            var went = clear ? await Make([.. Clear("bgra"), "-lossless", "1", "-q:v", "80"]) : await Make(Full(size.Wide, size.High, 20));
            if (went is Pressed.Made && clear) went = await Make([.. Clear("yuva420p"), "-q:v", "90"]);
            // A dark sky gets so small that one would see blocks in it. It has the room for finer steps
            else if (went is Pressed.Made && made[0].Length < 0.02 * size.Wide * size.High) went = await Make(Full(size.Wide, size.High, 8));
            if (went is not Pressed.Made) return went;

            var best = clear ? made.MinBy(m => m.Length)! : made[^1];
            if (best.Length >= new FileInfo(from).Length) return Pressed.Same;
            File.Move(best.FullName, to, overwrite: true);
            return Pressed.Made;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or Problem || e is OperationCanceledException && !cancel.IsCancellationRequested)
        {
            // The disk is full, or ffmpeg isn't there. The next picture would fail in the same way
            if (!said) log.LogWarning("Pictures can't be made smaller now: {Kind}", e is Problem p ? p.Code : e.GetType().Name);
            said = true;
            return Pressed.Later;
        }
        finally
        {
            foreach (var part in made)
                try { part.Delete(); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            one.Release();
        }
    }

    /// <summary>AV1 with all colours of a JPEG and the marks that say so. Of the settings that were tried, tune=ssim keeps grain and faces best.</summary>
    static string[] Full(int wide, int high, int steps) =>
    [
        "-vf", $"scale={wide}:{high}:flags=lanczos+accurate_rnd+full_chroma_int:in_range=full:out_range=full:out_color_matrix=bt601,format=yuv420p", "-c:v", "libaom-av1", "-still-picture", "1", "-usage", "allintra", "-cpu-used", "6", "-crf", $"{steps}", "-b:v", "0",
        "-row-mt", "1", "-tiles", "2x2", "-enable-palette", "0", "-enable-intrabc", "0", "-aom-params", "tune=ssim", "-color_range", "pc", "-colorspace", "smpte170m", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1",
    ];

    /// <summary>No screen shows a name wider than 1400 points.</summary>
    static string[] Clear(string points) => ["-vf", $"scale='min(iw,1400)':-1:flags=lanczos,format={points}", "-c:v", "libwebp", "-compression_level", "6"];

    async Task<Pressed> Run(string[] arguments, CancellationToken cancel)
    {
        await using var it = programs.Ffmpeg(["-max_pixels", $"{MostPoints}", .. arguments], gently: true);
        var (over, began) = (it.Ended(cancel), DateTime.UtcNow);
        while (await Task.WhenAny(over, Task.Delay(Glance, cancel)) != over)
        {
            cancel.ThrowIfCancellationRequested();
            if (!Quiet(1)) return Pressed.Later;
            if (DateTime.UtcNow - began > Longest) return Pressed.Broken;
        }

        return await over == 0 ? Pressed.Made : Pressed.Broken;
    }
}
