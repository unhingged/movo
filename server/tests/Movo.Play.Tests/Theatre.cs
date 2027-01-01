using System.Collections.Concurrent;
using System.Net;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Notify;
using Movo.People;

namespace Movo.Play.Tests;

public sealed class Clock : TimeProvider
{
    public DateTimeOffset Now { get; set; } = DateTimeOffset.FromUnixTimeMilliseconds(1_798_000_000_000);

    public override DateTimeOffset GetUtcNow() => Now;
}

/// <summary>An engine that sends nothing. Every file is 100 minutes long unless a test says otherwise.</summary>
public sealed class FakeEngine : IEngine
{
    public const double Long = 6000;

    public ConcurrentDictionary<string, VideoLook?> Looks { get; } = new();
    public ConcurrentDictionary<string, PlayHow?> Work { get; } = new();
    public ConcurrentDictionary<string, (string Path, Wish Wish)> Open { get; } = new();
    public ConcurrentQueue<string> Ended { get; } = new();
    public int Changed { get; private set; }
    public Problem? Refuses { get; set; }
    public int Converting { get; set; }
    public bool Breaks { get; set; }

    /// <summary>Films whose sound can't be made even.</summary>
    public HashSet<string> Uneven { get; } = [];

    /// <summary>A computer without ffmpeg.</summary>
    public bool Absent { get; set; }

    public static VideoLook Look(double length = Long, IReadOnlyList<PlaySound>? sounds = null, params PlayChapter[] chapters) => new(length, 1080, ["1080p"], ["English"], ["English"], chapters) { Sounds = sounds ?? English };

    public static readonly IReadOnlyList<PlaySound> English = [new("a1", "English", "English", "eac3", 6, true)];
    public IReadOnlyList<PlaySubtitle> Subtitles { get; set; } = [];

    /// <summary>Files nobody has looked into yet.</summary>
    public HashSet<string> NotSeen { get; } = [];

    public VideoLook? Known(string path) => NotSeen.Contains(path) ? null : Inside(path);
    VideoLook? Inside(string path) => Looks.TryGetValue(path, out var look) ? look : Look();
    public Task<VideoLook?> Look(string path, CancellationToken cancel = default)
    {
        if (Opening > 0) LookedWhile.Enqueue(path);
        return Absent ? throw new Problem("ffmpeg", "ffmpeg isn't there.") : Task.FromResult(Inside(path));
    }

    public Task<PlayHow?> Weigh(string path, PlayScreen screen, int? most, CancellationToken cancel = default) => Task.FromResult(Work.GetValueOrDefault(path, PlayHow.AsIs));

    /// <summary>How many are being opened right now, and what movo looked into meanwhile.</summary>
    public int Opening;
    public ConcurrentQueue<string> LookedWhile { get; } = new();
    public IDisposable Opens() { Interlocked.Increment(ref Opening); return new Over(() => Interlocked.Decrement(ref Opening)); }
    sealed class Over(Action end) : IDisposable { public void Dispose() => end(); }

    Playing Say(string id, string path, Wish wish)
    {
        var look = Inside(path)!;
        return new(PlayHow.AsIs, [], $"/api/play/s/token-{id}/film.mp4", false, wish.From, look.Length, look.Facts, [.. look.Sounds.Select(s => s with { On = wish.Sound is null ? s.On : s.Id == wish.Sound })], Subtitles, look.Chapters) { OneSound = Screen?.Calms is true, Even = Screen?.Evens is true && !Uneven.Contains(path) ? wish.Even : null };
    }

    public Task<Playing> Start(string id, string path, PlayScreen screen, Wish wish, CancellationToken cancel = default)
    {
        if (Refuses is not null) throw Refuses;
        Open[id] = (path, wish);
        Screen = screen;
        return Task.FromResult(Say(id, path, wish));
    }

    public Task<Playing> Change(string id, Wish wish, CancellationToken cancel = default)
    {
        Changed++;
        Open[id] = (Open[id].Path, wish);
        return Task.FromResult(Say(id, Open[id].Path, wish));
    }

    public PlayStrip? Strip { get; set; }
    /// <summary>What the last one who began said about their screen.</summary>
    public PlayScreen? Screen { get; private set; }
    public event Action<string>? Drawn;

    /// <summary>The small pictures of what plays are ready.</summary>
    public void Draw(string id, PlayStrip strip)
    {
        Strip = strip;
        Drawn?.Invoke(id);
    }

    public Task<Playing?> Again(string id, double from, CancellationToken cancel = default) => Task.FromResult(Open.TryGetValue(id, out var o) ? Say(id, o.Path, o.Wish with { From = from }) with { Strip = Strip } : null);

    public bool Touch(string id) => Open.ContainsKey(id);

    public Task End(string id)
    {
        if (Open.TryRemove(id, out _)) Ended.Enqueue(id);
        return Task.CompletedTask;
    }

    public void Endpoints(IEndpointRouteBuilder play) => play.MapGet("/s/{token}/film.mp4", (string token) => Breaks ? throw new InvalidOperationException("It broke.") : token).AllowAnonymous();
}

