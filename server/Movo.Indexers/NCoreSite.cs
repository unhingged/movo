using System.Text.RegularExpressions;
using AngleSharp.Dom;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// nCore in the list of sites, written from the site's own pages. It signs in by itself again when nCore ends a session, once and with what is saved.
/// Where nCore wants six digits as well, it asks a person.
/// </summary>
public sealed partial class NCoreSite(NCore door, Web web, string? code, bool byHand) : ISite
{
    /// <summary>nCore shows 25 on a page. A series with many seasons has more, and further back it gets old.</summary>
    const int MostPages = 3;

    static readonly TestFix Cookie = new(FixKind.Cookie, "Use a cookie");
    static readonly TitleInfo Probe = new("m-329865", TitleKind.Movie, "Arrival", "Arrival", 2016, [], [], "en", "tt2543164", null, 116, null);

    [GeneratedRegex(@"(\d{4}-\d\d-\d\d)\s*(\d\d:\d\d:\d\d)")] private static partial Regex DayText();
    [GeneratedRegex(@"imdb\.com/title/(tt\d+)", RegexOptions.IgnoreCase)] private static partial Regex ImdbText();
    [GeneratedRegex(@"[?&]id=(\d+)")] private static partial Regex IdText();
    [GeneratedRegex(@"[?&]tipus=(\w+)")] private static partial Regex KindText();

    Secret Secret => web.Secret;

    // ---------- The way in ----------

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        const string look = "Search for something";
        var (sign, by) = ($"Sign in as {Secret.User?.Trim()}", Secret.Cookie);
        steps.Plan(["Reach the address", .. by is not null ? (string[])["Show it the cookie"] : code is null ? [sign] : [sign, "Give the code"], look]);
        var started = web.Clock.GetTimestamp();
        await steps.Do("Reach the address", () => Try(async () => { await door.Reach(cancel); return 0; }), _ => $"{NCore.Real.Host} answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        if (by is not null) await steps.Do("Show it the cookie", () => Try(async () => { await door.Borrow(by, cancel); return 0; }), _ => "The site knows you, so movo is signed in");
        else
        {
            // nCore takes the password and the code together, so a refusal can mean either. And when it asks for a code, the password may still be wrong
            SiteTrouble? late = null;
            await steps.Do(sign, async () =>
            {
                // A visit that still counts goes on. Signing in anew would ask for a code that nobody needs yet
                if (code is null && Secret.Session.Count > 0 && await Try(() => door.Resume(Secret.Session, cancel))) return 0;
                if (code is null && Secret.Coded && !byHand) throw new CodeWanted("nCore");
                if (door.SignedIn) door.SignOut();
                try
                {
                    if (await Try(() => door.SignIn(Secret.User ?? "", Secret.Password ?? "", code, cancel)) is SignInResult.NeedsCode) late = new CodeWanted("nCore", $"Type the six digits and test again. If you never switched that on, check your name and password, or use the cookie of your browser. {More}", Cookie);
                    else Secret.Coded = code is not null;
                }
                catch (SiteTrouble e) when (e.Kind is TroubleKind.Code) { late = e; }
                return 0;
            }, _ => late is not null ? "It wants a code" : code is not null ? "Name and password are right" : "Signed in");
            if (late is not null || code is not null) await steps.Do("Give the code", () => late is null ? Task.FromResult(0) : throw late, _ => "Signed in. movo keeps the session, not the code");
            Secret.Session = door.Session;
        }

        web.Found = (await steps.Do(look, () => Look(Probe.ImdbId!, "imdb", Kinds(TitleKind.Movie, []), Probe, cancel), found => found.Count > 0 ? $"Finds {Probe.Name}" : $"It answers, with nothing for {Probe.Name}")).Count;
    }

    string More => $"movo tries {(door.Left == 1 ? "once more" : $"{door.Left} more times")} at most, so that the site doesn't lock your account.";

