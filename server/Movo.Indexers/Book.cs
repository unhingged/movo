using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>What came of asking one site, for its health and its numbers.</summary>
public sealed record Outcome(string IndexerId, Web? Web, ISite? Site, int Found, int Milliseconds, SiteTrouble? Trouble);

/// <summary>The indexers: adding one, testing it, changing it, and remembering how each is doing.</summary>
public sealed class Book(IDbContextFactory<Db> dbs, Lines lines, Lists lists, Secrets secrets, TimeProvider clock, Live live, IConfiguration settings, NCore ncore, Refusals refusals, Bus bus, ILogger<Book> log)
{
    static readonly TimeSpan[] Pauses = [.. new[] { 5, 15, 30, 60 }.Select(m => TimeSpan.FromMinutes(m))];
    static readonly TimeSpan TestTime = TimeSpan.FromSeconds(60), HelperTime = TimeSpan.FromSeconds(100);
    const int SlowFrom = 5000;
    static readonly ShareRule Polite = new(1, 7), Careful = new(2, 14);

    readonly ConcurrentDictionary<string, Gate> gates = new();
    volatile IReadOnlyDictionary<string, int>? least;

    Uri Archive => new(settings["Outside:Archive"] ?? "https://archive.org/");

    // ---------- The sites movo knows ----------

    static readonly SiteView[] Own =
    [
        new("ncore", "nCore", "Movies and series", NCore.Real.GetLeftPart(UriPartial.Authority), SiteHow.BuiltIn, SiteWay.Login, SiteAccess.Members, Protocol.Torrent, true, true, "Hungarian", true, null, null),
        new("archive", "Internet Archive", "Films that are free to share", "https://archive.org", SiteHow.BuiltIn, SiteWay.Nothing, SiteAccess.Open, Protocol.Torrent, true, false, "English", false, null, null),
    ];

    public SitesView Known() => new([.. Own, .. lists.Sites.Select(s => View(s.Text, s.Site.Id) with { Alike = lists.Alike(s.Site.Id) })], lists.View);

    public static SiteView View(SiteText file, string id = "file") => new(id, file.Name, file.About ?? (file is { Movies: true, Series: true } ? "Movies and series" : file.Movies ? "Movies" : "Series"), Plain(file.Address),
        file.Speaks switch { "newznab" => SiteHow.Newznab, "torznab" => SiteHow.Torznab, _ => id == "file" ? SiteHow.File : SiteHow.BuiltIn }, file.Way, file.Access, file.Protocol, file.Movies, file.Series, file.Language, file.SignIn?.Code is not null, file.Rule, null, file.Checks, file.Lasts);

    static string Plain(Uri at) => at.AbsoluteUri.TrimEnd('/');

    SiteView SiteOf(Indexer row)
    {
        var how = row.Site switch { "newznab" => SiteHow.Newznab, "torznab" => SiteHow.Torznab, "feed" => SiteHow.Feed, _ => (SiteHow?)null };
        if (row.File is not null) return View(SiteText.Read(row.File), row.ListId ?? "file") is var v ? v with { How = how ?? v.How, Protocol = row.Protocol, Address = row.Address, Alike = lists.Alike(row.ListId) } : v;
        return how is null ? Own.First(s => s.Id == row.Site)
            : new(row.Site, row.Name, row.Site == "feed" ? "New things only" : "Movies and series", row.Address, how.Value, row.Site == "feed" ? SiteWay.Nothing : SiteWay.Key, SiteAccess.Members, row.Protocol, row.Caps?.Movies ?? true, row.Caps?.HasSeries ?? true, null, false, null, null);
    }

    // ---------- Reading them ----------

