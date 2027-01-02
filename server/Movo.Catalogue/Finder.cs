using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

public enum FindIn { All, Movies, Series, People }

/// <summary>What was found, before anybody's own standing is added. The first is the best.</summary>
public sealed record Finding(IReadOnlyList<Known> Titles, IReadOnlyList<Item> People, int Pages, DateTimeOffset? OldSince)
{
    public string? Instead { get; init; }
    public string? Meant { get; init; }
    public string? Called { get; init; }
    public string? Exactly { get; init; }
    public IReadOnlyList<string> Near { get; init; } = [];
}

/// <summary>
/// Finds what somebody means. TMDB forgives little, so movo compares what was typed with every title it has heard of, and asks TMDB again in other ways when
/// the first answer has nothing that fits. The usual search is one question, a hopeless one at most six, and all answers are kept for a day.
/// </summary>
public sealed class Finder : IDisposable
{
    sealed record Entry(string Id, TitleKind Kind, int? Year, int Votes, IReadOnlyList<Near.Name> Names);
    sealed record Hit(Known Title, double Like, string? Name, bool Slip, double Rank);
    sealed record Someone(Item Person, double Like);
    sealed class Row { public string Key { get; init; } = ""; public string? First { get; init; } public string? Others { get; init; } public int? Votes { get; init; } }

    static readonly JsonSerializerOptions Snake = new() { PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower };
    readonly Tmdb tmdb;
    readonly IDbContextFactory<Db> dbs;
    readonly IHostApplicationLifetime life;
    readonly SemaphoreSlim one = new(1);
    /// <summary>Its words belong to it, so those that nobody needs any more go once a day too.</summary>
    sealed class Memory : ConcurrentDictionary<string, Entry> { public Near.Words Words { get; } = new(); }
    Memory? known;
    /// <summary>What movo hears while it reads, and what wasn't saved when it began. Null while it doesn't.</summary>
    List<Known>? meanwhile;
    readonly Lock hearing = new();
    Task<Memory>? reading;

    public Finder(Tmdb tmdb, IDbContextFactory<Db> dbs, IHostApplicationLifetime life)
    {
        (this.tmdb, this.dbs, this.life) = (tmdb, dbs, life);
        tmdb.Learned += Learn;
    }

    public void Dispose()
    {
        tmdb.Learned -= Learn;
        one.Dispose();
    }

    // ---------- What movo has heard of ----------

    /// <summary>How many names there are in memory. For tests.</summary>
    public int Names => known?.Values.Sum(e => e.Names.Count) ?? 0;

    /// <summary>After a backup came back, movo knows other titles.</summary>
    public void Restart() => known = null;

    public void Learn(IReadOnlyCollection<Known> some)
    {
        lock (hearing) meanwhile?.AddRange(some);
        if (known is { } all) Learn(all, some);
    }

    static void Learn(Memory all, IReadOnlyCollection<Known> some)
    {
        foreach (var k in some)
            all.AddOrUpdate(k.Id, _ => New(all, k.Id, k.Kind, k.Year, k.Votes, k.Names.Prepend(k.Name)), (_, old) =>
                // An answer about many titles has two names of each at most, and mustn't take away what the title's own page told
                New(all, k.Id, k.Kind, k.Year, Math.Max(k.Votes, old.Votes), k.Names.Prepend(k.Name).Concat(old.Names.Select(n => n.Text))));
    }

    static Entry New(Memory all, string id, TitleKind kind, int? year, int votes, IEnumerable<string> names) => new(id, kind, year, votes, names.Distinct().Select(n => new Near.Name(n, all.Words)).ToArray());

    /// <summary>
    /// Read once, then kept up to date by every answer. Whoever searches before <see cref="ReadLoop"/> has read it waits for it, all of them for the same reading. A search box takes
    /// its question back with every letter, so the reading goes on without them. When it fails, the next one who asks begins it again.
    /// </summary>
    async Task<Memory> All(CancellationToken cancel)
    {
        if (known is { } all) return all;
        Task<Memory> going;
        lock (hearing) going = reading is { IsCompleted: false } ? reading : reading = Task.Run(() => Read(false, life.ApplicationStopping));
        return await going.WaitAsync(cancel);
    }

