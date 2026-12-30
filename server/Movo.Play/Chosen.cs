using Movo.Contracts;

namespace Movo.Play;

/// <summary>What whoever runs movo chose for playing, as it is saved. Null is movo's own choice, which follows the computer it runs on.</summary>
public sealed class PlayKept
{
    public int? AtOnce { get; set; }
}

/// <summary>Reads what was chosen once, before the first film, and hands it to the engine.</summary>
public sealed class Chosen(IServiceScopeFactory scopes, Limits limits)
{
    readonly SemaphoreSlim one = new(1);
    volatile bool read;

    public async Task<int> AtOnce(CancellationToken cancel = default)
    {
        if (read) return limits.AtOnce;
        await one.WaitAsync(cancel);
        try
        {
            if (read) return limits.AtOnce;
            await using var scope = scopes.CreateAsyncScope();
            limits.Chosen = (await scope.ServiceProvider.GetRequiredService<Settings>().Get<PlayKept>(cancel)).AtOnce;
            read = true;
            return limits.AtOnce;
        }
        finally { one.Release(); }
    }

    public async Task Save(int atOnce, CancellationToken cancel)
    {
        if (atOnce is < 0 or > Limits.Most) throw new Problem("atOnce", $"Choose a number from 0 to {Limits.Most}.", "atOnce");
        await one.WaitAsync(cancel);
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<Settings>().Save(new PlayKept { AtOnce = atOnce }, cancel);
            (limits.Chosen, read) = (atOnce, true);
        }
        finally { one.Release(); }
    }

    /// <summary>A backup was put back, and it may say something else.</summary>
    public void Forget() => read = false;
}
