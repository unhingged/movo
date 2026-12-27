using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>What the household chose, as it is saved. Own are the qualities somebody made here.</summary>
public sealed class Taste
{
    public string Movies { get; set; } = "tv";
    public string Series { get; set; } = "tv";
    public List<string> Languages { get; set; } = ["English", "Hungarian"];
    public bool Original { get; set; } = true;
    public List<QualityView> Own { get; set; } = [];
    public bool Chosen { get; set; }
}

/// <summary>The qualities and languages. Kept in memory, because every release is judged by them and the request page asks all the time.</summary>
public sealed class Quality(IServiceScopeFactory scopes)
{
    public static readonly IReadOnlyList<QualityView> Ready =
    [
        new("small", "Small files", "1080p, about 2 to 5 GB a movie", "1080p, about 1 to 2 GB an episode", true, [1080, 720], false, 3.5, 6, 1.1, 2.2),
        new("tv", "Good on a TV", "1080p or 4K, about 6 to 20 GB a movie", "1080p or 4K, about 2 to 6 GB an episode", true, [2160, 1080], false, 13, 26, 3.5, 8),
        new("best", "Best there is", "4K with HDR, up to 80 GB a movie", "4K with HDR, up to 25 GB an episode", true, [2160, 1080], true, 60, 90, 14, 25),
    ];

    static readonly int[] Sharpness = [2160, 1080, 720, 480];

    readonly SemaphoreSlim one = new(1, 1);
    volatile Taste? taste;

    public Taste Now
    {
        get
        {
            if (taste is { } known) return known;
            using var scope = scopes.CreateScope();
            return taste = scope.ServiceProvider.GetRequiredService<Settings>().Get<Taste>().GetAwaiter().GetResult();
        }
    }

    public IEnumerable<QualityView> All => Ready.Concat(Now.Own);

    /// <summary>The quality with this id, or the household's own choice when there is no such quality any more.</summary>
    public QualityView Of(string? id, TitleKind kind) => All.FirstOrDefault(q => q.Id == id) ?? All.FirstOrDefault(q => q.Id == (kind is TitleKind.Movie ? Now.Movies : Now.Series)) ?? Ready[1];

    public QualityChoices Choices(TitleKind kind) => new([.. All.Select(q => new QualityChoice(q.Id, q.Name, kind is TitleKind.Movie ? q.MovieText : q.EpisodeText))], Of(null, kind).Id, Now.Languages);

    public QualitySettings View() => new([.. All], Of(null, TitleKind.Movie).Id, Of(null, TitleKind.Series).Id, Now.Languages, Now.Original, Languages.All, Now.Chosen);

    public Task Change(QualityChange change, CancellationToken cancel) => Save(t =>
    {
        foreach (var id in new[] { change.Movies, change.Series }.OfType<string>())
            if (All.All(q => q.Id != id)) throw Problem.Missing("This quality is gone. Choose another one.");
        if (change.Languages is not null || change.Accept is not null || change.Drop is not null)
        {
            IEnumerable<string> chosen = change.Languages ?? t.Languages;
            if (change.Accept is { } one) chosen = chosen.Append(one);
            t.Languages = [.. chosen.Where(l => l != change.Drop && Languages.All.Contains(l)).Distinct()];
            if (t.Languages.Count == 0) throw new Problem("languages", "Choose at least one language.", "languages");
        }

        t.Movies = change.Movies ?? t.Movies;
        t.Series = change.Series ?? t.Series;
        t.Original = change.Original ?? t.Original;
        t.Chosen = true;
    }, cancel);

    public async Task<QualityView> Keep(string? id, QualityDraft draft, CancellationToken cancel)
    {
        var name = draft.Name?.Trim() ?? "";
        if (name.Length is 0 or > 40) throw new Problem("name", name.Length == 0 ? "Give it a name." : "Use a shorter name, 40 letters at most.", "name");
        if (id is not null && Ready.Any(q => q.Id == id)) throw new Problem("ready", "This one comes with movo and stays as it is. Make your own instead.");
        var sharp = (draft.Resolutions ?? []).Where(Sharpness.Contains).Distinct().ToList();
        if (sharp.Count == 0) throw new Problem("resolutions", "Choose at least one: 4K, 1080p, 720p or 480p.", "resolutions");
        Sizes(draft.MovieBest, draft.MovieMost, "movieMost");
        Sizes(draft.EpisodeBest, draft.EpisodeMost, "episodeMost");

        var said = string.Join(" or ", sharp.Select(Say.Sharp)) + (draft.WantsHdr ? ", HDR first" : "");
        var quality = new QualityView(id ?? Ids.New(), name, $"{said}, up to {Say.Number(draft.MovieMost)} GB a movie", $"{said}, up to {Say.Number(draft.EpisodeMost)} GB an episode", false, sharp, draft.WantsHdr, draft.MovieBest, draft.MovieMost, draft.EpisodeBest, draft.EpisodeMost);
        await Save(t =>
        {
            if (Ready.Concat(t.Own).Any(q => q.Id != id && q.Name.Equals(name, StringComparison.OrdinalIgnoreCase))) throw new Problem("name", "There is already one with this name.", "name");
            var at = t.Own.FindIndex(q => q.Id == quality.Id);
            if (id is not null && at < 0) throw Problem.Missing("This quality is gone.");
            if (at < 0) t.Own.Add(quality); else t.Own[at] = quality;
        }, cancel);
        return quality;

        static void Sizes(double best, double most, string field)
        {
            if (!(most is >= .1 and <= 500)) throw new Problem("size", "The limit has to be between 0.1 and 500 GB.", field);
            if (!(best > 0 && best <= most)) throw new Problem("size", "The size to aim for can't be over the limit.", field.Replace("Most", "Best"));
        }
    }