    static DateOnly DayOf(DateTimeOffset at, TimeProvider clock) => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(at, clock.LocalTimeZone).DateTime);
    DateOnly Today => DayOf(clock.GetUtcNow(), clock);
    DateTimeOffset Midnight => new DateTimeOffset(clock.GetLocalNow().Date.AddDays(1), clock.LocalTimeZone.GetUtcOffset(clock.GetLocalNow().Date.AddDays(1))).ToUniversalTime();

    public async Task<IReadOnlyList<Indexer>> Rows(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<Indexer>().AsNoTracking().OrderBy(i => i.AddedAt).ToListAsync(cancel);
    }

    /// <summary>What was asked each today, by movo and, where the site counts them, by others with the same account.</summary>
    public async Task<IReadOnlyDictionary<string, int>> AskedToday(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var today = Today;
        var own = await db.Set<IndexerCount>().Where(c => c.Day == today).ToDictionaryAsync(c => c.IndexerId, c => c.Asked, cancel);
        foreach (var r in await db.Set<Indexer>().Where(i => i.OthersAsked > 0).Select(i => new { i.Id, i.OthersAsked, i.OthersAskedAt }).ToListAsync(cancel))
            if (r.OthersAskedAt is { } at && DayOf(at, clock) == today) own[r.Id] = own.GetValueOrDefault(r.Id) + r.OthersAsked!.Value;
        return own;
    }

    public async Task<IReadOnlyList<IndexerView>> All(CancellationToken cancel)
    {
        var asked = await AskedToday(cancel);
        return [.. (await Rows(cancel)).Select(r => View(r, asked.GetValueOrDefault(r.Id)))];
    }

    async Task<IndexerView> One(string id, CancellationToken cancel) => (await All(cancel)).FirstOrDefault(i => i.Id == id) ?? throw Gone();

    public async Task<IndexerPage> Page(string id, CancellationToken cancel)
    {
        var view = await One(id, cancel);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var from = Today.AddDays(-6);
        var days = await db.Set<IndexerCount>().Where(c => c.IndexerId == id && c.Day >= from).ToDictionaryAsync(c => c.Day, cancel);
        return new(view, [.. Enumerable.Range(0, 7).Select(n => from.AddDays(n)).Select(d => days.TryGetValue(d, out var c) ? new IndexerDay(d, c.Asked, c.Found, c.Taken) : new(d, 0, 0, 0))]);
    }

    static Problem Gone() => Problem.Missing("This indexer is gone. It was removed.");

    IndexerView View(Indexer r, int asked)
    {
        var site = SiteOf(r);
        var trouble = TroubleOf(r, asked);
        var others = r.File is null ? [] : SiteText.Read(r.File) is var f ? f.Others.Prepend(f.Address).Select(Plain).Where(u => u != r.Address && u != trouble?.MovedTo).ToList() : [];
        return new(r.Id, r.Name, site, r.Address, r.On, trouble, r.Milliseconds, asked, r.Cap, r.SiteCap, r.Movies && site.Movies, r.Series && site.Series, r.When, r.LeastSeeds, r.Share, GoalOf(r, site.Rule), r.Skipped, r.EveryMinutes, r.User, r.ByCookie, r.SecretAt, r.AddedAt, others,
            r.Milliseconds > SlowFrom, r.Helper, r.Proxy);
    }

    const string CodeAgain = "Your name and password are still right, but it wants a new six digit code. A code works only once, so movo never keeps one.";

    /// <summary>How long movo keeps sharing what came from here. What the site asks for is the least, unless somebody chose their own numbers.</summary>
    static ShareRule GoalOf(Indexer r, ShareRule? asks)
    {
        var rule = asks ?? (r.Site == "ncore" ? Careful : Polite);
        return r.Share switch { ShareHow.Own => r.Own ?? Careful, ShareHow.Longer => new(Math.Max(2, (rule.Ratio ?? 1) * 2), Math.Max(14, (rule.Days ?? 7) * 2)), _ => rule };
    }

    /// <summary>The same for one release, which may say itself what its site asks for.</summary>
    public ShareRule Goal(Indexer r, ShareRule? release) => GoalOf(r, release ?? SiteOf(r).Rule);

    /// <summary>The words for what is wrong. The same on the list, the page, the overview and the health page.</summary>
    public IndexerTrouble? TroubleOf(Indexer r, int asked)
    {
        // An earlier movo kept nCore's sign-in only while it ran
        if (r.Site == "ncore" && r.Secret is null) return new(TroubleKind.SignIn, $"{r.Name} needs you to sign in again", "Do it once more, and movo stays signed in from then on.", "It wants you to sign in again", "Sign in again", null, null);
        var kind = r.Trouble;
        if (kind is TroubleKind.Limit && r.Until <= clock.GetUtcNow()) kind = null;
        var full = Full(r, asked);
        if (kind is null && !full) return null;
        var (n, note, at) = (r.Name, r.Note ?? "It doesn't answer", r.TroubleAt ?? clock.GetUtcNow());
        if (kind is null or TroubleKind.Limit)
        {
            var until = kind is null ? Midnight : r.Until ?? Midnight;
            var most = Least(r) ?? (asked > 0 ? asked : null);
            return new(TroubleKind.Limit, $"{n} has no searches left today", $"{(most is { } m ? $"{m:N0} were allowed and all are used." : "It asks for a break.")} movo asks it again {Until(until)}, and the others until then.", $"Starts again {Until(until)}, movo asks the others", null, until, null);
        }

        var (repair, own) = (r.ListId is not null && lists.On && r.Site == "file", r.Site == "file" && r.ListId is null);
        return kind.Value switch
        {
            TroubleKind.Key => new(kind.Value, $"{n} refuses the key", $"The key was refused since {When(at)}. {(r.Site == "feed" ? "Copy the address of the feed there once more." : "Copy the current one from your profile page there. A new key replaces the old one.")}", $"The key was refused since {When(at)}", r.Site == "feed" ? "Paste the address again" : "Paste a new key", null, null),
            TroubleKind.Cookie => new(kind.Value, $"The cookie for {n} has run out", $"{Lasted(r, at)} Sign in there once more and copy a new one.", $"The cookie ran out {On(at)}", "Paste a new cookie", null, null),
            TroubleKind.Code => new(kind.Value, $"{n} signed movo out", CodeAgain, "It wants a new six digit code", "Type a new code", null, null),
            TroubleKind.Moved => new(kind.Value, $"{n} has a new address", $"{(Listed(r, r.MovedTo) ? "The list" : "The site")} says it is now at {(Uri.TryCreate(r.MovedTo, UriKind.Absolute, out var to) ? to.Host : "another address")}. movo doesn't send your sign-in to a new address without asking.", "It has a new address", "See the new address", null, r.MovedTo),
            TroubleKind.Locked => new(kind.Value, $"movo stopped signing in at {n}", "The name and password were refused 3 times. Many sites lock an account after a few more, so movo doesn't try again by itself.", "The password was refused 3 times", "Sign in again", null, null),
            TroubleKind.SignIn when note.EndsWith("wants to see a person", StringComparison.Ordinal) => new(kind.Value, note, "movo can't answer that test and doesn't try. Sign in in your browser and paste the cookie.", "It wants to see a person", "Sign in again", null, null),
            TroubleKind.SignIn => new(kind.Value, $"movo stopped signing in at {n}", "The name and password were refused. Many sites lock an account that keeps getting it wrong, so movo doesn't try again by itself.", "The password was refused", "Sign in again", null, null),
            TroubleKind.Page when repair || own => new(kind.Value, $"{n} changed its pages", $"movo gets in, but can't read what the site finds any more. {(repair ? "The list may have a repair already." : "Its site file has to be mended.")}", "movo can't read its pages any more", repair ? "Look for a repair" : "Choose a new file", r.Until, null, repair),
            TroubleKind.Page => new(kind.Value, $"movo can't read {n}", $"{note}. movo tries again every hour.", note, "Test again", r.Until, null),
            _ => new(kind.Value, $"{n} doesn't answer", $"{note}. movo tries again every hour.", note, "Test again", r.Until, null),
        };
    }

    bool Listed(Indexer r, string? address) => lists.Find(r.ListId) is { } l && l.Text.Others.Prepend(l.Text.Address).Any(a => Plain(a) == address);

    static string Lasted(Indexer r, DateTimeOffset at) => r.SecretAt is not { } from ? "" : (int)Math.Round((at - from).TotalDays) is > 0 and var days ? $"It lasted {Say.Many(days, "day")}." : "It lasted less than a day.";

    // ---------- Moments, in this server's own time ----------

    DateTimeOffset Local(DateTimeOffset at) => TimeZoneInfo.ConvertTime(at, clock.LocalTimeZone);

    int DaysAgo(DateTimeOffset at) => Today.DayNumber - DateOnly.FromDateTime(Local(at).DateTime).DayNumber;

    static string Part(int hour) => hour < 12 ? "this morning" : hour < 18 ? "this afternoon" : "this evening";

    static string Date(DateTimeOffset at) => at.ToString("d MMMM", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>"since this morning", "since 3 May".</summary>
    string When(DateTimeOffset at) => DaysAgo(at) switch { <= 0 => Part(Local(at).Hour), 1 => "yesterday", _ => Date(Local(at)) };

    /// <summary>"ran out this morning", "ran out on 3 May".</summary>
    string On(DateTimeOffset at) => DaysAgo(at) > 1 ? $"on {When(at)}" : When(at);

    string Until(DateTimeOffset at)
    {
        var (t, days) = (Local(at), -DaysAgo(at));
        var clock = t.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture);
        return days <= 0 ? $"{(t.Hour >= 18 ? "tonight" : "today")} at {clock}" : days == 1 ? t.TimeOfDay < TimeSpan.FromMinutes(5) ? "after midnight" : $"tomorrow at {clock}" : $"on {Date(t)} at {clock}";
    }

    string Ago(DateTimeOffset at) => clock.GetUtcNow() - at is var t && t.TotalMinutes < 60 ? $"{Say.Many(Math.Max(1, (int)t.TotalMinutes), "minute")} ago" : t.TotalHours < 24 ? $"{Say.Many((int)t.TotalHours, "hour")} ago" : $"{Say.Many((int)t.TotalDays, "day")} ago";

    static int? Least(Indexer r) => r.Cap is { } a ? r.SiteCap is { } b ? Math.Min(a, b) : a : r.SiteCap;

    static bool Full(Indexer r, int asked) => Least(r) is { } most && asked >= most;

    /// <summary>Whether movo may ask it now, or in plain words why not.</summary>
    public string? WhyNot(Indexer r, TitleKind? kind, int asked)
    {
        if (!r.On) return "off";
        var site = SiteOf(r);
        if (site.NotReady is not null) return "movo can't search there yet";
        if (r.Site != "feed" && TroubleOf(r, asked) is { } t && !(t.Until <= clock.GetUtcNow()))
            return t.Kind switch { TroubleKind.Limit => "no searches left today", TroubleKind.Key => "the key was refused", TroubleKind.Cookie => "the cookie ran out", TroubleKind.Code => "wants a new code", TroubleKind.Moved => "has a new address", TroubleKind.Page => "can't be read", TroubleKind.Locked or TroubleKind.SignIn => "signing in stopped", _ => "doesn't answer" };
        if (kind is TitleKind.Movie && !(r.Movies && site.Movies)) return "only for series";
        if (kind is TitleKind.Series && !(r.Series && site.Series)) return "only for movies";
        return null;
    }

    /// <summary>How few people may share it. Judging needs this at once, so it is kept in memory.</summary>
    public int LeastSeeds(string indexerId)
    {
        if (least is null)
        {
            using var db = dbs.CreateDbContext();
            least = db.Set<Indexer>().AsNoTracking().Select(i => new { i.Id, i.LeastSeeds }).ToDictionary(i => i.Id, i => i.LeastSeeds);
        }

        return least.GetValueOrDefault(indexerId, 1);
    }

    // ---------- The door to a site ----------

    public Secret Open(Indexer r) => r.Secret is null ? new() { User = r.User } : JsonSerializer.Deserialize<Secret>(secrets.Open(r.Secret), Json.Options)!;

    public (Web Web, ISite Site) Door(Indexer r, Secret secret, int asked, string? code = null, bool byHand = false)
    {
        var file = r.Site == "file" ? SiteText.Read(r.File!) : null;
        var gate = gates.GetOrAdd(r.Id, _ => new(file?.Wait ?? TimeSpan.Zero));
        var via = r.Proxy is { } p ? new Via(p.Kind, p.Address, p.User, secret.ProxyPassword) : null;
        var web = new Web(lines, clock, r.Name, new Uri(r.Address.TrimEnd('/') + "/"), secret, gate, via) { Left = Least(r) is { } most ? Math.Max(0, most - asked) : int.MaxValue };
        return (web, r.Site switch
        {
            "ncore" => new NCoreSite(ncore, web, code, byHand),
            "archive" => new Archive(web),
            "newznab" or "torznab" => new Newznab(web, r.Site == "torznab", r.Caps),
            "feed" => new Feed(web),
            _ => new FileSite(web, file!, refusals, code, byHand, r.Helper is null ? null : new Helper(lines, r.Helper)),
        });
    }

    // ---------- Adding one, and signing in again ----------

    public async Task<TestResult> Add(IndexerDraft draft, Steps steps, CancellationToken cancel)
    {
        var (row, secret) = Make(draft);
        Twice(row, secret, draft, await Rows(cancel));
        if (draft.Unlock) refusals.Clear(new Uri(row.Address));
        return await Try(row, secret, draft, null, steps, cancel);
    }

    void Twice(Indexer row, Secret secret, IndexerDraft draft, IEnumerable<Indexer> all)
    {
        foreach (var other in all)
        {
            if (row.ListId is not null && other.ListId == row.ListId || other.Site == row.Site && other.Address.Equals(row.Address, StringComparison.OrdinalIgnoreCase) && (row.Site != "feed" || Open(other).Feed == secret.Feed))
                throw new Problem("twice", $"{other.Name} is already there.", draft.Site is "newznab" or "torznab" or "feed" ? "address" : null);
        }
    }

    public async Task<TestResult> Again(string id, IndexerDraft draft, Steps steps, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var row = await db.Set<Indexer>().FindAsync([id], cancel) ?? throw Gone();
        var secret = Open(row);
        if (Text(draft.File) is { } file)
        {
            if (row.Site != "file" || row.ListId is not null) throw new Problem("site-file", "This indexer doesn't come from a site file of yours.", "file");
            var next = SiteText.Read(file);
            if (next.Address.Host != new Uri(row.Address).Host && next.Others.All(o => o.Host != new Uri(row.Address).Host)) throw new Problem("site-file", $"This file describes {next.Address.Host}, which is another site.", "file");
            row.File = file;
        }

        if (row.Site == "feed" && Text(draft.Address) is { } feed) (secret.Feed, row.Address) = Feed(feed);
        else if (row.Site is "newznab" or "torznab" && Text(draft.Address) is { } at) row.Address = Base(at);
        // Only an address the file, the list or the site itself names, and only because somebody pressed "Test and use it"
        else if (Text(draft.Address)?.TrimEnd('/') is { } moved && moved != row.Address)
            row.Address = row.MovedTo == moved || row.File is { } text && SiteText.Read(text) is var known && known.Others.Append(known.Address).Any(o => Plain(o) == moved) ? moved : throw new Problem("address", "movo doesn't know this address as one of this site's.", "address");
        if (Text(draft.Name) is { } name) row.Name = Named(name);
        // Somebody read that movo stopped, and gives it another password
        if (draft.Unlock || row.Trouble is TroubleKind.Locked or TroubleKind.SignIn && draft.Password is { Length: > 0 }) refusals.Clear(new Uri(row.Address));
        Fill(row, secret, draft);
        return await Try(row, secret, draft, db, steps, cancel);
    }

    /// <summary>
    /// Runs the test, and keeps the indexer when it works. from is where a saved one was read: a test takes a while, so only what the test and
    /// its person changed is written, and not what the rest was before.
    /// </summary>
    async Task<TestResult> Try(Indexer row, Secret secret, IndexerDraft draft, Db? from, Steps steps, CancellationToken cancel)
    {
        var isNew = from is null;
        var code = Text(draft.Code);
        var (web, site) = Door(row, secret, 0, code, true);
        var trouble = await Run(row, site, steps, row.Helper is null ? TestTime : HelperTime, cancel);
        if (trouble is CodeWanted asked) return new(steps.All, null, new("code", asked.Title, asked.Text, "code", asked.Fix), true);

        var (passing, fresh) = (trouble?.Kind is TroubleKind.Down or TroubleKind.Limit, isNew || Typed(draft) || row.Trouble is not null);
        if (trouble is not null && !(draft.AnyWay && passing))
        {
            // What was saved still counts, unless it was the saved one that failed
            if (!isNew && !Typed(draft)) await Note([new(row.Id, web, site, 0, 0, trouble)]);
            return new(steps.All, null, new(trouble.Kind.ToString().ToLowerInvariant(), trouble.Title, trouble.Text, trouble.Field, trouble.Fix is { Kind: FixKind.AnyWay } && !isNew ? null : trouble.Fix), false);
        }

        if (site is Feed { Protocol: { } protocol }) row.Protocol = protocol;
        row.Secret = secrets.Lock(JsonSerializer.Serialize(secret, Json.Options));
        (row.Trouble, row.Note, row.MovedTo, row.Until, row.TroubleAt, row.Failures) = (null, null, null, null, null, 0);
        if (trouble is null) row.Milliseconds = steps.Took;
        if (from is null)
        {
            await using var db = await dbs.CreateDbContextAsync(CancellationToken.None);
            await db.InTurn(async () =>
            {
                // Somebody may have added the same one while this one was tested
                Twice(row, secret, draft, await db.Set<Indexer>().AsNoTracking().ToListAsync());
                db.Add(row);
                await db.SaveChangesAsync();
            }, CancellationToken.None);
        }
        else
        {
            // Also a trouble that came up during the test is over now
            foreach (var over in (string[])[nameof(Indexer.Trouble), nameof(Indexer.Note), nameof(Indexer.MovedTo), nameof(Indexer.Until), nameof(Indexer.TroubleAt), nameof(Indexer.Failures)]) from.Entry(row).Property(over).IsModified = true;
            try { await from.SaveChangesAsync(CancellationToken.None); }
            catch (DbUpdateConcurrencyException) { throw Gone(); }
        }

        least = null;
        await Note([new(row.Id, web, site, 0, 0, trouble is { Kind: TroubleKind.Down } ? new(TroubleKind.Down, "It hasn't answered yet") : trouble)]);
        if (fresh && trouble is null && row.On && SiteOf(row).NotReady is null) await bus.Say(new Reachable(ReachableKind.Indexer));
        return new(steps.All, await One(row.Id, CancellationToken.None), null, false);
    }

    async Task<SiteTrouble?> Run(Indexer row, ISite site, Steps steps, TimeSpan time, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(time);
        try { await site.Test(steps, limit.Token); return null; }
        catch (SiteTrouble e) { return e; }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { return SiteTrouble.Late(row.Name); }
    }

    static bool Typed(IndexerDraft d) => new[] { d.Key, d.Password, d.Cookie, d.Address, d.File, d.Code, d.Helper }.Any(x => Text(x) is not null);

    (Indexer, Secret) Make(IndexerDraft draft)
    {
        var secret = new Secret();
        SiteText? file = null;
        string address;
        string? name = null, listId = null, text = null;
        var (site, protocol) = (draft.Site!, Protocol.Torrent);
        switch (draft.Site)
        {
            // The names of the two known sites are fixed, and so is where they are
            case "ncore": (address, name) = (NCore.Real.AbsoluteUri, "nCore"); break;
            case "archive": (address, name) = (Archive.AbsoluteUri, "Internet Archive"); break;
            case "newznab" or "torznab":
                (address, protocol) = (Base(draft.Address), site == "newznab" ? Protocol.Usenet : Protocol.Torrent);
                // An address the list knows gives the indexer its proper name, and what the list says about it
                if (lists.At(new Uri(address).Host) is { Text.Speaks: not null } there) (listId, text, file, name) = (there.Site.Id, there.Site.File, there.Text, there.Text.Name);
                break;
            case "feed":
                (secret.Feed, address) = Feed(draft.Address);
                if (lists.At(new Uri(address).Host) is { } home) name = $"{home.Text.Name} feed";
                break;
            case "file":
                (text, file) = (draft.File, SiteText.Read(draft.File ?? ""));
                (address, name, protocol) = (file.Address.AbsoluteUri, file.Name, file.Protocol);
                break;
            default:
                if (lists.Find(site) is not { } listed) throw new Problem("site", "movo doesn't know this site.");
                (listId, text, file) = (site, listed.Site.File, listed.Text);
                (site, address, name, protocol) = (file.Speaks ?? "file", file.Address.AbsoluteUri, file.Name, file.Protocol);
                break;
        }

        var row = new Indexer { Id = Ids.New(), Site = site, Name = Named(Text(draft.Name) ?? name ?? NameOf(address, site == "feed")), Address = address.TrimEnd('/'), ListId = listId, File = text, Protocol = protocol, SiteCap = file?.PerDay, AddedAt = clock.GetUtcNow() };
        Fill(row, secret, draft);
        return (row, secret);
    }

    void Fill(Indexer row, Secret secret, IndexerDraft draft)
    {
        // Another way in starts a new session
        if (Text(draft.Key) is { } key) secret.Key = key.Length <= 300 && !key.Any(char.IsWhiteSpace) ? key : throw new Problem("key", "A key has no spaces in it. Copy it again.", "key");
        if (Text(draft.Cookie) is { } cookie)
        {
            var clean = cookie.StartsWith("cookie:", StringComparison.OrdinalIgnoreCase) ? cookie[7..].Trim() : cookie;
            var parts = clean.Split(';', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
            if (clean.Length > 8000 || clean.Any(char.IsControl) || parts.Length == 0 || parts.Any(p => p.IndexOf('=') < 1)) throw new Problem("cookie", "This isn't the cookie yet. It has names and values with an equals sign between them, like session=8f2.", "cookie");
            (secret.Cookie, secret.Password, secret.Session, row.ByCookie, row.Helper) = (clean, null, [], true, null);
            secret.Agent = SiteOf(row).Checks && Text(draft.Agent) is { Length: < 500 } agent && !agent.Any(char.IsControl) ? agent : null;
        }

        if (Text(draft.Helper) is { } helper)
        {
            if (!SiteOf(row).Checks) throw new Problem("helper", "This site doesn't need a helper program.", "helper");
            var there = Whole(helper, "helper");
            (row.Helper, secret.Cookie, secret.Agent, secret.Session, row.ByCookie) = (there.GetLeftPart(UriPartial.Path).TrimEnd('/') is var a && a.EndsWith("/v1", StringComparison.Ordinal) ? a[..^3] : a, null, null, [], false);
        }

        if (Text(draft.User) is { } user) (secret.User, row.User) = (user, user);
        if (draft.Password is { Length: > 0 } password) (secret.Password, secret.Cookie, secret.Session, row.ByCookie) = (password, null, [], false);
        if (Typed(draft)) row.SecretAt = clock.GetUtcNow();

        if (row.Helper is null && SiteOf(row).Checks && secret.Cookie is null) throw new Problem("cookie", "Paste the cookie.", "cookie");
        if (SiteOf(row).Way is SiteWay.Key && row.File is not null && secret.Key is null) throw new Problem("key", "Paste your key.", "key");
        if (SiteOf(row).Way is SiteWay.Login && secret.Cookie is null && secret.User is null) throw new Problem("user", "Type your name there.", "user");
        if (SiteOf(row).Way is SiteWay.Login && secret.Cookie is null && secret.Password is null) throw new Problem("password", "Type your password there.", "password");
        if (SiteOf(row).Way is SiteWay.Cookie && secret.Cookie is null) throw new Problem("cookie", "Paste the cookie.", "cookie");
    }

    static string? Text(string? s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

    static string Named(string name) => name.Trim() is { Length: > 0 and <= 60 } n ? n : throw new Problem("name", "Use a name of 60 letters at most.", "name");

    static Uri Whole(string? address, string field = "address")
    {
        var text = Text(address) ?? throw new Problem("address", "Paste the address.", field);
        if (!text.Contains("://")) text = (text.StartsWith("localhost", StringComparison.Ordinal) || char.IsAsciiDigit(text[0]) ? "http://" : "https://") + text;
        return Uri.TryCreate(text, UriKind.Absolute, out var at) && at.Scheme is "http" or "https" && at.Host.Length > 0 && at.UserInfo.Length == 0 ? at : throw new Problem("address", "This isn't an address. It looks like https://api.example.com.", field);
    }

    /// <summary>Without /api at the end and without what follows a question mark, which may hold a key.</summary>
    static string Base(string? address)
    {
        var path = Whole(address).GetLeftPart(UriPartial.Path).TrimEnd('/');
        return path.EndsWith("/api", StringComparison.OrdinalIgnoreCase) ? path[..^4].TrimEnd('/') : path;
    }

    static (string Whole, string Host) Feed(string? address) { var at = Whole(address); return (at.AbsoluteUri, at.GetLeftPart(UriPartial.Authority)); }

    static string NameOf(string address, bool feed)
    {
        var host = new Uri(address).Host;
        if (System.Net.IPAddress.TryParse(host, out _)) return new Uri(address).Authority;
        var word = host.Split('.').FirstOrDefault(p => p is not ("www" or "api" or "rss" or "feed" or "feeds")) ?? host;
        return $"{char.ToUpperInvariant(word[0])}{word[1..]}{(feed ? " feed" : "")}";
    }

    // ---------- Changing and removing ----------

    public async Task<IndexerView> Change(string id, IndexerChange c, CancellationToken cancel)
    {
        var (asked, there) = ((await AskedToday(cancel)).GetValueOrDefault(id), false);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.InTurn(async () =>
        {
            var r = await db.Set<Indexer>().FindAsync([id], cancel) ?? throw Gone();
            var before = MayAsk(r);
            if (c.Name is not null) r.Name = Named(c.Name);
            r.On = c.On ?? r.On;
            var site = SiteOf(r);
            var (movies, series) = (c.Movies ?? r.Movies, c.Series ?? r.Series);
            if (!(movies && site.Movies || series && site.Series)) throw new Problem("kinds", "It needs at least one. To stop using it, turn the indexer off.");
            (r.Movies, r.Series, r.When, r.Share) = (movies, series, c.When ?? r.When, c.Share ?? r.Share);
            if (c.LeastSeeds is { } seeds) r.LeastSeeds = seeds is >= 0 and <= 1000 ? seeds : throw new Problem("seeds", "Choose a number up to 1,000.");
            if (c.Own is { } own && (own is { Ratio: null, Days: null } || own.Ratio is < 0 or > 100 || own.Days is < 0 or > 3650)) throw new Problem("share", "Choose a ratio up to 100, or up to 3,650 days.");
            if (c.Own is not null || r.Share is ShareHow.Own)
            {
                var usual = GoalOf(new() { Id = "", Site = r.Site, Name = "", Address = "" }, site.Rule);
                var was = r.Own ?? new(usual.Ratio ?? 1, Math.Max(14, usual.Days ?? 0));
                r.Own = new(c.Own?.Ratio ?? was.Ratio, c.Own?.Days ?? was.Days);
            }

            if (c.NoCap == true) r.Cap = null;
            else if (c.Cap is { } cap) r.Cap = cap is > 0 and <= 100_000 ? cap : throw new Problem("cap", "Choose at least 1 search a day.");
            IEnumerable<int> skipped = c.SkippedCategories ?? r.Skipped;
            if (c.Skip is { } not) skipped = skipped.Append(not);
            r.Skipped = [.. skipped.Where(s => s is > 2000 and < 6000 && s != c.Use).Distinct()];
            if (c.EveryMinutes is { } every) r.EveryMinutes = every is >= 10 and <= 1440 ? every : throw new Problem("every", "Choose between 10 minutes and a day.");
            await db.SaveChangesAsync(cancel);
            there = MayAsk(r).Except(before).Any();
        }, cancel);
        least = null;
        await live.Changed("indexers", "health");
        if (there) await bus.Say(new Reachable(ReachableKind.Indexer));
        return await One(id, cancel);

        List<TitleKind> MayAsk(Indexer r) => [.. Enum.GetValues<TitleKind>().Where(k => WhyNot(r, k, asked) is null)];
    }

    public async Task Remove(string id, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var r = await db.Set<Indexer>().FindAsync([id], cancel) ?? throw Gone();
        db.Remove(r);
        await db.SaveChangesAsync(cancel);
        await db.Set<IndexerCount>().Where(c => c.IndexerId == id).ExecuteDeleteAsync(CancellationToken.None);
        await db.Set<FeedItem>().Where(c => c.IndexerId == id).ExecuteDeleteAsync(CancellationToken.None);
        await db.Set<KeptOffer>().Where(c => c.IndexerId == id).ExecuteDeleteAsync(CancellationToken.None);
        if (r.Site == "ncore") ncore.SignOut();
        gates.TryRemove(id, out _);
        least = null;
        await live.Changed("indexers", "health");
    }

    // ---------- How each is doing ----------

    /// <summary>Writes down what came of a round. A site that fails rests, longer each time. Nothing here can be cancelled: a search that was used is used.</summary>
    public async Task Note(IReadOnlyList<Outcome> outcomes)
    {
        if (outcomes.Count == 0) return;
        var back = false;
        await using var db = await dbs.CreateDbContextAsync();
        await db.InTurn(async () =>
        {
            foreach (var o in outcomes)
            {
                if (await db.Set<Indexer>().FindAsync(o.IndexerId) is not { } r) continue;
                await Count(db, r.Id, o.Web?.Asked ?? 0, o.Found + (o.Web?.Found ?? 0), 0);
                // Somebody typed another key or password in the meantime. What came of the old one says nothing any more
                if (o.Web is { } then && !then.Secret.Same(Open(r))) continue;
                if (o.Site is Newznab n)
                {
                    r.Caps = n.Caps ?? r.Caps;
                    r.SiteCap = n.Most ?? r.SiteCap;
                    if (n.Used is { } used) (r.OthersAsked, r.OthersAskedAt) = (Math.Max(0, used - ((await db.Set<IndexerCount>().FindAsync(r.Id, Today))?.Asked ?? 0)), clock.GetUtcNow());
                }

                if (o.Web is { } web && r.Site is "file" or "ncore" && web.Secret.Session.Count > 0 && o.Trouble is null) r.Secret = secrets.Lock(JsonSerializer.Serialize(web.Secret, Json.Options));
                if (o.Trouble is not { } t)
                {
                    back |= r.Trouble is not null && r.On;
                    (r.Trouble, r.Note, r.MovedTo, r.Until, r.TroubleAt, r.Failures) = (null, null, null, null, null, 0);
                    if (o.Milliseconds > 0) r.Milliseconds = r.Milliseconds is { } before ? (before * 2 + o.Milliseconds) / 3 : o.Milliseconds;
                    continue;
                }

                // It waits for a person already. That the site is also down now doesn't make a refused password right
                if (r.Trouble is not null && r.Until is null && t.Kind is TroubleKind.Down or TroubleKind.Page or TroubleKind.Limit) continue;
                if (r.Trouble is null) log.LogWarning("{Indexer}: {Trouble}", r.Name, t.Title);
                if (r.Trouble != t.Kind) r.TroubleAt = clock.GetUtcNow();
                (r.Trouble, r.Note, r.MovedTo) = (t.Kind, t.Title, t.MovedTo);
                r.Until = t.Kind switch
                {
                    TroubleKind.Limit => t.Until ?? Midnight,
                    TroubleKind.Down or TroubleKind.Page => clock.GetUtcNow() + Pauses[Math.Min(r.Failures++, Pauses.Length - 1)],
                    _ => null,
                };
            }

            await db.SaveChangesAsync();
        }, default);
        await live.Changed("indexers", "health");
        if (back) await bus.Say(new Reachable(ReachableKind.Indexer));
    }

    /// <summary>Searches that were used although nobody waited for the answer.</summary>
    public async Task Used(string id, int asked)
    {
        await using var db = await dbs.CreateDbContextAsync();
        await Count(db, id, asked, 0, 0);
    }

    public async Task WasRead(string id)
    {
        await using var db = await dbs.CreateDbContextAsync();
        var now = clock.GetUtcNow();
        await db.Set<Indexer>().Where(i => i.Id == id).ExecuteUpdateAsync(u => u.SetProperty(i => i.ReadAt, now));
    }

    /// <summary>Whether movo may test it by itself: not when it waits for a person, and not over its limit.</summary>
    public bool MayTest(Indexer r, int asked) => r.On && !(r.Site == "ncore" && r.Secret is null) && (r.Trouble is null || r.Until is not null) && !(r.Trouble is TroubleKind.Limit && r.Until > clock.GetUtcNow()) && !Full(r, asked);

    /// <summary>Tests a site with what is saved, without a person.</summary>
    public async Task LookAgain(Indexer r, int asked, CancellationToken cancel)
    {
        Web? web = null;
        ISite? site = null;
        SiteTrouble? trouble = null;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(18));
        try
        {
            (web, site) = Door(r, Open(r), asked);
            await site.Test(new(), limit.Token);
        }
        catch (SiteTrouble e) { trouble = e; }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { trouble = SiteTrouble.Late(r.Name); }
        catch (OperationCanceledException) { await Used(r.Id, web?.Asked ?? 0); throw; }
        catch (Exception e) when (e is not OutOfMemoryException) { trouble = new(TroubleKind.Page, $"{r.Name} answered with something movo can't read"); }
        await Note([new(r.Id, web, site, 0, 0, trouble)]);
    }

    /// <summary>Another database took the place of this one: nothing that was kept in memory belongs to it.</summary>
    public async Task Forget(CancellationToken cancel)
    {
        least = null;
        gates.Clear();
        ncore.SignOut();
        lists.Forget();
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await db.Set<KeptOffer>().ExecuteDeleteAsync(cancel);
    }

    // ---------- The list of sites, and what it mends ----------

    public bool ListIsDue => lists.Due;

    /// <summary>Gets the newest list and gives every indexer from it its newest description. Gives back those that can be read again.</summary>
    public async Task<IReadOnlyList<string>> Refresh(CancellationToken cancel, string? not = null)
    {
        await lists.Refresh(cancel);
        List<Indexer> broken = [];
        await using (var db = await dbs.CreateDbContextAsync(cancel))
        {
            await db.InTurn(async () =>
            {
                foreach (var r in await db.Set<Indexer>().Where(i => i.ListId != null).ToListAsync(cancel))
                {
                    if (lists.Find(r.ListId) is not { } now || now.Site.File == r.File) continue;
                    // Where a sign-in goes is never changed by a list alone
                    if (r.Address == Plain(SiteText.Read(r.File!).Address) && Plain(now.Text.Address) != r.Address)
                        (r.Trouble, r.TroubleAt, r.Note, r.Until, r.MovedTo) = (TroubleKind.Moved, clock.GetUtcNow(), "It has a new address", null, Plain(now.Text.Address));
                    r.File = now.Site.File;
                    if (r.Trouble is TroubleKind.Page && r.Id != not) broken.Add(r);
                }

                await db.SaveChangesAsync(cancel);
            }, cancel);
        }

        var asked = await AskedToday(cancel);
        await Task.WhenAll(broken.Where(r => MayTest(r, asked.GetValueOrDefault(r.Id))).Select(r => LookAgain(r, asked.GetValueOrDefault(r.Id), cancel)));
        await live.Changed("sites", "indexers", "health");
        var fine = (await Rows(cancel)).Where(r => r.Trouble is null).Select(r => r.Id).ToHashSet();
        return [.. broken.Where(r => fine.Contains(r.Id)).Select(r => r.Name)];
    }

    /// <summary>Looks in the newest list whether somebody has mended this site already, and tries it.</summary>
    public async Task<TestResult> Repair(string id, Steps steps, CancellationToken cancel)
    {
        var before = (await Rows(cancel)).FirstOrDefault(r => r.Id == id) ?? throw Gone();
        steps.Plan("Get the newest list of sites", "Read the site with it");
        try
        {
            await steps.Do("Get the newest list of sites", () => Refresh(cancel, id), _ => lists.Find(before.ListId) is not { } now ? $"{before.Name} isn't in it any more" : now.Site.File != before.File ? $"{before.Name} was repaired {(now.Site.Repaired is { } at ? Ago(at) : "since")}" : $"Nothing new for {before.Name}");
            var row = (await Rows(cancel)).First(r => r.Id == id);
            await steps.Do("Read the site with it", async () =>
            {
                var (web, site) = Door(row, Open(row), 0);
                var trouble = await Run(row, site, new(), TestTime, cancel);
                await Note([new(row.Id, web, site, 0, 0, trouble)]);
                return trouble is null ? 0 : throw (trouble.Kind is TroubleKind.Page ? new(TroubleKind.Page, $"movo still can't read {row.Name}", "Nobody has mended it yet. Report it, so that somebody can.") : trouble);
            }, _ => "Names, sizes and sharing are there again");
            return new(steps.All, await One(id, cancel), null, false);
        }
        catch (SiteTrouble t) { return new(steps.All, null, new(t.Kind.ToString().ToLowerInvariant(), t.Title, t.Text, null, null), false); }
        catch (Problem p) when (p.Code == "list") { return new(steps.All, null, new("list", "The list of sites doesn't answer", "The one from before still counts. Try again in an hour."  , null, null), false); }
    }

    // ---------- A server in between ----------

    public async Task<TestResult> Proxy(string id, ProxyDraft draft, Steps steps, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var row = await db.Set<Indexer>().FindAsync([id], cancel) ?? throw Gone();
        if (row.Site is "ncore" or "feed") throw new Problem("proxy", "This one can't go through a proxy.");
        var secret = Open(row);
        if (draft.Kind is { } kind)
        {
            var text = Text(draft.Address) is { } said ? said.Contains("://") ? said[(said.IndexOf("://", StringComparison.Ordinal) + 3)..] : said : "";
            if (!Uri.TryCreate($"http://{text}", UriKind.Absolute, out var at) || at.Host.Length == 0 || at.UserInfo.Length > 0 || at.AbsolutePath != "/") throw new Problem("address", "This isn't the address of a proxy. It looks like 192.168.1.30:1080.", "address");
            var user = Text(draft.User);
            secret.ProxyPassword = user is null ? null : draft.Password is { Length: > 0 } p ? p : row.Proxy?.User == user ? secret.ProxyPassword : null;
            row.Proxy = new(kind, at.IsDefaultPort && !text.EndsWith(":80", StringComparison.Ordinal) ? $"{at.Host}:{(kind is ProxyKind.Http ? 8080 : 1080)}" : at.Authority, user);
            steps.Plan("Reach the proxy", $"Open {row.Name} through it");
            try
            {
                await steps.Do("Reach the proxy", async () =>
                {
                    try { await lines.Knock(new(kind, row.Proxy.Address, null, null), cancel); return 0; }
                    catch (Exception e) when (e is System.Net.Sockets.SocketException or HttpRequestException or IOException || e is OperationCanceledException && !cancel.IsCancellationRequested) { throw new SiteTrouble(TroubleKind.Down, $"Nothing answers at {row.Proxy.Address}", "Check the address and the number after the colon.", "address"); }
                }, _ => "It answers");
                var web = Door(row, secret, 0).Web;
                await steps.Do($"Open {row.Name} through it", async () => { await web.Get(web.Home, cancel); return 0; }, _ => "The site answers");
            }
            catch (SiteTrouble t) { return new(steps.All, null, new(t.Kind.ToString().ToLowerInvariant(), t.Title, t.Text, t.Field, null), false); }
        }
        else (row.Proxy, secret.ProxyPassword) = (null, null);

        await db.InTurn(async () =>
        {
            // The test took a while, and what somebody changed in the meantime stays
            var now = await db.Set<Indexer>().FindAsync([id], cancel) ?? throw Gone();
            var open = Open(now);
            (now.Proxy, open.ProxyPassword) = (row.Proxy, secret.ProxyPassword);
            now.Secret = secrets.Lock(JsonSerializer.Serialize(open, Json.Options));
            await db.SaveChangesAsync(cancel);
        }, cancel);
        await live.Changed("indexers");
        return new(steps.All, await One(id, cancel), null, false);
    }

    // ---------- Only with made-up sites ----------

    /// <summary>What a made-up indexer did before today, so that a demonstration doesn't start empty.</summary>
    public sealed record Before(IReadOnlyList<IndexerDay>? Days, int? Milliseconds, DateTimeOffset? AddedAt, DateTimeOffset? SecretAt, TroubleKind? Trouble, DateTimeOffset? TroubleAt, DateTimeOffset? Until, string? MovedTo);

    public async Task Past(string id, Before b, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var r = await db.Set<Indexer>().FindAsync([id], cancel) ?? throw Gone();
        if (b.Days is not null)
        {
            await db.Set<IndexerCount>().Where(c => c.IndexerId == id).ExecuteDeleteAsync(cancel);
            // They are all there is, what the site counted while it was added included
            (r.OthersAsked, r.OthersAskedAt) = (null, null);
            db.AddRange(b.Days.Select(d => new IndexerCount { IndexerId = id, Day = d.Day, Asked = d.Asked, Found = d.Found, Taken = d.Taken }));
        }

        r.Milliseconds = b.Milliseconds ?? r.Milliseconds;
        r.SecretAt = b.SecretAt ?? r.SecretAt;
        if (b.AddedAt is { } added) await db.Set<Indexer>().Where(i => i.Id == id).ExecuteUpdateAsync(u => u.SetProperty(i => i.AddedAt, added), cancel);
        if (b.Trouble is { } kind) (r.Trouble, r.TroubleAt, r.Until, r.MovedTo) = (kind, b.TroubleAt ?? clock.GetUtcNow(), b.Until ?? (kind is TroubleKind.Down or TroubleKind.Page ? clock.GetUtcNow().AddHours(1) : null), b.MovedTo);
        if (r.Site == "ncore" && b.Trouble is not null) ncore.SignOut();
        await db.SaveChangesAsync(cancel);
        await live.Changed("indexers", "health");
    }

    public ISite ArchiveSite() => Door(new() { Id = "archive", Site = "archive", Name = "Internet Archive", Address = Archive.AbsoluteUri }, new(), 0).Site;

    async Task Count(Db db, string id, int asked, int found, int taken)
    {
        if (asked + found + taken == 0) return;
        var day = Today;
        await db.Database.ExecuteSqlAsync($"INSERT INTO IndexerCount (IndexerId, Day, Asked, Found, Taken) VALUES ({id}, {day}, {asked}, {found}, {taken}) ON CONFLICT (IndexerId, Day) DO UPDATE SET Asked = Asked + excluded.Asked, Found = Found + excluded.Found, Taken = Taken + excluded.Taken");
    }

    public async Task Taken(string id)
    {
        await using var db = await dbs.CreateDbContextAsync();
        await Count(db, id, 0, 0, 1);
        await live.Changed("indexers");
    }
}
