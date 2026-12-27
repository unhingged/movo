namespace Movo.Downloads;

/// <summary>Why nothing answers at an address, in words somebody can act on, and an address that does answer when there is one.</summary>
public sealed class Reach(Settings settings)
{
    public static bool InDocker => Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true";
    public bool Boxed { get; init; } = InDocker;

    /// <summary>Known: it answered here before, so the address is right and the program isn't running. Host: how the page itself was opened.</summary>
    public async Task<(Problem Why, string? Fix)> Silent(string name, string program, int[] usual, string address, bool known, string? host, Func<string, Task<bool>> answers, CancellationToken cancel)
    {
        var at = Address.Base(address, "");
        string To(string on, int port) => $"{at.Scheme}://{(on.Contains(':') ? $"[{on.Trim('[', ']')}]" : on)}:{port}";
        if (at.IsLoopback && Boxed)
        {
            var home = await Home(host, cancel);
            var fix = home is null ? null : To(home, at.Port);
            foreach (var on in new[] { home, "host.docker.internal", program }.OfType<string>())
                foreach (var port in usual.Prepend(at.Port).Distinct())
                    if (await answers(To(on, port))) return (Localhost(), To(on, port));
            // Somebody who opened movo at localhost too has no address to copy, so movo says where it is written
            return (Localhost(fix is null ? $" On a Mac it is in System Settings under Network. On Windows ipconfig shows it, and on Linux hostname -I. Check too that {name} is running." : ""), fix);
        }

        if (known) return (new("no-answer", $"Nothing answers at {at.Authority}. Start {name} on the server, then test again.", "address"), null);
        foreach (var port in usual.Where(p => p != at.Port))
            if (await answers(To(at.Host, port))) return (new("no-answer", $"Nothing answers at {at.Authority}. The usual port is {port}. Check that it is running.", "address"), To(at.Host, port));
        return (new("no-answer", $"Nothing answers at {at.Authority}. Check the address and the number after the colon, and that it is running.", "address"), at.IsLoopback ? (await Finder.Look(program, usual, answers)).FirstOrDefault(a => a != address.TrimEnd('/')) : null);
    }

    static Problem Localhost(string more = "") => new("localhost", "localhost is movo itself here. movo runs in a Docker container, and inside it localhost means the container, not your server. Use the server's own address." + more, "address");

    /// <summary>The server's own address, as people open movo.</summary>
    async Task<string?> Home(string? host, CancellationToken cancel) =>
        new[] { Uri.TryCreate((await settings.Get<ServerInfo>(cancel)).Address, UriKind.Absolute, out var said) ? said : null, Uri.TryCreate($"http://{host}", UriKind.Absolute, out var open) ? open : null }.OfType<Uri>().FirstOrDefault(u => !u.IsLoopback)?.Host;
}
