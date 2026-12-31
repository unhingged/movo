using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.Json;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>The addresses of this server. ServerInfo.Address, which every link uses, is the one from outside when there is one, and else the one at home.</summary>
public sealed class Addresses
{
    public string? Home { get; set; }
    public string? Outside { get; set; }
    public OutsideWay? Way { get; set; }
}

/// <summary>Calls movo through an address, to see whether it leads here.</summary>
public sealed class Outside(IHttpClientFactory clients)
{
    public const string Client = "outside";

    /// <summary>New at each start, so only this very server can say it.</summary>
    public string Hello { get; } = Ids.New();

    public async Task<Problem?> Look(string address, CancellationToken cancel)
    {
        try
        {
            using var answer = await clients.CreateClient(Client).GetAsync($"{address}/api/server/hello", cancel);
            using var json = JsonDocument.Parse(await answer.Content.ReadAsStringAsync(cancel));
            return json.RootElement.TryGetProperty("id", out var id) && id.ValueKind is JsonValueKind.String && id.GetString() == Hello ? null : Other();
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException) { return Other(); }
        catch (HttpRequestException e) when (e.HttpRequestError is HttpRequestError.SecureConnectionError) { return new("unreachable", "Something answers there, but its certificate isn't right yet. Wait a few minutes after setting it up, then try again.", "address"); }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !cancel.IsCancellationRequested)
        {
            return new("unreachable", "movo couldn't reach itself there. Check the steps above. Some routers don't let a call go out and come back in: then try it from a phone that isn't on the Wi-Fi.", "address");
        }
    }

    /// <summary>For the tests.</summary>
    public TimeSpan Patience { get; set; } = TimeSpan.FromSeconds(4);

    /// <summary>Whether movo answers there. A no has no reason and always takes the same time: with the difference, somebody could look around in the home network.</summary>
    public async Task<bool> Answers(string address, CancellationToken cancel)
    {
        var (look, most) = (Look(address, cancel), Task.Delay(Patience, cancel));
        if (await Task.WhenAny(look, most) == look && await look is null) return true;
        await most;
        return false;
    }

    static Problem Other() => new("unreachable", "Something else answers at this address, not movo. Check where it passes the calls on to.", "address");
}

