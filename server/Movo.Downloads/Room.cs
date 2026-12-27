using Movo.Contracts;
using Microsoft.EntityFrameworkCore;

namespace Movo.Downloads;

/// <summary>
/// Makes room by deleting titles somebody chose. The page only names titles, never files, and the library itself deletes them. What changed since the page was opened stays.
/// </summary>
public sealed class MakeRoom(Db db, ILibrary library, ICatalogue catalogue, Filing filing, Turns turns, Bus bus, Live live, FileLoopNudge nudge)
{
    const int Most = 12;

    public async Task<RoomView> Look(CancellationToken cancel)
    {
        var (tight, all) = await Fullest(cancel);
        if (tight is null) return new(null, []);
        var tagger = await filing.Tagger(cancel);
        var busy = await Busy(cancel);
        var largest = all.OrderByDescending(h => h.Files.Sum(f => f.Size)).ThenByDescending(Added).Take(Most).ToArray();
        var frees = await library.Frees([.. largest.Select(h => h.TitleId)], cancel);
        var known = await catalogue.Known([.. largest.Select(h => h.TitleId)], cancel);
        var titles = new List<RoomTitle>();
        foreach (var h in largest)
        {
            if (known.GetValueOrDefault(h.TitleId) is not { } title) continue;
            var tags = tagger(title, h);
            var free = Split(h, tight) ? 0 : frees.GetValueOrDefault(h.TitleId);
            titles.Add(new(new(title.Id, title.Kind, title.Name, title.Year), h.Files.Sum(f => f.Size), string.Join(", ", tags.Where(t => t is not "hdr" && Tags.Quality.Contains(t)).Select(Tags.Name)), Added(h), free,
                busy.Contains(h.TitleId) ? "movo is putting files of it in place right now" : Split(h, tight) ? "Part of it is on another disk. Delete it on its own page" : free == 0 ? "Deleting it frees nothing, because a download app still shares the same file" : null, Mark(h)));
        }

        return new(Disk.Free(tight), titles);
    }

    /// <summary>Deletes one title after the other. When it stops halfway, the answer says what is gone and what isn't, and the freed room is measured.</summary>
    public async Task<RoomDone> Take(IReadOnlyList<RoomPick> picks, CancellationToken cancel)
    {
        using var turn = await turns.Take("room", cancel: cancel);
        var (tight, _) = await Fullest(cancel);
        var before = tight is null ? null : Disk.Free(tight);
        var busy = await Busy(cancel);
        var known = await catalogue.Known([.. picks.Select(p => p.TitleId)], cancel);
        var (gone, kept) = (new List<string>(), new List<RoomKept>());
        foreach (var pick in picks.DistinctBy(p => p.TitleId).Take(Most))
        {
            var name = known.GetValueOrDefault(pick.TitleId)?.Name ?? "A title";
            var h = await library.Of(pick.TitleId, CancellationToken.None);
            var why = h is not { Files.Count: > 0 } ? "It isn't in the library any more." : busy.Contains(pick.TitleId) ? "movo is putting files of it in place right now." : tight is null || Split(h, tight) ? "Part of it is on another disk. Delete it on its own page." : Mark(h) != pick.Seen ? Changed(h) : null;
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

        var freed = before is { } was && Disk.Free(tight) is { } now ? Math.Max(0, now - was) : 0;
        // Requests that waited for room look again
        if (gone.Count > 0) await bus.Say(new DownloadFreed("", ""), CancellationToken.None);
        nudge.Now();
        await live.Changed("library", "downloads", "requests", "health");
        return new(freed, gone, kept);
    }

    static string Changed(Holding h) => $"It changed since you opened this list and is {Text.Size(h.Files.Sum(f => f.Size))} now. Look at it again.";

    /// <summary>The library folder on the fullest disk, and what lies on that disk. Deleting something on another one doesn't help.</summary>
    async Task<(string? Folder, Holding[] All)> Fullest(CancellationToken cancel)
    {
        var tight = (await library.Folders(cancel)).Where(f => Directory.Exists(f.Path)).MinBy(f => Disk.Free(f.Path) ?? long.MaxValue)?.Path;
        return (tight, tight is null ? [] : [.. (await library.All(cancel)).Where(h => h.Files.Count > 0 && h.Files.Any(f => Path.GetDirectoryName(f.Path) is { } at && Directory.Exists(at) && Disk.OneDisk(f.Path, tight)))]);
    }

    /// <summary>The library deletes a title whole, and nobody agreed to lose what lies on another disk to make room on this one.</summary>
    static bool Split(Holding h, string tight) => !h.Files.All(f => Path.GetDirectoryName(f.Path) is { } at && Directory.Exists(at) && Disk.OneDisk(f.Path, tight));

    async Task<HashSet<string>> Busy(CancellationToken cancel) =>
        [.. (await db.Set<Job>().AsNoTracking().Where(j => j.Stage == Stage.Placing || j.Stage == Stage.Placed).ToListAsync(cancel)).SelectMany(j => new[] { j.Real.Id, j.Before }).OfType<string>()];

    /// <summary>Which files somebody saw. Another file in the place of one makes another mark, and so does one that was written again.</summary>
    static string Mark(Holding h) => Ids.Hash(string.Join('|', h.Files.OrderBy(f => f.Path, StringComparer.Ordinal).Select(f => $"{f.Path}:{f.Size}:{(Filing.IsDisc(f.Path) ? Disk.FolderStamp(f.Path) : Disk.Glance(f.Path))}")));

    static DateTimeOffset? Added(Holding h) => h.Files.Where(f => Path.Exists(f.Path)).Select(f => (DateTimeOffset?)Disk.Came(f.Path)).Max();
}
