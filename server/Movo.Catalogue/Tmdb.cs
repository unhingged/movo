using System.Collections.Concurrent;
using System.ComponentModel.DataAnnotations.Schema;
using System.Data.Common;
using System.Diagnostics;
using System.Globalization;
using System.Linq.Expressions;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>An answer movo keeps, without the parts it doesn't use. TMDB allows six months at most.</summary>
public sealed class Answer
{
    public required string Key { get; init; }
    public required string Json { get; set; }
    public DateTimeOffset At { get; set; }
}

/// <summary>Enough about a title to draw its card and find its pictures. Every answer about it brings this up to date.</summary>
public sealed class Known
{
    public required string Id { get; init; }
    public TitleKind Kind { get; init; }
    public required string Name { get; set; }
    public int? Year { get; set; }
    public string Overview { get; set; } = "";
    public double? Rating { get; set; }
    public IReadOnlyList<string> Genres { get; set; } = [];
    public string? Poster { get; set; }
    public string? Backdrop { get; set; }
    public DateTimeOffset At { get; set; }

    /// <summary>What else it is called, and how many people gave it a rating, as far as this answer says. The search keeps them in memory.</summary>
    [NotMapped] public IReadOnlyList<string> Names { get; init; } = [];
    [NotMapped] public int Votes { get; init; }

    /// <summary>When a movie comes out, as far as this answer says. It isn't stored: what was read back from the disk is old, and the day may have moved.</summary>
    [NotMapped] public DateOnly? Released { get; init; }
}

/// <summary>OldSince is set when TMDB couldn't be asked and this is what movo still had.</summary>
public sealed record Told<T>(T Value, DateTimeOffset? OldSince);

