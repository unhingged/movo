using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// Counts how often a site refused a name and password. Many lock an account that keeps getting it wrong, so a person has three tries,
/// and movo by itself never sends what was refused once more. A restored backup changes nothing about that: the site remembers too.
/// </summary>
public sealed class Refusals(TimeProvider clock)
{
    static readonly TimeSpan Rest = TimeSpan.FromMinutes(30);
    readonly ConcurrentDictionary<string, (int Times, DateTimeOffset Last)> all = new(StringComparer.OrdinalIgnoreCase);
    readonly ConcurrentDictionary<string, string> refused = new(StringComparer.OrdinalIgnoreCase);
    readonly ConcurrentDictionary<string, SemaphoreSlim> turns = new(StringComparer.OrdinalIgnoreCase);

    static string Which(Secret s) => Ids.Hash($"{s.User}\n{s.Password}");

    /// <summary>One sign-in at a time, so that a check and a search don't both send the same wrong password.</summary>
    public SemaphoreSlim Turn(Uri site) => turns.GetOrAdd(site.Host, _ => new(1, 1));

    int Times(string host) => all.TryGetValue(host, out var r) && clock.GetUtcNow() - r.Last < Rest ? r.Times : 0;

    public void Check(Uri site, string name, Secret secret, bool byHand)
    {
        if (!byHand && refused.TryGetValue(site.Host, out var which) && which == Which(secret)) throw new SiteTrouble(TroubleKind.SignIn, $"{name} refused this name and password", "movo doesn't send them again by itself.", "password");
        if (Times(site.Host) >= 3) throw Stop(name);
    }

    /// <summary>beside: the field for the six digits is right next to the password there and was left empty, so that may be what is missing.</summary>
    public SiteTrouble Add(Uri site, string name, Secret secret, bool beside = false)
    {
        refused[site.Host] = Which(secret);
        var times = Times(site.Host) + 1;
        all[site.Host] = (times, clock.GetUtcNow());
        return times >= 3 ? Stop(name)
            : new(TroubleKind.SignIn, $"{name} refuses this name and password", $"movo tries {(times == 2 ? "once more" : "2 more times")} at most, so that the site doesn't lock your account.{(beside ? " If you type a code there too, it needs that as well." : "")}", "password");
    }

    static SiteTrouble Stop(string name) => new(TroubleKind.Locked, "movo stops here", $"{name} refused the name and password 3 times. Many sites lock an account after a few more. Sign in on the site yourself first, or choose a new password there.", fix: new(FixKind.Unlock, "I can sign in there now"));

    public void Clear(Uri site)
    {
        all.TryRemove(site.Host, out _);
        refused.TryRemove(site.Host, out _);
    }
}

/// <summary>A site that is described by a site file. byHand: a person pressed Test, so a name and password that were refused may be tried again. helper opens a site that wants to see a real browser.</summary>
public sealed partial class FileSite(Web web, SiteText about, Refusals refusals, string? code = null, bool byHand = false, Helper? helper = null) : ISite
{
    [GeneratedRegex(@"^[\d.,\s]+[KMGT]i?B(ytes)?$", RegexOptions.IgnoreCase)] private static partial Regex OnlySize();

    Uri At(string path) => new(web.Home, path);

    internal const string Anybody = ".g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey]";

    /// <summary>A test for people, in the forms that are known everywhere and the one this site has of its own.</summary>
    string Person => about.SignIn?.Person is { } own ? $"{Anybody}, {own}" : Anybody;

    bool Borrowed => web.Secret.Cookie is not null;
    /// <summary>A site that checks every visitor sends an error, or its test, in place of the page.</summary>
    internal static bool TurnedAway(Page page) => page.Status is System.Net.HttpStatusCode.Forbidden or System.Net.HttpStatusCode.ServiceUnavailable && page.LooksLikeHtml;

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        var (name, host, login) = (web.Name, web.Home.Host, about.Way is SiteWay.Login && !Borrowed);
        var visit = about.Way is SiteWay.Nothing ? "Come back with your visit" : "Show it the cookie";
        var last = about.Way is SiteWay.Key ? "Check the key with a real search" : "Search for something";
        steps.Plan([.. helper is null ? (string[])["Reach the address"] : ["Reach the helper", $"Let it open {name}"], .. login ? (string[])[$"Sign in as {web.Secret.User}"] : [], .. login && code is not null ? (string[])["Give the code"] : [], .. Borrowed ? (string[])[visit] : [], last]);

