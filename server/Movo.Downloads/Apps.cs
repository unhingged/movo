using System.Collections.Concurrent;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>A connected download app. Theirs and Ours are the finished folder, by the app's name and by movo's. Before are folders it had earlier, where older downloads still are.</summary>
public sealed record SavedApp(AppKind Kind, string Address, string? User, string? LockedPassword, string? LockedKey, string? Version, string Theirs, string Ours)
{
    public IReadOnlyList<SameFolder> Before { get; init; } = [];
    public string Name => Apps.NameOf(Kind);
    public Protocol For => Kind is AppKind.QBittorrent ? Protocol.Torrent : Protocol.Usenet;
}

public sealed class SavedApps
{
    public List<SavedApp> All { get; set; } = [];
    public SavedApp? Of(AppKind? kind) => All.FirstOrDefault(a => a.Kind == kind);
    public SavedApp? Of(Protocol protocol) => All.FirstOrDefault(a => a.For == protocol);
}

/// <summary>What a download app told movo when it signed in. Folder is where finished downloads go by its own name.</summary>
public sealed record AppFacts(string Address, string Version, string Folder, string? Unfinished, bool HasUnfinished);

/// <summary>Makes the connection to a download app. A test puts its own answers here.</summary>
public class AppDoor
{
    /// <summary>Null means a real connection.</summary>
    public virtual HttpMessageHandler? Handler(AppKind kind) => null;

    public virtual Task<bool> Answers(AppKind kind, string address) => kind is AppKind.QBittorrent
        ? Knock.At(Handler(kind) ?? new SocketsHttpHandler { AllowAutoRedirect = false }, address, HttpMethod.Get, "api/v2/app/version", (status, said) => status is 403 && said.Trim() == "Forbidden" || status is 401 || status is 200 && said.StartsWith('v'))
        : Knock.At(Handler(kind) ?? new SocketsHttpHandler { AllowAutoRedirect = false }, address, HttpMethod.Get, "api?mode=version&output=json", (status, said) => status is 200 && said.Contains("\"version\""));

    /// <summary>The same for Jellyfin.</summary>
    public virtual HttpMessageHandler Player() => new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(6), PooledConnectionLifetime = TimeSpan.FromMinutes(5) };

    public virtual async Task<(IApp App, AppFacts Facts)> Open(AppKind kind, string address, string? user, string? password, string? key, CancellationToken cancel)
    {
        if (kind is AppKind.Sabnzbd)
        {
            var (sab, s) = await Sabnzbd.Connect(address, key ?? "", Handler(kind), cancel);
            return (sab, new(s.Address, s.Version, s.Finished, s.Unfinished, true));
        }

        var (qb, q) = await QBittorrent.Connect(new(address, user, password, key), Handler(kind), cancel);
        // A folder of its own for each download came with version 4.4
        var numbers = q.ApiVersion.Split('.').Select(n => int.TryParse(n, out var i) ? i : 0).Concat([0, 0]).ToArray();
        return (qb, new(q.Address, q.Version, q.Folder, q.UnfinishedFolder, (numbers[0], numbers[1], numbers[2]).CompareTo((2, 8, 4)) >= 0));
    }
}

/// <summary>Whether a download app or Jellyfin answers at an address. Asked without a sign-in, because a wrong one counts against this computer.</summary>
public static class Knock
{
    public static async Task<bool> At(HttpMessageHandler handler, string address, HttpMethod method, string path, Func<int, string, bool> isIt)
    {
        using var http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(3) };
        try
        {
            using var request = new HttpRequestMessage(method, $"{address.TrimEnd('/')}/{path}");
            using var answer = await http.SendAsync(request);
            return isIt((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or UriFormatException or InvalidOperationException) { return false; }
    }
}

/// <summary>Keeps one connection to each download app, so movo doesn't sign in every few seconds, and remembers since when one is silent.</summary>
public sealed class Apps(AppDoor door, Secrets secrets, TimeProvider clock) : IDisposable
{
    readonly ConcurrentDictionary<AppKind, (SavedApp For, IApp App, AppFacts Facts)> open = new();
    readonly ConcurrentDictionary<AppKind, (DateTimeOffset Since, Problem Why, bool Asked)> silent = new();
    readonly ConcurrentDictionary<AppKind, bool> news = new(Enum.GetValues<AppKind>().ToDictionary(k => k, _ => true));
    readonly ConcurrentDictionary<string, (TimeSpan Says, TimeSpan More, DateTimeOffset? Last)> shares = new();
    readonly SemaphoreSlim one = new(1);

