using Movo;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Logging;

namespace Staging;

/// <summary>
/// The port people open. Behind it are several worlds, each a program of its own with its own disks and network. A world starts when somebody needs it and
/// ends when nobody has used it for a while, because each takes a third of a gigabyte. A reset takes the running one that was unused for longest, and a
/// cookie says which one a browser is in. Without the cookie it is the newest one.
/// </summary>
sealed class Front(int port, int count)
{
    const string Cookie = "stage";

    sealed class Slot(int number)
    {
        public int Number { get; } = number;
        public string Name { get; set; } = "";
        /// <summary>When somebody last asked for something here, and how many pages are open. A page keeps its live connection for as long as it is.</summary>
        public DateTimeOffset Used { get; set; }
        public int Open;
        public bool InUse => Filling.CurrentCount == 0 || DateTimeOffset.UtcNow - Used is var idle && (idle < TimeSpan.FromSeconds(6) || Open > 0 && idle < TimeSpan.FromMinutes(5));
        /// <summary>Nobody comes back to it. With a page open somebody may still be reading.</summary>
        public bool Forgotten => DateTimeOffset.UtcNow - Used > TimeSpan.FromMinutes(Open > 0 ? 30 : Free() < 500 ? 0.5 : 3);
        public SemaphoreSlim Filling { get; } = new(1);
        public Process? Program { get; set; }
        public bool Runs => Program is { HasExited: false };
        public HttpMessageInvoker Web { get; } = Through($"{World.Sockets}/web-{number}.sock");
        public HttpMessageInvoker Control { get; } = Through($"{World.Sockets}/ctl-{number}.sock");
        public HttpMessageInvoker Outside { get; } = Through($"{World.Sockets}/outside-{number}.sock");
    }

    static readonly HashSet<string> Hops = new(StringComparer.OrdinalIgnoreCase) { "Connection", "Keep-Alive", "Transfer-Encoding", "Upgrade", "TE", "Trailer", "Proxy-Connection" };
    Slot[] slots = [];
    Slot newest = null!;
    readonly Lock choosing = new();

    /// <summary>movo's port and one for the made-up services, 1000 higher.</summary>
    int Fakes => port + 1000;

    public async Task Run()
    {
        slots = [.. Enumerable.Range(1, count).Select(n => new Slot(n))];
        newest = slots[0];

        var builder = WebApplication.CreateBuilder();
        builder.Logging.ClearProviders().AddConsole().SetMinimumLevel(LogLevel.Warning);
        builder.WebHost.ConfigureKestrel(k => { k.Listen(IPAddress.Any, port); k.Listen(IPAddress.Any, Fakes); k.Limits.MaxRequestBodySize = null; });
        var app = builder.Build();
        app.UseWebSockets();
        app.Run(Pass);

        // The first one is home at once: the address alone shows something, and the others need the backups it makes
        for (var i = 1; !File.Exists(FillNotify.Shared); i++)
        {
            if (i > 3) { Console.WriteLine("The world home can't be filled, so this stage doesn't open. The lines above say why."); newest.Program!.Kill(); Environment.Exit(1); }
            await Begin(newest);
            using var home = await newest.Control.SendAsync(new(HttpMethod.Post, "http://localhost/stage/world/home"), default);
            if (!home.IsSuccessStatusCode) Console.WriteLine(await home.Content.ReadAsStringAsync());
        }
        await app.StartAsync();
        Console.WriteLine($"The stage is at http://localhost:{port}");
        var over = app.WaitForShutdownAsync();
        while (await Task.WhenAny(over, Task.Delay(TimeSpan.FromSeconds(20))) != over)
            foreach (var s in slots.Where(s => s != newest && s.Runs && s.Forgotten)) await End(s);
        foreach (var s in slots.Where(s => s.Runs)) s.Program!.Kill();
    }

