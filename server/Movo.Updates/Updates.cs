using Movo.Contracts;
using Movo.Keeper;

namespace Movo.Updates;

/// <summary>What the last look for a newer version found.</summary>
public sealed class LastLook
{
    public DateTimeOffset? At { get; set; }
    public string? Version { get; set; }
    public List<string> News { get; set; } = [];
    public string? Trouble { get; set; }
}

/// <summary>
/// The Server page's updates. On Windows and on a Mac a keeper starts movo (--kept names its folder), and movo can bring its own new version and hand over to it.
/// In Docker only Docker can do that, so there are two commands to copy.
/// </summary>
public sealed class Updates(Releases releases, IServiceScopeFactory scopes, Gate gate, Ending ending, IHostApplicationLifetime life, Live live, Bus bus, TimeProvider clock, IConfiguration config, ILogger<Updates> log) : Loop(scopes, log), IUpdates
{
    // Two lines: "&&" doesn't work in every terminal of Windows
    const string Docker = "docker compose pull\ndocker compose up -d";
    static readonly TimeSpan Keep = TimeSpan.FromDays(7), KeepNewer = TimeSpan.FromDays(30);

    readonly IServiceScopeFactory services = scopes;
    readonly SemaphoreSlim one = new(1);
    readonly bool container = Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true";

    public Home? Home { get; } = config["kept"] is { } path ? new(path) : null;

    UpdateStep? step;
    string? trouble;

    public bool CanRestart => true;

    protected override TimeSpan Every => TimeSpan.FromHours(1);

    public override async Task Once(IServiceProvider now, CancellationToken cancel)
    {
        Forget();
        if (!releases.CanCheck) return;
        var settings = now.GetRequiredService<Settings>();
        // Not before somebody has set movo up, and then once a day
        if ((await settings.Get<ServerInfo>(cancel)).SetupDone && ((await settings.Get<LastLook>(cancel)).At ?? default) < clock.GetUtcNow().AddDays(-1)) await Look(cancel);
    }

    /// <summary>The copy of the data from before the last update. The keeper's word is enough. Without one, a week of running is.</summary>
    void Forget()
    {
        var data = gate.Care;
        if (data is null) return;
        var proven = Home?.Read() is { State: Trying.Done } j && j.To == MovoHost.Version;
        data.Forget(Care.Before, proven ? TimeSpan.Zero : Keep);
        data.Forget(Care.After, KeepNewer);
    }

    async Task<T> With<T>(Func<Settings, Task<T>> run)
    {
        await using var scope = services.CreateAsyncScope();
        return await run(scope.ServiceProvider.GetRequiredService<Settings>());
    }

    public async Task<UpdateState> State(CancellationToken cancel = default)
    {
        var last = await With(s => s.Get<LastLook>(cancel));
        var journal = Home?.Read();
        var newer = last.Version is { } v && Movo.Keeper.Home.Number(v) > Movo.Keeper.Home.Number(MovoHost.Version) ? new NewerMovo(v, last.News) : null;
        // A failure is news only for as long as there is nothing newer to try
        var failed = journal is { State: Trying.Failed } && journal.To == (newer?.Version ?? journal.To) ? journal : null;
        return new(newer, Home is not null && releases.CanCheck, container ? Docker : null,
            step ?? journal?.State switch { Trying.Ready => UpdateStep.Start, Trying.Now => UpdateStep.Check, _ => null },
            failed?.To, failed?.Why, last.At, trouble ?? last.Trouble) { CanCheck = releases.CanCheck };
    }

    public async Task<UpdateState> Look(CancellationToken cancel = default)
    {
        trouble = null;
        if (!releases.CanCheck) return await State(cancel) with { Trouble = "This movo can't check for new versions. The list of versions is on GitHub." };
        var last = new LastLook { At = clock.GetUtcNow() };
        try
        {
            if (await releases.Look(cancel) is { } newest) (last.Version, last.News) = (newest.Release.Version, [.. newest.Release.News]);
        }
        catch (Problem p)
        {
            var before = await With(s => s.Get<LastLook>(cancel));
            (last.Version, last.News, last.Trouble) = (before.Version, before.News, p.Message);
        }

        await With(async s => { await s.Save(last, cancel); return 0; });
        await live.Changed("settings");
        return await State(cancel);
    }

    public async Task Start(CancellationToken cancel = default)
    {
        if (Home is null || !releases.CanCheck) throw new Problem("update", "This movo can't update itself. Get the new version the way you got this one.");
        if (!await one.WaitAsync(0, cancel)) throw new Problem("busy", "An update already runs.");
        try
        {
            if ((await State(cancel)).Newer is null) throw new Problem("update", "This is the newest version.");
            trouble = null;
            await Step(UpdateStep.Backup);
        }
        catch
        {
            one.Release();
            throw;
        }

        _ = Task.Run(Run, CancellationToken.None);
    }

    async Task Step(UpdateStep? now)
    {
        step = now;
        await live.Changed("settings");
    }

    async Task Run()
    {
        var stop = life.ApplicationStopping;
        string? to = null;
        try
        {
            // Asked again, so that the newest one comes and not the one of yesterday
            var newest = await releases.Look(stop) ?? throw new Problem("update", "There is no newer version any more.");
            to = newest.Release.Version;
            if (Movo.Keeper.Home.Number(to) <= Movo.Keeper.Home.Number(MovoHost.Version)) throw new Problem("update", "This is the newest version.");
            if (newest.Release.Keeper > Movo.Keeper.Keeper.Level) throw new Problem("update", $"{to} needs its own installer. Download it and install it over this one. Everything stays as it is.");
            if (newest.Download is null) throw new Problem("update", $"There is no {to} for this computer.");
            await using (var scope = services.CreateAsyncScope()) await scope.ServiceProvider.GetRequiredService<IBackups>().Make("Before the update", stop);
            await Step(UpdateStep.Download);
            await releases.Fetch(newest, Home!, stop);
            Home!.Write(Home.Read() with { From = MovoHost.Version, To = to, State = Trying.Ready, Tries = 0, Why = null, Told = false });
            await Step(UpdateStep.Start);
            await Task.Delay(TimeSpan.FromMilliseconds(700), stop);
            ending.Code = Ending.HandOver;
            life.StopApplication();
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested) { }
        catch (Exception e)
        {
            if (e is not Problem) log.LogError(e, "The update failed");
            trouble = e is Problem p ? p.Message : "Something went wrong before the update began. Nothing has changed. movo's log says more.";
            await Step(null);
            if (to is not null) await bus.Say(new UpdateFailed(to, MovoHost.Version, trouble));
            one.Release();
        }
    }

    public Task Restart(CancellationToken cancel = default)
    {
        ending.Again = true;
        // The page that asked still gets its answer
        _ = Task.Run(async () => { await Task.Delay(300); life.StopApplication(); }, CancellationToken.None);
        return Task.CompletedTask;
    }
}
