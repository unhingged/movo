using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>One film on one screen.</summary>
sealed class Show(string id, string path, PlayScreen screen, Facts facts, Plan plan, long now)
{
    public string Id => id;
    public string Path => path;
    public PlayScreen Screen => screen;
    public Facts Facts => facts;
    public Plan Plan { get; set; } = plan;
    /// <summary>When the player or the page was last heard.</summary>
    public long HeardAt { get; set; } = now;
    public SemaphoreSlim Turn { get; } = new(1);
}

/// <inheritdoc cref="IEngine"/>
sealed partial class Engine(Films films, Abilities abilities, Programs programs, Shelf shelf, Strips strips, Limits limits, Hurry hurry, Disks disks, IConfiguration settings, TimeProvider clock, ILogger<Engine> log, Movo.Line? line = null) : IEngine, IWatched, IAsyncDisposable
{
    /// <summary>Whoever was heard within this time still needs their conversion, also while they pause.</summary>
    static readonly TimeSpan Holds = TimeSpan.FromMinutes(2), Idle = TimeSpan.FromSeconds(60), Forgotten = TimeSpan.FromHours(24);
    const int MostShows = 200;
    /// <summary>Whether movo reads films by itself and gives them to ffmpeg. Whoever runs movo can turn it off.</summary>
    readonly bool reads = settings.GetValue("Play:ReadsFilms", true);

    readonly ConcurrentDictionary<string, Show> shows = new(StringComparer.Ordinal);
    readonly ConcurrentDictionary<string, (Show Show, Plan Plan)> tokens = new(StringComparer.Ordinal);
    readonly Lock turn = new();
    Able? able;

    public int Converting => shows.Values.Count(s => s.Plan.Lanes.Any(l => l.Works));

    /// <summary>Somebody watches a film that has to be converted, or has just paused it. The small pictures wait then.</summary>
    public bool IsConverting => shows.Values.Any(s => s.Plan.Order.How is PlayHow.Convert && clock.GetElapsedTime(s.HeardAt) < Holds);

    /// <summary>How many are just starting.</summary>
    int beginning;

    /// <summary>Somebody watches, has just paused, or is about to begin.</summary>
    public bool IsWatched => Volatile.Read(ref beginning) > 0 || shows.Values.Any(s => clock.GetElapsedTime(s.HeardAt) < Holds);
    bool IWatched.Now => IsWatched;
    bool IWatched.Waits => hurry.Busy(null);

    /// <summary>A conversion begins.</summary>
    public event Action? Converts;

    /// <summary>Somebody wants to watch, whatever it takes. movo says it before it looks at the film, and again when they come back after a long pause.</summary>
    public event Action? Begins;

    // ---------- Looking ----------

    public async Task<VideoLook?> Look(string path, CancellationToken cancel = default) => await films.Of(path, cancel) is { } f ? Telling.Look(f, Speech.Beside(path)) : null;

    public VideoLook? Known(string path) => films.Known(path) is { } f ? Telling.Look(f, []) : null;

    public async Task<PlayHow?> Weigh(string path, PlayScreen screen, int? most, CancellationToken cancel = default)
    {
        if (await films.Of(path, cancel) is not { } f || Choice.Of(f, screen, new(0, Most: most), true, false) is not { } order) return null;
        // Only where the file has a list. Reading a whole file is for when somebody wants to see it
        if (order.How is not PlayHow.Repack || f.Form is not ("matroska" or "mov")) return order.How;
        return (await films.Cuts(path, f, cancel)).Count > 0 ? PlayHow.Repack : PlayHow.Convert;
    }

    // ---------- Playing ----------

    /// <summary>
    /// Somebody wants to watch something. From now on work nobody waits for lets go of the disk and of the processor, and none begins anew until it plays. Before movo looks into the film: on a slow
    /// disk that took seconds while it read others.
    /// </summary>
    public IDisposable Opens()
    {
        Interlocked.Increment(ref beginning);
        var (waits, writes) = (hurry.Opens(), line?.Opens());
        Begins?.Invoke();
        return new Opened(this, waits, writes);
    }

