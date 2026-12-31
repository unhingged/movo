using System.Collections.Concurrent;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>A folder movo uses, and what the disk behind it said.</summary>
public sealed record Spot(string Path, DiskState State, string? Number = null, bool Sure = false, long? Free = null, long? Total = null)
{
    /// <summary>
    /// Two folders on one disk. The same number says so. Where numbers say little, the same size and the same free room do: a container sees every folder it was given as a disk of
    /// its own. Something may be written between two looks, so the free room may differ a little.
    /// </summary>
    public bool With(Spot other) => State == other.State && (State is DiskState.Gone or DiskState.Silent || Number is not null && Number == other.Number
        || !Sure && !other.Sure && State is DiskState.Fine && Total == other.Total && Math.Abs(Free!.Value - other.Free!.Value) < 100_000_000);
}

/// <summary>One disk with the folders movo uses on it. When several aren't there right now, nobody can say which were together, so they are one.</summary>
public sealed class OneDisk(Spot first)
{
    public List<Spot> Spots { get; } = [first];
    public DiskState State => first.State;
    public long? Free => first.Free;
    public long? Total => first.Total;
    public string Path => first.Path;
}

/// <summary>
/// Asks the disks how full they are. Only the folders themselves are asked and never what is in them, all at the same moment, and each for a short time:
/// a disk in the network that is asleep would hold up all the others.
/// </summary>
public sealed class Spots(DiskNames names)
{
    /// <summary>How long a disk has to answer.</summary>
    public TimeSpan Patience { get; set; } = TimeSpan.FromSeconds(2.5);

    readonly ConcurrentDictionary<string, Task<Spot>> asked = new(StringComparer.Ordinal);

    /// <summary>What is free on the disk of this folder and how large it is. Null when nobody can tell.</summary>
    public Func<string, (long Free, long Total)?> Room { get; set; } = Drives.Room;

    /// <summary>Where a disk begins, for folders inside a library folder that are another disk, and for what a link leads to.</summary>
    IReadOnlyList<string> Starts() => [.. names.All().Select(d => d.Path), .. Disk.OtherDisk.Value is { } other ? [other] : Array.Empty<string>()];

    /// <param name="folders">The library's folders, whatever is in them.</param>
    /// <param name="more">Other folders movo uses. A null is one nobody chose.</param>
    /// <param name="files">Only those behind a link are looked at, for where they really are.</param>
    public async Task<Layout> Look(IReadOnlyList<LibraryFolder> folders, IEnumerable<string?> more, IReadOnlyList<SizedFile> files)
    {
        var starts = Starts();
        var inner = folders.ToDictionary(f => f.Id, f => starts.Where(s => Disk.Inside(s, f.Path) && !Disk.Inside(f.Path, s)).OrderByDescending(s => s.Length).ToArray());
        var away = files.Where(f => f.Lies is not null).Select(f => Path.GetDirectoryName(f.Lies)!).Distinct(StringComparer.Ordinal).ToDictionary(d => d, d => starts.Where(s => Disk.Inside(d, s)).MaxBy(s => s.Length) ?? d, StringComparer.Ordinal);
        var gone = folders.Where(f => f.Away).Select(f => f.Path).ToHashSet(StringComparer.Ordinal);
        var spots = await Task.WhenAll(folders.Select(f => f.Path).Concat(more.OfType<string>()).Concat(inner.Values.SelectMany(i => i)).Concat(away.Values).Distinct(StringComparer.Ordinal).Select(p => gone.Contains(p) ? Task.FromResult(new Spot(p, DiskState.Gone)) : Ask(p)));
        var disks = new List<OneDisk>();
        foreach (var spot in spots)
            if (disks.Find(d => d.Spots.Exists(spot.With)) is { } same) same.Spots.Add(spot);
            else disks.Add(new(spot));
        var at = disks.SelectMany(d => d.Spots.Select(s => (s.Path, Disk: d))).ToDictionary(x => x.Path, x => x.Disk, StringComparer.Ordinal);
        return new(disks, at, folders.ToDictionary(f => f.Id, f => new Layout.Home(at[f.Path], [.. inner[f.Id].Select(i => (Path.TrimEndingDirectorySeparator(i) + Path.DirectorySeparatorChar, at[i]))])), away.ToDictionary(a => a.Key, a => at[a.Value], StringComparer.Ordinal));
    }

