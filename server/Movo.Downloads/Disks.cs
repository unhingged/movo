using System.Text.RegularExpressions;

namespace Movo.Downloads;

/// <summary>A disk as people know it. Kind is "SSD", "hard disk" or "network disk". Null where the system doesn't say.</summary>
public sealed record DiskAt(string Path, string? Name, string? Kind);

/// <summary>What the disks of this computer are called and what they are.</summary>
public partial class DiskNames : IDisks
{
    static readonly HashSet<string> Network = ["nfs", "nfs4", "cifs", "smb3", "smbfs", "fuse.sshfs", "9p"];

    IReadOnlyList<DiskAt>? all;
    long until;

    public DiskAt? Of(string path) => All().Where(d => Disk.Inside(path, d.Path)).MaxBy(d => d.Path.Length);

    public virtual IReadOnlyList<DiskAt> All()
    {
        if (all is { } known && Environment.TickCount64 < until) return known;
        try { all = OperatingSystem.IsLinux() ? Linux(File.ReadAllLines("/proc/self/mountinfo")) : [.. Drives.All().Select(Drive).OfType<DiskAt>()]; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { all = []; }
        until = Environment.TickCount64 + 30_000;
        return all;
    }

    IReadOnlyList<NamedDisk> IDisks.Named() => [.. All().Select(d => new NamedDisk(d.Path, d.Name, d.Kind))];

    static DiskAt? Drive(DriveInfo drive)
    {
        var at = drive.Name;
        if (OperatingSystem.IsWindows()) return !drive.IsReady ? null : new(at, drive.VolumeLabel is { Length: > 0 } l ? $"{l} ({at.TrimEnd('\\')})" : at.TrimEnd('\\'), drive.DriveType is DriveType.Network ? "network disk" : null);
        return at == "/" ? new(at, "This Mac", null) : at.StartsWith("/Volumes/", StringComparison.Ordinal) ? new(at, Path.GetFileName(at), null) : null;
    }

    /// <summary>Every mounted folder with a real disk behind it. In a container these are the folders it was given.</summary>
    static IReadOnlyList<DiskAt> Linux(IEnumerable<string> lines)
    {
        var found = new List<DiskAt>();
        foreach (var line in lines)
        {
            // 36 35 98:0 /root /mount options - type source options
            var (parts, dash) = (line.Split(' '), line.IndexOf(" - ", StringComparison.Ordinal));
            if (parts.Length < 6 || dash < 0) continue;
            var (number, at, type) = (parts[2], Octal().Replace(parts[4], m => ((char)Convert.ToInt32(m.Groups[1].Value, 8)).ToString()), line[(dash + 3)..].Split(' ')[0]);
            if (at == "/") { found.Add(new(at, null, Kind(number))); continue; }
            if (number.StartsWith("0:", StringComparison.Ordinal) && !Network.Contains(type) && type is not ("btrfs" or "zfs" or "virtiofs" or "fakeowner") && !type.StartsWith("fuse", StringComparison.Ordinal) || !Directory.Exists(at) || System().IsMatch(at)) continue;
            found.Add(new(at, at, Network.Contains(type) ? "network disk" : Kind(number)));
        }

        return found;
    }

    /// <summary>The system knows for the whole disk whether it turns, and a part of a disk lies one folder below it.</summary>
    static string? Kind(string number)
    {
        if (new DirectoryInfo($"/sys/dev/block/{number}").ResolveLinkTarget(true)?.FullName is not { } device) return null;
        foreach (var at in new[] { device, Path.GetDirectoryName(device)! })
            if (Path.Combine(at, "queue", "rotational") is var file && File.Exists(file)) return File.ReadAllText(file).Trim() == "0" ? "SSD" : "hard disk";
        return null;
    }

    [GeneratedRegex(@"\\(\d{3})")] private static partial Regex Octal();
    [GeneratedRegex("^/(proc|sys|dev|run|etc|boot|snap|var/lib/docker)(/|$)")] private static partial Regex System();
}

/// <summary>What the disk of a folder was called when it was last there. Once it is gone, nothing else knows.</summary>
public sealed class DiskMemory
{
    public Dictionary<string, string> Names { get; set; } = [];
}
