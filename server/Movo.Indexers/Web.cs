using System.Net;
using System.Net.Http.Headers;
using System.Text;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// Something is wrong at a site. Title is one short sentence without its full stop, Text what to do about it. Both are for people: no address with a key, no secret.
/// Field is what they typed wrong, if they did.
/// </summary>
public class SiteTrouble(TroubleKind kind, string title, string text = "", string? field = null, DateTimeOffset? until = null, string? movedTo = null, TestFix? fix = null) : Exception($"{title}.{(text.Length > 0 ? " " : "")}{text}")
{
    public TroubleKind Kind { get; } = kind;
    public string Title { get; } = title;
    public string Text { get; } = text;
    public string? Field { get; } = field;
    public DateTimeOffset? Until { get; } = until;
    public string? MovedTo { get; } = movedTo;
    public TestFix? Fix { get; } = fix;

    /// <summary>Turned away in person: nothing a repair or a wait mends.</summary>
    public static SiteTrouble Person(string name) => new(TroubleKind.SignIn, $"{name} wants to see a person", "movo can't answer that test and doesn't try. Sign in in your browser and paste the cookie.", fix: new(FixKind.Cookie, "Use a cookie"));
    public static SiteTrouble BadKey(string name) => new(TroubleKind.Key, $"{name} refuses this key", "Copy it again from your profile page there, without spaces. A new key replaces the old one, so an older copy stops working.", "key");
    public static SiteTrouble BadCookie(string name) => new(TroubleKind.Cookie, $"{name} doesn't know this cookie", "Sign in there again and copy it once more. If you signed out after copying, it stopped working.", "cookie");
    public static SiteTrouble Late(string name) => new(TroubleKind.Down, $"{name} didn't answer in time", "It may have a lot to do right now.", fix: AnyWay);
    public static readonly TestFix AnyWay = new(FixKind.AnyWay, "Add it anyway");
}

/// <summary>What lets movo in at one site. It is stored locked. Session is what the site gave back when movo signed in.</summary>
public sealed class Secret
{
    public string? Key { get; set; }
    public string? User { get; set; }
    public string? Password { get; set; }
    public string? Cookie { get; set; }
    /// <summary>The whole address of a feed, because it often holds a key.</summary>
    public string? Feed { get; set; }
    public Dictionary<string, string> Session { get; set; } = [];
    /// <summary>The browser a cookie was copied from, as it calls itself. Some sites let the cookie in only together with it.</summary>
    public string? Agent { get; set; }
    public string? ProxyPassword { get; set; }
    /// <summary>The site wanted six digits too, so only a person can sign in there again.</summary>
    public bool Coded { get; set; }

    /// <summary>What a person typed is the same. The session changes by itself.</summary>
    public bool Same(Secret other) => (Key, User, Password, Cookie, Feed) == (other.Key, other.User, other.Password, other.Cookie, other.Feed) && Fields.Count == other.Fields.Count && Fields.All(f => other.Fields.GetValueOrDefault(f.Key) == f.Value);

    /// <summary>What else a site of the public list asks for, by the names in its file.</summary>
    public Dictionary<string, string> Fields { get; set; } = [];
}

/// <summary>To: where the site sends its visitor from here, for whoever asked not to be taken along.</summary>
public sealed record Page(Uri At, HttpStatusCode Status, string? Type, string? Charset, byte[] Body, Uri? To = null)
{
    public string Text => Encoding().GetString(Body);

    public IDocument Html()
    {
        // Without a charset in the header the page says it itself, and the parser looks for that
        if (Charset is null) { using var stream = new MemoryStream(Body); return new HtmlParser().ParseDocument(stream); }
        return new HtmlParser().ParseDocument(Text);
    }

    public bool LooksLikeHtml => Type?.Contains("html", StringComparison.OrdinalIgnoreCase) == true || System.Text.Encoding.Latin1.GetString(Body, 0, Math.Min(Body.Length, 400)).TrimStart('\uFEFF', ' ', '\r', '\n', '\t') is var s && (s.StartsWith("<!doctype html", StringComparison.OrdinalIgnoreCase) || s.StartsWith("<html", StringComparison.OrdinalIgnoreCase));

    Encoding Encoding()
    {
        try { return Charset is null ? System.Text.Encoding.UTF8 : System.Text.Encoding.GetEncoding(Charset.Trim('"')); }
        catch (ArgumentException) { return System.Text.Encoding.UTF8; }
    }
}

/// <summary>
/// Whose site it is, when a stranger's file describes it. Own: every host that belongs to it, and so may hear what was typed. Such a site is on the internet, so nothing inside
/// the home network is asked for it, whatever a name points to.
/// </summary>
public sealed record Area(IReadOnlySet<string> Own);

