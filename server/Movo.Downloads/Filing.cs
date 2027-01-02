using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>Makes a plan for every file of a download, and carries it out so that the power can go at any moment.</summary>
public sealed partial class Filing(Db db, Where where, Apps apps, ILibrary library, ICatalogue catalogue, Asked asked, Settings settings, Between between, TimeProvider clock, Copies copies)
{
    /// <summary>A release that names no language is in the one the film was made in. The file's own sound says it when it's known.</summary>
    public async Task<IReadOnlyList<string>> TagsOf(TitleInfo title, ReleaseFacts facts, CancellationToken cancel) =>
        Tags.Of(title, facts.Languages.Count > 0 || Languages.OfCode(title.OriginalLanguage) is not { } own ? facts : facts with { Languages = [own] }, (await db.Set<Correction>().AsNoTracking().FirstOrDefaultAsync(c => c.TitleId == title.Id, cancel))?.Tags);

    /// <summary>
    /// Gives titles of the library their tags. The quality is the file's, unless somebody said otherwise about this copy. What it needs is read once, so a page asks for ten
    /// thousand titles as easily as for one.
    /// </summary>
    public async Task<Func<TitleBrief, Outline, IReadOnlyList<string>>> Tagger(CancellationToken cancel)
    {
        var corrected = await db.Set<Correction>().AsNoTracking().ToDictionaryAsync(c => c.TitleId, c => c.Tags, cancel);
        // Of the copy that was filed last
        var filed = (await db.Set<Job>().AsNoTracking().Where(j => j.Stage == Stage.Landed && !j.Replaced).Select(j => new { j.Title, j.Instead, j.Tags, j.EndedAt }).ToListAsync(cancel))
            .GroupBy(j => (j.Instead ?? j.Title).Id).ToDictionary(g => g.Key, g => g.MaxBy(j => j.EndedAt)!.Tags);
        return (title, held) =>
        {
            var tags = Tags.Of(title.Kind, title.Genres, held.Facts, corrected.GetValueOrDefault(title.Id));
            return filed.TryGetValue(title.Id, out var now) ? [.. tags.Where(t => !Tags.Quality.Contains(t)), .. now.Where(Tags.Quality.Contains)] : tags;
        };
    }

    /// <summary>A language is a tag once movo filed a copy with it, or somebody said so. What a title speaks that was there before stands with its sound.</summary>
    public async Task<IReadOnlyList<string>> Shown(string titleId, IReadOnlyList<string> tags, CancellationToken cancel)
    {
        var brought = await db.Set<Filed>().Where(f => f.TitleId == titleId).Select(f => f.JobId).Distinct().ToListAsync(cancel);
        var said = (await db.Set<Job>().AsNoTracking().Where(j => brought.Contains(j.Id) && !j.Replaced).Select(j => j.Tags).ToListAsync(cancel)).SelectMany(t => t)
            .Concat((await db.Set<Correction>().AsNoTracking().FirstOrDefaultAsync(c => c.TitleId == titleId, cancel))?.Tags.Where(t => t.Value).Select(t => t.Key) ?? []).ToHashSet();
        return [.. tags.Where(t => Languages.Code(Tags.Name(t)) is null || said.Contains(t))];
    }

    /// <summary>The facts that stand for the whole download: those of its largest film or episode, with every language somebody speaks.</summary>
    public static ReleaseFacts? Main(IReadOnlyList<Inside> files) =>
        files.Where(f => f.Kind is InsideKind.Video).OrderByDescending(f => f.Size).FirstOrDefault()?.Facts;

    public static LibraryFolder? FolderFor(Job job, IReadOnlyList<LibraryFolder> folders) => folders.FirstOrDefault(f => f.Id == job.FolderId && f.Kind == job.Real.Kind) ?? Where.For(folders, job.Real.Kind, job.Tags);

    /// <summary>What a plan goes by, read once for all the downloads a page shows. Everywhere are the files of the whole library: only read when somebody really needs them, because that takes long.</summary>
    public sealed record Ground(IReadOnlyList<LibraryFolder> Folders, AfterDownload After, bool Rewound, IReadOnlyDictionary<string, Holding> Held, ILookup<string, Filed> Filed, IReadOnlyDictionary<string, RequestView> Open, Lazy<Task<(string TitleId, string Path)[]>> Everywhere);

    public Task<Ground> Look(IReadOnlyCollection<Job> jobs, CancellationToken cancel) => Look([.. jobs.Select(j => j.Real.Id).Distinct()], jobs, cancel);

    async Task<Ground> Look(string[] ids, IReadOnlyCollection<Job> jobs, CancellationToken cancel) =>
        new(await where.Folders(cancel), (await settings.Get<Places>(cancel)).After, (await settings.Get<Rewound>(cancel)).At is not null, await library.Of(ids, cancel),
            (await db.Set<Filed>().AsNoTracking().Where(f => ids.Contains(f.TitleId)).ToListAsync(cancel)).ToLookup(f => f.TitleId), await asked.Open(jobs, cancel), new(async () =>
                [.. (await library.All(cancel)).SelectMany(h => h.Files.Select(f => (h.TitleId, f.Path))), .. (await db.Set<Filed>().AsNoTracking().Select(f => new { f.TitleId, f.Path }).ToListAsync(cancel)).Select(f => (f.TitleId, f.Path))]));

    /// <summary>The folder a title has, or gets, inside a library folder. One that is there already is used again, so a series never falls apart into two.</summary>
    static async Task<string> TitleFolder(TitleInfo title, string folder, Ground on)
    {
        string? Under(string path) => Disk.Inside(path, folder) && Path.GetRelativePath(folder, path).Split(Path.DirectorySeparatorChar) is [var first, _, ..] ? first : null;
        var own = on.Held.GetValueOrDefault(title.Id)?.Files.Select(f => f.Path) ?? [];
        if (own.Concat(on.Filed[title.Id].Select(f => f.Path)).Select(Under).FirstOrDefault(f => f is not null) is { } there) return Path.Combine(folder, there);

        var name = Path.Combine(folder, Names.Folder(title));
        return Directory.Exists(name) && (await on.Everywhere.Value).Any(f => f.TitleId != title.Id && Disk.Inside(f.Path, name)) ? Path.Combine(folder, Names.FolderWithNumber(title)) : name;
    }

    /// <summary>Where the title would go, for a screen.</summary>
    public static async Task<string?> Goes(Job job, Ground on) => FolderFor(job, on.Folders) is { } folder ? await TitleFolder(job.Real, folder.Path, on) : null;

