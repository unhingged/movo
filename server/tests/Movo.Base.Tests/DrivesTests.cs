using System.Runtime.CompilerServices;

namespace Movo.Tests;

public class DrivesTests
{
    [Fact]
    public void Many_can_ask_at_the_same_moment()
    {
        var known = Drives.All().Count;
        Assert.True(known > 0);
        Parallel.For(0, 4000, new ParallelOptions { MaxDegreeOfParallelism = 8 }, _ => Assert.NotEmpty(Drives.All()));
    }

    /// <summary>One call that goes around the lock is enough to end movo, so no part may have one.</summary>
    [Fact]
    public void Nobody_asks_the_system_directly()
    {
        var server = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Here())!, "..", ".."));
        var around = Directory.EnumerateDirectories(server, "Movo.*").SelectMany(part => Directory.EnumerateFiles(part, "*.cs", SearchOption.AllDirectories))
            .Where(f => !f.Split(Path.DirectorySeparatorChar).Any(p => p is "obj" or "bin") && Path.GetFileName(f) != "Drives.cs")
            .Where(f => File.ReadAllText(f) is var code && (code.Contains("DriveInfo.GetDrives(") || code.Contains("GetLogicalDrives(")));
        Assert.Empty(around);
    }

    static string Here([CallerFilePath] string path = "") => path;

    [Theory]
    [InlineData("/Volumes/Recovery", true)]
    [InlineData("/System/Volumes/Data", true)]
    [InlineData("/Library/Developer/CoreSimulator/Volumes/iOS", true)]
    [InlineData("/", false)]
    [InlineData("/Volumes/Movies", false)]
    [InlineData("/Volumes/Recovery of my films", false)]
    public void What_macOS_keeps_for_itself_is_no_place_for_films(string path, bool hidden) => Assert.Equal(hidden, Drives.Hidden(path));

    /// <summary>The same as df says. On Docker Desktop .NET alone was 256 times too high.</summary>
    [Fact]
    public void Free_space_is_what_the_system_says()
    {
        if (OperatingSystem.IsWindows()) return;
        var here = AppContext.BaseDirectory;
        using var df = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("df", ["-kP", here]) { RedirectStandardOutput = true })!;
        var line = df.StandardOutput.ReadToEnd().TrimEnd().Split('\n')[^1].Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var (free, total) = Drives.Room(here)!.Value;
        Assert.Equal(long.Parse(line[1]) * 1024, total);
        Assert.InRange(free, long.Parse(line[3]) * 1024 - 2_000_000_000, long.Parse(line[3]) * 1024 + 2_000_000_000);
        Assert.Null(Drives.Room("/a/folder/that/is/not/there"));
    }
}
