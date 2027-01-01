using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.People;

/// <summary>
/// The people here, and who may do what to whom. There is always exactly one owner: nobody can remove or change them, and they only leave by
/// handing movo to an admin, or as the last one in the house.
/// </summary>
public sealed class Household(Db db, Bus bus, Live live, Resets resets, Seen seen, TimeProvider clock) : IPeople
{
    public async Task<string> OwnerLink(string at, CancellationToken cancel = default) => (await OwnerKey(at, cancel)).Link;

    public async Task<(string Link, string Code)> OwnerKey(string at, CancellationToken cancel = default)
    {
        var owner = await db.People.Where(p => p.Role == Role.Owner).Select(p => p.Id).FirstOrDefaultAsync(cancel) ?? throw new Problem("setup", "This movo has no owner yet. Open it to set it up.");
        var made = await resets.Make(owner, at.TrimEnd('/'), byHand: true, cancel);
        return (made.Link, made.Code);
    }

    public async Task<PersonView?> Get(string id, CancellationToken cancel = default) => await db.People.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, cancel) is { } person ? seen.View(person) : null;

    public async Task<IReadOnlyList<PersonView>> All(CancellationToken cancel = default) => [.. (await db.People.AsNoTracking().OrderBy(p => p.JoinedAt).ToListAsync(cancel)).Select(seen.View)];

    public async Task<IReadOnlyList<SignedInDevice>> Devices(string personId, Caller me, CancellationToken cancel) =>
        [.. (await db.Sessions.AsNoTracking().Where(s => s.PersonId == personId).OrderByDescending(s => s.StartedAt).ToListAsync(cancel))
            .Select(s => new SignedInDevice(s.Id, s.Device, s.StartedAt, seen.At(s), s.Id == me.SessionId)).Where(d => d.SeenAt > clock.GetUtcNow().AddDays(-90))];

    public static PersonMay May(string myId, Role mine, Person other)
    {
        var change = other.Id != myId && other.Role is not Role.Owner && (mine is Role.Owner || mine is Role.Admin && other.Role is not Role.Admin);
        return new(!change ? [] : mine is Role.Owner ? [Role.Admin, Role.Member, Role.Viewer] : [Role.Member, Role.Viewer], change, change && mine is Role.Owner && other.Role is not Role.Viewer);
    }

    /// <summary>Changes somebody, after a look at who both of them are right now.</summary>
    public async Task Change(string id, Caller me, Func<Person, PersonMay, Task> change, CancellationToken cancel)
    {
        await db.InTurn(async () =>
        {
            var other = await db.People.FirstOrDefaultAsync(p => p.Id == id, cancel) ?? throw Problem.Missing("This person is gone. Their account was removed.");
            var mine = await db.People.Where(p => p.Id == me.Id).Select(p => p.Role).FirstAsync(cancel);
            var may = May(me.Id, mine, other);
            if (!may.Change) throw Problem.NotAllowed(id == me.Id ? "You can't change this for yourself." : other.Role is Role.Owner ? "Nobody can change the owner." : "Only the owner can change an admin.");
            await change(other, may);
            await db.SaveChangesAsync(cancel);
        }, cancel);
        await live.Changed("people", "invites", "me");
    }

    /// <summary>The person, when this caller may change them. A letter goes out after this: nothing else could be saved while it is on its way.</summary>
    public async Task<Person> Changeable(string id, Caller me, CancellationToken cancel)
    {
        Person? them = null;
        await Change(id, me, (person, _) => Task.FromResult(them = person), cancel);
        return them!;
    }

    public static void Give(Person person, Role role)
    {
        person.Role = role;
        // People who run movo say yes themselves. The limit stays, for when somebody is a member again
        if (role is Role.Owner or Role.Admin) person.SkipsApproval = true;
    }

    public static Limit? Sensible(Limit? limit) => limit is null or { Count: >= 1 and <= 100 } ? limit : throw new Problem("limit", "A limit is between 1 and 100 titles.", "limit");

    public async Task Remove(string id, Caller me, CancellationToken cancel)
    {
        var empty = false;
        await db.InTurn(async () =>
        {
            var people = await db.People.ToListAsync(cancel);
            var person = people.FirstOrDefault(p => p.Id == id) ?? throw Problem.Missing("This person is gone already.");
            empty = people.Count == 1;
            if (id != me.Id && !May(me.Id, people.First(p => p.Id == me.Id).Role, person).Change) throw Problem.NotAllowed(person.Role is Role.Owner ? "The owner can't be removed." : "Only the owner can remove an admin.");
            if (id == me.Id && person.Role is Role.Owner && !empty) throw new Problem("owner", "movo needs somebody who runs it. Hand it to an admin first, on their page under People.");
            await Withdraw(i => i.ById == id, cancel);
            await db.People.Where(p => p.Id == id).ExecuteDeleteAsync(cancel);
            if (!empty) return;
            // Nobody is left: the next one starts at the setup guide
            foreach (var key in new[] { nameof(SetupGuide), nameof(ServerInfo) }) await db.Settings.Where(s => s.Key == key).ExecuteDeleteAsync(cancel);
        }, cancel);
        await bus.Say(new PersonLeft(id), CancellationToken.None);
        await live.Changed("people", "invites", "me", empty ? "settings" : "requests");
    }

    /// <summary>A link must not outlive the right to make it.</summary>
    public Task Withdraw(System.Linq.Expressions.Expression<Func<Invite, bool>> which, CancellationToken cancel) =>
        db.Set<Invite>().Where(which).ExecuteUpdateAsync(i => i.SetProperty(x => x.Withdrawn, true).SetProperty(x => x.Locked, (string?)null), cancel);
}

