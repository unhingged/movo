namespace Movo.Whole.Tests;

/// <summary>Everybody who updates can read what changed. A version without notes in CHANGELOG.md doesn't go out: these tests stop it.</summary>
public sealed class NotesTests
{
    static readonly string[] Lines = File.ReadAllLines(Path.GetFullPath(Path.Combine(Stored.Folder, "..", "..", "..", "..", "CHANGELOG.md")));

    static List<string> About(string version) => [.. Lines.SkipWhile(l => l != $"## {version}").Skip(1).TakeWhile(l => !l.StartsWith("## ", StringComparison.Ordinal))];

    public static TheoryData<string> Versions => [.. Directory.GetFiles(Stored.Folder, "*.sql").Select(f => Path.GetFileNameWithoutExtension(f)).Append(MovoHost.Version).Distinct()];

    [Theory]
    [MemberData(nameof(Versions))]
    public void A_version_says_what_changed(string version) =>
        Assert.True(About(version).Any(l => l.StartsWith("- ", StringComparison.Ordinal)), $"CHANGELOG.md says nothing about movo {version}. Write a part \"## {version}\" above the others, with what is new and what is fixed, in words for the people who use movo. The same text goes onto the release on GitHub.");

    [Fact]
    public void The_newest_version_stands_first() => Assert.Equal($"## {MovoHost.Version}", Lines.First(l => l.StartsWith("## ", StringComparison.Ordinal)));
}
