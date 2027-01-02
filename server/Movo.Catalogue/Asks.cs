using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>Folders movo was told to leave out. It asks about nothing in there, and about nothing that comes later either. Path starts below the library folder, so it stays right when that one moves.</summary>
public sealed class LeftOut
{
    public List<LeftFolder> Folders { get; set; } = [];

    /// <summary>What lies in there and has no title yet goes out. What somebody already answered stays.</summary>
    public static async Task Apply(Db db, Folder folder, CancellationToken cancel)
    {
        foreach (var left in (await new Settings(db).Get<LeftOut>(cancel)).Folders.Where(l => l.FolderId == folder.Id))
            await Below(db, folder.Id, Path.Combine(folder.Path, left.Path)).Where(r => (r.State == FileState.New || r.State == FileState.Unsure) && !db.Set<FileSet>().Any(s => s.Id == r.SetId && s.Said)).ExecuteUpdateAsync(u => u.SetProperty(r => r.State, FileState.Out), cancel);
    }

    /// <summary>
    /// Everything in a folder. As a range, so the index of the paths finds it among a hundred thousand files. A plain == on FolderId would lead SQLite to the other index, which gives it every
    /// file of the library folder. An id always has the same length, so this says the same.
    /// </summary>
    public static IQueryable<HeldRow> Below(Db db, string folderId, string path)
    {
        var (from, to) = ($"{path}{Path.DirectorySeparatorChar}", $"{path}{(char)(Path.DirectorySeparatorChar + 1)}");
        return db.Set<HeldRow>().Where(r => folderId.Contains(r.FolderId) && string.Compare(r.Path, from) >= 0 && string.Compare(r.Path, to) < 0);
    }
}

public sealed record LeftFolder(string Id, string FolderId, string Path);

/// <summary>
/// What movo asks when it isn't sure what a file is, one question for files that belong together, with everything that helps to decide. A press answers one or many of them, and can be taken
/// back as a whole. Nothing here ever touches a file.
/// </summary>
public sealed partial class Asks(IDbContextFactory<Db> dbs, IServiceScopeFactory scopes, Titles titles, Tmdb tmdb, Pages pages, Scan scan, Library library, IEnumerable<ILengths> lengths, Live live)
{
    /// <summary>So many can be answered with one press, because somebody has to be able to look through them first.</summary>
    const int Most = 200;
    /// <summary>A disk that is asleep, or TMDB on a bad day, holds up no question. What they say comes with the next look.</summary>
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(1.5);

    // ---------- The questions ----------

    sealed record Light(string SetId, string FolderId, string Path, long Size);
    sealed record Heap(IReadOnlyList<string> Sets, IReadOnlyList<Light> Files, FileSet? About, Folder Folder, int Rank, string? Together = null)
    {
        public string First => Files[0].Path;
    }
    /// <summary>Taken are the folders that hold something of the library, all the way up, and Straight the ones it lies in itself.</summary>
    sealed record State(List<Heap> All, HashSet<string> Taken, HashSet<string> Straight, Dictionary<string, Known> Known);

    /// <summary>The next questions. Without are the sets somebody skipped, Apart what to ask about one by one.</summary>
    public async Task<AsksView> Next(int take, string? first, IReadOnlyCollection<string> without, IReadOnlyCollection<string> apart, Caller who, CancellationToken cancel)
    {
        var state = await Load(apart, cancel);
        var left = without.Count == 0 ? state.All : [.. state.All.Where(h => !without.Contains(h.Sets[0]))];
        if (first is not null && left.FindIndex(h => h.Sets.Contains(first)) is > 0 and var at) { var one = left[at]; left = [one, .. left.Where(h => h != one)]; }
        return new(left.Count, left.Sum(h => h.Files.Count), await Views(left.Take(Math.Clamp(take, 1, 30)), state, who, cancel));
    }

    /// <summary>The ones a person would say yes to without thinking: the name is the same, and so is the length, the year, or the count of a series.</summary>
    public async Task<IReadOnlyList<AskView>> Clear(IReadOnlyCollection<string> without, Caller who, CancellationToken cancel)
    {
        var state = await Load([], cancel);
        return [.. (await Views(state.All.Where(h => h.Rank == 0 && !without.Contains(h.Sets[0])).Take(Most), state, who, cancel, brief: true)).Where(q => q.Lead is not null && (q.Kind is TitleKind.Series ? q.Season is not null
            : q.Minutes is { } m && q.Runs is { } r ? SameLength(m, r) : q.Year is { } y && q.Guesses.First(g => g.Id == q.Lead).Year == y && q.Size >= Scan.Small * q.Files))];
    }