    /// <param name="anew">Also when it was read before. Until that is done everybody searches in what was there.</param>
    public Task Prepare(bool anew, CancellationToken cancel) => Read(anew, cancel);

    async Task<Memory> Read(bool anew, CancellationToken cancel)
    {
        await one.WaitAsync(cancel);
        try
        {
            if (!anew && known is { } now) return now;
            Tmdb.NoWait();
            lock (hearing) meanwhile = [];
            Learn(tmdb.Unsaved());
            await using var db = await dbs.CreateDbContextAsync(cancel);
            // The pages of titles say what each is called elsewhere. SQLite takes only that out of them. An older movo asked for less of a page, so a title can have two
            var pages = (await db.Database.SqlQueryRaw<Row>("""
                SELECT "Key", COALESCE(json_extract("Json", '$.original_title'), json_extract("Json", '$.original_name')) AS "First", json_extract("Json", '$.alternative_titles.titles') AS "Others", json_extract("Json", '$.vote_count') AS "Votes"
                FROM "CatalogueAnswers" WHERE ("Key" LIKE 'movie/%' OR "Key" LIKE 'tv/%') AND "Key" LIKE '%append_to_response%' ORDER BY "At"
                """).ToListAsync(cancel)).GroupBy(r => $"{(r.Key[0] == 'm' ? 'm' : 's')}-{r.Key.Split('/', '?')[1]}").ToDictionary(g => g.Key, g => g.Last());
            // Popular titles and earlier searches are only known from lists
            var lists = (await db.Database.SqlQueryRaw<Row>("""
                SELECT CASE WHEN json_extract(e.value, '$.title') IS NULL THEN 's-' ELSE 'm-' END || json_extract(e.value, '$.id') AS "Key", COALESCE(json_extract(e.value, '$.original_title'), json_extract(e.value, '$.original_name')) AS "First", NULL AS "Others", MAX(json_extract(e.value, '$.vote_count')) AS "Votes"
                FROM "CatalogueAnswers" a, json_each(a."Json", '$.results') e WHERE a."Key" NOT LIKE '%append_to_response%' AND json_extract(e.value, '$.vote_count') IS NOT NULL GROUP BY 1
                """).ToListAsync(cancel)).ToDictionary(r => r.Key);
            var read = new Memory();
            foreach (var k in await db.Set<Known>().AsNoTracking().Select(k => new { k.Id, k.Kind, k.Name, k.Year }).ToListAsync(cancel))
            {
                var (page, listed) = (pages.GetValueOrDefault(k.Id), lists.GetValueOrDefault(k.Id));
                read[k.Id] = New(read, k.Id, k.Kind, k.Year, Math.Max(page?.Votes ?? 0, listed?.Votes ?? 0), [k.Name, .. new[] { page?.First ?? listed?.First }.Concat(page?.Others is { } o ? JsonSerializer.Deserialize<List<OtherName>>(o, Snake)!.Select(x => x.Title) : []).OfType<string>()]);
            }

            lock (hearing)
            {
                Learn(read, meanwhile!);
                return known = read;
            }
        }
        finally
        {
            lock (hearing) meanwhile = null;
            one.Release();
        }
    }