    public Task Remove(string id, CancellationToken cancel) => Save(t =>
    {
        if (id == t.Movies || id == t.Series) throw new Problem("in-use", $"It is chosen for {(id == t.Movies ? "movies" : "series")}. Choose another one there first.");
        if (t.Own.RemoveAll(q => q.Id == id) == 0) throw Problem.Missing("This quality is gone.");
    }, cancel);

    public void Forget() => taste = null;

    static TitleInfo Movie(int id, string name, int year, int minutes) => new($"m-{id}", TitleKind.Movie, name, name, year, [], [], "en", null, null, minutes, null);
    static TitleInfo Series(int id, string name, int year, int episodes, int minutes, string language = "en") => new($"s-{id}", TitleKind.Series, name, name, year, [], [new(1, episodes, null)], language, null, null, minutes, null);

    /// <summary>What a quality can be tried on, by the numbers The Movie Database gives them, so that their posters are there.</summary>
    static readonly TitleInfo[] Tried =
    [
        Movie(329865, "Arrival", 2016, 116), Movie(438631, "Dune", 2021, 155), Movie(666277, "Past Lives", 2023, 106), Movie(346648, "Paddington 2", 2017, 103),
        Series(95480, "Slow Horses", 2022, 6, 47), Series(126308, "Shōgun", 2024, 10, 60), Series(136315, "The Bear", 2022, 8, 30),
    ];

    static readonly (string Name, double Gb, int Seeds)[] Copies =
    [
        ("2160p.WEB-DL.HDR.x265-NORTH", 15.4, 84), ("1080p.BluRay.x265-HARBOR", 7.8, 212), ("1080p.WEB-DL.x264-LUMEN", 4.9, 340), ("2160p.Remux.HDR.HEVC-VAULT", 58, 31),
        ("720p.WEB-DL.x264-LUMEN", 2.1, 96), ("1080p.CAM.x264-QUICK", 2.4, 871), ("1080p.WEB-DL.GERMAN.x264-KINO", 5.2, 57),
    ];

    /// <summary>What movo would take, on made-up releases, judged the way real ones are.</summary>
    public QualityExample Example(string? id, TitleKind kind, string? titleId)
    {
        var titles = Tried.Where(t => t.Kind == kind).ToList();
        var title = titles.Find(t => t.Id == titleId) ?? titles[0];
        var wanted = new Wanted(title, [], [], id, []);
        // Another title has other sizes, and the same ones each time
        var turn = string.Join('-', Titles.Words(title.Name).ToLowerInvariant().Split(' ')).Aggregate(5381u, (n, c) => (n * 33) ^ c);
        var offers = Copies.Select((c, n) =>
        {
            var name = $"{string.Join('.', Titles.Words(title.Name).Split(' '))}.{(kind is TitleKind.Movie ? $"{title.Year}" : "S01")}.{c.Name}";
            var gb = c.Gb * (kind is TitleKind.Movie || n == 5 ? 1 : 1.7) * (.9 + (turn >> n) % 20 / 100.0);
            var usenet = (turn + n) % 2 == 0;
            return Judge.Of(new($"{n}", name, "", "", usenet ? Protocol.Usenet : Protocol.Torrent, (long)(gb * 1e9), usenet ? null : c.Seeds + (int)(turn % 40), null, ReleaseName.Read(name), false, 0, [], []), wanted, Of(id, kind), Now, 5);
        });
        return new(title.Name, [.. offers.OrderByDescending(o => o.Score)], title.Id, [.. titles.Select(t => new ExampleTitle(t.Id, t.Name))]);
    }

