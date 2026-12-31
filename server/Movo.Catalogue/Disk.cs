using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>What movo asks a disk. Nothing here changes a file, except <see cref="Make"/>, which makes an empty folder.</summary>
public class Disk
{
    /// <summary>How much is free and how big it is, or null when nobody can tell.</summary>
    public virtual (long Free, long Total)? Room(string path) => Drives.Room(path);

    public virtual bool CanRead(string folder)
    {
        try
        {
            using var any = Directory.EnumerateFileSystemEntries(folder).GetEnumerator();
            any.MoveNext();
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    public virtual bool CanWrite(string folder)
    {
        if (!OperatingSystem.IsWindows()) return access(folder, 2 | 1) == 0;
        // Windows has no quick answer that is always right, so movo makes an empty file that deletes itself
        try
        {
            using var probe = new FileStream(Path.Combine(folder, $".movo-{Ids.New()}"), new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write, Options = FileOptions.DeleteOnClose });
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    public FolderState State(string folder) => !Directory.Exists(folder) ? FolderState.Gone : !CanRead(folder) ? FolderState.NoRead : CanWrite(folder) ? FolderState.Fine : FolderState.NoWrite;

    /// <summary>How much room deleting these files would give. A file with another name somewhere else on the disk stays there, so it gives none. The same when nobody can tell.</summary>
    public long Frees(IEnumerable<string> files) => files.Select(f => (Path: f, Same: Known(f))).Where(f => f.Same is not null).GroupBy(f => f.Same!.Value.Id).Where(g => g.Count() >= g.First().Same!.Value.Names).Sum(g => new FileInfo(g.First().Path).Length);

    /// <summary>Which file this is, whatever it is called, and how many names it has. .NET can't say, so the system is asked.</summary>
    static (string Id, long Names)? Known(string path)
    {
        var b = new byte[256];
        try
        {
            if (OperatingSystem.IsWindows())
            {
                using var file = File.OpenHandle(path, share: FileShare.ReadWrite | FileShare.Delete);
                return GetFileInformationByHandle(file, b) ? ($"{BitConverter.ToUInt32(b, 28)}:{BitConverter.ToUInt64(b, 44)}", BitConverter.ToUInt32(b, 40)) : null;
            }

            if (OperatingSystem.IsMacOS()) return (RuntimeInformation.ProcessArchitecture is Architecture.Arm64 ? lstat(path, b) : lstat64(path, b)) == 0 ? ($"{BitConverter.ToInt32(b, 0)}:{BitConverter.ToUInt64(b, 8)}", BitConverter.ToUInt16(b, 6)) : null;
            const int here = -100, notThroughLinks = 0x100, namesAndNumber = 0x104;
            return statx(here, path, notThroughLinks, namesAndNumber, b) == 0 ? ($"{BitConverter.ToUInt64(b, 136)}:{BitConverter.ToUInt64(b, 32)}", BitConverter.ToUInt32(b, 16)) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or EntryPointNotFoundException) { return null; }
    }

    [DllImport("libc", SetLastError = true)] static extern int access(string path, int mode);
    [DllImport("libc")] static extern uint geteuid();
    [DllImport("libc")] static extern uint getegid();
    [DllImport("libc")] static extern int lstat(string path, byte[] status);
    [DllImport("libc", EntryPoint = "lstat$INODE64")] static extern int lstat64(string path, byte[] status);
    [DllImport("libc")] static extern int statx(int from, string path, int flags, uint wanted, byte[] status);
    [DllImport("kernel32")] [return: MarshalAs(UnmanagedType.Bool)] static extern bool GetFileInformationByHandle(Microsoft.Win32.SafeHandles.SafeFileHandle file, byte[] status);

    public static readonly StringComparer Same = OperatingSystem.IsLinux() ? StringComparer.Ordinal : StringComparer.OrdinalIgnoreCase;

    /// <summary>Whether a path is this folder or somewhere in it.</summary>
    public static bool Inside(string path, string folder)
    {
        var start = Path.TrimEndingDirectorySeparator(folder);
        return Same.Equals(path, start) || path.Length > start.Length && Same.Equals(path[..start.Length], start) && (path[start.Length] == Path.DirectorySeparatorChar || start.EndsWith(Path.DirectorySeparatorChar));
    }

    /// <summary>The disks people keep things on, without those the system made for itself. .NET has no name for the kind of some, such as the folders Docker shares on a Mac or the pools of Unraid.</summary>
    public virtual IReadOnlyList<string> Places()
    {
        var found = new List<string>();
        foreach (var d in Drives.All())
            try
            {
                if (d.IsReady && d.TotalSize > 1_000_000_000 && d.DriveType is DriveType.Fixed or DriveType.Network or DriveType.Removable or DriveType.Unknown && Directory.Exists(d.Name) && !Own.Any(o => Inside(d.Name, o))) found.Add(d.Name);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        if (!OperatingSystem.IsWindows() && !found.Contains("/")) found.Add("/");
        return [.. found.OrderBy(f => f == "/").ThenBy(f => f, StringComparer.OrdinalIgnoreCase)];
    }

    static readonly string[] Own = OperatingSystem.IsWindows() ? [] : ["/System", "/dev", "/proc", "/sys", "/run/credentials", "/boot", "/etc", "/private", "/Library", "/snap", "/var", "/usr", "/Volumes/Recovery", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library")];

    /// <summary>Folders nobody keeps films in, at the top of the disk the system runs from.</summary>
    static readonly HashSet<string> System = ["bin", "boot", "cores", "dev", "etc", "lib", "lib32", "lib64", "libx32", "opt", "private", "proc", "run", "sbin", "sys", "System", "tmp", "usr", "var", "Library", "Applications", "app", "Windows", "Program Files", "Program Files (x86)", "ProgramData", "$Recycle.Bin", "Recovery", "PerfLogs"];

    public static bool IsHidden(string name) => name.Length == 0 || name[0] is '.' or '@' or '#' or '$' || name is "System Volume Information" or "lost+found";

    /// <summary>The folders in a folder. Throws when it can't be read.</summary>
    public virtual IReadOnlyList<string> Folders(string path)
    {
        var top = Same.Equals(path, Path.GetPathRoot(path));
        return [.. new DirectoryInfo(path).EnumerateDirectories("*", new EnumerationOptions { AttributesToSkip = 0, IgnoreInaccessible = false }).Select(d => d.Name).Where(n => !IsHidden(n) && !(top && System.Contains(n))).Order(StringComparer.OrdinalIgnoreCase)];
    }

    public virtual void Make(string path) => Directory.CreateDirectory(path);

    public virtual bool InContainer => Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true";

    /// <summary>Who movo is on this server, for whoever has to give it a right. In a container only the number means something outside.</summary>
    public static string Me() => Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true" ? $"user {geteuid()}, which movo runs as," : "the account movo runs as";

    /// <summary>
    /// What to run on the server so that movo may use this folder. A container has its own names for folders, so its owner writes theirs instead. Null where the owner isn't
    /// what stops movo: macOS and Windows ask for a right of their own.
    /// </summary>
    public static string? Give(string path)
    {
        if (!OperatingSystem.IsLinux()) return null;
        var command = $"sudo chown -R {geteuid()}:{getegid()} {(path.Contains(' ') ? $"\"{path}\"" : path)}";
        if (Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") != "true") return $"Run this on the server: {command}";
        return $"Run this on the server, with your folder from the compose file instead of {Drives.All().Select(d => d.Name).Where(d => d != "/" && Inside(path, d)).MaxBy(d => d.Length) ?? path}: {command}";
    }
}

/// <summary>
/// A copied DVD or Blu-ray: a few folders with fixed names. movo knows it by the path of the main one, never by the folder around it, where other films may lie.
/// </summary>
public static class Disc
{
    static readonly HashSet<string> Main = new(StringComparer.OrdinalIgnoreCase) { "BDMV", "VIDEO_TS" }, Beside = new(StringComparer.OrdinalIgnoreCase) { "CERTIFICATE", "AUDIO_TS" };

    public static bool Is(string path) => Main.Contains(Path.GetFileName(path));
    public static bool IsPart(string name) => Main.Contains(name) || Beside.Contains(name);

    /// <summary>What people see: a disc is called like the folder it is in.</summary>
    public static string Shown(string path) => Is(path) ? Path.GetDirectoryName(path)! : path;
    public static string Stem(string path) => Is(path) ? Path.GetFileName(Path.GetDirectoryName(path)!) : Path.GetFileNameWithoutExtension(path);

    /// <summary>Everything in this folder that belongs to the disc, the main part first.</summary>
    public static IReadOnlyList<DirectoryInfo> Parts(string folder) => Parts(new DirectoryInfo(folder).EnumerateDirectories("*", new EnumerationOptions { AttributesToSkip = 0 }));
    public static IReadOnlyList<DirectoryInfo> Parts(IEnumerable<FileSystemInfo> inside) => [.. inside.OfType<DirectoryInfo>().Where(d => IsPart(d.Name)).OrderBy(d => Beside.Contains(d.Name)).ThenBy(d => d.Name, StringComparer.Ordinal)];

    public static (long Size, DateTimeOffset ChangedAt)? Measure(IReadOnlyList<DirectoryInfo> parts)
    {
        var files = parts.SelectMany(p => p.EnumerateFiles("*", new EnumerationOptions { AttributesToSkip = 0, IgnoreInaccessible = true, RecurseSubdirectories = true })).ToList();
        return files.Count == 0 ? null : (files.Sum(f => f.Length), Time(files.Max(f => f.LastWriteTimeUtc)));
    }

    public static (long Size, DateTimeOffset ChangedAt)? Measure(FileInfo file) => (file.Length, Time(file.LastWriteTimeUtc));

    /// <summary>Whole milliseconds, as the database keeps them, so an unchanged file looks unchanged.</summary>
    static DateTimeOffset Time(DateTime utc) => DateTimeOffset.FromUnixTimeMilliseconds(new DateTimeOffset(utc, TimeSpan.Zero).ToUnixTimeMilliseconds());
}

/// <summary>One film or episode on the disk. For a copied disc, Path is its BDMV or VIDEO_TS folder.</summary>
public sealed record Seen(string Path, long Size, DateTimeOffset ChangedAt, IReadOnlyList<string> Subtitles)
{
    /// <summary>Where it really is, when a link leads out of the folder.</summary>
    public string? Lies { get; init; }
}

/// <summary>What a look into a file said. It holds until the file changes.</summary>
public readonly record struct Looked(long Size, DateTimeOffset ChangedAt, bool Video);

/// <summary>
/// Walks through a library folder and reads names, sizes and dates, and the first bytes of the few files whose name says too little. Folders that are linked in a circle
/// are walked once. Looked keeps what movo saw in those files, so it opens each one only once.
/// </summary>
public sealed class Walk(string root, IReadOnlyCollection<string> others, ConcurrentDictionary<string, Looked>? looked = null)
{
    public static bool IsVideo(string path) => Head.Endings.Contains(Path.GetExtension(path));
    static readonly HashSet<string> Text = new(StringComparer.OrdinalIgnoreCase) { ".srt", ".ass", ".ssa", ".sub", ".idx", ".vtt", ".sup" };
    static readonly EnumerationOptions All = new() { AttributesToSkip = 0, IgnoreInaccessible = false };

    public List<Seen> Found { get; } = [];

    /// <summary>Where movo couldn't look. What it knew from there stays.</summary>
    public List<string> Blind { get; } = [];

    /// <summary>Large files that are called like a video and are none. movo looked into them.</summary>
    public HashSet<string> NoVideo { get; } = new(StringComparer.Ordinal);

    /// <summary>Whether a saved path and size can't be a film or an episode, wherever its disk is now.</summary>
    public static bool Never(string root, string path, long size) => size < Head.Least && Head.IsUnclear(path) || (Path.GetDirectoryName(Path.GetRelativePath(root, path)) ?? "").Split(Path.DirectorySeparatorChar).Any(Names.IsToolFolder);

    /// <summary>Real is where the folder lies once every link is followed, Shown how people get there.</summary>
    readonly record struct Place(string Real, string Shown, int Deep);

    public void Go(Action<string>? at = null, CancellationToken cancel = default)
    {
        var been = new HashSet<string>(Disk.Same);
        home = Real(root);
        var todo = new Stack<Place>([new(home, root, 0)]);
        // Links come last, so a film that can be reached both ways gets its real place
        var links = new Queue<Place>();
        while (todo.TryPop(out var here) || links.TryDequeue(out here))
        {
            cancel.ThrowIfCancellationRequested();
            if (here.Deep > 40 || !been.Add(here.Real)) continue;
            at?.Invoke(here.Shown);
            try { Look(here, new DirectoryInfo(here.Real).EnumerateFileSystemInfos("*", All).ToList(), todo, links); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Blind.Add(here.Shown); }
        }
    }

    string? home;

    /// <summary>Only what a link takes out of the folder. A link from one place in it to another changes nothing.</summary>
    string? Away(string real) => home is null || Disk.Inside(real, home) ? null : real;

    void Look(Place here, List<FileSystemInfo> inside, Stack<Place> todo, Queue<Place> links)
    {
        var (videos, texts) = (new List<Seen>(), new List<string>());
        var disc = Disc.Parts(inside) is [var main, ..] all && Disc.Is(main.Name) ? all : [];
        if (Disc.Measure(disc) is { } whole) videos.Add(new(Path.Combine(here.Shown, disc[0].Name), whole.Size, whole.ChangedAt, []) { Lies = Away(disc[0].FullName) });
        foreach (var one in inside)
        {
            if (Disk.IsHidden(one.Name) || disc.Count > 0 && Disc.IsPart(one.Name)) continue;
            var shown = Path.Combine(here.Shown, one.Name);
            if (others.Contains(shown)) continue;
            try
            {
                if (one.LinkTarget is not null)
                {
                    var real = Real(one.FullName);
                    if (Directory.Exists(real)) { if (!Skip(one.Name, here)) links.Enqueue(new(real, shown, here.Deep + 1)); }
                    else if (File.Exists(real)) File1(new FileInfo(real), one.Name, shown);
                    else Blind.Add(shown);
                }
                else if (one is DirectoryInfo)
                {
                    if (!Skip(one.Name, here)) todo.Push(new(one.FullName, shown, here.Deep + 1));
                    else if (one.Name.StartsWith("sub", StringComparison.OrdinalIgnoreCase)) texts.AddRange(Directory.EnumerateFiles(one.FullName).Where(f => Text.Contains(Path.GetExtension(f))).Select(f => Path.GetFileNameWithoutExtension(f)));
                }
                else if (one is FileInfo file) File1(file, one.Name, shown);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Blind.Add(shown); }
        }

        Found.AddRange(videos.Select(v =>
        {
            var stem = Disc.Stem(v.Path);
            return v with { Subtitles = Names.Languages(texts.Where(t => videos.Count == 1 || t.StartsWith(stem, StringComparison.OrdinalIgnoreCase)).Select(t => t.StartsWith(stem, StringComparison.OrdinalIgnoreCase) ? t[stem.Length..] : t)) };
        }));

        void File1(FileInfo file, string name, string shown)
        {
            var (kind, stem) = (Path.GetExtension(name), Path.GetFileNameWithoutExtension(name));
            if (Text.Contains(kind)) texts.Add(stem);
            else if (Head.Endings.Contains(kind) && file.Length > 0 && !Names.IsExtra(stem, file.Length) && Disc.Measure(file) is { } it && (!Head.IsUnclear(name) || Inside(file, name, shown, it.Size, it.ChangedAt))) videos.Add(new(shown, it.Size, it.ChangedAt, []) { Lies = Away(file.FullName) });
        }
    }

    /// <summary>Whether a video is in a file whose name says too little.</summary>
    bool Inside(FileInfo file, string name, string shown, long size, DateTimeOffset changedAt)
    {
        if (size < Head.Least) return false;
        if (looked?.TryGetValue(shown, out var was) == true && (was.Size, was.ChangedAt) == (size, changedAt))
        {
            if (!was.Video) NoVideo.Add(shown);
            return was.Video;
        }

        if (Head.IsVideo(file.FullName, name, size) is not { } video) { Blind.Add(shown); return false; }
        looked?[shown] = new(size, changedAt, video);
        if (!video) NoVideo.Add(shown);
        return video;
    }

    static bool Skip(string name, Place here) => here.Deep > 0 && Names.IsExtraFolder(name) || Names.IsToolFolder(name);

    /// <summary>The path with every link in it followed.</summary>
    public static string Real(string path, int tries = 0)
    {
        var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(path));
        if (Path.GetDirectoryName(full) is not { } parent) return full;
        var above = Real(parent, tries);
        var here = Path.Combine(above, Path.GetFileName(full));
        var link = new FileInfo(here).LinkTarget;
        return link is null ? here : tries < 40 ? Real(Path.Combine(above, link), tries + 1) : throw new IOException("Links in a circle.");
    }
}
