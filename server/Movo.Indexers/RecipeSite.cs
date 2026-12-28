using System.Text.RegularExpressions;
using AngleSharp.Dom;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// A site that a file of the public list describes. The file is a stranger's, so it never decides who hears a secret: <see cref="Web"/> asks only the site itself, and a link to
/// somewhere else is left out when something that was typed is in it.
/// </summary>
public sealed partial class RecipeSite(Web web, Recipe about, Refusals refusals, string? code = null, bool byHand = false, Helper? helper = null) : ISite
{
    /// <summary>What a site of the public list is saved as.</summary>
    public const string Kind = "listed";

    static readonly string[] Trackers = ["udp://tracker.opentrackr.org:1337/announce", "udp://open.stealth.si:80/announce", "udp://tracker.torrent.eu.org:451/announce", "udp://exodus.desync.com:6969/announce"];

    [GeneratedRegex(@"\b(?:2fa|two[- ]?(?:factor|step)|otp|one[- ]time|(?:authenticator|security|verification|login) code)\b", RegexOptions.IgnoreCase)] private static partial Regex Code();
    [GeneratedRegex(@"\d+")] private static partial Regex Digits();
    [GeneratedRegex("^(?:[0-9a-fA-F]{40}|[A-Za-z2-7]{32})$")] private static partial Regex Hash();

    bool Borrowed => web.Secret.Cookie is not null;
    bool Login => about.Lets is SiteWay.Login && !Borrowed;
    /// <summary>There is a sign-in, and the site keeps movo signed in after it.</summary>
    bool Stays => about.Entry is { Way: not Knock.Cookie } && about.Lets is not SiteWay.Key && !Borrowed;

    Filter.Place Place => new(about.Letters, about.Spoken, web.Clock.GetUtcNow());

    // ---------- What a file can fill in ----------

    public static Values Filled(Recipe about, Uri home, Secret secret, string? code, DateTimeOffset now)
    {
        var v = new Values { [".Config.sitelink"] = home.AbsoluteUri, [".Today.Year"] = $"{now.Year}" };
        foreach (var s in about.Settings)
            v[$".Config.{s.Name}"] = s.Use switch
            {
                Use.User => secret.User, Use.Password => secret.Password, Use.Key => secret.Key, Use.Cookie => secret.Cookie, Use.Agent => secret.Agent, Use.Code => code, Use.Nothing => null,
                _ => (secret.Fields.GetValueOrDefault(s.Name) ?? s.Field.Start) is var said && s.Field.Kind is FieldKind.Switch ? said == "true" ? "True" : null : said,
            };
        return v;
    }

    Values Config(string? sixDigits = null) => Filled(about, web.Home, web.Secret, sixDigits, web.Clock.GetUtcNow());

    /// <summary>The names in the file that hold something only the site may hear.</summary>
    HashSet<string> Secrets()
    {
        var all = about.Settings.Where(s => s.Use is not (Use.Field or Use.Nothing or Use.Agent) || s.Field.Kind is FieldKind.Secret or FieldKind.Text).Select(s => $".Config.{s.Name}").ToHashSet();
        foreach (var (name, _, where) in about.Fields) if (where.Uses.Any(all.Contains)) all.Add($".Result.{name}");
        return all;
    }

    // ---------- Asking ----------

    static Dictionary<string, string> Heads(IReadOnlyDictionary<string, Template> from, Values values) => from.ToDictionary(h => h.Key, h => h.Value.Fill(values), StringComparer.OrdinalIgnoreCase);

    Uri At(string path) => Uri.TryCreate(web.Home, path.Trim() is var p && p.StartsWith('/') && !p.StartsWith("//", StringComparison.Ordinal) && web.Home.AbsolutePath != "/" ? p.TrimStart('/') : p, out var at) ? at : throw Odd();

    SiteTrouble Odd() => new(TroubleKind.Page, $"The list describes {web.Name} in a way movo can't follow");

    static Uri With(Uri at, string query, string between = "&") => query.Trim('&') is { Length: > 0 } more ? new($"{at.GetLeftPart(UriPartial.Path)}{(at.Query.Length > 1 ? at.Query + between : "?")}{more}") : at;

    /// <summary>One question, by the site's own real browser if it wants to see one.</summary>
    async Task<Page> Send(Uri at, string? form, Along along, CancellationToken cancel)
    {
        var page = await web.Ask(at, form, along, cancel);
        if (!about.Checks || !FileSite.TurnedAway(page)) return page;
        if (helper is null) throw Helper.TurnedAway(web.Name, Borrowed);
        // What the helper brought back has run out, so it goes once more
        await helper.Visit(web.Home, web.Name, web.Secret, cancel);
        return await web.Ask(at, form, along, cancel);
    }