static class PeoplePages
{
    public static void Map(RouteGroupBuilder api)
    {
        api.MapGet("", (Household home, CancellationToken cancel) => home.All(cancel));

        api.MapGet("/left", async (Household home, IRequests requests, CancellationToken cancel) =>
            await requests.Left([.. (await home.All(cancel)).Where(p => p is { Role: Role.Member, Limit: not null }).Select(p => p.Id)], cancel));

        api.MapGet("/{id}", async (string id, Caller me, Db db, Household home, Seen seen, CancellationToken cancel) =>
        {
            var person = await db.People.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, cancel) ?? throw Problem.Missing("This person is gone. Their account was removed.");
            var may = Household.May(me.Id, me.Role, person);
            return new PersonPage(seen.View(person), person.JoinedAt, may.Change || id == me.Id ? await home.Devices(id, me, cancel) : [], may);
        });

        api.MapPut("/{id}/role", (string id, RoleForm form, Caller me, Household home, CancellationToken cancel) => home.Change(id, me, async (person, may) =>
        {
            if (!may.Roles.Contains(form.Role)) throw Problem.NotAllowed(form.Role is Role.Owner ? "Hand movo over to make somebody the owner." : "Only the owner can make somebody an admin.");
            if (person.Role is Role.Admin && form.Role is not Role.Admin) await home.Withdraw(i => i.ById == id, cancel);
            Household.Give(person, form.Role);
        }, cancel));

        api.MapPut("/{id}/asking", (string id, AskingForm form, Caller me, Household home, CancellationToken cancel) => home.Change(id, me, (person, _) =>
        {
            if (person.Role is not Role.Member) throw new Problem("role", person.Role is Role.Viewer ? "A viewer can't ask for titles. Make them a member first." : "An admin has no limit and needs no approval.");
            (person.SkipsApproval, person.Limit) = (form.SkipsApproval, Household.Sensible(form.Limit));
            return Task.CompletedTask;
        }, cancel));

        api.MapPost("/{id}/owner", (string id, Caller me, Db db, Household home, CancellationToken cancel) => home.Change(id, me, async (person, may) =>
        {
            if (!may.HandOver) throw new Problem("role", "A viewer can't take over. Make them a member first.");
            Household.Give(await db.People.FirstAsync(p => p.Id == me.Id, cancel), Role.Admin);
            Household.Give(person, Role.Owner);
            // Who becomes an admin is up to the new owner now
            await home.Withdraw(i => i.Role == Role.Admin, cancel);
        }, cancel)).OwnerOnly();

        api.MapDelete("/{id}/devices/{device}", (string id, string device, Caller me, SignedOut signedOut, Db db, Household home, CancellationToken cancel) => home.Change(id, me, (_, _) => signedOut.Take(db, id, device, cancel), cancel));
        api.MapPost("/{id}/devices/{device}/undo", (string id, string device, Caller me, SignedOut signedOut, Db db, Household home, CancellationToken cancel) => home.Change(id, me, (_, _) => signedOut.GiveBack(db, id, device, cancel), cancel));

        api.MapPost("/{id}/password", async (string id, Caller me, HttpContext c, Household home, NewPassword news, CancellationToken cancel) => await news.LinkFor(await home.Changeable(id, me, cancel), c, cancel));
        api.MapPost("/{id}/password/letter", async (string id, PasswordLetterForm form, Caller me, HttpContext c, Household home, NewPassword news, CancellationToken cancel) => await news.Send(await home.Changeable(id, me, cancel), form, c, cancel));

        api.MapDelete("/{id}", (string id, Caller me, Household home, CancellationToken cancel) =>
            id == me.Id ? throw new Problem("self", "Delete your own account on your account page.") : home.Remove(id, me, cancel));
    }
}
