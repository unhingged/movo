using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Movo.Fakes;

/// <summary>
/// Updates without anything to install. Set Newer and press Update: it makes a real backup, goes through the steps and says what happened, as the real part
/// does. With Bad the new version doesn't start, once. A restart goes to Again when somebody set it, such as the stage; otherwise movo is only said to be back.
/// </summary>
public sealed class StandInUpdates(IServiceProvider services, IConfiguration settings) : IUpdates
{
    UpdateStep? step;
    string? failed, why;
    DateTimeOffset? looked = DateTimeOffset.UtcNow;

    public NewerMovo? Newer { get; set; }
    public bool Bad { get; set; }
    public bool ByButton { get; set; } = true;
    public string? Command { get; set; }
    public bool CanRestart { get; set; } = true;
    public bool CanCheck { get; set; } = true;
    public Func<Task>? Again { get; set; }
    public TimeSpan Pace { get; set; } = TimeSpan.FromSeconds(1.1);
    public int Restarts { get; private set; }

    /// <summary>The update that runs, for whoever wants to wait for its end.</summary>
    public Task Running { get; private set; } = Task.CompletedTask;

    public Task<UpdateState> State(CancellationToken cancel = default) => Task.FromResult(new UpdateState(Newer, ByButton, Command, step, failed, why, looked, null) { CanCheck = CanCheck });

    public Task<UpdateState> Look(CancellationToken cancel = default)
    {
        looked = DateTimeOffset.UtcNow;
        return State(cancel);
    }

    public Task Start(CancellationToken cancel = default)
    {
        if (step is not null || Newer is null) return Task.CompletedTask;
        (step, failed, why) = (UpdateStep.Backup, null, null);
        Running = Run(settings["running"] ?? MovoHost.Version, Newer.Version);
        return Task.CompletedTask;
    }

    async Task Run(string from, string to)
    {
        var (bus, live) = (services.GetRequiredService<Bus>(), services.GetRequiredService<Live>());
        if (services.GetService<IBackups>() is { } backups) await backups.Make("Before the update");
        foreach (var next in new UpdateStep?[] { UpdateStep.Download, UpdateStep.Start, UpdateStep.Check, null })
        {
            await live.Changed("settings");
            await Task.Delay(Pace);
            if (next is UpdateStep.Check && Bad)
            {
                (Bad, step, failed, why) = (false, null, to, "It stopped while changing the database, which took longer than it should.");
                await bus.Say(new UpdateFailed(to, from, why));
                await live.Changed("settings");
                return;
            }

            step = next;
        }

        Newer = null;
        settings["running"] = to;
        await bus.Say(new Updated(from, to));
        await live.Changed("settings");
    }

    public async Task Restart(CancellationToken cancel = default)
    {
        Restarts++;
        if (Again is not null) await Again();
        else await services.GetRequiredService<Bus>().Say(new Started(StartedAfter.Asked), cancel);
    }
}