    async Task Save(Action<Taste> change, CancellationToken cancel)
    {
        await one.WaitAsync(cancel);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var settings = scope.ServiceProvider.GetRequiredService<Settings>();
            var next = await settings.Get<Taste>(cancel);
            change(next);
            await settings.Save(next, cancel);
            taste = next;
        }
        finally { one.Release(); }
    }
}

/// <summary>Says yes or no to a release, and why, in words anybody understands.</summary>
static class Judge
{
    /// <summary>How big one minute has to be at least, in MB. Below that it can't be what the name says.</summary>
    static double Least(int resolution) => resolution switch { >= 2160 => 20, >= 1080 => 5, >= 720 => 3, _ => 1 };

    /// <summary>The languages with a switch on the quality page. A title in any other may also come in the language it was made in.</summary>
    static readonly string[] Shown = ["English", "Hungarian", "German"];

    public static OfferView Of(OfferView offer, Wanted wanted, QualityView quality, Taste taste, int leastSeeds)
    {
        var (f, title) = (offer.Facts, wanted.Title);
        List<string> why = [], not = [];
        string? dull = null;
        var score = 0d;

        // What it is
        if (f.Source == "CAM") not.Add("Filmed in a cinema");
        if (f.Source == "Screener") not.Add("A preview copy, not the finished film");
        if (f.Resolution is not { } sharp) dull = "Nobody says how sharp it is";
        else if (!quality.Resolutions.Contains(sharp)) dull = $"{Say.Sharp(sharp)} isn't in \"{quality.Name}\"";
        else
        {
            var place = quality.Resolutions.ToList().IndexOf(sharp);
            score += place == 0 ? quality.WantsHdr ? 40 : 25 : Math.Max(5, 25 - 5 * place);
            why.Add(Say.Sharp(sharp));
        }

        if (f.Hdr || f.DolbyVision)
        {
            score += quality.WantsHdr ? 20 : 12;
            why.Add(f.DolbyVision ? f.Hdr ? "Dolby Vision and HDR" : "Dolby Vision" : "HDR");
        }

        switch (f.Source)
        {
            case "Remux": score += 10; why.Add("Untouched disc copy"); break;
            case "BluRay": score += 8; why.Add("From disc"); break;
            case "WEB-DL": score += 6; break;
            case "WEBRip": score += 3; break;
        }

        if (f.Codec is "x265" or "AV1") { score += 4; why.Add("Newer codec, smaller file"); }
        if (f.Proper) { score += 3; why.Add("A corrected version"); }

        // What is spoken
        var original = Languages.OfCode(title.OriginalLanguage);
        var spoken = Sound(f, original);
        var asked = wanted.Languages.Count > 0;
        var known = spoken.Where((asked ? wanted.Languages : taste.Languages).Contains).ToList();
        if (known.Count > 0)
        {
            score += 3 * Math.Min(2, known.Count - 1);
            if (asked) why.Add($"{Say.List(known)} sound");
        }
        else if (spoken.Count > 0 && !spoken.Any(taste.Languages.Contains))
        {
            // Somebody who turned off one of the languages on the page means it
            if (!taste.Original || original is null || Shown.Contains(original) || !spoken.Contains(original)) not.Add($"{Say.List(spoken)} only");
            else if (!asked) why.Add($"{original}, as it was made");
        }

        if (dull is not null) not.Add(dull);

        // What it holds
        var parts = title.Kind is TitleKind.Series ? Holds.Count(f, title) : 1;
        if (title.Kind is TitleKind.Series)
        {
            var (have, of, whole) = Holds.Of(f, wanted);
            if (have == 0) not.Add("Doesn't hold what is wanted");
            else if (have == of) score += parts > of ? 10 : 20;
            else { score += 20d * have / of; why.Add(whole); }
        }

        // How big it is
        if (offer.Size > 0)
        {
            var (best, most) = title.Kind is TitleKind.Movie ? (quality.MovieBest, quality.MovieMost) : (quality.EpisodeBest, quality.EpisodeMost);
            var each = offer.Size / 1e9 / parts;
            var minutes = title.Minutes is > 0 ? title.Minutes.Value : title.Kind is TitleKind.Movie ? 95 : 25;
            if (each > most) not.Add($"{Say.Size(offer.Size / 1e9)} is over the limit");
            else if (f.Resolution is { } r && each * 1000 / minutes < Least(r)) not.Add($"{Say.Size(each)} is too small to be real");
            score += Math.Max(0, 15 - Math.Abs(each - best) / best * 10);
        }

        // How soon it would be here
        if (offer.Protocol is Protocol.Torrent && offer.Seeds is { } seeds)
        {
            if (seeds < leastSeeds) not.Add(seeds == 0 ? "Nobody shares it" : "Almost nobody shares it");
            else if (seeds > 100) { score += 5; why.Add("Many people share it"); }
        }

        if (asked && spoken.Count > 0 && known.Count == 0) not.Add($"No {string.Join(" or ", wanted.Languages)} sound");

        return offer with { Fits = not.Count == 0, Score = not.Count == 0 ? Math.Max(1, (int)Math.Round(score)) : 0, Why = why, WhyNot = not };
    }