    /// <summary>
    /// How well each of these titles fits, from memory. The ones that don't are left out, and the last ones are those that only begin with what is typed so far, such as "The". When none has the
    /// words as they are, it takes what was meant and says so.
    /// Names says what a title is called that TMDB never told about.
    /// </summary>
    public async Task<(IReadOnlyDictionary<string, double> Fits, string? Instead)> Own(Typed typed, IReadOnlyDictionary<string, string> names, bool exact, CancellationToken cancel)
    {
        var all = await All(cancel);
        var some = names.Select(n =>
        {
            var called = all.TryGetValue(n.Key, out var e) ? e.Names : [new(n.Value)];
            var fit = typed.Like(called, e?.Year);
            if (fit.Like < Near.Fair && typed.Begins(called)) fit = (Near.Fair, fit.Name, false);
            return (Id: n.Key, Fit: fit, Votes: e?.Votes ?? 0);
        }).Where(x => x.Fit.Like >= Near.Fair).ToList();
        string? instead = null;
        if (some.Any(x => x.Fit.Slip))
        {
            if (exact || some.Any(x => !x.Fit.Slip)) some.RemoveAll(x => x.Fit.Slip);
            else
            {
                var least = some.Any(x => x.Fit.Like >= Near.Good) ? Near.Good : Near.Maybe;
                some.RemoveAll(x => x.Fit.Like < least);
                instead = some.OrderByDescending(x => Rank(x.Fit.Like, x.Votes, true)).Select(x => x.Fit.Name).FirstOrDefault();
            }
        }

        return (some.ToDictionary(x => x.Id, x => Rank(x.Fit.Like, x.Votes, true)), instead);
    }

    /// <summary>The best known first, for the browser to look through while somebody types: its first name, its own, and how many rated it.</summary>
    public async Task<IReadOnlyDictionary<string, (int Votes, IReadOnlyList<string> Names)>> Famous(int count, IReadOnlySet<string> held, CancellationToken cancel) =>
        (await All(cancel)).Values.OrderByDescending(e => held.Contains(e.Id)).ThenByDescending(e => e.Votes).Take(count).ToDictionary(e => e.Id, e => (e.Votes, (IReadOnlyList<string>)[.. e.Names.Skip(1).Take(1).Select(n => n.Text)]));

    // ---------- Finding ----------

    /// <summary>A well-known title comes before one nobody has heard of, when both fit about as well.</summary>
    static double Rank(double like, int votes, bool held) => like + .025 * Math.Log10(votes + 1) + (held ? .03 : 0);

    /// <summary>Where titles stand that TMDB gave and whose names don't say why.</summary>
    const double Odd = .4;

    static string Where(FindIn where) => where switch { FindIn.Movies => "movie", FindIn.Series => "tv", FindIn.People => "person", _ => "multi" };
    static TitleKind? Kind(FindIn where) => where switch { FindIn.Movies => TitleKind.Movie, FindIn.Series => TitleKind.Series, _ => null };

