using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace Movo;

/// <summary>Tells every open screen what changed. A topic is the start of a query key on the web: "requests", "requests/abc", "downloads". The screen then asks again, so nothing private travels here.</summary>
public sealed class Live(IHubContext<LiveHub> hub)
{
    static readonly TimeSpan Kept = TimeSpan.FromMinutes(1);
    readonly ConcurrentDictionary<(string? PersonId, string Topic), long> last = new();

    public Task Changed(params string[] topics)
    {
        foreach (var topic in topics) last[(null, topic)] = Environment.TickCount64;
        return hub.Clients.All.SendAsync("changed", topics);
    }

    /// <summary>Only to the screens of this person. For what nobody else may even know has changed, such as what somebody watches.</summary>
    public Task Tell(string personId, params string[] topics)
    {
        foreach (var topic in topics) last[(personId, topic)] = Environment.TickCount64;
        return hub.Clients.User(personId).SendAsync("changed", topics);
    }

    /// <summary>What changed for this person in the last minute, and how many milliseconds ago.</summary>
    internal Dictionary<string, long> Lately(string? personId)
    {
        var now = Environment.TickCount64;
        foreach (var old in last.Where(l => now - l.Value > Kept.TotalMilliseconds)) last.TryRemove(old);
        return last.Where(l => l.Key.PersonId is null || l.Key.PersonId == personId).GroupBy(l => l.Key.Topic).ToDictionary(g => g.Key, g => now - g.Max(l => l.Value));
    }
}

public sealed class LiveHub(Live live) : Hub
{
    /// <summary>A screen asks its first questions before it is connected. What changed in between would never reach it.</summary>
    public override async Task OnConnectedAsync()
    {
        if (live.Lately(Context.UserIdentifier) is { Count: > 0 } topics) await Clients.Caller.SendAsync("lately", topics);
    }
}
