using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>What a phone or a computer shows. Path is the page in movo it opens. Kind is null for a test. Wants is what the request asks for, as <see cref="Note.About"/> says it. InPlaceOf is the message this one replaces on the phone.</summary>
public sealed record Push(string Title, string Body, string Path, NewsKind? Kind = null, string? RequestId = null, string? Wants = null, string? InPlaceOf = null)
{
    /// <summary>A movie or a series stands first where the news is about one, and what happened to it below.</summary>
    public static Push About(NewsKind kind, string text, string link, Film? film, string? under, string? requestId, string? wants)
    {
        under = string.IsNullOrWhiteSpace(under) ? null : Letters.Clean(under, 300);
        var (title, body) = (kind, film?.Name) switch
        {
            (NewsKind.Approved, { } name) => (name, under ?? "Approved. movo is looking for it"),
            (NewsKind.Declined, { } name) => (name, under ?? "Declined"),
            (NewsKind.Ready, { } name) => (name, under ?? "Ready to watch"),
            (NewsKind.Question, { } name) => (name, under ?? (text.StartsWith($"{name}: ", StringComparison.Ordinal) ? text[(name.Length + 2)..] : text)),
            (NewsKind.Answer or NewsKind.Problem, { } name) => (name, under ?? text),
            (NewsKind.Asked, not null) => (text, under ?? $"{(film!.Series ? "Series" : "Movie")}{(film.Year is { } year ? $", {year}" : "")}"),
            (NewsKind.SignIn, _) => ("New sign-in", under ?? text),
            _ => (text, under ?? film?.Name ?? Letters.Under(kind)),
        };
        return new(title, body, link.StartsWith('/') ? link : "/notes", kind, requestId, wants);
    }

    /// <summary>For people who don't want names of titles on their way: that something happened, and nothing else. The address of a page would say it too.</summary>
    public Push Quiet() => Kind is null ? this : new(Kind switch
    {
        NewsKind.Asked or NewsKind.Answer => "Somebody asks for something",
        NewsKind.Approved or NewsKind.Declined or NewsKind.Question => "There is an answer to your request",
        NewsKind.Ready => "Something you asked for is ready",
        NewsKind.Joined => "Somebody joined movo",
        NewsKind.SignIn => "New sign-in",
        _ => "Something needs a look",
    }, "Open movo to see what it is", "/notes", Kind, InPlaceOf: InPlaceOf);
}

/// <summary>Two ways, and both can be on: ntfy.sh for everybody, and a server of their own. Address, Key and Trouble are about the second.</summary>
public sealed class NtfyServer
{
    public bool Public { get; set; }
    /// <summary>How far they are with the list for ntfy.sh.</summary>
    public IReadOnlyList<NtfyStep> PublicDone { get; set; } = [];
    public string? PublicTrouble { get; set; }
    public string? Address { get; set; }
    public string? Key { get; set; }
    public bool ShowTitles { get; set; } = true;
    public string? Trouble { get; set; }

    [System.Text.Json.Serialization.JsonIgnore]
    public bool Works => Public || Address is not null;

    public bool OwnFor(Reaches me) => Address is not null && (me.Own || !Public);
}

/// <summary>What Undo puts back. The outbox throws it away after a minute.</summary>
public sealed class NtfyWas
{
    public NtfyServer? Server { get; set; }
    public DateTimeOffset At { get; set; }
}

public sealed class NtfyPlan
{
    public bool Started { get; set; }
    public IReadOnlyList<NtfyStep> Done { get; set; } = [];
    public string? Address { get; set; }
    public string? Key { get; set; }
}

/// <summary>Checked against docs.ntfy.sh: publish (as JSON, access tokens, sequence_id, action buttons) and config (health, access).</summary>
public sealed class Ntfy(IHttpClientFactory clients, IConfiguration settings, Secrets secrets, TimeProvider clock)
{
    public const string Client = "ntfy";

    /// <summary>The public server, for people who don't run their own.</summary>
    public string Public { get; } = (settings["Outside:Ntfy"] ?? "https://ntfy.sh").TrimEnd('/');

    /// <summary>Whoever knows a topic can read it, so it is long: 160 random bits.</summary>
    public static string NewTopic() => $"movo-{System.Security.Cryptography.RandomNumberGenerator.GetString("abcdefghijkmnpqrstuvwxyz23456789", 32)}";

    public async Task<Outcome> Send(Db db, Outgoing one, Push push, CancellationToken cancel)
    {
        var all = new Settings(db);
        var server = await all.Get<NtfyServer>(cancel);
        var plan = one.Kind is PostKind.Test ? await all.Get<NtfyPlan>(cancel) : new();
        if (plan.Address is not null) (server.Address, server.Key) = (plan.Address, plan.Key);
        var me = await db.Set<Reaches>().AsNoTracking().FirstOrDefaultAsync(x => x.PersonId == one.PersonId, cancel);
        var own = one.Kind is PostKind.Test ? push == Example : me is not null && server.OwnFor(me);
        var address = own ? server.Address : server.Public ? Public : null;
        if (address is null || me?.Topic is null || !me.PhoneOn && one.Kind is not PostKind.Test) return new(Fate.Never, "phone-off", "ntfy was switched off before this went out.");

        // Asked now, not when it was written: the owner may have changed their mind since
        if (!server.ShowTitles) push = push.Quiet();
        var home = (await all.Get<ServerInfo>(cancel)).Address;
        // Buttons only through a server of their own: whoever reads the message could press them. Not without the title either, or nobody knows what they approve
        var buttons = home is not null && own && (push is { RequestId: not null, Wants: not null } || push == Example) ? await OnceLinks.For(db, one.PersonId!, push, push.InPlaceOf ?? one.Id, home, clock.GetUtcNow(), cancel) : null;
        var outcome = await Publish(address, own ? server.Key : null, new(secrets.Open(me.Topic), push.Title, push.Body, home is null ? null : home + push.Path, push.InPlaceOf ?? one.Id, buttons), cancel);

        // What goes wrong during a test belongs to the person who is testing
        if (one.Kind is not PostKind.Test)
        {
            var trouble = outcome.Fate is Fate.Sent or Fate.Never ? null : outcome.Why;
            var now = await all.Get<NtfyServer>(default);
            if ((own ? now.Trouble : now.PublicTrouble) != trouble) await db.Change<NtfyServer>(n => (n.Trouble, n.PublicTrouble) = own ? (trouble, n.PublicTrouble) : (n.Trouble, trouble), default);
        }

        return outcome;
    }