    public async Task<Finding> Find(Typed typed, FindIn where, bool exact, int page, IReadOnlySet<string> held, CancellationToken cancel)
    {
        if (typed.Imdb is { } imdb) return new(await About(await Task.WhenAll(tmdb.Find(imdb, true, TitleKind.Movie, cancel), tmdb.Find(imdb, true, TitleKind.Series, cancel)), cancel), [], 1, null);
        var digits = typed.Number is not null && typed.Text.All(char.IsAsciiDigit);
        if (typed.Number is not null && !digits) return new(await About(typed.Kind is { } k ? [Id(k, typed.Number.Value)] : [Id(TitleKind.Movie, typed.Number.Value), Id(TitleKind.Series, typed.Number.Value)], cancel), [], 1, null);

        var all = await All(cancel);
        var words = typed.Words;
        var first = await tmdb.Look(Where(where), words, null, 1, cancel);
        var (hits, people) = Judge(typed, first.Value, where, all, held);
        var nothing = hits.Count == 0 && people.Count == 0;

        if (typed.Year is { } year && !hits.Any(h => h.Like >= .97 || h.Like >= Near.Good && h.Title.Year == year) && where is not FindIn.People)
        {
            // Twenty films can have the same name, and TMDB can look for the year too
            var dated = await Task.WhenAll((Kind(where) is { } own ? [own] : new[] { TitleKind.Movie, TitleKind.Series }).Select(k => tmdb.Look(k is TitleKind.Movie ? "movie" : "tv", words, year, 1, cancel)));
            hits = Best([.. hits, .. dated.SelectMany((d, i) => Judge(typed, d.Value, where is FindIn.All ? i == 0 ? FindIn.Movies : FindIn.Series : where, all, held).Hits)]);
            nothing &= hits.Count == 0;
        }

        // TMDB also finds a title by what it is called elsewhere, but its list doesn't say so. The page of the title does
        var odd = hits.Where(h => h.Like < Near.Fair && h.Rank > Odd - .003).ToList();
        if (Top(hits, people) is var best && (best < Near.Good && hits.Count > 0 || best < .97 && odd.Count > 0)) hits = await Named(typed, hits, odd.Count > 0 ? odd : hits.Take(3), all, held, cancel);

        var mine = where is FindIn.People ? [] : all.Values.Where(e => Kind(where) is not { } k || e.Kind == k).Select(e => (Of: e, Fit: typed.Like(e.Names, e.Year))).Where(x => x.Fit.Like >= .5)
            .OrderByDescending(x => Rank(x.Fit.Like, x.Of.Votes, held.Contains(x.Of.Id))).Take(40).ToList();
        var guess = (Name: (string?)null, Like: 0.0, From: (Told<PageAnswer>?)null);
        var seen = new List<Hit>();
        if (Top(hits, people) < Near.Good && !typed.Name.Main.ToArray().All(w => w.Main.Length < 3))
        {
            // When movo knows it already, the words spelled right are enough to ask for
            var ways = mine.FirstOrDefault(m => m.Fit.Like >= Near.Good || nothing && m.Fit.Like >= Near.Maybe) is { Of: not null } m ? [Near.Spelled(typed.Name, m.Fit.Name!)] : Ways(typed, all.Values).ToList();
            if (exact) ways = [];
            var told = await Task.WhenAll(ways.Select(w => tmdb.Look(Where(where), w, null, 1, cancel)));
            foreach (var way in told)
            {
                var (h, p) = Judge(typed, way.Value, where, all, held);
                seen.AddRange(h);
                if (h.FirstOrDefault() is { } t && t.Like > guess.Like) guess = (t.Name, t.Like, way);
                if (p.FirstOrDefault() is { } s && s.Like > guess.Like) guess = (s.Person.Name, s.Like, way);
            }

            if (guess.Like < Near.Good && seen.Count > 0 && (await Named(typed, Best(seen), Best(seen).Take(2), all, held, cancel))[0] is var again && again.Like > guess.Like)
                guess = (again.Name, again.Like, told.First(w => w.Value.Titles(Kind(where)).Any(t => t.Id == again.Title.Id)));
        }

        if (nothing && !exact && guess is { Name: { } instead, Like: >= Near.Maybe })
        {
            if (page > 1) return new([], [], 1, null);
            // Ranked by what was typed, so a year or a number still counts, and without what only shares the beginning of a word
            (hits, people) = Judge(typed, guess.From!.Value, where, all, held);
            (hits, people) = ([.. hits.Where(h => h.Like >= .5)], [.. people.Where(p => p.Like >= .5)]);
            hits = await With(hits, mine.Where(m => m.Fit.Like >= Near.Good).Select(m => m.Of.Id), typed, all, held, cancel);
            if (guess.From.Value.Results is { Count: > 0 } && hits.FirstOrDefault() is { } top && top.Like >= guess.Like) instead = top.Name ?? instead;
            return Done(typed, hits, people, 1, guess.From.OldSince) with { Instead = instead };
        }

        if (page > 1)
        {
            var next = await tmdb.Look(Where(where), words, null, page, cancel);
            return new([.. next.Value.Titles(Kind(where))], People(next.Value), next.Value.TotalPages, next.OldSince);
        }

        if (digits && hits.All(h => h.Like < .97))
        {
            // "438631" is no title, but TMDB has one with that number
            var numbered = await About([Id(TitleKind.Movie, typed.Number!.Value), Id(TitleKind.Series, typed.Number.Value)], cancel);
            hits = [.. hits, .. numbered.Where(n => hits.All(h => h.Title.Id != n.Id)).Select(n => new Hit(n, 0, null, false, 0))];
            nothing &= hits.Count == 0;
        }

        // What movo looked past a mistake for is only offered, when the words as they are found something
        if (!nothing) hits = await With(hits, mine.Where(m => m.Fit.Like >= Near.Good && !m.Fit.Slip).Select(m => m.Of.Id), typed, all, held, cancel);
        var other = mine.FirstOrDefault(m => m.Fit is { Like: >= Near.Good, Slip: true } && hits.All(h => h.Title.Id != m.Of.Id));
        var better = other.Of is not null && hits.FirstOrDefault() is { } found && other.Of.Votes > 200 * Math.Max(1, found.Title.Votes) ? other.Fit.Name : guess.Like >= Near.Good ? guess.Name : null;
        return Done(typed, hits, people, first.Value.TotalPages, first.OldSince) with
        {
            Meant = nothing ? null : better,
            Near = nothing ? [.. mine.Select(m => m.Of.Id).Concat(seen.Where(s => s.Like >= .5).OrderByDescending(s => s.Rank).Select(s => s.Title.Id)).Distinct().Take(6)] : [],
        };
    }

