using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;

namespace Movo;

/// <summary>
/// Answers at movo's port until movo itself does. After an update it first looks after its data, and without this every connection would only break off, so nobody could tell that it is working.
/// It says 503 to everything: a page that opens movo by itself, and under /api the same words as the <see cref="Gate"/>. It knows nothing else, so there is nothing to ask it for.
/// </summary>
public sealed class Meanwhile : IDisposable
{
    const string Words = "movo is starting. After an update that can take a few minutes.";
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(5);

    static readonly byte[] Page = Encoding.UTF8.GetBytes("""
        <!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta http-equiv="refresh" content="3"><title>movo</title>
        <style>body{margin:0;min-height:100vh;display:grid;place-content:center;justify-items:center;text-align:center;padding:24px;box-sizing:border-box;font:15px/21px system-ui,sans-serif;background:light-dark(#f3f3f5,#0b0c0e);color:light-dark(#50545c,#abafb8)}h1{margin:0 0 8px;font-size:20px;line-height:25px;font-weight:650;letter-spacing:-.02em;color:light-dark(#0e0f12,#f4f5f7)}p{margin:0;max-width:40ch}</style>
        </head><body><h1>movo is starting</h1><p>After an update that can take a few minutes. This page opens movo by itself.</p></body></html>
        """);
    static readonly byte[] Api = JsonSerializer.SerializeToUtf8Bytes(new { Code = "updating", Message = Words, Field = (string?)null }, Json.Options);
    static readonly byte[] Ready = JsonSerializer.SerializeToUtf8Bytes(new { MovoHost.Version, Ok = false, Why = Words }, Json.Options);

    readonly Socket door;
    readonly CancellationTokenSource stop = new();
    readonly Task runs;

    Meanwhile(Socket door)
    {
        this.door = door;
        runs = Run();
    }

    /// <summary>Null when it can't: movo says what is wrong with the port itself. Not with the keeper, which takes any answer for the one of the new version.</summary>
    public static Meanwhile? Open(IConfiguration settings)
    {
        if (settings["kept"] is not null) return null;
        var door = new Socket(AddressFamily.InterNetwork, SocketType.Stream, ProtocolType.Tcp);
        try
        {
            door.Bind(new IPEndPoint(settings["listen"] == "any" ? IPAddress.Any : IPAddress.Loopback, settings.GetValue("port", 6686)));
            door.Listen();
        }
        catch (SocketException) { door.Dispose(); return null; }
        return new(door);
    }

    public int Port => ((IPEndPoint)door.LocalEndPoint!).Port;

    /// <summary>The open port itself, for whoever answers from now on. Nobody is turned away in between: who comes now waits in it.</summary>
    public Socket? Given { get; private set; }

    public async Task Give()
    {
        await stop.CancelAsync();
        await runs;
        Given = door;
    }

    async Task Run()
    {
        try { while (true) _ = Say(await door.AcceptAsync(stop.Token)); }
        catch (Exception e) when (e is OperationCanceledException or SocketException or ObjectDisposedException) { }
    }

    static async Task Say(Socket who)
    {
        using var stream = new NetworkStream(who, ownsSocket: true);
        using var time = new CancellationTokenSource(Patience);
        try
        {
            var (asked, n) = (new byte[8192], 0);
            while (n < asked.Length && asked.AsSpan(0, n).IndexOf("\r\n\r\n"u8) < 0)
                if (await stream.ReadAsync(asked.AsMemory(n), time.Token) is var got and > 0) n += got;
                else return;
            var line = Encoding.ASCII.GetString(asked, 0, n).Split("\r\n")[0].Split(' ');
            var path = line.Length > 1 ? line[1] : "/";
            var (body, kind) = path.StartsWith("/live/ready", StringComparison.Ordinal) ? (Ready, "application/json") : path.StartsWith("/api", StringComparison.Ordinal) || path.StartsWith("/live", StringComparison.Ordinal) ? (Api, "application/json") : (Page, "text/html");
            await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 503 Service Unavailable\r\nContent-Type: {kind}; charset=utf-8\r\nContent-Length: {body.Length}\r\nCache-Control: no-store\r\nRetry-After: 3\r\nX-Content-Type-Options: nosniff\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'\r\nConnection: close\r\n\r\n"), time.Token);
            if (line[0] != "HEAD") await stream.WriteAsync(body, time.Token);
            // Whoever still sends would otherwise lose the answer
            who.Shutdown(SocketShutdown.Send);
            while (await stream.ReadAsync(asked, time.Token) > 0) { }
        }
        catch (Exception e) when (e is IOException or SocketException or OperationCanceledException or ObjectDisposedException) { }
    }

    public void Dispose()
    {
        stop.Cancel();
        if (Given is null) door.Dispose();
    }
}