/// <summary>
/// The Movie Database, with the owner's own key. Written from what is publicly known about version 3 of its API.
/// Answers are kept for days, and used for longer when TMDB doesn't answer.
/// </summary>
public sealed class Tmdb(IHttpClientFactory http, IDbContextFactory<Db> dbs, IConfiguration config, Secrets secrets, TimeProvider clock, ILogger<Tmdb> log, Line line, Live live) : IDisposable, IUnsaved
{
    public const string Client = "tmdb";
    public static readonly TimeSpan Oldest = TimeSpan.FromDays(180);
    static readonly JsonSerializerOptions Snake = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower, NumberHandling = JsonNumberHandling.AllowReadingFromString, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull };

    readonly Uri at = new(config["Outside:Tmdb"] ?? "https://api.themoviedb.org/");
    // TMDB allows about 40 a second. movo stays at half of that
    readonly RateLimiter pace = new TokenBucketRateLimiter(new() { TokenLimit = 20, TokensPerPeriod = 5, ReplenishmentPeriod = TimeSpan.FromMilliseconds(250), QueueLimit = int.MaxValue });
    readonly SemaphoreSlim writing = new(1);
    string? key;
    DateTimeOffset quietUntil;

    public CatalogueState State { get; private set; } = CatalogueState.Fine;
    /// <summary>Whether TMDB was asked since movo started. Until then State is only a hope.</summary>
    public bool Heard { get; private set; }
    public DateTimeOffset? AwaySince { get; private set; }
    /// <summary>Hears about every title in a new answer.</summary>
    public event Action<IReadOnlyCollection<Known>>? Learned;
    public bool Fixed => config["Outside:TmdbKey"] is { Length: > 0 };

    public void Dispose() { over.Cancel(); pace.Dispose(); }

    // ---------- The key ----------

    public async Task<string?> Key(CancellationToken cancel = default)
    {
        if (config["Outside:TmdbKey"] is { Length: > 0 } given) return given;
        if (key is not null) return key;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return (await new Settings(db).Get<CatalogueSettings>(cancel)).Key is { } locked ? key = secrets.Open(locked) : null;
    }

    /// <summary>Asks TMDB whether it takes this key, and keeps it only then.</summary>
    public async Task UseKey(string typed, string? region, CancellationToken cancel)
    {
        if (Fixed) throw new Problem("fixed", "The key was given when movo was started, so it can only be changed there.", "key");
        typed = typed.Trim();
        if (typed.Length is < 16 or > 1000 || typed.Any(c => char.IsWhiteSpace(c) || char.IsControl(c) || c > 126)) throw new Problem("key", "This doesn't look like a key from TMDB. Copy the whole API key, without spaces.", "key");
        var (status, _) = await Ask<object>("authentication", typed, cancel);
        if (status is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) throw new Problem("key", "TMDB doesn't accept this key. Copy it again from the page in step 3.", "key");
        if (status is not HttpStatusCode.OK) throw new Problem("away", "TMDB doesn't answer right now. Check that this server reaches the internet, then try again.");
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var settings = new Settings(db);
        var saved = await settings.Get<CatalogueSettings>(cancel);
        saved.Key = secrets.Lock(typed);
        if (IsRegion(region)) saved.Region = region!;
        await settings.Save(saved, cancel);
        key = typed;
        Hear(HttpStatusCode.OK);
    }

    /// <summary>Asks TMDB now whether it is there and takes the key.</summary>
    public async Task Try(CancellationToken cancel)
    {
        if (await Key(cancel) is not { } mine) return;
        var (status, _) = await Ask<object>("authentication", mine, cancel);
        Hear(status);
    }

    void Hear(HttpStatusCode? status)
    {
        Heard = true;
        var now = clock.GetUtcNow();
        State = status switch { HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => CatalogueState.Refused, null => CatalogueState.Away, _ => CatalogueState.Fine };
        AwaySince = State is CatalogueState.Away ? AwaySince ?? now : null;
        // After a failure the next pages come from what movo has, without waiting for TMDB each time
        quietUntil = State is CatalogueState.Fine ? default : now.AddSeconds(30);
    }

    /// <summary>After a backup came back, the key may be another one.</summary>
    public void Restart() => (key, State, Heard, AwaySince, quietUntil) = (null, CatalogueState.Fine, false, null, default);

    public static bool IsRegion(string? region) => region is { Length: 2 } && region.All(char.IsAsciiLetterUpper);

    public async Task<string> Region(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return (await new Settings(db).Get<CatalogueSettings>(cancel)).Region;
    }

    // ---------- Asking ----------

    /// <summary>Null when TMDB says there is no such thing. Throws a <see cref="Problem"/> when nobody can tell. The answer is kept under the path, also when the question has become a longer one since.</summary>
    async Task<Told<T>?> Get<T>(string path, Func<T, TimeSpan> fresh, Func<T, IEnumerable<Known>>? about, Func<T, Task<T>>? trim, CancellationToken cancel, string? question = null, Func<T, Company>? company = null, IReadOnlyDictionary<string, Answer>? had = null) where T : class
    {
        var row = had is null ? await Kept(path, cancel) : had.GetValueOrDefault(path);
        var now = clock.GetUtcNow();
        var kept = row is not null && now - row.At < Oldest ? JsonSerializer.Deserialize<T>(row.Json, Snake) : null;
        if (kept is not null && now - row!.At < fresh(kept)) return new(kept, null);

        var mine = await Key(cancel);
        State = mine is null ? CatalogueState.Missing : State is CatalogueState.Missing ? CatalogueState.Fine : State;
        if (mine is not null && !(kept is not null && now < quietUntil))
        {
            var (status, value) = await Ask<T>(question ?? path, mine, cancel);
            Hear(status);
            if (status is HttpStatusCode.NotFound) return null;
            if (value is not null)
            {
                var people = company?.Invoke(value);
                if (trim is not null) value = await trim(value);
                await Keep(path, value, about?.Invoke(value) ?? [], people);
                return new(value, null);
            }
        }

        return kept is not null ? new(kept, row!.At) : throw (State switch
        {
            CatalogueState.Missing => new Problem("no-key", "movo needs a key for the movie database first. The owner adds it under Settings, Movie database."),
            CatalogueState.Refused => new Problem("key-refused", "The movie database doesn't accept movo's key any more. The owner can put in a new one under Settings, Movie database."),
            _ => new Problem("away", "The movie database doesn't answer right now. movo keeps trying. What is in your library still works."),
        });
    }

    async Task<Answer?> Kept(string path, CancellationToken cancel)
    {
        NoWait();
        if (Waiting(f => f.Path == path) is { } fresh) return new() { Key = path, Json = fresh.Json, At = fresh.At };
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<Answer>().AsNoTracking().FirstOrDefaultAsync(a => a.Key == path, cancel);
    }

    /// <summary>What is kept under many paths, in one question.</summary>
    async Task<Dictionary<string, Answer>> Kept(IEnumerable<string> paths, CancellationToken cancel)
    {
        NoWait();
        string[] all = [.. paths.Distinct()];
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var kept = all.Length == 0 ? [] : await db.Set<Answer>().AsNoTracking().Where(a => EF.Parameter(all).Contains(a.Key)).ToDictionaryAsync(a => a.Key, cancel);
        lock (unsaved) if (unsaved.Count > 0) foreach (var path in all) if (unsaved.GetValueOrDefault(path) is { } fresh) kept[path] = new() { Key = path, Json = fresh.Json, At = fresh.At };
        return kept;
    }

    /// <summary>A few at once, because TMDB may have to be asked for some. What can't be had, or not in time, isn't in it.</summary>
    static async Task<IReadOnlyDictionary<TKey, T>> Each<TKey, T>(IEnumerable<TKey> which, Func<TKey, Task<T>> ask) where TKey : notnull
    {
        var all = new ConcurrentDictionary<TKey, T>();
        await Parallel.ForEachAsync(which, new ParallelOptions { MaxDegreeOfParallelism = 4 }, async (one, _) =>
        {
            try { all[one] = await ask(one); }
            catch (Exception e) when (e is Problem or OperationCanceledException) { }
        });
        return all;
    }

    /// <summary>The status is null when TMDB can't be reached or talks nonsense.</summary>
    async Task<(HttpStatusCode? Status, T? Value)> Ask<T>(string path, string key, CancellationToken cancel) where T : class
    {
        // The longer token goes in a header, the short key only works in the address. Neither ends up in a log
        var token = key.StartsWith("eyJ", StringComparison.Ordinal);
        var address = new Uri(at, $"3/{path}{(token ? "" : $"{(path.Contains('?') ? '&' : '?')}api_key={Uri.EscapeDataString(key)}")}");
        var what = path.Split('?')[0];
        for (var tries = 1; ; tries++)
        {
            using var turn = await pace.AcquireAsync(1, cancel);
            try
            {
                using var question = new HttpRequestMessage(HttpMethod.Get, address);
                if (token) question.Headers.Authorization = new("Bearer", key);
                using var answer = await http.CreateClient(Client).SendAsync(question, cancel);
                if (answer.StatusCode is HttpStatusCode.TooManyRequests && tries < 4)
                {
                    var wait = answer.Headers.RetryAfter?.Delta ?? TimeSpan.FromSeconds(tries * 2);
                    await Task.Delay(TimeSpan.FromSeconds(Math.Clamp(wait.TotalSeconds, 1, 20)), clock, cancel);
                    continue;
                }

                if (answer.StatusCode is HttpStatusCode.OK) return (HttpStatusCode.OK, await answer.Content.ReadFromJsonAsync<T>(Snake, cancel));
                if (answer.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden or HttpStatusCode.NotFound) return (answer.StatusCode, null);
                log.LogWarning("TMDB answered {Status} to {What}", (int)answer.StatusCode, what);
                return (null, null);
            }
            catch (Exception e) when (e is HttpRequestException or JsonException or NotSupportedException || e is TaskCanceledException && !cancel.IsCancellationRequested)
            {
                log.LogWarning("TMDB didn't answer {What}: {Error}", what, e.GetType().Name);
                return (null, null);
            }
        }
    }

    // ---------- Keeping ----------

    /// <summary>An answer that isn't in the database yet. Whoever looks for it finds it here.</summary>
    sealed record Said(string Path, string Json, IReadOnlyList<Known> About, Company? People, DateTimeOffset At)
    {
        public TaskCompletionSource Saved { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    /// <summary>So much may wait here while the database is busy. What is older is asked for again one day.</summary>
    const int Most = 300;
    static readonly TimeSpan AMoment = TimeSpan.FromMilliseconds(50);
    readonly Dictionary<string, Said> unsaved = [];
    readonly CancellationTokenSource over = new();
    bool saving;
    volatile bool slow;

    /// <summary>
    /// Somebody waits for this answer, and it is here. So it is saved apart from them, and they only wait as long as that takes on a good day.
    /// While somebody else writes for a long time, nobody waits for it at all.
    /// </summary>
    async Task Keep<T>(string path, T value, IEnumerable<Known> about, Company? people)
    {
        var fresh = new Said(path, JsonSerializer.Serialize(value, Snake), [.. about.DistinctBy(k => k.Id)], people, clock.GetUtcNow());
        foreach (var k in fresh.About) k.At = fresh.At;
        lock (unsaved)
        {
            // Whoever waits for one that is never saved itself goes on with the one that took its place, or at once
            if (unsaved.Remove(path, out var old)) _ = fresh.Saved.Task.ContinueWith(_ => old.Saved.TrySetResult(), TaskScheduler.Default);
            if (unsaved.Count >= Most && unsaved.Remove(unsaved.MinBy(u => u.Value.At).Key, out var oldest)) oldest.Saved.TrySetResult();
            unsaved.Add(path, fresh);
            heard = Stopwatch.GetTimestamp();
            line.Unsaved = this;
            if (!saving) { saving = true; Turns.Apart(Save); }
        }

        Learned?.Invoke(fresh.About);
        if (slow) return;
        try { await fresh.Saved.Task.WaitAsync(AMoment); }
        catch (TimeoutException) { slow = true; }
    }

    /// <summary>When everything that was said until now is in the database.</summary>
    public Task Settled() { lock (unsaved) return Task.WhenAll(unsaved.Values.Select(u => u.Saved.Task)); }

    static readonly AsyncLocal<bool> ready = new();
    /// <summary>
    /// For a method that looks at what isn't saved yet by itself, or doesn't need it: nothing it reads waits. It holds until that method ends.
    /// Everything that <see cref="ICatalogue"/> says about a title and its episodes is read that way, so a film that starts never waits for it.
    /// </summary>
    public static void NoWait() => ready.Value = true;

    /// <summary>Somebody has waited as long as they may. Until it is saved nobody else does.</summary>
    volatile bool late;
    /// <summary>Somebody has read without it, and the open pages don't know that yet.</summary>
    bool missed;
    long heard;

    Task? IUnsaved.For(DbCommand question)
    {
        if (ready.Value || late) return null;
        lock (unsaved) if (unsaved.Count == 0) return null;
        return question.CommandText.Contains("\"CatalogueKnown\"", StringComparison.Ordinal) || question.CommandText.Contains("\"CatalogueAnswers\"", StringComparison.Ordinal) ? Settled() : null;
    }

    void IUnsaved.Missed()
    {
        lock (unsaved)
        {
            late = true;
            if (missed) return;
            missed = true;
        }

        Turns.Apart(Tell);
    }

    /// <summary>Long enough that what comes in one go is one go.</summary>
    static readonly TimeSpan Calm = TimeSpan.FromSeconds(2);
    /// <summary>A list that shows more, or something else, now that all of it is saved. Its own word, so an app that doesn't know it does nothing.</summary>
    public const string Lists = "lists";

    /// <summary>Somebody has a list that lacks something. Once it is saved and nothing new comes, the pages that are open hear it, one time.</summary>
    async Task Tell()
    {
        while (true)
        {
            try
            {
                await Settled().WaitAsync(over.Token);
                await Task.Delay(Calm, over.Token);
            }
            catch (OperationCanceledException) { return; }

            lock (unsaved)
                if (unsaved.Count == 0 && Stopwatch.GetElapsedTime(heard) >= Calm)
                {
                    // From here on whoever comes waits again, and is told again when that isn't enough
                    late = missed = false;
                    break;
                }
        }

        await live.Changed(Lists);
    }

    async Task Save()
    {
        NoWait();
        while (true)
        {
            Said[] all;
            lock (unsaved)
            {
                all = [.. unsaved.Values];
                if (all.Length == 0 || over.IsCancellationRequested) { saving = false; return; }
            }

            void Done()
            {
                lock (unsaved) foreach (var one in all) if (unsaved.GetValueOrDefault(one.Path) == one) unsaved.Remove(one.Path);
                foreach (var one in all) one.Saved.TrySetResult();
            }

            try
            {
                await Save(all, over.Token);
                slow = late = false;
                Done();
            }
            catch (Exception e)
            {
                // While others write it stays here and is tried again. Anything else wouldn't work the next time either, and then movo asks TMDB again one day
                if (!e.Busy())
                {
                    if (!over.IsCancellationRequested) log.LogWarning("movo couldn't save what TMDB said: {Error}", e.GetType().Name);
                    Done();
                }
                else try { await Task.Delay(TimeSpan.FromSeconds(5), over.Token); } catch (OperationCanceledException) { }
            }
        }
    }

    async Task Save(IReadOnlyList<Said> all, CancellationToken cancel)
    {
        await writing.WaitAsync(cancel);
        try
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            foreach (var one in all)
            {
                async Task Put(string at, string json)
                {
                    if (await db.Set<Answer>().FindAsync([at], cancel) is { } row) (row.Json, row.At) = (json, one.At);
                    else db.Add(new Answer { Key = at, Json = json, At = one.At });
                }

                await Put(one.Path, one.Json);
                if (one.People is { TitleId: { } titleId, All: { } crowd }) await Put(Folk.Key(titleId), JsonSerializer.Serialize(crowd, Snake));
            }

            var faces = new Dictionary<int, string?>();
            foreach (var one in all.OrderBy(o => o.At)) foreach (var (id, path) in one.People?.Faces ?? new Dictionary<int, string?>()) faces[id] = path;
            if (faces.Count > 0) await Look(db, faces, all.Max(o => o.At), cancel);

            var titles = all.OrderBy(o => o.At).SelectMany(o => o.About).GroupBy(k => k.Id).ToDictionary(g => g.Key, g => g.Last());
            foreach (var old in await db.Set<Known>().Where(k => titles.Keys.Contains(k.Id)).ToListAsync(cancel))
            {
                titles.Remove(old.Id, out var k);
                (old.Name, old.Year, old.Overview, old.Rating, old.Genres, old.Poster, old.Backdrop, old.At) = (k!.Name, k.Year, k.Overview, k.Rating, k.Genres, k.Poster, k.Backdrop, k.At);
            }

            foreach (var k in titles.Values) db.Add(Of(k));
            await db.SaveChangesAsync(cancel);
        }
        finally { writing.Release(); }

        // The one in memory belongs to whoever asked
        static Known Of(Known k) => new() { Id = k.Id, Kind = k.Kind, Name = k.Name, Year = k.Year, Overview = k.Overview, Rating = k.Rating, Genres = k.Genres, Poster = k.Poster, Backdrop = k.Backdrop, At = k.At };
    }

    Said? Waiting(Func<Said, bool> which) { lock (unsaved) return unsaved.Count == 0 ? null : unsaved.Values.Where(which).MaxBy(f => f.At); }

    /// <summary>What was said about these titles and isn't in the database yet.</summary>
    public IReadOnlyList<Known> Unsaved(IReadOnlyCollection<string> ids)
    {
        lock (unsaved) if (unsaved.Count == 0) return [];
        var some = ids.ToHashSet();
        return [.. Unsaved().Where(k => some.Contains(k.Id)).GroupBy(k => k.Id).Select(g => g.Last())];
    }

    /// <summary>All that was said and isn't in the database yet, the oldest first. A title can be in it more than once.</summary>
    public IReadOnlyList<Known> Unsaved() { lock (unsaved) return [.. unsaved.Values.OrderBy(f => f.At).SelectMany(f => f.About)]; }

    public Task<Dictionary<string, Known>> Known(IReadOnlyCollection<string> ids, CancellationToken cancel) => Known(ids, k => k, k => k.Id, cancel);

    /// <summary>What movo knows about these titles, also what isn't saved yet. Whoever has the numbers asks here, and waits for nothing.</summary>
    public async Task<Dictionary<string, T>> Known<T>(IReadOnlyCollection<string> ids, Expression<Func<Known, T>> what, Func<T, string> id, CancellationToken cancel)
    {
        NoWait();
        await using var db = await dbs.CreateDbContextAsync(cancel);
        // All ids go as one value. One by one the database can only take so many, and ten thousand of them take six times as long
        string[] all = [.. ids.Distinct()];
        var known = (await db.Set<Known>().AsNoTracking().Where(k => EF.Parameter(all).Contains(k.Id)).Select(what).ToListAsync(cancel)).ToDictionary(id);
        if (Unsaved(all) is { Count: > 0 } fresh)
        {
            var take = what.Compile();
            foreach (var k in fresh) known[k.Id] = take(k);
        }

        return known;
    }

    /// <summary>Keeps where the pictures of these people are. Most of them are in other titles too, so a row that is right already isn't written again and again.</summary>
    static async Task Look(Db db, IReadOnlyDictionary<int, string?> faces, DateTimeOffset now, CancellationToken cancel)
    {
        var ids = faces.Keys.ToList();
        var had = await db.Set<Face>().Where(f => ids.Contains(f.Id)).ToDictionaryAsync(f => f.Id, cancel);
        foreach (var (id, path) in faces)
            if (!had.TryGetValue(id, out var face)) { if (path is not null) db.Add(new Face { Id = id, Path = path, At = now }); }
            else if (path is null) db.Remove(face);
            else if (face.Path != path || now - face.At > Oldest / 6) (face.Path, face.At) = (path, now);
    }

    /// <summary>Which of these people have a picture, and where it is. Nobody is asked.</summary>
    public async Task<IReadOnlyDictionary<int, string>> Faces(IReadOnlyCollection<int> ids, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var faces = await db.Set<Face>().Where(f => ids.Contains(f.Id)).ToDictionaryAsync(f => f.Id, f => f.Path, cancel);
        lock (unsaved)
            foreach (var (id, path) in unsaved.Values.OrderBy(f => f.At).Where(f => f.People is not null).SelectMany(f => f.People!.Faces).Where(f => ids.Contains(f.Key)))
                if (path is null) faces.Remove(id); else faces[id] = path;
        return faces;
    }

    /// <summary>Everybody in a title, as far as movo has them. Null for one it asked about before it wanted to know.</summary>
    public async Task<Crowd?> Everybody(string titleId, CancellationToken cancel)
    {
        NoWait();
        if (Waiting(f => f.People is { All: not null } p && p.TitleId == titleId) is { } fresh) return fresh.People!.All;
        var key = Folk.Key(titleId);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<Answer>().Where(a => a.Key == key).Select(a => a.Json).FirstOrDefaultAsync(cancel) is { } json ? JsonSerializer.Deserialize<Crowd>(json, Snake) : null;
    }

    /// <summary>Nothing from TMDB stays longer than it allows.</summary>
    public async Task Forget(CancellationToken cancel)
    {
        await writing.WaitAsync(cancel);
        try
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var limit = clock.GetUtcNow() - Oldest;
            await db.Set<Answer>().Where(a => a.At < limit).ExecuteDeleteAsync(cancel);
            await db.Set<Known>().Where(a => a.At < limit).ExecuteDeleteAsync(cancel);
            await db.Set<Face>().Where(a => a.At < limit).ExecuteDeleteAsync(cancel);
        }
        finally { writing.Release(); }
    }

    /// <summary>What movo looked up for names that turned out to be no films. A search is only good for a day anyway. A few at a time, so nobody has to wait.</summary>
    public async Task ForgetSearches(CancellationToken cancel)
    {
        for (var gone = 1; gone > 0;)
        {
            await writing.WaitAsync(cancel);
            try
            {
                await using var db = await dbs.CreateDbContextAsync(cancel);
                gone = await db.Set<Answer>().Where(a => a.Key.CompareTo("search/") > 0 && a.Key.CompareTo("search0") < 0).OrderBy(a => a.Key).Take(200).ExecuteDeleteAsync(cancel);
            }
            finally { writing.Release(); }
            await Task.Delay(gone > 0 ? 10 : 0, cancel);
        }
    }

    // ---------- What movo asks ----------

    const string English = "language=en-US";
    /// <summary>The language movo itself speaks. A title's lettering comes in it, so the letters say the same name as the words beside them.</summary>
    public const string Ours = "en";
    static readonly TimeSpan Day = TimeSpan.FromDays(1);

    static string Kind(TitleKind kind) => kind is TitleKind.Movie ? "movie" : "tv";

    /// <summary>"m-603" is movie 603, "s-1399" is series 1399.</summary>
    public static (TitleKind Kind, int Id) Read(string titleId) =>
        titleId.Length > 2 && titleId[1] == '-' && titleId[0] is 'm' or 's' && int.TryParse(titleId.AsSpan(2), NumberStyles.None, CultureInfo.InvariantCulture, out var id) && titleId[2] != '0'
            ? (titleId[0] == 'm' ? TitleKind.Movie : TitleKind.Series, id) : throw Problem.Missing("movo doesn't know this title.");

    /// <summary>Everything about one title. A series that is running is asked about every day, an old film twice a month.</summary>
    /// <param name="whole">For its page: also what an older movo didn't ask for, and what is said about another country than the home's now.</param>
    /// <param name="again">Asks also when what movo has is still good.</param>
    public async Task<Told<Full>> About(string titleId, CancellationToken cancel, bool whole = false, bool again = false)
    {
        var (kind, id) = Read(titleId);
        var region = whole ? await Region(cancel) : null;
        return await Get<Full>(AboutPath(titleId), f => again || whole && f.Region != region ? TimeSpan.Zero : Fresh(f), f => [f.Known(kind)], async f => f.Trim(region ?? await Region(cancel)), cancel, Question(titleId), f => Folk.Of(f, kind)) ?? throw Problem.Missing("This title is gone from the movie database.");
    }

    readonly ConcurrentDictionary<string, Lazy<Task<Full>>> again = new();

    /// <summary>Asks about a title once more, whoever goes away meanwhile. Ten who want it at the same time make one question.</summary>
    public Task<Full> Again(string titleId) => again.GetOrAdd(titleId, _ => new(() => Task.Run(async () =>
    {
        try { return (await About(titleId, CancellationToken.None, whole: true, again: true)).Value; }
        finally { again.TryRemove(titleId, out var _); }
    }))).Value;

    /// <summary>The pages of these titles that movo has already, however old. Nobody is asked.</summary>
    public Task<IReadOnlyDictionary<string, Full>> Had(IReadOnlyCollection<string> titleIds, CancellationToken cancel) => Had(titleIds, """
        SELECT "Key", "Json" FROM "CatalogueAnswers" WHERE "Key" IN (SELECT value FROM json_each({0}))
        """, cancel);

    /// <summary>The same with nothing in it but how long a title is: its minutes and its seasons. SQLite takes that out, because a page is large and a search can find hundreds of titles.</summary>
    public Task<IReadOnlyDictionary<string, Full>> Lengths(IReadOnlyCollection<string> titleIds, CancellationToken cancel) => Had(titleIds, """
        SELECT "Key", json_object('runtime', json_extract("Json", '$.runtime'), 'episode_run_time', json_extract("Json", '$.episode_run_time'),
            'last_episode_to_air', json_object('runtime', json_extract("Json", '$.last_episode_to_air.runtime')), 'seasons', json_extract("Json", '$.seasons')) AS "Json"
        FROM "CatalogueAnswers" WHERE "Key" IN (SELECT value FROM json_each({0}))
        """, cancel);

    sealed class Piece { public string Key { get; init; } = ""; public string Json { get; init; } = ""; }

    async Task<IReadOnlyDictionary<string, Full>> Had(IReadOnlyCollection<string> titleIds, string sql, CancellationToken cancel)
    {
        if (titleIds.Count == 0) return new Dictionary<string, Full>();
        NoWait();
        var paths = titleIds.Distinct().ToDictionary(AboutPath);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var said = (await db.Database.SqlQueryRaw<Piece>(sql, JsonSerializer.Serialize(paths.Keys)).ToListAsync(cancel)).ToDictionary(a => a.Key, a => a.Json);
        lock (unsaved) foreach (var fresh in unsaved.Values) if (paths.ContainsKey(fresh.Path)) said[fresh.Path] = fresh.Json;
        return said.ToDictionary(a => paths[a.Key], a => JsonSerializer.Deserialize<Full>(a.Value, Snake)!);
    }

    sealed class Count { public string Key { get; init; } = ""; public int? Votes { get; init; } }

    /// <summary>How many people rated these, as far as their pages say. 0 for whatever has no page yet.</summary>
    public async Task<IReadOnlyDictionary<string, int>> Votes(IReadOnlyCollection<string> titleIds, CancellationToken cancel)
    {
        var paths = titleIds.ToDictionary(AboutPath);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var said = (await db.Database.SqlQueryRaw<Count>("""SELECT "Key", json_extract("Json", '$.vote_count') AS "Votes" FROM "CatalogueAnswers" WHERE "Key" IN (SELECT value FROM json_each({0}))""", JsonSerializer.Serialize(paths.Keys)).ToListAsync(cancel)).ToDictionary(c => c.Key, c => c.Votes ?? 0);
        return paths.ToDictionary(p => p.Value, p => said.GetValueOrDefault(p.Key));
    }

    /// <summary>What movo asks since 0.1.1 has more parts. The answers stay where an older movo has put them, or a library of thousands would have to be asked for again at once.</summary>
    static string Question(string titleId) =>
        $"{AboutPath(titleId).Replace(",images&", $",images,{(Read(titleId).Kind is TitleKind.Movie ? "release_dates" : "content_ratings")},watch/providers&", StringComparison.Ordinal)}&include_video_language={string.Join(',', Pages.Languages.Keys)},null";

    public static string AboutPath(string titleId)
    {
        var (kind, id) = Read(titleId);
        return $"{Kind(kind)}/{id}?{English}&append_to_response={(kind is TitleKind.Movie ? "credits" : "aggregate_credits")},videos,external_ids,alternative_titles,translations,images&include_image_language={string.Join(',', Pages.Languages.Keys)},null";
    }

    TimeSpan Fresh(Full f) => f.Running || f.Day(f.ReleaseDate ?? f.FirstAirDate) is not { } day || day > DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime.AddDays(-60)) ? Day : 14 * Day;

    /// <param name="words">For the page: also what happens in each episode, which an older movo didn't keep.</param>
    public Task<Told<SeasonAnswer>?> Season(string titleId, int season, CancellationToken cancel, bool words = false) =>
        Season(titleId, season, null, cancel, words);

    /// <summary>Many of them, with one look at what is kept.</summary>
    public async Task<IReadOnlyDictionary<SeasonRef, SeasonAnswer?>> Seasons(IReadOnlyCollection<SeasonRef> seasons, CancellationToken cancel)
    {
        var had = await Kept(seasons.Select(s => SeasonPath(s.TitleId, s.Season)), cancel);
        return await Each(seasons.Distinct(), async s => (await Season(s.TitleId, s.Season, had, cancel))?.Value);
    }

    Task<Told<SeasonAnswer>?> Season(string titleId, int season, IReadOnlyDictionary<string, Answer>? had, CancellationToken cancel, bool words = false) =>
        Get<SeasonAnswer>(SeasonPath(titleId, season), s => words && !s.Said ? TimeSpan.Zero : Day * 2, null, s => Task.FromResult(s.Trim()), cancel, had: had);

    static string SeasonPath(string titleId, int season) => $"tv/{Read(titleId).Id}/season/{season}?{English}";

    public async Task<Told<List<Item>>> Search(TitleKind? kind, string words, int? year, int page, CancellationToken cancel) => List(await Look(kind is { } k ? Kind(k) : "multi", words, year, page, cancel));

    /// <summary>Where is "movie", "tv", "person", or "multi" for all of them.</summary>
    public async Task<Told<PageAnswer>> Look(string where, string words, int? year, int page, CancellationToken cancel) => await Get<PageAnswer>(
        $"search/{where}?{English}&include_adult=false&page={page}&query={Uri.EscapeDataString(words)}{(year is { } y ? where == "tv" ? $"&first_air_date_year={y}" : $"&year={y}" : "")}",
        _ => Day, p => p.Titles(where switch { "movie" => TitleKind.Movie, "tv" => TitleKind.Series, _ => null }), null, cancel) ?? new(new(), null);

    public async Task<Told<PageAnswer>> Discover(TitleKind kind, string filters, CancellationToken cancel) =>
        await Get<PageAnswer>($"discover/{Kind(kind)}?{English}&include_adult=false{filters}", _ => Day, p => p.Titles(kind), null, cancel) ?? new(new(), null);

    /// <summary>The first page keeps the question it always had, so Home and the row's own page share one answer.</summary>
    static string Later(int page) => page > 1 ? $"&page={page}" : "";

    public async Task<Told<PageAnswer>> Trending(CancellationToken cancel, int page = 1) => await Get<PageAnswer>($"trending/all/week?{English}{Later(page)}", _ => Day / 2, p => p.Titles(null), null, cancel) ?? new(new(), null);

    public async Task<Told<PageAnswer>> Popular(TitleKind kind, CancellationToken cancel, int page = 1) => await Get<PageAnswer>($"{Kind(kind)}/popular?{English}{Later(page)}", _ => Day, p => p.Titles(kind), null, cancel) ?? new(new(), null);

    public async Task<Told<PageAnswer>> Like(string titleId, CancellationToken cancel) =>
        await Get<PageAnswer>($"{Kind(Read(titleId).Kind)}/{Read(titleId).Id}/recommendations?{English}", _ => Day * 7, p => p.Titles(Read(titleId).Kind), null, cancel) ?? new(new(), null);

    /// <summary>The films that belong together.</summary>
    public async Task<Told<Saga>> Collection(int id, CancellationToken cancel) =>
        await Get<Saga>($"collection/{id}?{English}", _ => Day * 7, s => (s.Parts ?? []).Select(p => p.Known(TitleKind.Movie)).OfType<Known>(), null, cancel) ?? throw Problem.Missing("The movie database doesn't know this collection any more.");

    public async Task<Told<MakerAnswer>> Maker(int id, CancellationToken cancel) =>
        await Get<MakerAnswer>($"person/{id}?{English}&append_to_response=combined_credits", p => p.Parts is null || p.Biography is null ? TimeSpan.Zero : Day * 7, p => p.Titles().Select(i => i.Known(null)!), p => Task.FromResult(p.Trim()), cancel, null, p => new(null, null, new Dictionary<int, string?> { [p.Id] = p.ProfilePath })) ?? throw Problem.Missing("The movie database doesn't know this person any more.");

    /// <summary>The titles with this number at IMDb or TheTVDB.</summary>
    public async Task<string?> Find(string number, bool imdb, TitleKind kind, CancellationToken cancel) =>
        (await Get<FindAnswer>($"find/{Uri.EscapeDataString(number)}?{English}&external_source={(imdb ? "imdb_id" : "tvdb_id")}", _ => Day * 14, null, null, cancel))?.Value is { } found
        && (kind is TitleKind.Movie ? found.MovieResults : found.TvResults) is [var first, ..] ? $"{(kind is TitleKind.Movie ? 'm' : 's')}-{first.Id}" : null;

    /// <summary>The streaming services of a country. TMDB has this from JustWatch, and movo says so.</summary>
    public async Task<IReadOnlyList<Choice>> Services(string region, CancellationToken cancel) =>
        [.. ((await Get<ServicesAnswer>($"watch/providers/movie?{English}&watch_region={region}", _ => Day * 7, null, null, cancel))?.Value.Results ?? []).OrderBy(s => s.DisplayPriority).Take(40).Select(s => new Choice(s.ProviderId.ToString(CultureInfo.InvariantCulture), s.ProviderName ?? ""))];

    static Told<List<Item>> List(Told<PageAnswer>? told) => new(told?.Value.Results ?? [], told?.OldSince);
}

