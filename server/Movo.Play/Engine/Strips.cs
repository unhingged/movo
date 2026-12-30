using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// The small pictures of a film that somebody sees while they look for a place, as sheets in movo's data folder. One film at a time, gently, from key pictures only, and a few places at once: for
/// each of them ffmpeg jumps there and reads one picture, so even a very large file costs little. The folder of a film is called after its path, size and time. So a film that changed gets new
/// ones, and there is nothing to write down anywhere else. strip.json is written last, and without it a film isn't done.
/// </summary>
sealed class Strips
{
    const double Every = 10;
    const int Wide = 320, High = 180, Across = 5, Down = 5, Sheet = Across * Down, Frame = Wide * High * 3 / 2;
    /// <summary>Eight hours. Longer ones get as many, further apart.</summary>
    const int Most = 2880;
    /// <summary>Nothing came from so many places one after the other. This file is broken, or ffmpeg can't read its pictures.</summary>
    const int Enough = 25;
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(60);

    readonly ConcurrentDictionary<string, Done> done = new(StringComparer.Ordinal);
    readonly LinkedList<string> asked = new();
    readonly Programs programs;
    readonly Films films;
    readonly Shelf shelf;
    readonly Abilities abilities;
    readonly TimeProvider clock;
    readonly ILogger<Strips> log;
    readonly long most;
    readonly DataFolder data;

    /// <summary>What strip.json says. Count is 0 for a film that can't have any. Of is the path without saying it, Bytes the size of all sheets.</summary>
    internal sealed record Done(double Every, int Wide, int High, int Across, int Down, int Count, long Bytes, string Of)
    {
        [System.Text.Json.Serialization.JsonIgnore] public long UsedAt { get; set; }
    }

    public Strips(DataFolder data, IConfiguration settings, Programs programs, Films films, Shelf shelf, Abilities abilities, TimeProvider clock, ILogger<Strips> log)
    {
        (this.data, this.programs, this.films, this.shelf, this.abilities, this.clock, this.log, Folder) = (data, programs, films, shelf, abilities, clock, log, data.In("strips"));
        // A film of two hours takes 7 MB in 1080p and 14 MB in 4K. 0 is none at all
        most = settings.GetValue<long?>("Play:StripRoom") ?? 5L << 30;
        try
        {
            if (Directory.Exists(Folder))
                foreach (var one in new DirectoryInfo(Folder).EnumerateDirectories())
                    if (Read(Path.Combine(one.FullName, "strip.json")) is { } said) done[one.Name] = said;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning("The small pictures from before can't be read"); }
    }

    public string Folder { get; }
    public long Size => done.Values.Sum(d => d.Bytes);

    /// <summary>Somebody started this one, so it is next.</summary>
    public event Action<string>? Asked;

    /// <summary>Nothing more by itself: the folder is full, or the disk nearly is.</summary>
    public bool Full => most <= 0 || Size >= most || Drives.Room(data.Path) is { Free: < 5L << 30 };

    // ---------- What is there ----------

