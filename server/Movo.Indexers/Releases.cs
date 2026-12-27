using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>Finding releases and choosing between them, for the rest of movo.</summary>
public sealed partial class Releases(IDbContextFactory<Db> dbs, IServiceScopeFactory scopes, Lines lines, Book book, Quality quality, Secrets secrets, TimeProvider clock) : IReleases
{
    static readonly TimeSpan FileTime = TimeSpan.FromSeconds(60);
    /// <summary>How long one site has for one search. It is only here to be shorter in a test.</summary>
    internal TimeSpan SiteTime { get; set; } = TimeSpan.FromSeconds(20);
    public static readonly TimeSpan Valid = TimeSpan.FromHours(1);
    const int MostQuestions = 8, MostKept = 300;

    [GeneratedRegex(@"[^\p{L}\p{N}]+")] private static partial Regex Gaps();

    public ReleaseFacts Read(string name) => ReleaseName.Read(name);

    public Task<QualityChoices> Choices(TitleKind kind, CancellationToken cancel = default) => Task.FromResult(quality.Choices(kind));

    public IReadOnlyList<OfferView> Judge(IReadOnlyList<OfferView> offers, Wanted wanted)
    {
        var (chosen, taste) = (quality.Of(wanted.QualityId, wanted.Title.Kind), quality.Now);
        return Indexers.Judge.Order(offers.Select(o => Indexers.Judge.Of(o, wanted, chosen, taste, book.LeastSeeds(o.IndexerId))));
    }

    public async Task<Found> Search(Wanted wanted, CancellationToken cancel = default)
    {
        var round = await Round(wanted, null, false, cancel);
        return new(round.Offers, round.Asked.Count + round.Resting, round.Asked.Count(a => a.Problem is null));
    }

    // ---------- One search ----------

    /// <summary>Resting counts the sites that would be asked if nothing were wrong with them.</summary>
    public sealed record Results(IReadOnlyList<OfferView> Offers, IReadOnlyList<AskedSite> Asked, IReadOnlyList<QuietSite> NotAsked, int Resting);

    sealed record Answer(Indexer Row, IReadOnlyList<Hit> Hits, AskedSite Site, Outcome? Outcome);

    /// <summary>Asks the sites side by side, those for later only when the ones before had nothing that fits. everyone: ask them all, because somebody is trying a search.</summary>
    public async Task<Results> Round(Wanted wanted, string? only, bool everyone, CancellationToken cancel)
    {
        var asked = await book.AskedToday(cancel);
        List<Indexer> ready = [];
        List<QuietSite> notAsked = [];
        var resting = 0;
        foreach (var row in (await book.Rows(cancel)).Where(r => only is null || r.Id == only))
        {
            // What a feed had is only in movo's own memory, so there is nothing to try
            if ((everyone && row is { Site: "feed", On: true } ? "a feed can't be searched" : book.WhyNot(row, wanted.Title.Kind, asked.GetValueOrDefault(row.Id))) is not { } why) { ready.Add(row); continue; }
            notAsked.Add(new(row.Name, why));
            if (row.On && row.Trouble is not null || why == "no searches left today") resting++;
        }

        List<Answer> answers = [];
        IReadOnlyList<OfferView> offers = [];
        Dictionary<string, (Hit Hit, Indexer Row)> links = [];
        var questions = Questions(wanted);
        foreach (var turn in ready.GroupBy(r => everyone ? AskWhen.First : r.When).OrderBy(g => g.Key))
        {
            var now = await Task.WhenAll(turn.Select(r => Ask(r, wanted.Title, questions, asked.GetValueOrDefault(r.Id), cancel)));
            await book.Note([.. now.Select(a => a.Outcome).OfType<Outcome>()]);
            cancel.ThrowIfCancellationRequested();
            answers.AddRange(now);
            (offers, links) = await Sort(answers, wanted, cancel);
            if (offers.Any(o => o.Fits)) break;
        }

        await Keep(offers, links, cancel);
        return new(offers, [.. answers.Select(a => a.Site)], notAsked, resting);
    }

