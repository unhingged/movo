using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

public sealed class OpenSubtitlesAccount
{
    public string? User { get; set; }
    /// <summary>All three locked. The key is the one somebody put in, and null when movo was given one at the start.</summary>
    public string? Key { get; set; }
    public string? Password { get; set; }
    public string? Token { get; set; }
    /// <summary>The address it told movo to use. One of its own, or null for the ordinary one.</summary>
    public string? At { get; set; }
    public int? Left { get; set; }
    public int? Most { get; set; }
    public DateTimeOffset? GoesOnAt { get; set; }
    public DateTimeOffset? RefusedAt { get; set; }
    /// <summary>What it refused was the key, and not the name or the password.</summary>
    public bool KeyRefused { get; set; }
}

/// <summary>The last account, for ten minutes.</summary>
public sealed class OpenSubtitlesBefore
{
    public OpenSubtitlesAccount? Account { get; set; }
    public DateTimeOffset At { get; set; }
}

/// <summary>
/// OpenSubtitles.com, as its public documentation describes it. It wants a key and a sign-in. The key is given when movo is started, or whoever runs movo puts one in together with their account. Only the numbers the service says about
/// the account are ever shown or trusted, because its own pages don't agree about them.
/// </summary>
sealed class OpenSubtitles(IHttpClientFactory clients, IConfiguration config, Secrets secrets, IDbContextFactory<Db> dbs, Store store, Live live, TimeProvider clock, ILogger<OpenSubtitles> log) : ISite
{
    public const string Client = "opensubtitles", Setting = "MOVO_OPENSUBTITLES_KEY";
    const string Prefix = "opensubtitles:", Agent = "movo", Login = "login", OnlyKey = "infos/formats";
    /// <summary>A film can have hundreds of subtitles, and each comes with a few hundred words about it.</summary>
    const int LargestAnswer = 4 << 20;
    static readonly TimeSpan Pause = TimeSpan.FromMinutes(30), Fresh = TimeSpan.FromHours(1), KeyPause = TimeSpan.FromHours(6);

    readonly Uri home = new((config["Outside:OpenSubtitles"] ?? "https://api.opensubtitles.com/api/v1").TrimEnd('/') + "/");
    readonly ConcurrentDictionary<string, (DateTimeOffset Until, OpenSubtitlesAccount Account)> tickets = new();
    readonly SemaphoreSlim turn = new(1), account = new(1);
    DateTimeOffset? awaySince, awayUntil, keyAgainAt;
    long lastAt;

    public string Name => "OpenSubtitles.com";
    public SubtitleCredit Credit { get; } = new("Subtitles provided by", "OpenSubtitles.com", "https://opensubtitles.com");
    string? Given => config[Setting]?.Trim() is { } key && IsKey(key) ? key : null;
    public bool Fixed => Given is not null;
    string? Key(OpenSubtitlesAccount a) => Given ?? (a.Key is { } locked ? secrets.Open(locked) : null);
    /// <summary>They don't say what a key looks like, so this only leaves out what can't be one.</summary>
    public static bool IsKey(string key) => key.Length is > 0 and <= 200 && key.All(c => c is > ' ' and < '\u007f');

    DateTimeOffset Now => clock.GetUtcNow();

    /// <summary>At most four questions a second; five are allowed for one home. A test needs no pause.</summary>
    public TimeSpan Apart { get; set; } = TimeSpan.FromMilliseconds(config["Outside:OpenSubtitles"] is null ? 260 : 0);
    /// <summary>A made-up one on this computer or at home takes its place.</summary>
    readonly bool trial = config["Outside:OpenSubtitles"] is not null;

    // ---------- How it stands ----------

    public async Task<SiteState> State(CancellationToken cancel)
    {
        var a = await Account(cancel);
        if (a.User is null) return new(SubtitleService.Off);
        var key = Key(a);
        var shown = Fixed || key is null ? null : Secrets.Mask(key);
        if (a.KeyRefused || key is null) return new(SubtitleService.Refused, a.User, null, a.Most, null, a.RefusedAt, key is null ? null : keyAgainAt ?? Now) { Key = shown, KeyRefused = true };
        if (a.RefusedAt is { } since) return new(SubtitleService.Refused, a.User, null, a.Most, null, since) { Key = shown };
        var (left, goesOn) = a.Left == 0 && a.GoesOnAt <= Now ? (null, null) : (a.Left, a.Left == 0 ? a.GoesOnAt : null);
        return new(awaySince is not null ? SubtitleService.Away : left == 0 ? SubtitleService.UsedUp : SubtitleService.Fine, a.User, left, a.Most, goesOn, awaySince, awayUntil) { Key = shown };
    }

