using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Movo.Fakes;

/// <summary>
/// What TMDB says comes into the database so much later than on a good day, as while it is busy with something else. MOVO_SAVES_LATE says it for a whole run, in milliseconds, and a test can
/// say it for itself. Once a test takes By away, what waits is saved.
/// </summary>
public sealed class SavesLate : SaveChangesInterceptor
{
    public TimeSpan By { get; set; } = TimeSpan.FromMilliseconds(int.TryParse(Environment.GetEnvironmentVariable("MOVO_SAVES_LATE"), out var ms) ? ms : 0);

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData e, InterceptionResult<int> result, CancellationToken cancel = default)
    {
        if (By > TimeSpan.Zero && e.Context!.ChangeTracker.Entries().Any(x => x.Metadata.GetTableName() is "CatalogueKnown" or "CatalogueAnswers"))
            for (var since = Stopwatch.GetTimestamp(); Stopwatch.GetElapsedTime(since) < By;) await Task.Delay(10, cancel);
        return result;
    }
}