    /// <summary>The library folder it belongs in, when movo can put files there now.</summary>
    public async Task<LibraryFolder> Ready(Job job, CancellationToken cancel) => Ready(job, await where.Folders(cancel));

    static LibraryFolder Ready(Job job, IReadOnlyList<LibraryFolder> folders)
    {
        var folder = FolderFor(job, folders) ?? throw new Problem("client", $"There is no folder for {(job.Real.Kind is TitleKind.Movie ? "movies" : "series")} yet. Add one under Settings, Folders.");
        if (Disk.WhyNot(folder.Path) is { } why) throw new Problem("client", why == "gone" ? $"{folder.Path} isn't there. Connect its disk again, or choose another folder." : $"movo may not write to {folder.Path}. Give the account it runs as access to it.");
        return folder;
    }

    public async Task<IReadOnlyList<Placement>> Plan(Job job, CancellationToken cancel) => await Plan(job, await Look([job], cancel), cancel);

    /// <summary>What would happen to each file. Nothing is touched yet. Throws a <see cref="Problem"/> when there is no folder to go to.</summary>
    public async Task<IReadOnlyList<Placement>> Plan(Job job, Ground on, CancellationToken cancel)
    {
        var title = job.Real;
        var folder = Ready(job, on.Folders);

        var home = await TitleFolder(title, folder.Path, on);
        var filed = on.Filed[title.Id].Where(f => f.JobId != job.Id).ToList();
        // A film somebody changed since stays, and what is called like it stays with it
        string[] keeps = [.. filed.Where(f => f.Kind is InsideKind.Video && File.Exists(f.Path) && !f.StillOurs).Select(f => Path.ChangeExtension(f.Path, null))];
        filed.RemoveAll(f => File.Exists(f.Path) && !f.StillOurs || keeps.Any(k => f.Path.StartsWith(k + ".", StringComparison.OrdinalIgnoreCase)));
        var how = job.Before is not null ? How.Move : job.Files.Count == 0 ? How.Copy : Where.How(on.After, job, job.Files[0].Root, folder.Path);
        var plan = new List<Placement>();

        // A restored backup doesn't know what was filed after it was made, so the same file may be in its place already
        async Task<bool> There(Inside file, string to) => on.Rewound && file.Full != to && (Disk.SameFile(file.Full, to) || await Disk.SameContent(file.Full, to, cancel));

        // A name is free when nothing is there, or only a file of movo's own that this one replaces
        async Task<(string To, bool There)> Free(Inside file, string stem, string ending, IReadOnlyList<string> takes)
        {
            var facts = file.Facts;
            for (var n = 0; ; n++)
            {
                var to = stem + (n == 0 ? "" : ending.Count(c => c == '.') > 1 || !IsVideo(ending) ? $".{n + 1}" : $" - {Names.Quality(facts)}{(n == 1 ? "" : $" {n}")}") + ending;
                if (plan.All(p => !p.To.Equals(to, StringComparison.OrdinalIgnoreCase)) && (!File.Exists(to) || takes.Contains(to) || job.Files.Any(f => f.Full == to))) return (to, await There(file, to));
                if (plan.All(p => !p.To.Equals(to, StringComparison.OrdinalIgnoreCase)) && await There(file, to)) return (to, true);
            }
        }

        // What would go is looked at down to the sample, and only that: a series can have hundreds of files
        var ours = new Dictionary<string, bool>();
        bool Ours(Filed f) => ours.TryGetValue(f.Path, out var known) ? known : ours[f.Path] = !File.Exists(f.Path) || Disk.Fits(f.Path, f.Stamp, sure: true);

        async Task Put(Inside file, string stem, string ending, IReadOnlyList<Filed> older)
        {
            older = [.. older.Where(Ours)];
            var (to, there) = await Free(file, stem, ending, [.. older.Select(o => o.Path)]);
            plan.Add(new(file.Full, to, there ? How.Link : how, file.Size, file.Kind, file.Episodes, file.Facts) { Takes = [.. older.Select(o => o.Path)], Was = file.Stamp ?? Disk.Stamp(file.Full), Stamp = there ? Disk.Stamp(to) : null });
        }

        if (title.Kind is TitleKind.Movie)
        {
            var films = job.Files.Where(f => f.Kind is InsideKind.Video).OrderByDescending(f => f.Size).ToArray();
            if (job.Film is not null) films = [.. films.Where(f => f.Path == job.Film)];
            else if (!Contents.AreParts(films)) films = [.. films.Take(1)];
            var several = job.Files.Count(f => f.Kind is InsideKind.Video) > films.Length;
            var stem = Path.Combine(home, Path.GetFileName(home));
            foreach (var (film, i) in films.OrderBy(Contents.PartOf).Select((f, i) => (f, i)))
                await Put(film, films.Length > 1 ? $"{stem}-cd{Contents.PartOf(film)}" : stem, Path.GetExtension(film.Path).ToLowerInvariant(), filed);
            if (plan.Count == 0) return [];
            var name = plan[0].To[..^Path.GetExtension(plan[0].To).Length];
            // Next to another film nobody can tell whose subtitles these are, unless their name says it
            foreach (var text in job.Files.Where(f => f.Kind is InsideKind.Subtitles && (!several || Path.GetFileName(f.Path).StartsWith(Path.GetFileNameWithoutExtension(films[0].Path), StringComparison.OrdinalIgnoreCase)))) await Put(text, name, Names.SubtitleEnding(text.FileName), filed);
            if (!several) foreach (var extra in job.Files.Where(f => f.Kind is InsideKind.Extra)) await Put(extra, Path.Combine(home, "extras", Names.Safe(Path.GetFileNameWithoutExtension(extra.Path))), Path.GetExtension(extra.Path).ToLowerInvariant(), filed);
            return plan;
        }

        var have = on.Held.GetValueOrDefault(title.Id)?.Files.SelectMany(f => f.Episodes).ToHashSet() ?? [];
        var agreed = asked.Among(job, on.Open);
        // Nothing of what was asked for is inside. movo only gets here when somebody looked at that and said yes
        if (!job.Files.SelectMany(f => f.Episodes).Any(agreed)) agreed = _ => true;
        bool Wanted(EpisodeRef e) => job.Before is not null || job.RequestId.Length > 0 && (job.Seasons.Count + job.Episodes.Count == 0 || job.Seasons.Contains(e.Season) || job.Episodes.Contains(e)) || !have.Contains(e) && agreed(e);
        var done = new HashSet<EpisodeRef>();
        foreach (var file in job.Files.Where(f => f.Kind is InsideKind.Video && f.Episodes.Count > 0).OrderByDescending(f => f.Size))
        {
            if (!file.Episodes.Any(Wanted) || file.Episodes.All(done.Contains)) continue;
            done.UnionWith(file.Episodes);
            var stem = Path.Combine(home, Names.Season(file.Episodes[0].Season), $"{Names.Safe(title.Name, 150)} {Names.Code(file.Episodes)}");
            // The subtitles of the old episode go with it, so the new ones get the plain name
            Filed[] older = [.. filed.Where(o => o.Episodes.Count > 0 && o.Episodes.All(file.Episodes.Contains))];
            await Put(file, stem, Path.GetExtension(file.Path).ToLowerInvariant(), older);
            var name = plan[^1].To[..^Path.GetExtension(plan[^1].To).Length];
            foreach (var text in job.Files.Where(f => f.Kind is InsideKind.Subtitles && f.Episodes.Count > 0 && f.Episodes.All(file.Episodes.Contains))) await Put(text, name, Names.SubtitleEnding(text.FileName), older);
        }

        if (plan.Count > 0) foreach (var extra in job.Files.Where(f => f.Kind is InsideKind.Extra)) await Put(extra, Path.Combine(home, "extras", Names.Safe(Path.GetFileNameWithoutExtension(extra.Path))), Path.GetExtension(extra.Path).ToLowerInvariant(), []);
        return plan;
    }

