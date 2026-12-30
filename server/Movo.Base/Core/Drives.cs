using System.Runtime.InteropServices;

namespace Movo;

/// <summary>
/// The drives of this computer. Always ask here and never <see cref="DriveInfo.GetDrives"/>: on a Mac, two calls at the same moment read the same memory
/// of the system, and the whole program ends without an error anybody could catch.
/// </summary>
public static class Drives
{
    static readonly Lock one = new();

    /// <summary>Only for tests: every disk then says it has at least this much, so they don't fail on a computer that is nearly full. movo itself never sets it.</summary>
    internal static long Least { get; set; }

    public static IReadOnlyList<DriveInfo> All()
    {
        lock (one) return OperatingSystem.IsMacOS() ? [.. DriveInfo.GetDrives().Where(d => !Hidden(d.Name))] : DriveInfo.GetDrives();
    }

    /// <summary>What macOS keeps for itself, such as the disk it repairs itself from. On 27 December 2026 movo wanted to put downloads on that one.</summary>
    public static bool Hidden(string path) => path is "/Volumes/Recovery" or "/Volumes/Preboot" or "/Volumes/VM"
        || new[] { "/System/", "/Library/", "/private/", "/dev" }.Any(at => path.StartsWith(at, StringComparison.Ordinal));

    /// <summary>
    /// How much is free on the disk of a folder and how big it is, or null when nobody can tell. Always ask here: .NET counts in the wrong unit where a disk has two,
    /// such as the folders Docker shares on a Mac. There 57 GB became 14.6 TB, and nobody would ever hear that a disk is full.
    /// </summary>
    public static (long Free, long Total)? Room(string path) => Real(path) is not { } real ? null : real.Free >= Least ? real : (Least, Math.Max(real.Total, Least));

    static (long Free, long Total)? Real(string path)
    {
        if (OperatingSystem.IsLinux())
        {
            // Two units, then all, free, and free for movo, each a long on every 64 bit Linux
            var b = new long[32];
            return statvfs(path, b) == 0 && (b[1] > 0 ? b[1] : b[0]) is var unit ? (unit * b[4], unit * b[2]) : null;
        }

        try
        {
            var drive = new DriveInfo(OperatingSystem.IsWindows() ? Path.GetPathRoot(Path.GetFullPath(path))! : path);
            return (drive.AvailableFreeSpace, drive.TotalSize);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    [DllImport("libc")] static extern int statvfs(string path, long[] status);
}
