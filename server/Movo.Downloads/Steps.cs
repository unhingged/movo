using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>A test that somebody can follow: what movo tries, what came out of it, and where it stopped.</summary>
public sealed class Steps
{
    readonly List<TrialStep> done = [];
    string? fix;

    public async Task<T> Step<T>(string text, Func<Task<(T Result, string? Say)>> run)
    {
        try
        {
            var (result, say) = await run();
            done.Add(new(text, say, true));
            return result;
        }
        catch (Problem) { done.Add(new(text, null, false)); throw; }
    }

    /// <summary>Something that works in place of what was tried.</summary>
    public void Fix(string? works) => fix = works;

    public async Task<Trial> Run(Func<Task> all)
    {
        try { await all(); return new(done, null, null); }
        catch (Problem p) { return new(done, new(p.Code, p.Message, p.Field), fix); }
    }
}
