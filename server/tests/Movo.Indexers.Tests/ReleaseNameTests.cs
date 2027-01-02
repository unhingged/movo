using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;

namespace Movo.Tests;

public class ReleaseNameTests
{
    static readonly (string Name, string Expected)[] Names = [.. File.ReadLines(Path.Combine(AppContext.BaseDirectory, "names.txt")).Where(l => l.Length > 0 && l[0] != '#').Select(l => l.Split(" => ")).Select(p => (p[0], p[1]))];

    static string Say(ReleaseName.Reading read)
    {
        var f = read.Facts;
        string Or(object? x) => x?.ToString() is { Length: > 0 } s ? s : "-";
        var parts = f.Aired is { } day ? $"{day:yyyy-MM-dd}" : read.Whole ? "whole" : string.Join(' ', new[] { f.Seasons.Count > 0 ? $"S{string.Join(',', f.Seasons)}" : null, f.Episodes.Count > 0 ? $"E{string.Join(',', f.Episodes)}" : null }.OfType<string>());
        var more = string.Join(' ', new[] { f.Hdr ? "hdr" : null, f.DolbyVision ? "dv" : null, f.Proper ? "proper" : null }.OfType<string>());
        return $"{Or(f.Title)} | {Or(f.Year)} | {Or(f.Resolution)} {Or(f.Source)} {Or(f.Codec)} | {Or(f.Audio)} | {Or(string.Join(',', f.Languages))} | {Or(parts)} | {Or(f.Group)} | {Or(more)}";
    }

    [Fact]
    public void Reads_every_name_in_the_list()
    {
        Assert.True(Names.Length >= 150, $"Only {Names.Length} names");
        var wrong = Names.Select(n => (n.Name, n.Expected, Got: Say(ReleaseName.ReadAll(n.Name)))).Where(n => n.Got != n.Expected).Select(n => $"{n.Name}\n  want {n.Expected}\n  got  {n.Got}").ToList();
        Assert.True(wrong.Count == 0, $"{wrong.Count} of {Names.Length}\n{string.Join('\n', wrong)}");
    }

    /// <summary>A name is untrusted: whatever comes in, something sensible comes out, and soon.</summary>
    [Theory, InlineData(""), InlineData("   "), InlineData("-"), InlineData("...."), InlineData("S01"), InlineData("1080p"), InlineData("2019"), InlineData("[] () -"), InlineData("S99999999999E99999999999"), InlineData("E99999999999999999999"), InlineData("99999999999x99999999999"), InlineData("S01E0001-9999.1080p")]
    public void Survives_nonsense(string name) => Assert.NotNull(ReleaseName.Read(name));

    [Fact]
    public async Task Is_quick_even_on_names_made_to_be_slow()
    {
        foreach (var bad in new[] { "S01", "E01-", "HUN.", "1080", "-", " - 01", "(", "1x", "DTS-HD ", "2019." }) ReleaseName.Read(string.Concat(Enumerable.Repeat(bad, 5000)));
        foreach (var (name, _) in Names) ReleaseName.Read(name);

        var bads = await Quickest.Of(TimeSpan.FromSeconds(0.5), () => { foreach (var bad in new[] { "S01", "E01-", "HUN.", "1080", "-", " - 01", "(", "1x", "DTS-HD ", "2019." }) ReleaseName.Read(string.Concat(Enumerable.Repeat(bad, 5000))); return Task.CompletedTask; });
        Assert.True(bads < TimeSpan.FromSeconds(0.5), $"Bad names took {bads.TotalMilliseconds} ms");

        var each = (await Quickest.Of(TimeSpan.FromMilliseconds(20 * Names.Length), () => { for (var i = 0; i < 20; i++) foreach (var (name, _) in Names) ReleaseName.Read(name); return Task.CompletedTask; })).TotalMicroseconds / (20 * Names.Length);
        Console.WriteLine($"{each:0} microseconds a name");
        Assert.True(each < 1000, $"{each:0} microseconds a name");
    }
}
