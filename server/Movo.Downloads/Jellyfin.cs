using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>The connected Jellyfin. OpensAt is the address people open it at, when that isn't the one movo uses. Libraries are the ids movo tells about new files.</summary>
public sealed class SavedPlayer
{
    public string? Address { get; set; }
    public string? OpensAt { get; set; }
    public string? LockedKey { get; set; }
    public string Name { get; set; } = "Jellyfin";
    public string ServerId { get; set; } = "";
    public string? Version { get; set; }
    public List<string> Libraries { get; set; } = [];
}

/// <summary>Files Jellyfin hasn't heard about yet. They are kept, so it hears about them when it is back.</summary>
public sealed class PlayerNews
{
    public List<string> Here { get; set; } = [];
    public List<string> Gone { get; set; } = [];
}

/// <summary>What movo remembers about Jellyfin while it runs.</summary>
public sealed class PlayerState(AppDoor door) : IDisposable
{
    public HttpClient Http { get; } = new(door.Player()) { Timeout = TimeSpan.FromSeconds(15), MaxResponseContentBufferSize = 32 << 20 };
    public SemaphoreSlim News { get; } = new(1);
    public ConcurrentDictionary<string, (string? Item, DateTimeOffset At)> Links { get; } = new();

    /// <summary>Folders Jellyfin has something in, by its own names.</summary>
    public ConcurrentDictionary<string, bool> Reads { get; } = new();

    /// <summary>Files that aren't there any more. Jellyfin shows them for another minute after it heard so.</summary>
    public ConcurrentDictionary<string, bool> Gone { get; } = new();
    public ConcurrentDictionary<string, (string Address, string Secret, DateTimeOffset At)> Codes { get; } = new();

    /// <summary>A connection that works and waits for somebody to choose the libraries.</summary>
    public ConcurrentDictionary<string, SavedPlayer> Drafts { get; } = new();

    /// <summary>Why it doesn't answer. Null when it does.</summary>
    public string? Trouble { get; set; }

    public void Forget()
    {
        Links.Clear();
        Reads.Clear();
        Gone.Clear();
        Codes.Clear();
        Drafts.Clear();
        Trouble = null;
    }

    public void Dispose() => Http.Dispose();
}

/// <summary>Talks to Jellyfin, as its own OpenAPI description says: https://api.jellyfin.org.</summary>
public sealed class Jellyfin(Settings settings, Secrets secrets, PlayerState state, ICatalogue catalogue, ILibrary library, Reach reach, IHttpContextAccessor page, TimeProvider clock, ILogger<Jellyfin> log) : IPlayer
{
    static Uri Base(string address)
    {
        // People copy the address of the page they are on: http://192.168.1.20:8096/web/#/home
        var uri = Address.Base(address, "http://192.168.1.20:8096");
        var web = uri.AbsolutePath.IndexOf("/web/", StringComparison.OrdinalIgnoreCase);
        return web < 0 ? uri : new(uri, uri.AbsolutePath[..(web + 1)]);
    }

