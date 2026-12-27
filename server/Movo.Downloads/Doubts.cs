using System.Globalization;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>Decides whether movo is sure enough about a finished download to file it, and says what fits and what doesn't.</summary>
public sealed class Doubts(ICatalogue catalogue, ILibrary library, IReleases releases, IRequests requests, Asked asked, Settings settings, TimeProvider clock)
{
    /// <summary>Codes where there is nothing movo could put in the library.</summary>
    public static bool Empty(string code) => code is "program" or "archive" or "broken" or "empty";

    static ClueView Fits(string text) => new(true, text);
    static ClueView Odd(string text) => new(false, text);

    public async Task<Doubt?> About(Job job, IReadOnlyList<LibraryFolder> folders, CancellationToken cancel)
    {
        var rules = await settings.Get<TagRules>(cancel);
        var (title, films) = (job.Title, job.Files.Where(f => f.Kind is InsideKind.Video).ToArray());

        if (films.Length == 0) return Nothing(job);
        if (films.FirstOrDefault(f => f.Cut) is { } cut) return new("broken", $"\"{cut.FileName}\" ends too early, so a part of it is missing.", false, [Odd($"\"{cut.FileName}\" isn't whole")]);

        if (job.From is not null)
        {
            var too = $"{Asked.Are(title, [.. films.SelectMany(f => f.Episodes)])} in there too";
            return new("more", $"{too}.", false, [Odd($"{too}, and nobody asked for {(too.Contains(" are ") ? "them" : "it")}"), Fits("What was asked for is in the library")]);
        }

        var found = title.Kind is TitleKind.Movie ? await Film(job, films, cancel) : await Episodes(job, films, cancel);
        // Even somebody who never wants to be asked didn't ask for something else
        if (rules.Ask is CheckWhen.Never) return found.Doubt is { Code: "other" } other ? other : null;
        if (job.RequestId.Length == 0 && job.App is not null) return new("hand", $"Somebody added it in {Apps.NameOf(job.App.Value)}, not in movo.", found.Doubt is null, [Odd($"Somebody added it in {Apps.NameOf(job.App.Value)}, not in movo"), .. found.Doubt?.Clues ?? found.Clues]);
        if (found.Doubt is { Sure: false } unsure) return unsure;
        if (await Sound(job, films, cancel) is { } sound) return sound with { Clues = [.. sound.Clues, .. found.Clues] };
        if (found.Doubt is { } extra) return extra;

        var two = Where.Wanting(folders, title.Kind, job.Tags);
        if (two.Count > 1 && !rules.UpperWins && job.FolderId is null)
        {
            var (a, b) = (Tags.Says(two[0].Tag!, title.Kind), Tags.Says(two[1].Tag!, title.Kind));
            b = char.ToLowerInvariant(b[0]) + b[1..];
            return new("rules", $"{a} and {b} both have a folder.", true, [Odd($"Two rules want it: {a} and {b}"), .. found.Clues]);
        }

        return rules.Ask is CheckWhen.Always ? new("always", "You want to see every download first.", true, found.Clues) : null;
    }

    static Doubt Nothing(Job job)
    {
        var (program, archive) = (job.Files.FirstOrDefault(f => f.Kind is InsideKind.Program), job.Files.FirstOrDefault(f => f.Kind is InsideKind.Archive));
        if (program is not null) return new("program", $"\"{program.FileName}\" is a program, not a film. movo never opens it.", false, [Odd($"\"{program.FileName}\" is a program"), Odd("There is no film inside")]);
        if (archive is not null) return new("archive", $"The film is still packed in \"{archive.FileName}\", and movo can't unpack it.", false, [Odd($"\"{archive.FileName}\" has to be unpacked first"), Odd("There is no film movo can file")]);
        return new("empty", "There is no film inside.", false, [Odd(job.Files.Count == 0 ? "The download is empty" : $"None of the {job.Files.Count} files is a film")]);
    }