    // sequence_id: the same one again takes the place of the first, so a second try never shows up twice
    sealed record Message(string Topic, string Title, [property: System.Text.Json.Serialization.JsonPropertyName("message")] string Body, string? Click, [property: System.Text.Json.Serialization.JsonPropertyName("sequence_id")] string Id, IReadOnlyList<Pressed>? Actions);

    public sealed record Pressed(string Label, string Url)
    {
        public string Action => "http";
        public string Method => "POST";
        public Dictionary<string, string> Headers { get; } = new() { ["X-Movo"] = "1" };
        public bool Clear => true;
    }

    async Task<Outcome> Publish(string address, string? key, Message message, CancellationToken cancel)
    {
        using var ask = new HttpRequestMessage(HttpMethod.Post, address) { Content = JsonContent.Create(message, options: new(JsonSerializerDefaults.Web) { DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull }) };
        if (key is not null) ask.Headers.Authorization = new("Bearer", secrets.Open(key));
        try
        {
            using var answer = await clients.CreateClient(Client).SendAsync(ask, cancel);
            return (int)answer.StatusCode switch
            {
                >= 200 and < 300 => new(Fate.Sent),
                401 or 403 => new(Fate.Refused, "key", key is null ? "This ntfy server wants a key before it lets movo write." : "ntfy refuses this key. Copy it again. It starts with tk_ and is 32 characters long.", "key"),
                429 => new(Fate.Later, "busy", "This ntfy server has had enough messages for now. ntfy.sh allows 250 a day.", Wait: answer.Headers.RetryAfter?.Delta),
                400 or 413 => new(Fate.Never, "ntfy", "ntfy didn't accept this message."),
                < 500 => new(Fate.Refused, "address", "Something answers at this address, but it isn't ntfy.", "address"),
                _ => new(Fate.Later, "offline", "ntfy has a problem of its own right now. Try again in a while.", Unsure: true),
            };
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !cancel.IsCancellationRequested) { return new(Fate.Later, "offline", "Nothing answers at the address of ntfy. Check that it is running.", "address", Unsure: true); }
    }

    /// <summary>Null when ntfy is there and well, or else what is wrong.</summary>
    public async Task<string?> Look(string address, CancellationToken cancel)
    {
        try
        {
            using var answer = await clients.CreateClient(Client).GetAsync($"{address}/v1/health", cancel);
            using var json = JsonDocument.Parse(await answer.Content.ReadAsStringAsync(cancel));
            return json.RootElement.TryGetProperty("healthy", out var healthy) && healthy.ValueKind is JsonValueKind.True ? null : "ntfy answers, but it says it isn't well. Its own log says more.";
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException) { return "Something answers at this address, but it isn't ntfy."; }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !cancel.IsCancellationRequested) { return "Nothing answers at this address. Check that ntfy is running, and that the number after the colon is the same as in the command."; }
    }

    /// <summary>Checked now, for the health page.</summary>
    public async Task Check(Db db, CancellationToken cancel)
    {
        var all = new Settings(db);
        var server = await all.Get<NtfyServer>(cancel);
        var (own, open) = (server.Address is { } address ? await Look(address, cancel) : null, server.Public ? await Look(Public, cancel) : null);
        // A refused key is only noticed when a message goes out. Being there doesn't put that right
        if (own is null && server.Address is not null && server.Trouble?.Contains("key") == true) own = server.Trouble;
        if ((own, open) == (server.Trouble, server.PublicTrouble)) return;
        // Looking takes a while, and somebody may have changed the rest meanwhile
        await db.Change<NtfyServer>(now => (now.Trouble, now.PublicTrouble) = (now.Address == server.Address ? own : now.Trouble, now.Public ? open : null), cancel);
    }

    /// <summary>The topic of this person, made when it is first needed.</summary>
    public Task TopicFor(Db db, string personId, CancellationToken cancel) => db.InTurn(async () =>
    {
        await Mine(db, personId, cancel);
        await db.SaveChangesAsync(cancel);
    }, cancel);

    /// <summary>The same inside a turn that has more to do. It doesn't save.</summary>
    public async Task<Reaches> Mine(Db db, string personId, CancellationToken cancel)
    {
        var me = await db.Set<Reaches>().FindAsync([personId], cancel);
        if (me is null) db.Add(me = new() { PersonId = personId });
        me.Topic ??= secrets.Lock(NewTopic());
        return me;
    }

    public static string? Tidy(string? typed) =>
        Uri.TryCreate(typed?.Trim(), UriKind.Absolute, out var u) && u.Scheme is "http" or "https" && u!.UserInfo.Length == 0 && u.Query.Length == 0 && u.Fragment.Length == 0 ? u.GetLeftPart(UriPartial.Path).TrimEnd('/') : null;

    public static readonly Push Hello = new("It works", "This is how movo reaches you", "/notes");

    /// <summary>The test of an own server has the two buttons a real request has.</summary>
    public static readonly Push Example = new("Áron asks for Past Lives", "Movie, 2023", "/requests");
}