    sealed class Opened(Engine of, IDisposable waits, IDisposable? writes) : IDisposable
    {
        int gone;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref gone, 1) != 0) return;
            waits.Dispose();
            writes?.Dispose();
            Interlocked.Decrement(ref of.beginning);
        }
    }

    public async Task<Playing> Start(string id, string path, PlayScreen screen, Wish wish, CancellationToken cancel = default)
    {
        using (Opens())
        {
            var f = await films.Of(path, cancel) ?? throw new Problem("file", "movo can't read this file. It may be damaged, or its disk is away.");
            var plan = await Make(path, f, screen, wish, cancel);
            var show = new Show(id, path, screen, f, plan, clock.GetTimestamp());
            lock (turn)
            {
                if (plan.Order.How is PlayHow.Convert && !Room(null) || shows.Count >= MostShows) throw Busy();
                shows[id] = show;
                tokens[plan.Token] = (show, plan);
            }

            if (plan.Order.How is PlayHow.Convert) Converts?.Invoke();
            plan.Prepare();
            strips.First(path);
            return Tell(show, wish.From);
        }
    }

    public async Task<Playing> Change(string id, Wish wish, CancellationToken cancel = default)
    {
        var show = shows.GetValueOrDefault(id) ?? throw Late();
        await show.Turn.WaitAsync(cancel);
        try
        {
            var old = show.Plan;
            var plan = await Make(show.Path, show.Facts, show.Screen, wish, cancel, old.Order.Apart);
            // Every sound is in the list already, so the player changes by itself and the picture goes on
            if (Same(old.Order, plan.Order))
            {
                old.Order = plan.Order;
                await plan.DisposeAsync();
                Touch(id);
                return Tell(show, wish.From);
            }

            bool late, busy, back = false;
            lock (turn)
            {
                late = !shows.ContainsKey(id);
                busy = !late && plan.Order.How is PlayHow.Convert && !Room(show);
                if (!late && !busy)
                {
                    (show.Plan, back) = (plan, Hear(show));
                    tokens.TryRemove(old.Token, out _);
                    tokens[plan.Token] = (show, plan);
                }
            }

            if (back) Back(show);
            if (late || busy)
            {
                await plan.DisposeAsync();
                throw late ? Late() : Busy();
            }

            if (plan.Order.How is PlayHow.Convert) Converts?.Invoke();
            await old.DisposeAsync();
            plan.Prepare();
            return Tell(show, wish.From);
        }
        finally { show.Turn.Release(); }

        static bool Same(Order a, Order b) => a with { On = null, Even = b.Even, Why = b.Why, Voices = b.Voices } == b with { On = null } && a.Voices.SequenceEqual(b.Voices);
    }

    public event Action<string>? Drawn;

    /// <summary>The small pictures of this file are there. Whoever watches it now gets them.</summary>
    public void Ready(string path)
    {
        foreach (var show in shows.Values.Where(s => s.Path == path)) Drawn?.Invoke(show.Id);
    }

    public async Task<Playing?> Again(string id, double from, CancellationToken cancel = default)
    {
        if (!shows.TryGetValue(id, out var show)) return null;
        var beside = await Task.Run(() => Speech.Beside(show.Path), cancel);
        await show.Turn.WaitAsync(cancel);
        try
        {
            show.Plan.Beside(beside);
            return Touch(id) ? Tell(show, from) : null;
        }
        finally { show.Turn.Release(); }
    }

    public bool Touch(string id)
    {
        if (!shows.TryGetValue(id, out var show)) return false;
        bool back;
        lock (turn) back = Hear(show);
        if (back) Back(show);
        return true;
    }

    /// <summary>The player is there. True when it was away for so long that work nobody waits for has begun meanwhile.</summary>
    bool Hear(Show show)
    {
        var back = clock.GetElapsedTime(show.HeardAt) >= Holds;
        show.HeardAt = clock.GetTimestamp();
        return back;
    }

    void Back(Show show)
    {
        Begins?.Invoke();
        if (show.Plan.Order.How is PlayHow.Convert) Converts?.Invoke();
    }

    public async Task End(string id)
    {
        Show? show;
        lock (turn)
            if (shows.TryRemove(id, out show)) tokens.TryRemove(show.Plan.Token, out _);
        if (show is not null) await show.Plan.DisposeAsync();
    }

    /// <summary>What nobody needs any more ends: ffmpeg after a minute without a request, and an address after a day.</summary>
    public async Task Sweep()
    {
        foreach (var show in shows.Values)
            if (clock.GetElapsedTime(show.HeardAt) >= Forgotten) await End(show.Id);
            else foreach (var lane in show.Plan.Lanes) await lane.Rested(Idle);
    }

    async Task<Plan> Make(string path, Facts f, PlayScreen screen, Wish wish, CancellationToken cancel, bool apart = false)
    {
        wish = wish with { From = Math.Clamp(double.IsFinite(wish.From) ? wish.From : 0, 0, Math.Max(0, f.Shown - 1)) };
        IReadOnlyList<double> keys = [];
        var order = Choice.Of(f, screen, wish, true, false, apart);
        if (order is { How: PlayHow.Repack }) keys = await films.Cuts(path, f, cancel);
        if (order is { How: PlayHow.Convert } || order is { How: PlayHow.Repack } && keys.Count == 0)
        {
            able ??= await abilities.Of(cancel);
            order = Choice.Of(f, screen, wish, false, able.Hevc, apart);
            if (order is { Calm: true }) shelf.Lay(Colours.File(f.Picture.Under is Light.Hlg), () => Colours.Table(f.Picture.Under is Light.Hlg));
        }

        if (order is null) throw new Problem("screen", "This film has colours that only a screen with Dolby Vision can show. movo can't change them.");
        return new(order, f, path, able, keys, [.. Speech.Beside(path), .. f.Words], wish.From, f.Form is "matroska" && reads ? () => films.Contents(path) : null, programs, shelf, hurry, disks, clock, log);
    }

    /// <summary>Only under the lock.</summary>
    bool Room(Show? but) => shows.Values.Count(s => s != but && s.Plan.Order.How is PlayHow.Convert && clock.GetElapsedTime(s.HeardAt) < Holds) < limits.AtOnce;

    Problem Busy() => limits.AtOnce == 0 ? new("busy", "This film would have to be converted for this screen, and movo doesn't do that here. Whoever runs movo can allow it in Settings.")
        : new("busy", "movo is converting as many films as this server can. Try again when somebody has finished, or choose a film that plays as it is.");
    static Problem Late() => new("late", "This film has ended. Start it again.");

    Playing Tell(Show show, double from)
    {
        var (f, plan) = (show.Facts, show.Plan);
        return new(plan.Order.How, plan.Order.Why, plan.Url, plan.Picture is not null, Math.Clamp(double.IsFinite(from) ? from : 0, 0, f.Length), plan.Picture is null ? f.Length : f.Shown, Telling.Facts(f), Telling.Sounds(f, plan.Order.On), Telling.Subtitles(plan.Words, plan.Token), Telling.Chapters(f)) { Rate = (int)Math.Min(int.MaxValue, f.Rate / 1000), Strip = strips.Of(show.Path, plan.Token), OneSound = plan.Order.One, Even = plan.Order.Even };
    }

    // ---------- Sending ----------

    public void Endpoints(IEndpointRouteBuilder play) => play.MapMethods("/s/{token}/{**what}", ["GET", "HEAD"], (Delegate)Serve).AllowAnonymous().ExcludeFromDescription();

    /// <summary>Whoever has the token may see this one film. Nothing may be thrown from here, because the log would name the address and with it the token.</summary>
    async Task Serve(HttpContext c, string token, string? what)
    {
        c.Response.Headers.CacheControl = "no-store";
        if (!tokens.TryGetValue(token, out var at)) { c.Response.StatusCode = 404; return; }
        // The address stops at once when the film ends, also in the middle of an answer
        using var stops = at.Plan.Over.Register(c.Abort);
        try
        {
            var (may, back) = (true, false);
            lock (turn)
            {
                // Somebody comes back after a long pause, and others have taken their place
                if (at.Plan.Order.How is PlayHow.Convert && clock.GetElapsedTime(at.Show.HeardAt) >= Holds) may = Room(at.Show);
                if (may) back = Hear(at.Show);
            }

            if (back) Back(at.Show);

            if (!may) { c.Response.Headers.RetryAfter = "5"; c.Response.StatusCode = 503; return; }
            if (!await Send(c, at.Plan, what ?? "") && !c.Response.HasStarted) c.Response.StatusCode = 404;
        }
        catch (Exception) when (c.RequestAborted.IsCancellationRequested || at.Plan.Over.IsCancellationRequested) { }
        catch (Exception e)
        {
            log.LogWarning("A part of a film couldn't be sent: {Kind}", e is Broken ? e.Message : e.GetType().Name);
            if (c.Response.HasStarted) c.Abort();
            else c.Response.StatusCode = 500;
        }
    }

    async Task<bool> Send(HttpContext c, Plan plan, string what)
    {
        var cancel = c.RequestAborted;
        if (Subtitle().Match(what) is { Success: true } w) return await SendWords(c, plan, w);
        if (Small().Match(what) is { Success: true } s)
        {
            if (strips.One(plan.Path, int.Parse(s.Groups[1].ValueSpan, CultureInfo.InvariantCulture)) is not { } sheet) return false;
            // The same sheet is needed again and again, and its address is good for this one film and time
            c.Response.Headers.CacheControl = "private, max-age=86400, immutable";
            await Results.File(sheet, "image/jpeg").ExecuteAsync(c);
            return true;
        }

        if (plan.Picture is null)
        {
            if (what != plan.Url[(plan.Url.LastIndexOf('/') + 1)..] || !File.Exists(plan.Path)) return false;
            await Results.File(plan.Path, Kind(plan.Url), enableRangeProcessing: true).ExecuteAsync(c);
            return true;
        }

        if (what is "film.m3u8") return await Text(c, plan.Order.One ? plan.Whole() : await plan.Master(cancel), "application/vnd.apple.mpegurl");
        if (Piece().Match(what) is not { Success: true } p) return false;
        var name = p.Groups[1].Value;
        var inside = name is "film" ? plan.Inside : null;
        if ((name is "picture" || name is "film" && plan.Order.One ? plan.Picture : plan.Sounds.GetValueOrDefault(name)) is not { } lane) return false;
        if (p.Groups[3].Value is "m3u8") return await Text(c, Plan.List(name, lane.Cuts), "application/vnd.apple.mpegurl");
        if (p.Groups[3].Value is "mp4")
        {
            var head = await lane.Head(cancel);
            if (inside is not null) head = Boxes.Both(head, await inside.Head(cancel));
            (c.Response.ContentType, c.Response.ContentLength) = ("video/mp4", head.Length);
            if (HttpMethods.IsGet(c.Request.Method)) await c.Response.Body.WriteAsync(head, cancel);
            return true;
        }

        if (!int.TryParse(p.Groups[2].ValueSpan, CultureInfo.InvariantCulture, out var n)) return false;
        for (var again = false; ; again = true)
        {
            var other = inside?.Part(n, cancel);
            var part = await lane.Part(n, cancel);
            var sound = other is null ? null : await other;
            // A sound may end a blink before the picture
            if (part is null || other is not null && sound is null && n + 1 < lane.Cuts.Count) return false;
            byte[] after = [];
            FileStream file;
            // It may just have gone, because the folder was full
            try
            {
                if (sound is not null) Boxes.Second(after = await File.ReadAllBytesAsync(sound.Path, cancel), (uint)n * 1000 + 999);
                file = new(part.Path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1, true);
            }
            catch (Exception e) when (e is FileNotFoundException or DirectoryNotFoundException && !again) { part.Forget(); sound?.Forget(); continue; }

            await using (file)
            {
                (c.Response.ContentType, c.Response.ContentLength) = ("video/iso.segment", file.Length + after.Length);
                if (!HttpMethods.IsGet(c.Request.Method)) return true;
                await file.CopyToAsync(c.Response.Body, 1 << 17, cancel);
                if (after.Length > 0) await c.Response.Body.WriteAsync(after, cancel);
            }

            return true;
        }
    }

    async Task<bool> SendWords(HttpContext c, Plan plan, Match m)
    {
        if (plan.Words.FirstOrDefault(w => w.Id == m.Groups[1].Value) is not { Drawn: false } words) return false;
        if (m.Groups[3].Value is "m3u8") return m.Groups[2].Length == 0 && await Text(c, plan.WordsList(words.Id), "application/vnd.apple.mpegurl");
        var (from, to, map) = (Asked("from") ?? 0, Asked("to"), m.Groups[2].Length > 0);
        if (map)
        {
            if (!int.TryParse(m.Groups[2].ValueSpan, CultureInfo.InvariantCulture, out var n) || plan.WordsPage(n) is not { } page) return false;
            (from, to) = (page.From, page.To);
        }

        if (to is double.MaxValue) to = null;
        c.Response.ContentType = "text/vtt; charset=utf-8";
        if (HttpMethods.IsHead(c.Request.Method)) return true;
        await c.Response.WriteAsync(Speech.Top(map), c.RequestAborted);
        if (await plan.Lines(words) is { } all)
        {
            var text = new StringBuilder();
            foreach (var l in all)
                if (l.To > from && (to is not { } end || l.From < end)) text.Append(Speech.Vtt(l));
            await c.Response.WriteAsync(text.ToString(), c.RequestAborted);
            return true;
        }

        // The file has no list of them. They come one by one, while the film is read
        List<Line> found = [];
        await foreach (var l in plan.Find(words, from, to, programs, c.RequestAborted))
        {
            found.Add(l);
            await c.Response.WriteAsync(Speech.Vtt(l), c.RequestAborted);
        }

        if (from <= 0 && to is null) plan.Keep(words, found);
        return true;

        double? Asked(string name) => double.TryParse(c.Request.Query[name], NumberStyles.Float, CultureInfo.InvariantCulture, out var s) && double.IsFinite(s) && s >= 0 ? s : null;
    }

    static async Task<bool> Text(HttpContext c, string text, string kind)
    {
        var bytes = Encoding.UTF8.GetBytes(text);
        (c.Response.ContentType, c.Response.ContentLength) = (kind, bytes.Length);
        if (HttpMethods.IsGet(c.Request.Method)) await c.Response.Body.WriteAsync(bytes, c.RequestAborted);
        return true;
    }

    static string Kind(string url) => Path.GetExtension(url) switch
    {
        ".mp4" => "video/mp4", ".mov" => "video/quicktime", ".mkv" => "video/x-matroska", ".webm" => "video/webm", ".ts" or ".m2ts" => "video/mp2t", ".avi" => "video/x-msvideo", _ => "application/octet-stream",
    };

    [GeneratedRegex(@"^(picture|film|in-\d{1,4}(?:-little|-lot)?)(?:-(\d{1,6})\.m4s|\.(m3u8|mp4))$")] private static partial Regex Piece();
    [GeneratedRegex(@"^words/((?:in|by)-[0-9a-f]{1,12})(?:/(\d{1,6}))?\.(vtt|m3u8)$")] private static partial Regex Subtitle();

    [GeneratedRegex(@"^strip/(\d{1,4})\.jpg$")] private static partial Regex Small();

    public async ValueTask DisposeAsync()
    {
        foreach (var id in shows.Keys) await End(id);
    }
}

