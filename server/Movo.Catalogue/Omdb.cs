using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>
/// Scores from Rotten Tomatoes and Metacritic, from OMDb, with a free key of the home. Without a key nothing is asked. movo asks about one title when somebody
/// opens its page, never for a page of its own accord, and keeps what it hears for a week. OMDb gives a free key 1,000 questions a day.
/// </summary>
public sealed partial class Omdb(IHttpClientFactory http, IDbContextFactory<Db> dbs, IConfiguration config, Secrets secrets, Live live, TimeProvider clock, IHostApplicationLifetime life, ILogger<Omdb> log)
{
    public const string Client = "omdb";
    /// <summary>OMDb's licence asks to be named, with a link to the licence.</summary>
    public const string Credit = "Scores from the OMDb API (https://www.omdbapi.com), CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/).";
    /// <summary>It stays below what the key allows, so that the key is still good for something else.</summary>
    public const int Most = 900;
    /// <summary>The answers are kept among those of TMDB. No question to TMDB looks like this.</summary>
    const string Kept = "omdb/";
    const int AtOnce = 3, Waiting = 40;

    readonly Uri at = new(config["Outside:Omdb"] ?? "https://www.omdbapi.com/");
    readonly ConcurrentDictionary<string, Task> asking = new();
    readonly SemaphoreSlim turns = new(AtOnce), counting = new(1);
    DateTimeOffset quietUntil;
    /// <summary>heard: OMDb has said something about the key since movo was started.</summary>
    bool away, heard;

    /// <summary>What movo keeps of an answer. Everything is null when OMDb doesn't know the title.</summary>
    public sealed record Said(double? Imdb, int? ImdbVotes, int? Tomatoes, string? TomatoesPage, int? Metacritic, string? Awards);
    static readonly Said Nothing = new(null, null, null, null, null, null);

    public sealed record Known(Said Said, DateTimeOffset? OldSince);

    enum Heard { Fine, Refused, UsedUp, Away }

