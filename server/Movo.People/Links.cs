using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using Movo.Contracts;

namespace Movo.People;

/// <summary>Where a link for somebody else has to lead.</summary>
public sealed class Links(Settings settings, IConfiguration config)
{
    /// <summary>
    /// The address the owner chose, or else the one this page is open at, or else this computer's on the home network. Only somebody who runs movo
    /// gives a page: for anybody else its address is what a stranger typed, and a link in an email must never lead there.
    /// </summary>
    public async Task<(string Base, Reach Reach)> Find(HttpContext? page, CancellationToken cancel = default)
    {
        if (Tidy((await settings.Get<ServerInfo>(cancel)).Address) is { } chosen) return (chosen, Far(chosen));
        var here = page is null ? null : Tidy(page.Request.Headers.Origin.ToString()) ?? Tidy($"{page.Request.Scheme}://{page.Request.Host}");
        if (here is not null && Far(here) is not Reach.Here) return (here, Far(here));

        var port = config.GetValue("port", 6686);
        here ??= $"http://localhost:{port}";
        // A container only has its own address, which nobody outside can use. That it is open there is up to Docker, not to movo
        if (SigningIn.On is Computer.Docker) return (here, Reach.Unknown);
        return config["listen"] != "any" ? (here, Reach.Here) : AtHome() is { } ip ? ($"http://{ip}:{port}", Reach.Home) : (here, Reach.Unknown);
    }

    static string? Tidy(string? address) => Uri.TryCreate(address, UriKind.Absolute, out var u) && u.Scheme is "http" or "https" && u!.Host.Length > 0 ? u!.GetLeftPart(UriPartial.Path).TrimEnd('/') : null;

    static Reach Far(string address)
    {
        var host = new Uri(address).Host.Trim('[', ']');
        if (host == "localhost") return Reach.Here;
        if (!IPAddress.TryParse(host, out var ip)) return host.Contains('.') && !host.EndsWith(".local", StringComparison.Ordinal) && !host.EndsWith(".lan", StringComparison.Ordinal) && !host.EndsWith(".home", StringComparison.Ordinal) && !host.EndsWith(".home.arpa", StringComparison.Ordinal) && !host.EndsWith(".internal", StringComparison.Ordinal) ? Reach.Anywhere : Reach.Home;
        if (IPAddress.IsLoopback(ip)) return Reach.Here;
        if (ip.AddressFamily is AddressFamily.InterNetworkV6) return ip.IsIPv6UniqueLocal || ip.IsIPv6LinkLocal ? Reach.Home : Reach.Anywhere;
        var b = ip.GetAddressBytes();
        return b[0] == 10 || b[0] == 172 && b[1] is >= 16 and < 32 || b[0] == 192 && b[1] == 168 || b[0] == 169 && b[1] == 254 || b[0] == 100 && b[1] is >= 64 and < 128 ? Reach.Home : Reach.Anywhere;
    }

    static IPAddress? AtHome() => NetworkInterface.GetAllNetworkInterfaces()
        .Where(n => n.OperationalStatus is OperationalStatus.Up && n.NetworkInterfaceType is not NetworkInterfaceType.Loopback).Select(n => n.GetIPProperties())
        .Where(p => p.GatewayAddresses.Any(g => !g.Address.Equals(IPAddress.Any))).SelectMany(p => p.UnicastAddresses).Select(a => a.Address)
        .FirstOrDefault(a => a.AddressFamily is AddressFamily.InterNetwork && Far($"http://{a}") is Reach.Home);
}

/// <summary>Letters go out behind the answer, so how long one takes doesn't tell a stranger that the account exists.</summary>
public sealed class Post(IServiceScopeFactory scopes, ILogger<Post> log)
{
    /// <summary>The backups are locked with the owner's password. That takes a moment, and nobody has to wait for it.</summary>
    public void OwnerSaid(string personId, string password) => _ = Task.Run(async () =>
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            if (scope.ServiceProvider.GetService<IBackups>() is { } backups) await backups.OwnerSaid(personId, password);
        }
        catch (Exception e) { log.LogError("The backups couldn't be locked with the owner's password: {Why}", e.GetType().Name); }
    });

    /// <summary>When a letter for a new password doesn't go out, Notify tells whoever runs movo.</summary>
    public void Send(Letter letter) => _ = Task.Run(async () =>
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<INotify>().Write(letter);
        }
        catch (Exception e) { log.LogWarning("A letter of the kind {Kind} couldn't be sent: {Why}", letter.Kind, e is Problem p ? p.Code : e.GetType().Name); }
    });
}