    /// <summary>What goes into one question, ready to send.</summary>
    public static (Uri At, string? Form)? Question(Recipe about, Way way, Values values, Func<string, Uri> at)
    {
        IReadOnlyList<string> kinds = values[".Categories"] as IReadOnlyList<string> ?? [];
        if (way.Only is not null)
        {
            kinds = way.Not ? [.. kinds.Except(way.Only)] : [.. kinds.Intersect(way.Only)];
            if (kinds.Count == 0) return null;
        }

        var own = new Values(values) { [".Categories"] = kinds };
        string Safe(string s) => Letters.InAddress(s, about.Letters);
        List<string> sent = [];
        foreach (var (name, value) in way.Sends)
            if (name == "$raw") { if (value.Fill(own, Safe).Trim('&') is { Length: > 0 } raw) sent.Add(raw); }
            else if (value.Fill(own) is var said && (said.Length > 0 || about.SendsEmpty)) sent.Add($"{Letters.InForm(name, about.Letters)}={Letters.InForm(said, about.Letters)}");
        var (to, all) = (at(way.Path.Fill(own, Safe)), string.Join('&', sent));
        return way.Post ? (to, all) : (With(to, all), null);
    }

    // ---------- Testing ----------

    public async Task Test(Steps steps, CancellationToken cancel)
    {
        var (name, keyed) = (web.Name, about.Lets is SiteWay.Key);
        var visit = about.Lets is SiteWay.Nothing ? "Come back with your visit" : "Show it the cookie";
        var last = keyed ? "Check the key with a real search" : "Search for something";
        var enter = $"Sign in as {web.Secret.User}";
        steps.Plan([.. helper is null ? (string[])["Reach the address"] : ["Reach the helper", $"Let it open {name}"], .. Login ? (string[])[enter] : [], .. Borrowed ? (string[])[visit] : [], last]);
        if (helper is not null)
        {
            await steps.Do("Reach the helper", async () => { await helper.Reach(cancel); return 0; }, _ => "It answers");
            await steps.Do($"Let it open {name}", async () => { await helper.Visit(web.Home, name, web.Secret, cancel); return 0; }, _ => "The site let it in this time");
        }
        else
        {
            var started = web.Clock.GetTimestamp();
            await steps.Do("Reach the address", async () =>
            {
                try { var page = await web.Ask(web.Home, null, new(Heads(about.Headers, Config())), cancel); if ((int)page.Status >= 500 && !about.Checks) web.Check(page); return 0; }
                // A site has several addresses, and the usual one is the first to be blocked
                catch (SiteTrouble e) when (e.Kind is TroubleKind.Down && about.Others.Count > 0 && Next() is { } next) { throw new SiteTrouble(e.Kind, e.Title, e.Text, "address", fix: new(FixKind.Address, $"Try {next.Host}", next.AbsoluteUri.TrimEnd('/'))); }
            }, _ => $"{web.Home.Host} answers in {Say.Seconds(web.Clock.GetElapsedTime(started))}");
        }

        if (Login) await steps.Do(enter, async () =>
        {
            // A session that still counts stays. Signing in anew would ask for a code that nobody needs yet
            if (code is null && web.Secret.Session.Count > 0 && about.Entry?.In is not null && await Knows(cancel)) return 0;
            await SignIn(code, cancel);
            return 0;
        }, _ => "Signed in");
        if (Borrowed) await steps.Do(visit, async () => { if (about.Lets is not SiteWay.Nothing && !await Knows(cancel)) throw SiteTrouble.BadCookie(name); return 0; }, _ => about.Lets is SiteWay.Nothing ? "The site let movo in this time" : "The site knows you, so movo is signed in");

        var title = about.Movies ? "Arrival" : "Slow Horses";
        web.Found = (await steps.Do(last, async () =>
        {
            if (keyed && about.Entry is { Way: Knock.Get or Knock.Post }) await SignIn(null, cancel);
            return await Look(new() { [".Query.Q"] = title, [".Query.Type"] = "search" }, about.Movies, [], title, cancel);
        }, found => found.Count == 0 ? $"It answers, with nothing for {title}" : $"{Say.Many(found.Count, "result")} for {title}")).Count;

        Uri? Next() => about.Others.Prepend(about.Address).SkipWhile(o => o.Host != web.Home.Host).Skip(1).FirstOrDefault(o => o.Host != web.Home.Host);
    }