    async Task<Spot> Ask(string path)
    {
        // Whoever comes while a sleeping disk is still being asked waits for the same answer, so no thread gets lost with every look
        var asking = asked.GetOrAdd(path, p => Task.Run(() => One(p)));
        try { return await asking.WaitAsync(Patience); }
        catch (TimeoutException) { return new(path, DiskState.Silent); }
        finally { if (asking.IsCompleted) asked.TryRemove(new(path, asking)); }
    }

    Spot One(string path)
    {
        try
        {
            if (!Directory.Exists(path)) return new(path, DiskState.Gone);
            var which = Disk.Which(path);
            return Room(path) is { Total: > 0 } room ? new(path, DiskState.Fine, which?.Number, which?.Sure == true, room.Free, room.Total) : new(path, DiskState.Unknown, which?.Number, which?.Sure == true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return new(path, DiskState.Unknown); }
    }
}

/// <summary>Which file is on which disk, from the names alone.</summary>
public sealed class Layout(IReadOnlyList<OneDisk> disks, IReadOnlyDictionary<string, OneDisk> at, IReadOnlyDictionary<string, Layout.Home> homes, IReadOnlyDictionary<string, OneDisk> away)
{
    public sealed record Home(OneDisk Disk, IReadOnlyList<(string Start, OneDisk Disk)> Inner);

    public IReadOnlyList<OneDisk> Disks => disks;

    /// <summary>The disk of a folder movo uses. Null for one that nobody chose.</summary>
    public OneDisk? Of(string? folder) => folder is null ? null : at.GetValueOrDefault(folder);

    /// <summary>Null for a file whose folder isn't the library's any more.</summary>
    public OneDisk? Of(SizedFile file)
    {
        if (file.Lies is not null) return away.GetValueOrDefault(Path.GetDirectoryName(file.Lies)!);
        if (!homes.TryGetValue(file.FolderId, out var home)) return null;
        foreach (var (start, disk) in home.Inner)
            if (file.Path.StartsWith(start, StringComparison.Ordinal)) return disk;
        return home.Disk;
    }
}

/// <summary>
/// Finds files that are one file with two names, so they count once. Only what has the same size and the same time can be one, which is nearly nothing, so only that is asked about.
/// </summary>
public sealed class Twins
{
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(2);
    readonly ConcurrentDictionary<(string, string, long, DateTimeOffset), bool> known = new();

    /// <summary>Which of these files are another name of one that is counted already.</summary>
    public async Task<HashSet<SizedFile>> Second(IReadOnlyList<SizedFile> files)
    {
        var second = new HashSet<SizedFile>(ReferenceEqualityComparer.Instance);
        var alike = files.Where(f => f.Size > 0).GroupBy(f => (f.Size, f.ChangedAt)).Where(g => g.Skip(1).Any()).Select(g => g.OrderBy(f => f.Path, StringComparer.Ordinal).ToArray()).ToList();
        if (alike.Count == 0) return second;
        if (known.Count > 100_000) known.Clear();
        var pairs = alike.SelectMany(g => g.Skip(1).Select(f => (A: g[0], B: f))).Where(p => !known.ContainsKey(Key(p.A, p.B))).ToList();
        // What isn't answered in time is taken for one file, as it nearly always is, and is known at the next look
        if (pairs.Count > 0) await Task.WhenAny(Task.Run(() => Parallel.ForEach(pairs, new ParallelOptions { MaxDegreeOfParallelism = 8 }, p => known[Key(p.A, p.B)] = Same(p.A.Path, p.B.Path))), Task.Delay(Patience));
        foreach (var group in alike)
            foreach (var f in group.Skip(1))
                if (known.GetValueOrDefault(Key(group[0], f), true)) second.Add(f);
        return second;
    }

    static (string, string, long, DateTimeOffset) Key(SizedFile a, SizedFile b) => (a.Path, b.Path, a.Size, a.ChangedAt);

    static bool Same(string a, string b)
    {
        try { return Disk.SameFile(a, b); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }
}
