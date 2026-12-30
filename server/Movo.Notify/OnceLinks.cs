using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>A button in a message on a phone. It works once, for one answer of one person. RequestId is null in a test. Wants is what the message said they ask for, and Message is the message it stands in.</summary>
public sealed class Once
{
    public required string Hash { get; init; }
    public required string PersonId { get; init; }
    public string? RequestId { get; init; }
    public string? Wants { get; init; }
    public string? Message { get; init; }
    public bool Approve { get; init; }
    public DateTimeOffset Until { get; init; }
}

/// <summary>
/// /api/once: Approve and Decline, pressed on the phone. The address is the only key, so it is long, and movo keeps a hash of it.
/// A button hands back what its message said, so it can't say yes to anything that was added later.
/// </summary>
public static class OnceLinks
{
    static readonly TimeSpan Life = TimeSpan.FromDays(7);

    static string Hash(string secret) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(secret)));

    public static async Task<IReadOnlyList<Ntfy.Pressed>> For(Db db, string personId, Push push, string message, string home, DateTimeOffset now, CancellationToken cancel)
    {
        // Sent a second time, it takes the place of the first on the phone. The buttons of one that asked for less stay, to say why they do nothing
        await db.Set<Once>().Where(o => o.Until < now || o.Message == message && o.PersonId == personId && o.Wants == push.Wants).ExecuteDeleteAsync(cancel);
        var (yes, no) = (Ids.Secret(), Ids.Secret());
        foreach (var (secret, approve) in new[] { (yes, true), (no, false) })
            db.Add(new Once { Hash = Hash(secret), PersonId = personId, RequestId = push.RequestId, Wants = push.Wants, Message = message, Approve = approve, Until = now + Life });
        await db.SaveChangesAsync(cancel);
        return [new("Approve", $"{home}/api/once/{yes}"), new("Decline", $"{home}/api/once/{no}")];
    }

    /// <summary>Every button of this request, on everybody's phone.</summary>
    public static Task End(Db db, string requestId, CancellationToken cancel) => db.Set<Once>().Where(o => o.RequestId == requestId).ExecuteDeleteAsync(cancel);

    public static void Map(RouteGroupBuilder at) => at.MapPost("/{secret}", async (string secret, Db db, IRequests requests, Outbox outbox, TimeProvider clock, CancellationToken cancel) =>
    {
        var (hash, now) = (Hash(secret), clock.GetUtcNow());
        var all = db.Set<Once>();
        if (await all.AsNoTracking().FirstOrDefaultAsync(o => o.Hash == hash && o.Until > now, cancel) is not { } one) throw new Problem("used", "This button was used already, or it is too old. Open movo to see where it stands.", status: 410);
        // The rules are asked again now: they may have changed since the message went out
        if (await db.People.AsNoTracking().FirstOrDefaultAsync(p => p.Id == one.PersonId, cancel) is not { Role: Role.Owner or Role.Admin }) throw Problem.NotAllowed("Only somebody who runs movo can answer this.");
        if (one.RequestId is { } request)
        {
            try
            {
                if (one.Wants is null) throw new Problem("old", "This message is too old for its buttons. Open movo to see what it asks for now.");
                await requests.Decide(request, one.PersonId, one.Approve, one.Wants, cancel);
            }
            catch (Problem p)
            {
                // ntfy only shows that the button failed. So the reason takes the place of the message, and opens the request. The button stays, and says the same again
                var said = p.Message.Split(". ", 2);
                db.Add(outbox.New(Way.Phone, PostKind.News, one.PersonId, "", outbox.Lock(new Push(said[0].TrimEnd('.'), said.ElementAtOrDefault(1) ?? "Open movo to see where it stands.", $"/requests/{Uri.EscapeDataString(request)}", NewsKind.Asked, InPlaceOf: one.Message)), TimeSpan.FromHours(1)));
                await db.SaveChangesAsync(cancel);
                outbox.Nudge();
                throw;
            }
        }

        // Both, because the answer is given
        await all.Where(o => o.PersonId == one.PersonId && o.RequestId == one.RequestId).ExecuteDeleteAsync(default);
        return Results.NoContent();
    }).AllowAnonymous();
}

/// <summary>Answered anywhere, so the buttons on every phone end.</summary>
public sealed class Answered(IDbContextFactory<Db> dbs) : IHandle<RequestMoved>
{
    public async Task Handle(RequestMoved moved, CancellationToken cancel)
    {
        if (moved is not { From: RequestState.Asked, To: not RequestState.Asked }) return;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        await OnceLinks.End(db, moved.RequestId, cancel);
    }
}
