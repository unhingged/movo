using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>A proxy as it is used: with its password.</summary>
public sealed record Via(ProxyKind Kind, string Address, string? User, string? Password)
{
    public Uri At => new($"{(Kind is ProxyKind.Http ? "http" : "socks5")}://{Address}");
}

/// <summary>
/// The lines out of this server: one for a site's own address, one for a file that lies somewhere else, and one more pair for each proxy.
/// With the setting Outside:Sites every question for another computer goes to the made-up sites on this one, so a test never reaches a real one.
/// </summary>
public sealed class Lines(IHttpClientFactory clients, IConfiguration settings) : IDisposable
{
    public const string AtHome = "sites", Away = "sites-away";

    readonly ConcurrentDictionary<(Via, bool), HttpClient> proxied = new();
    readonly Uri? outside = Outside(settings);

    static Uri? Outside(IConfiguration settings) => settings["Outside:Sites"] is not { Length: > 0 } at ? null : new Uri(at.TrimEnd('/') + "/") is { IsLoopback: true } here ? here : throw new InvalidOperationException("Outside:Sites only takes an address on this computer.");

    /// <summary>Every site is made up.</summary>
    public bool MadeUp => outside is not null;

    public static void Clients(IServiceCollection services, IConfiguration settings)
    {
        foreach (var away in new[] { false, true })
        {
            var client = services.AddHttpClient(away ? Away : AtHome).ConfigurePrimaryHttpMessageHandler(() => Handler(away && Outside(settings) is null, null));
            if (Outside(settings) is { } made) client.AddHttpMessageHandler(() => new Detour(made, away));
        }
    }

    public HttpClient To(bool own, Via? via)
    {
        if (via is null) return clients.CreateClient(own ? AtHome : Away);
        return proxied.GetOrAdd((via, own), _ =>
        {
            var at = outside is not null && !via.At.IsLoopback ? new Uri($"{via.At.Scheme}://{outside.Authority}") : via.At;
            var proxy = new WebProxy(at) { Credentials = via.User is null ? null : new NetworkCredential(via.User, via.Password ?? "") };
            HttpMessageHandler handler = Handler(false, proxy);
            return new HttpClient(outside is null ? handler : new Detour(outside, !own) { InnerHandler = handler });
        });
    }

    /// <summary>Whether a file that lies somewhere else may be fetched through a proxy: the proxy connects, so movo looks at the numbers of the address before.</summary>
    public async Task<bool> MayGo(Uri at, CancellationToken cancel)
    {
        if (outside is not null) return true;
        try { return (await Dns.GetHostAddressesAsync(at.Host, cancel)).All(IsPublic); }
        // Only the proxy can find it, so it isn't in this home
        catch (SocketException) { return true; }
    }

    /// <summary>Whether anybody listens there.</summary>
    public async Task Knock(Via via, CancellationToken cancel)
    {
        using var client = new TcpClient();
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(8));
        if (outside is not null && !via.At.IsLoopback)
        {
            using var asked = await To(true, null).GetAsync($"http://{via.Address}/", limit.Token);
            return;
        }

        await client.ConnectAsync(via.At.Host, via.At.Port, limit.Token);
    }

    public void Dispose() { foreach (var client in proxied.Values) client.Dispose(); }

    static SocketsHttpHandler Handler(bool publicOnly, IWebProxy? proxy) => new()
    {
        AllowAutoRedirect = false, UseCookies = false, AutomaticDecompression = DecompressionMethods.All, ConnectTimeout = TimeSpan.FromSeconds(8), PooledConnectionLifetime = TimeSpan.FromMinutes(5), UseProxy = !publicOnly, Proxy = proxy,
        ConnectCallback = !publicOnly ? null : async (to, cancel) =>
        {
            // Checked on the numbers it really connects to, so a name that points into the home network doesn't get through
            var all = (await Dns.GetHostAddressesAsync(to.DnsEndPoint.Host, cancel)).Where(IsPublic).ToArray();
            if (all.Length == 0) throw new AtHomeOnly();
            var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(all, to.DnsEndPoint.Port, cancel);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch { socket.Dispose(); throw; }
        },
    };

    internal static bool IsPublic(IPAddress ip)
    {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip) || ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || ip.IsIPv6Multicast || ip.IsIPv6UniqueLocal || ip.Equals(IPAddress.IPv6Any)) return false;
        if (ip.AddressFamily is not AddressFamily.InterNetwork) return true;
        var b = ip.GetAddressBytes();
        return !(b[0] is 0 or 10 or 127 or >= 224 || b[0] == 172 && b[1] is >= 16 and < 32 || b[0] == 192 && b[1] == 168 || b[0] == 169 && b[1] == 254 || b[0] == 100 && b[1] is >= 64 and < 128);
    }

    /// <summary>A file at an address inside a home network.</summary>
    internal sealed class AtHomeOnly : IOException;

    /// <summary>https://northlight.example/torznab/api becomes {to}northlight.example/torznab/api. A made-up site says with X-Nobody that nobody is there.</summary>
    sealed class Detour(Uri to, bool publicOnly) : DelegatingHandler
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var at = request.RequestUri!;
            if (at.IsLoopback) return await base.SendAsync(request, cancel);
            if (publicOnly && IPAddress.TryParse(at.Host, out var ip) && !IsPublic(ip)) throw new HttpRequestException("", new AtHomeOnly());
            request.RequestUri = new Uri($"{to}{at.Authority}{at.PathAndQuery}");
            var answer = await base.SendAsync(request, cancel);
            if (!answer.Headers.TryGetValues("X-Nobody", out var why)) return answer;
            answer.Dispose();
            throw new HttpRequestException(why.First() == "name" ? HttpRequestError.NameResolutionError : HttpRequestError.ConnectionError);
        }
    }
}