        if (helper is not null)
        {
            await steps.Do("Reach the helper", async () => { await helper.Reach(cancel); return 0; }, _ => "It answers");
            await steps.Do($"Let it open {name}", async () => { await helper.Visit(web.Home, name, web.Secret, cancel); return 0; }, _ => "The site let it in this time");
        }
        else
        {
            var started = web.Clock.GetTimestamp();
            await steps.Do("Reach the address", async () => { var page = await web.Get(about.SignIn is { } form ? At(form.Page) : web.Home, cancel); if ((int)page.Status >= 500 && !about.Checks) web.Check(page); return page; }, _ => $"{host} answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        }

        if (login)
        {
            // A session that still counts stays. Signing in anew would ask for a code that nobody needs yet
            var asks = await steps.Do($"Sign in as {web.Secret.User}", async () => code is null && web.Secret.Session.Count > 0 && about.SignIn!.SignedIn is not null && !IsOutside((await web.Get(web.Home, cancel)).Html()) ? null : await Enter(code, cancel), page => page is null && code is null ? "Signed in" : "Name and password are right");
            if (asks is not null || code is not null) await steps.Do("Give the code", async () => { if (asks is not null) await Give(asks, code, cancel); return 0; }, _ => "Signed in. movo keeps the session, not the code");
        }

        if (Borrowed) await steps.Do(visit, async () =>
        {
            var page = await web.Get(web.Home, cancel);
            if (about.Checks && TurnedAway(page)) throw Helper.TurnedAway(name, true);
            web.Check(page);
            var html = page.Html();
            if (html.QuerySelector(Person) is not null || about.Way is not SiteWay.Nothing && IsOutside(html)) throw SiteTrouble.BadCookie(name);
            return 0;
        }, _ => about.Way is SiteWay.Nothing ? "The site let movo in this time" : "The site knows you, so movo is signed in");

        var title = about.Movies ? "Arrival" : "Slow Horses";
        web.Found = (await steps.Do(last, () => Look(about.Search, about.Movies, new() { ["words"] = title, ["title"] = title }, cancel), found => $"{(found.Count == 0 ? $"It answers, with nothing for {title}" : $"{Say.Many(found.Count, "result")} for {title}")}{(about is { Way: SiteWay.Key, PerDay: { } most } ? $". It allows {most:N0} searches a day" : "")}")).Count;
    }

    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        var (part, movie) = (ask.Season is { } s ? ask.Episode is { } e ? $"S{s:00}E{e:00}" : $"S{s:00}" : "", ask.Title.Kind is TitleKind.Movie);
        Dictionary<string, string> Values(string name) => new() { ["words"] = $"{name} {part}".Trim(), ["title"] = name, ["part"] = part, ["season"] = $"{ask.Season}", ["episode"] = $"{ask.Episode}", ["imdb"] = ask.Title.ImdbId ?? "", ["year"] = $"{ask.Title.Year}" };

        if (about.ByImdb is { } byNumber && ask.Title.ImdbId is { Length: > 2 } imdb)
        {
            // Many look for the digits anywhere in a number. A short one, which begins with a zero, may be a part of another, so there the name decides
            var sure = imdb[2] != '0';
            var found = (await Look(byNumber, movie, Values(""), cancel)).Select(h => h with { Sure = sure }).ToList();
            if (found.Any(h => ReleaseName.Read(h.Name) is var f && Titles.Is(f, ask.Title, sure) && (ask.Season is not { } n || f.Seasons.Contains(n)))) return found;
        }

        foreach (var name in Titles.Names(ask.Title))
        {
            var found = await Look(about.Search, movie, Values(name), cancel);
            if (found.Count > 0) return found;
        }

        return [];
    }