    /// <summary>Starts the world if it doesn't run. One that ended by itself, such as for want of memory, starts again here.</summary>
    async Task Begin(Slot s)
    {
        if (!s.Runs)
        {
            s.Name = "";
            foreach (var old in Directory.EnumerateFiles(World.Sockets, $"*-{s.Number}.sock")) File.Delete(old);
            s.Program = Process.Start(new ProcessStartInfo("unshare", ["--mount", "--net", "dotnet", "/var/stage/app/Movo.Stage.dll", "world", $"{s.Number}", $"{Fakes}"]) { Environment = { ["LD_PRELOAD"] = "/var/stage/free.so", ["DOTNET_gcServer"] = "0", ["DOTNET_GCConserveMemory"] = "7", ["DOTNET_TieredPGO"] = "0" } });
        }

        await Ready(s);
    }

    /// <summary>How many megabytes Docker still has for everything that runs in it. When none are left it ends some program, and that may be a world in the middle of a test.</summary>
    static long Free() => File.ReadLines("/proc/meminfo").First(l => l.StartsWith("MemAvailable", StringComparison.Ordinal)) is var line ? long.Parse(line.Split(' ', StringSplitOptions.RemoveEmptyEntries)[1]) / 1024 : 0;

    /// <summary>Ends a world, unless somebody takes it at this moment.</summary>
    static async Task End(Slot s)
    {
        if (!s.Filling.Wait(0)) return;
        try
        {
            if (!s.Forgotten) return;
            s.Name = "";
            s.Program!.Kill();
            await s.Program.WaitForExitAsync();
        }
        finally { s.Filling.Release(); }
    }

    static async Task Ready(Slot s)
    {
        for (var i = 0; ; i++)
            try
            {
                using var said = await s.Control.SendAsync(new(HttpMethod.Get, "http://localhost/stage/nothing"), default);
                return;
            }
            catch (HttpRequestException) when (i < 300) { await Task.Delay(100); }
    }

    static HttpMessageInvoker Through(string socket) => new(new SocketsHttpHandler
    {
        UseCookies = false, AllowAutoRedirect = false, UseProxy = false, AutomaticDecompression = DecompressionMethods.None,
        ConnectCallback = async (_, cancel) =>
        {
            var s = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
            try { await s.ConnectAsync(new UnixDomainSocketEndPoint(socket), cancel); }
            catch { s.Dispose(); throw; }
            return new NetworkStream(s, true);
        },
    });

    async Task Pass(HttpContext c)
    {
        var path = c.Request.Path;
        // For stage.sh, which doesn't restart a stage while somebody works in it
        if (path == "/stage/idle") { await c.Response.WriteAsync(slots.Any(s => s.Filling.CurrentCount == 0) ? "0" : $"{(int)Math.Min(9999, (DateTimeOffset.UtcNow - slots.Max(s => s.Used)).TotalSeconds)}"); return; }
        var mine = slots.FirstOrDefault(s => s.Runs && s.Name.Length > 0 && c.Request.Cookies[Cookie] == $"{s.Number}.{s.Name}");
        if (path.StartsWithSegments("/stage/world") || path.StartsWithSegments("/stage/case"))
        {
            if (await Take(mine) is not { } s)
            {
                c.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
                await c.Response.WriteAsync($"All {count} worlds are in use. Close a page, or start one more stage.");
                return;
            }

            try
            {
                await Begin(s);
                s.Name = Ids.New();
                c.Response.Cookies.Append(Cookie, $"{s.Number}.{s.Name}", new() { Path = "/", HttpOnly = true, SameSite = SameSiteMode.Lax });
                await Send(c, s.Control);
                (newest, s.Used) = (s, DateTimeOffset.UtcNow);
            }
            finally { s.Filling.Release(); }
            return;
        }

        if (mine is null && c.Request.Cookies.ContainsKey(Cookie) && !path.StartsWithSegments("/stage/clock.js"))
        {
            // Not somebody else's data instead
            c.Response.StatusCode = StatusCodes.Status410Gone;
            c.Response.Cookies.Delete(Cookie);
            await c.Response.WriteAsync("This world is gone: nobody had used it for a while, or somebody else needed it. Open /stage/world/home or /stage/case/... again.");
            return;
        }

        var slot = mine ?? newest;
        if (!slot.Runs) { c.Response.StatusCode = StatusCodes.Status410Gone; await c.Response.WriteAsync("The newest world has ended. Open /stage/world/home."); return; }
        slot.Used = DateTimeOffset.UtcNow;
        // Not while it is being filled again
        await slot.Filling.WaitAsync();
        slot.Filling.Release();
        var live = c.WebSockets.IsWebSocketRequest;
        if (live) Interlocked.Increment(ref slot.Open);
        try { await Send(c, c.Connection.LocalPort == Fakes ? slot.Outside : path.StartsWithSegments("/stage") ? slot.Control : slot.Web); }
        finally { if (live) Interlocked.Decrement(ref slot.Open); }
    }

