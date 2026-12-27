using System.Collections.Concurrent;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes;

/// <summary>ntfy, made up. A key with "wrong" in it is refused. NeedsKey makes it one that nobody may write to without a key. What arrived is at /ntfy/messages.</summary>
public sealed class FakeNtfy : IOutside
{
    public sealed record Message(string Topic, string Title, string Text, string? Click, string Id, string? Key, IReadOnlyList<Button> Buttons);
    public sealed record Button(string Label, string Url);

    public string Name => "ntfy";
    public bool NeedsKey { get; set; }
    /// <summary>Another status for whatever is sent, such as 429.</summary>
    public int? Answers { get; set; }
    public ConcurrentDictionary<string, Message> Messages { get; } = new();
    public int Asked;

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/v1/health", () => new { healthy = true });
        at.MapPost("/", async (HttpContext c) =>
        {
            Interlocked.Increment(ref Asked);
            var header = c.Request.Headers.Authorization.ToString();
            var key = header.StartsWith("Bearer ", StringComparison.Ordinal) ? header[7..] : null;
            if (Answers is { } status) return Results.Json(new { code = status * 100, http = status, error = "made up" }, statusCode: status);
            if (key?.Contains("wrong") == true || key is null && NeedsKey) return Results.Json(new { code = 40101, http = 401, error = "unauthorized" }, statusCode: 401);
            var body = (await JsonDocument.ParseAsync(c.Request.Body)).RootElement;
            string? Field(string name) => body.TryGetProperty(name, out var v) ? v.GetString() : null;
            var id = Field("sequence_id") ?? Guid.NewGuid().ToString("N");
            Messages[id] = new(Field("topic")!, Field("title") ?? "", Field("message") ?? "triggered", Field("click"), id, key, body.TryGetProperty("actions", out var a) ? [.. a.EnumerateArray().Select(b => new Button(b.GetProperty("label").GetString()!, b.GetProperty("url").GetString()!))] : []);
            return Results.Json(new { id, @event = "message", topic = Field("topic") });
        });
        at.MapGet("/messages", () => Messages.Values.Select(m => new { m.Topic, m.Title, m.Text, m.Click, m.Buttons }));
    }
}