    /// <summary>The files of a title that is in the library, to say that they are something else.</summary>
    public async Task<IReadOnlyList<AskView>> Of(string titleId, Caller who, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var files = await db.Set<HeldRow>().AsNoTracking().Where(r => r.TitleId == titleId && r.State == FileState.Held).OrderBy(r => r.Path).Select(r => new Light(r.SetId, r.FolderId, r.Path, r.Size)).ToListAsync(cancel);
        var folders = await db.Set<Folder>().AsNoTracking().ToDictionaryAsync(f => f.Id, cancel);
        var heaps = files.GroupBy(f => f.SetId).Where(g => folders.ContainsKey(g.First().FolderId)).Select(g => new Heap([g.Key], [.. g], null, folders[g.First().FolderId], 3)).ToList();
        await using var scope = scopes.CreateAsyncScope();
        var ours = scope.ServiceProvider.GetService<IDownloads>() is { } downloads && heaps.Count == 1 && (await downloads.Ours([.. files.Select(f => f.Path)], cancel)).Count == files.Count;
        var card = await pages.Cards((await titles.Known([titleId], cancel)).Values, who, cancel);
        return [.. (await Views(heaps, new(heaps, [], [], []), who, cancel)).Select(q => q with { Was = titleId, Guesses = card, Ours = ours, Why = ours ? $"Choose the right title. movo then puts the {(q.Files > 1 ? "files" : "file")} in its folder, under its name." : $"Choose the right title. The {(q.Files > 1 ? "files stay where they are and keep their names" : "file stays where it is and keeps its name")}." })];
    }