/// <summary>What goes along with a question. Headers go only to the site itself. Stay: a page that sends its visitor somewhere else is the answer. Type: what is sent, when it isn't a form.</summary>
public sealed record Along(IReadOnlyDictionary<string, string>? Headers = null, bool Stay = false, string Type = "application/x-www-form-urlencoded")
{
    public static readonly Along Nothing = new(), Json = new(Type: "application/json");
}

/// <summary>
/// The only way movo talks to a site. What is typed or saved for a site goes to that site's own address and nowhere else: redirects are followed by hand,
/// pages never leave the site, and a file that lies somewhere else is fetched without any of it, and only from the public internet.
/// </summary>
public sealed class Web(Lines lines, TimeProvider clock, string name, Uri home, Secret secret, Gate gate, Via? via = null, Area? area = null)
{
    const int MostPage = 12_000_000, MostFile = 80_000_000;

    /// <summary>For a link that belongs to no site here: nothing is sent along, and only the public internet counts.</summary>
    public static Web Anywhere(Lines lines, TimeProvider clock, string host) => new(lines, clock, host, new("https://nowhere.invalid/"), new(), new(TimeSpan.Zero));

    static Web() => System.Text.Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    public string Name => name;
    public Uri Home => home;
    public Secret Secret => secret;
    public TimeProvider Clock => clock;
    public Lines Lines => lines;

    /// <summary>How many searches this used, and how many it may use.</summary>
    public int Asked { get; private set; }
    public int Left { get; init; } = int.MaxValue;

    /// <summary>What a test came up with. It counts like any other search.</summary>
    public int Found { get; set; }

    /// <summary>Counts one search. False when today's are used up.</summary>
    public bool MaySearch()
    {
        if (Asked >= Left) return false;
        Asked++;
        return true;
    }

    /// <summary>A page of the site itself.</summary>
    public async Task<Page> Get(Uri at, CancellationToken cancel, string? accept = null) => (await Follow(at, null, false, cancel, accept)).Page!;

    public async Task<Page> Post(Uri at, IEnumerable<KeyValuePair<string, string>> fields, CancellationToken cancel) => (await Follow(at, Letters.Form(fields, Encoding.UTF8), false, cancel)).Page!;

    /// <summary>The same for a site of the public list. form: what is sent, as it goes out, or null for a plain visit.</summary>
    public async Task<Page> Ask(Uri at, string? form, Along along, CancellationToken cancel) => (await Follow(at, form, false, cancel, null, along)).Page!;

    /// <summary>A .torrent or .nzb, wherever the site keeps it, or the magnet link it leads to. outside: whether a page that came instead is one for people who aren't signed in.</summary>
    public async Task<(byte[]? File, string? Magnet)> Download(Uri at, CancellationToken cancel, Func<IDocument, bool>? outside = null, string? form = null, Along? along = null)
    {
        var (page, magnet) = await Follow(at, form, true, cancel, null, along);
        if (magnet is not null) return (null, magnet);
        Check(page!);
        if (page!.LooksLikeHtml && outside?.Invoke(page.Html()) == false) throw new SiteTrouble(TroubleKind.Page, $"{name} shows a page before it gives the file", "Open this download there once in your browser and do what the page asks. After that movo gets the files too.");
        if (page.LooksLikeHtml) throw new SiteTrouble(secret is { Password: null, Cookie: null } ? TroubleKind.Page : TroubleKind.SignIn, $"{name} sent a web page in place of the file", secret.Password is null && secret.Cookie is null ? "" : "Your sign-in there may have ended.");
        return (page.Body, null);
    }

    /// <summary>Turns an answer that isn't a page into what a person can do about it.</summary>
    public void Check(Page page)
    {
        var status = (int)page.Status;
        if (status is >= 200 and < 300) return;
        throw status switch
        {
            401 => secret.Key is null ? new SiteTrouble(TroubleKind.SignIn, $"{name} doesn't let movo in") : SiteTrouble.BadKey(name),
            403 => new(TroubleKind.Down, $"{name} turned movo away", "It may want to see a real browser."),
            404 => new(TroubleKind.Page, $"{name} has no such page", "It answered with the number 404."),
            >= 500 => new(TroubleKind.Down, $"{name} has a problem of its own", $"It answered with the number {status}. You can add it and movo tries again every hour.", fix: SiteTrouble.AnyWay),
            _ => new(TroubleKind.Down, $"{name} answered with an error", $"The number is {status}."),
        };
    }

    /// <summary>Whether what was typed may go there.</summary>
    public bool IsHome(Uri at)
    {
        var better = home is { Scheme: "http", IsDefaultPort: true } && at is { Scheme: "https", IsDefaultPort: true };
        if (at.Host.Equals(home.Host, StringComparison.OrdinalIgnoreCase)) return at.Port == home.Port || better;
        return area?.Own.Contains(at.Host) == true && at.IsDefaultPort && (at.Scheme == home.Scheme || better);
    }