    static IReadOnlyList<Ask> Questions(Wanted wanted)
    {
        if (wanted.Title.Kind is TitleKind.Movie) return [new(wanted.Title, null, null, [])];
        var all = wanted.Seasons.Count + wanted.Episodes.Count == 0;
        var seasons = all ? [.. wanted.Title.Seasons.Where(s => s.Number > 0).Select(s => s.Number)] : wanted.Seasons;
        List<Ask> to = [];
        // Everything at once is one release more often than not
        if (seasons.Count != 1 && wanted.Episodes.Count == 0) to.Add(new(wanted.Title, null, null, []));
        if (seasons.Count < MostQuestions) to.AddRange(seasons.Select(s => new Ask(wanted.Title, s, null, [])));
        foreach (var season in wanted.Episodes.GroupBy(e => e.Season).Where(g => !seasons.Contains(g.Key)))
        {
            if (season.Count() <= 3) to.AddRange(season.Select(e => new Ask(wanted.Title, e.Season, e.Number, [])));
            else to.Add(new(wanted.Title, season.Key, null, []));
        }

        return [.. to.Take(MostQuestions)];
    }

    /// <summary>One site. Whatever goes wrong here stays here, and what it found before that counts.</summary>
    async Task<Answer> Ask(Indexer row, TitleInfo title, IReadOnlyList<Ask> questions, int asked, CancellationToken cancel)
    {
        if (row.Site == "feed")
        {
            var seen = await FromFeed(row, title, cancel);
            return new(row, seen, new(row.Id, row.Name, seen.Count, 0, null), null);
        }

        var started = clock.GetTimestamp();
        List<Hit> hits = [];
        Web? web = null;
        ISite? site = null;
        SiteTrouble? trouble = null;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(SiteTime);
        try
        {
            (web, site) = book.Door(row, book.Open(row), asked);
            foreach (var question in questions) hits.AddRange(await site.Search(question with { Skipped = row.Skipped }, limit.Token));
        }
        catch (SiteTrouble e) { trouble = e; }
        catch (OperationCanceledException) { if (hits.Count == 0) trouble = new(TroubleKind.Down, $"{row.Name} didn't answer within {SiteTime.TotalSeconds:0} seconds"); }
        catch (Exception e) when (e is not OutOfMemoryException) { trouble = new(TroubleKind.Page, $"{row.Name} answered with something movo can't read"); }

        var took = (int)clock.GetElapsedTime(started).TotalMilliseconds;
        // Somebody closed the page. That is no reason to call the site broken, but the searches were used
        var outcome = cancel.IsCancellationRequested ? null : new Outcome(row.Id, web, site, hits.Count, took, trouble);
        if (outcome is null && web is { Asked: > 0 }) await book.Used(row.Id, web.Asked);
        return new(row, hits, new(row.Id, row.Name, hits.Count, took, trouble?.Message), outcome);
    }

    async Task<IReadOnlyList<Hit>> FromFeed(Indexer row, TitleInfo title, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var items = await db.Set<FeedItem>().AsNoTracking().Where(f => f.IndexerId == row.Id).ToListAsync(cancel);
        return [.. items.Where(i => Titles.Is(ReleaseName.Read(i.Hit.Name), title, false)).Select(i => i.Hit with { Link = secrets.Open(i.Link) })];
    }

    // ---------- From lines on a site to offers ----------

