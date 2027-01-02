using Movo.Contracts;
using Microsoft.EntityFrameworkCore;

namespace Movo.Downloads;

/// <summary>
/// Makes room by deleting titles somebody chose. The page only names titles, never files, and the library itself deletes them. What changed since the page was opened stays.
/// The list comes from what the library remembers, because asking the disk about every file takes minutes for a large library. Only the titles on the page are asked about,
/// and before one goes, all of its files are looked at again: they have to be what the list was made from.
/// </summary>
public sealed class MakeRoom(Db db, ILibrary library, ICatalogue catalogue, Filing filing, Spots spots, Turns turns, Bus bus, Live live, FileLoopNudge nudge)
{
    /// <summary>How many titles one press can take, and one part of the list can have.</summary>
    public const int Most = 60;

    public async Task<RoomView> Look(CancellationToken cancel, int skip = 0, int take = 12)
    {
        var (tight, all, quiet) = await Fullest(cancel);
        // An empty list would say that nothing can go. The page asks again by itself, and by then a disk that was asleep is often there
        if (tight is null) return quiet is null ? new(null, []) : throw new Problem("disk", quiet, status: 503);
        var tagger = await filing.Tagger(cancel);
        var busy = await Busy(cancel);
        var page = all.OrderByDescending(h => h.Size).ThenByDescending(h => h.AddedAt).ThenBy(h => h.TitleId, StringComparer.Ordinal).Skip(Math.Max(0, skip)).Take(Math.Clamp(take, 1, Most)).ToArray();
        var known = await catalogue.Known([.. page.Select(h => h.TitleId)], cancel);
        var folders = await library.Folders(cancel);
        var asked = page.Select(h => Task.Run(() => Ask(h, tight, cancel), cancel)).ToArray();
        await Task.WhenAny(Task.WhenAll(asked), Task.Delay(spots.Patience * 3, cancel));
        cancel.ThrowIfCancellationRequested();
        var held = await library.Of([.. page.Select(h => h.TitleId)], cancel);
        var titles = new List<RoomTitle>();
        foreach (var (h, answer) in page.Zip(asked))
        {
            var title = Storage.Ref(h.TitleId, known, h.Files[0], folders);
            var said = answer.IsCompletedSuccessfully ? answer.Result : null;
            var tags = known.GetValueOrDefault(h.TitleId) is { } brief && held.GetValueOrDefault(h.TitleId) is { } holding ? tagger(brief, holding.Outline()) : [];
            titles.Add(new(title, h.Size, string.Join(", ", tags.Where(t => t is not "hdr" && Tags.Quality.Contains(t)).Select(Tags.Name)), h.AddedAt, said is { Split: false } ? said.Free : 0,
                busy.Contains(h.TitleId) ? "movo is putting files of it in place right now" : said is null ? "The disk didn't answer in time, so movo doesn't know what deleting it frees" : said.Lost ? "movo can't find its files right now" : said.Split ? "Part of it is on another disk. Delete it on its own page"
                    : said.Free == 0 ? "Deleting it frees nothing, because a download app still shares the same file" : null, said?.Mark ?? ""));
        }

        return new(tight.Free, titles) { Total = all.Length, Size = all.Sum(h => h.Size), Path = tight.Path };
    }

    sealed record Said(string Mark, long Free = 0, bool Split = false, bool Lost = false);

    /// <summary>What only the disk knows of one title.</summary>
    async Task<Said> Ask(Sized h, OneDisk tight, CancellationToken cancel)
    {
        var (mark, paths) = (Mark(h.Files), h.Files.Select(f => f.Path).ToArray());
        if (Lost(paths)) return new(mark, Lost: true);
        if (Split(paths, tight)) return new(mark, Split: true);
        var free = (await library.Frees([h.TitleId], cancel)).GetValueOrDefault(h.TitleId);
        return new(mark, free, Lost: free == 0 && !paths.All(Path.Exists));
    }

    /// <summary>Deletes one title after the other. When it stops halfway, the answer says what is gone and what isn't, and the freed room is measured.</summary>
    public async Task<RoomDone> Take(IReadOnlyList<RoomPick> picks, CancellationToken cancel)
    {
        picks = [.. picks.DistinctBy(p => p.TitleId)];
        if (picks.Count > Most) throw new Problem("many", $"That's more than {Most} titles at once. Delete some of them first, then the others.");
        using var turn = await turns.Take("room", cancel: cancel);
        var (tight, _, quiet) = await Fullest(cancel);
        var before = tight is null ? null : Disk.Free(tight.Path);
        var again = false;
        var busy = await Busy(cancel);
        var known = await catalogue.Known([.. picks.Select(p => p.TitleId)], cancel);
        var (gone, kept) = (new List<string>(), new List<RoomKept>());
        foreach (var pick in picks)
        {
            var name = known.GetValueOrDefault(pick.TitleId)?.Name ?? "A title";
            var h = await library.Of(pick.TitleId, CancellationToken.None);
            var why = h is not { Files.Count: > 0 } ? "It isn't in the library any more." : busy.Contains(pick.TitleId) ? "movo is putting files of it in place right now." : Lost(h.Files.Select(f => f.Path)) ? "movo can't find its files right now." : tight is null ? quiet ?? "movo can't find its files right now." : Split(h.Files.Select(f => f.Path), tight) ? "Part of it is on another disk. Delete it on its own page." : null;
            // The list was made from what the library remembered. What is on the disk now has to be exactly that
            if (why is null && Now(await library.Sizes([pick.TitleId], CancellationToken.None)) != pick.Seen) (why, again) = (Changed(h!), true);
            if (why is null)
            {
                // From the first one on this goes to its end, also when the page is closed
                try
                {
                    var done = await library.Remove(pick.TitleId, new Shown(h!.Files.Count, h.Files.Sum(f => f.Size)), CancellationToken.None);
                    if (done.Kept.Count == 0) { gone.Add(name); continue; }
                    why = string.Join(' ', done.Kept.GroupBy(k => k.Why).Select(g => $"{string.Join(", ", g.Take(3).Select(k => Path.GetFileName(k.Path)))}{(g.Count() > 3 ? $" and {g.Count() - 3} more" : "")}: {g.Key}"));
                }
                catch (Problem p) { why = p.Code == "changed" ? await library.Of(pick.TitleId, CancellationToken.None) is { Files.Count: > 0 } other ? Changed(other) : "It isn't in the library any more." : p.Message; }
            }

            kept.Add(new(name, why));
        }

        var freed = before is { } was && Disk.Free(tight!.Path) is { } now ? Math.Max(0, now - was) : 0;
        // Requests that waited for room look again
        if (gone.Count > 0) await bus.Say(new DownloadFreed("", ""), CancellationToken.None);
        nudge.Now();
        // The list keeps showing what the library remembers, so it has to learn what is there now
        if (again) library.LookAgain();
        await live.Changed("library", "downloads", "requests", "health");
        return new(freed, gone, kept);
    }

