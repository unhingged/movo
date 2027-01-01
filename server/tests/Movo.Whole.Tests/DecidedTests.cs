using System.Text.RegularExpressions;

namespace Movo.Whole.Tests;

/// <summary>
/// Before an update movo copies its data, and nobody can use it until that is done. The preview pictures of films were copied too once, gigabytes of them, because nobody had thought of it. So whoever
/// puts something new into the data folder decides in <see cref="Care"/> whether it is copied.
/// </summary>
public sealed partial class DecidedTests
{
    static readonly string Server = Path.GetFullPath(Path.Combine(Stored.Folder, "..", "..", ".."));

    [GeneratedRegex("""\b(?:data|folder|GetRequiredService<DataFolder>\(\))\.In\((?:"(?<name>[^"]+)"|(?<other>[^)",]+))""", RegexOptions.IgnoreCase)]
    private static partial Regex Asks { get; }

    [Fact]
    public void Everything_in_the_data_folder_is_copied_on_purpose_or_left_on_purpose()
    {
        var asked = Directory.GetDirectories(Server, "Movo.*").SelectMany(d => Directory.GetFiles(d, "*.cs", SearchOption.AllDirectories)).Where(f => !f.Contains("/obj/") && !f.Contains("/bin/") && !f.Contains("Movo.Fakes/"))
            .SelectMany(f => Asks.Matches(File.ReadAllText(f)).Select(m => (File: Path.GetFileName(f), Name: m.Groups["name"].Value, Other: m.Groups["other"].Value))).ToList();
        // The pattern still finds them
        Assert.Contains(asked, a => a.Name == "strips");
        Assert.All(asked, a =>
        {
            var name = a.Name != "" ? a.Name : a.Other == "NCore.Kept" ? Movo.Indexers.NCore.Kept : a.Other;
            Assert.True(Care.Leaves.Contains(name) ^ Care.Takes.Contains(name), $"{a.File} puts \"{name}\" into the data folder. Decide in Care.cs: Leaves, when movo can make or fetch it again, or Takes, when an update has to copy it.");
        });
    }

    [Fact]
    public async Task Nothing_else_is_there_when_movo_runs()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        Assert.All(Directory.GetFileSystemEntries(h.Data).Select(i => Path.GetFileName(i)).Where(i => !i.StartsWith("movo.db", StringComparison.Ordinal)), name => Assert.True(Care.Leaves.Contains(name) || Care.Takes.Contains(name), name));
    }
}
