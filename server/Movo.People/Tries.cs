using System.Net;
using System.Net.Sockets;

namespace Movo.People;

/// <summary>
/// Counts tries in memory. A try counts from the moment it starts, so a hundred at the same time don't slip through. What strangers type is only kept as a
/// hash, and there is room for 20,000 counts. Nothing makes room before its time: when it is full, what is new shares a count with others.
/// </summary>
public sealed class Tries(TimeProvider clock)
{
    public const int Room = 20_000;
    static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
    readonly Dictionary<string, (int Count, DateTimeOffset Since)> seen = [];

    public void Take(string what, int most)
    {
        if (!Allows(what, most, out var left)) throw new Problem("wait", $"Too many tries. Wait {(left <= 1 ? "a minute" : $"{left} minutes")}, then try again.", status: 429);
    }

    public bool Allows(string what, int most) => Allows(what, most, out _);

    /// <summary>It was right after all.</summary>
    public void GiveBack(string what)
    {
        lock (seen) if (seen.TryGetValue(Key(what), out var s) && s.Count > 0) seen[Key(what)] = s with { Count = s.Count - 1 };
    }

    public int Left(string what, int most)
    {
        lock (seen) return seen.TryGetValue(Key(what), out var s) && clock.GetUtcNow() - s.Since < Window ? Math.Max(0, most - s.Count) : most;
    }

    public void Forget(string what)
    {
        // A shared count is somebody else's too
        lock (seen) if (!seen.Remove(Ids.Hash(what))) GiveBack(what);
    }

    /// <summary>What it counts under now. No text that somebody typed is in it.</summary>
    public IReadOnlyList<string> Kept { get { lock (seen) return [.. seen.Keys]; } }

    string Key(string what)
    {
        var own = Ids.Hash(what);
        return seen.Count < Room || seen.ContainsKey(own) ? own : $"{what.Split(' ', 2)[0]} {own[..2]}";
    }

    bool Allows(string what, int most, out int minutes)
    {
        lock (seen)
        {
            var now = clock.GetUtcNow();
            if (seen.Count >= Room) foreach (var old in seen.Where(s => now - s.Value.Since >= Window).Select(s => s.Key).ToList()) seen.Remove(old);
            var key = Key(what);
            var (count, since) = seen.TryGetValue(key, out var s) && now - s.Since < Window ? s : (0, now);
            minutes = (int)Math.Ceiling((since + Window - now).TotalMinutes);
            if (count >= most) return false;
            seen[key] = (count + 1, since);
            return true;
        }
    }

    /// <summary>Where a try comes from. One home has a whole /64 of IPv6 addresses.</summary>
    public static string From(HttpContext c) => c.Connection.RemoteIpAddress switch
    {
        null => "from ?",
        { IsIPv4MappedToIPv6: true } ip => $"from {ip.MapToIPv4()}",
        { AddressFamily: AddressFamily.InterNetworkV6 } ip => $"from {new IPAddress([.. ip.GetAddressBytes().Take(8), .. new byte[8]])}",
        var ip => $"from {ip}",
    };
}

/// <summary>What only the person at the computer can see: the window movo runs in, or `docker logs`.</summary>
public class Window
{
    public virtual void Say(string text) => Console.WriteLine(text);
}