    /// <summary>Signs in with what is saved. The password goes out only once: after a refusal a person has to look.</summary>
    async Task Enter(CancellationToken cancel)
    {
        await door.Entering.WaitAsync(cancel);
        try
        {
            if (!door.SignedIn)
            {
                if (Secret.Cookie is { } cookie) { await Try(async () => { await door.Borrow(cookie, cancel); return 0; }); return; }
                if (Secret.Session.Count == 0 || !await Try(() => door.Resume(Secret.Session, cancel)))
                {
                    Secret.Session = [];
                    if (Secret.Coded) throw new CodeWanted("nCore");
                    if (Secret.Password is null || door.Left < 3) throw new SiteTrouble(TroubleKind.SignIn, "nCore needs you to sign in again", field: "password");
                    if (await Try(() => door.SignIn(Secret.User ?? "", Secret.Password, null, cancel)) is SignInResult.NeedsCode)
                    {
                        Secret.Coded = true;
                        throw new CodeWanted("nCore");
                    }
                }
            }

            // Only what a password gave. A cookie of a browser stays what it is
            if (Secret.Cookie is null) Secret.Session = door.Session;
        }
        finally { door.Entering.Release(); }
    }

    /// <summary>Does something as somebody who is signed in. When nCore has ended the session, movo comes back once.</summary>
    async Task<T> Inside<T>(Func<Task<T>> run, CancellationToken cancel)
    {
        await Enter(cancel);
        try { return await Try(run); }
        catch (Over) { Secret.Session = []; }

        await Enter(cancel);
        return await Try(run);
    }

    sealed class Over() : SiteTrouble(TroubleKind.SignIn, "nCore doesn't keep movo signed in", "Sign in there in your browser and look whether it says why.", "password");

    async Task<T> Try<T>(Func<Task<T>> run)
    {
        try { return await run(); }
        catch (Problem p)
        {
            throw p.Code switch
            {
                "refused" when code is not null && door.Left > 0 => new SiteTrouble(TroubleKind.Code, "This code doesn't work any more", $"Each one works once, for a short time. Type the one that shows now. If it goes on, check your name and password. {More}", "code", fix: Cookie),
                "refused" when door.Left > 0 => new(TroubleKind.SignIn, "nCore refuses this name and password", More, "password"),
                "refused" or "stopped" => new(TroubleKind.Locked, "movo stops here", "nCore didn't let it in 3 times. Many sites lock an account after a few more. Sign in on the site yourself first. Then use the cookie of your browser, or wait a day.", fix: Cookie),
                "person" => SiteTrouble.Person("nCore"),
                "cookie" => SiteTrouble.BadCookie("nCore"),
                "signed-out" => new Over(),
                "empty" => new(TroubleKind.SignIn, "nCore wants a name and a password", field: "user"),
                "busy" => new(TroubleKind.Limit, "nCore asks for a break", "Try again in a few minutes."),
                "changed" => new(TroubleKind.Page, "nCore's sign-in page looks different from what movo knows", "movo sent nothing."),
                "unclear" => new(TroubleKind.Page, "nCore answered with a page movo doesn't know", "It can't tell whether you are signed in. Look at nCore in your browser."),
                "no-file" => new(TroubleKind.Page, p.Message.TrimEnd('.')),
                _ => new(TroubleKind.Down, "nCore doesn't answer", "Try again in a few minutes."),
            };
        }
    }

    // ---------- Searching ----------

    /// <summary>
    /// By number first: nCore names many films in Hungarian, and its number is the same in every language. For a series that brings every season, so when
    /// the wanted one isn't among them, movo asks by name as well.
    /// </summary>
    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        var kinds = Kinds(ask.Title.Kind, ask.Skipped);
        if (kinds.Count == 0) return [];
        IReadOnlyList<Hit> found = ask.Title.ImdbId is { Length: > 0 } number ? await Look(number, "imdb", kinds, ask.Title, cancel) : [];
        if (found.Any(h => Has(h, ask))) return found;