// ---------- The answers, only what movo reads. Anything can be missing ----------

public sealed record Genre(int Id, string? Name);

public sealed record Item(int Id)
{
    public string? MediaType { get; init; }
    public string? Title { get; init; }
    public string? Name { get; init; }
    public string? OriginalTitle { get; init; }
    public string? OriginalName { get; init; }
    public string? Overview { get; init; }
    public string? ReleaseDate { get; init; }
    public string? FirstAirDate { get; init; }
    public double? VoteAverage { get; init; }
    public int? VoteCount { get; init; }
    public double? Popularity { get; init; }
    public List<int>? GenreIds { get; init; }
    public string? PosterPath { get; init; }
    public string? BackdropPath { get; init; }
    public bool Adult { get; init; }
    public List<Item>? KnownFor { get; init; }
    public int? Order { get; init; }
    /// <summary>Only in what somebody made or plays in.</summary>
    public string? Character { get; init; }
    public string? Job { get; init; }

    public TitleKind? Kind => MediaType switch { "movie" => TitleKind.Movie, "tv" => TitleKind.Series, _ => null };
    public string Shown => Title ?? Name ?? "";
    public int? Year => Dates.Of(ReleaseDate ?? FirstAirDate)?.Year;

    /// <summary>Null for a person, and for what movo doesn't show.</summary>
    public Known? Known(TitleKind? asked) => (asked ?? Kind) is { } kind && Id > 0 && Shown.Length > 0 && !Adult
        ? new() { Id = $"{(kind is TitleKind.Movie ? 'm' : 's')}-{Id}", Kind = kind, Name = Shown, Year = Year, Overview = Overview ?? "", Rating = Dates.Rating(VoteAverage, VoteCount), Genres = Genres.Names(GenreIds ?? []), Poster = PosterPath, Backdrop = BackdropPath,
            Names = (OriginalTitle ?? OriginalName) is { Length: > 0 } o && o != Shown ? [o] : [], Votes = VoteCount ?? 0, Released = Dates.Of(ReleaseDate) } : null;
}