    /// <summary>Whether the site knows who movo comes from. Without a mark to look for, a page that asks for a password says no.</summary>
    async Task<bool> Knows(CancellationToken cancel)
    {
        var values = Config();
        var page = await Send(about.Entry?.Look is { } look ? At(look.Fill(values, Safe)) : web.Home, null, new(Heads(about.Entry?.Headers.Count > 0 ? about.Entry.Headers : about.Headers, values)), cancel);
        if ((int)page.Status is 401 or 403) return false;
        web.Check(page);
        return !Outside(Reading.Html(Reading.Text(page, Place)));
    }

    string Safe(string s) => Letters.InAddress(s, about.Letters);

    bool Outside(IDocument page) => about.Entry is not null && (about.Entry.In is { } sign ? page.QuerySelector(sign) is null : page.QuerySelector("input[type=password]") is not null);

    // ---------- Signing in ----------

    async Task SignIn(string? sixDigits, CancellationToken cancel)
    {
        var turn = refusals.Turn(web.Home);
        await turn.WaitAsync(cancel);
        try { await SignInNow(FileSite.Digits(sixDigits), cancel); }
        finally { turn.Release(); }
    }

    async Task SignInNow(string digits, CancellationToken cancel)
    {
        var (entry, secret) = (about.Entry ?? throw Odd(), web.Secret);
        if (Login)
        {
            if (string.IsNullOrEmpty(secret.Password)) throw new SiteTrouble(TroubleKind.SignIn, $"{web.Name} wants a name and a password", field: "user");
            if (digits.Length == 0 && secret.Coded && !byHand) throw new CodeWanted(web.Name);
            refusals.Check(web.Home, web.Name, secret, byHand);
        }

        if (helper is null) secret.Session.Clear();
        foreach (var part in entry.Cookies.Select(c => c.Split('=', 2)).Where(p => p.Length == 2)) secret.Session[part[0].Trim()] = part[1].Trim();
        var values = Config(digits.Length > 0 ? digits : null);
        var along = new Along(Heads(entry.Headers.Count > 0 ? entry.Headers : about.Headers, values));
        List<KeyValuePair<string, string>> sent = [.. entry.Sends.Where(s => s.Name != "$raw").Select(s => KeyValuePair.Create(s.Name, s.Value.Fill(values)))];
        var raw = string.Join('&', entry.Sends.Where(s => s.Name == "$raw").Select(s => s.Value.Fill(values, Safe).Trim('&')));
        string Form(IEnumerable<KeyValuePair<string, string>> fields) => string.Join('&', new[] { Letters.Form(fields, about.Letters), raw }.Where(p => p.Length > 0));

        var to = At(entry.Path.Fill(values, Safe));
        var answer = entry.Way switch
        {
            Knock.Get => await Send(With(to, Form(sent)), null, along, cancel),
            Knock.Post => await Send(to, Form(sent), along, cancel),
            // An address that lets somebody in once. After that only the session does
            Knock.Once => await Send(At(sent.FirstOrDefault(s => s.Key == "oneurl").Value is { Length: > 0 } once ? once : throw new SiteTrouble(TroubleKind.SignIn, $"{web.Name} wants a new sign-in address", "It works only once. Get a new one there.", about.Settings.FirstOrDefault(s => s.Field.Kind is FieldKind.Secret)?.Name)), null, along, cancel),
            _ => await ByForm(entry, to, sent, values, along, Form, cancel),
        };

        var page = Reading.Html(Reading.Text(answer, Place));
        foreach (var (where, says) in entry.Wrong)
            if (page.QuerySelector(where) is { } wrong) throw Refuse(says is null ? wrong.TextContent : Reading.One(page, says, values, Place), digits);
        if ((int)answer.Status is 401 or 403) throw Refuse(null, digits);
        web.Check(answer);
        // The answer may be a page in between, so a second look decides
        if (entry.In is not null && Outside(page) && !await Knows(cancel)) throw page.QuerySelector(FileSite.Anybody) is not null ? SiteTrouble.Person(web.Name) : Refuse(null, digits);
        if (!Login) return;
        refusals.Clear(web.Home);
        secret.Coded = digits.Length > 0;
    }

