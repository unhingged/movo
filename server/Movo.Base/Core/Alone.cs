using System.Net;
using System.Net.Sockets;
using Microsoft.Extensions.Configuration;

namespace Movo;

/// <summary>
/// As soon as one service is made up (Outside:Tmdb on this computer, say), this is a trial, and movo reaches nothing beyond this computer and the home network.
/// Each service has an address of its own, and on 27 December 2026 trials that had forgotten one asked GitHub and TMDB's picture server.
/// It works as a proxy where nobody listens, so a handler with UseProxy = false goes around it.
/// </summary>
public class Alone : IWebProxy
{
    static readonly string[] Home = [".localhost", ".local", ".internal", ".lan", ".home", ".home.arpa"];

    public ICredentials? Credentials { get; set; }
    public virtual bool IsBypassed(Uri host) => Near(host);
    // It may not throw: .NET takes that for "no proxy" and goes out directly
    public virtual Uri? GetProxy(Uri destination) => Near(destination) ? null : new("http://127.0.0.1:9");

    public static void If(IConfiguration settings)
    {
        if (HttpClient.DefaultProxy is not Alone && Trial(settings)) HttpClient.DefaultProxy = new Alone();
    }

    public static bool Trial(IConfiguration settings) =>
        settings.GetSection("Outside").GetChildren().Any(o => Uri.TryCreate(o.Value, UriKind.Absolute, out var at) && at.Scheme is "http" or "https" && Near(at!));

    /// <summary>This computer or the home network, by the address alone. Nobody is asked for a name.</summary>
    public static bool Near(Uri at)
    {
        if (!IPAddress.TryParse(at.IdnHost, out var ip)) return !at.IdnHost.Contains('.') || Home.Any(end => at.IdnHost.EndsWith(end, StringComparison.OrdinalIgnoreCase));
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip)) return true;
        if (ip.AddressFamily is AddressFamily.InterNetworkV6) return ip.IsIPv6LinkLocal || ip.IsIPv6UniqueLocal;
        return ip.GetAddressBytes() is [10, ..] or [192, 168, ..] or [169, 254, ..] or [172, >= 16 and <= 31, ..];
    }
}