public sealed record PageAnswer
{
    public int Page { get; init; }
    public int TotalPages { get; init; }
    public int TotalResults { get; init; }
    public List<Item>? Results { get; init; }

    public IEnumerable<Known> Titles(TitleKind? kind) => (Results ?? []).Select(r => r.Known(kind)).OfType<Known>();
}

public sealed record FindAnswer(List<Item>? MovieResults, List<Item>? TvResults);

public sealed record Service(int ProviderId, string? ProviderName, int DisplayPriority);
public sealed record ServicesAnswer(List<Service>? Results);

public sealed record MakerCredits(List<Item>? Cast, List<Item>? Crew);
public sealed record MakerAnswer(int Id, string? Name, MakerCredits? CombinedCredits)
{
    public string? ProfilePath { get; init; }
    public string? KnownForDepartment { get; init; }
    /// <summary>What movo makes of it. Null in an answer from before it did.</summary>
    public Dictionary<string, string>? Parts { get; init; }
    public string? Does { get; init; }
    /// <summary>In English, as everything movo shows. Empty when nobody has written one, and null in an answer from before movo kept it.</summary>
    public string? Biography { get; init; }

    /// <summary>Paragraphs with an empty line between them, however they were written down. No word is taken out: some texts name their source and its licence in the last sentence, and that has to stay.</summary>
    static string Plain(string? text) => string.Join("\n\n", (text ?? "").Split(['\r', '\n', '\u2028', '\u2029'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));

    /// <summary>The best known first, without the talk shows somebody was a guest in.</summary>
    public IEnumerable<Item> Titles() => (CombinedCredits?.Cast ?? []).Concat(CombinedCredits?.Crew ?? []).Where(i => i.Known(null) is not null && !(i.GenreIds ?? []).Any(g => g is 10767 or 10763)).DistinctBy(i => (i.Kind, i.Id)).OrderByDescending(i => i.VoteCount ?? 0);
    public MakerAnswer Trim()
    {
        var titles = Titles().Take(60).ToList();
        return this with { CombinedCredits = new([.. titles.Select(i => i with { Character = null, Job = null })], null), Parts = Folk.Parts(CombinedCredits, titles), Does = Folk.Does(KnownForDepartment, CombinedCredits), Biography = Plain(Biography), ProfilePath = null, KnownForDepartment = null };
    }
}

public sealed record Part(string? Character) { public int? EpisodeCount { get; init; } }
public sealed record Work(string? Job, int? EpisodeCount);
/// <summary>A series says for each of its people in how many episodes they were what: Roles and Jobs. A film has one Character or one Job in a line.</summary>
public sealed record Player(int Id, string? Name, string? Character, string? Job, int? Order, List<Part>? Roles)
{
    public string? ProfilePath { get; init; }
    public List<Work>? Jobs { get; init; }
}
public sealed record Credits(List<Player>? Cast, List<Player>? Crew);
public sealed record Video(string? Site, string? Type, string? Key, bool Official)
{
    public string? Name { get; init; }
    [JsonPropertyName("iso_639_1")] public string? Language { get; init; }
}
public sealed record Videos(List<Video>? Results);
public sealed record Elsewhere(string? ImdbId, int? TvdbId);
public sealed record Named(string? Name);
public sealed record Saga(int Id, string? Name, List<Item>? Parts);
/// <summary>A film has a list of its releases in each country, and a series one word.</summary>
public sealed record Release(string? Certification, int Type) { public JsonElement? Descriptors { get; init; } }
public sealed record ForCountry([property: JsonPropertyName("iso_3166_1")] string? Country, List<Release>? ReleaseDates, string? Rating)
{
    public JsonElement? Descriptors { get; init; }