    /// <summary>Null when the file isn't there.</summary>
    static string? Name(string path)
    {
        try { return new FileInfo(path) is { Exists: true } f ? Ids.Hash($"{path}\n{f.Length}\n{f.LastWriteTimeUtc.Ticks}")[..32] : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    static string Of(string path) => Ids.Hash(path)[..32];

    static Done? Read(string path)
    {
        try { return File.Exists(path) && JsonSerializer.Deserialize<Done>(File.ReadAllText(path), Json.Options) is { Every: > 0, Across: > 0, Down: > 0, Count: >= 0 } d ? d with { UsedAt = File.GetLastWriteTimeUtc(path).Ticks } : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or NotSupportedException) { return null; }
    }

    /// <summary>Those of this film, at an address below the one of the film itself. Null while they aren't made.</summary>
    public PlayStrip? Of(string path, string token) =>
        Name(path) is { } name && done.TryGetValue(name, out var d) && d.Count > 0 ? new($"/api/play/s/{token}/strip", d.Every, d.Wide, d.High, d.Across, d.Down, d.Count) : null;

    /// <summary>The file of one sheet, or null. The number comes from outside, and everything else from here.</summary>
    public string? One(string path, int n) =>
        Name(path) is { } name && done.TryGetValue(name, out var d) && n >= 0 && n < (d.Count + d.Across * d.Down - 1) / (d.Across * d.Down) && Path.Combine(Folder, name, Numbered(n)) is var file && File.Exists(file) ? file : null;

    static string Numbered(int n) => n.ToString(CultureInfo.InvariantCulture) + ".jpg";

    /// <summary>Whether something is still to do for this file.</summary>
    public bool Lacks(string path) => Name(path) is { } name && !done.ContainsKey(name);

    public void First(string path)
    {
        if (most <= 0 || Name(path) is not { } name) return;
        if (done.TryGetValue(name, out var d))
        {
            d.UsedAt = clock.GetUtcNow().UtcTicks;
            try { File.SetLastWriteTimeUtc(Path.Combine(Folder, name, "strip.json"), clock.GetUtcNow().UtcDateTime); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
            return;
        }

        lock (asked)
        {
            asked.Remove(path);
            asked.AddFirst(path);
            while (asked.Count > 20) asked.RemoveLast();
        }

        Asked?.Invoke(path);
    }

    /// <summary>What somebody watches or has just watched. It stays in the row until it is done, because a conversion may come between.</summary>
    public string? Next()
    {
        lock (asked) return asked.First?.Value;
    }

    /// <summary>It can't be done now. It comes again when somebody starts it again.</summary>
    public void Leave(string path) { lock (asked) asked.Remove(path); }

    // ---------- Making them ----------

    /// <summary>True when there are small pictures now. Broken off in the middle, the finished sheets stay, and it goes on from there next time.</summary>
    public async Task<bool> Make(string path, CancellationToken cancel)
    {
        var (name, made) = (Name(path), false);
        if (name is not null && !done.ContainsKey(name))
        {
            made = await Make(path, name, cancel);
            if (made) Shrink(name);
        }

        lock (asked) asked.Remove(path);
        return made;
    }

    async Task<bool> Make(string path, string name, CancellationToken cancel)
    {
        var folder = Path.Combine(Folder, name);
        // Not for good: a slow disk can be the reason, and whoever runs movo may repair the file
        if (await films.Of(path, cancel) is not { } f) return false;
        if (f.Picture.Under is Light.DolbyVision || f.Picture.Width * (long)f.Picture.Height is <= 0 or > Making.MostPoints) return Finish(folder, name, path, Every, 0);
        var calm = f.Picture.Under is not Light.Normal;
        if (calm) shelf.Lay(Colours.File(f.Picture.Under is Light.Hlg), () => Colours.Table(f.Picture.Under is Light.Hlg));
        var zscale = calm && (await abilities.Of(cancel)).Zscale;
        // Only where the file has a list of them. Otherwise ffmpeg looks for the next one from there
        var keys = f.Form is "matroska" or "mov" ? await films.Cuts(path, f, cancel) : [];
        var every = Math.Max(Every, Math.Ceiling(f.Shown / Most));
        var (count, nothing) = (Math.Max(1, (int)Math.Ceiling(f.Shown / every)), 0);
        Directory.CreateDirectory(folder);
        var last = new byte[Frame];
        last.AsSpan(Wide * High).Fill(128);
        for (var sheet = 0; sheet * Sheet < count; sheet++)
        {
            var file = Path.Combine(folder, Numbered(sheet));
            if (File.Exists(file)) continue;
            var (here, points) = (Math.Min(Sheet, count - sheet * Sheet), new MemoryStream());
            for (var row = 0; row < here; row += Across)
            {
                var places = Enumerable.Range(sheet * Sheet + row, Math.Min(Across, here - row)).Select(n => Near(n * every)).ToList();
                var all = await Take(places, 60);
                if (all.Length == places.Count * Frame) (last, nothing) = (all[^Frame..], 0);
                else
                {
                    // One of them is damaged. Each by itself, so no picture gets to the place of another
                    using var some = new MemoryStream();
                    foreach (var place in places)
                    {
                        if (await Take([place], 20) is { Length: Frame } one) (last, nothing) = (one, 0);
                        else if (++nothing >= Enough) return Finish(folder, name, path, every, 0);
                        some.Write(last);
                    }

                    all = some.ToArray();
                }

                points.Write(all);
            }

            var raw = Path.Combine(folder, "points");
            await File.WriteAllBytesAsync(raw, points.ToArray(), cancel);
            var jpg = await Run(Making.Sheet(raw, Wide, High, Across, (here + Across - 1) / Across), raw, Patience);
            File.Delete(raw);
            if (jpg.Length == 0) throw new IOException("The sheet is empty.");
            await File.WriteAllBytesAsync(file + ".part", jpg, cancel);
            File.Move(file + ".part", file, true);
        }

        return Finish(folder, name, path, every, count);

        // The nearest place where a picture stands alone, and a little behind it, because ffmpeg lands at the one before
        double Near(double at)
        {
            if (keys.Count == 0 || at <= 0) return at;
            var next = 0;
            for (var (low, high) = (0, keys.Count); low < high;)
                if (keys[next = (low + high) / 2] < at) low = ++next;
                else high = next;
            next = Math.Min(next, keys.Count - 1);
            if (next > 0 && at - keys[next - 1] < keys[next] - at || keys[next] >= f.Shown) next = Math.Max(0, next - 1);
            return keys[next] + (next + 1 < keys.Count ? Math.Min(0.15, (keys[next + 1] - keys[next]) / 2) : 0.05);
        }

        async Task<byte[]> Take(IReadOnlyList<double> places, double patience) => await Run(Making.Small(path, f, places, keys.Count > 0 ? 1 : 20, Wide, High, zscale), path, TimeSpan.FromSeconds(patience));

        async Task<byte[]> Run(string[] arguments, string about, TimeSpan patience)
        {
            using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            time.CancelAfter(patience);
            await using var one = programs.Ffmpeg(arguments, true);
            using var all = new MemoryStream();
            try
            {
                var part = new byte[81920];
                // Never more than was asked for, whatever a file makes ffmpeg write
                for (int n; all.Length <= Sheet * Frame && (n = await one.Out.ReadAsync(part, time.Token)) > 0;) all.Write(part, 0, n);
                if (await one.Ended(time.Token) == 0) return all.ToArray();
            }
            catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { }

            log.LogDebug("Small pictures: {Trouble}", one.Trouble(about));
            return [];
        }
    }

    bool Finish(string folder, string name, string path, double every, int count)
    {
        // It was replaced while this worked
        if (Name(path) != name)
        {
            Clear(folder);
            return false;
        }

        Directory.CreateDirectory(folder);
        if (count == 0) foreach (var old in Directory.EnumerateFiles(folder)) File.Delete(old);
        var said = new Done(every, Wide, High, Across, Down, count, new DirectoryInfo(folder).EnumerateFiles("*.jpg").Sum(f => f.Length), Of(path)) { UsedAt = clock.GetUtcNow().UtcTicks };
        var file = Path.Combine(folder, "strip.json");
        File.WriteAllText(file + ".part", JsonSerializer.Serialize(said, Json.Options));
        File.Move(file + ".part", file, true);
        done[name] = said;
        return count > 0;
    }

    // ---------- Clearing away ----------

    /// <summary>Those that nobody has used for the longest time make room. Never the one that was just made.</summary>
    void Shrink(string keep)
    {
        if (Size is var size && size <= most) return;
        foreach (var (name, d) in done.Where(d => d.Key != keep && d.Value.Count > 0).OrderBy(d => d.Value.UsedAt).ToList())
        {
            if (size <= most * 9 / 10) return;
            size -= d.Bytes;
            Forget(name);
        }
    }

    /// <summary>
    /// What belongs to no film of the library any more goes, and what was begun for one that changed. Paths are all files of the library. One whose disk is away can't be looked at, and its small
    /// pictures wait for it.
    /// </summary>
    public void Sweep(IReadOnlyCollection<string> paths)
    {
        if (paths.Count == 0 || !Directory.Exists(Folder)) return;
        var (names, away) = (new HashSet<string>(StringComparer.Ordinal), new HashSet<string>(StringComparer.Ordinal));
        foreach (var path in paths)
            if (Name(path) is { } name) names.Add(name);
            else away.Add(Of(path));
        foreach (var name in new DirectoryInfo(Folder).EnumerateDirectories().Select(d => d.Name).ToList())
            if (!names.Contains(name) && !(done.TryGetValue(name, out var d) && away.Contains(d.Of))) Forget(name);
    }

    void Forget(string name)
    {
        done.TryRemove(name, out _);
        Clear(Path.Combine(Folder, name));
    }

    static void Clear(string folder)
    {
        try { if (Directory.Exists(folder)) Directory.Delete(folder, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