    async Task<(IReadOnlyList<OfferView>, Dictionary<string, (Hit, Indexer)>)> Sort(IReadOnlyList<Answer> answers, Wanted wanted, CancellationToken cancel)
    {
        var title = wanted.Title;
        Dictionary<string, (Hit, Indexer)> links = [];
        Dictionary<string, int> known = [];
        List<OfferView> offers = [];
        List<(int, int)> places = [];
        IReadOnlyList<EpisodeInfo>? days = null;
        foreach (var (row, hit, place) in answers.SelectMany((a, n) => a.Hits.Select((h, i) => (a.Row, Hit: h, (i, n)))).OrderBy(x => x.Row.When).ThenByDescending(x => x.Hit.Seeds ?? 0))
        {
            var (facts, whole) = hit.Read();
            if (!Titles.Is(facts, title, hit.Sure)) continue;
            if (title.Kind is TitleKind.Series)
            {
                if (whole) facts = facts with { Seasons = [.. title.Seasons.Where(s => s.Number > 0).Select(s => s.Number)] };
                if (facts.Aired is { } day)
                {
                    if ((days ??= await Days(wanted, cancel)).FirstOrDefault(e => e.Airs == day) is not { } episode) continue;
                    facts = facts with { Seasons = [episode.Season], Episodes = [episode.Number] };
                }

                if (facts.Seasons.Count + facts.Episodes.Count == 0 || Holds.Of(facts, wanted).Have == 0) continue;
            }

            // The same release on two sites, or twice on one. The first in line stays, and what the other says about its languages is true for it too
            var same = $"{row.Protocol} {(hit.Hash is { } h ? h : Gaps().Replace(hit.Name, "").ToLowerInvariant())}";
            if (known.TryGetValue(same, out var there) && (hit.Hash is not null || offers[there].Size == 0 || hit.Size == 0 || Math.Abs(offers[there].Size - hit.Size) < offers[there].Size * .03))
            {
                var first = offers[there].Facts;
                offers[there] = offers[there] with { Facts = first with { Languages = [.. first.Languages.Union(hit.Sound ?? [])], Subtitles = [.. first.Subtitles.Union(hit.Subtitles ?? [])] } };
                continue;
            }

            known[same] = offers.Count;
            places.Add(place);

            var id = Ids.New();
            links[id] = (hit, row);
            offers.Add(new(id, hit.Name, row.Id, row.Name, hit.Protocol ?? row.Protocol, hit.Size, hit.Seeds, hit.At, facts, false, 0, [], []));
        }

        // The first of every site, then the second of every site, and so on
        return ([.. Judge([.. offers.Zip(places).OrderBy(x => x.Second).Select(x => x.First)], wanted).Take(MostKept)], links);
    }

    async Task<IReadOnlyList<EpisodeInfo>> Days(Wanted wanted, CancellationToken cancel)
    {
        await using var scope = scopes.CreateAsyncScope();
        var catalogue = scope.ServiceProvider.GetRequiredService<ICatalogue>();
        var seasons = wanted.Seasons.Concat(wanted.Episodes.Select(e => e.Season)).Distinct().ToList();
        List<EpisodeInfo> all = [];
        foreach (var s in seasons.Count > 0 ? seasons : [.. wanted.Title.Seasons.Select(s => s.Number)]) all.AddRange(await catalogue.Episodes(wanted.Title.Id, s, cancel));
        return all;
    }

    async Task Keep(IReadOnlyList<OfferView> offers, Dictionary<string, (Hit Hit, Indexer Row)> links, CancellationToken cancel)
    {
        if (offers.Count == 0) return;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var now = clock.GetUtcNow();
        db.AddRange(offers.Select(o => new KeptOffer { Id = o.Id, IndexerId = links[o.Id].Row.Id, Offer = o, Link = secrets.Lock(links[o.Id].Hit.Link), Rule = links[o.Id].Hit.Rule, At = now }));
        await db.SaveChangesAsync(cancel);
    }

    // ---------- Getting one ----------

