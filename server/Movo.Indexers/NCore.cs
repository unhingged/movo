using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;

namespace Movo.Indexers;

public enum SignInResult { SignedIn, NeedsCode }

/// <summary>
/// nCore, written from the site itself: its sign-in form, its search form and its list. It keeps the visit and nothing else. What lets movo in is
/// stored locked with the indexer, like at every other site. <see cref="SearchPage"/> is for a cleaned copy, when nCore changes its pages one day.
/// </summary>
public sealed class NCore : IDisposable
{
    public static readonly Uri Real = new("https://ncore.pro/");

    /// <summary>The file with the tries, in movo's data folder.</summary>
    public const string Kept = "ncore-tries.json";

    const string Person = ".g-recaptcha, [data-sitekey], [name='g-recaptcha-response']";

    readonly Uri Site;
    readonly HttpClient http;
    readonly CookieContainer cookies = new();
    readonly TimeSpan pause;
    readonly SemaphoreSlim one = new(1, 1);

    /// <summary>Only one search at a time finds out that movo has to sign in again. Otherwise each would send the password.</summary>
    public SemaphoreSlim Entering { get; } = new(1, 1);

    DateTimeOffset last = DateTimeOffset.MinValue;
    readonly string? kept;
    readonly TimeProvider clock;
    Missed missed = new(0, default);
    IDocument? home;

    /// <summary>
    /// How often in a row nCore didn't let movo in, and when last. It has a file of its own next to the database, because nCore doesn't forget
    /// it either when movo starts again or goes back to an older backup.
    /// </summary>
    sealed record Missed(int Times, DateTimeOffset Last);

    /// <summary>site is only for a stand-in on this computer: any other address has to be https. kept is the file that remembers the tries without success.</summary>
    public NCore(HttpMessageHandler? handler = null, TimeSpan? pause = null, Uri? site = null, string? kept = null, TimeProvider? clock = null)
    {
        Site = site ?? Real;
        (this.kept, this.clock) = (kept, clock ?? TimeProvider.System);
        if (kept is not null && System.IO.File.Exists(kept))
            try { missed = JsonSerializer.Deserialize<Missed>(System.IO.File.ReadAllText(kept), Json.Options) ?? missed; }
            // Nobody knows what it said, so movo is careful
            catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException) { missed = new(3, System.IO.File.GetLastWriteTimeUtc(kept)); }