/// <summary>/api/server: the Server page. Whoever runs movo may look, because Health and Settings need it too. Only the owner changes something.</summary>
public static class ServerPages
{
    public static void Map(RouteGroupBuilder at)
    {
        at.MapGet("", View).RunsMovo();

        at.MapGet("/hello", (Outside outside) => new HelloView(outside.Hello)).AllowAnonymous();

        // An app asks this before it sends a sign-in, so nobody is signed in yet
        at.MapPost("/who", async (HttpContext c, WhoForm form, Proof proof, Settings settings, Tries tries, CancellationToken cancel) =>
        {
            if (form.Nonce is not { } nonce || !Regex.IsMatch(nonce, @"^[A-Za-z0-9_-]{43}\z")) throw new Problem("nonce", "movo signs 32 random bytes, written in base64url.", "nonce");
            if (form.Address is not { Length: <= 300 } address || address.Any(l => char.IsControl(l) || char.IsWhiteSpace(l)) || !Uri.TryCreate(address, UriKind.Absolute, out var asked) || asked.Scheme is not ("http" or "https"))
                throw new Problem("address", "This has to be the address that the app asks, such as http://192.168.1.20:8080.", "address");
            tries.Take($"asks who {Tries.From(c)}", 1000);
            if (PassedOn(asked, c, await settings.Get<Addresses>(cancel)))
                throw new Problem("passed-on", "Somebody else passed this question on to movo. When that is your own proxy, it has to tell movo the address people type (the Host header), or the owner saves the address on the Server page.", "address", 409);
            return new WhoView(await proof.Sign(address, nonce, cancel));
        }).AllowAnonymous();

        // Somebody who opens movo at localhost only: movo can't learn from the page where the others find it
        at.MapPut("/home", async (HttpContext c, SaveHome say, Settings settings, IConfiguration config, IUpdates updates, Outside outside, Live live, CancellationToken cancel) =>
        {
            var typed = say.Address.Trim();
            var address = Tidy(typed.Contains("://") ? typed : $"http://{typed}", "address");
            var at = new Uri(address);
            if (OnlyHere(at)) throw new Problem("address", "On a phone, this address means the phone itself. Type the address of this computer at home, such as 192.168.1.20.", "address");
            if (!Letters.AtHome(at.Host)) throw new Problem("address", "This address is on the internet. It belongs under From outside, on the Server page.", "address");
            // Something at https has its own port, and movo itself never answers there
            if (at.Scheme == "http" && c.Request.Host.Port is { } port && !Regex.IsMatch(typed, @":\d+/?$")) address = $"http://{at.Host}:{port}";
            if (!say.Anyway && !await outside.Answers(address, cancel)) throw new Problem("unreachable", "movo doesn't answer at this address. Check it for a typing mistake.", "address");
            await Save(c, a => a.Home = address, cancel);
            await live.Changed("settings");
            return await View(c, settings, config, updates, cancel);
        }).RunsMovo();

        at.MapPut("/outside", async (HttpContext c, OpenOutside say, Settings settings, IConfiguration config, IUpdates updates, Outside outside, Bus bus, Live live, CancellationToken cancel) =>
        {
            var typed = say.Address.Trim();
            var address = Tidy(typed.Contains("://") ? typed : $"https://{typed}", "address");
            var host = new Uri(address).Host;
            if (!address.StartsWith("https://", StringComparison.Ordinal)) throw new Problem("address", "It has to start with https:// and end with your domain.", "address");
            if (say.Way is OutsideWay.Tailscale && !host.EndsWith(".ts.net", StringComparison.Ordinal)) throw new Problem("address", "It ends with .ts.net. You find it in Tailscale, under Machines.", "address");
            if (say.Way is OutsideWay.Domain && (Letters.AtHome(host) || IPAddress.TryParse(host.Trim('[', ']'), out _))) throw new Problem("address", "It has to start with https:// and end with your domain.", "address");
            // A name in Tailscale leads to this computer, and movo answers there at its own port. With "tailscale serve" it has https as well, and that is taken first
            string[] ways = say.Way is OutsideWay.Tailscale ? [address, $"http://{host}:{new Uri(await Learn(c, settings, config, cancel)).Port}"] : [address];
            var wrong = say.Anyway ? [] : await Task.WhenAll(ways.Select(a => outside.Look(a, cancel)));
            address = say.Anyway ? ways[^1] : Array.FindIndex(wrong, w => w is null) is >= 0 and var works ? ways[works] : throw wrong[^1]!;
            await Save(c, a => (a.Outside, a.Way) = (address, say.Way), cancel);
            await bus.Say(new Happened("Turned on from outside", address), cancel);
            await live.Changed("settings", "health");
            return await View(c, settings, config, updates, cancel);
        }).OwnerOnly();

        at.MapDelete("/outside", async (HttpContext c, Settings settings, IConfiguration config, IUpdates updates, Bus bus, Live live, CancellationToken cancel) =>
        {
            await Save(c, a => (a.Outside, a.Way) = (null, null), cancel);
            await bus.Say(new Happened("Turned off from outside", "movo only answers at home"), cancel);
            await live.Changed("settings", "health");
            return await View(c, settings, config, updates, cancel);
        }).OwnerOnly();

        at.MapPost("/look", async (HttpContext c, Settings settings, IConfiguration config, IUpdates updates, CancellationToken cancel) =>
        {
            await updates.Look(cancel);
            return await View(c, settings, config, updates, cancel);
        }).OwnerOnly();

        at.MapPost("/update", async (IUpdates updates, CancellationToken cancel) =>
        {
            await updates.Start(cancel);
            return Results.NoContent();
        }).OwnerOnly();

        // The page asks for hello until another movo answers than the one that said this
        at.MapPost("/restart", async (IUpdates updates, Outside outside, CancellationToken cancel) =>
        {
            if (!updates.CanRestart) throw new Problem("restart", "Nothing would start movo again. Stop it where you started it, then start it again.");
            await updates.Restart(cancel);
            return new HelloView(outside.Hello);
        }).OwnerOnly();

        at.MapGet("/history", (History history, CancellationToken cancel) => history.Latest(200, cancel)).OwnerOnly();

        at.MapGet("/log", async (FullLog log, CancellationToken cancel) => new LogView(await log.Copy(cancel))).OwnerOnly();
    }

    static Task Save(HttpContext c, Action<Addresses> change, CancellationToken cancel)
    {
        var db = c.RequestServices.GetRequiredService<Db>();
        return db.InTurn(async () =>
        {
            var settings = new Settings(db);
            var (addresses, info) = (await settings.Get<Addresses>(cancel), await settings.Get<ServerInfo>(cancel));
            change(addresses);
            info.Address = addresses.Outside ?? addresses.Home;
            await settings.Save(addresses, cancel);
            await settings.Save(info, cancel);
        }, cancel);
    }

    static async Task<ServerView> View(HttpContext c, Settings settings, IConfiguration config, IUpdates updates, CancellationToken cancel)
    {
        var (addresses, now) = (await settings.Get<Addresses>(cancel), await updates.State(cancel));
        var open = config["listen"] == "any" || InContainer;
        var home = await Learn(c, settings, config, cancel);
        return new((await settings.Get<ServerInfo>(cancel)).Name, config["running"] ?? MovoHost.Version, Runs(updates.CanRestart), home, !open, addresses.Outside, addresses.Way, updates.CanRestart, Of(now));
    }