    /// <summary>In the cinema first (3), and then whatever else came out.</summary>
    public string? Label => (Rating ?? ReleaseDates?.Where(r => !string.IsNullOrWhiteSpace(r.Certification)).OrderBy(r => r.Type is 3 ? 0 : 1).FirstOrDefault()?.Certification)?.Trim() is { Length: > 0 and < 20 } label ? label : null;
}
public sealed record Countries(List<ForCountry>? Results);
/// <summary>What could upset somebody, in the movie database's own words. Many titles have nothing, and movo doesn't ask anybody else.</summary>
static class Upsets
{
    /// <summary>Everybody can write there, and movo's pages are in English. So only those who write English count, the first of them that says anything.</summary>
    static readonly string[] English = ["US", "GB", "IE", "CA", "AU", "NZ"];

    /// <summary>The letters that American television shows beside its rating.</summary>
    static string? Of(string? word) => word?.Trim().TrimEnd('.') switch
    {
        "V" => "Violence", "FV" => "Fantasy violence", "L" => "Strong language", "S" => "Sexual scenes", "D" => "Suggestive dialogue",
        { Length: > 2 and <= 60 } w when w.Any(char.IsLetter) && !w.Any(char.IsControl) => char.ToUpperInvariant(w[0]) + w[1..], _ => null,
    };