        // Redirects are followed by hand, so that nothing typed here can end up at another address
        http = new HttpClient(handler ?? new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false, AutomaticDecompression = DecompressionMethods.All, ConnectTimeout = TimeSpan.FromSeconds(8) }) { Timeout = TimeSpan.FromSeconds(20) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("indexer-client/0.1");
        this.pause = pause ?? TimeSpan.FromSeconds(1.5);
    }

    public bool SignedIn => home is not null;

    public string? Name { get; private set; }

    /// <summary>What keeps movo signed in, so that the visit goes on after a restart.</summary>
    public Dictionary<string, string> Session => home is null ? [] : cookies.GetCookies(Site).GroupBy(c => c.Name).ToDictionary(g => g.Key, g => g.Last().Value);

    /// <summary>How many more times movo may send a name and password before it stops. Everything that was sent and didn't sign in counts, for a day.</summary>
    public int Left => (clock.GetUtcNow() - missed.Last).Duration() < TimeSpan.FromDays(1) ? Math.Max(0, 3 - missed.Times) : 3;

    /// <summary>Opens the sign-in page, to see whether nCore answers.</summary>
    public async Task Reach(CancellationToken cancel = default)
    {
        await one.WaitAsync(cancel);
        try { await Get(new Uri(Site, "login.php"), cancel); }
        finally { one.Release(); }
    }

    /// <summary>Signs in with the cookie of a browser that is signed in already. Nothing is typed for it, so nothing can be refused too often. One that works shows that the account is fine, and movo may try a password again.</summary>
    public async Task Borrow(string cookie, CancellationToken cancel = default)
    {
        await one.WaitAsync(cancel);
        try
        {
            var parts = cookie.Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(p => p.IndexOf('=') is > 0 and var at ? KeyValuePair.Create(p[..at], p[(at + 1)..]) : throw new Problem("cookie", "nCore doesn't know this cookie."));
            if (!await ComeBack(parts, cancel)) throw new Problem("cookie", "nCore doesn't know this cookie.");
            Count(0);
        }
        finally { one.Release(); }
    }

    /// <summary>Goes on with an earlier visit. False when nCore has ended it.</summary>
    public async Task<bool> Resume(IReadOnlyDictionary<string, string> session, CancellationToken cancel = default)
    {
        await one.WaitAsync(cancel);
        try { return await ComeBack(session, cancel); }
        finally { one.Release(); }
    }

    async Task<bool> ComeBack(IEnumerable<KeyValuePair<string, string>> with, CancellationToken cancel)
    {
        SignOut();
        foreach (var (name, value) in with)
            try { cookies.Add(new Cookie(name, value, "/", Site.Host)); }
            catch (Exception e) when (e is CookieException or ArgumentException) { return false; }
        var (_, page) = await Get(new Uri(Site, "index.php"), cancel);
        if (LoginForm(page) is not null || TorrentsLink(page) is null) return false;
        home = page;
        return true;
    }

    /// <summary>One press is one try. After three without success movo stops, because a site may lock an account that keeps getting it wrong.</summary>
    public async Task<SignInResult> SignIn(string name, string password, string? code, CancellationToken cancel = default)
    {
        await one.WaitAsync(cancel);
        try
        {
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrEmpty(password)) throw new Problem("empty", "Type your name and your password.");
            if (Left == 0) throw new Problem("stopped", "nCore didn't let movo in three times, so movo stops here to keep your account safe. Sign in with your browser first, then give movo its cookie, or wait a day.");

            var withCode = !string.IsNullOrWhiteSpace(code);
            home = null;
            var (from, page) = await Get(new Uri(Site, withCode ? "login.php?2fa" : "login.php"), cancel);
            var form = LoginForm(page) ?? throw new Problem("changed", "nCore's sign-in page looks different from what movo knows, so nothing was sent.");
            if (form.QuerySelector(Person) is not null)
                throw new Problem("person", "nCore wants to see a person before it lets anybody in. movo can't do that part, so nothing was sent.");
            if (form.QuerySelector("[name=nev]") is null || form.QuerySelector("[name=pass]") is null || withCode && !HasCode(form))
                throw new Problem("changed", "nCore's sign-in page looks different from what movo knows, so nothing was sent.");

            var fields = form.QuerySelectorAll("input[type=hidden][name]").Select(i => KeyValuePair.Create(i.GetAttribute("name")!, i.GetAttribute("value") ?? "")).ToList();
            fields.Add(new("nev", name.Trim()));
            fields.Add(new("pass", password));
            if (withCode) fields.Add(new("2factor", new string([.. code!.Where(char.IsAsciiDigit)])));

            // Counted and saved before it goes out: an answer that never arrives, or one movo doesn't understand, may be a refusal too
            Count(4 - Left);
            var (at, answer) = await Post(new Uri(Site, form.GetAttribute("action") ?? "login.php"), fields, cancel);
            var again = LoginForm(answer);
            if (again is null)
            {
                // Only a page that links to the torrents counts. A notice or an error page has no sign-in form either
                if (TorrentsLink(answer) is null) throw new Problem("unclear", "nCore answered with a page movo doesn't know, so it can't tell whether you are signed in. Look at nCore in your browser.");
                Count(0);
                Name = name.Trim();
                home = answer;
                return SignInResult.SignedIn;
            }

            // Only what the first page didn't have yet says something. And even then nCore may mean the password, so nobody is told that it is right
            var asks = !withCode && (ByCode(at) && !ByCode(from) || HasCode(again) && !HasCode(form));
            if (asks && Left > 0) return SignInResult.NeedsCode;

            if (again.QuerySelector(Person) is not null) throw new Problem("person", "nCore wants to see a person before it lets anybody in. movo can't do that part.");
            throw new Problem("refused", withCode ? "nCore refused it. Codes change every 30 seconds, so try the next one. If it goes on, check the password." : "nCore refused the name or the password.");
        }
        finally { one.Release(); }
    }

    /// <summary>The page people search on, as nCore sends it to somebody who is signed in. It holds private things: clean it with <see cref="PageCopy"/> before it goes anywhere.</summary>
    public async Task<IDocument> SearchPage(CancellationToken cancel = default)
    {
        await one.WaitAsync(cancel);
        try
        {
            if (home is null) throw Out();
            return StillIn((await Get(new Uri(Site, TorrentsLink(home)!), cancel)).Page);
        }
        finally { one.Release(); }
    }

    /// <summary>
    /// Fills in nCore's own search form. by is "name" or "imdb", kinds are its categories. nCore shows 25 at a time, and most says how many pages movo
    /// reads. A later page that fails takes nothing away from the first.
    /// </summary>
    public async Task<IReadOnlyList<IDocument>> Search(string words, string by, IEnumerable<string> kinds, int most, CancellationToken cancel = default)
    {
        await one.WaitAsync(cancel);
        try
        {
            if (home is null) throw Out();
            KeyValuePair<string, string>[] fields = [new("mire", words), new("miben", by), new("tipus", "kivalasztottak_kozott"), .. kinds.Select(k => KeyValuePair.Create("kivalasztott_tipus[]", k))];
            List<IDocument> pages = [StillIn((await Post(new Uri(Site, "torrents.php"), fields, cancel)).Page)];
            try { while (pages.Count < most && Next(pages[^1], pages.Count + 1) is { } next) pages.Add(StillIn((await Get(new Uri(Site, next), cancel)).Page)); }
            catch (Problem) { }
            return pages;
        }
        finally { one.Release(); }
    }

    /// <summary>The link to a page of the same search. One that doesn't carry the words would lead to the list of everything.</summary>
    static string? Next(IDocument page, int number) => page.QuerySelectorAll("a[href*='oldal=']").Select(a => a.GetAttribute("href")!).FirstOrDefault(h => Regex.IsMatch(h, $@"[?&]oldal={number}(&|$)") && h.Contains("mire="));

    /// <summary>The file of one torrent. The list doesn't link to it, its own page does.</summary>
    public async Task<byte[]> File(long id, CancellationToken cancel = default)
    {
        await one.WaitAsync(cancel);
        try
        {
            if (home is null) throw Out();
            var (at, page) = await Get(new Uri(Site, $"torrents.php?action=details&id={id}"), cancel);
            var link = StillIn(page).QuerySelectorAll("a[href*='action=download']").Select(a => a.GetAttribute("href")!).FirstOrDefault(h => Regex.IsMatch(h, $@"[?&]id={id}(&|$)")) ?? throw new Problem("no-file", "movo can't find the download on nCore's page.");
            using var answer = (await Walk(new HttpRequestMessage(HttpMethod.Get, new Uri(at, link)), cancel)).Answer;
            var file = await answer.Content.ReadAsByteArrayAsync(cancel);
            if (file is [(byte)'d', ..]) return file;
            // A page in place of the file: the session is over, or nCore has something to say
            StillIn(await new HtmlParser().ParseDocumentAsync(await answer.Content.ReadAsStringAsync(cancel), cancel));
            throw new Problem("no-file", "nCore sent a web page in place of the file.");
        }
        finally { one.Release(); }
    }

    static Problem Out() => new("signed-out", "Sign in at nCore first.");

    IDocument StillIn(IDocument page)
    {
        if (LoginForm(page) is null) return page;
        home = null;
        throw new Problem("signed-out", "nCore ended the session. Sign in again.");
    }

    public void SignOut()
    {
        home = null;
        Name = null;
        foreach (Cookie cookie in cookies.GetAllCookies()) cookie.Expired = true;
    }

    void Count(int times)
    {
        missed = new(times, clock.GetUtcNow());
        if (kept is null) return;
        if (times == 0) { System.IO.File.Delete(kept); return; }
        System.IO.File.WriteAllText($"{kept}.new", JsonSerializer.Serialize(missed, Json.Options));
        System.IO.File.Move($"{kept}.new", kept, true);
    }

    static bool ByCode(Uri at) => at.Query.Contains("2fa", StringComparison.OrdinalIgnoreCase);

    static bool HasCode(IElement form) => form.QuerySelector("[name='2factor']") is not null;

    static string? TorrentsLink(IDocument page) => page.QuerySelectorAll("a[href]").Select(a => a.GetAttribute("href")!).FirstOrDefault(h => Regex.IsMatch(h, @"^(https://ncore\.pro)?/?torrents\.php($|\?)", RegexOptions.IgnoreCase));

    static IElement? LoginForm(IDocument page) => page.QuerySelector("form#loginform") ?? page.QuerySelectorAll("form").FirstOrDefault(f => f.QuerySelector("[name=pass]") is not null && f.QuerySelector("[name=nev]") is not null);

    Task<(Uri At, IDocument Page)> Get(Uri at, CancellationToken cancel) => Follow(new HttpRequestMessage(HttpMethod.Get, at), cancel);

    Task<(Uri At, IDocument Page)> Post(Uri at, IEnumerable<KeyValuePair<string, string>> fields, CancellationToken cancel) => Follow(new HttpRequestMessage(HttpMethod.Post, at) { Content = new FormUrlEncodedContent(fields) }, cancel);

    async Task<(Uri At, IDocument Page)> Follow(HttpRequestMessage first, CancellationToken cancel)
    {
        var (at, answer) = await Walk(first, cancel);
        using (answer) return (at, await new HtmlParser().ParseDocumentAsync(await answer.Content.ReadAsStringAsync(cancel), cancel));
    }

    async Task<(Uri At, HttpResponseMessage Answer)> Walk(HttpRequestMessage first, CancellationToken cancel)
    {
        var request = first;
        for (var hop = 0; hop < 6; hop++)
        {
            var at = request.RequestUri!;
            if (at.Scheme != "https" && !Site.IsLoopback || at.Host != Site.Host || at.Port != Site.Port) throw new Problem("elsewhere", "nCore sent movo to another address, so movo stopped.");

            var wait = last + pause - DateTimeOffset.UtcNow;
            if (wait > TimeSpan.Zero) await Task.Delay(wait, cancel);
            var answer = await Send(request, cancel);
            last = DateTimeOffset.UtcNow;

            if ((int)answer.StatusCode is >= 300 and < 400 && answer.Headers.Location is { } next)
            {
                // Always a plain visit: what was typed is never sent a second time
                request = new HttpRequestMessage(HttpMethod.Get, new Uri(at, next));
                answer.Dispose();
                continue;
            }

            if (answer.IsSuccessStatusCode) return (at, answer);
            answer.Dispose();
            if (answer.StatusCode is HttpStatusCode.TooManyRequests) throw new Problem("busy", "nCore asks for a break. Try again in a few minutes.");
            throw new Problem("site-down", $"nCore answered with an error ({(int)answer.StatusCode}).");
        }

        throw new Problem("loop", "nCore keeps sending movo from page to page.");
    }

    async Task<HttpResponseMessage> Send(HttpRequestMessage request, CancellationToken cancel)
    {
        using (request)
            try
            {
                var at = request.RequestUri!;
                if (cookies.GetCookieHeader(at) is { Length: > 0 } mine) request.Headers.TryAddWithoutValidation("Cookie", mine);
                var answer = await http.SendAsync(request, cancel);
                foreach (var given in answer.Headers.TryGetValues("Set-Cookie", out var all) ? all : [])
                    try { cookies.SetCookies(at, given); }
                    catch (CookieException) { }
                return answer;
            }
            catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new Problem("no-answer", "nCore didn't answer in time."); }
            catch (HttpRequestException) { throw new Problem("no-answer", "nCore can't be reached from this computer."); }
    }

    public void Dispose() => http.Dispose();
}