    static string Changed(Holding h) => $"It changed since you opened this list and is {Text.Size(h.Files.Sum(f => f.Size))} now. Look at it again.";

    /// <summary>A title as the library remembers it.</summary>
    sealed record Sized(string TitleId, IReadOnlyList<SizedFile> Files)
    {
        public long Size { get; } = Files.Sum(f => f.Size);
        public DateTimeOffset AddedAt { get; } = Files.Max(f => f.AddedAt);
    }

    /// <summary>The fullest disk with a library folder, and what lies on it. Deleting something on another one doesn't help. Quiet says why there is none, when the library has titles.</summary>
    async Task<(OneDisk? Disk, Sized[] All, string? Quiet)> Fullest(CancellationToken cancel)
    {
        var (folders, files) = (await library.Folders(cancel), (await library.Sizes(cancel: cancel)).Where(f => f.TitleId is not null).ToList());
        var layout = await spots.Look(folders, [], files);
        var tight = folders.Select(f => layout.Of(f.Path)).OfType<OneDisk>().Where(d => d.State is DiskState.Fine or DiskState.Unknown).MinBy(d => d.Free ?? long.MaxValue);
        if (tight is null) return (null, [], files.Count == 0 ? null : layout.Disks.Any(d => d.State is DiskState.Silent) ? "The disk with your library didn't answer in time. It may have been asleep. Try again in a moment." : "movo can't find the folders of your library right now. Is the disk connected?");
        return (tight, [.. files.GroupBy(f => f.TitleId!).Where(g => g.Any(f => ReferenceEquals(layout.Of(f), tight))).Select(g => new Sized(g.Key, [.. g]))], null);
    }

    /// <summary>The library remembers a title until it looks again, and its folder may be gone since then.</summary>
    static bool Lost(IEnumerable<string> files) => !files.Select(Path.GetDirectoryName).Distinct(StringComparer.Ordinal).All(Directory.Exists);

    /// <summary>
    /// The library deletes a title whole, and nobody agreed to lose what lies on another disk to make room on this one. The disk itself is asked, for every folder of the title.
    /// </summary>
    static bool Split(IEnumerable<string> files, OneDisk tight) => !files.Select(Path.GetDirectoryName).Distinct(StringComparer.Ordinal).All(at => tight.Spots.Exists(s => Disk.OneDisk(Path.Combine(at!, "x"), s.Path)));

    async Task<HashSet<string>> Busy(CancellationToken cancel) =>
        [.. (await db.Set<Job>().AsNoTracking().Where(j => j.Stage == Stage.Placing || j.Stage == Stage.Placed).ToListAsync(cancel)).SelectMany(j => new[] { j.Real.Id, j.Before }).OfType<string>()];

    /// <summary>Which files somebody saw, as the library remembers them. Another file in the place of one makes another mark, and so does one that was written again.</summary>
    static string Mark(IEnumerable<SizedFile> files) => Ids.Hash(string.Join('|', files.OrderBy(f => f.Path, StringComparer.Ordinal).Select(f => $"{f.Path}:{f.Size}:{f.ChangedAt.ToUnixTimeMilliseconds()}{(Filing.IsDisc(f.Path) ? $":{Disk.FolderStamp(f.Path)}" : "")}")));

    /// <summary>The same mark from what is on the disk at this moment. A disc has no size and no time of its own, so its files are looked at both times.</summary>
    static string Now(IEnumerable<SizedFile> files) => Mark(files.Select(f => Filing.IsDisc(f.Path) ? f : Real(f.Path) is { Exists: true } now ? f with { Size = now.Length, ChangedAt = new(now.LastWriteTimeUtc, TimeSpan.Zero) } : f with { Size = -1 }));

    /// <summary>The library remembers the film a link leads to, and not the link.</summary>
    static FileInfo Real(string path) => new FileInfo(path) is { LinkTarget: not null } link ? link.ResolveLinkTarget(true) as FileInfo ?? link : new(path);
}
