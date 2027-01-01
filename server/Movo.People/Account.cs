using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.People;

/// <summary>What everybody does with their own account.</summary>
static class Account
{
    public static void Map(RouteGroupBuilder api)
    {
        api.MapGet("", async (Caller me, Db db, Household home, Seen seen, CancellationToken cancel) =>
        {
            var person = await db.People.AsNoTracking().FirstAsync(p => p.Id == me.Id, cancel);
            return new AccountView(seen.View(person), person.PasswordHash is not null, person.Role is not Role.Owner || !await db.People.AnyAsync(p => p.Id != me.Id, cancel), await home.Devices(me.Id, me, cancel));
        });

        api.MapPut("", async (AccountForm form, Caller me, Db db, Live live, CancellationToken cancel) =>
        {
            var (name, email) = (form.Name is null ? null : Words.Name(form.Name), Words.Email(form.Email));
            await db.InTurn(async () =>
            {
                var person = await db.People.FirstAsync(p => p.Id == me.Id, cancel);
                await db.MustBeFree(name ??= person.Name, email, me.Id, cancel);
                (person.Name, person.Email) = (name, email);
                await db.SaveChangesAsync(cancel);
            }, cancel);
            await live.Changed("people", "me");
        });

        // Not together with the name and the address: a page for the picture would have to send those along, and could bring back old ones
        api.MapPut("/picture", async (PictureForm form, Caller me, Db db, Live live, CancellationToken cancel) =>
        {
            var picture = Words.Picture(form.Picture);
            await db.InTurn(async () =>
            {
                await db.PictureMustBeFree(picture, me.Id, cancel);
                await db.People.Where(p => p.Id == me.Id).ExecuteUpdateAsync(p => p.SetProperty(x => x.Picture, picture), cancel);
            }, cancel);
            await live.Changed("people", "me");
        });

        // Everybody may ask, also somebody who sees nobody's page. So it tells the name to a picture and nothing else about a person
        api.MapGet("/pictures", async (Caller me, Db db, CancellationToken cancel) => new TakenPictures(await db.People.AsNoTracking()
            .Where(p => p.Picture != null && p.Id != me.Id).OrderBy(p => p.JoinedAt).Select(p => new TakenPicture(p.Picture!, new(p.Id, p.Name))).ToListAsync(cancel)));

        api.MapPut("/password", async (PasswordForm form, Caller me, Db db, Passwords passwords, Sessions sessions, Tries tries, NewPassword news, Live live, CancellationToken cancel) =>
        {
            var person = await db.People.FirstAsync(p => p.Id == me.Id, cancel);
            if (person.PasswordHash is null) throw new Problem("jellyfin", "You sign in with your Jellyfin password. It's changed in Jellyfin.");
            tries.Take($"password {me.Id}", 10);
            if (!passwords.Fits(person, form.Current)) throw new Problem("wrong", "This isn't the current password. Try again.", "current");
            tries.Forget($"password {me.Id}");
            person.PasswordHash = passwords.Hash(form.Password, person.Name, person.Role is Role.Owner);
            await db.SaveChangesAsync(cancel);
            await sessions.End(me.Id, except: me.SessionId, cancel: cancel);
            await news.Changed(person, form.Password, cancel);
            await live.Changed("people", "me");
        });

        // For a phone's camera. The answer only goes back to whoever has this page open
        api.MapGet("/address", async (HttpContext c, Links links, CancellationToken cancel) => await links.Find(c, cancel) is var (at, reach) ? new MovoAddress(at, reach) : null);

        api.MapDelete("/devices/{id}", async (string id, Caller me, SignedOut signedOut, Db db, Live live, CancellationToken cancel) =>
        {
            await signedOut.Take(db, me.Id, id, cancel);
            await live.Changed("people", "me");
        });

        api.MapPost("/devices/{id}/undo", async (string id, Caller me, SignedOut signedOut, Db db, Live live, CancellationToken cancel) =>
        {
            await signedOut.GiveBack(db, me.Id, id, cancel);
            await live.Changed("people", "me");
        });

        api.MapDelete("", async (Caller me, HttpContext c, Household home, CancellationToken cancel) =>
        {
            await home.Remove(me.Id, me, cancel);
            Sessions.TakeCookie(c);
        });
    }

    /// <summary>People sign in with either, so nobody may share one.</summary>
    public static async Task MustBeFree(this Db db, string name, string? email, string? except, CancellationToken cancel)
    {
        var others = await db.People.AsNoTracking().Where(p => p.Id != except).ToListAsync(cancel);
        if (others.Any(p => Words.Same(p.Name, name))) throw new Problem("taken", "Somebody here already has this name. Choose another one.", "name");
        if (email is not null && others.Any(p => string.Equals(p.Email, email, StringComparison.OrdinalIgnoreCase))) throw new Problem("taken", "Somebody here already uses this address.", "email");
    }
}

/// <summary>Devices that were signed out a moment ago, for Undo. Kept in memory for two minutes, and only good while the password is still the same one.</summary>
public sealed class SignedOut(Seen seen, TimeProvider clock)
{
    readonly Dictionary<string, (Session Session, string? Password, DateTimeOffset Until)> just = [];

    public async Task Take(Db db, string personId, string sessionId, CancellationToken cancel)
    {
        var one = await db.Sessions.AsNoTracking().FirstOrDefaultAsync(s => s.Id == sessionId && s.PersonId == personId, cancel);
        if (one is null) return;
        one.SeenAt = seen.At(one);
        var password = await db.People.Where(p => p.Id == personId).Select(p => p.PasswordHash).FirstAsync(cancel);
        await db.Sessions.Where(s => s.Id == sessionId).ExecuteDeleteAsync(cancel);
        lock (just)
        {
            foreach (var old in just.Where(j => j.Value.Until < clock.GetUtcNow()).Select(j => j.Key).ToList()) just.Remove(old);
            just[sessionId] = (one, password, clock.GetUtcNow().AddMinutes(2));
        }
    }

    public async Task GiveBack(Db db, string personId, string sessionId, CancellationToken cancel)
    {
        (Session Session, string? Password, DateTimeOffset Until) was;
        lock (just)
            if (!just.Remove(sessionId, out was) || was.Session.PersonId != personId || was.Until < clock.GetUtcNow()) throw Late();
        if (!await db.People.AnyAsync(p => p.Id == personId && p.PasswordHash == was.Password, cancel)) throw Late();
        db.Sessions.Add(was.Session);
        await db.SaveChangesAsync(cancel);
    }

    static Problem Late() => new("late", "It's too late to undo this. The device has to sign in again.");
}