    /// <summary>What a name says, when it says enough: a year or a sign of quality next to words. "a8f7e2.mkv" says nothing.</summary>
    (string Title, int? Year)? Says(string name) => releases.Read(name) is { Title: { Length: > 1 } t } f && (f.Year ?? f.Resolution ?? (f.Source is not null || f.Codec is not null || f.Aired is not null || f.Seasons.Count + f.Episodes.Count > 0 ? 1 : null)) is not null ? (t, f.Year) : null;

    /// <summary>Null when a name can be this title, or what is odd about it. The catalogue knows more ways to write a title than movo keeps.</summary>
    async Task<string?> WrongName(string name, TitleInfo title, CancellationToken cancel)
    {
        // "two-pastlives-1080p.mkv" is a group's own short name, and the release says the rest
        if (Says(name) is not var (called, year) || year is null && called.Contains('-') && !called.Contains(' ')) return null;
        if (!Names.Fits(called, title))
        {
            var guesses = await Guess(called, year, title.Kind, cancel);
            if (guesses.FirstOrDefault() is not { Sure: >= .85 } best || best.Title.Id != title.Id) return $"The file is called \"{called}\"";
        }

        return title.Kind is TitleKind.Movie && year is { } y && title.Year is { } real && Math.Abs(y - real) > 1 ? $"The year doesn't fit: the file says {y}, the film is from {real}" : null;
    }