    async Task<(Page? Page, string? Magnet)> Follow(Uri at, string? form, bool file, CancellationToken cancel, string? accept = null, Along? along = null)
    {
        if (!file && !IsHome(at)) throw Elsewhere();
        along ??= Along.Nothing;
        for (var hop = 0; hop < 7; hop++)
        {
            if (at.Scheme is not ("http" or "https")) throw Elsewhere();
            var own = IsHome(at);
            using var request = new HttpRequestMessage(form is null || !own ? HttpMethod.Get : HttpMethod.Post, at);
            if (form is not null && own) request.Content = new StringContent(form, Encoding.ASCII, new MediaTypeHeaderValue(along.Type));
            if (own && Cookies(along.Headers?.GetValueOrDefault("Cookie")) is { Length: > 0 } cookies) request.Headers.TryAddWithoutValidation("Cookie", cookies);
            if (accept is not null) request.Headers.TryAddWithoutValidation("Accept", accept);
            if (own && secret.Agent is { } agent) request.Headers.TryAddWithoutValidation("User-Agent", agent);
            if (own) foreach (var (key, value) in along.Headers ?? new Dictionary<string, string>())
                if (value.Length > 0 && !key.Equals("Cookie", StringComparison.OrdinalIgnoreCase) && !key.StartsWith("Content-", StringComparison.OrdinalIgnoreCase) && !request.Headers.Contains(key)) request.Headers.TryAddWithoutValidation(key, value.ReplaceLineEndings(""));
            if ((!own || area is not null) && via is not null && !await lines.MayGo(at, cancel)) throw Nobody(new("", new Lines.AtHomeOnly()), at, own);
            if (own) await gate.Wait(clock, cancel);

            HttpResponseMessage answer;
            try { answer = await lines.To(own && area is null, via).SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancel); }
            catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw SiteTrouble.Late(name); }
            catch (HttpRequestException e) { throw Nobody(e, at, own); }

