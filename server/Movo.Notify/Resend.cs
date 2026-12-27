using System.Net;
using System.Text.Json;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>Checked against resend.com/docs: api-reference/emails/send-email, dashboard/emails/embed-inline-images, api-reference/errors, dashboard/emails/idempotency-keys, api-reference/rate-limit.</summary>
public sealed class Resend(IHttpClientFactory clients, IConfiguration settings)
{
    public const string Client = "resend";

    readonly Uri address = new(settings["Outside:Resend"] ?? "https://api.resend.com/");

    /// <summary>The same id is never delivered twice within 24 hours, however often it is sent.</summary>
    public async Task<Outcome> Send(string key, string from, string to, Mail mail, IReadOnlyList<Picture> pictures, string id, CancellationToken cancel)
    {
        using var ask = new HttpRequestMessage(HttpMethod.Post, new Uri(address, "emails")) { Content = JsonContent.Create(Say(from, to, mail, pictures)) };
        ask.Headers.Authorization = new("Bearer", key);
        ask.Headers.Add("Idempotency-Key", $"movo-{id}");
        try
        {
            using var answer = await clients.CreateClient(Client).SendAsync(ask, cancel);
            if (answer.IsSuccessStatusCode) return new(Fate.Sent, Used: Number(answer, "x-resend-daily-quota"), Paid: !answer.Headers.Contains("x-resend-daily-quota") && answer.Headers.Contains("x-resend-monthly-quota"));
            var (name, message) = Read(await answer.Content.ReadAsStringAsync(cancel));
            return Judge((int)answer.StatusCode, name, message, Number(answer, "retry-after"));
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !cancel.IsCancellationRequested)
        {
            // Without a connection nothing was sent. Anything after that may have arrived
            var never = e is HttpRequestException { HttpRequestError: HttpRequestError.NameResolutionError or HttpRequestError.ConnectionError or HttpRequestError.SecureConnectionError };
            return new(Fate.Later, "offline", "Resend doesn't answer. Check that this server can reach the internet, then try again.", Unsure: !never);
        }
    }

    /// <summary>Pictures travel inside the letter, so nobody outside learns when it is opened, and it shows them without asking this server.</summary>
    static Dictionary<string, object> Say(string from, string to, Mail mail, IReadOnlyList<Picture> pictures)
    {
        var say = new Dictionary<string, object> { ["from"] = $"movo <{from}>", ["to"] = new[] { to }, ["subject"] = mail.Subject, ["html"] = Letters.Fill(mail, [.. pictures.Select((p, i) => (p.Id, $"cid:poster-{i + 1}"))]), ["text"] = mail.Text };
        if (pictures.Count > 0 && (!mail.Row || pictures.Count >= Letters.InRow))
            say["attachments"] = pictures.Select((p, i) => new Dictionary<string, object> { ["content"] = Convert.ToBase64String(p.Bytes), ["filename"] = p.Name, ["content_id"] = $"poster-{i + 1}", ["content_type"] = p.Kind }).ToList();
        return say;
    }