    async Task<State> Load(IReadOnlyCollection<string> apart, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var files = await db.Set<HeldRow>().AsNoTracking().Where(r => r.State == FileState.Unsure).Select(r => new Light(r.SetId, r.FolderId, r.Path, r.Size)).ToListAsync(cancel);
        if (files.Count == 0) return new([], [], [], []);
        var folders = await db.Set<Folder>().AsNoTracking().ToDictionaryAsync(f => f.Id, cancel);
        var sets = await db.Set<FileSet>().AsNoTracking().Where(s => db.Set<HeldRow>().Any(r => r.SetId == s.Id && r.State == FileState.Unsure)).ToDictionaryAsync(s => s.Id, cancel);
        var known = await titles.Known([.. sets.Values.SelectMany(s => s.Guesses).Distinct()], cancel);
        var (taken, straight) = (new HashSet<string>(StringComparer.Ordinal), new HashSet<string>(StringComparer.Ordinal));
        foreach (var path in await db.Set<HeldRow>().Where(r => r.State == FileState.Held).Select(r => r.Path).ToListAsync(cancel))
        {
            straight.Add(Path.GetDirectoryName(path)!);
            for (var at = Path.GetDirectoryName(path); at is not null && taken.Add(at);) at = Path.GetDirectoryName(at);
        }

        var alone = apart.ToHashSet(StringComparer.Ordinal);
        var all = files.Where(f => folders.ContainsKey(f.FolderId)).GroupBy(f => f.SetId).Select(g => (Set: sets.GetValueOrDefault(g.Key), Files: g.OrderBy(f => f.Path, StringComparer.OrdinalIgnoreCase).ToList()))
            .GroupBy(s => Key(s.Files[0], s.Set)).SelectMany(g => alone.Count > 0 && alone.Contains(Short(g.Key)) ? g.GroupBy(s => s.Files[0].SetId) : [g]).Select(g =>
            {
                var together = g.OrderBy(s => s.Files[0].Path, StringComparer.OrdinalIgnoreCase).ToList();
                var (about, first) = (together.Select(s => s.Set).FirstOrDefault(s => s is not null), together[0].Files[0]);
                return new Heap([.. together.Select(s => s.Files[0].SetId)], [.. together.SelectMany(s => s.Files)], about, folders[first.FolderId], Rank(first, about), together.Count > 1 ? Short(g.Key) : null);
            }).OrderBy(h => h.Rank).ThenBy(h => h.First, StringComparer.OrdinalIgnoreCase).ToList();
        return new(all, taken, straight, known);

        static string Short(string key) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key)))[..16];

        string Key(Light first, FileSet? set) => set?.Guesses.Count > 0 ? $"{first.FolderId}|{Titles.Fold(set.Read)}|{YearIn(first.Path)}|{string.Join(',', set.Guesses)}"
            : Pile(folders[first.FolderId], first.Path, taken, straight) is { } heap ? $"{first.FolderId}|{heap}" : $"{Path.GetDirectoryName(first.Path)}|{Titles.Fold(set?.Read ?? first.Path)}";

        // One good guess with the very same name comes first, then one good guess, then several, then none
        int Rank(Light first, FileSet? set)
        {
            var guesses = Guesses(set, known);
            if (guesses.Count == 0) return 3;
            var year = YearIn(first.Path);
            if (Lead(set!.Read, year, guesses) is not { } lead) return 2;
            return Titles.Alike(set.Read, lead.Name) >= .95 && (year is null || lead.Year is null || year == lead.Year) ? 0 : 1;
        }
    }

    static List<Known> Guesses(FileSet? set, Dictionary<string, Known> known) => [.. (set?.Guesses ?? []).Select(known.GetValueOrDefault).OfType<Known>()];

    /// <summary>The one guess that leads: the only one, or the only one with this name, and this year when the file gives one.</summary>
    static Known? Lead(string read, int? year, IReadOnlyList<Known> guesses)
    {
        if (guesses is [var only]) return only;
        var same = guesses.Where(g => Titles.Alike(read, g.Name) >= .95 && (year is null || g.Year is { } y && Math.Abs(y - year.Value) <= 1)).ToList();
        if (same.Count > 1 && year is not null) same = [.. same.Where(g => g.Year == year)];
        return same is [var one] ? one : null;
    }

    /// <summary>The topmost folder that holds nothing of the library, or null. The library folder itself never counts.</summary>
    static string? Whole(Folder folder, string path, HashSet<string> taken)
    {
        var at = folder.Path;
        foreach (var name in Sets.Folders(folder, path))
            if (!taken.Contains(at = Path.Combine(at, name))) return at;
        return null;
    }

    /// <summary>The folder whose files are one question when movo knows none of their names: a whole one, or the one they lie in as long as nothing next to them is known.</summary>
    static string? Pile(Folder folder, string path, HashSet<string> taken, HashSet<string> straight) =>
        Whole(folder, path, taken) ?? (Path.GetDirectoryName(Disc.Shown(path)) is { } own && !own.Equals(folder.Path, StringComparison.Ordinal) && !straight.Contains(own) ? own : null);

    // ---------- What helps to decide ----------

    /// <summary>Brief leaves out what lies around the files, for a list of many.</summary>
    async Task<IReadOnlyList<AskView>> Views(IEnumerable<Heap> some, State state, Caller who, CancellationToken cancel, bool brief = false)
    {
        var heaps = some.ToList();
        if (heaps.Count == 0) return [];
        var cards = (await pages.Cards(heaps.SelectMany(h => Guesses(h.About, state.Known)), who, cancel)).ToDictionary(c => c.Id);
        await using var scope = scopes.CreateAsyncScope();
        var facts = scope.ServiceProvider.GetRequiredService<IReleases>().Read;
        using var few = new SemaphoreSlim(8);
        var clues = await Each(heaps, h => Look(h, state, facts, brief, cancel));
        var had = (await tmdb.Lengths([.. clues.SelectMany(c => c.Compare).Select(g => g.Id).Distinct()], cancel)).ToDictionary(f => f.Key, f => Titles.Minutes(f.Value));
        var inside = brief ? [] : await Inside([.. heaps.Select(h => h.Files[0].Path)], cancel);
        return await Each(clues, c => View(c, state, cards, facts, had, inside, brief, cancel));

        Task<B[]> Each<A, B>(IEnumerable<A> all, Func<A, Task<B>> one) => Task.WhenAll(all.Select(async a =>
        {
            await few.WaitAsync(cancel);
            try { return await one(a); }
            finally { few.Release(); }
        }));
    }

    /// <summary>What the names and the file itself say. Compare are the titles whose length helps to decide.</summary>
    sealed record Clue(Heap Heap, IReadOnlyList<Known> Guesses, string Read, int? Year, int? Season, Known? Lead, int? Minutes, IReadOnlyList<Known> Compare);

    async Task<Clue> Look(Heap h, State state, Func<string, ReleaseFacts> facts, bool brief, CancellationToken cancel)
    {
        var (first, folder) = (h.Files[0], h.Folder);
        var guesses = Guesses(h.About, state.Known);
        var names = scan.Candidates(folder, [new() { FolderId = folder.Id, Path = first.Path, SetId = first.SetId, Facts = Sets.Nothing }], facts);
        var year = names.Select(n => n.Year).FirstOrDefault(y => y is not null);
        var read = guesses.Count == 0 && h.Files.Count > 1 && Pile(folder, first.Path, state.Taken, state.Straight) is { } heap ? Path.GetFileName(heap) : h.About?.Read is { Length: > 0 } said ? said : names.FirstOrDefault()?.Name ?? Disc.Stem(first.Path);
        var season = folder.Kind is TitleKind.Series ? Names.Episodes(Disc.Stem(first.Path), Sets.Folders(folder, first.Path), facts)?.Season : null;
        var lead = Lead(read, year, guesses);
        // A series has as many lengths as episodes, and two files of one film are its halves or two copies
        var alone = folder.Kind is TitleKind.Movie && h.Files.Count == 1;
        var minutes = alone ? await Length(first, cancel) : null;
        return new(h, guesses, read, year, season, lead, minutes, !alone || minutes is null && (lead is null || brief) ? [] : lead is null ? guesses : [lead]);
    }

    /// <summary>The picture of these files, as far as movo looked into them.</summary>
    async Task<Dictionary<string, int?>> Inside(string[] paths, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return (await db.Set<HeldRow>().AsNoTracking().Where(r => EF.Parameter(paths).Contains(r.Path)).Select(r => new { r.Path, r.Facts }).ToListAsync(cancel)).ToDictionary(r => r.Path, r => r.Facts.Resolution);
    }

    /// <param name="had">How long the titles run, as far as movo has them.</param>
    async Task<AskView> View(Clue clue, State state, Dictionary<string, TitleCard> cards, Func<string, ReleaseFacts> facts, Dictionary<string, int?> had, Dictionary<string, int?> inside, bool brief, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var (h, guesses, read, year, season, lead, minutes, compare) = clue;
        var (first, folder, count, film) = (h.Files[0], h.Folder, h.Files.Count, h.Folder.Kind is TitleKind.Movie);
        var runs = await Task.WhenAll(compare.Select(async g => (g.Id, Minutes: had.GetValueOrDefault(g.Id) ?? await Runs(g.Id, cancel))));
        var fit = minutes is { } own ? runs.Where(r => r.Minutes is { } m && SameLength(own, m)).ToList() : [];
        var lasts = lead is null ? null : runs.FirstOrDefault(r => r.Id == lead.Id).Minutes;

        var root = Path.GetFileName(folder.Path) is { Length: > 0 } name ? name : folder.Path;
        var dir = Path.GetDirectoryName(Disc.Shown(first.Path))!;
        var (near, more) = brief ? ([], 0) : await Near(db, folder, dir, h, cancel);
        var whole = brief ? null : Whole(folder, first.Path, state.Taken) is { } w && !w.Equals(folder.Path, StringComparison.Ordinal)
            ? new AskFolder(w, Path.GetFileName(w), await LeftOut.Below(db, folder.Id, w).CountAsync(r => r.State == FileState.New || r.State == FileState.Unsure, cancel)) : null;
        return new(first.SetId, h.Sets, folder.Kind, read, year, season, string.Join('/', Path.GetRelativePath(folder.Path, Disc.Shown(first.Path)).Split(Path.DirectorySeparatorChar).Prepend(root)), count, h.Files.Sum(f => f.Size),
            Scan.Facts(first.Path, facts).Resolution ?? inside.GetValueOrDefault(first.Path), [.. guesses.Where(g => cards.ContainsKey(g.Id)).OrderByDescending(g => g.Id == lead?.Id).Select(g => cards[g.Id])], lead?.Id, lead is null && fit.Count == 1 ? fit[0].Id : null, Why())
        {
            Together = h.Together, Minutes = minutes, Runs = lasts, Folder = dir, Near = near, NearMore = more, Leave = whole,
            Inside = [.. h.Files.Take(100).Select(f => new AskFile(Path.GetFileName(Disc.Shown(f.Path)), f.Size))],
        };

        string Why()
        {
            var many = count > 1;
            var none = many ? "and the files give no year" : "and the file gives no year";
            if (guesses.Count == 0) return many ? $"{count} files in {read}, and movo knows none of their names." : $"movo knows nothing called \"{read}\".";
            if (lead is null)
            {
                var same = guesses.Where(g => Titles.Alike(read, g.Name) >= .95).ToList();
                return (same.Count > 1 ? $"There are {Number(same.Count)} {(film ? "films" : "series")} with this name" : "More than one title comes close") + (year is null ? $", {none}." : ".");
            }

            if (minutes is { } m && lasts is { } l && !SameLength(m, l)) return $"It runs {Hours(m)}, and the film {Hours(l)}.";
            if (film && minutes is null && h.Files.Max(f => f.Size) < Scan.Small) return $"It's only {Math.Max(1, h.Files.Max(f => f.Size) / 1_000_000)} MB, which is little for a film.";
            if (year is { } y && lead.Year is { } z && y != z) return $"The file says {y}, and this one is from {z}.";
            if (Titles.Alike(read, lead.Name) < .95) return many ? $"The files are called \"{read}\"." : $"The file is called \"{read}\".";
            return year is null ? many ? "The files give no year." : "The file gives no year." : "movo wants to be sure before it adds it.";
        }
    }

    static string Number(int n) => n switch { 2 => "two", 3 => "three", 4 => "four", 5 => "five", _ => $"{n}" };
    static string Hours(int m) => m < 60 ? $"{m} min" : m % 60 == 0 ? $"{m / 60} h" : $"{m / 60} h {m % 60} min";
    /// <summary>Films on a European disc run a little faster, and every file counts its credits a little differently.</summary>
    static bool SameLength(int a, int b) => Math.Abs(a - b) <= Math.Max(3, b / 20);

    static async Task<(IReadOnlyList<string> Near, int More)> Near(Db db, Folder folder, string dir, Heap h, CancellationToken cancel)
    {
        var (own, from) = (h.Files.Select(f => f.Path).ToHashSet(StringComparer.Ordinal), dir.Length + 1);
        // Straight in this folder, not deeper
        var next = LeftOut.Below(db, folder.Id, dir).Where(r => !r.Path.Substring(from).Contains(Path.DirectorySeparatorChar) && r.State != FileState.Out);
        var some = await next.OrderBy(r => r.State == FileState.Held).ThenBy(r => r.Path).Select(r => new { r.Path, Name = db.Set<HeldTitle>().Where(t => t.TitleId == r.TitleId).Select(t => t.Name).FirstOrDefault(), Year = db.Set<Known>().Where(k => k.Id == r.TitleId).Select(k => k.Year).FirstOrDefault() }).Take(own.Count > 100 ? 0 : own.Count + 2).ToListAsync(cancel);
        var names = some.Where(s => !own.Contains(s.Path)).Take(2).Select(s => s.Name is null ? Path.GetFileName(s.Path) : s.Year is { } y ? $"{s.Name} ({y})" : s.Name).ToList();
        return (names, names.Count < 2 ? 0 : Math.Max(0, await next.CountAsync(cancel) - own.Count(p => Path.GetDirectoryName(p) == dir) - names.Count));
    }

    /// <summary>A year in the name, without taking the name apart. Good enough to put thousands in order.</summary>
    static int? YearIn(string path) => Year().Matches(Path.GetFileNameWithoutExtension(path)).LastOrDefault(m => m.Index > 0) is { } m ? int.Parse(m.Value) : null;
    [GeneratedRegex(@"(?<![0-9])(?:19|20)[0-9]{2}(?![0-9]|p\b)")] private static partial Regex Year();

    readonly ConcurrentDictionary<(string Path, long Size), Task<int?>> looked = new();

    async Task<int?> Length(Light file, CancellationToken cancel)
    {
        if (Disc.Is(file.Path) || lengths.FirstOrDefault() is not { } how) return null;
        if (looked.Count > 5000) looked.Clear();
        return await Soon(looked.GetOrAdd((file.Path, file.Size), k => Task.Run(() => how.Minutes(k.Path))), cancel);
    }

    async Task<int?> Runs(string titleId, CancellationToken cancel)
    {
        return await Soon(Ask(), cancel);
        async Task<int?> Ask()
        {
            try { return Titles.Minutes((await tmdb.About(titleId, CancellationToken.None)).Value); }
            catch (Movo.Problem) { return null; }
        }
    }

    static async Task<int?> Soon(Task<int?> task, CancellationToken cancel) => await Task.WhenAny(task, Task.Delay(Patience, cancel)) == task ? await task : null;

    // ---------- Answers, and taking them back ----------

    sealed record RowWas(long Id, FileState State, string? TitleId, IReadOnlyList<EpisodeRef> Episodes, FileState Now, string? NowTitle);
    sealed record SetWas(string Id, string FolderId, bool There, bool Said, string? TitleId, bool NowSaid, string? NowTitle);
    /// <summary>What one press changed. Left is a folder it left out, Asked one it took back.</summary>
    sealed record Press(string Id, IReadOnlyList<RowWas> Rows, IReadOnlyList<SetWas> Sets, LeftFolder? Left = null, LeftFolder? Asked = null);
    readonly LinkedList<Press> presses = new();

    string Remember(Press press)
    {
        lock (presses)
        {
            presses.AddLast(press);
            while (presses.Count > 100) presses.RemoveFirst();
        }

        return press.Id;
    }

    /// <summary>A backup took the place of the database, so there is nothing left that these could take back.</summary>
    public void Forget()
    {
        lock (presses) presses.Clear();
    }

    public async Task<AskDone> Answer(IReadOnlyList<FileAnswer> answers, CancellationToken cancel)
    {
        if (answers.Count is 0 or > Most) throw new Problem("many", $"movo takes up to {Most} answers at once.");
        foreach (var id in answers.Select(a => a.TitleId).OfType<string>().Distinct()) Tmdb.Read(id);
        // Nothing waits for TMDB while the database is being written
        await Parallel.ForEachAsync(answers.Select(a => a.TitleId).OfType<string>().Distinct(), new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = cancel }, async (id, stop) => await tmdb.About(id, stop));
        var (press, titleIds, files, late) = await Crossing.Again(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            await using var scope = scopes.CreateAsyncScope();
            var facts = scope.ServiceProvider.GetRequiredService<IReleases>().Read;
            var folders = await db.Set<Folder>().AsNoTracking().ToDictionaryAsync(f => f.Id, cancel);
            var (rowsWere, setsWere, changed, late) = (new List<RowWas>(), new List<SetWas>(), new HashSet<string>(), 0);
            foreach (var a in answers)
            {
                var ids = a.Sets.Distinct().ToList();
                // What somebody left out stays out, also when the rest of the same series is answered
                var rows = (await db.Set<HeldRow>().Where(r => ids.Contains(r.SetId) && r.State != FileState.Out).ToListAsync(cancel)).GroupBy(r => r.SetId)
                    .Where(g => g.Any(r => a.Was is null ? r.State is FileState.Unsure : r.State is FileState.Held && r.TitleId == a.Was)).ToList();
                if (rows.Count == 0) { late++; continue; }
                foreach (var set in rows)
                {
                    var folder = folders[set.First().FolderId];
                    if (a.TitleId is not null && Tmdb.Read(a.TitleId).Kind != folder.Kind) throw Scan.WrongKind(folder.Kind);
                    var before = set.Select(r => (Row: r, r.State, r.TitleId, r.Episodes)).ToList();
                    if (a.TitleId is not null) await scan.Give([.. set], folder, a.TitleId, facts, cancel);
                    foreach (var (r, state, title, episodes) in before)
                    {
                        (r.State, r.TitleId) = (a.TitleId is null ? FileState.Out : FileState.Held, a.TitleId);
                        rowsWere.Add(new(r.Id, state, title, episodes, r.State, r.TitleId));
                        if (title is not null) changed.Add(title);
                    }

                    var said = await db.Set<FileSet>().FindAsync([set.Key], cancel);
                    setsWere.Add(new(set.Key, folder.Id, said is not null, said?.Said ?? false, said?.TitleId, true, a.TitleId));
                    said ??= db.Add(new FileSet { Id = set.Key, FolderId = folder.Id }).Entity;
                    (said.Said, said.TitleId) = (true, a.TitleId);
                }

                if (a.TitleId is not null) changed.Add(a.TitleId);
            }

            if (rowsWere.Count == 0) throw new Problem("answered", "Somebody has answered this already.", status: 409);
            await db.SaveChangesAsync(cancel);
            return (new Press(Ids.New(), rowsWere, setsWere), changed, rowsWere.Count, late);
        });
        await library.Count(titleIds, cancel, onPurpose: true);
        await live.Changed("library");
        return new(Remember(press), files, late);
    }

    /// <summary>Leaves a whole folder out, now and for everything that comes later.</summary>
    public async Task<AskDone> Leave(string path, CancellationToken cancel)
    {
        var (left, files) = await Crossing.Again(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var full = Path.IsPathFullyQualified(path ?? "") ? Path.TrimEndingDirectorySeparator(Path.GetFullPath(path!)) : "";
            var folder = (await db.Set<Folder>().AsNoTracking().ToListAsync(cancel)).Where(f => full.Length > 0 && !Disk.Same.Equals(full, f.Path) && Disk.Inside(full, f.Path)).MaxBy(f => f.Path.Length) ?? throw new Problem("folder", "This isn't a folder inside your library.");
            if (await LeftOut.Below(db, folder.Id, full).AnyAsync(r => r.State == FileState.Held, cancel)) throw new Problem("held", "Something in this folder is in the library, so it can't be left out as a whole.");
            var settings = new Settings(db);
            var all = await settings.Get<LeftOut>(cancel);
            var place = Path.GetRelativePath(folder.Path, full);
            if (all.Folders.FirstOrDefault(l => l.FolderId == folder.Id && l.Path == place) is not { } one) all.Folders.Add(one = new(Ids.New(), folder.Id, place));
            var n = await LeftOut.Below(db, folder.Id, full).CountAsync(r => r.State == FileState.New || r.State == FileState.Unsure, cancel);
            await settings.Save(all, cancel);
            await LeftOut.Apply(db, folder, cancel);
            return (one, n);
        });
        await live.Changed("library");
        return new(Remember(new(Ids.New(), [], [], Left: left)), files, 0);
    }

    public async Task Undo(string id, CancellationToken cancel)
    {
        Press press;
        lock (presses) press = presses.FirstOrDefault(p => p.Id == id) ?? throw Problem.Missing("This is too long ago to undo. On the page of the title you can still say that it's something else.");
        var changed = new HashSet<string>();
        if (press.Left is { } left) await Reopen(left, cancel);
        else if (press.Asked is { } asked) await Close(asked, cancel);
        else await Crossing.Again(async () =>
        {
            changed.Clear();
            await using var db = await dbs.CreateDbContextAsync(cancel);
            foreach (var some in press.Rows.Chunk(400))
            {
                var ids = some.Select(r => r.Id).ToList();
                var rows = await db.Set<HeldRow>().Where(r => ids.Contains(r.Id)).ToDictionaryAsync(r => r.Id, cancel);
                // What somebody changed since then stays
                foreach (var was in some)
                    if (rows.TryGetValue(was.Id, out var r) && r.State == was.Now && r.TitleId == was.NowTitle)
                    {
                        changed.UnionWith(new[] { r.TitleId, was.TitleId }.OfType<string>());
                        (r.State, r.TitleId, r.Episodes) = (was.State, was.TitleId, was.Episodes);
                    }
            }

            foreach (var was in press.Sets)
                if (await db.Set<FileSet>().FindAsync([was.Id], cancel) is { } s && s.Said == was.NowSaid && s.TitleId == was.NowTitle)
                    if (was.There) (s.Said, s.TitleId) = (was.Said, was.TitleId);
                    else db.Remove(s);
            await db.SaveChangesAsync(cancel);
        });
        lock (presses) presses.Remove(press);
        await library.Count(changed, cancel, onPurpose: true);
        await live.Changed("library");
    }

    // ---------- What is left out ----------

    public async Task<LeftView> Left(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var folders = await db.Set<Folder>().AsNoTracking().ToDictionaryAsync(f => f.Id, f => f.Path, cancel);
        var left = new List<LeftOutView>();
        foreach (var l in (await new Settings(db).Get<LeftOut>(cancel)).Folders.Where(l => folders.ContainsKey(l.FolderId)))
        {
            var path = Path.Combine(folders[l.FolderId], l.Path);
            left.Add(new(l.Id, path, await LeftOut.Below(db, l.FolderId, path).CountAsync(r => r.State == FileState.Out, cancel)));
        }

        var single = db.Set<HeldRow>().Where(r => r.State == FileState.Out && db.Set<FileSet>().Any(s => s.Id == r.SetId && s.Said && s.TitleId == null)).GroupBy(r => r.SetId);
        var files = await single.Select(g => new { g.Key, Path = g.Min(r => r.Path)!, Files = g.Count() }).OrderBy(g => g.Path).Take(50).ToListAsync(cancel);
        return new([.. left.OrderBy(l => l.Path, StringComparer.OrdinalIgnoreCase)], [.. files.Select(f => new LeftOutView(f.Key, Disc.Shown(f.Path), f.Files))], files.Count < 50 ? 0 : await single.CountAsync(cancel) - 50);
    }

    /// <summary>movo asks about a folder or a file again.</summary>
    public async Task<AskDone> Again(string id, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        if ((await new Settings(db).Get<LeftOut>(cancel)).Folders.FirstOrDefault(l => l.Id == id) is { } left) return new(Remember(new(Ids.New(), [], [], Asked: left)), await Reopen(left, cancel), 0);
        var press = await Crossing.Again(async () =>
        {
            await using var own = await dbs.CreateDbContextAsync(cancel);
            var set = await own.Set<FileSet>().FirstOrDefaultAsync(s => s.Id == id && s.Said && s.TitleId == null, cancel) ?? throw Problem.Missing("movo asks about this already.");
            var rows = await own.Set<HeldRow>().Where(r => r.SetId == id && r.State == FileState.Out).ToListAsync(cancel);
            var was = rows.ConvertAll(r => new RowWas(r.Id, r.State, r.TitleId, r.Episodes, FileState.Unsure, null));
            foreach (var r in rows) r.State = FileState.Unsure;
            set.Said = false;
            await own.SaveChangesAsync(cancel);
            return new Press(Ids.New(), was, [new(id, set.FolderId, true, true, null, false, null)]);
        });
        await live.Changed("library");
        return new(Remember(press), press.Rows.Count, 0);
    }

    async Task Close(LeftFolder left, CancellationToken cancel) => await Crossing.Again(async () =>
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        if (await db.Set<Folder>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == left.FolderId, cancel) is not { } folder) return;
        var settings = new Settings(db);
        var all = await settings.Get<LeftOut>(cancel);
        if (all.Folders.All(l => l.Id != left.Id)) all.Folders.Add(left);
        await settings.Save(all, cancel);
        await LeftOut.Apply(db, folder, cancel);
    });

    /// <summary>What movo had looked up already is asked about at once. The rest it looks up first.</summary>
    async Task<int> Reopen(LeftFolder left, CancellationToken cancel)
    {
        var (files, fresh) = await Crossing.Again(async () =>
        {
            await using var db = await dbs.CreateDbContextAsync(cancel);
            var settings = new Settings(db);
            var all = await settings.Get<LeftOut>(cancel);
            all.Folders.RemoveAll(l => l.Id == left.Id);
            await settings.Save(all, cancel);
            if (await db.Set<Folder>().AsNoTracking().FirstOrDefaultAsync(f => f.Id == left.FolderId, cancel) is not { } folder) return (0, 0);
            var mine = LeftOut.Below(db, folder.Id, Path.Combine(folder.Path, left.Path)).Where(r => r.State == FileState.Out);
            var known = await mine.Where(r => db.Set<FileSet>().Any(s => s.Id == r.SetId && !s.Said)).ExecuteUpdateAsync(u => u.SetProperty(r => r.State, FileState.Unsure), cancel);
            var fresh = await mine.Where(r => !db.Set<FileSet>().Any(s => s.Id == r.SetId)).ExecuteUpdateAsync(u => u.SetProperty(r => r.State, FileState.New), cancel);
            // Another folder that is left out may hold a part of this one
            await LeftOut.Apply(db, folder, cancel);
            return (known + fresh, fresh);
        });
        await live.Changed("library");
        if (fresh > 0) scan.Ask();
        return files;
    }
}
