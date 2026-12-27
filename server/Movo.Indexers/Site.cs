using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>One question for one site: a movie, or a season or an episode of a series. Skipped are categories somebody turned off.</summary>
public sealed record Ask(TitleInfo Title, int? Season, int? Episode, IReadOnlyList<int> Skipped);

/// <summary>
/// One kind of site. A new one is a class like this, or a site file. What goes wrong is a <see cref="SiteTrouble"/>, and whoever calls keeps the counts,
/// the time limit and the health.
/// </summary>
public interface ISite
{
    /// <summary>Tries the way in, and writes down each step.</summary>
    Task Test(Steps steps, CancellationToken cancel);

    Task<IReadOnlyList<Hit>> Search(Ask ask, CancellationToken cancel);

    Task<(byte[]? File, string? Magnet)> Fetch(string link, CancellationToken cancel);

    /// <summary>A page of this site that somebody pasted. Null when it can't be read.</summary>
    Task<Hit?> Open(Uri page, CancellationToken cancel) => Task.FromResult<Hit?>(null);
}

/// <summary>What a test does, one line after another. It stops at the first that fails. tell hears about every change, for a page that watches.</summary>
public sealed class Steps(Func<IReadOnlyList<TestStep>, Task>? tell = null)
{
    readonly List<TestStep> all = [];

    /// <summary>How long the last step took.</summary>
    public int Took { get; private set; }

    /// <summary>After a failure without those that never began.</summary>
    public IReadOnlyList<TestStep> All => all.Any(s => s.State is StepState.Bad or StepState.Ask) ? [.. all.Where(s => s.State is not StepState.Wait)] : [.. all];

    /// <summary>What is going to happen, as far as it is known now.</summary>
    public void Plan(params IEnumerable<string> titles) => all.AddRange(titles.Select(t => new TestStep(t, null, StepState.Wait)));

    public async Task<T> Do<T>(string title, Func<Task<T>> run, Func<T, string?> say)
    {
        var at = all.FindIndex(s => s.Title == title && s.State is StepState.Wait);
        if (at < 0) all.Insert(at = all.FindIndex(s => s.State is StepState.Wait) is >= 0 and var next ? next : all.Count, new(title, null, StepState.Wait));
        await Set(at, new(title, null, StepState.Run));
        try
        {
            var started = System.Diagnostics.Stopwatch.GetTimestamp();
            var got = await run();
            Took = Math.Max(1, (int)System.Diagnostics.Stopwatch.GetElapsedTime(started).TotalMilliseconds);
            await Set(at, new(title, say(got), StepState.Ok));
            return got;
        }
        catch (Exception e) when (e is SiteTrouble or Problem) { all[at] = new(title, null, e is CodeWanted ? StepState.Ask : StepState.Bad); throw; }
    }

    async Task Set(int at, TestStep step)
    {
        all[at] = step;
        if (tell is not null) await tell(All);
    }
}

/// <summary>The site wants the six digits too.</summary>
public sealed class CodeWanted(string name, string text = "Your name and password are right. Now type the six digits and test again.", TestFix? fix = null) : SiteTrouble(TroubleKind.Code, $"{name} asks for a code", text, "code", fix: fix);

/// <summary>Titles as sites write them, and whether a release is the title that was asked for.</summary>
public static partial class Titles
{
    [GeneratedRegex(@"[^\p{L}\p{N}]+")] private static partial Regex Gaps();
    [GeneratedRegex(@"^(?:the|a|an|az|der|die|das|le|la|les|el|los|il) (?=.)")] private static partial Regex Article();

    /// <summary>"Élősködők: The Return" becomes "Elosködok The Return" without the marks: what a site's search finds.</summary>
    public static string Words(string title) => Gaps().Replace(Fold(title).Replace("&", " and "), " ").Trim();

    static string Fold(string text)
    {
        var to = new StringBuilder(text.Length);
        foreach (var c in text.Normalize(NormalizationForm.FormD))
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark && c is not ('\'' or '\u2019' or '`')) to.Append(c switch { 'ø' => 'o', 'Ø' => 'O', 'ł' => 'l', 'Ł' => 'L', 'đ' => 'd', 'ı' => 'i', _ => c });
        return to.ToString().Normalize(NormalizationForm.FormC).Replace("ß", "ss").Replace("æ", "ae");
    }

    static string Plain(string title) => Article().Replace(Words(title).ToLowerInvariant(), "").Replace(" ", "");

    /// <summary>The names to search by, the likeliest first. Only those in letters a release name is written in.</summary>
    public static IReadOnlyList<string> Names(TitleInfo title) => [.. new[] { title.Name, title.OriginalName }.Concat(title.OtherNames).Select(Words).Where(n => n.Length > 0 && n.All(c => c < 0x250)).Distinct(StringComparer.OrdinalIgnoreCase).Take(3)];

    /// <summary>Whether these facts are about this title. Sure: the site said so by number, so only the year has to agree.</summary>
    public static bool Is(ReleaseFacts facts, TitleInfo title, bool sure)
    {
        var apart = facts.Year is { } y && title.Year is { } t ? Math.Abs(y - t) : 0;
        if (title.Kind is TitleKind.Movie && (apart > 1 || facts.Seasons.Count + facts.Episodes.Count > 0)) return false;
        if (sure) return true;
        if (facts.Title is null) return false;
        // A series' name may carry the year it began, and a season its own year
        if (title.Kind is TitleKind.Series && apart > 1 && (facts.Year < title.Year || facts.Seasons is [1] or [])) return false;
        var names = new[] { title.Name, title.OriginalName }.Concat(title.OtherNames).Select(Plain).Where(n => n.Length > 0).ToHashSet();
        return Regex.Split(facts.Title, @"\s+(?:aka|/)\s+", RegexOptions.IgnoreCase).Append(facts.Title).Any(p => names.Contains(Plain(p)));
    }
}
