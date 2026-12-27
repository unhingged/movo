namespace Movo.Catalogue;

/// <summary>
/// Deletes one film or episode from the disk. It believes nothing the database says: where the file lies, what it is and whose it is are looked at again right
/// before, and whatever is different stays. Why is null when the file is gone, Again asks for a new look at the folder. Folders are all folders of the library.
/// </summary>
sealed class Removing(Disk disk, IReadOnlyList<string> folders)
{
    public sealed record Done(string? Why, long Free = 0, bool Again = false);

    const string Rights = "movo isn't allowed to delete it. Check who owns the folder.";
    static readonly Done Linked = new("It is reached through a link, so movo leaves it alone. Delete it where it really is.");
    static readonly EnumerationOptions Deep = new() { AttributesToSkip = 0, IgnoreInaccessible = false, RecurseSubdirectories = true };

    public Done Take(string root, HeldRow row)
    {
        var (path, disc, home) = (row.Path, Disc.Is(row.Path), Path.GetDirectoryName(row.Path)!);
        if (!Disk.Inside(path, root) || Disk.Same.Equals(path, root)) return new("It isn't in this folder of the library any more.", Again: true);
        try
        {
            if (!Directory.Exists(root)) return new("The disk it is on isn't there right now.");
            if (!Disk.Same.Equals(Walk.Real(path), Path.Combine(Walk.Real(root), Path.GetRelativePath(root, path)))) return Linked;
            if (!Path.Exists(path)) return new("It isn't there any more. movo looks at the folder again.", Again: true);
            if (Directory.Exists(path) != disc) return new("Something else is at its place now. movo looks at it again.", Again: true);
            var parts = disc ? Disc.Parts(home) : [];
            if (parts.Any(p => p.LinkTarget is not null)) return Linked;
            if ((disc ? Disc.Measure(parts) : Disc.Measure(new FileInfo(path))) != (row.Size, row.ChangedAt)) return new("It changed since movo last looked. movo looks at it again, so try again in a minute.", Again: true);
            // Half a disc is no disc, so the rights are looked at before the first file goes
            if (disc && parts.SelectMany(p => Directory.EnumerateDirectories(p.FullName, "*", Deep).Append(p.FullName)).Append(home).Any(f => !disk.CanWrite(f))) return new(Rights);

            var free = disk.Frees(Files(row));
            if (disc) foreach (var p in parts) p.Delete(recursive: true);
            else File.Delete(path);
            Tidy(home, root, Disc.Stem(path));
            return new(null, free);
        }
        catch (UnauthorizedAccessException) { return new(Rights, Again: disc); }
        catch (IOException) { return new("movo couldn't delete it. Another program may be using it.", Again: true); }
    }

    /// <summary>Every file on the disk that is this film or episode.</summary>
    public static IEnumerable<string> Files(HeldRow row) => Disc.Is(row.Path) ? Disc.Parts(Path.GetDirectoryName(row.Path)!).SelectMany(p => Directory.EnumerateFiles(p.FullName, "*", Deep)) : [row.Path];

    /// <summary>The film is gone, so its subtitles go too, and then the folders that are empty. When one of them can't, nothing is lost.</summary>
    void Tidy(string home, string root, string stem)
    {
        try
        {
            var files = Directory.GetFiles(home);
            var others = files.Where(Walk.IsVideo).Select(Disc.Stem).ToList();
            foreach (var f in files.Where(f => Names.IsBeside(Path.GetFileName(f), stem) && !others.Any(o => Names.IsBeside(Path.GetFileName(f), o)) && new FileInfo(f).LinkTarget is null)) File.Delete(f);
            // A folder of the library stays, also one inside another that movo hasn't looked at yet, or one that is reached by another way
            var stay = folders.Append(root).Select(f => Walk.Real(f)).ToHashSet(Disk.Same);
            for (var up = home; Disk.Inside(up, root) && !stay.Contains(Walk.Real(up)); up = Path.GetDirectoryName(up)!) Directory.Delete(up);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
