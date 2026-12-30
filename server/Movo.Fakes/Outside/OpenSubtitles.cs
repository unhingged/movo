using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes.Outside;

/// <summary>
/// A made-up OpenSubtitles.com, as its public documentation describes it. Any key, name and password work, except a key or a password with "wrong" in it. It counts what is taken, and begins again each day
/// at 13:03 in universal time. What it has is in <see cref="All"/>; it knows nothing about real films. What a program does wrong stands in <see cref="Faults"/>.
/// </summary>
public sealed class FakeOpenSubtitles : IOutside
{
    /// <summary>One file it has. Prints are the fingerprints of the videos it was made for. For a series, Tmdb is the number of the series.</summary>
    public sealed record File(int Id, int Tmdb, string Language, Func<byte[]> Words)
    {
        public int? Season { get; init; }
        public int? Episode { get; init; }
        public string Release { get; init; } = "";
        public IReadOnlyList<string> Prints { get; init; } = [];
        public bool Sounds { get; init; }
        public bool Foreign { get; init; }
        public bool Machine { get; init; }
        public bool Trusted { get; init; }
        public int Taken { get; init; }
        public double Rating { get; init; }
        public int Votes { get; init; }
        public int Parts { get; init; } = 1;
        public double Speed { get; init; } = 23.976;
        /// <summary>What it says it is for, when that isn't what it is found under.</summary>
        public int? Says { get; init; }
    }

    public string Name => "opensubtitles";
    public List<File> All { get; } = [];
    public TimeProvider Clock { get; set; } = TimeProvider.System;

    public bool Down { get; set; }
    /// <summary>The password was changed there. A sign-in with another one works again.</summary>
    public bool Refuses { get; set; }
    /// <summary>The key was taken back there. Another one works again. They don't document what a wrong key gets, so a test can choose.</summary>
    public bool RefusesKey { get; set; }
    public int KeyStatus { get; set; } = 403;
    public string? LastKey { get; private set; }
    /// <summary>The next time somebody asks whether it is there, it is again.</summary>
    public bool BackOnAsk { get; set; }
    public int Most { get; set; } = 20;
    public int Used { get; set; }
    /// <summary>Says how many are left, or not.</summary>
    public bool Silent { get; set; }
    /// <summary>What the answer of a sign-in names as the address to use from then on.</summary>
    public string? BaseUrl { get; set; }

    /// <summary>Every question, as "GET subtitles?languages=hu".</summary>
    public ConcurrentQueue<string> Asked { get; } = new();
    public ConcurrentQueue<string> Faults { get; } = new();
    /// <summary>Which files were counted.</summary>
    public ConcurrentQueue<int> Counted { get; } = new();
    /// <summary>Runs before each answer, with the path. A test can hold one back with it, or let something happen in between.</summary>
    public Func<string, Task> Before { get; set; } = _ => Task.CompletedTask;
    /// <summary>Hears what somebody looks for before it looks, so it can have something for every title. Print is null when they ask by title.</summary>
    public Action<(string? Print, int? Tmdb, int? Season, int? Episode), IReadOnlyList<string>>? Looks { get; set; }
    /// <summary>Answers in its place. False lets it answer itself.</summary>
    public Func<HttpContext, string, Task<bool>>? Instead { get; set; }

    readonly ConcurrentDictionary<string, string> signedIn = new();
    string? refused, refusedKey;
    DateTimeOffset renews;

    /// <summary>Everybody has to sign in again, as after a day.</summary>
    public void SignOut() => signedIn.Clear();