        var tag = ask.Season is { } s ? ask.Episode is { } e ? $" S{s:00}E{e:00}" : $" S{s:00}" : "";
        foreach (var name in Titles.Names(ask.Title))
            if (await Look(name + tag, "name", kinds, ask.Title, cancel) is { Count: > 0 } more) return [.. found, .. more];
        return found;
    }

    static bool Has(Hit hit, Ask ask)
    {
        if (ask.Season is not { } season) return true;
        var (facts, whole) = hit.Read();
        return whole || facts.Seasons.Contains(season) && (ask.Episode is not { } episode || facts.Episodes.Count == 0 || facts.Episodes.Contains(episode));
    }

    async Task<IReadOnlyList<Hit>> Look(string words, string by, IReadOnlyList<string> kinds, TitleInfo title, CancellationToken cancel) =>
        web.MaySearch() ? [.. (await Inside(() => door.Search(words, by, kinds, MostPages, cancel), cancel)).SelectMany(p => Read(p, title)).DistinctBy(h => h.Link)] : [];

    /// <summary>nCore's categories, each in Hungarian and in other languages. A category somebody switched off in movo is left out.</summary>
    static IReadOnlyList<string> Kinds(TitleKind kind, IReadOnlyList<int> skipped)
    {
        (string[] Names, int[] Numbers)[] all = kind is TitleKind.Movie ? [(["hd"], [2040, 2045]), (["xvid"], [2030]), (["dvd", "dvd9"], [2050])] : [(["hdser"], [5040, 5045]), (["xvidser", "dvdser"], [5030])];
        return [.. all.Where(k => !k.Numbers.All(skipped.Contains)).SelectMany(k => k.Names).SelectMany(n => new[] { $"{n}_hun", n })];
    }

    /// <summary>One page of nCore's list.</summary>
    public static IReadOnlyList<Hit> Read(IDocument page, TitleInfo? title)
    {
        var rows = page.QuerySelectorAll(".box_torrent");
        var found = rows.Select(r => One(r, title)).OfType<Hit>().ToList();
        // Its search form is on every page, also when it finds nothing
        var changed = rows.Length == 0 ? page.QuerySelector("[name=mire]") is null || page.QuerySelectorAll("a[href*='action=details']").Length > 3 : found.Count == 0;
        return changed ? throw new SiteTrouble(TroubleKind.Page, "nCore answers, but movo can't read what it finds", "It may have changed its pages.") : found;
    }

    static Hit? One(IElement row, TitleInfo? title)
    {
        string? Text(string box) => row.QuerySelector($".box_{box}2, .box_{box}")?.TextContent.Trim();
        // The words of the link are cut off, its title isn't
        var link = row.QuerySelectorAll("a[href*='action=details'][title]").FirstOrDefault();
        if (link?.GetAttribute("title") is not { Length: > 0 } name || IdText().Match(link.GetAttribute("href")!) is not { Success: true } id || Rss.SizeOf(Text("meret")) is not { } size) return null;

        var kind = row.QuerySelector(".box_alap_img a[href*='tipus=']")?.GetAttribute("href") is { } h ? KindText().Match(h).Groups[1].Value : "";
        var number = row.QuerySelectorAll("a[href*='imdb.com/title/']").Select(a => ImdbText().Match(a.GetAttribute("href")!)).FirstOrDefault(m => m.Success)?.Groups[1].Value;
        return new(name.Trim(), $"{NCore.Real}torrents.php?action=details&id={id.Groups[1].Value}", size, int.TryParse(Regex.Replace(Text("s") ?? "", @"\D", ""), out var seeds) ? seeds : null, When(Text("feltoltve")),
            Sure: number is not null && number == title?.ImdbId, Sound: kind.EndsWith("_hun", StringComparison.Ordinal) ? ["Hungarian"] : null);
    }

    /// <summary>nCore writes the time of Budapest.</summary>
    static DateTimeOffset? When(string? text)
    {
        if (text is null || DayText().Match(text) is not { Success: true } m || !DateTime.TryParse($"{m.Groups[1].Value}T{m.Groups[2].Value}", System.Globalization.CultureInfo.InvariantCulture, out var at)) return null;
        return new(at, TimeZoneInfo.TryFindSystemTimeZoneById("Europe/Budapest", out var zone) ? zone.GetUtcOffset(at) : TimeSpan.FromHours(1));
    }

    // ---------- Files ----------

    public async Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel) =>
        IdText().Match(link) is { Success: true } id ? (await Inside(() => door.File(long.Parse(id.Groups[1].Value), cancel), cancel), null) : throw new SiteTrouble(TroubleKind.Page, "movo doesn't know this link of nCore");
}