            using (answer)
            {
                if (own) Remember(answer);
                if ((int)answer.StatusCode is 301 or 302 or 303 or 307 or 308 && answer.Headers.Location is { } location)
                {
                    if (!Uri.TryCreate(at, location, out var next)) throw Elsewhere();
                    if (file && next.Scheme == "magnet") return (null, next.OriginalString);
                    if (along.Stay && !file && !Same(at, next)) return (new Page(at, answer.StatusCode, null, null, [], next), null);
                    if (at.Scheme == "https" && next.Scheme != "https") throw new SiteTrouble(TroubleKind.Down, $"{name} sent movo to an address without encryption", "Others could read along there, so movo stopped.");
                    if (!file && !IsHome(next)) throw (int)answer.StatusCode is 301 or 308 && next.Scheme is "http" or "https" ? Moved(next) : Elsewhere();
                    // Always a plain visit: what was typed is never sent a second time
                    (at, form) = (next, null);
                    continue;
                }

                if (answer.StatusCode is HttpStatusCode.TooManyRequests)
                    throw new SiteTrouble(TroubleKind.Limit, $"{name} asks for a break", "Too many questions came from your account.", until: RetryAt(answer) ?? clock.GetUtcNow().AddHours(1));

                var type = answer.Content.Headers.ContentType;
                try { return (new Page(at, answer.StatusCode, type?.MediaType, type?.CharSet, await Read(answer.Content, file ? MostFile : MostPage, cancel)), null); }
                catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw SiteTrouble.Late(name); }
                catch (Exception e) when (e is IOException or HttpRequestException or InvalidDataException) { throw new SiteTrouble(TroubleKind.Down, $"{name} stopped in the middle of its answer", "Try it once more."); }
            }
        }

        throw new SiteTrouble(TroubleKind.Down, $"{name} keeps sending movo from page to page", "Look at it in your browser.");
    }

    /// <summary>The same page, only with www or with encryption: a site puts its own address right that way, and it says nothing about who asks.</summary>
    static bool Same(Uri at, Uri next) => at.PathAndQuery == next.PathAndQuery && (at.Host.Equals(next.Host, StringComparison.OrdinalIgnoreCase) ? at.Scheme != next.Scheme : at.Host.Equals($"www.{next.Host}", StringComparison.OrdinalIgnoreCase) || next.Host.Equals($"www.{at.Host}", StringComparison.OrdinalIgnoreCase));

    SiteTrouble Elsewhere() => new(TroubleKind.Down, $"{name} sent movo to another address", "What you typed is only for this one, so movo stopped.");
    SiteTrouble Moved(Uri next) => new(TroubleKind.Moved, $"{name} says it is now at {next.Host}", "movo doesn't send your sign-in to a new address without asking.", "address", movedTo: next.GetLeftPart(UriPartial.Authority));
    SiteTrouble Inside() => new(TroubleKind.Down, $"{name} keeps this file at an address inside a home network", "movo doesn't go there.");

    static readonly bool Boxed = Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true";

    /// <summary>A name that exists and doesn't answer is down for a while. Anything else is more likely a slip of the pen.</summary>
    SiteTrouble Nobody(HttpRequestException e, Uri at, bool own)
    {
        if (e.InnerException is Lines.AtHomeOnly) return own ? new(TroubleKind.Down, $"{at.Host} leads into a home network", "movo doesn't go there for a site from the internet.") : Inside();
        var where = own && !at.IsDefaultPort ? $"{at.Host}:{at.Port}" : at.Host;
        if (via is not null && e.HttpRequestError is HttpRequestError.ProxyTunnelError) return new(TroubleKind.Down, $"The proxy doesn't open {where}", "Look at its settings, or take it out.");
        if (e.HttpRequestError is HttpRequestError.SecureConnectionError) return new(TroubleKind.Down, $"{where} has a certificate that isn't right", "movo sent nothing, because somebody could be in between.", "address");
        if (own && at.IsLoopback && Boxed) return new(TroubleKind.Down, "localhost is movo itself here", "movo runs in a Docker container, and inside it localhost means the container, not your server. Use the server's own address.", "address");
        var named = at.Host.Contains('.') && !System.Net.IPAddress.TryParse(at.Host, out _);
        return named && e.HttpRequestError is not HttpRequestError.NameResolutionError
            ? new(TroubleKind.Down, $"{at.Host} is down", "The address exists, but the site doesn't answer right now. You can add it and movo tries again every hour.", fix: SiteTrouble.AnyWay)
            : new(TroubleKind.Down, $"Nothing answers at {where}", "Check the address and the number after the colon, and that it is running.", "address");
    }

    DateTimeOffset? RetryAt(HttpResponseMessage answer)
    {
        var at = answer.Headers.RetryAfter is { } r ? r.Date ?? (r.Delta is { } d ? clock.GetUtcNow() + d : null) : null;
        return at is { } t && t < clock.GetUtcNow().AddDays(1) ? t : null;
    }

    internal static async Task<byte[]> Read(HttpContent content, int most, CancellationToken cancel)
    {
        await using var from = await content.ReadAsStreamAsync(cancel);
        using var to = new MemoryStream();
        var part = new byte[81920];
        for (int n; (n = await from.ReadAsync(part, cancel)) > 0;)
        {
            if (to.Length + n > most) throw new SiteTrouble(TroubleKind.Page, "The answer is far too big", "movo stopped reading it.");
            to.Write(part, 0, n);
        }

        return to.ToArray();
    }

    // ---------- Cookies: the pasted one, or the ones the site gave when movo signed in ----------

    string Cookies(string? more)
    {
        var all = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var part in $"{more};{secret.Cookie}".Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
            if (part.IndexOf('=') is > 0 and var eq) all[part[..eq]] = part[(eq + 1)..];
        foreach (var (key, value) in secret.Session) all[key] = value;
        return string.Join("; ", all.Select(c => $"{c.Key}={c.Value}"));
    }

    void Remember(HttpResponseMessage answer)
    {
        if (!answer.Headers.TryGetValues("Set-Cookie", out var lines)) return;
        foreach (var line in lines)
        {
            var parts = line.Split(';', StringSplitOptions.TrimEntries);
            if (parts[0].IndexOf('=') is not (> 0 and var eq)) continue;
            var (key, value) = (parts[0][..eq], parts[0][(eq + 1)..]);
            var over = parts.Skip(1).Any(p => p.Equals("max-age=0", StringComparison.OrdinalIgnoreCase) || p.StartsWith("expires=", StringComparison.OrdinalIgnoreCase) && DateTimeOffset.TryParse(p[8..], out var end) && end < clock.GetUtcNow());
            if (over || value is "" or "deleted") secret.Session.Remove(key);
            else if (secret.Session.Count < 60 && value.Length < 4096) secret.Session[key] = value;
        }
    }
}

/// <summary>One request at a time for each site, with a pause in between if the site wants one.</summary>
public sealed class Gate(TimeSpan pause)
{
    readonly SemaphoreSlim one = new(1, 1);
    DateTimeOffset next;

    public async Task Wait(TimeProvider clock, CancellationToken cancel)
    {
        if (pause <= TimeSpan.Zero) return;
        await one.WaitAsync(cancel);
        try
        {
            if (next - clock.GetUtcNow() is { Ticks: > 0 } wait) await Task.Delay(wait, clock, cancel);
            next = clock.GetUtcNow() + pause;
        }
        finally { one.Release(); }
    }
}