    async Task<IReadOnlyList<Hit>> Look(string path, bool movie, Dictionary<string, string> values, CancellationToken cancel)
    {
        if (!web.MaySearch()) return [];
        (values["kind"], values["key"]) = (movie ? about.MovieWord : about.SeriesWord, web.Secret.Key ?? "");
        var (answer, page) = await Ask();
        if (page is not null && IsOutside(page))
        {
            // The session is over. One more try with what is saved, and no guessing after that
            if (about.Way is SiteWay.Key) throw SiteTrouble.BadKey(web.Name);
            if (Borrowed || about.Way is not SiteWay.Login) throw SiteTrouble.BadCookie(web.Name);
            if (await Enter(null, cancel) is not null) throw new CodeWanted(web.Name);
            (answer, page) = await Ask();
            if (page is not null && IsOutside(page)) throw new SiteTrouble(TroubleKind.SignIn, $"{web.Name} doesn't keep movo signed in", "Sign in there in your browser and look whether it says why.", "password");
        }

        if (about.Gazelle) return Gazelle.Read(web, answer, web.Home);
        var rows = page!.QuerySelectorAll(about.Rows);
        var found = rows.Select(r => ToHit(r)).OfType<Hit>().ToList();
        if (found.Count == 0 && about.Nothing is { } nothing && page.QuerySelector(nothing) is null || found.Count == 0 && rows.Length > 3) throw new SiteTrouble(TroubleKind.Page, $"{web.Name} answers, but movo can't read what it finds", "The site may have changed its pages.");
        return found;

        // Without a page when the site answers in JSON, as only somebody who is signed in gets it
        async Task<(Page, IDocument?)> Ask()
        {
            var at = At(SiteText.Fill(path, values));
            Task<Page> Send() => about.Send is null ? web.Get(at, cancel) : web.Post(at, Fields(SiteText.Fill(about.Send, values)), cancel);
            var answer = await Send();
            if (about.Checks && TurnedAway(answer))
            {
                // What the helper brought back has run out, so it goes once more
                if (helper is null) throw Helper.TurnedAway(web.Name, Borrowed);
                await helper.Visit(web.Home, web.Name, web.Secret, cancel);
                answer = await Send();
            }

            if (about.Way is SiteWay.Key && (int)answer.Status is 401 or 403) throw SiteTrouble.BadKey(web.Name);
            web.Check(answer);
            return (answer, about.Gazelle && !answer.LooksLikeHtml ? null : answer.Html());
        }
    }

    static IEnumerable<KeyValuePair<string, string>> Fields(string sent) => sent.Split('&', StringSplitOptions.RemoveEmptyEntries).Select(p => p.Split('=', 2)).Select(p => KeyValuePair.Create(Uri.UnescapeDataString(p[0].Replace('+', ' ')), p.Length > 1 ? Uri.UnescapeDataString(p[1].Replace('+', ' ')) : ""));

    bool IsOutside(IDocument page) => about.SignIn?.SignedIn is { } sign ? page.QuerySelector(sign) is null : about.Way is not SiteWay.Nothing && page.QuerySelector("input[type=password]") is not null;

