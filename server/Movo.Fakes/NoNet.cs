using System.Collections.Concurrent;
using System.Net;
using System.Runtime.CompilerServices;

namespace Movo.Fakes;

/// <summary>
/// Whatever uses Movo.Fakes can't reach another computer: every question that isn't for this one goes to a port where nobody listens.
/// On 27 December 2026 tests asked GitHub for movo's releases, because one of them hadn't set another address.
/// A handler with UseProxy = false goes around this, so in a test it needs an address on this computer.
/// </summary>
public sealed class NoNet : Alone
{
    static readonly NoNet only = new();

    /// <summary>Who would have been asked. With MOVO_NONET_LOG each one also becomes a line in that file.</summary>
    public static ConcurrentQueue<string> Asked { get; } = new();

    // Stricter than a trial: a test has nothing to ask in the home network either
    public override bool IsBypassed(Uri host) => host.IsLoopback;

    public override Uri? GetProxy(Uri destination)
    {
        Asked.Enqueue(destination.Host);
        try { if (Environment.GetEnvironmentVariable("MOVO_NONET_LOG") is { Length: > 0 } log) File.AppendAllText(log, $"{AppDomain.CurrentDomain.FriendlyName} {destination.GetLeftPart(UriPartial.Path)}\n"); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return new("http://127.0.0.1:9");
    }

    // An initializer is the only thing that surely runs before the first test does
#pragma warning disable CA2255
    [ModuleInitializer]
    internal static void On() => HttpClient.DefaultProxy = only;
#pragma warning restore CA2255
}