    /// <summary>It is a list of words as far as anybody has written down. Whatever else it is, the title still comes.</summary>
    static IEnumerable<string?> Words(JsonElement? some) => some is { ValueKind: JsonValueKind.Array } list ? list.EnumerateArray().Where(w => w.ValueKind is JsonValueKind.String).Select(w => w.GetString()) : [];

    public static List<string> In(IEnumerable<ForCountry> all) => English.Select(c => all.Where(r => r.Country == c).SelectMany(r => Words(r.Descriptors).Concat((r.ReleaseDates ?? []).SelectMany(d => Words(d.Descriptors))))
        .Select(Of).OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToList()).FirstOrDefault(l => l.Count > 0) ?? [];
}
public sealed record Rated(string Label, string Country);
public sealed record Offers(List<Service>? Flatrate, List<Service>? Free, List<Service>? Ads);
public sealed record Providers(Dictionary<string, Offers?>? Results);
public sealed record OtherName(string? Title);
public sealed record OtherNames(List<OtherName>? Titles, List<OtherName>? Results);
public sealed record Lettering(string? FilePath, [property: JsonPropertyName("iso_639_1")] string? Language, int Width, double VoteAverage, int VoteCount);
public sealed record Letterings(List<Lettering>? Logos)
{
    /// <summary>Wide pictures. movo keeps the names of a few, in <see cref="Full.Scenes"/>.</summary>
    public List<Lettering>? Backdrops { get; init; }

