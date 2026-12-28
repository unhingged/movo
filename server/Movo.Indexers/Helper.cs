using System.Net.Http.Json;
using System.Text.Json;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>
/// A program somebody runs at home that opens a site in a real browser and gives back its cookies. movo only asks it, over the small interface such programs share:
/// POST /v1 with a "cmd". It is told the address of the site and nothing else, so no name, password or key goes through it.
/// </summary>
public sealed class Helper(Lines lines, string address)
{
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(60);

    readonly Uri at = new($"{address.TrimEnd('/')}/v1");

    public Task Reach(CancellationToken cancel) => Call(new { cmd = "sessions.list" }, TimeSpan.FromSeconds(10), cancel);

    /// <summary>Opens the site, and puts what the site gave that browser into the secret.</summary>
    public async Task Visit(Uri site, string name, Secret into, CancellationToken cancel)
    {
        using var said = await Call(new { cmd = "request.get", url = site.AbsoluteUri, maxTimeout = (int)Patience.TotalMilliseconds }, Patience + TimeSpan.FromSeconds(5), cancel);
        if (!said.RootElement.TryGetProperty("solution", out var got) || got.ValueKind is not JsonValueKind.Object || got.TryGetProperty("status", out var s) && s.TryGetInt32(out var status) && status >= 400) throw Refused(name);
        into.Agent = got.TryGetProperty("userAgent", out var a) && a.ValueKind is JsonValueKind.String && a.GetString() is { Length: < 500 } agent && !agent.Any(char.IsControl) ? agent : into.Agent;
        if (!got.TryGetProperty("cookies", out var cookies) || cookies.ValueKind is not JsonValueKind.Array) return;
        foreach (var c in cookies.EnumerateArray().Take(60))
        {
            string? Of(string key) => c.ValueKind is JsonValueKind.Object && c.TryGetProperty(key, out var v) && v.ValueKind is JsonValueKind.String ? v.GetString() : null;
            var home = Of("domain")?.TrimStart('.');
            if (home is not null && site.Host != home && !site.Host.EndsWith($".{home}", StringComparison.OrdinalIgnoreCase)) continue;
            if (Of("name") is { Length: > 0 and < 200 } key && Of("value") is { Length: < 4096 } value && !$"{key}{value}".Any(x => char.IsControl(x) || x is ';')) into.Session[key] = value;
        }
    }

    /// <summary>The site shut the door on movo itself. visit: although movo came with somebody's own visit.</summary>
    public static SiteTrouble TurnedAway(string name, bool visit) => visit
        ? new(TroubleKind.Cookie, $"{name} turned movo away", "It saw that this isn't your browser, and that is its choice. Try the helper program, or pick a site that doesn't check.")
        : new(TroubleKind.Cookie, $"{name} wants to see a real browser", "It turned movo away. Show it your own visit, or let a helper program open it.", fix: new(FixKind.Cookie, "Use your own visit"));

    static SiteTrouble Refused(string name) => new(TroubleKind.Down, $"{name} turned the helper away", "It saw that nobody is sitting there, and that is its choice. Try your own visit, or pick a site that doesn't check.");

    async Task<JsonDocument> Call(object what, TimeSpan time, CancellationToken cancel)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(time);
        try
        {
            using var answer = await lines.To(true, null).SendAsync(new(HttpMethod.Post, at) { Content = JsonContent.Create(what) }, HttpCompletionOption.ResponseHeadersRead, limit.Token);
            await using var body = await answer.Content.ReadAsStreamAsync(limit.Token);
            var all = await Web.Read(answer.Content, 20_000_000, limit.Token);
            var said = JsonDocument.Parse(all);
            if (said.RootElement.ValueKind is JsonValueKind.Object && said.RootElement.TryGetProperty("status", out var s) && s.ValueKind is JsonValueKind.String && s.GetString() == "ok") return said;
            said.Dispose();
            throw new SiteTrouble(TroubleKind.Down, "The helper couldn't open it", "It says it didn't get through this time. Try again, or try your own visit.");
        }
        catch (JsonException) { throw new SiteTrouble(TroubleKind.Down, $"Something else answers at {at.Authority}", "It isn't a helper movo can talk to. Check the address.", "helper"); }
        catch (Exception e) when (e is HttpRequestException or IOException || e is OperationCanceledException && !cancel.IsCancellationRequested)
        {
            throw new SiteTrouble(TroubleKind.Down, $"Nothing answers at {at.Authority}", "Check that the helper is running, and the number after the colon.", "helper");
        }
    }
}