    /// <summary>When TMDB is away, what movo has heard of can still be found.</summary>
    public async Task<IReadOnlyList<string>> Remember(Typed typed, TitleKind? kind, CancellationToken cancel) => [.. (await All(cancel)).Values.Where(e => kind is null || e.Kind == kind)
        .Select(e => (e.Id, typed.Like(e.Names, e.Year).Like, e.Votes)).Where(x => x.Like >= Near.Fair).OrderByDescending(x => Rank(x.Like, x.Votes, false)).Take(40).Select(x => x.Id)];

    static string Id(TitleKind kind, int number) => $"{(kind is TitleKind.Movie ? 'm' : 's')}-{number}";

    static double Top(List<Hit> hits, List<Someone> people) => Math.Max(hits.FirstOrDefault()?.Like ?? 0, people.FirstOrDefault()?.Like ?? 0);

    static List<Item> People(PageAnswer a) => [.. (a.Results ?? []).Where(r => r is { MediaType: "person" or null, Name.Length: > 0, Adult: false })];

    static List<Hit> Best(IEnumerable<Hit> hits) => [.. hits.OrderByDescending(h => h.Rank).DistinctBy(h => h.Title.Id)];

    static (List<Hit> Hits, List<Someone> People) Judge(Typed typed, PageAnswer answer, FindIn where, ConcurrentDictionary<string, Entry> all, IReadOnlySet<string> held) => (
        // TMDB had a reason for each of them. The ones that don't look like it keep its order, after the others
        where is FindIn.People ? [] : Best(answer.Titles(Kind(where)).Select((k, i) => Hits(typed, k, all, held) is { Like: >= Near.Fair } h ? h : Hits(typed, k, all, held) with { Rank = Odd - i * .001 })),
        where is FindIn.Movies or FindIn.Series ? [] : [.. People(answer).Select((p, i) => (Of: new Someone(p, typed.Like([new(p.Name!)], null).Like), i)).OrderByDescending(p => p.Of.Like >= Near.Fair ? p.Of.Like : 0).ThenBy(p => p.i).Select(p => p.Of)]);

    static Hit Hits(Typed typed, Known k, ConcurrentDictionary<string, Entry> all, IReadOnlySet<string> held)
    {
        var (like, name, slip) = typed.Like(all.TryGetValue(k.Id, out var e) ? e.Names : [.. k.Names.Prepend(k.Name).Select(n => new Near.Name(n))], k.Year);
        return new(k, like, name, slip, Rank(like, k.Votes, held.Contains(k.Id)));
    }

    /// <summary>Asks what these are called elsewhere, and looks again.</summary>
    async Task<List<Hit>> Named(Typed typed, List<Hit> hits, IEnumerable<Hit> which, ConcurrentDictionary<string, Entry> all, IReadOnlySet<string> held, CancellationToken cancel)
    {
        var asked = await Task.WhenAll(which.Select(async h =>
        {
            try { return (await tmdb.About(h.Title.Id, cancel)).Value.Known(h.Title.Kind); }
            catch (Problem) { return null; }
        }));
        // An answer movo had already isn't heard again
        Learn([.. asked.OfType<Known>()]);
        return Best(hits.Select(h => Hits(typed, h.Title, all, held) is { Like: >= Near.Fair } again ? again : h));
    }