    /// <summary>One for each language. A PNG is shown as it is, a drawing has to be turned into one first.</summary>
    public Letterings Trim() => new([.. (Logos ?? []).Where(l => l.FilePath is not null).GroupBy(l => l.Language).Select(g => g.OrderByDescending(l => l.FilePath!.EndsWith(".png", StringComparison.Ordinal)).ThenByDescending(l => l.VoteAverage).ThenByDescending(l => l.VoteCount).First())]);
}
public sealed record Translated(string? Title, string? Name);
public sealed record Translation(Translated? Data);
public sealed record Translations([property: JsonPropertyName("translations")] List<Translation>? All);
public sealed record SeasonPart(int SeasonNumber, int EpisodeCount, string? AirDate);
public sealed record Episode(int SeasonNumber, int EpisodeNumber, string? Name, string? AirDate, int? Runtime, string? StillPath) { public string? Overview { get; init; } }
public sealed record SeasonAnswer(List<Episode>? Episodes)
{
    const int Most = 700;
    /// <summary>Whether movo wanted to know what happens in them when it asked.</summary>
    public bool Said { get; init; }

    public SeasonAnswer Trim() => this with { Said = true, Episodes = [.. (Episodes ?? []).Select(e => e with { Overview = Short(e.Overview) })] };

    /// <summary>A few people write half a page about an episode. That ends after a whole sentence, or after a whole word.</summary>
    static string? Short(string? text)
    {
        if (text?.Trim() is not { Length: > 0 } all) return null;
        if (all.Length <= Most) return all;
        var end = Math.Max(all.LastIndexOf(". ", Most, StringComparison.Ordinal), Math.Max(all.LastIndexOf("! ", Most, StringComparison.Ordinal), all.LastIndexOf("? ", Most, StringComparison.Ordinal)));
        return end > Most / 3 ? all[..(end + 1)] : $"{all[..(all.LastIndexOf(' ', Most) is > 0 and var space ? space : Most)].TrimEnd(',', ';', ':', ' ')}…";
    }
}

public sealed record Full(int Id)
{
    public string? Title { get; init; }
    public string? Name { get; init; }
    public string? OriginalTitle { get; init; }
    public string? OriginalName { get; init; }
    public string? OriginalLanguage { get; init; }
    public string? Overview { get; init; }
    public string? ReleaseDate { get; init; }
    public string? FirstAirDate { get; init; }
    public string? LastAirDate { get; init; }
    public int? Runtime { get; init; }
    public List<int>? EpisodeRunTime { get; init; }
    public List<Genre>? Genres { get; init; }
    public double? VoteAverage { get; init; }
    public int? VoteCount { get; init; }
    public string? Status { get; init; }
    public string? PosterPath { get; init; }
    public string? BackdropPath { get; init; }
    public List<SeasonPart>? Seasons { get; init; }
    public List<Player>? CreatedBy { get; init; }
    public Episode? NextEpisodeToAir { get; init; }
    public Episode? LastEpisodeToAir { get; init; }
    public Credits? Credits { get; init; }
    public Credits? AggregateCredits { get; init; }
    public Videos? Videos { get; init; }
    public Elsewhere? ExternalIds { get; init; }
    public OtherNames? AlternativeTitles { get; init; }
    public Translations? Translations { get; init; }
    public Letterings? Images { get; init; }
    public string? Tagline { get; init; }
    public List<Named>? ProductionCountries { get; init; }
    public List<Named>? ProductionCompanies { get; init; }
    public List<Named>? Networks { get; init; }
    public Saga? BelongsToCollection { get; init; }
    public Countries? ReleaseDates { get; init; }
    public Countries? ContentRatings { get; init; }
    [JsonPropertyName("watch/providers")] public Providers? Providers { get; init; }

    /// <summary>What movo keeps of the last three, and for which country. Null in an answer from before movo asked for them.</summary>
    public string? Region { get; init; }
    public Rated? Age { get; init; }
    public List<Service>? Streams { get; init; }
    /// <summary>What could upset somebody. Empty when nobody says anything, and null in an answer from before movo asked.</summary>
    public List<string>? Warnings { get; init; }
    /// <summary>What else there is to watch beside the trailers, and wide pictures without any words on them, the best liked first. They came together with the warnings.</summary>
    public List<Video>? Extras { get; init; }
    public List<string>? Scenes { get; init; }

    /// <summary>How many people movo keeps of it, beside this answer. Null in one from before it did.</summary>
    public int? Everybody { get; init; }

    public string Shown => Title ?? Name ?? "";
    public string Original => OriginalTitle ?? OriginalName ?? Shown;
    public DateOnly? Released => Day(ReleaseDate ?? FirstAirDate);
    public bool Running => Status is "Returning Series" or "In Production" or "Planned" or "Pilot";
    public DateOnly? Day(string? text) => Dates.Of(text);

    /// <summary>What it is called elsewhere. A file can have any of these names.</summary>
    public IReadOnlyList<string> Others => [.. (AlternativeTitles?.Titles ?? AlternativeTitles?.Results ?? []).Select(t => t.Title).Concat((Translations?.All ?? []).Select(t => t.Data?.Title ?? t.Data?.Name)).OfType<string>().Where(n => n.Length > 0 && n != Shown && n != Original).Distinct()];

    /// <summary>Its name in its own lettering: in this language, or in English, or in the title's own, or in none.</summary>
    public Lettering? Lettering(string language) => new[] { language, "en", OriginalLanguage, null }.Select(l => Images?.Logos?.FirstOrDefault(x => x.Language == l)).FirstOrDefault(x => x is not null);

