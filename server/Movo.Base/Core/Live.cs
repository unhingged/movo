using Microsoft.AspNetCore.SignalR;

namespace Movo;

/// <summary>Tells every open screen what changed. A topic is the start of a query key on the web: "requests", "requests/abc", "downloads". The screen then asks again, so nothing private travels here.</summary>
public sealed class Live(IHubContext<LiveHub> hub)
{
    public Task Changed(params string[] topics) => hub.Clients.All.SendAsync("changed", topics);
}

public sealed class LiveHub : Hub;