    /// <summary>Films and episodes of this title that came into the library after the download was asked for, and that this database doesn't count to another one. Empty when something that was asked for is missing.</summary>
    public async Task<IReadOnlyList<Placement>> Arrived(Job job, Func<string, ReleaseFacts> read, CancellationToken cancel)
    {
        var on = await Look([job], cancel);
        var noted = on.Filed[job.Real.Id].Where(f => f.JobId != job.Id && f.StillOurs).Select(f => f.Path).ToHashSet();
        var came = new List<Inside>();
        foreach (var folder in on.Folders.Where(f => f.Kind == job.Real.Kind))
            if (await TitleFolder(job.Real, folder.Path, on) is var home && Directory.Exists(home))
                came.AddRange((await Contents.Look(home, Contents.All(home), job.Real, job.Name, read, catalogue, cancel)).Where(f => f.Kind is InsideKind.Video && !noted.Contains(f.Full) && Disk.Came(f.Full) >= job.At));
        var episodes = came.SelectMany(f => f.Episodes).ToHashSet();
        return job.Episodes.All(episodes.Contains) && job.Seasons.All(s => episodes.Any(e => e.Season == s)) ? [.. came.Select(f => new Placement(f.Full, f.Full, How.Link, f.Size, f.Kind, f.Episodes, f.Facts) { Done = true, Stamp = Disk.Stamp(f.Full) })] : [];
    }

    static bool IsVideo(string ending) => ending is not (".srt" or ".ass" or ".ssa" or ".sub" or ".idx" or ".vtt" or ".sup");

    /// <summary>Puts every file of the plan in its place. What was done before a power cut is recognised and not done again.</summary>
    public async Task Place(Job job, CancellationToken cancel)
    {
        using var copy = ToCopy(job) is > 0 and var whole ? copies.Begin(job, whole) : null;
        for (var n = 0; n < job.Plan.Count; n++)
        {
            if (job.Plan[n].Done) continue;
            between.Here($"place {n}");
            string stamp;
            try { stamp = await One(job, n, copy, cancel); }
            catch (Exception e) when (e is Problem || job.Before is not null && e is IOException or UnauthorizedAccessException)
            {
                // Nobody will finish half a copy of a file that can't go there
                Disk.Forget(Part(job, n, job.Plan[n].To));
                if (job.Before is null)
                {
                    // It never got its name, so there is nothing to compare
                    await db.Set<Copied>().Where(c => c.Path == job.Plan[n].To && c.JobId == job.Id).ExecuteDeleteAsync(cancel);
                    throw;
                }

                // It is in the library already and only changes its place. One that can't go stays where it is, and the page says why
                Set(job, n, job.Plan[n] with { To = job.Plan[n].From, Done = true, Takes = [], Stamp = Disk.Stamp(job.Plan[n].From), Trouble = Why(e, job.Plan[n]) });
                await db.SaveChangesAsync(cancel);
                continue;
            }

            between.Here($"placed {n}");
            var p = job.Plan[n];
            var row = await db.Set<Filed>().FindAsync([p.To], cancel);
            var was = p.How is How.Move && p.From != p.To ? await db.Set<Filed>().FindAsync([p.From], cancel) : null;
            // A file movo only moved is still not one it put there, so nothing may take it away later
            var mine = job.Before is null || (p.From == p.To ? row : was) is not null;
            if (row is not null && !mine) db.Remove(row);
            if (row is null && mine) db.Add(row = new() { Path = p.To, TitleId = job.Real.Id, JobId = job.Id, Stamp = stamp });
            if (row is not null && mine) (row.TitleId, row.JobId, row.Stamp, row.Size, row.Kind, row.Episodes, row.At) = (job.Real.Id, job.Id, stamp, p.Size, p.Kind, p.Episodes, clock.GetUtcNow());
            if (was is not null) db.Remove(was);
            await Along(job, p, stamp, cancel);
            Set(job, n, p with { Done = true, Stamp = stamp });
            await db.SaveChangesAsync(cancel);
            between.Here($"saved {n}");
        }
    }

    /// <summary>A copy that isn't compared yet keeps waiting for that when it gets another place. One that gave way to something better doesn't wait any more.</summary>
    async Task Along(Job job, Placement p, string stamp, CancellationToken cancel)
    {
        var here = await db.Set<Copied>().FindAsync([p.To], cancel);
        if (job.Before is not null && p.From != p.To)
        {
            if (here is not null) db.Remove(here);
            if (await db.Set<Copied>().FindAsync([p.From], cancel) is not { } there) return;
            db.Remove(there);
            db.Add(new Copied { Path = p.To, TitleId = job.Real.Id, JobId = there.JobId, From = there.From, Was = there.Was, Stamp = stamp, Sum = there.Sum, Moves = there.Moves, At = there.At, Kept = there.Kept });
        }
        else if (here is not null && (job.Before is not null || here.JobId == job.Id)) (here.TitleId, here.Stamp) = (job.Real.Id, stamp);
        else if (here is not null) db.Remove(here);
    }