/// <summary>A home with a few films and series, the real playing part, the real people and the real backups.</summary>
public sealed class Theatre(TestApp app, Clock clock, FakeEngine engine) : IAsyncDisposable
{
    public const string Film = "m-666277", Other = "m-496243", Third = "m-335984", Horses = "s-95480", Severance = "s-95396";

    public static readonly PlayScreen Screen = new(ScreenKind.Browser, ["mp4"], [new("h264", 8, 1080)], [], [new("aac", 2)]);

    public TestApp App => app;
    public Clock Clock => clock;
    public FakeEngine Engine => engine;
    public StandInLibrary Library => (StandInLibrary)app.Services.GetRequiredService<ILibrary>();
    public Watching Watching => app.Services.GetRequiredService<Watching>();

    public static async Task<Theatre> Open(Action<IServiceCollection>? change = null, params string[] settings)
    {
        var (clock, engine) = (new Clock(), new FakeEngine());
        var app = await TestApp.Start([new PeopleModule(), new NotifyModule(), new PlayModule()], s =>
        {
            s.AddSingleton<TimeProvider>(clock).AddSingleton<IEngine>(engine).AddSingleton<IStartupFilter, Addresses>();
            change?.Invoke(s);
        }, settings);
        var home = new Theatre(app, clock, engine);
        home.Has(Film);
        home.Has(Other);
        home.Has(Horses, Season(1, 1, 6), Season(2, 1, 6));
        return home;
    }

    public static ReleaseFacts Facts(int height = 1080) => new(null, null, height, "WEB-DL", "x265", false, false, null, ["English"], [], [], null, false);

    public static HeldFile[] Season(int season, int first, int last) => [.. Enumerable.Range(first, last - first + 1).Select(n => Episode(season, n))];

    public static HeldFile Episode(int season, params int[] numbers) =>
        new($"/media/Series/S{season:00}E{string.Join("E", numbers.Select(n => $"{n:00}"))}.mkv", 2_000_000_000, Facts(), [.. numbers.Select(n => new EpisodeRef(season, n))]);

    public void Has(string titleId, params HeldFile[][] files) =>
        Library.Holdings[titleId] = new(titleId, files.Length == 0 ? [new($"/media/Movies/{titleId}.mkv", 8_000_000_000, Facts(), [])] : [.. files.SelectMany(f => f)]);

    /// <summary>A second passes, so what comes later is newer.</summary>
    public void Later(double seconds = 1) => clock.Now += TimeSpan.FromSeconds(seconds);

    public Task<PlayStart> Start(HttpClient who, string titleId, int? season = null, int? episode = null, double? from = null) =>
        who.Send("POST", "/api/play", new PlayAsk(titleId, Screen, season, episode, From: from)).Read<PlayStart>();

    /// <summary>Watches up to there and closes it.</summary>
    public async Task<PlayStart> Watch(HttpClient who, string titleId, double upTo, int? season = null, int? episode = null)
    {
        Later();
        var start = await Start(who, titleId, season, episode);
        await Fine(who.Send("PUT", $"/api/play/{start.Id}/place", new PlayPlace(upTo, true)));
        Later();
        await Fine(who.Send("DELETE", FormattableString.Invariant($"/api/play/{start.Id}?at={upTo}")));
        return start;
    }

    public static async Task Fine(Task<HttpResponseMessage> sent)
    {
        using var answer = await sent;
        Assert.True(answer.StatusCode == HttpStatusCode.NoContent, $"{(int)answer.StatusCode}: {await answer.Content.ReadAsStringAsync()}");
    }

    /// <summary>For addresses of other parts, which may have something to say.</summary>
    public static async Task Went(Task<HttpResponseMessage> sent)
    {
        using var answer = await sent;
        Assert.True(answer.IsSuccessStatusCode, $"{(int)answer.StatusCode}: {await answer.Content.ReadAsStringAsync()}");
    }

    public static Task<PlayTitle> Title(HttpClient who, string titleId) => who.GetAsync($"/api/play/titles/{titleId}").Read<PlayTitle>();
    public static Task<CarryOn[]> Row(HttpClient who) => who.GetAsync("/api/play/carry-on").Read<CarryOn[]>();
    public static Task<PlayTitle> Mark(HttpClient who, string titleId, bool on, int? season = null, int? episode = null) =>
        who.Send("PUT", $"/api/play/titles/{titleId}/watched", new WatchedForm(on, season, episode)).Read<PlayTitle>();

    public HttpClient From(string address, HttpClient? who = null)
    {
        var browser = who ?? app.Browser();
        browser.DefaultRequestHeaders.Remove("Test-Address");
        browser.DefaultRequestHeaders.Add("Test-Address", address);
        return browser;
    }

    public ValueTask DisposeAsync() => app.DisposeAsync();

    sealed class Addresses : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((c, go) =>
            {
                if (c.Request.Headers["Test-Address"].ToString() is { Length: > 0 } address) c.Connection.RemoteIpAddress = IPAddress.Parse(address);
                return go(c);
            });
            next(app);
        };
    }
}