    public async Task<Grab> Fetch(string offerId, CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var kept = await db.Set<KeptOffer>().AsNoTracking().FirstOrDefaultAsync(o => o.Id == offerId, cancel);
        if (kept is null || kept.At < clock.GetUtcNow() - Valid) throw new Problem("offer-gone", "This release was found more than an hour ago. Search again.");
        var row = kept.IndexerId is null ? null : await db.Set<Indexer>().AsNoTracking().FirstOrDefaultAsync(i => i.Id == kept.IndexerId, cancel) ?? throw new Problem("offer-gone", $"{kept.Offer.IndexerName} was removed since. Search again.");

        var (file, magnet) = await Get(row, secrets.Open(kept.Link), cancel);
        if (magnet is not null) Files.Magnet(magnet);
        else if (kept.Offer.Protocol is Protocol.Usenet) Files.Nzb(file!);
        else Files.Torrent(file!);
        if (row is not null) await book.Taken(row.Id);

        var rule = kept.Offer.Protocol is Protocol.Usenet ? null : row is null ? new ShareRule(1, 7) : book.Goal(row, kept.Rule);
        return new(kept.Offer.Protocol, kept.Offer.Name, file, magnet, rule is null ? null : new(rule.Ratio, rule.Days is { } d ? TimeSpan.FromDays(d) : null));
    }