    /// <summary>
    /// Whether a copy gets its name before it is compared. Only when nothing gives way to it: as long as an older film is here people can watch that one, and it must not go because of a copy that
    /// may be wrong.
    /// </summary>
    static bool AtOnce(Job job, Placement p) => job is { Before: null, Old: null } && p.Takes.Count == 0;

    /// <summary>How many bytes of this plan movo still has to write, and compare before anybody sees them. 0 when every file only gets another name.</summary>
    public static long ToCopy(Job job) => job.Plan.Where(p => !p.Done && p.Kind is not InsideKind.Disc && p.From != p.To && (p.How is How.Copy || p.How is How.Move && Disk.Nearest(Path.GetDirectoryName(p.To)) is { } near && !Disk.OneDisk(p.From, near))).Sum(p => AtOnce(job, p) ? p.Size : p.Size * 2);

    static void Set(Job job, int n, Placement now) => job.Plan = [.. job.Plan.Select((p, i) => i == n ? now : p)];

    static string Why(Exception e, Placement p) => e switch
    {
        Problem problem => problem.Message,
        UnauthorizedAccessException => "movo isn't allowed to move it. Check who owns the two folders.",
        _ when (e.HResult & 0xFFFF) is 28 or 112 => "The disk is full.",
        _ => $"movo couldn't move it to {Path.GetDirectoryName(p.To)}. Another program may be using it.",
    };

    async Task<string> One(Job job, int n, Copies.Copy? copies, CancellationToken cancel)
    {
        var p = job.Plan[n];
        if (p.Kind is InsideKind.Disc) return Disc(p);
        var aside = Aside(job, n, p.From, p.To);
        var part = Part(job, n, p.To);
        // A whole copy that the power took its new name from. Anything less starts again
        var copied = Disk.Fits(part, p.Stamp, sure: true);
        if (!copied && File.Exists(part)) File.Delete(part);
        var (taken, one) = (File.Exists(p.To), Disk.SameFile(p.From, p.To));
        // It is compared later, and until then the first one stays
        var later = job.Before is null && await db.Set<Copied>().FindAsync([p.To], cancel) is { } row && row.JobId == job.Id && row.Stamp == p.Stamp;
        // Already in place. After a move across disks the first one may still be there, and before it goes movo compares both to the last byte
        if (one || !copied && Disk.Fits(p.To, p.Stamp, sure: File.Exists(p.From)) && (later || p.How is not How.Move || !Disk.Fits(p.From, p.Was) || await Disk.SameContent(p.From, p.To, cancel)))
        {
            var there = Disk.Stamp(p.To)!;
            if (!later && p.How is How.Move && p.From != p.To && File.Exists(p.From))
                if (one) Disk.LetGo(p.From, p.To, aside);
                else LetGo(job, p, p.Was, there);
            return there;
        }

        var from = copied ? p.Was : Disk.Stamp(p.From);
        if (!File.Exists(p.From)) { if (!copied) throw new Problem("client", $"{p.From} isn't there any more, so movo can't file it."); }
        else if (p.Was is not null && !Disk.Fits(p.From, p.Was)) throw new Problem("changed", $"{p.From} is another file now.");
        // Only a file movo put there itself, and that nobody changed since, may give way
        if (taken && !(p.Takes.Contains(p.To) && await db.Set<Filed>().AsNoTracking().FirstOrDefaultAsync(f => f.Path == p.To, cancel) is { } old && Disk.Fits(p.To, old.Stamp, sure: true))) throw new Problem("again", $"Another file is at {p.To} now.");

        var folder = Path.GetDirectoryName(p.To)!;
        if (copied) return Named(p.Stamp!);
        Directory.CreateDirectory(folder);

        if (p.How is How.Link)
        {
            if (Disk.Link(p.From, part) && Disk.SameFile(p.From, part))
            {
                between.Here($"linked {n}");
                File.Move(part, p.To, overwrite: taken);
                return from!;
            }

            // It worked when movo tried it, and doesn't now, so it is copied
            if (File.Exists(part)) File.Delete(part);
        }

        if (p.How is How.Move && Disk.OneDisk(p.From, folder))
        {
            Set(job, n, p with { Stamp = from });
            await db.SaveChangesAsync(cancel);
            between.Here($"moving {n}");
            File.Move(p.From, p.To, overwrite: taken);
            return from!;
        }

        later = AtOnce(job, p);
        string? sum = null;
        if (!Disk.Clone(p.From, part))
        {
            if (Disk.Free(folder) is { } free && free < p.Size) throw new Problem("space", $"It needs {Text.Size(p.Size)} and {folder} has {Text.Size(free)} left.");
            sum = await Disk.Copy(p.From, part, copies is null ? null : copies.Step, compare: !later, cancel);
        }
        else if (!later && !await Disk.SameContent(p.From, part, cancel)) throw new IOException($"The copy at {part} isn't the same as the file it came from.");

        between.Here($"copied {n}");
        var copy = Disk.Stamp(part)!;
        Set(job, n, p with { Stamp = copy });
        if (later)
        {
            if (await db.Set<Copied>().FindAsync([p.To], cancel) is not { } wait) db.Add(wait = new() { Path = p.To, TitleId = job.Real.Id, JobId = job.Id, From = p.From, Stamp = copy });
            (wait.TitleId, wait.JobId, wait.From, wait.Was, wait.Stamp, wait.Sum, wait.Moves, wait.At, wait.Kept) = (job.Real.Id, job.Id, p.From, from, copy, sum, p.How is How.Move, clock.GetUtcNow(), null);
        }

        await db.SaveChangesAsync(cancel);
        return Named(copy);

        string Named(string stamp)
        {
            between.Here($"renaming {n}");
            File.Move(part, p.To, overwrite: taken);
            between.Here($"renamed {n}");
            if (p.How is How.Move && !later) LetGo(job, p, from, stamp);
            else Disk.Settle(p.To);
            return stamp;
        }
    }

    /// <summary>Where a copy grows, in the folder it is for. A name that nobody else gives, so movo knows its own.</summary>
    public static string Part(string job, int n, string to) => Path.Combine(Path.GetDirectoryName(to)!, $".movo-{job}-{n}.part");
    static string Part(Job job, int n, string to) => Part(job.Id, n, to);

    [GeneratedRegex(@"^\.movo-(?:test-[a-z2-9]{12}(?:\.nzb)?|(?<job>[a-z2-9]{12})-\d+\.part)$")] private static partial Regex Left();

