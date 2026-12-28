using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// Programs that many sites run. Each is described once, in movo's own format, in the folder Programs, and written from the program's own public source.
/// So a site needs only its address. movo sees by itself what runs there, before it sends anything somebody typed.
/// </summary>
public static class Programs
{
    static readonly IReadOnlyList<(string Name, string Text, string KnownBy)> all = [.. typeof(Programs).Assembly.GetManifestResourceNames().Where(n => n.StartsWith("program.", StringComparison.Ordinal)).Order(StringComparer.Ordinal).Select(n =>
    {
        using var from = new StreamReader(typeof(Programs).Assembly.GetManifestResourceStream(n)!);
        var text = from.ReadToEnd();
        string Line(string key) => Regex.Match(text, $"^{key}: (.+)$", RegexOptions.Multiline).Groups[1].Value.Trim();
        return (Line("program"), text, Line("known-by"));
    })];

    public static IEnumerable<string> Names => all.Select(p => p.Name);

    public static string? Text(string name) => all.FirstOrDefault(p => p.Name.Equals(name, StringComparison.OrdinalIgnoreCase)).Text;

    /// <summary>Which of them runs there. Null when it is something else.</summary>
    public static async Task<string?> At(Web web, CancellationToken cancel)
    {
        foreach (var path in new[] { "", "login.php", "index.php?page=login" })
        {
            var page = await web.Get(new(web.Home, path), cancel);
            if ((int)page.Status is 403 or 503) throw new SiteTrouble(TroubleKind.Cookie, $"{web.Name} wants to see a real browser");
            if ((int)page.Status is not 404) web.Check(page);
            var html = page.Html();
            var maybe = all.Where(p => html.QuerySelector(p.KnownBy) is not null).ToList();
            // Some have the same sign-in page. Then the one whose search page is there
            foreach (var (name, text, _) in maybe)
                if (maybe.Count == 1 || (await web.Get(new(web.Home, Regex.Match(text, @"^search: ([^?\s]+)", RegexOptions.Multiline).Groups[1].Value), cancel)).Status is not System.Net.HttpStatusCode.NotFound) return name;
        }

        return null;
    }
}
