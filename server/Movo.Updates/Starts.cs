using System.Diagnostics;
using System.Text.Json;
using Movo.Keeper;

namespace Movo.Updates;

/// <summary>
/// Says in the history why movo started again. While movo runs, a small file says so. When it is still there at the next start, movo didn't get to finish:
/// the computer went off, or movo itself fell over.
/// </summary>
public sealed class Starts(DataFolder data, Gate gate, Updates updates, Bus bus, IConfiguration config, TimeProvider clock) : IHostedService
{
    sealed record Mark(DateTimeOffset At);

    readonly string mark = data.In("running");

    public async Task StartAsync(CancellationToken cancel)
    {
        var (cut, own) = (Read(), MovoHost.Version);
        await File.WriteAllTextAsync(mark, JsonSerializer.Serialize(new Mark(clock.GetUtcNow()), Json.Options), cancel);
        if (updates.Home?.Read() is { State: Trying.Done or Trying.Failed, Told: false } journal)
        {
            if (journal.State is Trying.Done) await bus.Say(new Updated(journal.From ?? own, journal.To!), cancel);
            else await bus.Say(new UpdateFailed(journal.To!, own, journal.Why ?? "It didn't start."), cancel);
            updates.Home.Write(journal with { Told = true });
        }
        else if (gate.Care?.From is { } from && Movo.Keeper.Home.Number(from) < Movo.Keeper.Home.Number(own)) await bus.Say(new Updated(from, own), cancel);
        else if (config["after"] == "asked") await bus.Say(new Started(StartedAfter.Asked), cancel);
        else if (cut is not null) await bus.Say(new Started(On() is { } on && on > cut.At ? StartedAfter.PowerCut : StartedAfter.Crash), cancel);
    }

    public Task StopAsync(CancellationToken cancel)
    {
        File.Delete(mark);
        return Task.CompletedTask;
    }

    Mark? Read()
    {
        try { return File.Exists(mark) ? JsonSerializer.Deserialize<Mark>(File.ReadAllText(mark), Json.Options) : null; }
        // The power went while it was written
        catch (JsonException) { return new(default); }
    }

    /// <summary>When this computer was switched on. Null when nobody can tell.</summary>
    static DateTimeOffset? On()
    {
        try
        {
            if (OperatingSystem.IsWindows()) return DateTimeOffset.UtcNow - TimeSpan.FromMilliseconds(Environment.TickCount64);
            if (OperatingSystem.IsLinux()) return DateTimeOffset.FromUnixTimeSeconds(long.Parse(File.ReadLines("/proc/stat").First(l => l.StartsWith("btime ", StringComparison.Ordinal)).Split(' ')[1]));
            using var ask = Process.Start(new ProcessStartInfo("/usr/sbin/sysctl", ["-n", "kern.boottime"]) { RedirectStandardOutput = true })!;
            // { sec = 1766850000, usec = 0 } Sat Dec 27 16:40:00 2026
            return DateTimeOffset.FromUnixTimeSeconds(long.Parse(ask.StandardOutput.ReadToEnd().Split("sec = ")[1].Split(',')[0]));
        }
        catch (Exception e) when (e is IOException or FormatException or InvalidOperationException or IndexOutOfRangeException or System.ComponentModel.Win32Exception) { return null; }
    }
}
