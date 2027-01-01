using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Movo.Contracts;

namespace Movo;

/// <summary>Who is asking. An endpoint gets it by having a <c>Caller</c> parameter.</summary>
public sealed record Caller(string Id, string Name, Role Role, string SessionId)
{
    public bool RunsMovo => Role is Role.Owner or Role.Admin;

    public static ValueTask<Caller?> BindAsync(HttpContext c) => ValueTask.FromResult(Of(c.User));

    public static Caller? Of(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier) is { } id
        ? new(id, user.Identity!.Name!, Enum.Parse<Role>(user.FindFirstValue(ClaimTypes.Role)!), user.FindFirstValue("session")!) : null;
}

/// <summary>Starts and ends sessions. A browser keeps the token in a cookie scripts can't read; the phone app sends it as a bearer token.</summary>
public sealed class Sessions(Db db, Seen seen, TimeProvider clock)
{
    public const string Cookie = "movo";
    static readonly TimeSpan Life = TimeSpan.FromDays(90);

    public async Task<string> Start(string personId, string device, CancellationToken cancel = default)
    {
        var token = Ids.Secret();
        var now = clock.GetUtcNow();
        db.Sessions.Add(new() { Id = Ids.New(), PersonId = personId, TokenHash = Ids.Hash(token), Device = device, StartedAt = now, SeenAt = now });
        await db.SaveChangesAsync(cancel);
        return token;
    }

    public static void GiveCookie(HttpContext c, string token) =>
        c.Response.Cookies.Append(Cookie, token, new() { HttpOnly = true, SameSite = SameSiteMode.Lax, Secure = c.Request.IsHttps, Path = "/", MaxAge = Life, IsEssential = true });

    public static void TakeCookie(HttpContext c) => c.Response.Cookies.Delete(Cookie, new() { HttpOnly = true, SameSite = SameSiteMode.Lax, Secure = c.Request.IsHttps, Path = "/" });

    public Task End(string personId, string? sessionId = null, string? except = null, CancellationToken cancel = default) =>
        db.Sessions.Where(s => s.PersonId == personId && (sessionId == null || s.Id == sessionId) && s.Id != except).ExecuteDeleteAsync(cancel);

    internal async Task<(Person, Session)?> Find(string token, CancellationToken cancel)
    {
        var hash = Ids.Hash(token);
        var now = clock.GetUtcNow();
        var session = await db.Sessions.FirstOrDefaultAsync(s => s.TokenHash == hash, cancel);
        if (session is null) return null;
        var last = seen.At(session);
        if (last < now - Life || await db.People.FirstOrDefaultAsync(p => p.Id == session.PersonId, cancel) is not { } person) return null;
        if (now - last > TimeSpan.FromMinutes(1)) seen.Note(session, now);
        return (person, session);
    }
}

public sealed class SessionAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory log, UrlEncoder encoder, Sessions sessions) : AuthenticationHandler<AuthenticationSchemeOptions>(options, log, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (Context.Features.Get<Inside>() is { Who: var me }) return Are(me.Id, me.Name, me.Role, me.SessionId);
        var header = Request.Headers.Authorization.ToString();
        var token = header.StartsWith("Bearer ", StringComparison.Ordinal) ? header[7..] : Request.Cookies[Sessions.Cookie];
        if (string.IsNullOrEmpty(token) || await sessions.Find(token, Context.RequestAborted) is not var (person, session)) return AuthenticateResult.NoResult();
        return Are(person.Id, person.Name, person.Role, session.Id);
    }

    AuthenticateResult Are(string id, string name, Role role, string session) =>
        AuthenticateResult.Success(new(new(new ClaimsIdentity([new(ClaimTypes.NameIdentifier, id), new(ClaimTypes.Name, name), new(ClaimTypes.Role, role.ToString()), new("session", session)], Scheme.Name)), Scheme.Name));

    protected override Task HandleChallengeAsync(AuthenticationProperties properties) => Say(401, "signed-out", "Sign in first.");

    protected override Task HandleForbiddenAsync(AuthenticationProperties properties) => Say(403, "not-allowed", "Your account can't do this.");

    Task Say(int status, string code, string message)
    {
        Response.StatusCode = status;
        return Response.WriteAsJsonAsync(new ProblemView(code, message, null), Json.Options);
    }
}

public static class Access
{
    internal static void Policies(AuthorizationOptions o)
    {
        o.FallbackPolicy = o.DefaultPolicy;
        o.AddPolicy(nameof(RunsMovo), p => p.RequireRole(nameof(Role.Owner), nameof(Role.Admin)));
        o.AddPolicy(nameof(OwnerOnly), p => p.RequireRole(nameof(Role.Owner)));
    }

    /// <summary>The owner and the admins.</summary>
    public static T RunsMovo<T>(this T endpoint) where T : IEndpointConventionBuilder => endpoint.RequireAuthorization(nameof(RunsMovo));

    public static T OwnerOnly<T>(this T endpoint) where T : IEndpointConventionBuilder => endpoint.RequireAuthorization(nameof(OwnerOnly));
}
