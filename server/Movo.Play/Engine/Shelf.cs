namespace Movo.Play;

/// <summary>One finished part on the disk.</summary>
sealed class Part(string path, long size, Action forget)
{
    public string Path => path;
    public long Size => size;
    public Action Forget => forget;
    public long UsedAt { get; set; }
}

/// <summary>
/// The temporary folder for parts of films. It never gets larger than its limit: what was used the longest ago goes first, and is made again when somebody goes back there. It is emptied when
/// movo starts.
/// </summary>
sealed class Shelf
{
    readonly HashSet<Part> all = [];
    readonly TimeProvider clock;
    readonly long most;
    long size;

    public Shelf(DataFolder data, IConfiguration settings, TimeProvider clock, ILogger<Shelf> log)
    {
        // Always a folder of its own, because it is emptied. Somebody may name one that holds other things
        (this.clock, Folder) = (clock, settings["Play:Folder"] is { Length: > 0 } other ? Path.Combine(Path.GetFullPath(other), "movo-parts") : data.In("play"));
        try { if (Directory.Exists(Folder)) Directory.Delete(Folder, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning("Parts of films from the last time couldn't be cleared away"); }

        // When movo can't write in its own folder it still starts, to say so. Each film makes its folder again in Place
        try { Directory.CreateDirectory(Folder); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning("The folder for parts of films can't be made"); }

        // Ten gigabytes, and never more than a quarter of what is free
        var free = 0L;
        try { free = new DriveInfo(Folder).AvailableFreeSpace; }
        catch (Exception e) when (e is IOException or ArgumentException or UnauthorizedAccessException) { }
        most = settings.GetValue<long?>("Play:Room") ?? Math.Min(10L << 30, Math.Max(1L << 30, free / 4));
    }

    public string Folder { get; }
    public long Size { get { lock (all) return size; } }

    public string Place(string show)
    {
        var folder = Path.Combine(Folder, show);
        Directory.CreateDirectory(folder);
        return folder;
    }

    /// <summary>Something small that ffmpeg reads, made once. It isn't a part of a film, so it never has to go.</summary>
    public void Lay(string name, Func<string> what)
    {
        var path = Path.Combine(Folder, name);
        if (File.Exists(path)) return;
        Directory.CreateDirectory(Folder);
        // Two may do this at the same time, and nobody may read half of it
        var fresh = $"{path}.{Guid.NewGuid():N}";
        File.WriteAllText(fresh, what());
        File.Move(fresh, path, true);
    }

    public void Put(Part part)
    {
        List<Part> old = [];
        lock (all)
        {
            part.UsedAt = clock.GetTimestamp();
            if (all.Add(part)) size += part.Size;
            if (size > most)
                foreach (var one in all.OrderBy(p => p.UsedAt).ToList())
                {
                    if (size <= most * 9 / 10 || one == part) break;
                    all.Remove(one);
                    size -= one.Size;
                    old.Add(one);
                }
        }

        foreach (var one in old)
        {
            one.Forget();
            Clear(one.Path);
        }

        _ = Task.Run(() => Through(part.Path));
    }

    readonly SemaphoreSlim through = new(1);

    /// <summary>
    /// Brings a part to the disk as soon as it is whole, after the player may have it already. Left to Linux, the parts of half a minute lie in memory, and whoever saves something then waits until
    /// they are written: eight seconds on a disk with 20 MB a second, and one second this way (<see cref="Writeout"/>).
    /// </summary>
    async Task Through(string path)
    {
        await through.WaitAsync();
        try { Writeout.All(path); }
        finally { through.Release(); }
    }

    public void Used(Part part) { lock (all) part.UsedAt = clock.GetTimestamp(); }

    /// <summary>Somebody has stopped watching.</summary>
    public void Drop(string show)
    {
        var folder = Path.Combine(Folder, show);
        lock (all)
            foreach (var part in all.Where(p => Path.GetDirectoryName(p.Path) == folder).ToList())
            {
                all.Remove(part);
                size -= part.Size;
            }

        try { Directory.Delete(folder, true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    static void Clear(string path)
    {
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