    async Task<(byte[]? File, string? Magnet)> Get(Indexer? row, string link, CancellationToken cancel)
    {
        if (link.StartsWith("magnet:", StringComparison.OrdinalIgnoreCase)) return (null, link);
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(FileTime);
        var (web, site) = row is null ? (Web.Anywhere(lines, clock, new Uri(link).Host), null) : book.Door(row, book.Open(row), 0);
        try { return site is null ? await web.Download(new Uri(link), limit.Token) : await site.Fetch(link, limit.Token); }
        catch (SiteTrouble e)
        {
            // A file that is gone says nothing about the site, but a refused key does
            if (row is not null && e.Kind is not (TroubleKind.Page or TroubleKind.Down)) await book.Note([new(row.Id, web, site, 0, 0, e)]);
            throw new Problem("site", e.Message);
        }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new Problem("site", $"{web.Name} didn't answer in time. Try again, or take another release."); }
    }

    // ---------- A link somebody pasted ----------

    public async Task<OfferView> FromLink(string link, Wanted wanted, CancellationToken cancel = default)
    {
        link = link.Trim();
        if (link.StartsWith("magnet:", StringComparison.OrdinalIgnoreCase))
        {
            var said = Files.Magnet(link);
            return await Offer(null, new(said.Name ?? "", link, said.Size, null, null), "Magnet link", Protocol.Torrent, wanted, cancel);
        }

        if (!Uri.TryCreate(link, UriKind.Absolute, out var at) || at.Scheme is not ("http" or "https") || at.UserInfo.Length > 0)
            throw new Problem("link", "This isn't a link. Paste a whole address, or a magnet link.", "link");

        var row = (await book.Rows(cancel)).FirstOrDefault(r => r.Site != "ncore" && Uri.TryCreate(r.Address, UriKind.Absolute, out var home) && home.Host.Equals(at.Host, StringComparison.OrdinalIgnoreCase) && home.Port == at.Port);
        if (at.Host.Equals(NCore.Real.Host, StringComparison.OrdinalIgnoreCase)) throw new Problem("link", "movo can't read nCore's pages yet. Download the .torrent there and add it to your download app.", "link");

        Hit? hit = null;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(FileTime);
        try
        {
            if (row is not null) hit = await book.Door(row, book.Open(row), 0).Site.Open(at, limit.Token);
            else if (at.Host is "archive.org" or "www.archive.org") hit = await book.ArchiveSite().Open(at, limit.Token);
        }
        catch (SiteTrouble e) { throw new Problem("link", e.Message, "link"); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new Problem("link", $"{at.Host} didn't answer in time.", "link"); }

        if (hit?.Facts is not null) return await Offer(row, hit, row?.Name ?? "Internet Archive", Protocol.Torrent, wanted, cancel);

        // What the file says about itself is all there is to go by
        var where = hit?.Link ?? at.AbsoluteUri;
        byte[]? file;
        string? magnet;
        try { (file, magnet) = await Get(row, where, cancel); }
        catch (Problem p) { throw new Problem("link", p.Message, "link"); }
        if (magnet is not null) return await Offer(row, new(Files.Magnet(magnet).Name ?? "", magnet, Files.Magnet(magnet).Size, null, null), row?.Name ?? at.Host, Protocol.Torrent, wanted, cancel);
        var usenet = file!.AsSpan(0, Math.Min(file!.Length, 400)).IndexOf("<"u8) is >= 0 and < 200;
        Files.About about;
        try { about = usenet ? Files.Nzb(file) : Files.Torrent(file); }
        catch (Problem) { throw new Problem("link", "There is no torrent and no NZB at this link. Paste the address of the download button, or the magnet link.", "link"); }
        return await Offer(row, new Hit(about.Name ?? Uri.UnescapeDataString(at.Segments[^1]), where, about.Size, null, null, Rule: hit?.Rule), row?.Name ?? at.Host, usenet ? Protocol.Usenet : Protocol.Torrent, wanted, cancel);
    }

    async Task<OfferView> Offer(Indexer? row, Hit hit, string from, Protocol protocol, Wanted wanted, CancellationToken cancel)
    {
        var name = hit.Name.Length > 0 ? hit.Name : $"{wanted.Title.Name}, from a link without a name";
        var (facts, whole) = hit.Read();
        if (whole) facts = facts with { Seasons = [.. wanted.Title.Seasons.Where(s => s.Number > 0).Select(s => s.Number)] };
        var offer = Judge([new(Ids.New(), name, row?.Id ?? "", from, protocol, hit.Size, hit.Seeds, hit.At, facts, false, 0, [], [])], wanted)[0];
        // Somebody chose this link, so movo doesn't refuse it, but says what looks odd
        if (hit.Name.Length > 0 && !Titles.Is(facts, wanted.Title, false)) offer = offer with { Fits = false, Score = 0, WhyNot = [$"Its name doesn't say {wanted.Title.Name}", .. offer.WhyNot] };
        await using var db = await dbs.CreateDbContextAsync(cancel);
        db.Add(new KeptOffer { Id = offer.Id, IndexerId = row?.Id, Offer = offer, Link = secrets.Lock(hit.Link), Rule = hit.Rule, At = clock.GetUtcNow() });
        await db.SaveChangesAsync(cancel);
        return offer;
    }

    // ---------- Reading the feeds ----------

    /// <summary>Reads one feed and keeps what is new in it.</summary>
    public async Task ReadFeed(Indexer row, CancellationToken cancel)
    {
        var (web, site) = book.Door(row, book.Open(row), 0);
        var started = clock.GetTimestamp();
        SiteTrouble? trouble = null;
        var fresh = 0;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        // A little less than a health check has, so that it can still say who was slow
        limit.CancelAfter(SiteTime * .9);
        try
        {
            web.MaySearch();
            var hits = await ((Feed)site).Read(limit.Token);
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var now = clock.GetUtcNow();
            var items = hits.Select(h => new FeedItem { Id = Ids.Hash($"{row.Id} {h.Name} {h.Size}")[..24], IndexerId = row.Id, Hit = h with { Link = "" }, Link = secrets.Lock(h.Link), At = now }).DistinctBy(i => i.Id).ToList();
            var ids = items.Select(i => i.Id).ToList();
            await db.InTurn(async () =>
            {
                var there = (await db.Set<FeedItem>().Where(f => ids.Contains(f.Id)).Select(f => f.Id).ToListAsync(cancel)).ToHashSet();
                db.AddRange(items.Where(i => !there.Contains(i.Id)));
                fresh = await db.SaveChangesAsync(cancel);
            }, cancel);
        }
        catch (SiteTrouble e) { trouble = e; }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { trouble = SiteTrouble.Late(row.Name); }

        await book.Note([new(row.Id, web, site, fresh, (int)clock.GetElapsedTime(started).TotalMilliseconds, trouble)]);
        await book.WasRead(row.Id);
    }
}