    public static UpdateView Of(UpdateState now) =>
        new(now.Newer?.Version, now.Newer?.News ?? [], now.ByButton, now.Command, now.Step is { } step ? Enum.Parse<UpdateStage>(step.ToString()) : null, now.Failed, now.Why, now.LookedAt, now.Trouble, now.CanCheck);

    static bool InContainer => Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true";

    static string Runs(bool service) => InContainer ? "In Docker" : OperatingSystem.IsWindows() ? service ? "On Windows, as a service" : "On Windows" : OperatingSystem.IsMacOS() ? service ? "On a Mac, in the background" : "On a Mac" : service ? "On Linux, as a service" : "On Linux";

    /// <summary>
    /// The address of movo at home. Nobody types it: the one this page is open at works, so movo remembers it for its letters. Only somebody who runs movo
    /// gives a page, because for a stranger its address could be anything.
    /// </summary>
    public static async Task<string> Learn(HttpContext c, Settings settings, IConfiguration config, CancellationToken cancel)
    {
        var addresses = await settings.Get<Addresses>(cancel);
        var here = $"{c.Request.Scheme}://{c.Request.Host}";
        // Only somebody who runs movo may say where it is: the address also goes into messages
        var open = Caller.Of(c.User)?.Role is Role.Owner or Role.Admin && Uri.TryCreate(here, UriKind.Absolute, out var u) ? u : null;
        if (open is { IsLoopback: false } && Letters.AtHome(open.Host) && here != addresses.Home)
        {
            addresses.Home = here;
            await Save(c, a => a.Home = here, cancel);
        }

        if (addresses.Home is { } known) return known;
        var port = config.GetValue("port", 6686);
        // In a container it is the container's own address, which nobody else can use, and Docker may give movo another port outside. The page that is open knows it
        return config["listen"] == "any" && !InContainer && AtHome().FirstOrDefault() is { } ip ? $"http://{ip}:{port}" : open is { IsLoopback: true } ? here : $"http://localhost:{port}";
    }

    /// <summary>
    /// Whether the app asked somebody else, who only fetched the answer here. Without this, a device at a foreign Wi-Fi with the address of the server at home could pass the question on to movo's address on the internet, and the proof back.
    /// What came with the question can be forged where nothing stands before movo, so this is a hurdle and not a wall.
    /// </summary>
    static bool PassedOn(Uri asked, HttpContext c, Addresses mine)
    {
        // The saved one is for a proxy that doesn't say what people typed. The address at home isn't asked for here, or a stranger could guess it
        var outside = Uri.TryCreate(mine.Outside, UriKind.Absolute, out var saved) ? saved.IdnHost : null;
        if (!new[] { c.Request.Host.Host.Trim('[', ']'), outside }.Contains(asked.IdnHost, StringComparer.OrdinalIgnoreCase)) return true;
        // Whoever asks an address such as 192.168.1.20 is at home too, or in a private network that leads there
        return IPAddress.TryParse(asked.IdnHost, out var at) && at.AddressFamily is AddressFamily.InterNetwork && Letters.AtHome(asked.IdnHost) && c.Connection.RemoteIpAddress is { } from && FromInternet(from.IsIPv4MappedToIPv6 ? from.MapToIPv4() : from);
    }

    /// <summary>100.64.0.0/10 is what Tailscale and others use for their own networks.</summary>
    static bool FromInternet(IPAddress from) => !Letters.AtHome($"{from}") && !(from.GetAddressBytes() is [100, >= 64 and < 128, _, _]);

    static bool OnlyHere(Uri u) => u.IsLoopback || u.Host.Split('.').Contains("localhost")
        || IPAddress.TryParse(u.Host.Trim('[', ']'), out var ip) && (IPAddress.IsLoopback(ip) || ip.Equals(IPAddress.Any) || ip.Equals(IPAddress.IPv6Any));

    static IEnumerable<IPAddress> AtHome() => NetworkInterface.GetAllNetworkInterfaces()
        .Where(n => n.OperationalStatus is OperationalStatus.Up && n.NetworkInterfaceType is not NetworkInterfaceType.Loopback).Select(n => n.GetIPProperties()).Where(p => p.GatewayAddresses.Count > 0)
        .SelectMany(p => p.UnicastAddresses).Select(a => a.Address).Where(a => a.AddressFamily is AddressFamily.InterNetwork && Letters.AtHome(a.ToString())).Distinct();

    static string Tidy(string typed, string field) =>
        Uri.TryCreate(typed.Trim(), UriKind.Absolute, out var u) && u.Scheme is "http" or "https" && u!.Host.Length > 0 && u.UserInfo.Length == 0 && u.PathAndQuery == "/" && u.Fragment.Length == 0
            ? u.GetLeftPart(UriPartial.Authority) : throw new Problem("address", "Type the whole address and nothing after it, such as http://192.168.1.20:6686.", field);
}