    async Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel)
    {
        // Without the catalogue movo asks somebody, which is right as well
        try { return await catalogue.Guess(name, year, kind, cancel); }
        catch (Exception e) when (e is Problem or HttpRequestException) { return []; }
    }

    async Task<(Doubt? Doubt, IReadOnlyList<ClueView> Clues)> Film(Job job, Inside[] films, CancellationToken cancel)
    {
        var title = job.Title;
        if (films.Length > 1 && !Contents.AreParts(films))
        {
            var fit = new List<Inside>();
            foreach (var f in films) if (await WrongName(Path.GetFileNameWithoutExtension(f.Path), title, cancel) is null && Says(Path.GetFileNameWithoutExtension(f.Path)) is not null) fit.Add(f);
            var all = films.Select(f => releases.Read(Path.GetFileNameWithoutExtension(f.Path)).Title ?? f.FileName).Distinct().ToArray();
            string[] names = all.Length > 3 ? [.. all.Take(2), $"{all.Length - 2} more"] : all;
            return (new("two", films.Length == 2 ? "There are two films inside." : $"There are {films.Length} films inside.", false,
                [Odd($"{(films.Length == 2 ? "Two" : films.Length.ToString(CultureInfo.InvariantCulture))} films are inside: {List(names)}"), fit.Count == 1 ? Fits("One of them has the right name and year") : Odd("movo can't tell which one is right, so it chose the largest")]), []);
        }

        if (title.Id.Length == 0) return (null, [Odd("movo can't tell which title it is")]);

        var minutes = films.All(f => f.Minutes is not null) ? films.Sum(f => f.Minutes!.Value) : (double?)null;
        var length = minutes is not null && title.Minutes is > 0 ? (double)minutes / title.Minutes.Value : 1;
        List<ClueView> clues = [];
        var odd = await WrongName(Path.GetFileNameWithoutExtension(films[0].Path), title, cancel) ?? (job.App is null ? null : await WrongName(job.Name, title, cancel));
        // A longer cut is common, half a film isn't
        var (timed, bad) = (minutes is not null && title.Minutes is > 0, length is < .75 or > 1.5);
        // Nobody asked for this one, so movo says which title it took it for
        if (odd is null && job.RequestId.Length == 0) clues.Add(Fits(title.Year is null ? $"The name fits {title.Name}" : $"Name and year fit {title.Name}, {title.Year}"));
        else if (odd is null) clues.Add(Fits((title.Year is not null, timed && !bad) switch { (true, true) => "Name, year and length fit", (true, false) => "Name and year fit", (false, true) => "Name and length fit", _ => $"The name fits: {title.Name}" }));
        else
        {
            clues.Add(Odd(odd));
            if (title.Year is { } y && films.Select(f => releases.Read(Path.GetFileNameWithoutExtension(f.Path)).Year).Append(releases.Read(job.Name).Year).OfType<int>().ToArray() is { Length: > 0 } said && said.All(n => n == y)) clues.Add(Fits($"The year fits: {y}"));
            if (timed && !bad) clues.Add(Fits($"The length fits: {Time(minutes!.Value)}"));
        }

        if (timed && bad) clues.Add(Odd($"It runs {Time(minutes!.Value)}, and the film {Time(title.Minutes!.Value)}"));
        if (odd is not null) return (new("name", $"{odd}.", false, clues), clues);
        return bad ? (new("length", $"It runs {Time(minutes!.Value)}, but the film is {Time(title.Minutes!.Value)} long.", false, clues), clues) : (null, clues);
    }

    static string Time(double minutes) => (int)Math.Round(minutes) is var m && m >= 60 ? $"{m / 60} h {m % 60} min" : m == 0 ? "less than a minute" : $"{m} min";

    async Task<(Doubt? Doubt, IReadOnlyList<ClueView> Clues)> Episodes(Job job, Inside[] films, CancellationToken cancel)
    {
        var title = job.Title;
        var odd = await WrongName(Path.GetFileNameWithoutExtension(films[0].Path), title, cancel) ?? (job.App is null ? null : await WrongName(job.Name, title, cancel));
        var inside = films.SelectMany(f => f.Episodes).ToHashSet();
        if (inside.Count == 0) return (new("name", "The names inside don't say which episodes these are.", false, [Odd("No file has the number of an episode"), .. odd is null ? [] : new[] { Odd(odd) }]), []);

        List<ClueView> clues = [odd is null ? Fits($"The name fits: {title.Name}") : Odd(odd)];
        if (odd is not null) return (new("name", $"{odd}.", false, clues), clues);

        var agreed = await asked.Of(job, cancel);
        var more = inside.Where(e => !films.Any(f => f.Episodes.Contains(e) && f.Episodes.Any(agreed))).ToArray();
        if (more.Length == inside.Count)
        {
            var not = job.Seasons.Count > 0 ? job.Seasons is [var s] ? $"Season {s} isn't inside" : $"Seasons {string.Join(", ", job.Seasons.SkipLast(1))} and {job.Seasons[^1]} aren't inside" : Asked.Are(title, job.Episodes, "isn't", "aren't") + " inside";
            return (new("other", $"{not}.", false, [Odd(not), Odd($"{Asked.Are(title, more)} in there instead"), .. clues]), clues);
        }

        if (more.Length > 0) clues.Add(Odd($"{Asked.Are(title, more)} in there too. movo asks about that afterwards"));
        films = [.. films.Where(f => f.Episodes.Count == 0 || f.Episodes.Any(agreed))];
        inside = films.SelectMany(f => f.Episodes).ToHashSet();

        // Twice the same episode is two copies of it, and movo would have to choose
        if (films.SelectMany(f => f.Episodes).GroupBy(e => e).FirstOrDefault(g => g.Count() > 1)?.Key is { } twice) return (new("two", $"{Names.Code([twice])} is inside twice.", false, [Odd($"{Names.Code([twice])} is inside twice"), .. clues]), clues);

        var missing = await Missing(job, inside, cancel);
        var count = inside.Count;
        if (missing.Count > 0)
        {
            var why = $"{Which(missing)} {(missing.Count == 1 ? "isn't" : "aren't")} inside";
            return (new("missing", $"{why}.", false, [Odd(why), Fits($"The other {count} fit{(count == 1 ? "s" : "")}. movo keeps looking for {(missing.Count == 1 ? "the missing one" : "the missing ones")}"), .. clues.Skip(1)]), clues);
        }

        // With all of them there the name goes without saying, unless nobody asked for it
        if (job.RequestId.Length > 0) clues.RemoveAt(0);
        clues.Add(Fits(count == 1 ? $"{Names.Code([.. inside])} is there" : $"All {count} episodes are there"));
        var extra = job.Files.Where(f => f.Kind is InsideKind.Extra).ToArray();
        return extra.Length == 0 ? (null, clues) : (new("extra", extra.Length == 1 ? "One file inside isn't an episode." : $"{extra.Length} files inside aren't episodes.", true, [Odd(extra.Length == 1 ? $"One file isn't an episode: \"{Called(extra[0], title)}\"" : $"{extra.Length} files aren't episodes"), .. clues]), clues);
    }

    /// <summary>"Making of Shogun" in place of Making.of.Shogun.1080p.mkv, unless that leaves only the title, or nothing.</summary>
    string Called(Inside file, TitleInfo title) => releases.Read(Path.GetFileNameWithoutExtension(file.Path)).Title is { Length: > 1 } name && !Names.Fits(name, title) ? name : file.FileName;

    /// <summary>Which episodes were asked for, have aired, aren't in the library, and aren't inside.</summary>
    async Task<IReadOnlyList<EpisodeRef>> Missing(Job job, HashSet<EpisodeRef> inside, CancellationToken cancel)
    {
        var today = DateOnly.FromDateTime(clock.GetUtcNow().UtcDateTime);
        var have = (await library.Of(job.Title.Id, cancel))?.Files.SelectMany(f => f.Episodes).ToHashSet() ?? [];
        List<EpisodeRef> wanted = [.. job.Episodes];
        foreach (var season in job.Seasons.Count > 0 || job.Episodes.Count > 0 ? job.Seasons : [.. inside.Select(e => e.Season).Distinct()])
        {
            IReadOnlyList<EpisodeInfo> all;
            try { all = await catalogue.Episodes(job.Title.Id, season, cancel); }
            catch (Exception e) when (e is Problem or HttpRequestException) { all = []; }
            wanted.AddRange(all.Where(e => e.Airs is { } day && day <= today).Select(e => new EpisodeRef(e.Season, e.Number)));
        }

        return [.. wanted.Distinct().Where(e => !inside.Contains(e) && !have.Contains(e)).OrderBy(e => e.Season).ThenBy(e => e.Number)];
    }

    public static string Which(IReadOnlyList<EpisodeRef> missing) => missing switch
    {
        [var one] => $"Episode {one.Number} of season {one.Season}",
        _ when missing.All(e => e.Season == missing[0].Season) && missing.Count < 6 => $"Episodes {string.Join(", ", missing.SkipLast(1).Select(e => e.Number))} and {missing[^1].Number} of season {missing[0].Season}",
        _ => $"{missing.Count} episodes",
    };

    /// <summary>Compares the languages somebody speaks in the file with those the request, or the household, accepts.</summary>
    async Task<Doubt?> Sound(Job job, Inside[] films, CancellationToken cancel)
    {
        var request = (await requests.Open([job.Title.Id], cancel)).GetValueOrDefault(job.Title.Id);
        var accepts = request is { Languages.Count: > 0 } ? request.Languages : (await releases.Choices(job.Title.Kind, cancel)).Languages;
        foreach (var film in films)
        {
            // Without the tracks, only the name can say it. When it doesn't either, movo doesn't guess
            var (heard, sure) = film.Sound.Count > 0 ? (film.Sound, true) : (film.Facts.Languages, false);
            if (heard.Count == 0 || accepts.Count == 0) continue;
            var promised = releases.Read(job.Name).Languages.Where(accepts.Contains).ToArray();
            if (!heard.Any(accepts.Contains))
            {
                var native = Languages.OfCode(job.Title.OriginalLanguage) is { } own && heard.Contains(own) ? own : null;
                return new("lang", sure ? $"The sound is only in {List(heard)}." : $"The name says it is in {List(heard)}.", false, [Odd($"The sound is only in {List(heard)}. You accept {List(accepts)}"), .. native is null ? [] : new[] { Fits($"This is how it was made: the original is in {native}") }]);
            }

            if (sure && promised.Length > 0 && !promised.Any(heard.Contains)) return new("lang", $"The name says {List(promised)}, but the sound is only in {List(heard)}.", false, [Odd($"The name says {List(promised)}, and the sound is only in {List(heard)}")]);
        }

        return null;
    }

    static string List(IReadOnlyList<string> names) => names.Count < 2 ? string.Concat(names) : $"{string.Join(", ", names.SkipLast(1))} and {names[^1]}";
}