    /// <summary>With the site's own form. Its hidden fields go back as they came, unless the file says something else for them.</summary>
    async Task<Page> ByForm(Entry entry, Uri at, List<KeyValuePair<string, string>> sent, Values values, Along along, Func<IEnumerable<KeyValuePair<string, string>>, string> all, CancellationToken cancel)
    {
        var first = await Send(at, null, along, cancel);
        web.Check(first);
        var page = Reading.Html(Reading.Text(first, Place));
        if (page.QuerySelector(FileSite.Anybody) is not null || entry.Picture is { } picture && page.QuerySelector(picture) is not null) throw SiteTrouble.Person(web.Name);
        if (page.QuerySelector(entry.Form) is not { } form) throw Changed();
        if (entry.ByPlace) sent = [.. sent.Select(s => KeyValuePair.Create(form.QuerySelector(s.Key)?.GetAttribute("name") ?? throw Changed(), s.Value))];
        foreach (var (name, where) in entry.Reads) if (Reading.One(page, where, values, Place) is { } read) sent.Add(new(name, read)); else if (!where.Optional) throw Changed();
        var query = string.Join('&', entry.InAddress.Select(i => (i.Name, Value: Reading.One(page, i.Where, values, Place))).Where(i => i.Value is not null).Select(i => $"{Letters.InForm(i.Name, about.Letters)}={Letters.InForm(i.Value!, about.Letters)}"));
        var to = entry.To is { } own ? At(own.Fill(values, Safe)) : Uri.TryCreate(first.At, form.GetAttribute("action") ?? "", out var action) ? action : first.At;
        return await Send(With(to, query), all(FileSite.Sent(form, [.. sent.Select(s => (s.Key, s.Value))])), along, cancel);
    }

    SiteTrouble Changed() => new(TroubleKind.Page, $"The sign-in page of {web.Name} looks different from what the list says", "movo sent no password. You can still try the cookie of your browser.", fix: new(FixKind.Cookie, "Use a cookie"));

    /// <summary>says: the site's own words. They are only looked at, not shown, because nobody knows what else stands there.</summary>
    SiteTrouble Refuse(string? says, string digits)
    {
        if (!Login) return about.Lets is SiteWay.Key ? SiteTrouble.BadKey(web.Name) : about.Entry!.Way is Knock.Once ? new(TroubleKind.SignIn, $"{web.Name} refuses this address", "It works only once. Get a new one there.", about.Settings.FirstOrDefault(s => s.Field.Kind is FieldKind.Secret)?.Name) : SiteTrouble.BadCookie(web.Name);
        // The code is right next to the password there, so only its words tell whether that is what is missing
        if (digits.Length == 0 && about.Settings.Any(s => s.Use is Use.Code) && says is not null && Code().IsMatch(says)) return new CodeWanted(web.Name, "It wants the six digits as well. Type them and test again.");
        var refused = refusals.Add(web.Home, web.Name, web.Secret, digits.Length == 0 && about.Settings.Any(s => s.Use is Use.Code));
        if (refused.Kind is TroubleKind.Locked || about.Settings.Where(s => s.Use is Use.Field && s.Field is { Kind: FieldKind.Secret, Main: true }).ToList() is not [_, ..] more) return refused;
        return Named(says) ?? new(refused.Kind, refused.Title, $"{refused.Text} It asks for a {Called(more[0])} too, so look at that as well.", refused.Field);
    }

    /// <summary>What the site says is about one of its own fields, such as a PIN.</summary>
    SiteTrouble? Named(string? says) => says is null ? null : about.Settings.Where(s => s.Use is Use.Field && s.Field is { Kind: FieldKind.Secret, Main: true } && Regex.IsMatch(says, $@"\b(?:{Regex.Escape(s.Name)}|{Regex.Escape(s.Field.Label)})\b", RegexOptions.IgnoreCase))
        .Select(s => new SiteTrouble(TroubleKind.SignIn, $"{web.Name} refuses this {Called(s)}", "Check it on your profile page there.", s.Name)).FirstOrDefault();

    static string Called(Setting s) => s.Field.Label.Length <= 3 ? s.Field.Label.ToUpperInvariant() : s.Field.Label.ToLowerInvariant();

    // ---------- Searching ----------