    public bool Fixed => config["Outside:OmdbKey"] is { Length: > 0 };
    string? Key(ScoreSettings settings) => Fixed ? config["Outside:OmdbKey"] : settings.Key is { } locked ? secrets.Open(locked) : null;
    DateOnly Today => DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);

    // ---------- For a title page ----------

    /// <summary>What movo has now. What it doesn't have, or has for too long, it asks for meanwhile, and says "titles" when that has come.</summary>
    public async Task<Known?> Of(ScoreSettings settings, string? imdbId, int? year, CancellationToken cancel)
    {
        Tmdb.NoWait();
        if (imdbId is null || !IsId(imdbId) || !settings.Omdb || Key(settings) is not { } key) return null;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var row = await db.Set<Answer>().AsNoTracking().FirstOrDefaultAsync(a => a.Key == Kept + imdbId, cancel);
        var (now, fresh) = (clock.GetUtcNow(), TimeSpan.FromDays(year >= Today.Year ? 1 : 7));
        if ((row is null || now - row.At >= fresh) && now >= quietUntil && asking.Count < Waiting) Ask(imdbId, key);
        return row is null ? null : new(JsonSerializer.Deserialize<Said>(row.Json, Json.Options)!, now - row.At >= 2 * fresh ? row.At : null);
    }

    /// <summary>The prizes of many titles, by IMDb's number, as far as movo has heard of them: one question to its own database for all, and none to OMDb.</summary>
    public async Task<IReadOnlyDictionary<string, string>> Prizes(ScoreSettings settings, IReadOnlyCollection<string> imdbIds, CancellationToken cancel)
    {
        Tmdb.NoWait();
        if (!settings.Omdb || Key(settings) is null) return new Dictionary<string, string>();
        string[] keys = [.. imdbIds.Where(IsId).Distinct().Select(id => Kept + id)];
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return (await db.Set<Answer>().AsNoTracking().Where(a => EF.Parameter(keys).Contains(a.Key)).ToListAsync(cancel))
            .Select(a => (Id: a.Key[Kept.Length..], JsonSerializer.Deserialize<Said>(a.Json, Json.Options)!.Awards)).Where(a => a.Awards is not null).ToDictionary(a => a.Id, a => a.Awards!);
    }

    static bool IsId(string id) => id.Length is > 4 and < 13 && id.StartsWith("tt", StringComparison.Ordinal) && id.AsSpan(2).IndexOfAnyExceptInRange('0', '9') < 0;

    void Ask(string imdbId, string key)
    {
        // Two people on the same page are one question
        var mine = new TaskCompletionSource();
        if (!asking.TryAdd(imdbId, mine.Task)) return;
        _ = Task.Run(async () =>
        {
            try { await Learn(imdbId, key, life.ApplicationStopping); }
            catch (OperationCanceledException) { }
            catch (Exception e) { log.LogError("Scores from OMDb couldn't be kept: {Error}", e.GetType().Name); }
            finally
            {
                asking.TryRemove(imdbId, out _);
                mine.SetResult();
            }
        });
    }

    /// <summary>Until nothing is being asked any more. For tests.</summary>
    public Task Settled() => Task.WhenAll(asking.Values);

    async Task Learn(string imdbId, string key, CancellationToken cancel)
    {
        await turns.WaitAsync(cancel);
        try
        {
            // The one before may have heard that it is enough for today
            if (clock.GetUtcNow() < quietUntil || !await Count(cancel)) return;
            var (heard, said) = await Question(imdbId, key, cancel);
            await Hear(heard, cancel);
            if (said is null) return;
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var changed = false;
            await db.InTurn(async () =>
            {
                // Somebody took the key away or put in another one while OMDb was thinking
                if (Key(await new Settings(db).Get<ScoreSettings>(cancel)) != key) return;
                var (row, json) = (await db.Set<Answer>().FindAsync([Kept + imdbId], cancel), JsonSerializer.Serialize(said, Json.Options));
                changed = row?.Json != json;
                if (row is null) db.Add(row = new() { Key = Kept + imdbId, Json = "" });
                (row.Json, row.At) = (json, clock.GetUtcNow());
                await db.SaveChangesAsync(cancel);
            }, cancel);
            if (changed) await live.Changed("titles");
        }
        finally { turns.Release(); }
    }

    // ---------- How often ----------

    /// <summary>Counts one more question. False when today has had enough. The count is kept, so that a restart doesn't begin at nothing.</summary>
    async Task<bool> Count(CancellationToken cancel)
    {
        var may = false;
        await Use(use =>
        {
            if (use.Day != Today) (use.Day, use.Asked, use.UsedUp) = (Today, 0, false);
            may = !use.UsedUp && use.Asked < Most;
            if (may) use.Asked++;
        }, cancel);
        if (!may) quietUntil = Tomorrow;
        return may;
    }

    async Task Hear(Heard said, CancellationToken cancel)
    {
        var (was, now) = ((away, heard), clock.GetUtcNow());
        (away, heard) = (said is Heard.Away, heard || said is not Heard.Away);
        // A key that is refused doesn't get better by asking for every page
        quietUntil = said switch { Heard.Fine => default, Heard.Away => now.AddMinutes(2), Heard.Refused => now.AddHours(1), _ => Tomorrow };
        var changed = false;
        if (said is not Heard.Away)
            await Use(use =>
            {
                changed = use.Refused != said is Heard.Refused || use.UsedUp != said is Heard.UsedUp;
                (use.Refused, use.UsedUp) = (said is Heard.Refused, said is Heard.UsedUp);
            }, cancel);
        if (changed || was != (away, heard)) await live.Changed("settings");
    }

    DateTimeOffset Tomorrow => new(Today.AddDays(1), default, TimeSpan.Zero);

    async Task Use(Action<OmdbUse> change, CancellationToken cancel)
    {
        await counting.WaitAsync(cancel);
        try
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var settings = new Settings(db);
            var use = await settings.Get<OmdbUse>(cancel);
            change(use);
            await settings.Save(use, cancel);
        }
        finally { counting.Release(); }
    }

    // ---------- The key ----------

    /// <summary>Asks OMDb about one film with this key, and keeps the key only when it is taken.</summary>
    public async Task UseKey(string typed, CancellationToken cancel)
    {
        if (Fixed) throw new Problem("fixed", "The key was given when movo was started, so it can only be changed there.", "key");
        typed = typed.Trim();
        if (typed.Length is < 6 or > 64 || !typed.All(char.IsAsciiLetterOrDigit)) throw new Problem("key", "An OMDb key has eight letters and numbers. Copy only the key, not the whole line.", "key");
        var (said, _) = await Question("tt0111161", typed, cancel);
        if (said is Heard.Refused) throw new Problem("refused", "OMDb doesn't accept this key. Did you press the link in their email?", "key");
        if (said is Heard.Away) throw new Problem("away", "OMDb doesn't answer right now. Check that this server reaches the internet, then try again.");
        await Change(s => (s.Key, s.Omdb) = (secrets.Lock(typed), true), cancel);
        // The count goes on, or putting in the same key again would be a way around the limit
        await Use(u => (u.Asked, u.Day, u.Refused, u.UsedUp) = (u.Day == Today ? u.Asked + 1 : 1, Today, false, said is Heard.UsedUp), cancel);
        (away, quietUntil) = (false, said is Heard.UsedUp ? Tomorrow : default);
    }

    /// <summary>Takes the key away, and with it everything it brought.</summary>
    public async Task ForgetKey(CancellationToken cancel)
    {
        if (Fixed) throw new Problem("fixed", "The key was given when movo was started, so it can only be taken away there.", "key");
        await Change(s => s.Key = null, cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.Set<Answer>().Where(a => a.Key.StartsWith(Kept)).ExecuteDeleteAsync(cancel);
        await Use(u => (u.Refused, u.UsedUp) = (false, false), cancel);
        Restart();
    }

    public async Task Change(Action<ScoreSettings> change, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var settings = new Settings(db);
            var saved = await settings.Get<ScoreSettings>(cancel);
            change(saved);
            await settings.Save(saved, cancel);
        }, cancel);
    }

    /// <summary>After a backup came back, the key may be another one.</summary>
    public void Restart() => (away, quietUntil) = (false, default);

    public async Task<OmdbView> View(ScoreSettings settings, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (key, use) = (Key(settings), await new Settings(db).Get<OmdbUse>(cancel));
        var asked = use.Day == Today ? use.Asked : 0;
        var state = key is null ? ScoresState.Missing : !settings.Omdb ? ScoresState.Off : away ? ScoresState.Away
            // What was heard before the start may have been about another key
            : Fixed && !heard ? ScoresState.Untested : use.Refused ? ScoresState.Refused : use.Day == Today && (use.UsedUp || asked >= Most) ? ScoresState.UsedUp : ScoresState.Fine;
        return new(settings.Omdb, state, key is null ? null : Secrets.Mask(key), Fixed, asked, Most, state switch
        {
            ScoresState.Untested => "The key was given when movo was started. movo tries it when somebody opens the page of a title.",
            ScoresState.Refused => "OMDb doesn't accept this key any more. Copy it again from their email, or ask them for a new one.",
            ScoresState.UsedUp when asked >= Most => $"movo has asked OMDb {Most} times today and stops there. It goes on tomorrow.",
            ScoresState.UsedUp => "OMDb says that this key has no questions left for today. movo goes on tomorrow.",
            ScoresState.Away => "OMDb doesn't answer right now. movo shows what it already knows and keeps trying.",
            _ => null,
        });
    }

    // ---------- Asking ----------

    sealed record From(string? Source, string? Value);
    sealed record Reply(string? Response, string? Error, List<From>? Ratings, string? Metascore, string? ImdbRating, string? ImdbVotes, string? Awards, [property: JsonPropertyName("imdbID")] string? Id, [property: JsonPropertyName("tomatoURL")] string? TomatoPage);

    static readonly JsonSerializerOptions Loose = new() { PropertyNameCaseInsensitive = true };

    async Task<(Heard, Said?)> Question(string imdbId, string key, CancellationToken cancel)
    {
        // OMDb takes the key only in the address, so the address is never written down
        var address = new Uri(at, $"?i={imdbId}&tomatoes=true&apikey={Uri.EscapeDataString(key)}");
        try
        {
            using var answer = await http.CreateClient(Client).GetAsync(address, cancel);
            var refused = answer.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden;
            if (answer.StatusCode is not HttpStatusCode.OK && !refused)
            {
                log.LogWarning("OMDb answered {Status}", (int)answer.StatusCode);
                return (Heard.Away, null);
            }

            Reply? said;
            try { said = JsonSerializer.Deserialize<Reply>(await answer.Content.ReadAsByteArrayAsync(cancel), Loose); }
            // Somebody in between can also say 401, and then it has nothing to do with the key
            catch (JsonException) { said = null; }
            if (said?.Response == "True") return (Heard.Fine, said.Id == imdbId ? Read(said) : Nothing);
            var error = said?.Error ?? "";
            if (error.Contains("limit", StringComparison.OrdinalIgnoreCase)) return (Heard.UsedUp, null);
            if (error.Contains("API key", StringComparison.OrdinalIgnoreCase)) return (Heard.Refused, null);
            // It doesn't know the title. That is an answer too, and movo doesn't ask again for a while
            if (said?.Response == "False" && !refused) return (Heard.Fine, Nothing);
            log.LogWarning("OMDb answered {Status} with something movo can't read", (int)answer.StatusCode);
            return (Heard.Away, null);
        }
        catch (Exception e) when (e is HttpRequestException or IOException || e is TaskCanceledException && !cancel.IsCancellationRequested)
        {
            log.LogWarning("OMDb didn't answer: {Error}", e.GetType().Name);
            return (Heard.Away, null);
        }
    }

    static Said Read(Reply said)
    {
        string? Of(string source) => said.Ratings?.FirstOrDefault(r => r?.Source == source)?.Value;
        var imdb = double.TryParse(said.ImdbRating, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var i) && i is >= 1 and <= 10 ? i : (double?)null;
        return new(imdb, imdb is not null && int.TryParse(said.ImdbVotes, NumberStyles.AllowThousands, CultureInfo.InvariantCulture, out var votes) && votes > 0 ? votes : null,
            Hundred(Of("Rotten Tomatoes"), "%"), Page(said.TomatoPage), Hundred(Of("Metacritic"), "/100") ?? Hundred(said.Metascore, ""), Won().Match(said.Awards ?? "") is { Success: true } won ? won.Value.Replace("Primetime ", "", StringComparison.Ordinal).Replace("&", "and", StringComparison.Ordinal) : null);
    }

    /// <summary>The first sentence of "Won 4 Oscars. 159 wins &amp; 220 nominations total", or all of "3 wins &amp; 5 nominations". Anything else isn't shown.</summary>
    [GeneratedRegex(@"^(?:(?:Won|Nominated for) \d{1,3} [A-Za-z' ]{3,40}|\d{1,4} (?:win|nomination)s?(?: & \d{1,4} nominations?)?)(?=\.| total|$)")] private static partial Regex Won();

    /// <summary>"83%" or "73/100". Null for N/A and for nonsense.</summary>
    static int? Hundred(string? text, string end) => text is not null && text.EndsWith(end, StringComparison.Ordinal) && int.TryParse(text.AsSpan(0, text.Length - end.Length), NumberStyles.None, CultureInfo.InvariantCulture, out var n) && n <= 100 ? n : null;

    /// <summary>Only a page at Rotten Tomatoes itself becomes a link.</summary>
    static string? Page(string? link) => link is { Length: < 300 } && Uri.TryCreate(link, UriKind.Absolute, out var at) && at.Scheme is "http" or "https" && at.Host is "www.rottentomatoes.com" or "rottentomatoes.com" && at is { IsDefaultPort: true, UserInfo: "" } ? $"https://www.rottentomatoes.com{at.AbsolutePath}" : null;
}

public sealed class ScoreSettings
{
    /// <summary>Whether movo gets IMDb's daily file.</summary>
    public bool Imdb { get; set; } = true;
    public bool Omdb { get; set; } = true;
    /// <summary>The home's OMDb key, locked.</summary>
    public string? Key { get; set; }
}

/// <summary>How often OMDb was asked on this day, as the world's clock counts it, and what it last said about the key.</summary>
public sealed class OmdbUse
{
    public DateOnly Day { get; set; }
    public int Asked { get; set; }
    public bool Refused { get; set; }
    public bool UsedUp { get; set; }
}
