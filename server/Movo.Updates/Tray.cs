using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Movo.Updates;

public sealed record TrayView(string Version, bool SetupDone, bool Paused, string? Newer, string? Trouble);

public sealed record TrayPause(bool On);

public sealed record TrayLink(string Link);

/// <summary>
/// The key for the small menu next to the clock. A new one at each start, in the installer's folder "run", which only the account that installed movo and
/// administrators can read. So whoever has it sits at this computer and may do what the menu does.
/// </summary>
public sealed class TrayKey(Updates updates, IConfiguration config, ILogger<TrayKey> log)
{
    readonly string key = Ids.Secret();

    public bool Fits(string? given) => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes(given ?? ""));

    public async Task Show(CancellationToken cancel)
    {
        if (updates.Home is not { } home) return;
        // The menu may be reading the old one at this moment. And without its key only the menu is missing, so movo starts all the same
        for (var tries = 5; ; await Task.Delay(200, cancel))
            try
            {
                await Write(home, cancel);
                return;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                if (--tries > 0) continue;
                log.LogWarning("The menu next to the clock can't reach movo: {Why}", e.Message);
                return;
            }
    }

    async Task Write(Movo.Keeper.Home home, CancellationToken cancel)
    {
        Directory.CreateDirectory(home.Run);
        // Made new, so that it takes the rights of the folder and not those of an older file. Its own name, because a movo that is still finishing may write too
        var part = Path.Combine(home.Run, $"tray.{Environment.ProcessId}.new");
        var how = new FileStreamOptions { Mode = FileMode.Create, Access = FileAccess.Write };
        if (!OperatingSystem.IsWindows()) how.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        await using (var file = new FileStream(part, how)) await JsonSerializer.SerializeAsync(file, new { port = config.GetValue("port", 6686), key }, Json.Options, cancel);
        File.Move(part, Path.Combine(home.Run, "tray.json"), true);
    }
}

static class Tray
{
    public static void Map(RouteGroupBuilder at)
    {
        at.AllowAnonymous().AddEndpointFilter(async (c, next) =>
            c.HttpContext.Connection.RemoteIpAddress is { } from && IPAddress.IsLoopback(from) && c.HttpContext.RequestServices.GetRequiredService<TrayKey>().Fits(c.HttpContext.Request.Headers["X-Movo-Key"])
                ? await next(c) : throw Problem.Missing("There is nothing at this address."));

        at.MapGet("", View);

        at.MapPut("/pause", async (TrayPause say, IDownloads downloads, IUpdates updates, Settings settings, Live live, CancellationToken cancel) =>
        {
            await downloads.PauseAll(say.On, cancel);
            await live.Changed("downloads");
            return await View(downloads, updates, settings, cancel);
        });

        at.MapPost("/look", async (IDownloads downloads, IUpdates updates, Settings settings, CancellationToken cancel) =>
        {
            await updates.Look(cancel);
            return await View(downloads, updates, settings, cancel);
        });

        at.MapPost("/owner", async (IPeople people, IConfiguration config, CancellationToken cancel) => new TrayLink(await people.OwnerLink($"http://localhost:{config.GetValue("port", 6686)}", cancel)));
    }

    static async Task<TrayView> View(IDownloads downloads, IUpdates updates, Settings settings, CancellationToken cancel)
    {
        var state = await updates.State(cancel);
        return new(MovoHost.Version, (await settings.Get<ServerInfo>(cancel)).SetupDone, await downloads.AllPaused(cancel), state.Newer?.Version, state.Trouble);
    }
}
