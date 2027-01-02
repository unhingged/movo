using System.Diagnostics;

namespace Movo.Fakes;

/// <summary>A busy computer makes things slower and never faster. So a limit says something about movo only when it is missed every time.</summary>
public static class Quickest
{
    /// <summary>How long it took at best. Done once when that is quick enough, and up to five times when it isn't.</summary>
    public static async Task<TimeSpan> Of(TimeSpan enough, Func<Task> work)
    {
        var best = TimeSpan.MaxValue;
        for (var i = 0; i < 5 && best >= enough; i++)
        {
            var began = Stopwatch.GetTimestamp();
            await work();
            if (Stopwatch.GetElapsedTime(began) is var took && took < best) best = took;
        }

        return best;
    }
}