    DateTimeOffset Renews()
    {
        var now = Clock.GetUtcNow();
        if (renews > now) return renews;
        if (renews != default) Used = 0;
        var today = new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero).Add(new(13, 3, 0));
        return renews = today > now ? today : today.AddDays(1);
    }

    static string N(double n) => n.ToString("0.0###", CultureInfo.InvariantCulture);
    static IResult Say(object what, int status = 200) => Results.Json(what, new JsonSerializerOptions(), statusCode: status);

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/switch", (bool? down, bool? refuses, bool? key, int? used, int? most) => { (Down, Refuses, RefusesKey, Used, Most) = (down ?? Down, refuses ?? Refuses, key ?? RefusesKey, used ?? Used, most ?? Most); return $"down: {Down}, refuses: {Refuses}, refuses the key: {RefusesKey}, used: {Used} of {Most}"; });
        at.MapGet("/infos/formats", Answer("infos/formats", _ => Task.FromResult(Say(new { data = new { output_formats = new[] { "srt", "webvtt" } } }))));
        at.MapPost("/login", Answer("login", async c =>
        {
            var said = await JsonNode.ParseAsync(c.Request.Body);
            var (user, password) = ((string?)said?["username"], (string?)said?["password"]);
            if (Refuses && (refused ??= password) == password || string.IsNullOrEmpty(user) || string.IsNullOrEmpty(password) || password.Contains("wrong")) return Say(new { message = "Error, invalid username/password", status = 401 }, 401);
            (Refuses, refused) = (false, null);
            var token = $"made-up.{Guid.NewGuid():N}";
            signedIn[token] = user;
            return Say(new { user = new { allowed_downloads = Most, level = "Sub leecher", user_id = 66, ext_installed = false, vip = false }, base_url = BaseUrl ?? "api.opensubtitles.com", token, status = 200 });
        }));
        at.MapDelete("/logout", Answer("logout", c => Task.FromResult(signedIn.TryRemove(Token(c), out _) ? Say(new { message = "token successfully destroyed", status = 200 }) : No)));
        at.MapGet("/infos/user", Answer("infos/user", c =>
        {
            Renews();
            return Task.FromResult(!signedIn.ContainsKey(Token(c)) || Refuses ? No : Say(new { data = new { allowed_downloads = Most, level = "Sub leecher", user_id = 66, ext_installed = false, vip = false, downloads_count = Used, remaining_downloads = Math.Max(0, Most - Used) } }));
        }));
        at.MapGet("/subtitles", Answer("subtitles", c => Task.FromResult(Search(c))));
        at.MapPost("/download", Answer("download", async c =>
        {
            var said = await JsonNode.ParseAsync(c.Request.Body);
            if (!signedIn.ContainsKey(Token(c)) || Refuses) return No;
            var again = Renews();
            var id = (int?)said?["file_id"] ?? 0;
            if (All.All(f => f.Id != id)) return Say(new { message = "Invalid file_id", status = 400 }, 400);
            if (Used >= Most) return Say(new { requests = Used + 1, remaining = -1, message = $"You have downloaded your allowed {Most} subtitles for 24h.", reset_time = "later", reset_time_utc = again.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture) }, 406);
            Used++;
            Counted.Enqueue(id);
            var link = $"{c.Request.Scheme}://{c.Request.Host}{c.Request.PathBase}{c.Request.Path.Value![..^"/download".Length]}/file/{id}";
            return Say(Silent ? new { link, file_name = $"{id}.srt" } : new { link, file_name = $"../../{id}.srt", requests = Used, remaining = Most - Used, message = $"Your quota will be renewed at {again:HH:mm} UTC", reset_time = "later", reset_time_utc = again.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture) });
        }));
        at.MapGet("/file/{id:int}", Answer("file", c => Task.FromResult(All.FirstOrDefault(f => c.Request.Path.Value!.EndsWith($"/{f.Id}", StringComparison.Ordinal)) is { } f ? Results.Bytes(f.Words(), "text/plain") : Results.NotFound())));
    }

    static IResult No => Say(new { message = "Unauthorized", status = 401 }, 401);
    static string Token(HttpContext c) => c.Request.Headers.Authorization.ToString() is var said && said.StartsWith("Bearer ", StringComparison.Ordinal) ? said[7..] : "";

    RequestDelegate Answer(string what, Func<HttpContext, Task<IResult>> say) => async c =>
    {
        Asked.Enqueue($"{c.Request.Method} {what}{(what == "subtitles" ? c.Request.QueryString.Value : "")}");
        var file = what == "file";
        if (file && (c.Request.Headers.ContainsKey("Api-Key") || c.Request.Headers.ContainsKey("Authorization"))) Faults.Enqueue($"{what}: the key goes along to the file");
        if (!file) LastKey = c.Request.Headers["Api-Key"];
        if (!file && string.IsNullOrEmpty(LastKey)) Faults.Enqueue($"{what}: no key");
        if (!System.Text.RegularExpressions.Regex.IsMatch(c.Request.Headers.UserAgent.ToString(), @"^movo v\d+\.\d+\.\d+$")) Faults.Enqueue($"{what}: it calls itself {c.Request.Headers.UserAgent}");
        await Before(what);
        if (Down && BackOnAsk && what is "infos/user" or "login" && asks++ > 0) Down = false;
        if (Instead is { } other && await other(c, what)) return;
        await (Down ? Results.StatusCode(503) : !file && NotTaken(c.Request.Headers["Api-Key"].ToString()) ? Say(new { message = "This key isn't accepted", status = KeyStatus }, KeyStatus) : await say(c)).ExecuteAsync(c);
    };

    int asks;

    bool NotTaken(string key)
    {
        if (key.Contains("wrong") || RefusesKey && (refusedKey ??= key) == key) return true;
        (RefusesKey, refusedKey) = (false, null);
        return false;
    }

    IResult Search(HttpContext c)
    {
        var q = c.Request.QueryString.Value!.TrimStart('?').Split('&').Select(p => p.Split('=')).ToList();
        var names = q.ConvertAll(p => p[0]);
        if (!names.SequenceEqual(names.Order(StringComparer.Ordinal))) Faults.Enqueue($"subtitles: the parts are in another order: {string.Join(' ', names)}");
        if (c.Request.QueryString.Value!.Any(char.IsUpper) && !c.Request.QueryString.Value!.Contains('%')) Faults.Enqueue("subtitles: capital letters");
        string? V(string name) => c.Request.Query[name].ToString() is { Length: > 0 } v ? v : null;
        int? I(string name) => V(name) is { } v ? int.Parse(v, CultureInfo.InvariantCulture) : null;
        var languages = V("languages")?.Split(',') ?? [];
        if (!languages.SequenceEqual(languages.Order(StringComparer.Ordinal))) Faults.Enqueue("subtitles: the languages are in another order");
        var print = V("moviehash");
        Looks?.Invoke((print, I("tmdb_id") ?? I("parent_tmdb_id"), I("season_number"), I("episode_number")), languages);
        var found = All.ToList().Where(f => languages.Contains(f.Language) && (V("ai_translated") != "exclude" || !f.Machine) && (print is not null ? f.Prints.Contains(print)
            : f.Tmdb == (I("tmdb_id") ?? I("parent_tmdb_id")) && f.Season == I("season_number") && f.Episode == I("episode_number"))).ToList();
        return Say(new
        {
            total_pages = 1, total_count = found.Count, per_page = 50, page = 1,
            data = found.Select(f => new
            {
                id = $"{f.Id}", type = "subtitle",
                attributes = new
                {
                    subtitle_id = $"{f.Id}", language = f.Language, download_count = f.Taken, new_download_count = 0, hearing_impaired = f.Sounds, hd = true, fps = f.Speed, votes = f.Votes, ratings = f.Rating, from_trusted = f.Trusted, foreign_parts_only = f.Foreign,
                    ai_translated = f.Machine, machine_translated = false, release = f.Release, comments = "", nb_cd = f.Parts, moviehash_match = print is not null,
                    feature_details = new { feature_id = 1, feature_type = f.Season is null ? "Movie" : "Episode", tmdb_id = f.Season is null ? f.Says ?? f.Tmdb : 0, parent_tmdb_id = f.Season is null ? (int?)null : f.Says ?? f.Tmdb, season_number = f.Season, episode_number = f.Episode },
                    files = Enumerable.Range(0, f.Parts).Select(n => new { file_id = f.Id + n * 1_000_000, cd_number = n + 1, file_name = $"{f.Release}.srt" }),
                },
            }),
        });
    }
}