    /// <summary>Adds what movo knows and TMDB left out of its first page.</summary>
    async Task<List<Hit>> With(List<Hit> hits, IEnumerable<string> more, Typed typed, ConcurrentDictionary<string, Entry> all, IReadOnlySet<string> held, CancellationToken cancel)
    {
        var ids = more.Where(id => hits.All(h => h.Title.Id != id)).ToList();
        if (ids.Count == 0) return hits;
        return Best([.. hits, .. (await tmdb.Known(ids, cancel)).Values.Select(k => Hits(typed, k, all, held) is var h && all.TryGetValue(k.Id, out var e) ? h with { Rank = Rank(h.Like, e.Votes, held.Contains(k.Id)) } : h)]);
    }

    async Task<List<Known>> About(IEnumerable<string?> ids, CancellationToken cancel) => [.. (await Task.WhenAll(ids.OfType<string>().Select(async id =>
    {
        try { return (await tmdb.About(id, cancel)).Value.Known(Tmdb.Read(id).Kind); }
        catch (Problem p) when (p.Code == "missing") { return null; }
    }))).OfType<Known>().OrderByDescending(k => k.Votes)];

    static Finding Done(Typed typed, List<Hit> hits, List<Someone> people, int pages, DateTimeOffset? old)
    {
        return new([.. hits.Select(h => h.Title)], [.. people.Select(p => p.Person)], pages, old)
        {
            // Said only when the name on the poster doesn't explain it
            Called = hits is [{ Name: { } name, Like: >= Near.Fair } top, ..] && typed.Like([new(top.Title.Name)], top.Title.Year).Like < Near.Fair ? name : null,
            Exactly = people is [{ Like: 1 } same, ..] && people.Count(p => p.Like == 1) == 1 && !hits.Any(h => h.Like >= .98) ? same.Person.Name : null,
        };
    }

    /// <summary>Other questions that may have the answer: the words spelled as in titles movo knows, only the beginnings of them, and the word that says most.</summary>
    static IEnumerable<string> Ways(Typed typed, IEnumerable<Entry> all)
    {
        var spelled = all.SelectMany(e => e.Names).ToList();
        var words = typed.Name.Main.ToArray().Select(w => (Was: w.Plain, Is: w.Main.Length < 4 || w.Main.Any(char.IsDigit) ? null : Near.Closest(w, spelled))).ToList();
        static string Start(string w) => w.Length > 4 ? w[..Math.Max(4, w.Length / 2)] : w;
        // Nobody can say which of the words has the mistake. One that movo knows from another title is most likely right
        var single = words.Where(w => w.Was.Length > 2).OrderByDescending(w => w.Is == w.Was).ThenByDescending(w => w.Was.Length).Select(w => Start(w.Is ?? w.Was));
        return new[] { words.Any(w => w.Is is not null && w.Is != w.Was) ? string.Join(' ', words.Select(w => w.Is ?? w.Was)) : "", string.Join(' ', words.Select(w => Start(w.Is ?? w.Was))) }
            .Concat(single).Append(words is [{ Was.Length: > 5 } only] ? only.Was[..3] : "").Where(w => w.Length > 0).Distinct().Take(3);
    }
}

/// <summary>All names are in movo's memory before anybody searches. It takes seconds on a small computer, because it reads every answer movo has kept. Once a day it is done again, because those may not be kept for ever.</summary>
public sealed class ReadLoop(IServiceScopeFactory scopes, ILogger<ReadLoop> log, Finder finder) : Loop(scopes, log)
{
    bool anew;
    protected override TimeSpan Every => TimeSpan.FromDays(1);
    protected override TimeSpan Begins => TimeSpan.FromSeconds(10);
    protected override string What => "reading the names of titles";

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        await finder.Prepare(anew, cancel);
        anew = true;
    }
}