    static Outcome Judge(int status, string name, string message, int? wait)
    {
        bool Says(string what) => message.Contains(what, StringComparison.OrdinalIgnoreCase);
        return (status, name) switch
        {
            // The number was used before with other words in it, so the first one went out
            (409, "invalid_idempotent_request") => new(Fate.Sent),
            (409, _) => new(Fate.Later, "busy", "Resend is still working on the last try.", Unsure: true),
            (429, "daily_quota_exceeded") => new(Fate.Full, "full", "Your Resend account has reached its limit for today, perhaps with something else you use it for. It starts again at midnight UTC."),
            (429, "monthly_quota_exceeded") => new(Fate.Full, "full", "Your Resend account has reached its limit for this month. It starts again next month, or with a paid plan at Resend."),
            (429, _) => new(Fate.Later, "busy", "Resend had too many emails at once. Try again in a minute.", Wait: TimeSpan.FromSeconds(Math.Clamp(wait ?? 0, 0, 3600))),
            _ when Says("testing emails") => new(Fate.Refused, "own-address", "resend.dev belongs to Resend and is for trying things out. It delivers to the address of your own Resend account and to nobody else. Add a domain you own.", "domain"),
            _ when Says("associated domain with your API key") || Says("not authorized to send emails from") => new(Fate.Refused, "key", "This key was made for another domain. Make a new one in Resend for the domain above and paste it here.", "key"),
            (403, _) when Says("not verified") => new(Fate.Refused, "records", "Resend hasn't verified this domain yet. If a record is marked as missing there, compare it with what you pasted. If they are all there, it only needs time.", "records"),
            (401 or 403, _) or (400, _) when status != 400 || Says("API key") => new(Fate.Refused, "key", "Resend refuses this key. It may be cut short, or deleted in Resend. A key is shown only once, so make a new one there and paste it here.", "key"),
            (>= 500, _) => new(Fate.Later, "offline", "Resend has a problem of its own right now. Try again in a while.", Unsure: true),
            _ when Says("`from`") => new(Fate.Refused, "from", "Resend doesn't accept the address movo writes from. Check it.", "from"),
            _ => new(Fate.Never, "address", "Resend doesn't deliver to this address. Check it for a typing mistake.", "to"),
        };
    }

    static (string Name, string Message) Read(string text)
    {
        try
        {
            using var json = JsonDocument.Parse(text);
            string Field(string name) => json.RootElement.TryGetProperty(name, out var v) && v.ValueKind is JsonValueKind.String ? v.GetString()! : "";
            return json.RootElement.ValueKind is JsonValueKind.Object ? (Field("name"), Field("message")) : ("", "");
        }
        catch (JsonException) { return ("", ""); }
    }

    static int? Number(HttpResponseMessage answer, string header) => answer.Headers.TryGetValues(header, out var v) && int.TryParse(v.First(), out var n) && n >= 0 ? n : null;
}

/// <summary>What movo writes with. The key is locked.</summary>
public sealed class EmailAccount
{
    public string? From { get; set; }
    public string? Domain { get; set; }
    public string? Key { get; set; }
}

/// <summary>What Undo puts back. The outbox throws it away after a minute.</summary>
public sealed class EmailWas
{
    public EmailAccount? Account { get; set; }
    public DateTimeOffset At { get; set; }
}

/// <summary>A setup that isn't finished: what was typed so far, so it can wait for days until a domain is verified.</summary>
public sealed class EmailPlan
{
    public bool Started { get; set; }
    public IReadOnlyList<EmailStep> Done { get; set; } = [];
    public string? Domain { get; set; }
    public string? From { get; set; }
    public string? Key { get; set; }
}

/// <summary>How today goes. Resend counts days in UTC. Trouble is what went wrong last, until something gets through again.</summary>
public sealed class EmailDay
{
    /// <summary>What Resend's free plan sends in a day, and how many of them movo keeps for new passwords and invites.</summary>
    public const int Most = 100, Kept = 10;

    public static readonly Outcome IsFull = new(Fate.Full, "full", $"Today's {Most} emails are used up. Resend starts again at midnight UTC.");

    public static readonly Outcome IsKept = new(Fate.Full, "full", $"movo keeps the last {Kept} emails of the day for passwords and invites. This one goes out after midnight UTC.");

    public DateOnly Day { get; set; }
    public int Used { get; set; }
    /// <summary>Only the free plan has a daily limit.</summary>
    public bool Paid { get; set; }
    public bool Full { get; set; }
    /// <summary>Somebody says there is room again. The next letter finds out.</summary>
    public bool Ask { get; set; }
    public bool Refused { get; set; }
    public string? Trouble { get; set; }

    public static DateTimeOffset Midnight(DateTimeOffset now) => new(now.UtcDateTime.Date.AddDays(1), TimeSpan.Zero);

    public EmailDay On(DateTimeOffset now) => DateOnly.FromDateTime(now.UtcDateTime) is var today && today == Day ? this : new() { Day = today, Paid = Paid, Refused = Refused, Trouble = Full ? null : Trouble };
}
