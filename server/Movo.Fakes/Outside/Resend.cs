using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes;

/// <summary>
/// Resend, made up. A key with "wrong" in it is refused, "full" has used up its day, "slow" answers 500. The domain has to be verified first when it starts with "late.":
/// POST /resend/verify does that. resend.dev only delivers to owner@example.com. What it "sent" is at /resend/inbox.
/// </summary>
public sealed class FakeResend : IOutside
{
    public sealed record Sent(string Id, string From, string To, string Subject, string Html, string Text, IReadOnlyList<string> Pictures);

    readonly ConcurrentDictionary<string, (string Body, string Id)> numbers = new();

    public string Name => "resend";
    public ConcurrentQueue<Sent> Inbox { get; } = new();
    /// <summary>Every call, also those that were refused and those that came twice.</summary>
    public int Asked;
    public int UsedToday { get => clock is null || day == Today ? used : 0; set => (used, day) = (value, clock is null ? day : Today); }

    /// <summary>With a clock the count starts again at midnight UTC, as at the real one.</summary>
    public TimeProvider? Clock { set => clock = value; }

    TimeProvider? clock;
    DateOnly day;
    int used;

    DateOnly Today => DateOnly.FromDateTime(clock!.GetUtcNow().UtcDateTime);
    public bool Verified { get; set; }
    /// <summary>As long as this says so, no domain is verified yet.</summary>
    public Func<bool>? Waits { get; set; }
    /// <summary>A paid plan has no daily count.</summary>
    public bool Paid { get; set; }
    /// <summary>Takes the email and then answers with nothing: null when all is well.</summary>
    public Func<HttpContext, Task>? AfterSending { get; set; }

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapPost("/emails", async (HttpContext c) =>
        {
            Interlocked.Increment(ref Asked);
            var key = c.Request.Headers.Authorization.ToString().Replace("Bearer ", "");
            var body = await new StreamReader(c.Request.Body).ReadToEndAsync();
            var mail = JsonDocument.Parse(body).RootElement;
            string Field(string name) => mail.GetProperty(name).GetString()!;
            var (from, to) = (Field("from").Split('<')[^1].TrimEnd('>'), mail.GetProperty("to")[0].GetString()!);
            var domain = from.Split('@')[1];
            if (!key.StartsWith("re_", StringComparison.Ordinal) || key.Contains("wrong")) return No(401, "validation_error", "API key is invalid");
            if (key.Contains("slow")) return No(500, "application_error", "An unexpected error occurred.");
            if (domain == "resend.dev" && to != "owner@example.com") return No(403, "validation_error", "You can only send testing emails to your own email address (owner@example.com). To send emails to other recipients, please verify a domain.");
            if (domain.StartsWith("late.", StringComparison.Ordinal) && !Verified || Waits?.Invoke() is true) return No(403, "validation_error", $"The {domain} domain is not verified. Please, add and verify your domain on https://resend.com/domains");
            if (to.StartsWith("nobody@", StringComparison.Ordinal)) return No(422, "validation_error", "Invalid `to` field.");
            var number = c.Request.Headers["Idempotency-Key"].ToString();
            if (numbers.TryGetValue(number, out var before)) return before.Body == body ? Results.Json(new { id = before.Id }) : No(409, "invalid_idempotent_request", "This idempotency key was used before with another payload.");
            if (key.Contains("full") || !Paid && UsedToday >= 100) return No(429, "daily_quota_exceeded", "You have reached your daily email sending quota.");
            var id = Guid.NewGuid().ToString();
            if (number.Length > 0) numbers[number] = (body, id);
            Inbox.Enqueue(new(id, Field("from"), to, Field("subject"), Field("html"), Field("text"), mail.TryGetProperty("attachments", out var added) ? [.. added.EnumerateArray().Select(a => $"{a.GetProperty("content_id").GetString()} {a.GetProperty("content_type").GetString()} {a.GetProperty("content").GetBytesFromBase64().Length}")] : []));
            UsedToday++;
            if (AfterSending is { } after) await after(c);
            if (!Paid) c.Response.Headers["x-resend-daily-quota"] = UsedToday.ToString();
            c.Response.Headers["x-resend-monthly-quota"] = UsedToday.ToString();
            return Results.Json(new { id });
        });
        at.MapPost("/verify", () => { Verified = true; return "verified"; });
        at.MapPost("/used/{n:int}", (int n) => { UsedToday = n; return n; });
        at.MapGet("/inbox", () => Results.Content($"<!doctype html><meta charset=utf-8><title>Inbox</title><h1>What movo sent</h1><ol>{string.Concat(Inbox.Select((m, i) => $"<li><a href=\"inbox/{i}\">{WebUtility.HtmlEncode(m.Subject)}</a>, to {WebUtility.HtmlEncode(m.To)}, <a href=\"inbox/{i}/text\">text</a></li>"))}</ol>", "text/html"));
        at.MapGet("/inbox/{n:int}", (int n) => Results.Content(Inbox.ElementAt(n).Html, "text/html"));
        at.MapGet("/inbox/{n:int}/text", (int n) => Results.Content(Inbox.ElementAt(n).Text, "text/plain; charset=utf-8"));
    }

    static IResult No(int status, string name, string message) => Results.Json(new { statusCode = status, name, message }, statusCode: status);
}