    async Task<OpenSubtitlesAccount> Account(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await new Settings(db).Get<OpenSubtitlesAccount>(cancel);
    }

    async Task Change(Action<OpenSubtitlesAccount> change, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var settings = new Settings(db);
            var a = await settings.Get<OpenSubtitlesAccount>(cancel);
            change(a);
            await settings.Save(a, cancel);
        }, cancel);
        await live.Changed("subtitles", "health");
    }

    // ---------- The account ----------

    public async Task<(string? Ticket, int? Most, Problem? Trouble)> SignIn(string user, string password, string? key, CancellationToken cancel)
    {
        var a = new OpenSubtitlesAccount { User = user, Password = secrets.Lock(password), Key = key is null ? (await Account(cancel)).Key : secrets.Lock(key) };
        if (Key(a) is null) throw new Problem("key", "Put in a key from OpenSubtitles first.", "key");
        try
        {
            if (!await Takes(a, cancel)) throw new SiteTrouble(SubtitleService.Refused, true);
            await Enter(a, cancel, true);
            await Count(a, cancel);
        }
        catch (SiteTrouble t)
        {
            return (null, null, t.Key ? new Problem("key", $"{Name} doesn't accept this key.", "key") : t.Why is SubtitleService.Refused ? new Problem("refused", $"{Name} doesn't accept this name and password.", "password") : new("away", $"{Name} doesn't answer right now. Try again in a few minutes."));
        }

        foreach (var old in tickets.Where(t => t.Value.Until < Now).Select(t => t.Key).ToList()) tickets.TryRemove(old, out _);
        if (tickets.Count > 20) tickets.Clear();
        var ticket = Ids.New();
        tickets[ticket] = (Now + Fresh, a);
        return (ticket, a.Most, null);
    }

    OpenSubtitlesAccount Tried(string ticket) => tickets.TryGetValue(ticket, out var t) && t.Until > Now ? t.Account : throw new Problem("late", "That was too long ago. Try the sign-in again.");

    public async Task<int> Sample(string ticket, Quest quest, CancellationToken cancel) => (await Search(quest, Tried(ticket), cancel)).Count;

    public async Task Keep(string ticket, CancellationToken cancel)
    {
        var a = Tried(ticket);
        await Change(x => (x.User, x.Password, x.Key, x.Token, x.At, x.Left, x.Most, x.GoesOnAt, x.RefusedAt, x.KeyRefused) = (a.User, a.Password, a.Key, a.Token, a.At, a.Left, a.Most, a.GoesOnAt, null, false), cancel);
        Restart();
        tickets.TryRemove(ticket, out _);
    }

    public async Task Forget(CancellationToken cancel)
    {
        var a = await Account(cancel);
        if (a.User is null) return;
        await using (var db = await dbs.CreateDbContextAsync(cancel))
            await db.InTurn(async () =>
            {
                var settings = new Settings(db);
                await settings.Save(new OpenSubtitlesBefore { Account = new() { User = a.User, Password = a.Password, Key = a.Key, Most = a.Most }, At = Now }, cancel);
                await settings.Save(new OpenSubtitlesAccount(), cancel);
            }, cancel);
        Restart();
        // They ask apps to say goodbye. When it doesn't work, the sign-in ends by itself
        if (a.Token is not null)
            try { await Send(HttpMethod.Delete, "logout", a, null, cancel); }
            catch (SiteTrouble) { }
    }

    public async Task Remember(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var settings = new Settings(db);
            var before = await settings.Get<OpenSubtitlesBefore>(cancel);
            if (before.Account is not { } a || Now - before.At > TimeSpan.FromMinutes(10)) throw new Problem("late", "The sign-in is gone by now. Sign in again.");
            await settings.Save(a, cancel);
            await settings.Save(new OpenSubtitlesBefore(), cancel);
        }, cancel);
    }

    /// <summary>The account that was there before is only kept for ten minutes.</summary>
    public async Task Tidy(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var settings = new Settings(db);
            if (await settings.Get<OpenSubtitlesBefore>(cancel) is { Account: not null } b && Now - b.At > TimeSpan.FromMinutes(10)) await settings.Save(new OpenSubtitlesBefore(), cancel);
        }, cancel);
    }

    /// <summary>Whether it takes the key. This is the one question that goes without a sign-in, so a no to it can only be about the key.</summary>
    async Task<bool> Takes(OpenSubtitlesAccount a, CancellationToken cancel)
    {
        try { return (await Send(HttpMethod.Get, OnlyKey, new() { Key = a.Key }, null, cancel)).Status switch { HttpStatusCode.OK => true, HttpStatusCode.Unauthorized => false, _ => throw Gone() }; }
        catch (SiteTrouble t) when (t.Key) { return false; }
    }

    /// <summary>It said no to something else. True when the key is why, and false when movo can't tell.</summary>
    async Task<bool> Barred(OpenSubtitlesAccount a, CancellationToken cancel)
    {
        try { return !await Takes(a, cancel); }
        catch (SiteTrouble) { return false; }
    }

    /// <summary>Signs in. After a no, movo doesn't try the same password again: they ask for that. Taken: the key was tried just now.</summary>
    async Task Enter(OpenSubtitlesAccount a, CancellationToken cancel, bool taken = false)
    {
        var body = new { username = a.User, password = secrets.Open(a.Password!) };
        (a.Token, a.At) = (null, null);
        var (status, said) = await Send(HttpMethod.Post, Login, a, body, cancel);
        if (status is HttpStatusCode.Unauthorized or HttpStatusCode.BadRequest) throw new SiteTrouble(SubtitleService.Refused, !taken && await Barred(a, cancel));
        if (status is not HttpStatusCode.OK || Text(said, "token") is not { Length: > 0 and < 5000 } token || token.Any(c => c is <= ' ' or > '~')) throw Gone();
        a.Token = secrets.Lock(token);
        a.At = Text(said, "base_url") is { } at && Where(at) is { } there && there != home ? there.AbsoluteUri : null;
        if (Has(said, "user", out var user)) a.Most = Number(user, "allowed_downloads") ?? a.Most;
    }

    /// <summary>Only an address of OpenSubtitles itself gets the key and the sign-in. Anything else is as if it had said nothing.</summary>
    Uri? Where(string said)
    {
        if (!Uri.TryCreate(said.Contains("://", StringComparison.Ordinal) ? said : $"https://{said}", UriKind.Absolute, out var at) || at.UserInfo.Length > 0 || !Theirs(at)) return null;
        return new($"{at.GetLeftPart(UriPartial.Authority)}{home.AbsolutePath}");
    }

    /// <summary>With a made-up one, nothing goes to the true one, whatever the made-up one says.</summary>
    bool Theirs(Uri at) => trial ? at.Authority == home.Authority : IsTheirs(at);

    public static bool IsTheirs(Uri at) => at.Scheme == "https" && at.IsDefaultPort && at.UserInfo.Length == 0 && (at.IdnHost.Equals("opensubtitles.com", StringComparison.OrdinalIgnoreCase) || at.IdnHost.EndsWith(".opensubtitles.com", StringComparison.OrdinalIgnoreCase));

    /// <summary>How many are left today.</summary>
    async Task Count(OpenSubtitlesAccount a, CancellationToken cancel)
    {
        var (status, said) = await Send(HttpMethod.Get, "infos/user", a, null, cancel);
        if (status is HttpStatusCode.Unauthorized) throw new SiteTrouble(SubtitleService.Refused);
        if (status is not HttpStatusCode.OK || !Has(said, "data", out var data)) throw Gone();
        (a.Most, a.Left) = (Number(data, "allowed_downloads") ?? a.Most, Number(data, "remaining_downloads"));
        // It only says when it goes on in the answer to a download
        if (a.Left != 0) a.GoesOnAt = null;
        else if (a.GoesOnAt is null || a.GoesOnAt <= Now) a.GoesOnAt = Now + Fresh;
    }

    public async Task Check(CancellationToken cancel)
    {
        var a = await Account(cancel);
        if (a.User is null) return;
        await account.WaitAsync(cancel);
        try
        {
            if (a.KeyRefused && !await Takes(a, cancel)) throw new SiteTrouble(SubtitleService.Refused, true);
            if (a.Token is null || a.RefusedAt is not null) await Enter(a, cancel);
            try { await Count(a, cancel); }
            catch (SiteTrouble t) when (t is { Why: SubtitleService.Refused, Key: false })
            {
                await Enter(a, cancel);
                await Count(a, cancel);
            }

            await Save(a, cancel);
        }
        catch (SiteTrouble t) { await Hear(t, a, cancel); }
        finally { account.Release(); }
    }

    /// <summary>Somebody may have signed in as somebody else while the service was thinking.</summary>
    Task Save(OpenSubtitlesAccount a, CancellationToken cancel)
    {
        Restart();
        return Change(x =>
        {
            if (x.User != a.User || x.Password != a.Password) return;
            (x.Token, x.At, x.Most, x.Left, x.GoesOnAt, x.RefusedAt, x.KeyRefused) = (a.Token, a.At, a.Most, a.Left, a.GoesOnAt, null, false);
        }, cancel);
    }

    async Task Hear(SiteTrouble t, OpenSubtitlesAccount a, CancellationToken cancel)
    {
        if (t.Why is SubtitleService.Away) { (awaySince, awayUntil) = (awaySince ?? Now, Now + Pause); await live.Changed("subtitles", "health"); }
        if (t.Why is not SubtitleService.Refused) return;
        // Asking about a key costs them nothing, and a no may have been a mistake of theirs. A password is never tried again
        if (t.Key) keyAgainAt = Now + KeyPause;
        await Change(x => { if (x.User == a.User && x.Password == a.Password) (x.RefusedAt, x.KeyRefused, x.Token) = (x.RefusedAt ?? Now, t.Key, null); }, cancel);
    }

    /// <summary>With the account as it stands, signed in again once when the last sign-in has run out.</summary>
    async Task<T> With<T>(Func<OpenSubtitlesAccount, Task<T>> ask, CancellationToken cancel)
    {
        await account.WaitAsync(cancel);
        var a = await Account(cancel);
        try
        {
            if (a.User is null) throw new SiteTrouble(SubtitleService.Off);
            if (a.RefusedAt is not null) throw new SiteTrouble(SubtitleService.Refused, a.KeyRefused);
            var again = a.Token is not null;
            if (a.Token is null) { await Enter(a, cancel); await Save(a, cancel); }
            T said;
            try { said = await ask(a); }
            catch (SiteTrouble t) when (t is { Why: SubtitleService.Refused, Key: false } && again)
            {
                await Enter(a, cancel);
                await Save(a, cancel);
                // A new sign-in works, and still it says no: that isn't about the password
                try { said = await ask(a); }
                catch (SiteTrouble x) when (x is { Why: SubtitleService.Refused, Key: false }) { throw Gone(); }
            }

            if (awaySince is not null) { (awaySince, awayUntil) = (null, null); await live.Changed("subtitles", "health"); }
            return said;
        }
        // What was known before isn't news
        catch (SiteTrouble t) when (a.RefusedAt is null) { await Hear(t, a, cancel); throw; }
        finally { account.Release(); }
    }

    // ---------- Looking ----------

    public Task<IReadOnlyList<Offered>> Search(Quest quest, CancellationToken cancel) => With(a => Search(quest, a, cancel), cancel);

    async Task<IReadOnlyList<Offered>> Search(Quest q, OpenSubtitlesAccount a, CancellationToken cancel)
    {
        var found = new List<Offered>();
        var languages = string.Join(',', q.Languages.SelectMany(t => t.Asks).Order(StringComparer.Ordinal));
        if (q.Fingerprint is { } print) found.AddRange((await Ask([("ai_translated", q.All ? null : "exclude"), ("languages", languages), ("moviehash", print), ("query", q.FileName.ToLowerInvariant())])).Where(o => o.Exact));
        else
        {
            var series = q.Kind is TitleKind.Series;
            (string, string?)[] title = q.Tmdb > 0 ? [(series ? "parent_tmdb_id" : "tmdb_id", N(q.Tmdb))] : q.Imdb?.TrimStart('t').TrimStart('0') is { Length: > 0 } imdb ? [(series ? "parent_imdb_id" : "imdb_id", imdb)] : [];
            if (title.Length > 0) found.AddRange(await Ask([("ai_translated", q.All ? null : "exclude"), ("episode_number", series ? N(q.Episode ?? 0) : null), ("languages", languages), ("machine_translated", q.All ? "include" : null), ("season_number", series ? N(q.Season ?? 0) : null), .. title]));
        }

        return [.. found.DistinctBy(o => o.Id)];

        async Task<IReadOnlyList<Offered>> Ask((string Name, string? Value)[] what)
        {
            var path = $"subtitles?{string.Join('&', what.Where(w => w.Value is not null).OrderBy(w => w.Name, StringComparer.Ordinal).Select(w => $"{w.Name}={Uri.EscapeDataString(w.Value!).Replace("%20", "+").Replace("%2C", ",")}"))}";
            var (status, said) = await Send(HttpMethod.Get, path, a, null, cancel);
            if (status is HttpStatusCode.Unauthorized) throw new SiteTrouble(SubtitleService.Refused);
            if (status is not HttpStatusCode.OK || !Has(said, "data", out var all) || all.ValueKind is not JsonValueKind.Array) throw Gone();
            return [.. all.EnumerateArray().Take(500).Select(o => Read(o, q)).OfType<Offered>()];
        }
    }

    static string N(int n) => n.ToString(CultureInfo.InvariantCulture);

    /// <summary>One line of its answer. Whatever is odd about it, it is left out and the others stay.</summary>
    static Offered? Read(JsonElement one, Quest q)
    {
        if (one.ValueKind is not JsonValueKind.Object || !one.TryGetProperty("attributes", out var a) || a.ValueKind is not JsonValueKind.Object) return null;
        if (Tongues.Of(Text(a, "language")) is not { } tongue || !q.Languages.Contains(tongue)) return null;
        if (!a.TryGetProperty("files", out var files) || files.ValueKind is not JsonValueKind.Array || files.GetArrayLength() == 0 || files[0].ValueKind is not JsonValueKind.Object || !(files[0].TryGetProperty("file_id", out var id) && id.TryGetInt64(out var number) && number > 0)) return null;
        var about = a.TryGetProperty("feature_details", out var f) && f.ValueKind is JsonValueKind.Object ? f : default;
        int? About(string name) => about.ValueKind is JsonValueKind.Object ? Number(about, name) : null;
        var (tmdb, season, episode) = q.Kind is TitleKind.Series ? (About("parent_tmdb_id"), About("season_number"), About("episode_number")) : (About("tmdb_id"), null, null);
        return new($"{Prefix}{number}", tongue, Say(Text(a, "release")), Say(Text(files[0], "file_name")))
        {
            Exact = Yes(a, "moviehash_match"), Sounds = Yes(a, "hearing_impaired"), Foreign = Yes(a, "foreign_parts_only"), Machine = Yes(a, "machine_translated") || Yes(a, "ai_translated"), Trusted = Yes(a, "from_trusted"),
            Another = tmdb > 0 && tmdb != q.Tmdb || season is not null && season != q.Season || episode is not null && episode != q.Episode,
            Speed = Real(a, "fps") is > 5 and < 120 and var fps ? fps : null, Taken = Math.Max(0, Number(a, "download_count") ?? 0), Rating = Math.Clamp(Real(a, "ratings") ?? 0, 0, 10), Votes = Math.Max(0, Number(a, "votes") ?? 0),
            Parts = Math.Max(files.GetArrayLength(), Number(a, "nb_cd") ?? 1),
        };
    }

    /// <summary>Only for comparing with this copy, and nobody gets to see it.</summary>
    static string Say(string? text) => text is { Length: > 160 } ? text[..160] : text ?? "";

    // ---------- Taking ----------

    public Task<byte[]> Take(string id, CancellationToken cancel) => With(a => Take(id, a, cancel), cancel);

    async Task<byte[]> Take(string id, OpenSubtitlesAccount a, CancellationToken cancel)
    {
        if (!id.StartsWith(Prefix, StringComparison.Ordinal) || !long.TryParse(id.AsSpan(Prefix.Length), NumberStyles.None, CultureInfo.InvariantCulture, out var number)) throw Problem.Missing("movo doesn't know these subtitles.");
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var taken = await db.Set<TakenRow>().FindAsync([id], cancel);
        // Counted before: the words are still here, or the address where they wait for three hours
        if (taken?.Hash is { } hash && store.Read(hash) is { } here) return here;
        if (taken is { Link: { } link } && Now - taken.At < TimeSpan.FromHours(2.5) && await Fetch(link, cancel) is { } again) return await Keep(again);

        // Another one would be one too many, and they may close accounts that do that
        if (a.Left is 0 or null && (a.GoesOnAt is null || a.GoesOnAt <= Now)) { await Count(a, cancel); await Save(a, cancel); }
        if (a.Left is <= 0) throw new SiteTrouble(SubtitleService.UsedUp);

        var body = new { file_id = number, sub_format = "srt" };
        var (status, said) = await Send(HttpMethod.Post, "download", a, body, cancel);
        if (status is HttpStatusCode.Unauthorized) throw new SiteTrouble(SubtitleService.Refused);
        var left = Number(said, "remaining");
        if (left is not null) a.Left = Math.Max(0, left.Value);
        if (Text(said, "reset_time_utc") is { } reset && DateTimeOffset.TryParse(reset, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) && at > Now && at < Now.AddDays(2)) a.GoesOnAt = at;
        // The documentation doesn't say what comes when nothing is left, so whatever isn't a yes and says that nothing remains is that
        if (status is not HttpStatusCode.OK)
        {
            var enough = status is HttpStatusCode.NotAcceptable || left is <= 0;
            if (enough) (a.Left, a.GoesOnAt) = (0, a.GoesOnAt > Now ? a.GoesOnAt : Now + Fresh);
            if (enough || left is not null) await Save(a, cancel);
            throw enough ? new SiteTrouble(SubtitleService.UsedUp) : (int)status is >= 400 and < 500 and not 429 ? Broken : Gone();
        }

        if (a.Left == 0 && !(a.GoesOnAt > Now)) a.GoesOnAt = Now + Fresh;
        await Save(a, cancel);
        if (Text(said, "link") is not { Length: < 3000 } to || !Uri.TryCreate(to, UriKind.Absolute, out var file) || !Theirs(file)) throw Broken;
        if (taken is null) db.Add(taken = new() { Offer = id });
        (taken.At, taken.Link, taken.Hash) = (Now, to, null);
        await db.SaveChangesAsync(cancel);
        return await Keep(await Fetch(to, cancel) ?? throw Broken);

        async Task<byte[]> Keep(byte[] words)
        {
            (taken!.Hash, taken.Link) = (store.Put(words), null);
            await db.SaveChangesAsync(cancel);
            return words;
        }
    }

    static Problem Broken => new("broken", "OpenSubtitles.com didn't give a file that can be used.");

    /// <summary>The file itself. Neither the key nor the sign-in goes along. Null when the address doesn't work any more.</summary>
    async Task<byte[]?> Fetch(string link, CancellationToken cancel)
    {
        var at = new Uri(link);
        for (var hops = 0; hops < 4 && Theirs(at); hops++)
        {
            using var ask = new HttpRequestMessage(HttpMethod.Get, at);
            var (status, to, words) = await Ask(ask, Movo.Subtitles.Text.Largest, cancel);
            if (to is not null && Uri.TryCreate(at, to, out var next)) { at = next; continue; }
            if ((int)status >= 500 || status is HttpStatusCode.TooManyRequests) throw Gone();
            return status is HttpStatusCode.OK ? words : null;
        }

        return null;
    }

    // ---------- One question ----------

    SiteTrouble Gone() => new(SubtitleService.Away);

    async Task<(HttpStatusCode Status, JsonElement Said)> Send(HttpMethod method, string path, OpenSubtitlesAccount a, object? body, CancellationToken cancel)
    {
        if (Key(a) is not { } key) throw new SiteTrouble(SubtitleService.Refused, true);
        var at = new Uri(new Uri(a.At is { } said && Where(said) is { } there ? there.AbsoluteUri : home.AbsoluteUri), path);
        for (var tries = 1; ; tries++)
        {
            using var ask = new HttpRequestMessage(method, at) { Content = body is null ? null : JsonContent.Create(body, body.GetType()) };
            ask.Headers.Add("Api-Key", key);
            if (a.Token is { } token) ask.Headers.Authorization = new("Bearer", secrets.Open(token));
            ask.Headers.Accept.Add(new("application/json"));
            var (status, to, bytes) = await Ask(ask, LargestAnswer, cancel);
            // They move things now and then. The key only follows to their own server for programs
            if (to is not null && tries < 4 && Uri.TryCreate(at, to, out var next) && Theirs(next) && (next.Authority == home.Authority || next.IdnHost.EndsWith("api.opensubtitles.com", StringComparison.OrdinalIgnoreCase))) { at = next; continue; }
            if (status is HttpStatusCode.TooManyRequests && tries < 4 && !trial) { await Task.Delay(TimeSpan.FromSeconds(1.5 * tries), cancel); continue; }
            if (status is HttpStatusCode.Forbidden)
            {
                log.LogWarning("OpenSubtitles.com refuses movo itself at {Path}: its key or its name isn't accepted", path.Split('?')[0]);
                // They don't document what a wrong key gets. Before anybody is signed in, it can't be about much else
                throw path is Login or OnlyKey || await Barred(a, cancel) ? new SiteTrouble(SubtitleService.Refused, true) : Gone();
            }

            if (bytes is null || (int)status >= 500 || status is HttpStatusCode.TooManyRequests || to is not null) throw Gone();
            try { return (status, bytes.Length == 0 ? default : JsonSerializer.Deserialize<JsonElement>(bytes)); }
            catch (JsonException) { return status is HttpStatusCode.OK ? throw Gone() : (status, default); }
        }
    }

    /// <summary>One at a time. An answer that is too slow or breaks off is no answer, and Said is null when it is too large.</summary>
    async Task<(HttpStatusCode Status, Uri? To, byte[]? Said)> Ask(HttpRequestMessage ask, int most, CancellationToken cancel)
    {
        await turn.WaitAsync(cancel);
        try
        {
            var wait = Apart - (lastAt == 0 ? TimeSpan.MaxValue / 2 : clock.GetElapsedTime(lastAt));
            if (wait > TimeSpan.Zero) await Task.Delay(wait, cancel);
            ask.Headers.UserAgent.Clear();
            ask.Headers.UserAgent.ParseAdd($"{Agent} v{MovoHost.Version}");
            using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            time.CancelAfter(TimeSpan.FromSeconds(25));
            using var answer = await clients.CreateClient(Client).SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, time.Token);
            if ((int)answer.StatusCode is 301 or 302 or 303 or 307 or 308) return (answer.StatusCode, answer.Headers.Location, []);
            if (answer.Content.Headers.ContentLength > most) return (answer.StatusCode, null, null);
            await using var from = await answer.Content.ReadAsStreamAsync(time.Token);
            using var said = new MemoryStream();
            var part = new byte[81920];
            for (int n; (n = await from.ReadAsync(part, time.Token)) > 0;)
                if (said.Length + n > most) return (answer.StatusCode, null, null);
                else said.Write(part, 0, n);
            return (answer.StatusCode, null, said.ToArray());
        }
        catch (Exception e) when (!cancel.IsCancellationRequested && e is HttpRequestException or IOException or OperationCanceledException or InvalidDataException) { throw Gone(); }
        finally
        {
            lastAt = clock.GetTimestamp();
            turn.Release();
        }
    }

    // ---------- Reading what it says ----------

    static bool Has(JsonElement e, string name, out JsonElement v)
    {
        v = default;
        return e.ValueKind is JsonValueKind.Object && e.TryGetProperty(name, out v);
    }

    static string? Text(JsonElement e, string name) => Has(e, name, out var v) && v.ValueKind is JsonValueKind.String ? v.GetString() : null;
    static bool Yes(JsonElement e, string name) => Has(e, name, out var v) && v.ValueKind is JsonValueKind.True;
    static double? Real(JsonElement e, string name) => Has(e, name, out var v) ? v.ValueKind is JsonValueKind.Number && v.TryGetDouble(out var n) ? n : v.ValueKind is JsonValueKind.String && double.TryParse(v.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var s) && double.IsFinite(s) ? s : null : null;
    static int? Number(JsonElement e, string name) => Real(e, name) is { } n && Math.Abs(n) < int.MaxValue ? (int)n : null;

    public void Restart() => (awaySince, awayUntil, keyAgainAt) = (null, null, null);
}