    /// <summary>A world to fill, with its door closed: the own one, or the one that was unused for longest. When all are in use this waits for one.</summary>
    async Task<Slot?> Take(Slot? mine)
    {
        if (mine is not null)
        {
            var name = mine.Name;
            await mine.Filling.WaitAsync();
            if (mine.Name == name) return mine;
            mine.Filling.Release();
        }

        for (var i = 0; i < 100; i++)
        {
            lock (choosing)
                // One that runs first, and a new one only when all of those are in use and Docker has room for it
                if (slots.Where(s => !s.InUse && (s.Runs || Free() > 700)).OrderBy(s => !s.Runs).ThenBy(s => s.Used).FirstOrDefault() is { } free && free.Filling.Wait(0))
                {
                    free.Used = DateTimeOffset.UtcNow;
                    return free;
                }

            await Task.Delay(200);
        }

        return null;
    }

    static async Task Send(HttpContext c, HttpMessageInvoker to)
    {
        var (from, socket) = (c.Request, c.WebSockets.IsWebSocketRequest);
        using var ask = new HttpRequestMessage(new(from.Method), $"http://localhost{from.Path.ToUriComponent()}{from.QueryString}");
        if (!HttpMethods.IsGet(from.Method) && !HttpMethods.IsHead(from.Method)) ask.Content = new StreamContent(from.Body);
        foreach (var (name, value) in from.Headers)
            if (!Hops.Contains(name) && !ask.Headers.TryAddWithoutValidation(name, (IEnumerable<string?>)value)) ask.Content?.Headers.TryAddWithoutValidation(name, (IEnumerable<string?>)value);
        ask.Headers.Host = from.Host.Value;
        if (socket) { ask.Headers.Connection.Add("Upgrade"); ask.Headers.Upgrade.ParseAdd("websocket"); }

        HttpResponseMessage answer;
        try { answer = await to.SendAsync(ask, c.RequestAborted); }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException)
        {
            if (!c.RequestAborted.IsCancellationRequested) c.Response.StatusCode = 502;
            return;
        }

        using (answer)
        {
            c.Response.StatusCode = (int)answer.StatusCode;
            foreach (var (name, value) in answer.Headers.Concat(answer.Content.Headers))
                if (!Hops.Contains(name)) c.Response.Headers.Append(name, value.ToArray());
            try
            {
                if (answer.StatusCode is HttpStatusCode.SwitchingProtocols)
                {
                    c.Response.Headers.Upgrade = "websocket";
                    c.Response.Headers.Connection = "Upgrade";
                    await using var near = await c.Features.Get<IHttpUpgradeFeature>()!.UpgradeAsync();
                    await using var far = await answer.Content.ReadAsStreamAsync();
                    using var end = CancellationTokenSource.CreateLinkedTokenSource(c.RequestAborted);
                    await Task.WhenAny(near.CopyToAsync(far, end.Token), far.CopyToAsync(near, end.Token));
                    await end.CancelAsync();
                }
                else await answer.Content.CopyToAsync(c.Response.Body, c.RequestAborted);
            }
            catch (Exception e) when (e is IOException or OperationCanceledException or HttpRequestException) { }
        }
    }
}