    /// <summary>
    /// qBittorrent counts how long it shares, but says the new number only when something happens to the download: 4.6.7 said 51 seconds for seven minutes. So movo adds the time in which it
    /// saw the download being shared, from look to look. A pause, an app that is silent and a computer that sleeps don't count. After a restart movo begins again at the app's own number.
    /// </summary>
    public IReadOnlyList<Download> Counted(IReadOnlyList<Download> list)
    {
        var now = clock.GetUtcNow();
        foreach (var gone in shares.Keys.Except(list.Select(d => d.Id))) shares.TryRemove(gone, out _);
        return [.. list.Select(d =>
        {
            var (says, more, last) = shares.GetValueOrDefault(d.Id, (d.Shared, default, null));
            if (says != d.Shared) (more, last) = (default, null);
            if (d.Shares && last is { } before && now > before && now - before <= TimeSpan.FromMinutes(1)) more += now - before;
            shares[d.Id] = (d.Shared, more, d.Shares ? now : null);
            return d with { Shared = d.Shared + more };
        })];
    }

    /// <summary>It is there, and its disk has so much to do that it doesn't get to answering.</summary>
    public const string Slow = "Nothing answered in time. Check the address, and that this computer may reach it.";

    public static string NameOf(AppKind kind) => kind is AppKind.QBittorrent ? "qBittorrent" : "SABnzbd";

    public async Task<IApp> Open(SavedApp saved, CancellationToken cancel = default) => (await Connection(saved, cancel)).App;
    public async Task<AppFacts> Facts(SavedApp saved, CancellationToken cancel = default) => (await Connection(saved, cancel)).Facts;

    async Task<(SavedApp For, IApp App, AppFacts Facts)> Connection(SavedApp saved, CancellationToken cancel)
    {
        if (open.TryGetValue(saved.Kind, out var there) && Same(there.For, saved)) return there;
        await one.WaitAsync(cancel);
        try
        {
            if (open.TryGetValue(saved.Kind, out there) && Same(there.For, saved)) return there;
            Close(saved.Kind);
            var (app, facts) = await Try(saved, () => door.Open(saved.Kind, saved.Address, saved.User, Open(saved.LockedPassword), Open(saved.LockedKey), cancel));
            return open[saved.Kind] = (saved, app, facts);
        }
        finally { one.Release(); }
    }

    static bool Same(SavedApp a, SavedApp b) => (a.Address, a.User, a.LockedPassword, a.LockedKey) == (b.Address, b.User, b.LockedPassword, b.LockedKey);

    /// <summary>Runs one question to an app, and remembers whether it answered.</summary>
    public async Task<T> Try<T>(SavedApp saved, Func<Task<T>> ask)
    {
        try
        {
            var answer = await ask();
            if (silent.TryRemove(saved.Kind, out _)) news[saved.Kind] = true;
            return answer;
        }
        catch (Problem p) when (p.Code is not ("client" or "not-ours") && !Runner.BadFile(p))
        {
            // The next question signs in again. After a restart the app may have another password or another version
            var asked = open.ContainsKey(saved.Kind);
            // One that is only slow is still the same. Signing in takes five questions, and each of them would wait just as long
            if (p.Message != Slow) Close(saved.Kind);
            silent.AddOrUpdate(saved.Kind, (clock.GetUtcNow(), p, asked), (_, was) => (was.Since, p, asked));
            throw;
        }
    }

    /// <summary>One question, to see whether it answers now. True when it does; <see cref="Silent"/> says why not.</summary>
    public async Task<bool> Test(SavedApp saved, CancellationToken cancel)
    {
        try { var app = await Open(saved, cancel); await Try(saved, () => app.List(cancel)); return true; }
        catch (Problem) { return false; }
    }

    /// <summary>Since when an app doesn't answer, and why. Null when it does.</summary>
    public (DateTimeOffset Since, Problem Why)? Silent(AppKind kind) => silent.TryGetValue(kind, out var s) ? (s.Since, s.Why) : null;

    /// <summary>True once after an app was connected or changed, after it answers again, and after movo started. Whoever asks tells the others.</summary>
    public bool Back(AppKind kind) => news.TryRemove(kind, out _);

    /// <summary>Whether the last thing that failed was a question to an open connection, and not the connection itself.</summary>
    public bool Reached(AppKind kind) => silent.TryGetValue(kind, out var s) && s.Asked;

    public void Forget(AppKind kind)
    {
        Close(kind);
        silent.TryRemove(kind, out _);
        news[kind] = true;
    }

    public void ForgetAll()
    {
        foreach (var kind in Enum.GetValues<AppKind>()) Forget(kind);
    }

    public string? Lock(string? secret) => string.IsNullOrEmpty(secret) ? null : secrets.Lock(secret);
    public string? Open(string? locked) => locked is null ? null : secrets.Open(locked);

    void Close(AppKind kind)
    {
        if (open.TryRemove(kind, out var was)) was.App.Dispose();
    }

    public void Dispose()
    {
        foreach (var kind in open.Keys) Close(kind);
        one.Dispose();
    }
}
