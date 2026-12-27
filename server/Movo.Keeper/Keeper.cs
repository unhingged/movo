using System.Diagnostics;
using System.Text.Json;

namespace Movo.Keeper;

/// <summary>One running movo.</summary>
public interface IChild : IDisposable
{
    Task<int> Ended { get; }
    /// <summary>"go" when it has proven itself.</summary>
    void Say(string word);
    /// <summary>Asks it to finish. After half a minute it has to go.</summary>
    Task Stop();
}

/// <param name="Ready">Null when nothing answers.</param>
public sealed record Answer(bool Ready, string? Version, string? Why);

public interface IWorld
{
    /// <summary>A whole copy of the data, before a new version comes near it. Throws a <see cref="Problem"/> when that can't be done.</summary>
    void Copy(string data, string version);

    /// <summary>Null when the program isn't there.</summary>
    IChild? Start(string folder, IReadOnlyList<string> args);
    Task<Answer?> Ask(int port, CancellationToken cancel);
    Task Wait(TimeSpan time, CancellationToken cancel);
}

/// <summary>
/// Runs movo and starts it again when it ends. Copies the data and tries out a new version. When that doesn't start, doesn't answer or can't use the data, the
/// old one comes back, and with it the data as it was (Care does that when the old one starts). The journal says at each moment what the next start has to do, so a power cut
/// in the middle changes nothing.
/// </summary>
public sealed class Keeper(Home home, IWorld world, string installed) : BackgroundService
{
    /// <summary>What this keeper can do. A release that needs more says so, and then only the installer can bring it.</summary>
    public const int Level = 1;
    const int HandOver = 75, PortTaken = 76, Tries = 2, Proofs = 4;
    static readonly int[] Rests = [1, 2, 5, 10, 30, 60];

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        try
        {
            for (var falls = 0; !stopping.IsCancellationRequested;)
            {
                var started = Stopwatch.GetTimestamp();
                var rest = await Once(falls, stopping);
                falls = rest is null || Stopwatch.GetElapsedTime(started) > TimeSpan.FromMinutes(10) ? 0 : falls + 1;
                if (rest is { } seconds) await world.Wait(TimeSpan.FromSeconds(seconds), stopping);
            }
        }
        catch (OperationCanceledException) { }
        finally { home.Say("stopped", Now(home.Read()).Version, home.Choices().Port); }
    }

    (string Version, string Folder) Now(Journal journal) =>
        journal.Current is { } newer && Home.Number(newer) > Home.Number(installed) && File.Exists(Path.Combine(home.Place(newer), Home.Program)) ? (newer, home.Place(newer)) : (installed, home.Server);

    /// <summary>Runs movo until it ends. Gives how many seconds to wait before the next time, or null for at once.</summary>
    public async Task<int?> Once(int falls, CancellationToken stopping)
    {
        var (journal, choices) = (home.Read(), home.Choices());
        var now = Now(journal);
        if (journal.State is Trying.Ready or Trying.Now)
        {
            if (journal.Tries >= Tries) Fail(journal, "It didn't get to its end in two tries.");
            else return await Try(journal with { State = Trying.Now, Tries = journal.Tries + 1, From = now.Version }, choices, stopping);
        }

        home.Tidy();
        home.Say("starting", now.Version, choices.Port);
        using var child = world.Start(now.Folder, Args(choices));
        if (child is null)
        {
            Console.WriteLine($"movo {now.Version} isn't in {now.Folder} any more. Install movo again. Its data is still there.");
            home.Say("broken", now.Version, choices.Port);
            return 60;
        }

        using var quiet = CancellationTokenSource.CreateLinkedTokenSource(stopping);
        var watching = Watch(now.Version, choices.Port, quiet.Token);
        await Task.WhenAny(child.Ended, Never(stopping));
        await quiet.CancelAsync();
        await watching;
        if (stopping.IsCancellationRequested) { await child.Stop(); return null; }
        switch (await child.Ended)
        {
            case HandOver: return null;
            case PortTaken:
                Console.WriteLine($"Port {choices.Port} is taken by another program. movo tries again every ten seconds.");
                home.Say("port", now.Version, choices.Port);
                return 10;
            case var code:
                Console.WriteLine($"movo ended with {code}, and starts again.");
                home.Say("broken", now.Version, choices.Port);
                return Rests[Math.Min(falls, Rests.Length - 1)];
        }
    }

    async Task Watch(string version, int port, CancellationToken cancel)
    {
        try
        {
            while (await world.Ask(port, cancel) is null) await world.Wait(TimeSpan.FromMilliseconds(500), cancel);
            home.Say("running", version, port);
        }
        catch (OperationCanceledException) { }
    }

    async Task<int?> Try(Journal journal, Choices choices, CancellationToken stopping)
    {
        var to = journal.To!;
        home.Write(journal);
        home.Say("updating", to, choices.Port);
        Console.WriteLine($"Trying movo {to}.");
        // Not left to the new version: whatever it does to the data, this copy was made by one that works
        try { world.Copy(choices.Data, to); }
        catch (Problem p)
        {
            Fail(journal, p.Message);
            return null;
        }

        using var child = world.Start(home.Place(to), [.. Args(choices), "--trial=true"]);
        if (child is null)
        {
            Fail(journal, "Its files weren't all there.");
            return null;
        }

        var why = await Prove(child, to, choices, stopping);
        if (stopping.IsCancellationRequested)
        {
            // Somebody switches the computer off. That says nothing about the new version
            await child.Stop();
            home.Write(journal with { Tries = journal.Tries - 1 });
            return null;
        }

        if (why is not null)
        {
            await child.Stop();
            Fail(journal, why);
            return null;
        }

        home.Write(new(to, journal.From, to, Trying.Done));
        home.Say("running", to, choices.Port);
        Console.WriteLine($"movo is now {to}.");
        child.Say("go");
        await Task.WhenAny(child.Ended, Never(stopping));
        if (stopping.IsCancellationRequested) await child.Stop();
        else await child.Ended;
        return null;
    }

    /// <summary>Null when it answered a few times in a row, and else what went wrong.</summary>
    async Task<string?> Prove(IChild child, string version, Choices choices, CancellationToken stopping)
    {
        var (good, waited) = (0, TimeSpan.Zero);
        while (waited < TimeSpan.FromSeconds(choices.Patience))
        {
            if (stopping.IsCancellationRequested) return null;
            if (child.Ended.IsCompleted) return await child.Ended is PortTaken ? $"Another program took port {choices.Port} in the meantime." : "It stopped right after it started.";
            var answer = await world.Ask(choices.Port, stopping);
            if (answer?.Why is { } why) return why;
            if (answer is { Ready: false }) return "It couldn't use the data.";
            if (answer is { } && answer.Version != version) return $"Something else answered on port {choices.Port}.";
            good = answer is null ? 0 : good + 1;
            if (good >= Proofs) return null;
            try { await world.Wait(TimeSpan.FromSeconds(1), stopping); }
            catch (OperationCanceledException) { return null; }
            waited += TimeSpan.FromSeconds(1);
        }

        return "It didn't answer in time.";
    }

    void Fail(Journal journal, string why)
    {
        Console.WriteLine($"movo {journal.To} didn't start: {why} Going back to {journal.From ?? Now(journal).Version}.");
        home.Write(journal with { State = Trying.Failed, Why = why });
    }

    IReadOnlyList<string> Args(Choices c) => [.. c.Args ?? [], $"--data={c.Data}", $"--port={c.Port}", $"--listen={c.Listen}", $"--kept={home.Folder}"];

    static Task Never(CancellationToken until) => Task.Delay(Timeout.Infinite, until).ContinueWith(_ => { }, TaskScheduler.Default);
}