    async Task<HttpResponseMessage> Send(Uri at, HttpMethod method, string path, string? token, object? body, CancellationToken cancel)
    {
        using var request = new HttpRequestMessage(method, new Uri(at, path));
        // The device id is the same every time, so Jellyfin lists movo once
        request.Headers.TryAddWithoutValidation("Authorization", $"MediaBrowser Client=\"movo\", Device=\"movo\", DeviceId=\"movo-server\", Version=\"1\"{(token is null ? "" : $", Token=\"{token}\"")}");
        if (body is not null) request.Content = JsonContent.Create(body);
        try { return await state.Http.SendAsync(request, cancel); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new Problem("no-answer", "Nothing answered in time. Check the address, and that this computer may reach it.", "address"); }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError) { throw new Problem("certificate", "This address doesn't have a certificate that can be trusted. At home, try http:// in place of https://.", "address"); }
        catch (HttpRequestException) { throw new Problem("no-answer", "Nothing answers at this address. Check that Jellyfin runs. Its usual port is 8096.", "address"); }
    }

    async Task<T> Ask<T>(Uri at, HttpMethod method, string path, string? token, object? body, CancellationToken cancel)
    {
        using var answer = await Send(at, method, path, token, body, cancel);
        if (answer.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) throw Refused(token is null);
        if (!answer.IsSuccessStatusCode) throw answer.StatusCode is HttpStatusCode.ServiceUnavailable ? new Problem("no-answer", "Jellyfin is still starting. Try again in a minute.") : NotIt();
        try { return await answer.Content.ReadFromJsonAsync<T>(cancel) ?? throw NotIt(); }
        catch (Exception e) when (e is JsonException or NotSupportedException or InvalidOperationException) { throw NotIt(); }
    }

    static Problem Refused(bool password) => password ? new("refused", "Jellyfin refuses this name and password. Use an account that can manage Jellyfin.", "password") : new("refused", "Jellyfin answers, but it doesn't take this key any more. Connect it again.", "key");
    static Problem NotIt() => new("not-jellyfin", "Something answers at this address, but it isn't Jellyfin.", "address");
    static Problem NotAdmin() => new("not-admin", "This account may not manage Jellyfin. Use one that can, because only such an account can make a key.", "password");

    // ---------- Connecting ----------

    async Task<Info> Look(Uri at, CancellationToken cancel) => await Ask<Info>(at, HttpMethod.Get, "System/Info/Public", null, null, cancel) is { Id.Length: > 0, Version.Length: > 0 } info ? info : throw NotIt();

    /// <summary>Before somebody has gone through Jellyfin's own setup there is no account in it, and it refuses every name. The sentence only goes to whoever asks, so it has the address that person can open.</summary>
    async Task<Info> Ready(Uri at, CancellationToken cancel) => await Look(at, cancel) is { StartupWizardCompleted: not false } info ? info
        : throw new Problem("setup", $"Jellyfin's own setup isn't finished. Open {(Inside(at) ? AtMovo(at, page.HttpContext is { } c ? $"http://{c.Request.Headers.Host}" : null) : at.ToString().TrimEnd('/')) ?? "Jellyfin"} in a browser and go through it, then test again.", "address");

    /// <summary>Tries an account or a key, step by step. An account is only used once, to make movo a key of its own. Nothing is kept before somebody chose the libraries.</summary>
    public async Task<PlayerTrial> Connect(PlayerSignIn form, string? host, Func<string, Task<bool>> answers, CancellationToken cancel)
    {
        var steps = new Steps();
        (string? Ticket, IReadOnlyList<PlayerLibrary> Libraries) found = (null, []);
        return new(await steps.Run(async () =>
        {
            var at = Base(form.Address);
            var info = await steps.Step("Reach the address", async () =>
            {
                try { return (await Ready(at, cancel), (string?)"Jellyfin answers"); }
                catch (Problem p) when (p.Code is "no-answer")
                {
                    var (why, fix) = await reach.Silent("Jellyfin", "jellyfin", [8096], form.Address, (await settings.Get<SavedPlayer>(cancel)).Address == at.ToString().TrimEnd('/'), host, answers, cancel);
                    steps.Fix(fix);
                    throw why;
                }
            });
            string key;
            if (form.Key?.Trim() is { Length: > 0 } pasted) key = pasted.All(char.IsAsciiLetterOrDigit) ? pasted : throw new Problem("refused", "This doesn't look like a key of Jellyfin. It has only letters and numbers.", "key");
            else key = await MakeKey(steps, at, () => ByName(at, form.User ?? "", form.Password ?? "", cancel), cancel);
            found = await Offer(steps, at, info, key, cancel);
        }), found.Ticket, found.Libraries);
    }

    async Task<string> MakeKey(Steps steps, Uri at, Func<Task<Signed>> signIn, CancellationToken cancel)
    {
        var signed = await steps.Step("Sign in once", async () =>
        {
            var s = await signIn();
            if (s.User.Policy?.IsAdministrator != true) { await LogOut(at, s.AccessToken, cancel); throw NotAdmin(); }
            return (s, "This account may manage Jellyfin");
        });
        try
        {
            return await steps.Step("Get a key of its own", async () =>
            {
                async Task<Key?> Mine() => (await Ask<Items<Key>>(at, HttpMethod.Get, "Auth/Keys", signed.AccessToken, null, cancel)).All.Where(k => k.AppName == "movo").MaxBy(k => k.DateCreated);
                if (await Mine() is null) using (var made = await Send(at, HttpMethod.Post, "Auth/Keys?app=movo", signed.AccessToken, null, cancel)) if (!made.IsSuccessStatusCode) throw NotAdmin();
                return ((await Mine() ?? throw NotAdmin()).AccessToken, "movo keeps the key and forgets the password");
            });
        }
        finally { await LogOut(at, signed.AccessToken, CancellationToken.None); }
    }

    /// <summary>Reads the libraries, and marks those movo would tell about new files: the ones chosen before, or the ones with a folder of movo's.</summary>
    async Task<(string? Ticket, IReadOnlyList<PlayerLibrary> Libraries)> Offer(Steps steps, Uri at, Info info, string key, CancellationToken cancel)
    {
        var all = await steps.Step("Read the libraries", async () => (await Folders(at, key, cancel)) is var l ? (l, l.Count == 0 ? "There are none yet" : $"{l.Count} found") : default);
        var before = await settings.Get<SavedPlayer>(cancel);
        var same = before.ServerId == info.Id;
        var folders = await library.Folders(cancel);
        bool Ours(PlayerLibrary l) => l.Folders.Any(f => folders.Any(x => Disk.SameFolder(x.Path, f)));
        var named = all.Any(Ours);
        all = [.. all.Select(l => l with { On = same && before.Libraries.Count > 0 ? before.Libraries.Contains(l.Id) : named ? Ours(l) : l.On })];
        var ticket = Ids.New();
        state.Drafts.Clear();
        state.Drafts[ticket] = new() { Address = at.ToString().TrimEnd('/'), LockedKey = secrets.Lock(key), Name = info.ServerName ?? "Jellyfin", ServerId = info.Id, Version = info.Version, OpensAt = same ? before.OpensAt : null };
        return (ticket, all);
    }

    /// <summary>Somebody chose the libraries, so the connection counts from now on.</summary>
    public async Task Keep(PlayerSave form, CancellationToken cancel)
    {
        if (!state.Drafts.TryRemove(form.Ticket, out var draft)) throw new Problem("old", "This took too long. Test the connection once more.");
        draft.Libraries = [.. form.Libraries];
        await settings.Save(draft, cancel);
        state.Links.Clear();
        state.Reads.Clear();
        state.Trouble = null;
        await Tell(cancel);
    }

    async Task<Signed> ByName(Uri at, string name, string password, CancellationToken cancel) => await Ask<Signed>(at, HttpMethod.Post, "Users/AuthenticateByName", null, new { Username = name, Pw = password }, cancel);

    async Task LogOut(Uri at, string token, CancellationToken cancel)
    {
        try { using var _ = await Send(at, HttpMethod.Post, "Sessions/Logout", token, null, cancel); }
        catch (Problem) { }
    }

    /// <summary>Quick Connect: Jellyfin shows a code, somebody types it where they are signed in already, and movo never sees a password.</summary>
    public async Task<QuickCode> Quick(string address, CancellationToken cancel)
    {
        var at = Base(address);
        await Ready(at, cancel);
        if (!await Ask<bool>(at, HttpMethod.Get, "QuickConnect/Enabled", null, null, cancel)) throw new Problem("quick-off", "Quick Connect is off in this Jellyfin. Use a name and a password, or switch it on in its dashboard under General.");
        var code = await Ask<QuickAnswer>(at, HttpMethod.Post, "QuickConnect/Initiate", null, null, cancel);
        foreach (var old in state.Codes.Where(c => clock.GetUtcNow() - c.Value.At > TimeSpan.FromMinutes(10))) state.Codes.TryRemove(old.Key, out _);
        var ticket = Ids.New();
        state.Codes[ticket] = (at.ToString(), code.Secret, clock.GetUtcNow());
        return new(ticket, code.Code);
    }

    /// <summary>Null while nobody has typed the code yet.</summary>
    public async Task<PlayerTrial?> QuickDone(string ticket, CancellationToken cancel)
    {
        if (!state.Codes.TryGetValue(ticket, out var code) || clock.GetUtcNow() - code.At > TimeSpan.FromMinutes(10)) throw new Problem("quick-old", "This code is too old. Get a new one.");
        var at = new Uri(code.Address);
        if (!(await Ask<QuickAnswer>(at, HttpMethod.Get, $"QuickConnect/Connect?secret={Uri.EscapeDataString(code.Secret)}", null, null, cancel)).Authenticated) return null;
        state.Codes.TryRemove(ticket, out _);
        var steps = new Steps();
        (string? Ticket, IReadOnlyList<PlayerLibrary> Libraries) found = (null, []);
        return new(await steps.Run(async () =>
        {
            var info = await steps.Step("Reach the address", async () => (await Ready(at, cancel), (string?)"Jellyfin answers"));
            var key = await MakeKey(steps, at, () => Ask<Signed>(at, HttpMethod.Post, "Users/AuthenticateWithQuickConnect", null, new { code.Secret }, cancel), cancel);
            found = await Offer(steps, at, info, key, cancel);
        }), found.Ticket, found.Libraries);
    }

    public async Task Disconnect(CancellationToken cancel)
    {
        await settings.Save(new SavedPlayer(), cancel);
        await settings.Save(new PlayerNews(), cancel);
        state.Links.Clear();
        state.Reads.Clear();
        state.Trouble = null;
    }

    async Task<(SavedPlayer Saved, Uri At, string Key)?> Open(CancellationToken cancel) => await settings.Get<SavedPlayer>(cancel) is { Address: { } a, LockedKey: { } k } saved ? (saved, new($"{a}/"), secrets.Open(k)) : null;

    async Task<IReadOnlyList<PlayerLibrary>> Folders(Uri at, string key, CancellationToken cancel) =>
        [.. (await Ask<VirtualFolder[]>(at, HttpMethod.Get, "Library/VirtualFolders", key, null, cancel)).Where(f => f.ItemId is not null).Select(f => new PlayerLibrary(f.ItemId!, f.Name ?? "", f.CollectionType ?? "", f.Locations ?? [], f.CollectionType is "movies" or "tvshows" or "mixed" or null))];

    /// <summary>Empty when Jellyfin isn't connected or doesn't answer.</summary>
    async Task<IReadOnlyList<PlayerLibrary>> Libraries(CancellationToken cancel)
    {
        if (await Open(cancel) is not { } o) return [];
        try
        {
            var all = await Folders(o.At, o.Key, cancel);
            state.Trouble = null;
            return [.. all.Select(l => l with { On = o.Saved.Libraries.Contains(l.Id) })];
        }
        catch (Problem p) { state.Trouble = p.Message; return []; }
    }

    public async Task<PlayerView> View(CancellationToken cancel)
    {
        var libraries = await Libraries(cancel);
        var s = await settings.Get<SavedPlayer>(cancel);
        return s.Address is null ? new(false, false, null, null, null, null, null, []) : new(true, state.Trouble is null, state.Trouble, s.Name, s.Address, s.OpensAt, s.Version, libraries);
    }

    public async Task Change(PlayerChange change, CancellationToken cancel)
    {
        var s = await settings.Get<SavedPlayer>(cancel);
        if (s.Address is null) throw Problem.Missing("Jellyfin isn't connected.");
        if (change.Libraries is not null) s.Libraries = [.. change.Libraries];
        if (change.OpensAt is { } opens) s.OpensAt = opens.Trim().Length == 0 ? null : Base(opens).ToString().TrimEnd('/');
        await settings.Save(s, cancel);
    }

    // ---------- Telling it about files ----------

    public async Task Changed(IReadOnlyList<string> here, IReadOnlyList<string> gone, CancellationToken cancel)
    {
        if (!await Connected(cancel) || here.Count + gone.Count == 0) return;
        foreach (var path in gone) state.Gone[path] = true;
        foreach (var path in here) state.Gone.TryRemove(path, out _);
        state.Links.Clear();
        await state.News.WaitAsync(cancel);
        try
        {
            var news = await settings.Get<PlayerNews>(cancel);
            await settings.Save(new PlayerNews { Here = [.. news.Here.Union(here)], Gone = [.. news.Gone.Union(gone).Except(here)] }, cancel);
        }
        finally { state.News.Release(); }

        await Tell(cancel);
    }

    /// <summary>Passes on what Jellyfin hasn't heard yet. When it doesn't answer, the news waits.</summary>
    public async Task Tell(CancellationToken cancel)
    {
        await state.News.WaitAsync(cancel);
        try
        {
            var news = await settings.Get<PlayerNews>(cancel);
            if (news.Here.Count + news.Gone.Count == 0 || await Open(cancel) is not { } o) return;
            var libraries = (await Folders(o.At, o.Key, cancel)).Where(l => o.Saved.Libraries.Contains(l.Id)).ToArray();
            var folders = await library.Folders(cancel);
            var updates = news.Here.Select(p => (Path: Theirs(p, folders, libraries), UpdateType: "Created")).Concat(news.Gone.Select(p => (Path: Theirs(p, folders, libraries), UpdateType: "Deleted"))).ToArray();
            // A folder movo doesn't find in Jellyfin: then it looks at everything
            var usual = updates.All(u => u.Path is not null);
            foreach (var (l, folder) in libraries.SelectMany(l => l.Folders.Select(f => (l, f))).Where(x => updates.Any(u => u.Path is not null && Downloads.Theirs.Below(u.Path, x.f) is not null)))
                usual = usual && await Reads(o.At, o.Key, l.Id, folder, cancel);
            using var told = usual
                ? await Send(o.At, HttpMethod.Post, "Library/Media/Updated", o.Key, new { Updates = updates.Select(u => new { u.Path, u.UpdateType }) }, cancel)
                : await Send(o.At, HttpMethod.Post, "Library/Refresh", o.Key, null, cancel);
            if (!told.IsSuccessStatusCode) throw told.StatusCode is HttpStatusCode.Unauthorized ? Refused(false) : new Problem("no-answer", "Jellyfin didn't take the news about new files.");
            await settings.Save(new PlayerNews(), cancel);
            state.Trouble = null;
        }
        catch (Problem p)
        {
            state.Trouble = p.Message;
            log.LogInformation("Jellyfin hears about new files later: {Why}", p.Message);
        }
        finally { state.News.Release(); }
    }

    /// <summary>
    /// Whether Jellyfin has anything in this folder. One that was empty when it first read it is skipped from then on (12.4): it says yes to a message about a
    /// file there and does nothing, until it looks at everything once. How many titles the library has doesn't tell, because it can have other folders.
    /// </summary>
    async Task<bool> Reads(Uri at, string key, string id, string folder, CancellationToken cancel)
    {
        if (state.Reads.ContainsKey(folder)) return true;
        try
        {
            var all = (await Ask<Items<Item>>(at, HttpMethod.Get, $"Items?parentId={Uri.EscapeDataString(id)}&recursive=true&includeItemTypes=Movie,Series&fields=Path&enableImages=false&enableUserData=false", key, null, cancel)).All;
            return all.Any(i => i.Path is not null && Downloads.Theirs.Below(i.Path, folder) is not null) && (state.Reads[folder] = true);
        }
        // The message about the file never waits for this answer. Without one, Jellyfin looks at everything
        catch (Problem p) when (p.Code == "not-jellyfin") { return false; }
    }

    /// <summary>Jellyfin's own name for a file: its library has the same folder, or one of the same kind whose last part has the same name.</summary>
    static string? Theirs(string path, IReadOnlyList<LibraryFolder> folders, IReadOnlyList<PlayerLibrary> libraries)
    {
        if (libraries.SelectMany(l => l.Folders).Any(f => Downloads.Theirs.Below(path, f) is not null)) return path;
        if (folders.Where(f => Disk.Inside(path, f.Path)).MaxBy(f => f.Path.Length) is not { } own) return null;
        var kind = own.Kind is TitleKind.Movie ? "movies" : "tvshows";
        var same = libraries.Where(l => l.Kind == kind || l.Kind is "" or "mixed").SelectMany(l => l.Folders).Where(f => Downloads.Theirs.Name(f).Equals(Path.GetFileName(Path.TrimEndingDirectorySeparator(own.Path)), StringComparison.OrdinalIgnoreCase)).Distinct().ToArray();
        return same.Length == 1 ? Downloads.Theirs.Join(same[0], Path.GetRelativePath(own.Path, path)) : null;
    }

    // ---------- What the other parts ask ----------

    public async Task<bool> Connected(CancellationToken cancel = default) => (await settings.Get<SavedPlayer>(cancel)).Address is not null;

    public async Task<JellyfinPerson?> SignIn(string name, string password, CancellationToken cancel = default)
    {
        // Jellyfin lets accounts without a password in. movo doesn't, because movo can be open to more people than Jellyfin
        if (await Open(cancel) is not { } o || password.Length == 0) return null;
        try
        {
            var signed = await ByName(o.At, name, password, cancel);
            await LogOut(o.At, signed.AccessToken, CancellationToken.None);
            return new(signed.User.Id, signed.User.Name);
        }
        catch (Problem p) when (p.Code == "refused") { return null; }
    }

    public async Task<IReadOnlyList<JellyfinPerson>> People(CancellationToken cancel = default) =>
        await Open(cancel) is not { } o ? [] : [.. (await Ask<User[]>(o.At, HttpMethod.Get, "Users", o.Key, null, cancel)).Where(u => u.Policy?.IsDisabled != true).Select(u => new JellyfinPerson(u.Id, u.Name))];

    public bool Answers => state.Trouble is null;

    public async Task<string?> LinkTo(string titleId, CancellationToken cancel = default) =>
        await Open(cancel) is { } o && await Front(o.Saved, cancel) is { } front && await ItemOf(titleId, o.At, o.Key, cancel) is { } item ? Link(front, item, o.Saved) : null;

    static string Link(string front, string item, SavedPlayer saved) => $"{front}/web/#/details?id={item}&serverId={saved.ServerId}";

    /// <summary>
    /// Jellyfin knows what is next for each of its accounts, and movo asks for this one. It also calls the first episode "next" for somebody who never began, and
    /// that is no place to be at.
    /// </summary>
    public async Task<WatchView?> PlaceIn(string titleId, string jellyfinId, CancellationToken cancel = default)
    {
        if (await Open(cancel) is not { } o || await ItemOf(titleId, o.At, o.Key, cancel) is not { } series) return null;
        var (user, own) = (Uri.EscapeDataString(jellyfinId), Uri.EscapeDataString(series));
        var next = (await Ask<Items<Watched>>(o.At, HttpMethod.Get, $"Shows/NextUp?userId={user}&seriesId={own}&limit=1&enableImages=false&enableUserData=true", o.Key, null, cancel)).All.FirstOrDefault();
        if (next is not { ParentIndexNumber: { } season, IndexNumber: { } number }) return null;
        var seen = (await Ask<Items<Watched>>(o.At, HttpMethod.Get, $"Items?userId={user}&parentId={own}&recursive=true&includeItemTypes=Episode&isPlayed=true&enableImages=false&enableUserData=false", o.Key, null, cancel)).All
            .Where(e => e is { ParentIndexNumber: not null, IndexNumber: not null }).Select(e => new EpisodeRef(e.ParentIndexNumber!.Value, e.IndexNumber!.Value)).ToList();
        var percent = (int)Math.Clamp(next.UserData?.PlayedPercentage ?? 0, 0, 100);
        return seen.Count == 0 && percent == 0 ? null : new(new(season, number), percent, seen, await Front(o.Saved, cancel) is { } front ? Link(front, next.Id, o.Saved) : null);
    }

    /// <summary>Jellyfin's id for a title. Null while it doesn't have it or doesn't answer.</summary>
    async Task<string?> ItemOf(string titleId, Uri at, string key, CancellationToken cancel)
    {
        var now = clock.GetUtcNow();
        if (!state.Links.TryGetValue(titleId, out var known) || now - known.At > (known.Item is null ? TimeSpan.FromSeconds(30) : TimeSpan.FromHours(1)))
        {
            try
            {
                var title = await catalogue.Title(titleId, cancel);
                known = state.Links[titleId] = (await Find(at, key, title, cancel), now);
                state.Trouble = null;
            }
            catch (Problem p)
            {
                state.Trouble = p.Message;
                return null;
            }
        }

        return known.Item;
    }

    /// <summary>
    /// Jellyfin's own page for a title. It is the one with exactly movo's file, or with the number of TMDB, or with a file of the same name when there is only one.
    /// The last is for a film that Jellyfin doesn't recognise, in a folder that has another path for Jellyfin than for movo.
    /// </summary>
    async Task<string?> Find(Uri at, string key, TitleInfo title, CancellationToken cancel)
    {
        var movie = title.Kind is TitleKind.Movie;
        var folders = await library.Folders(cancel);
        // A film is its file, a series is its folder
        var mine = ((await library.Of(title.Id, cancel))?.Files ?? []).Select(f => movie ? f.Path : Top(f.Path)).OfType<string>().Select(Even).Distinct().ToArray();
        string? Top(string path) => folders.Where(f => Disk.Inside(path, f.Path)).MaxBy(f => f.Path.Length) is { } own && Path.GetRelativePath(own.Path, path).Split(Path.DirectorySeparatorChar) is [var first, _, ..] ? Path.Combine(own.Path, first) : null;
        static string Even(string path) => path.Normalize();
        static string End(string path) => Downloads.Theirs.Name(path);
        foreach (var name in new[] { title.Name, title.OriginalName, Names.Safe(title.Name) }.Distinct())
        {
            var found = (await Ask<Items<Item>>(at, HttpMethod.Get, $"Items?recursive=true&includeItemTypes={(movie ? "Movie" : "Series")}&fields=ProviderIds,Path&limit=1000&searchTerm={Uri.EscapeDataString(name)}", key, null, cancel)).All
                .Select(i => i with { Path = i.Path is null ? null : Even(i.Path) }).Where(i => i.Path is null || mine.Contains(i.Path) || !state.Gone.Keys.Any(g => End(Even(g)) == End(i.Path) && !mine.Any(m => End(m) == End(i.Path)))).ToArray();
            if ((found.FirstOrDefault(i => mine.Contains(i.Path))
                ?? found.FirstOrDefault(i => i.ProviderIds?.GetValueOrDefault("Tmdb") == title.Id[2..])
                ?? (found.Where(i => i.Path is not null && mine.Any(m => End(m) == End(i.Path))).ToArray() is [var only] ? only : null)
                ?? found.FirstOrDefault(i => i.ProviderIds?.ContainsKey("Tmdb") != true && i.ProductionYear == title.Year && Names.Fits(i.Name ?? "", title)))?.Id is { } item) return item;
        }

        return null;
    }

    /// <summary>The Server page keeps the address of movo at home in a setting of this name.</summary>
    sealed class Addresses { public string? Home { get; set; } }

    /// <summary>
    /// How a link starts. In a container movo often reaches Jellyfin by a name that only Docker knows, and localhost is only right on the computer itself. Then
    /// Jellyfin is where movo is, at its own port. A page asks with GET, so the address is the one of whoever will press the link. A message goes out from a press
    /// or by itself: it takes movo's address at home, and never one that somebody typed. Null when movo doesn't know any.
    /// </summary>
    async Task<string?> Front(SavedPlayer saved, CancellationToken cancel)
    {
        if (saved.OpensAt is { } said) return said;
        var at = new Uri(saved.Address!);
        if (!Inside(at)) return saved.Address;
        return AtMovo(at, page.HttpContext is { } c && HttpMethods.IsGet(c.Request.Method) ? $"http://{c.Request.Headers.Host}" : (await settings.Get<Addresses>(cancel)).Home);
    }

    /// <summary>Whether only movo, or only its own computer, gets there by this address.</summary>
    bool Inside(Uri at) => at.IsLoopback || at.Host == "host.docker.internal" || reach.Boxed && at.HostNameType is UriHostNameType.Dns && !at.Host.Contains('.');

    /// <summary>The same port where movo is opened. Null unless that is only a name or a number, with nothing before or after it.</summary>
    static string? AtMovo(Uri at, string? open) =>
        Uri.TryCreate(open, UriKind.Absolute, out var movo) && open == $"{movo.Scheme}://{movo.OriginalString[(movo.Scheme.Length + 3)..]}" && $"{movo.GetLeftPart(UriPartial.Authority)}/" == movo.AbsoluteUri && movo is { UserInfo: "", Host.Length: > 0 }
            ? new UriBuilder(at) { Host = movo.Host }.Uri.ToString().TrimEnd('/') : null;

    /// <summary>Whether it still answers, for the health page.</summary>
    public async Task Check(CancellationToken cancel)
    {
        if (await Open(cancel) is not { } o) return;
        try { await Ask<Info>(o.At, HttpMethod.Get, "System/Info", o.Key, null, cancel); state.Trouble = null; }
        catch (Problem p) { state.Trouble = p.Message; }
    }

    sealed record Info(string Id, string? ServerName, string Version, bool? StartupWizardCompleted);
    sealed record Policy(bool IsAdministrator, bool IsDisabled);
    sealed record User(string Id, string Name, Policy? Policy);
    sealed record Signed(User User, string AccessToken);
    sealed record QuickAnswer(string Secret, string Code, bool Authenticated);
    sealed record Key(string AccessToken, string? AppName, DateTimeOffset? DateCreated);
    sealed record Item(string Id, string? Name, int? ProductionYear, Dictionary<string, string>? ProviderIds, string? Path);
    sealed record Watched(string Id, int? ParentIndexNumber, int? IndexNumber, Seen? UserData);
    sealed record Seen(double? PlayedPercentage);
    sealed record VirtualFolder(string? Name, IReadOnlyList<string>? Locations, string? CollectionType, string? ItemId);
    sealed record Items<T>([property: System.Text.Json.Serialization.JsonPropertyName("Items")] IReadOnlyList<T>? List) { public IReadOnlyList<T> All => List ?? []; }
}

/// <summary>Passes on news Jellyfin missed, and looks whether it is there.</summary>
public sealed class PlayerLoop(IServiceScopeFactory scopes, ILogger<PlayerLoop> log) : Loop(scopes, log)
{
    protected override TimeSpan Every => TimeSpan.FromMinutes(1);

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        var player = services.GetRequiredService<Jellyfin>();
        await player.Check(cancel);
        await player.Tell(cancel);
    }
}