sealed class SweepLoop(IServiceScopeFactory scopes, Engine engine, Films films, Abilities abilities, ILogger<SweepLoop> log) : Loop(scopes, log)
{
    bool begun;

    protected override TimeSpan Every => TimeSpan.FromSeconds(10);

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        if (!begun)
        {
            begun = true;
            await films.Remember(cancel);
            // So that the first film doesn't have to wait for the trial
            try { await abilities.Of(cancel); }
            catch (Problem) { log.LogWarning("ffmpeg isn't there, so movo can't play films"); }
        }

        await engine.Sweep();
    }
}

public static class EngineServices
{
    /// <summary>Everything in <c>Engine/</c>. Its table is made by <see cref="EngineTables"/>.</summary>
    public static IServiceCollection AddEngine(this IServiceCollection services, IConfiguration settings) => services
        .AddSingleton<Programs>().AddSingleton<Glow>().AddSingleton<Abilities>().AddSingleton<Shelf>().AddSingleton<Hurry>().AddSingleton<Disks>().AddSingleton<Films>().AddSingleton<IFilms>(s => s.GetRequiredService<Films>()).AddSingleton<Strips>().AddSingleton<IPress, Press>()
        .AddSingleton<Glimpses>().AddSingleton<IGlimpses>(s => s.GetRequiredService<Glimpses>())
        .AddSingleton<Engine>().AddSingleton<IEngine>(s => s.GetRequiredService<Engine>()).AddSingleton<IWatched>(s => s.GetRequiredService<Engine>()).AddHostedService<SweepLoop>();

    public static void EngineTables(this Microsoft.EntityFrameworkCore.ModelBuilder model) => Films.Tables(model);
}
