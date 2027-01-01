using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>One time that one person watches one file. Covers are the episodes in it, usually one. End is where it counts as seen.</summary>
sealed class Viewing
{
    public required string Id { get; init; }
    public required string PersonId { get; init; }
    public required string SessionId { get; init; }
    public required string TitleId { get; init; }
    public required IReadOnlyList<(int Season, int Number)> Covers { get; init; }
    public required double Length { get; init; }
    public required double End { get; init; }
    public required Func<Viewing, PlayStart> Say { get; init; }
    public required Wish Wish { get; set; }
    public Playing? Now { get; set; }
    public string? Subtitle { get; set; }
    /// <summary>The subtitles that were there when it began. Others are new.</summary>
    public IReadOnlySet<string> Had { get; init; } = new HashSet<string>();
    public DateTimeOffset HeardAt { get; set; }
    public bool Playing { get; set; }
    /// <summary>A place of this time is saved already.</summary>
    public bool Kept { get; set; }
    public bool Finished { get; set; }
    public Dictionary<(int, int), (int Times, DateTimeOffset? WatchedAt)> Before { get; } = [];
    /// <summary>One change at a time, so an old place never comes after a newer one.</summary>
    public SemaphoreSlim Turn { get; } = new(1);
}

/// <summary>Everybody who watches now. Kept in memory: after a restart of movo a screen begins again where the last place was saved.</summary>
public sealed class Watching(Places places, Chosen chosen, ILibrary library, ICatalogue catalogue, IEngine engine, IDbContextFactory<Db> dbs, Live live, TimeProvider clock, ILogger<Watching> log, ISubtitles? subtitles = null)
    : IHandle<PersonLeft>, IHandle<DataRestored>, IHandle<SubtitlesLooked>
{
    /// <summary>What a screen hears when there is something new about what plays on it. Then it asks GET /play/{id}.</summary>
    public const string Topic = "play/now";
    /// <summary>A family with a few screens, and never a browser that opens one after the other without end.</summary>
    public const int Most = 6;
    static readonly TimeSpan Life = TimeSpan.FromHours(24), Heard = TimeSpan.FromSeconds(45);
    readonly ConcurrentDictionary<string, Viewing> all = new();
    int hears;

    public PlayBusy Busy => new(all.Values.Count(v => v.Playing && clock.GetUtcNow() - v.HeardAt < Heard), engine.Converting);

    /// <summary>The same words for one that is over and one of somebody else.</summary>
    Viewing Mine(string id, Caller me) => all.TryGetValue(id, out var v) && v.PersonId == me.Id ? v : throw Problem.Missing("This isn't playing any more. Press Watch again.");

    public async Task<PlayStart> Start(PlayAsk ask, Caller me, CancellationToken cancel)
    {
        if (Interlocked.Exchange(ref hears, 1) == 0) engine.Drawn += Drawn;
        var kind = Places.Kind(ask.TitleId);
        // The engine asks for it without waiting, so it has to be there before
        await chosen.AtOnce(cancel);
        if (await library.Of(ask.TitleId, cancel) is not { Files.Count: > 0 } holding) throw Problem.Missing("This title isn't in the library.");
        var (files, season, number, line) = (holding.Files, PlaceRow.Film, PlaceRow.Film, (IReadOnlyList<Step>)[]);
        if (kind is TitleKind.Series)
        {
            if (ask.Season is null != ask.Episode is null) throw new Problem("episode", "Say the season and the episode.");
            line = await places.Line(ask.TitleId, holding.Files, cancel);
            (season, number) = ask is { Season: { } s, Episode: { } e } ? (s, e) : await places.NextOf(me.Id, ask.TitleId, line, cancel) is { Here: true } next ? (next.Season, next.Number)
                : throw new Problem("episode", "The next episode isn't here yet. Choose one that is.");
            files = [.. files.Where(f => f.Episodes.Any(x => x.Season == season && x.Number == number))];
            if (files.Count == 0) throw Problem.Missing("This episode isn't in the library.");
        }

        using var opens = engine.Opens();
        var file = ask.FileId is { } id ? files.FirstOrDefault(f => Places.CopyId(f) == id) ?? throw Problem.Missing("This copy isn't in the library any more.") : await Choose(files, ask, cancel);
        if (await engine.Look(file.Path, cancel) is not { } look) throw new Problem("file", "movo can't read this file. It may be damaged, or its disk is away.");

        // Before the credits, so nobody who opens it at the very end gets a black picture
        var (length, credits) = (look.Length, Credits(look));
        var from = Math.Clamp(ask.From ?? await places.From(me.Id, ask.TitleId, season, number, cancel), 0, Math.Max(0, length - 5));
        var before = await places.Chosen(me.Id, ask.TitleId, cancel);
        // The language of the film is only asked for when it's needed, because that can take a moment
        var wish = new Wish(from, ask.Sound ?? Speaks(look.Sounds, before?.Sound, before) ?? First(look.Sounds, before, await places.Own(ask.TitleId, cancel)), Limit(ask.Most ?? ask.Screen.Most));
        // An app that doesn't know it couldn't turn it off either
        if (ask.Screen.Evens) wish = wish with { Even = await places.Even(me.SessionId, cancel) };
        var covers = kind is TitleKind.Movie ? [(season, number)] : new[] { (season, number) }.Concat(file.Episodes.Select(x => (x.Season, x.Number)).Where(x => x.Season == season && x.Number > number)).Distinct().Order().ToArray();

        var title = await catalogue.Known([ask.TitleId], cancel);
        var name = title.TryGetValue(ask.TitleId, out var t) ? t.Name : "";
        var film = kind is TitleKind.Movie;
        var episode = film ? null : (await places.About(ask.TitleId, season, number, cancel))?.Name;
        var after = film ? null : await places.After(ask.TitleId, line, covers[^1].Item1, covers[^1].Item2, me.Id, cancel);
        var waits = !film && Story.After(line, covers[^1].Item1, covers[^1].Item2) is { Here: false } gap ? new EpisodeRef(gap.Season, gap.Number) : null;

        var key = Ids.New();
        var began = await engine.Start(key, file.Path, ask.Screen, wish, cancel);
        var v = new Viewing
        {
            Id = key, PersonId = me.Id, SessionId = me.SessionId, TitleId = ask.TitleId, Covers = covers, Length = length, End = Math.Min(credits ?? double.MaxValue, length * Places.Seen), Wish = wish, HeardAt = clock.GetUtcNow(),
            Say = v => v.Now is not { } p ? throw new InvalidOperationException() : new(key, p.How, p.Why, p.Url, p.Hls, p.From, p.Length, ask.TitleId, name, film ? null : season, film ? null : number, episode, p.Facts, p.Sounds,
                [.. p.Subtitles.Select(s => s with { Fresh = !v.Had.Contains(s.Id) })], p.Chapters, after) { Subtitle = v.Subtitle, Rate = p.Rate, Intro = Intro(look), Credits = credits, Waits = waits, Strip = p.Strip, OneSound = p.OneSound, Even = p.Even },
            Now = began, Subtitle = Reads(began, before), Had = began.Subtitles.Select(s => s.Id).ToHashSet(),
        };
        foreach (var old in all.Values.Where(x => x.PersonId == me.Id).OrderByDescending(x => x.HeardAt).Skip(Most - 1)) await Drop(old);
        all[key] = v;
        return await Tell(v, me, cancel);
    }

    async Task<PlayStart> Tell(Viewing v, Caller me, CancellationToken cancel)
    {
        var start = v.Say(v);
        if (subtitles is null) return start;
        try
        {
            var here = start.Subtitles.Where(s => s is { Forced: false, Picture: false }).Select(s => s.Language).ToHashSet();
            return start with { Finds = (await subtitles.Finds(v.TitleId, start.Season, start.Episode, me, cancel))?.Where(f => !here.Contains(f.Language.Name)).ToList() };
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // A film never fails because of something beside it
            log.LogWarning("What subtitles could be looked for isn't known now: {Error}", e.GetType().Name);
            return start;
        }
    }

    /// <summary>Everything about what plays once more, with what has come since it began. For a screen that heard <see cref="Topic"/>. The film goes on, and its address stays.</summary>
    public async Task<PlayStart> Again(string id, Caller me, CancellationToken cancel)
    {
        var v = Mine(id, me);
        await v.Turn.WaitAsync(cancel);
        try
        {
            Mine(id, me);
            if (await engine.Again(id, v.Wish.From, cancel) is { } now)
            {
                (v.Now, v.HeardAt) = (now, clock.GetUtcNow());
                // Somebody took them away meanwhile
                if (v.Subtitle is { } chosen && now.Subtitles.All(s => s.Id != chosen)) v.Subtitle = null;
                return await Tell(v, me, cancel);
            }
        }
        finally { v.Turn.Release(); }

        await Drop(v);
        throw Problem.Missing("This isn't playing any more. Press Watch again.");
    }

    public async Task Handle(SubtitlesLooked happened, CancellationToken cancel)
    {
        foreach (var person in all.Values.Where(v => v.TitleId == happened.TitleId).Select(v => v.PersonId).Distinct()) await live.Tell(person, Topic);
    }

    /// <summary>The small pictures of something that plays are ready.</summary>
    void Drawn(string id)
    {
        if (all.TryGetValue(id, out var v)) _ = live.Tell(v.PersonId, Topic);
    }

    /// <summary>
    /// The sound in this language that the file begins with. Somebody talking about the film only when there is nothing else, and one that describes the picture only for whoever chose that last,
    /// or when there is nothing else.
    /// </summary>
    static string? Speaks(IReadOnlyList<PlaySound> sounds, string? language, ChoiceRow? chosen) => language is null ? null
        : sounds.Where(s => s.Language == language).OrderBy(s => s.Name.Contains("comment", StringComparison.OrdinalIgnoreCase)).ThenBy(s => Describes(s) != (chosen?.Describes is true)).ThenByDescending(s => s.On).FirstOrDefault()?.Id;
    static bool Describes(PlaySound s) => s.Name.Contains(Telling.Described, StringComparison.Ordinal);

    /// <summary>The sound a film begins with for somebody: in the language they chose last, or else in its own, or else in the one the file begins with. Null leaves it to the file.</summary>
    static string? First(IReadOnlyList<PlaySound> sounds, ChoiceRow? chosen, string? own) =>
        Speaks(sounds, chosen?.Sound, chosen) ?? Speaks(sounds, own, chosen) ?? Speaks(sounds, sounds.FirstOrDefault(s => s.On)?.Language, chosen);

    /// <summary>The one it begins with for most of them. When two are even, it is the one the file begins with.</summary>
    internal static string? ForMost(IReadOnlyList<PlaySound> sounds, Household home) =>
        home.People.DefaultIfEmpty(null).Select(p => First(sounds, p, home.Own) ?? sounds.FirstOrDefault(s => s.On)?.Id).OfType<string>()
            .GroupBy(id => id).OrderByDescending(g => g.Count()).ThenByDescending(g => sounds.Any(s => s.On && s.Id == g.Key)).FirstOrDefault()?.Key;

    /// <summary>Only ones made of words, because pictures would have to be put into the film. Whoever wants none still sees what is said in a foreign language.</summary>
    static string? Reads(Playing p, ChoiceRow? chosen)
    {
        var words = p.Subtitles.Where(s => !s.Picture).ToList();
        var spoken = p.Sounds.FirstOrDefault(s => s.On)?.Language;
        return (chosen?.Subtitle is { Length: > 0 } language ? words.Where(s => s.Language == language).OrderBy(s => s.Forced).ThenBy(s => s.Sounds != chosen.Sounds).FirstOrDefault() : null)?.Id
            ?? words.FirstOrDefault(s => s.Forced && s.Language is not null && s.Language == spoken)?.Id;
    }

    /// <summary>The copy that is the least work for this screen, and the best picture among those.</summary>
    async Task<HeldFile> Choose(IReadOnlyList<HeldFile> files, PlayAsk ask, CancellationToken cancel)
    {
        if (files.Count == 1) return files[0];
        var weighed = new List<(HeldFile File, PlayHow How)>();
        foreach (var f in files) if (await engine.Weigh(f.Path, ask.Screen, Limit(ask.Most ?? ask.Screen.Most), cancel) is { } how) weighed.Add((f, how));
        return weighed.Count == 0 ? files[0] : Places.Best(weighed.Where(w => w.How == weighed.Min(x => x.How)).Select(w => w.File))!;
    }

    static int? Limit(int? most) => most is > 0 ? most : null;

    static readonly string[] Ends = ["credits", "stáblista", "abspann", "générique", "créditos", "titoli di coda"], Begins = ["intro", "opening", "főcím", "vorspann", "générique", "sigla"];

    static bool Says(PlayChapter c, string[] words) => words.Any(w => c.Name.Contains(w, StringComparison.OrdinalIgnoreCase));

    /// <summary>A chapter that says so, near the end. "Opening credits" are at the beginning.</summary>
    static double? Credits(VideoLook look) => look.Chapters.LastOrDefault(c => c.At > look.Length * 0.7 && Says(c, Ends))?.At;

    /// <summary>A chapter that says so in the first half, from ten seconds to four minutes long. Anything longer is part of the story.</summary>
    static PlaySpan? Intro(VideoLook look) => look.Chapters.Zip(look.Chapters.Skip(1), (c, next) => (c, Span: new PlaySpan(c.At, next.At)))
        .Where(x => x.c.At < look.Length / 2 && Says(x.c, Begins) && x.Span.To - x.Span.From is >= 10 and <= 240).Select(x => x.Span).FirstOrDefault();

    public async Task<PlayStart> Change(string id, PlayChange change, Caller me, CancellationToken cancel)
    {
        var v = Mine(id, me);
        await v.Turn.WaitAsync(cancel);
        try
        {
            var wish = new Wish(change.From is { } from ? Math.Clamp(from, 0, Math.Max(0, v.Length - 5)) : v.Wish.From, change.Sound ?? v.Wish.Sound, change.Most is { } most ? Limit(most) : v.Wish.Most,
                change.Burn is { } burn ? burn is "" ? null : burn : v.Wish.Burn, change.Even ?? v.Wish.Even);
            await chosen.AtOnce(cancel);
            // Subtitles made of words are the screen's own business, and nothing has to begin again for them
            if (change with { Subtitle = null } != new PlayChange()) v.Now = await engine.Change(id, wish, cancel);
            (v.Wish, v.HeardAt) = (wish, clock.GetUtcNow());
            // What can't be for this film isn't what they want for the next one
            if (change.Even is { } even && v.Now!.Even == even) await places.Evens(me.SessionId, even, cancel);
            var (sound, text) = (change.Sound is null ? null : v.Now!.Sounds.FirstOrDefault(s => s.Id == change.Sound), v.Now!.Subtitles.FirstOrDefault(s => s.Id == (change.Subtitle ?? change.Burn)));
            if (change.Subtitle is not null) v.Subtitle = text?.Id;
            if (sound?.Language is not null || text?.Language is not null || change.Subtitle is "")
                await places.Choose(me.Id, v.TitleId, c =>
                {
                    if (sound?.Language is { } spoken) (c.Sound, c.Describes) = (spoken, Describes(sound));
                    if (text?.Language is { } language) (c.Subtitle, c.Sounds) = (language, text.Sounds);
                    else if (change.Subtitle is "") c.Subtitle = "";
                }, cancel);
            return await Tell(v, me, cancel);
        }
        finally { v.Turn.Release(); }
    }

    public async Task Place(string id, PlayPlace place, Caller me, CancellationToken cancel)
    {
        var v = Mine(id, me);
        await v.Turn.WaitAsync(cancel);
        try
        {
            // It was closed while this one waited, and what was said then is newer
            Mine(id, me);
            var at = Math.Clamp(place.At, 0, v.Length);
            var stopped = v.Playing && !place.Playing;
            // Another sound or a smaller picture goes on from here
            (v.HeardAt, v.Playing, v.Wish) = (clock.GetUtcNow(), place.Playing, v.Wish with { From = at });
            await places.Keep(v, at, cancel);
            if (stopped) await places.Tell(v.PersonId);
        }
        finally { v.Turn.Release(); }

        if (engine.Touch(id)) return;
        await Drop(v);
        throw Problem.Missing("This isn't playing any more. Press Watch again.");
    }

    /// <summary>Saying it twice does no harm. Nobody learns whether an id is somebody else's.</summary>
    public async Task Stop(string id, double? at, Caller me, CancellationToken cancel)
    {
        if (!all.TryGetValue(id, out var v) || v.PersonId != me.Id) return;
        await v.Turn.WaitAsync(cancel);
        try { if (at is { } there && double.IsFinite(there) && all.ContainsKey(id)) await places.Keep(v, Math.Clamp(there, 0, v.Length), cancel); }
        finally
        {
            await Drop(v);
            v.Turn.Release();
        }

        await places.Tell(v.PersonId);
    }

    async Task Drop(Viewing v)
    {
        all.TryRemove(v.Id, out _);
        await engine.End(v.Id);
    }

    /// <summary>Ends what nobody has touched for a day, and what plays on a device that was signed out.</summary>
    public async Task Tidy(CancellationToken cancel)
    {
        if (all.IsEmpty) return;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var used = all.Values.Select(v => v.SessionId).Distinct().ToList();
        var good = await db.Sessions.Where(s => used.Contains(s.Id)).Select(s => s.Id).ToListAsync(cancel);
        foreach (var v in all.Values.Where(v => !good.Contains(v.SessionId) || clock.GetUtcNow() - v.HeardAt > Life)) await Drop(v);
    }

    public async Task Handle(PersonLeft happened, CancellationToken cancel)
    {
        foreach (var v in all.Values.Where(v => v.PersonId == happened.PersonId)) await Drop(v);
    }

    /// <summary>Whoever watches now may not even be somebody any more.</summary>
    public async Task Handle(DataRestored happened, CancellationToken cancel)
    {
        foreach (var v in all.Values) await Drop(v);
    }
}

sealed class WatchLoop(Watching watching, Places places, IServiceScopeFactory scopes, ILogger<WatchLoop> log) : Loop(scopes, log)
{
    public override async Task StopAsync(CancellationToken cancel)
    {
        await base.StopAsync(cancel);
        await places.Save().WaitAsync(cancel);
    }

    protected override TimeSpan Every => TimeSpan.FromSeconds(30);

    public override Task Once(IServiceProvider services, CancellationToken cancel) => watching.Tidy(cancel);
}