    public Known Known(TitleKind kind) => new()
    {
        Id = $"{(kind is TitleKind.Movie ? 'm' : 's')}-{Id}", Kind = kind, Name = Shown, Year = Released?.Year, Overview = Overview ?? "", Rating = Dates.Rating(VoteAverage, VoteCount),
        Genres = Catalogue.Genres.Names((Genres ?? []).Select(g => g.Id)), Poster = PosterPath, Backdrop = BackdropPath, Names = [.. new[] { Original }.Concat(Others).Where(n => n != Shown)], Votes = VoteCount ?? 0, Released = kind is TitleKind.Movie ? Released : null,
    };

    /// <summary>A famous film has hundreds of names in its credits, and a list of services for a hundred countries. movo keeps a few, and one country.</summary>
    public Full Trim(string region) => Folk.Few(this) with
    {
        Everybody = Folk.Of(this, Title is null ? TitleKind.Series : TitleKind.Movie).All!.Count, NextEpisodeToAir = NextEpisodeToAir is { } n ? n with { Overview = null } : null, LastEpisodeToAir = LastEpisodeToAir is { } l ? l with { Overview = null } : null,
        Extras = Beside(), Scenes = [.. (Images?.Backdrops ?? []).Where(b => b is { Language: null, FilePath: not null } && b.FilePath != BackdropPath).OrderByDescending(b => b.VoteAverage).ThenByDescending(b => b.VoteCount).Select(b => b.FilePath!).Distinct().Take(4)],
        // Three of each language, because everybody's browser has its own
        Videos = new([.. (Videos?.Results ?? []).Where(v => v is { Site: "YouTube", Type: "Trailer" }).GroupBy(v => v.Language).SelectMany(g => g.OrderByDescending(v => v.Official).Take(3))]),
        ProductionCountries = Few(ProductionCountries, 4), ProductionCompanies = Few(ProductionCompanies, 3), Networks = Few(Networks, 3), BelongsToCollection = BelongsToCollection is { } saga ? saga with { Parts = null } : null,
        ReleaseDates = null, ContentRatings = null, Providers = null, Region = region, Age = Printed(region), Streams = Streamed(region), Warnings = Upsets.In(ReleaseDates?.Results ?? ContentRatings?.Results ?? []),
        AlternativeTitles = new([.. Others.Take(60).Select(n => new OtherName(n))], null), Translations = null, Images = Images?.Trim(),
    };

    /// <summary>Teasers, clips and all the others. A famous film has a hundred of them, so of most languages only three stay.</summary>
    List<Video> Beside() => [.. (Videos?.Results ?? []).Where(v => v is { Site: "YouTube", Type: not "Trailer" }).GroupBy(v => v.Language).SelectMany(g => g.OrderByDescending(v => v.Official).Take(g.Key is null or "en" || g.Key == OriginalLanguage ? 10 : 3))];

    static List<Named> Few(List<Named>? all, int count) => [.. (all ?? []).Where(n => n.Name is { Length: > 0 }).DistinctBy(n => n.Name).Take(count)];

    /// <summary>What is printed on it in this country. Many countries have nothing at TMDB, and then what the United States say is better than nothing.</summary>
    Rated? Printed(string region)
    {
        var all = ReleaseDates?.Results ?? ContentRatings?.Results ?? [];
        return new[] { region, "US" }.Select(c => all.Where(r => r.Country == c).Select(r => r.Label).FirstOrDefault(l => l is not null) is { } label ? new Rated(label, c) : null).FirstOrDefault(r => r is not null);
    }

    /// <summary>With a subscription first, then for nothing, then with ads. What has to be bought or rented for itself isn't in it.</summary>
    List<Service> Streamed(string region) => Providers?.Results?.GetValueOrDefault(region) is { } here
        ? [.. new[] { here.Flatrate, here.Free, here.Ads }.SelectMany(l => (l ?? []).OrderBy(s => s.DisplayPriority)).Where(s => s.ProviderName is { Length: > 0 }).DistinctBy(s => s.ProviderId).Take(8)] : [];
}

static class Dates
{
    public static DateOnly? Of(string? text) => DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
    public static double? Rating(double? average, int? votes) => votes > 0 && average is > 0 and <= 10 ? Math.Round(average.Value, 1) : null;
}

/// <summary>TMDB numbers genres differently for movies and series. In movo one name stands for both.</summary>
public static class Genres
{
    static readonly (string Name, int Movie, int Series)[] All =
    [
        ("Action", 28, 10759), ("Adventure", 12, 10759), ("Animation", 16, 16), ("Comedy", 35, 35), ("Crime", 80, 80), ("Documentary", 99, 99), ("Drama", 18, 18), ("Family", 10751, 10751), ("Fantasy", 14, 10765),
        ("History", 36, 0), ("Horror", 27, 0), ("Kids", 0, 10762), ("Music", 10402, 0), ("Mystery", 9648, 9648), ("Reality", 0, 10764), ("Romance", 10749, 0), ("Sci-fi", 878, 10765), ("Soap", 0, 10766), ("Talk", 0, 10767),
        ("Thriller", 53, 0), ("War", 10752, 10768), ("Western", 37, 37),
    ];

    /// <summary>TMDB's own English names, by number, so they stay the same whatever language the rest is in. Tags and folder rules depend on them.</summary>
    static readonly Dictionary<int, string> English = new()
    {
        [28] = "Action", [12] = "Adventure", [16] = "Animation", [35] = "Comedy", [80] = "Crime", [99] = "Documentary", [18] = "Drama", [10751] = "Family", [14] = "Fantasy", [36] = "History", [27] = "Horror", [10402] = "Music",
        [9648] = "Mystery", [10749] = "Romance", [878] = "Science Fiction", [10770] = "TV Movie", [53] = "Thriller", [10752] = "War", [37] = "Western", [10759] = "Action & Adventure", [10762] = "Kids", [10763] = "News",
        [10764] = "Reality", [10765] = "Sci-Fi & Fantasy", [10766] = "Soap", [10767] = "Talk", [10768] = "War & Politics",
    };

    public static IReadOnlyList<string> Official(IEnumerable<Genre> genres) => [.. genres.Select(g => English.GetValueOrDefault(g.Id) ?? g.Name).OfType<string>()];

    /// <summary>The same from the short names movo keeps for its cards. Those leave out TV Movie and News.</summary>
    public static IReadOnlyList<string> Official(IEnumerable<string> names, TitleKind kind) => [.. names.Select(n => English.GetValueOrDefault(Number(n, kind)) ?? n)];

    public static readonly IReadOnlyList<string> Filters = [.. All.Where(g => g.Name is not ("Talk" or "Soap")).Select(g => g.Name)];

    public static IReadOnlyList<string> Names(IEnumerable<int> ids) => [.. ids.Select(id => id switch { 10759 => "Action", 10765 => "Sci-fi", _ => All.FirstOrDefault(g => g.Movie == id || g.Series == id).Name }).OfType<string>().Distinct().Take(3)];

    /// <summary>0 when this kind of title has no such genre.</summary>
    public static int Number(string name, TitleKind kind) => All.FirstOrDefault(g => g.Name == name) is { Name: not null } g ? kind is TitleKind.Movie ? g.Movie : g.Series : 0;
}