    Hit? ToHit(IElement row)
    {
        string? Get(string key, Func<string, bool>? fits = null) => about.Row.GetValueOrDefault(key)?.In(row, fits);
        if (Get("name") is not { Length: < 500 } name) return null;
        var direct = Get("link");
        if ((direct ?? Get("page")) is not { } link) return null;
        if (!link.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase)) { if (!Uri.TryCreate(web.Home, link, out var at) || at.Scheme is not ("http" or "https")) return null; link = at.AbsoluteUri; }
        // The number may have words around it: "12 people"
        var seeds = Get("sharing") is { } s && Regex.Match(s.Replace(",", "").Replace(" ", ""), @"\d{1,7}") is { Success: true } m ? int.Parse(m.Value) : (int?)null;
        return new(name, (direct is null ? "page " : "") + link, Rss.SizeOf(Get("size", OnlySize().IsMatch)) ?? 0, about.Protocol is Protocol.Torrent ? seeds : null, When(Get("added", s => When(s) is not null)), Rule: about.Rule);
    }

    DateTimeOffset? When(string? text) => text is null ? null : about.DateFormat is not { } format ? Dates.Read(text, web.Clock.GetUtcNow())
        : DateTimeOffset.TryParseExact(text, format, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AllowWhiteSpaces, out var exact) ? exact : null;

    // ---------- Signing in, with the site's own form ----------

    internal static string Digits(string? code) => new([.. (code ?? "").Where(char.IsAsciiDigit)]);

    /// <summary>Sends the name and the password. Gives back the page that asks for the code, or null when it is in.</summary>
    async Task<Page?> Enter(string? sixDigits, CancellationToken cancel)
    {
        var turn = refusals.Turn(web.Home);
        await turn.WaitAsync(cancel);
        try { return await EnterNow(Digits(sixDigits), cancel); }
        finally { turn.Release(); }
    }

    async Task<Page?> EnterNow(string digits, CancellationToken cancel)
    {
        var form = about.SignIn!;
        var (user, password) = (web.Secret.User, web.Secret.Password);
        if (string.IsNullOrWhiteSpace(user) || string.IsNullOrEmpty(password)) throw new SiteTrouble(TroubleKind.SignIn, $"{web.Name} wants a name and a password", field: "user");
        refusals.Check(web.Home, web.Name, web.Secret, byHand);
        if (helper is null) web.Secret.Session.Clear();

        var page = await web.Get(At(form.Page), cancel);
        if (helper is null && about.Checks && TurnedAway(page)) throw Helper.TurnedAway(web.Name, false);
        var first = page.Html();
        if (form.Proof is not null && first.QuerySelector(form.Form ?? "form")?.QuerySelector(Person) is not null) throw SiteTrouble.Person(web.Name);
        var proof = form.Proof is not null && first.QuerySelector("[name=response]") is not null && first.QuerySelector($"[name='{form.Password}']") is null ? await Prove(form.Proof, user, password, cancel) : null;
        var (_, filled) = Fill(page, form.Form, [(form.User, user), proof is null ? (form.Password, password) : ("response", proof)]);
        // Some have the field for the code next to the password, others ask on a page of their own
        var beside = form.Code is { } six && filled.Form.QuerySelector($"[name='{six}']") is not null;
        if (beside && digits.Length > 0) filled.Fields.Add(new(form.Code!, digits));
        if (form.Stay is { } box && filled.Form.QuerySelector($"[name='{box}']") is { } tick && filled.Fields.All(f => f.Key != box)) filled.Fields.Add(new(box, tick.GetAttribute("value") ?? "on"));
        var answer = await web.Post(filled.To, filled.Fields, cancel);
        web.Check(answer);
        var next = answer.Html();
        if (IsOutside(next) || form.SignedIn is null)
        {
            if (form.Code is { } field && (next.QuerySelector($"[name='{field}']") is not null && next.QuerySelector("input[type=password]") is null || form.CodePage is { } own && answer.At.PathAndQuery == At(own).PathAndQuery)) return answer;
            if (IsOutside(next)) throw next.QuerySelector(Person) is not null ? SiteTrouble.Person(web.Name) : refusals.Add(web.Home, web.Name, web.Secret, beside && digits.Length == 0);
        }

        refusals.Clear(web.Home);
        return null;
    }

    /// <summary>What the browser works out on a site that doesn't want the password itself: the answer to a question, which only somebody who knows it can give.</summary>
    async Task<string> Prove(string page, string user, string password, CancellationToken cancel)
    {
        static string Hash(string s) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(s)));
        var answer = await web.Post(At(page), [new("username", user)], cancel);
        web.Check(answer);
        try
        {
            using var json = JsonDocument.Parse(answer.Body);
            var asks = json.RootElement.GetProperty("data");
            return Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(asks.GetProperty("challenge").GetString()!), Encoding.UTF8.GetBytes(Hash(asks.GetProperty("secret").GetString() + Hash(password)))));
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or ArgumentNullException) { throw Changed(); }
    }

    SiteTrouble Changed() => new(TroubleKind.Page, $"The sign-in page of {web.Name} looks different from what {(about.Program is null ? "its site file says" : "movo expects")}", "movo sent no password. You can still try the cookie of your browser.", fix: new(FixKind.Cookie, "Use a cookie"));

    async Task Give(Page asks, string? sixDigits, CancellationToken cancel)
    {
        var (field, digits) = (about.SignIn!.Code!, Digits(sixDigits));
        if (digits.Length == 0) throw new CodeWanted(web.Name);
        var (_, second) = Fill(asks, null, [(field, digits)]);
        var answer = await web.Post(second.To, second.Fields, cancel);
        web.Check(answer);
        var page = answer.Html();
        if (IsOutside(page) || page.QuerySelector($"[name='{field}']") is not null) throw new SiteTrouble(TroubleKind.Code, "This code doesn't work any more", "Each one works once, for a short time. Type the one that shows now.", "code");
        refusals.Clear(web.Home);
    }

    /// <summary>The site's own form with what the person typed. Its hidden fields go back as they came.</summary>
    (IDocument Page, (Uri To, List<KeyValuePair<string, string>> Fields, IElement Form) Filled) Fill(Page answer, string? selector, (string Name, string Value)[] typed)
    {
        web.Check(answer);
        var page = answer.Html();
        var form = (selector is null ? page.QuerySelectorAll("form").FirstOrDefault(f => typed.All(t => f.QuerySelector($"[name='{t.Name}']") is not null)) : page.QuerySelector(selector)) ?? throw Changed();
        if (form.QuerySelector(Person) is not null) throw SiteTrouble.Person(web.Name);
        if (typed.Any(t => form.QuerySelector($"[name='{t.Name}']") is null)) throw Changed();
        // Web.Post refuses an address that isn't the site's own
        return (page, (Uri.TryCreate(answer.At, form.GetAttribute("action") ?? "", out var to) ? to : answer.At, Sent(form, typed), form));
    }

    /// <summary>What a browser would send: the hidden fields as they came, the boxes that are ticked already, what was typed, and the button that was pressed, because some look for it.</summary>
    internal static List<KeyValuePair<string, string>> Sent(IElement form, IReadOnlyList<(string Name, string Value)> typed)
    {
        var fields = form.QuerySelectorAll("input[type=hidden][name], input[type=checkbox][name][checked], input[type=radio][name][checked]").Select(i => KeyValuePair.Create(i.GetAttribute("name")!, i.GetAttribute("value") ?? (i.GetAttribute("type") is "hidden" ? "" : "on"))).Where(f => typed.All(t => t.Name != f.Key)).ToList();
        fields.AddRange(typed.Select(t => KeyValuePair.Create(t.Name, t.Value)));
        if (form.QuerySelector("[type=submit][name]") is { } button && fields.All(f => f.Key != button.GetAttribute("name"))) fields.Add(new(button.GetAttribute("name")!, button.GetAttribute("value") ?? ""));
        return fields;
    }

    // ---------- Files ----------

    public async Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel)
    {
        if (link.StartsWith("magnet:", StringComparison.Ordinal)) return (null, link);
        if (!link.StartsWith("page ", StringComparison.Ordinal))
        {
            try { return await web.Download(new Uri(link), cancel, IsOutside); }
            catch (SiteTrouble e) when (e.Kind is TroubleKind.SignIn && about.Way is SiteWay.Login && !Borrowed)
            {
                // The session is over. The search may have been hours ago
                if (await Enter(null, cancel) is not null) throw new CodeWanted(web.Name);
                return await web.Download(new Uri(link), cancel, IsOutside);
            }
        }

        var page = await web.Get(new Uri(link[5..]), cancel);
        web.Check(page);
        var html = page.Html();
        if (IsOutside(html) && about.Way is SiteWay.Login && web.Secret.Cookie is null)
        {
            if (await Enter(null, cancel) is not null) throw new CodeWanted(web.Name);
            html = (await web.Get(new Uri(link[5..]), cancel)).Html();
        }

        if (about.Download!.In(html.DocumentElement) is not { } file) throw new SiteTrouble(TroubleKind.Page, $"movo can't find the download on that page of {web.Name}");
        return file.StartsWith("magnet:?", StringComparison.OrdinalIgnoreCase) ? (null, file) : await web.Download(new Uri(page.At, file), cancel, IsOutside);
    }

    /// <summary>The name comes from the file later. It needs "download-link" in the site file.</summary>
    public Task<Hit?> Open(Uri page, CancellationToken cancel) => Task.FromResult(about.Download is null ? null : new Hit("", $"page {page.AbsoluteUri}", 0, null, null, Rule: about.Rule));
}