    /// <summary>How far one movie or one episode of it is from the size this quality aims for, in GB.</summary>
    public static double Off(OfferView offer, TitleInfo title, QualityView quality) => title.Kind is TitleKind.Movie ? Math.Abs(offer.Size / 1e9 - quality.MovieBest) : Math.Abs(offer.Size / 1e9 / Holds.Count(offer.Facts, title) - quality.EpisodeBest);

    /// <summary>A release that says nothing is in the language the title was made in.</summary>
    public static IReadOnlyList<string> Sound(ReleaseFacts f, string? original) => f.Languages.Count > 0 ? f.Languages : original is null ? [] : [original];

    /// <summary>Those that fit first, the best of them on top. The others stay in the order they came.</summary>
    public static IReadOnlyList<OfferView> Order(IEnumerable<OfferView> offers) => [.. offers.OrderByDescending(o => o.Fits).ThenByDescending(o => o.Score).ThenByDescending(o => o.Fits ? o.Seeds ?? 50 : 0)];
}

/// <summary>Which episodes of a series a release has, next to the ones that are wanted.</summary>
static class Holds
{
    static int Episodes(TitleInfo title, int season) => Math.Max(1, title.Seasons.FirstOrDefault(s => s.Number == season)?.Episodes ?? 10);

    public static int Count(ReleaseFacts f, TitleInfo title) => f.Aired is not null ? 1 : f.Episodes.Count > 0 ? f.Episodes.Count : Math.Max(1, f.Seasons.Sum(s => Episodes(title, s)));

    static HashSet<(int, int)> Set(TitleInfo title, IReadOnlyList<int> seasons, IEnumerable<(int, int)> episodes) =>
        [.. seasons.SelectMany(s => Enumerable.Range(1, Episodes(title, s)).Select(e => (s, e))), .. episodes];

    /// <summary>How many of the wanted episodes it has, and in words when that isn't all of them.</summary>
    public static (int Have, int Of, string Text) Of(ReleaseFacts f, Wanted wanted)
    {
        var title = wanted.Title;
        var want = wanted.Seasons.Count + wanted.Episodes.Count == 0 ? Set(title, [.. title.Seasons.Where(s => s.Number > 0).Select(s => s.Number)], []) : Set(title, wanted.Seasons, wanted.Episodes.Select(e => (e.Season, e.Number)));
        // A day can't be compared without the calendar, so a daily episode is the caller's to match
        if (f.Aired is not null && f.Episodes.Count == 0) return (1, 1, "");
        var has = f.Episodes.Count > 0 ? Set(title, [], f.Episodes.Select(e => (f.Seasons.Count > 0 ? f.Seasons[0] : 1, e))) : Set(title, f.Seasons, []);
        // More episodes than the catalogue knows of still count as that season
        var have = want.Count(has.Contains);
        return (have, want.Count, f.Episodes.Count > 0 ? $"{(f.Episodes.Count == 1 ? $"Only episode {f.Episodes[0]}" : $"Only episodes {f.Episodes[0]} to {f.Episodes[^1]}")} of season {(f.Seasons.Count > 0 ? f.Seasons[0] : 1)}" : f.Seasons.Count == 1 ? $"Only season {f.Seasons[0]}" : $"Only seasons {Say.List(f.Seasons.Select(s => $"{s}"))}");
    }
}

static class Say
{
    public static string Sharp(int resolution) => resolution == 2160 ? "4K" : $"{resolution}p";
    public static string Number(double n) => n.ToString(n < 10 ? "0.#" : "0");
    public static string Size(double gb) => gb < .095 ? $"{Math.Max(1, Math.Round(gb * 1000)):0} MB" : $"{gb.ToString(gb < 10 ? "0.0" : "0")} GB";
    public static string Seconds(TimeSpan t) => t.TotalSeconds < .1 ? "less than 0.1 s" : $"{t.TotalSeconds:0.0} s";
    public static string Many(int n, string one) => $"{n:N0} {one}{(n == 1 ? "" : "s")}";

    public static string List(IEnumerable<string> items)
    {
        var all = items.ToList();
        return all.Count < 2 ? string.Concat(all) : $"{string.Join(", ", all[..^1])} and {all[^1]}";
    }
}
