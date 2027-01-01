using System.Diagnostics;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>
/// Sharper pictures of episodes. TMDB has them 300 wide or as large as they are, and an iPhone and a TV show them up to three times as wide as the small one. So movo fetches the large one, makes it
/// as wide as the largest place that shows it, and keeps only that. It does so for the ones on somebody's screen, one after the other and never while a film plays. An app shows the small one
/// meanwhile and asks again every ten seconds. A browser asks once, and gets the sharp one when it comes back. Once nobody asks any more, movo leaves the rest be: nobody fetches a season of 300
/// episodes by going past it.
/// </summary>
public sealed class Stills(Art art, IServiceProvider services, TimeProvider clock)
{
    /// <summary>A TV in 4K shows them 944 wide. An iPhone needs 792, and 912 with large text.</summary>
    public const int Wide = 944;
    const int Most = 40;
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(15), Rest = TimeSpan.FromSeconds(1), Longest = TimeSpan.FromSeconds(20), Again = TimeSpan.FromHours(1);
    /// <summary>When somebody asked for it first, and last.</summary>
    readonly Dictionary<string, (DateTimeOffset First, DateTimeOffset Last)> wanted = [];
    readonly Dictionary<string, DateTimeOffset> vain = [];

    /// <summary>Somebody waits for one. The loop fills this in.</summary>
    public Action Soon { get; set; } = () => { };

    /// <summary>The sharp one, or null while there is none. Then it is among the next ones movo makes.</summary>
    public async Task<Picture?> Sharp(string titleId, int season, int number, Opens opens, CancellationToken cancel) => (await Ask(titleId, season, number, opens, cancel)).Here;

    /// <summary>The sharp one, or the small one while there is none.</summary>
    public async Task<Picture?> Any(string titleId, int season, int number, Opens opens, CancellationToken cancel)
    {
        var (here, soon) = await Ask(titleId, season, number, opens, cancel);
        return here ?? (await art.Of(titleId, season, number, opens, cancel) is { } small ? small with { Soon = soon } : null);
    }

    async Task<(Picture? Here, bool Soon)> Ask(string titleId, int season, int number, Opens opens, CancellationToken cancel)
    {
        if (!art.MakesSmaller || !opens.Avif || await art.Named(titleId, season, number, cancel) is not { } name) return default;
        if (art.Sharp(name) is { } here) return (here, false);
        if (art.Stays(name)) return default;
        lock (wanted)
        {
            var now = clock.GetUtcNow();
            if (vain.TryGetValue(name, out var until) && now < until) return default;
            wanted[name] = (wanted.TryGetValue(name, out var had) ? had.First : now, now);
            if (wanted.Count > Most) wanted.Remove(wanted.MinBy(w => w.Value.Last).Key);
        }

        Soon();
        return (null, true);
    }

    /// <summary>The one somebody waits for longest: a row asks for what one sees first, and then for what comes after it.</summary>
    string? Next()
    {
        lock (wanted)
        {
            foreach (var gone in wanted.Where(w => clock.GetUtcNow() - w.Value.Last > Patience).Select(w => w.Key).ToList()) wanted.Remove(gone);
            return wanted.Count == 0 ? null : wanted.MinBy(w => w.Value.First).Key;
        }
    }

    /// <summary>One after the other, until nobody waits any more. After each it rests as long as it took.</summary>
    public async Task Work(CancellationToken cancel)
    {
        if (services.GetService<IPress>() is not { } press) return;
        while (Next() is { } name)
        {
            var (began, rest) = (Stopwatch.GetTimestamp(), Rest);
            // Asked before anything is fetched: while a film plays, the line to TMDB is left alone too
            if (await press.Ready(cancel) && await art.Sharpen(name, Wide, press, cancel) is var went and not Pressed.Later)
            {
                lock (wanted)
                {
                    wanted.Remove(name);
                    if (went is Pressed.Broken) vain[name] = clock.GetUtcNow() + Again;
                }

                // It didn't arrive, or can't be read. When TMDB doesn't answer, the next one would go the same way
                rest = went is Pressed.Broken || Stopwatch.GetElapsedTime(began) is var took && took > Longest ? Longest : took > Rest ? took : Rest;
            }

            await Task.Delay(rest, clock, cancel);
        }

        art.Forget();
    }
}

public sealed class StillLoop : Loop
{
    readonly Stills stills;

    public StillLoop(IServiceScopeFactory scopes, ILogger<StillLoop> log, Stills stills) : base(scopes, log)
    {
        this.stills = stills;
        stills.Soon = Nudge;
    }

    protected override TimeSpan Begins => TimeSpan.FromMinutes(4);
    protected override TimeSpan Every => TimeSpan.FromHours(1);

    public override Task Once(IServiceProvider services, CancellationToken cancel) => stills.Work(cancel);
}