    public async Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel)
    {
        List<Hit> all = [];
        foreach (var (query, name, byNumber) in Queries(about, ask))
        {
            var found = await Look(query, ask.Title.Kind is TitleKind.Movie, ask.Skipped, name, cancel, ask.Title);
            if (byNumber)
            {
                // Some answer a number they don't know with whatever is new. When nothing there is about the title, the site didn't understand
                if (!found.Any(h => h.Sure || Titles.Is(ReleaseName.Read(h.Name), ask.Title, false))) continue;
                found = [.. found.Select(h => h with { Sure = true })];
            }

            all.AddRange(found);
            // A number often brings the whole series, and the first page of it may not have the season
            if (found.Any(h => ReleaseName.Read(h.Name) is var f && Titles.Is(f, ask.Title, h.Sure) && (ask.Season is not { } s || f.Seasons.Contains(s) && (ask.Episode is not { } e || f.Episodes.Count == 0 || f.Episodes.Contains(e))))) break;
        }

        return [.. all.DistinctBy(h => h.Link)];
    }

    /// <summary>First by a number, where the site can, and then by name.</summary>
    public static IEnumerable<(Values Query, string Words, bool ByNumber)> Queries(Recipe about, Ask ask)
    {
        var (title, movie) = (ask.Title, ask.Title.Kind is TitleKind.Movie);
        var can = about.Modes.GetValueOrDefault(movie ? "movie-search" : "tv-search") ?? new HashSet<string>();
        var part = movie || ask.Season is not { } s ? "" : ask.Episode is { } e ? $"S{s:00}E{e:00}" : $"S{s:00}";
        Values New() => new() { [".Query.Type"] = movie ? "movie" : "tvsearch", [".Query.Season"] = movie ? null : ask.Season?.ToString(), [".Query.Ep"] = movie ? null : ask.Episode?.ToString(), [".Query.Episode"] = part.Length > 0 ? part : null, [".Query.Year"] = movie ? title.Year?.ToString() : null };
        var tmdb = title.Id.Split('-') is [.., var last] && last.All(char.IsAsciiDigit) ? last : null;
        foreach (var number in movie ? new[] { "imdbid", "tmdbid" } : ["tvdbid", "imdbid", "tmdbid"])
        {
            // Some say they can and never send the number, and then everything new would come back
            if (!can.Contains(number) || !about.Fills(number == "imdbid" ? ".Query.IMDBID" : $".Query.{number.ToUpperInvariant()}")) continue;
            var query = New();
            query[".Query.Year"] = null;
            if (number == "imdbid" && title.ImdbId is { Length: > 2 } imdb) (query[".Query.IMDBID"], query[".Query.IMDBIDShort"]) = (imdb, imdb[2..]);
            else if (number == "tmdbid" && tmdb is not null) query[".Query.TMDBID"] = tmdb;
            else if (number == "tvdbid" && title.TvdbId is { } tvdb) query[".Query.TVDBID"] = $"{tvdb}";
            else continue;
            yield return (query, part, true);
            break;
        }

        foreach (var name in Titles.Names(title))
        {
            var query = New();
            query[".Query.Q"] = name;
            yield return (query, $"{name} {(movie ? $"{title.Year}" : part)}".Trim(), false);
        }
    }

    /// <summary>Everything a question to this site can fill in.</summary>
    public static Values Asked(Recipe about, Values config, Values query, bool movie, IReadOnlyList<int> skipped, string words, Filter.Place place)
    {
        var values = new Values(config);
        values.Add(query);
        IReadOnlyList<string> kinds = [.. about.Kinds.Where(k => k.Number / 1000 == (movie ? 2 : 5) && !skipped.Contains(k.Number)).Select(k => k.Id).Distinct()];
        if (kinds.Count == 0) kinds = [.. about.Kinds.Where(k => k.Usual).Select(k => k.Id).Distinct()];
        (values[".Categories"], values[".Query.Categories"], values[".Query.Keywords"]) = (kinds, (IReadOnlyList<string>)[movie ? "2000" : "5000"], words);
        values[".Keywords"] = Filter.Run(about.Words, words, values, place).Trim();
        return values;
    }

    async Task<IReadOnlyList<Hit>> Look(Values query, bool movie, IReadOnlyList<int> skipped, string words, CancellationToken cancel, TitleInfo? title = null)
    {
        var place = Place;
        if (Stays && web.Secret.Session.Count == 0) await SignIn(null, cancel);
        List<Hit> found = [];
        HashSet<string> done = [];
        var (secrets, again) = (Secrets(), false);
        try
        {
            foreach (var way in about.Ways)
            {
                var values = Asked(about, Config(), query, movie, skipped, words, place);
                if (Question(about, way, values, At) is not { } ask || ask.Form is null && !done.Add(ask.At.AbsoluteUri)) continue;
                if (!web.MaySearch()) return found;
                var along = new Along(Heads(about.Headers, values), Stay: about.Entry is not null && !way.Follow);
                var page = await Send(ask.At, ask.Form, along, cancel);
                if (Signed(page, way))
                {
                    // The session is over. One more try with what is saved, and no guessing after that
                    if (!again && !Borrowed && about.Entry!.Way is not (Knock.Cookie or Knock.Once))
                    {
                        again = true;
                        await SignIn(null, cancel);
                        page = await Send(ask.At, ask.Form, along, cancel);
                    }

                    if (Signed(page, way)) throw about.Lets is SiteWay.Key ? SiteTrouble.BadKey(web.Name) : !Login ? SiteTrouble.BadCookie(web.Name) : new(TroubleKind.SignIn, $"{web.Name} doesn't keep movo signed in", "Sign in there in your browser and look whether it says why.", "password");
                }

                if ((int)page.Status == 403 && about.Lets is SiteWay.Key && !page.LooksLikeHtml) throw SiteTrouble.BadKey(web.Name);
                // Some say "nothing found" with the number 404
                if ((int)page.Status == 404 && way.Speech is not Speech.Page) continue;
                web.Check(page);
                if (way.Nothing is { } nothing && Reading.Text(page, place) is var said && (nothing.Length == 0 ? said.Trim().Length == 0 : said.Contains(nothing, StringComparison.Ordinal))) continue;
                IReadOnlyList<Values> lines;
                try { lines = Reading.Read(about, way, page, values, place); }
                catch (Reading.Said e)
                {
                    if (Named(e.Words) is { } field) throw field;
                    if (about.Lets is SiteWay.Key && Regex.IsMatch(e.Words, @"key|token|credential|auth|\(10\d\)", RegexOptions.IgnoreCase)) throw SiteTrouble.BadKey(web.Name);
                    throw new SiteTrouble(TroubleKind.Down, $"{web.Name} answered with an error", Clean(e.Words) is { Length: > 0 } told ? $"It says: {told}" : "");
                }

                var good = lines.Select(l => ToHit(l, page.At, movie, secrets, title)).ToList();
                // One line without a name often only says that there is nothing
                if (good.Count > 0 && good.All(g => g.Broken) && (good.Count > 3 || good.Any(g => g.Named))) throw new SiteTrouble(TroubleKind.Page, $"{web.Name} answers, but movo can't read what it finds", "The site may have changed its pages.");
                found.AddRange(good.Select(g => g.Hit).OfType<Hit>());
            }
        }
        catch (RegexMatchTimeoutException) { throw new SiteTrouble(TroubleKind.Page, $"movo stopped reading {web.Name}, because it took far too long"); }
        catch (Exception e) when (e is DomException or NotSupportedException) { throw Odd(); }

        return [.. found.DistinctBy(h => h.Link)];
    }

    /// <summary>The site doesn't know movo any more. It says so in one of these ways.</summary>
    bool Signed(Page page, Way way) => about.Entry is not null && (page.To is not null || (int)page.Status is 401 || (int)page.Status is 403 && !about.Checks || way.Speech is Speech.Page && about.Entry.In is not null && page.Status is System.Net.HttpStatusCode.OK && Outside(Reading.Html(Reading.Text(page, Place))) || way.Speech is not Speech.Page && page.LooksLikeHtml && about.Secret);

    // ---------- One line of the results ----------

    /// <summary>The site's own words, without anything secret in them, and short.</summary>
    string Clean(string words)
    {
        words = Regex.Replace(words, @"\s+", " ").Trim();
        foreach (var secret in new[] { web.Secret.Password, web.Secret.Key, web.Secret.Cookie, web.Secret.User }.Concat(web.Secret.Fields.Values).Concat(web.Secret.Session.Values).OfType<string>().Where(s => s.Length > 2).OrderByDescending(s => s.Length)) words = words.Replace(secret, "…", StringComparison.OrdinalIgnoreCase);
        return words.Length > 120 ? $"{words[..120]}…" : words;
    }

    /// <summary>Broken: movo can't use this line. Named: although it has a name.</summary>
    (Hit? Hit, bool Broken, bool Named) ToHit(Values line, Uri from, bool movie, HashSet<string> secrets, TitleInfo? title)
    {
        string? Get(string field) => line.Text($".Result.{field}")?.Trim() is { Length: > 0 } s ? s : null;
        if (Get("title") is not { Length: < 500 } name) return (null, true, false);
        // A site that says a line is music isn't asked twice
        List<int> numbers = [.. (Get("category") ?? "").Split(',', StringSplitOptions.TrimEntries).SelectMany(c => about.Kinds.Where(k => k.Id == c)).Concat((Get("categorydesc") ?? "").Split(',', StringSplitOptions.TrimEntries).SelectMany(c => about.Kinds.Where(k => k.Says == c))).Select(k => k.Number)];
        if (numbers.Count > 0 && numbers.All(n => n < 8000) && !numbers.Any(n => n / 1000 == (movie ? 2 : 5))) return (null, false, true);

        string? Link(string field)
        {
            if (Get(field) is not { } said) return null;
            var hidden = secrets.Contains($".Result.{field}");
            if (said.StartsWith("magnet:", StringComparison.OrdinalIgnoreCase)) return !hidden || Announced(said).All(web.IsHome) ? said : null;
            if (field == "magnet" || !Uri.TryCreate(from, said, out var at) || at.Scheme is not ("http" or "https")) return null;
            at = Better(at);
            return !hidden || web.IsHome(at) ? at.AbsoluteUri : null;
        }

        var open = about.Access is not SiteAccess.Members;
        var magnet = Link("magnet");
        // A magnet needs no other visit. A site for members counts what its own file shares
        var made = open && Get("infohash") is { } hash && Hash().IsMatch(hash) ? Magnet(hash, name) : null;
        if (((open ? magnet ?? Link("download") : Link("download") ?? magnet) ?? made) is not { } link) return (null, true, true);
        string? Number(string? s) => s is not null && Digits().Match(s) is { Success: true } m ? m.Value.TrimStart('0') : null;
        var sure = false;
        if (title is not null)
        {
            bool? Same(string? there, string? here) => there is { Length: > 0 } && here is { Length: > 0 } ? there == here : null;
            var (imdb, tvdb, tmdb) = (Same(Number(Get("imdbid") ?? Get("imdb")), Number(title.ImdbId)), Same(Number(Get("tvdbid")), $"{title.TvdbId}"), Same(Number(Get("tmdbid")), Number(title.Id.Split('-')[^1])));
            // TMDB has films and series with the same number, so there the kind has to agree too
            sure = imdb == true || tvdb == true || tmdb == true && numbers.Count > 0;
            // A number that says another title settles it, whatever the name is. Only IMDb has numbers of single episodes as well
            if (!sure && (tvdb == false || tmdb == false || movie && imdb == false)) return (null, false, true);
        }

        var seeds = Get("seeders") is { } many && Digits().Match(many.Replace(",", "").Replace(" ", "")) is { Success: true, Length: < 8 } n2 && int.Parse(n2.Value) is < 5_000_000 and var count ? count : (int?)null;
        var (ratio, time) = (Rss.Decimal(Get("minimumratio")) is > 0 and var r ? r : (double?)null, Rss.Decimal(Get("minimumseedtime")) is > 0 and var t ? t / 86400 : (double?)null);
        return (new(name, link, Reading.Bytes(Get("size")) ?? 0, seeds, Dates.Read(Get("date"), web.Clock.GetUtcNow(), about.Spoken), sure, Hash: Get("infohash") is { } h && Hash().IsMatch(h) ? h.ToLowerInvariant() : null, Rule: (ratio ?? time) is null ? null : new(ratio, time)), false, true);
    }

    /// <summary>The site's own address without encryption, although it has it.</summary>
    Uri Better(Uri at) => at is { Scheme: "http", IsDefaultPort: true } && web.Home.Scheme == "https" && web.IsHome(new UriBuilder(at) { Scheme = "https", Port = -1 }.Uri) ? new UriBuilder(at) { Scheme = "https", Port = -1 }.Uri : at;

    static IEnumerable<Uri> Announced(string magnet) => magnet.Split('?', '&').Where(p => p.StartsWith("tr=", StringComparison.OrdinalIgnoreCase) || p.StartsWith("ws=", StringComparison.OrdinalIgnoreCase) || p.StartsWith("xs=", StringComparison.OrdinalIgnoreCase) || p.StartsWith("as=", StringComparison.OrdinalIgnoreCase)).Select(p => Uri.TryCreate(Uri.UnescapeDataString(p[3..]), UriKind.Absolute, out var at) ? at : new("https://nowhere.invalid/"));

    internal static string Magnet(string hash, string name) => $"magnet:?xt=urn:btih:{hash.ToLowerInvariant()}&dn={Uri.EscapeDataString(name)}{string.Concat(Trackers.Select(t => $"&tr={Uri.EscapeDataString(t)}"))}";

    // ---------- Files ----------

    public async Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel)
    {
        if (link.StartsWith("magnet:", StringComparison.OrdinalIgnoreCase)) return (null, link);
        try { return await Get(new(link), cancel); }
        catch (SiteTrouble e) when (e.Kind is TroubleKind.SignIn && Stays)
        {
            // The session is over. The search may have been hours ago
            await SignIn(null, cancel);
            return await Get(new(link), cancel);
        }
        catch (RegexMatchTimeoutException) { throw new SiteTrouble(TroubleKind.Page, $"movo stopped reading {web.Name}, because it took far too long"); }
        catch (Exception e) when (e is DomException or NotSupportedException) { throw Odd(); }
    }

    async Task<(byte[]? File, string? Magnet)> Get(Uri link, CancellationToken cancel)
    {
        var values = Config();
        var how = about.Fetching;
        var along = new Along(Heads(how?.Headers ?? about.Headers, values));
        if (how is null) return await web.Download(link, cancel, Outside, null, along);

        values[".DownloadUri.AbsoluteUri"] = link.AbsoluteUri;
        (values[".DownloadUri.AbsolutePath"], values[".DownloadUri.PathAndQuery"], values[".DownloadUri.Query"]) = (link.AbsolutePath, link.PathAndQuery, link.Query);
        (values[".DownloadUri.Scheme"], values[".DownloadUri.Host"], values[".DownloadUri.Port"]) = (link.Scheme, link.Host, $"{link.Port}");
        foreach (var part in link.Query.TrimStart('?').Split('&', ';').Select(p => p.Split('=', 2)).Where(p => p.Length == 2)) values[$".DownloadUri.Query.{part[0]}"] = Letters.Decoded(part[1], about.Letters);

        IDocument? page = null, first = null;
        var place = Place;
        async Task<IDocument> Read(Uri at, string? form)
        {
            var answer = await Send(at, form, along, cancel);
            web.Check(answer);
            var html = Reading.Html(Reading.Text(answer, place));
            return Stays && Outside(html) && html.QuerySelector("input[type=password]") is not null ? throw new SiteTrouble(TroubleKind.SignIn, $"{web.Name} doesn't know movo any more") : html;
        }

        async Task<IDocument> Its() => page ??= await Read(link, null);
        if (how.Before is { } before)
        {
            var path = before.Where is { } where ? Reading.One(await Its(), where, values, place) : before.Path?.Fill(values, Safe);
            if (path is not null)
            {
                var sent = string.Join('&', before.Sends.Select(s => s.Name == "$raw" ? s.Value.Fill(values, Safe) : $"{Letters.InForm(s.Name, about.Letters)}={Letters.InForm(s.Value.Fill(values), about.Letters)}"));
                var at = before.Where is null ? At(path) : new Uri(link, path);
                first = before.Post ? await Read(at, sent) : await Read(With(at, sent, before.Between), null);
            }
        }

        if (how.Hash is var (hash, named))
        {
            var from = hash.Before && first is not null ? first : await Its();
            if (about.Access is not SiteAccess.Members && Reading.One(from, hash, values, place) is { } code && Hash().IsMatch(code)) return (null, Magnet(code, Reading.One(from, named, values, place) ?? ""));
            throw NoLink();
        }

        if (how.Links.Count == 0) return await web.Download(link, cancel, Outside, how.Post ? "" : null, along);
        var secrets = Secrets();
        SiteTrouble? last = null;
        foreach (var f in how.Links)
        {
            if (Reading.One(f.Before && first is not null ? first : await Its(), f, values, place) is not { Length: > 0 } said) continue;
            var hidden = f.Uses.Any(secrets.Contains);
            if (said.StartsWith("magnet:", StringComparison.OrdinalIgnoreCase)) { if (!hidden || Announced(said).All(web.IsHome)) return (null, said); continue; }
            if (!Uri.TryCreate(link, said, out var at) || at.Scheme is not ("http" or "https") || hidden && !web.IsHome(at = Better(at))) continue;
            try { return await web.Download(Better(at), cancel, Outside, how.Post ? "" : null, along); }
            // The file may name another way to it
            catch (SiteTrouble e) when (e.Kind is TroubleKind.Page or TroubleKind.Down or TroubleKind.SignIn) { last = e; }
        }

        throw last ?? NoLink();
    }

    SiteTrouble NoLink() => new(TroubleKind.Page, $"movo can't find the download on that page of {web.Name}");
}
