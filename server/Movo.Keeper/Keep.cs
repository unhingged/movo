using System.Diagnostics;

namespace Movo.Keeper;

public static class Keep
{
    /// <summary>
    /// Movo.Server keep --home (folder): what the Windows service and the Mac's background service start.
    /// Movo.Server keep --home (folder) run new-password owner: the version that runs now, with these words.
    /// </summary>
    public static async Task<int> Run(string[] args, string installed)
    {
        if (args is not ["--home", var place, .. var rest])
        {
            Console.WriteLine("Say where movo is installed: keep --home <folder>");
            return 2;
        }

        var home = new Home(Path.GetFullPath(place));
        var choices = home.Choices();
        if (rest is ["run", .. var words])
        {
            var newer = home.Read().Current is { } v && Home.Number(v) > Home.Number(installed) ? home.Place(v) : home.Server;
            using var asked = Process.Start(new ProcessStartInfo(Path.Combine(newer, Home.Program), [.. words, $"--data={choices.Data}", $"--port={choices.Port}", $"--listen={choices.Listen}"]) { UseShellExecute = false })!;
            await asked.WaitForExitAsync();
            return asked.ExitCode;
        }

        var log = new Log(Path.Combine(choices.Data, "log"));
        Console.SetOut(log);
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings { ContentRootPath = AppContext.BaseDirectory });
        builder.Logging.ClearProviders();
        builder.Services.AddWindowsService(o => o.ServiceName = "movo");
        builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(45));
        builder.Services.AddHostedService(_ => new Keeper(home, new World(log), installed));
        await builder.Build().RunAsync();
        return 0;
    }
}
