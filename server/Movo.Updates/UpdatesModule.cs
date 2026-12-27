namespace Movo.Updates;

public sealed class UpdatesModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        services.AddHttpClient(Releases.Client, c => c.Timeout = Timeout.InfiniteTimeSpan)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { ConnectTimeout = TimeSpan.FromSeconds(15), MaxAutomaticRedirections = 5 });
        services.AddSingleton<Releases>().AddSingleton<Updates>().AddSingleton<IUpdates>(s => s.GetRequiredService<Updates>()).AddSingleton<TrayKey>();
        services.AddHostedService<Starts>().AddHostedService<Turns>().AddHostedService<ShowsKey>();
    }

    public void Endpoints(IEndpointRouteBuilder api) => Tray.Map(api.MapGroup("/tray"));
}

/// <summary>Runs what others also reach.</summary>
public sealed class Turns(Updates updates) : IHostedService
{
    public Task StartAsync(CancellationToken cancel) => updates.StartAsync(cancel);
    public Task StopAsync(CancellationToken cancel) => updates.StopAsync(cancel);
}

/// <summary>Also while the data folder can't be written: then the menu can at least say so.</summary>
public sealed class ShowsKey(TrayKey key) : IHostedService, IAlways
{
    public Task StartAsync(CancellationToken cancel) => key.Show(cancel);
    public Task StopAsync(CancellationToken cancel) => Task.CompletedTask;
}