    /// <summary>
    /// Half copies and test files a power cut left behind go, when no download claims them any more. Only names that movo gives, and only in its own folders. Another movo can use the same
    /// disk, so what somebody wrote to within the last hour stays. Gives back whether there is such a file, so that movo looks again.
    /// </summary>
    public async Task<bool> Sweep(CancellationToken cancel)
    {
        var (saved, places, young) = (await where.Apps(cancel), await where.Places(cancel), false);
        var ahead = new Stack<string>([.. await Roots(cancel), .. saved.All.Select(a => a.Ours), .. new[] { places.Unfinished }.OfType<string>()]);
        var seen = new HashSet<string>();
        while (ahead.TryPop(out var folder))
        {
            cancel.ThrowIfCancellationRequested();
            if (!seen.Add(folder)) continue;
            try
            {
                foreach (var one in new DirectoryInfo(folder).EnumerateFileSystemInfos().Where(f => f.LinkTarget is null))
                    if (one is DirectoryInfo) ahead.Push(one.FullName);
                    else if (Left().Match(one.Name) is { Success: true } name)
                        if (one.LastWriteTimeUtc > DateTime.UtcNow.AddHours(-1)) young = true;
                        else if (name.Groups["job"].Value is var id && !await db.Set<Job>().AnyAsync(j => j.Id == id && (j.Stage == Stage.Placing || j.Stage == Stage.Placed), cancel) && !await db.Set<Copied>().AnyAsync(c => c.JobId == id, cancel)) one.Delete();
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }

        return young;
    }

    /// <summary>Where the old name of a file waits for a moment. When the power went right then, it gets its name back.</summary>
    static string Aside(Job job, int n, string name, string other)
    {
        var aside = Path.Combine(Path.GetDirectoryName(name)!, $".movo-{job.Id}-{n}.aside");
        if (File.Exists(aside))
            if (!File.Exists(name)) File.Move(aside, name);
            else if (new FileInfo(aside).LinkTarget is null && Disk.SameFile(aside, other)) File.Delete(aside);
        return aside;
    }

    /// <summary>The copy is in its place, so the first one goes, unless it is another file by now. Inside the library there is never one too many: when the first one can't go, the copy does.</summary>
    static void LetGo(Job job, Placement p, string? first, string copy)
    {
        try
        {
            Disk.Settle(p.To);
            if (!Disk.Delete(p.From, first) && job.Before is not null && File.Exists(p.From)) throw new Problem("changed", $"{p.From} is another file now.");
        }
        catch (Exception e) when (job.Before is not null && e is Problem or IOException or UnauthorizedAccessException)
        {
            Disk.Delete(p.To, copy);
            throw;
        }
    }

    /// <summary>A copied disc is hundreds of files that only work together, so its folder moves in one step or not at all.</summary>
    static string Disc(Placement p)
    {
        if (!Directory.Exists(p.From)) return Disk.FolderStamp(p.To) is { } there && there == p.Was ? there : throw new Problem("client", $"{p.From} isn't there any more.");
        if (Disk.FolderStamp(p.From) is not { } from || from != p.Was) throw new Problem("changed", $"{p.From} is another folder now.");
        if (Path.Exists(p.To)) throw new Problem("again", $"There is something at {p.To} already.");
        var up = Path.GetDirectoryName(p.To)!;
        Directory.CreateDirectory(up);
        if (!Disk.OneDisk(p.From, up)) throw new Problem("disc", "It is a copied disc, and movo only moves those on the same disk. Move the folder yourself, and movo finds it there.");
        Directory.Move(p.From, p.To);
        return from;
    }

    // ---------- What is in the library already ----------

    static readonly HashSet<string> Companions = new("srt ass ssa sub idx vtt sup nfo jpg jpeg png webp tbn mp3".Split(' '), StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// What it takes to bring a title into another library folder, or under another title. Everything keeps its name inside the title's own folder. Only its own files go: its films and
    /// episodes, what is called like them, and the pictures and notes in a folder that has nothing else in it. Works for titles movo didn't download, too.
    /// </summary>
    public async Task<IReadOnlyList<Placement>> Carry(TitleInfo title, Holding holding, LibraryFolder to, IReadOnlyDictionary<string, InsideKind> known, CancellationToken cancel)
    {
        var roots = await Roots(cancel);
        var plan = new List<Placement>();
        string? home = null;
        foreach (var part in holding.Files.GroupBy(f => roots.Where(r => Disk.Inside(f.Path, r)).MaxBy(r => r.Length)))
        {
            if (part.Key is not { } root || Disk.SameFolder(root, to.Path) && holding.TitleId == title.Id) continue;
            if (part.FirstOrDefault(f => Disk.Linked(f.Path, root)) is { } linked) throw new Problem("linked", $"{linked.Path} is reached through a link, so movo leaves it where it is. Move it where it really is.");
            var own = Own([.. part.Select(f => f.Path)], root);
            home ??= await TitleFolder(title, to.Path, await Look([title.Id], [], cancel));
            // A folder with a name of its own keeps it, unless somebody has that name there already
            var target = holding.TitleId == title.Id && own is not null && Path.Combine(to.Path, Path.GetFileName(own)) is var same && (Disk.SameFolder(same, home) || !Path.Exists(same)) && !Directory.Exists(home) ? same : home;
            if (part.FirstOrDefault(f => IsDisc(f.Path)) is { } disc)
            {
                if (own is null) throw new Problem("disc", $"{Path.GetDirectoryName(disc.Path)} has more in it than this disc, so movo leaves it where it is.");
                plan.Add(new(own, target, How.Move, part.Sum(f => f.Size), InsideKind.Disc, [], disc.Facts) { Was = Disk.FolderStamp(own) });
                continue;
            }

            var held = part.ToDictionary(f => f.Path);
            var there = own is not null
                ? Contents.All(own).Select(f => Path.Combine(own, f.Path)).Where(f => held.ContainsKey(f) || Companions.Contains(Path.GetExtension(f).TrimStart('.')) || known.ContainsKey(f) || Contents.IsExtra(own, Path.GetRelativePath(own, f)))
                : part.SelectMany(f => Beside(f.Path, roots)).Concat(held.Keys).Distinct();
            foreach (var from in there.Where(File.Exists).Order(StringComparer.Ordinal))
            {
                var file = held.GetValueOrDefault(from);
                var inside = own is not null ? Path.GetRelativePath(own, from) : file is { Episodes: [var e, ..] } ? Path.Combine(Names.Season(e.Season), Path.GetFileName(from)) : Path.GetFileName(from);
                plan.Add(new(from, Path.Combine(target, inside), How.Move, new FileInfo(from).Length, file is null ? known.GetValueOrDefault(from, InsideKind.Junk) : InsideKind.Video, file?.Episodes ?? [], file?.Facts ?? plan.FirstOrDefault()?.Facts ?? part.First().Facts) { Was = Disk.Stamp(from) });
            }
        }

        if (plan.GroupBy(p => p.To, StringComparer.OrdinalIgnoreCase).FirstOrDefault(g => g.Count() > 1) is { } two) throw new Problem("there", $"Two files would be called {two.Key}, so movo leaves {title.Name} where it is.");
        if (plan.FirstOrDefault(p => Path.Exists(p.To) && !Disk.SameFile(p.From, p.To)) is { } taken) throw new Problem("there", $"There is a file at {taken.To} already, so movo leaves {title.Name} where it is.");
        return plan;
    }

    /// <summary>The folder people would call the title's: above the seasons for a series, around a copied disc.</summary>
    public static string Home(IReadOnlyList<string> files)
    {
        var folder = Path.GetDirectoryName(files[0])!;
        while (!files.All(f => Disk.Inside(f, folder)) && Path.GetDirectoryName(folder) is { } up) folder = up;
        return Contents.IsSeason(Path.GetFileName(folder)) && Path.GetDirectoryName(folder) is { } above ? above : folder;
    }

    public static bool IsDisc(string path) => Path.GetFileName(path) is var name && (name.Equals("BDMV", StringComparison.OrdinalIgnoreCase) || name.Equals("VIDEO_TS", StringComparison.OrdinalIgnoreCase));

    /// <summary>The folder that belongs to these files alone: above the seasons for a series. Null when there is none, or when another film is in it too.</summary>
    static string? Own(IReadOnlyList<string> files, string root)
    {
        var folder = Path.GetDirectoryName(files[0]);
        while (folder is not null && !files.All(f => Disk.Inside(f, folder))) folder = Path.GetDirectoryName(folder);
        bool Mine(string? at) => at is not null && Disk.Inside(at, root) && !Disk.SameFolder(at, root) && Contents.All(at).Select(f => Path.Combine(at, f.Path)).All(f => files.Any(x => x == f || IsDisc(x) && Disk.Inside(f, Path.GetDirectoryName(x)!)) || !Contents.MayBeFilm(f) || Contents.IsExtra(at, Path.GetRelativePath(at, f)));
        if (!Mine(folder)) return null;
        return Contents.IsSeason(Path.GetFileName(folder!)) && Mine(Path.GetDirectoryName(folder)) ? Path.GetDirectoryName(folder) : folder;
    }

    /// <summary>What is called like a film and lies next to it: subtitles, pictures and notes. Dune.hu.srt belongs to Dune.mkv, and Dune.Part.Two.srt to another one that lies there too.</summary>
    static IEnumerable<string> Beside(string film, IReadOnlyList<string> roots)
    {
        var (folder, stem) = (Path.GetDirectoryName(film)!, Path.GetFileNameWithoutExtension(film));
        var all = Directory.EnumerateFiles(folder).Where(f => new FileInfo(f).LinkTarget is null).ToArray();
        string[] others = [.. all.Where(f => f != film && Path.GetFileNameWithoutExtension(f) is var o && o.Length > stem.Length && o.StartsWith(stem, StringComparison.Ordinal) && Contents.MayBeFilm(f)).Select(f => Path.GetFileNameWithoutExtension(f))];
        return all.Where(f => Companions.Contains(Path.GetExtension(f).TrimStart('.')) && Path.GetFileNameWithoutExtension(f) is var name && Goes(name, stem) && !others.Any(o => Goes(name, o)));
        static bool Goes(string name, string stem) => name.StartsWith(stem, StringComparison.Ordinal) && name[stem.Length..].Split('.', '-', '_').All(w => w.Length < 4 || Endings.Contains(w) || Languages.OfWord(w) is not null);
    }

    static readonly HashSet<string> Endings = new(["forced", "default", "magyar", "poster", "fanart", "backdrop", "banner", "thumb", "logo", "clearlogo", "clearart", "landscape", "disc"], StringComparer.OrdinalIgnoreCase);

    /// <summary>Films and episodes of a title as movo would look at them in a download, for when it turns out to be another title.</summary>
    public async Task<IReadOnlyList<Inside>> Inside(Holding holding, CancellationToken cancel)
    {
        var roots = await Roots(cancel);
        if (holding.Files.FirstOrDefault(f => roots.Any(r => Disk.Inside(f.Path, r) && Disk.Linked(f.Path, r))) is { } linked) throw new Problem("linked", $"{linked.Path} is reached through a link, so movo leaves it where it is. Move it where it really is.");
        return [.. holding.Files.Where(f => File.Exists(f.Path)).SelectMany(f => Beside(f.Path, roots).Where(b => IsText(b)).Select(b => new Inside(Path.GetDirectoryName(b)!, Path.GetFileName(b), new FileInfo(b).Length, InsideKind.Subtitles, f.Episodes, f.Facts, null, []) { Stamp = Disk.Stamp(b) })
            .Prepend(new(Path.GetDirectoryName(f.Path)!, Path.GetFileName(f.Path), new FileInfo(f.Path).Length, InsideKind.Video, f.Episodes, f.Facts, null, []) { Stamp = Disk.Stamp(f.Path) }))];
    }

    static bool IsText(string path) => !IsVideo(Path.GetExtension(path).ToLowerInvariant());

    /// <summary>Older copies go now, after the new one is in place, and only those movo put there and nobody changed. Gives back the paths that are gone.</summary>
    public async Task<IReadOnlyList<string>> TakeOld(Job job, CancellationToken cancel)
    {
        var gone = new List<string>();
        var now = job.Plan.Select(p => p.To).ToHashSet();
        foreach (var path in job.Plan.SelectMany(p => p.Takes).Distinct())
        {
            if (now.Contains(path)) { gone.Add(path); continue; }
            var row = await db.Set<Filed>().FindAsync([path], cancel);
            if (Path.Exists(path))
            {
                if (row is null || !Disk.Delete(path, row.Stamp)) continue;
                Tidy(Path.GetDirectoryName(path), await Roots(cancel));
            }

            if (row is not null) db.Remove(row);
            if (await db.Set<Copied>().FindAsync([path], cancel) is { } waits) db.Remove(waits);
            gone.Add(path);
        }

        if (job.Before is not null)
            foreach (var p in job.Plan.Where(p => p.From != p.To))
            {
                if (p.Kind is not InsideKind.Disc) gone.Add(p.From);
                Tidy(Path.GetDirectoryName(p.From), await Roots(cancel));
            }

        await db.SaveChangesAsync(cancel);
        var left = await db.Set<Filed>().AsNoTracking().Select(f => f.JobId).Distinct().ToListAsync(cancel);
        foreach (var old in await db.Set<Job>().Where(j => j.Id != job.Id && j.Stage == Stage.Landed && !j.Replaced).ToListAsync(cancel)) if (old.Title.Id == job.Real.Id || old.Instead?.Id == job.Real.Id) old.Replaced = !left.Contains(old.Id) && !old.Plan.Any(p => p.Stamp is { } stamp && (p.Kind is InsideKind.Disc ? stamp == Disk.FolderStamp(p.To) : Disk.Fits(p.To, stamp)));
        await db.SaveChangesAsync(cancel);
        return gone;
    }

    // ---------- A film from before movo ----------

    /// <summary>
    /// The one file of a movie that was there before movo, as it lies on the disk at this moment. Film is null when movo leaves everything alone, and Why is the reason. Both are null when there is no such file.
    /// </summary>
    public async Task<(OldFilm? Film, string? Why)> Theirs(string titleId, CancellationToken cancel)
    {
        var held = (await library.Of(titleId, cancel))?.Files ?? [];
        var paths = held.Select(f => f.Path).ToList();
        var ours = (await db.Set<Filed>().AsNoTracking().Where(f => paths.Contains(f.Path)).Select(f => f.Path).ToListAsync(cancel)).ToHashSet();
        var folders = await library.Folders(cancel);
        var theirs = new List<(HeldFile File, LibraryFolder? In)>();
        foreach (var file in held.Where(f => !ours.Contains(f.Path)))
        {
            var root = folders.Where(f => Disk.Inside(file.Path, f.Path)).MaxBy(f => f.Path.Length);
            if (root is not null && !Directory.Exists(root.Path)) return (null, "The disk it is on isn't there right now.");
            if (root is null || Path.Exists(file.Path)) theirs.Add((file, root));
        }

        if (theirs is not [var (one, folder)]) return (null, theirs.Count == 0 ? null : $"There are {theirs.Count} files of it from before movo.");
        var path = one.Path;
        if (folder is null || Disk.SameFolder(path, folder.Path) || Path.GetFullPath(path) != path) return (null, "It isn't in a library folder of movo any more.");
        if (folder.Kind is not TitleKind.Movie || one.Episodes.Count > 0) return (null, "It isn't a movie.");
        if (Disk.Linked(path, folder.Path)) return (null, "It is reached through a link.");
        if (!File.Exists(path)) return (null, "It is a folder with several files.");
        if (Disk.Stamp(path) is not { } stamp || stamp.Split(':') is not [var size, var time, { Length: > 0 }]) return (null, "movo can't read it.");
        if (await Uses(path, folder.Path, cancel) is { } used) return (null, used);
        return (new(path, Convert.ToInt64(size, 16), new(Convert.ToInt64(time, 16), TimeSpan.Zero), stamp), null);
    }

    /// <summary>Why this file is a download app's too, or null. An app can have it in a place movo knows by another name or not at all, and then the same name is enough to leave it alone.</summary>
    async Task<string?> Uses(string path, string root, CancellationToken cancel)
    {
        var (saved, places) = (await where.Apps(cancel), await where.Places(cancel));
        var names = Path.GetRelativePath(root, path).Split(Path.DirectorySeparatorChar).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var app in saved.All)
        {
            IReadOnlyList<Held> held;
            try { var open = await apps.Open(app, cancel); held = await apps.Try(app, () => open.Holds(cancel)); }
            catch (Problem) { return $"{app.Name} doesn't answer, so movo can't tell whether it still uses it."; }
            if (held.Any(h => Where.Ours(app, places, h.Path) is { } at ? Disk.Inside(path, at) || Disk.Inside(at, path) : names.Contains(h.Path.TrimEnd('/', '\\').Split('/', '\\')[^1]))) return $"{app.Name} uses it right where it is.";
        }

        return null;
    }

    /// <summary>
    /// The film from before movo that somebody wanted replaced. It goes last of all, and only while everything is as it was when they pressed. Whatever differs, both stay and Requests asks.
    /// Doing it again after a power cut changes nothing. Gives back its path when it is gone.
    /// </summary>
    public async Task<string?> TakeTheirs(Job job, CancellationToken cancel)
    {
        if (job.Old is not { Told: false } old) return null;
        if (!old.Over)
        {
            string? stays;
            try { stays = await Goes(job, old.Film, cancel); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { stays = "movo isn't allowed to delete it, or another program is using it."; }
            job.Old = old = old with { Over = true, Stays = stays };
            await db.SaveChangesAsync(cancel);
            between.Here("old film saved");
        }

        return old.Stays is null && !Path.Exists(old.Film.Path) ? old.Film.Path : null;
    }

    /// <summary>Deletes exactly this one file, or says why not. Null when it is gone.</summary>
    async Task<string?> Goes(Job job, OldFilm film, CancellationToken cancel)
    {
        if (job.RequestId.Length == 0 || job.Before is not null || job.Real.Kind is not TitleKind.Movie || job.Real.Id != job.Title.Id) return "Something else came than what was asked for.";
        var (now, why) = await Theirs(job.Real.Id, cancel);
        if (now is null) return why ?? (Path.Exists(film.Path) ? "It belongs to another title by now." : null);
        if (now with { By = film.By } != film) return "It isn't the same file any more.";
        var news = job.Plan.Where(p => p.Kind is InsideKind.Video).ToArray();
        if (news.Any(p => Disk.SameFile(p.To, film.Path))) return "It is the same file as the new one.";
        if (news.Length == 0 || news.Any(p => !p.Done || p.Trouble is not null || !Disk.Fits(p.To, p.Stamp, sure: true)) || job.Files.Any(f => f.Cut && news.Any(p => p.From == f.Full))) return "The new one isn't complete.";
        if (await Waits([.. news.Select(p => p.To)], cancel)) return "movo is still comparing the new one with its download.";
        foreach (var p in news) Disk.Settle(p.To);
        between.Here("old film goes");
        if (!Disk.Delete(film.Path, film.Stamp)) return "It isn't the same file any more.";
        between.Here("old film gone");
        return null;
    }

    /// <summary>Takes back what was put in place before somebody stopped it.</summary>
    public async Task Undo(Job job, CancellationToken cancel)
    {
        foreach (var row in await db.Set<Filed>().Where(f => f.JobId == job.Id).ToListAsync(cancel))
        {
            // A moved file is the only one there is
            if (job.Plan.FirstOrDefault(p => p.To == row.Path) is { How: How.Move }) continue;
            Disk.Delete(row.Path, row.Stamp);
            db.Remove(row);
            Tidy(Path.GetDirectoryName(row.Path), await Roots(cancel));
        }

        // Also one that had its name already and was stopped right then
        foreach (var copy in await db.Set<Copied>().Where(c => c.JobId == job.Id && !c.Moves).ToListAsync(cancel))
        {
            if (Disk.Delete(copy.Path, copy.Stamp)) Tidy(Path.GetDirectoryName(copy.Path), await Roots(cancel));
            db.Remove(copy);
        }

        for (var n = 0; n < job.Plan.Count; n++) Disk.Forget(Part(job, n, job.Plan[n].To));
        await db.SaveChangesAsync(cancel);
    }

    /// <summary>
    /// Brings everything back to where it was before a press: a link or a copy goes, and what was moved moves back. Each file can be done again after a power cut. Gives back what couldn't go back, with the reason.
    /// </summary>
    public async Task<IReadOnlyList<Placement>> TakeBack(Job job, CancellationToken cancel)
    {
        var stayed = new List<Placement>();
        for (var n = 0; n < job.Plan.Count; n++)
        {
            var p = job.Plan[n];
            if (p.From == p.To) continue;
            between.Here($"back {n}");
            var wait = await db.Set<Copied>().FindAsync([p.To], cancel);
            try
            {
                Disk.Forget(Part(job, n, p.To));
                if (p.Kind is InsideKind.Disc) { if (!Path.Exists(p.From) && Disk.FolderStamp(p.To) is { } folder && folder == p.Was) { Directory.CreateDirectory(Path.GetDirectoryName(p.From)!); Directory.Move(p.To, p.From); } }
                else if (p.How is How.Move) await MoveBack(job, n, p, wait, cancel);
                else if (Disk.SameFile(p.To, p.From)) Disk.LetGo(p.To, p.From, Aside(job, n, p.To, p.From));
                else Disk.Delete(p.To, p.Stamp);
            }
            catch (Exception e) when (e is Problem or IOException or UnauthorizedAccessException) { stayed.Add(p with { Trouble = Why(e, p with { To = p.From }) }); continue; }

            between.Here($"went back {n}");
            if (await db.Set<Filed>().FindAsync([p.To], cancel) is { } row)
            {
                db.Remove(row);
                if (job.Before is not null && Disk.Stamp(p.From) is { } now && await db.Set<Filed>().FindAsync([p.From], cancel) is null)
                    db.Add(new Filed { Path = p.From, TitleId = job.Before, JobId = job.Id, Stamp = now, Size = p.Size, Kind = p.Kind, Episodes = p.Episodes, At = row.At });
            }

            if (wait is not null)
            {
                db.Remove(wait);
                if (job.Before is not null && Disk.Stamp(p.From) is { } home && await db.Set<Copied>().FindAsync([p.From], cancel) is null)
                    db.Add(new Copied { Path = p.From, TitleId = job.Before, JobId = wait.JobId, From = wait.From, Was = wait.Was, Stamp = home, Sum = wait.Sum, Moves = wait.Moves, At = wait.At, Kept = wait.Kept });
            }

            await db.SaveChangesAsync(cancel);
            Tidy(Path.GetDirectoryName(p.To), await Roots(cancel));
        }

        return stayed;
    }

    async Task MoveBack(Job job, int n, Placement p, Copied? wait, CancellationToken cancel)
    {
        var folder = Path.GetDirectoryName(p.From)!;
        if (Directory.Exists(folder)) Aside(job, n, p.From, p.To);
        var aside = Directory.Exists(Path.GetDirectoryName(p.To)) ? Aside(job, n, p.To, p.From) : "";
        if (Disk.Stamp(p.To) is not { } there || !Disk.Fits(p.To, p.Stamp) && !Disk.Fits(p.To, p.Was)) return;
        if (File.Exists(p.From))
        {
            // The power went before the second one was let go. Whatever else lies there came later and isn't movo's
            if (Disk.SameFile(p.From, p.To)) Disk.LetGo(p.To, p.From, aside);
            // The one from before is still there as it was, so nobody has to compare the copy
            else if (wait is not null && wait.From == p.From && Disk.Fits(p.From, wait.Was, sure: true)) Disk.Delete(p.To, there);
            else if (await Disk.SameContent(p.From, p.To, cancel)) Disk.Delete(p.To, there);
            else throw new Problem("there", $"There is another file at {p.From} now.");
            return;
        }

        Directory.CreateDirectory(folder);
        if (Disk.OneDisk(p.To, folder)) { File.Move(p.To, p.From); return; }
        var part = Part(job, n, p.From);
        if (File.Exists(part)) File.Delete(part);
        await Disk.Copy(p.To, part, cancel: cancel);
        between.Here($"copied back {n}");
        File.Move(part, p.From);
        between.Here($"renamed back {n}");
        Disk.Delete(p.To, there);
    }

    /// <summary>Whether one of these isn't compared yet with what it came from.</summary>
    public Task<bool> Waits(IReadOnlyCollection<string> paths, CancellationToken cancel) => db.Set<Copied>().AnyAsync(c => paths.Contains(c.Path) && c.Kept == null, cancel);

    async Task<IReadOnlyList<string>> Roots(CancellationToken cancel) => [.. (await library.Folders(cancel)).Select(f => f.Path)];

    /// <summary>Removes folders that are empty now, up to the library folder. A link to a folder isn't one: deleting it takes the link away, however full the folder is.</summary>
    public static void Tidy(string? folder, IReadOnlyList<string> roots)
    {
        while (folder is not null && roots.Any(r => Disk.Inside(folder, r)) && !roots.Any(r => Disk.Inside(r, folder)) && new DirectoryInfo(folder).LinkTarget is null)
            try { Directory.Delete(folder); folder = Path.GetDirectoryName(folder); }
            catch (IOException) { return; }
            catch (UnauthorizedAccessException) { return; }
    }
}

static class Text
{
    /// <summary>The way the web shows it: "7.2 GB", "16 GB", "2.1 TB".</summary>
    public static string Size(long bytes) => bytes / 1e9 is var n && n >= 1000 ? $"{n / 1000:0.0} TB" : n < .095 ? $"{Math.Max(1, Math.Round(n * 1000))} MB" : n < 10 ? $"{n:0.0} GB" : $"{Math.Round(n)} GB";
}
