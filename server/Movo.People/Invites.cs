using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.People;

static class Invites
{
    public static void Map(RouteGroupBuilder api)
    {
        var run = api.MapGroup("").RunsMovo();

        run.MapGet("", async (Caller me, Db db, TimeProvider clock, CancellationToken cancel) =>
        {
            var now = clock.GetUtcNow();
            var people = await db.People.AsNoTracking().ToDictionaryAsync(p => p.Id, p => p.Ref(), cancel);
            return (await db.Set<Invite>().AsNoTracking().OrderByDescending(i => i.MadeAt).ToListAsync(cancel)).Where(i => i.State(now) is InviteState.Open).Select(i => View(i, me, people.GetValueOrDefault(i.ById))).ToList();
        });

        run.MapPost("", async (InviteForm form, Caller me, HttpContext c, Db db, Secrets secrets, Links links, Live live, TimeProvider clock, CancellationToken cancel) =>
        {
            var now = clock.GetUtcNow();
            if (form.Role is Role.Owner) throw new Problem("role", "There is only one owner. Hand movo over instead.");
            if (form.Role is Role.Admin && me.Role is not Role.Owner) throw Problem.NotAllowed("Only the owner can invite an admin.");
            if (form.Times is < 1 or > 100) throw new Problem("times", "An invite works for 1 to 100 people.", "times");
            if (form.EndsAt <= now || form.EndsAt > now.AddDays(366)) throw new Problem("ends", "Choose a day within the next year.", "endsAt");

            var secret = Ids.Secret();
            var invite = new Invite
            {
                Id = Ids.New(), SecretHash = Ids.Hash(secret), Locked = secrets.Lock(secret), ById = me.Id, Role = form.Role, Times = form.Times, MadeAt = now, EndsAt = form.EndsAt,
                SkipsApproval = form.Role is Role.Admin || form.Role is Role.Member && form.SkipsApproval, Limit = form.Role is Role.Member ? Household.Sensible(form.Limit) : null,
            };
            db.Add(invite);
            await db.SaveChangesAsync(cancel);
            await live.Changed("invites");
            return await Link(invite, secret, me, c, db, links, cancel);
        });

        run.MapGet("/{id}/link", async (string id, Caller me, HttpContext c, Db db, Secrets secrets, Links links, TimeProvider clock, CancellationToken cancel) =>
        {
            var invite = await Mine(id, me, db, cancel);
            return await Link(invite, Open(invite, secrets, clock), me, c, db, links, cancel);
        });

        run.MapPost("/{id}/letter", async (string id, InviteLetterForm form, Caller me, HttpContext c, Db db, Secrets secrets, Links links, INotify notify, Live live, TimeProvider clock, CancellationToken cancel) =>
        {
            var invite = await Mine(id, me, db, cancel);
            var secret = Open(invite, secrets, clock);
            var email = (form.Email.Trim().Length == 0 ? null : Words.Email(form.Email)) ?? throw new Problem("email", "This isn't a full email address.", "email");
            if (!await notify.CanWrite(cancel)) throw new Problem("email", "The email can't go out today. Send the link yourself.", "email");
            var link = await Link(invite, secret, me, c, db, links, cancel);
            await notify.Write(new(LetterKind.Invite, email, email, link.Link, me.Name, invite.EndsAt, invite.Times), cancel);
            invite.SentTo = email;
            await db.SaveChangesAsync(cancel);
            await live.Changed("invites");
            return View(invite, me, await By(invite, db, cancel));
        });

        // The link goes back to the page that turned it off, for Undo, and movo forgets it
        run.MapDelete("/{id}", async (string id, Caller me, HttpContext c, Db db, Secrets secrets, Links links, Live live, TimeProvider clock, CancellationToken cancel) =>
        {
            var invite = await Mine(id, me, db, cancel);
            var secret = Open(invite, secrets, clock);
            (invite.Withdrawn, invite.Locked) = (true, null);
            await db.SaveChangesAsync(cancel);
            await live.Changed("invites");
            return await Link(invite, secret, me, c, db, links, cancel);
        });

        run.MapPost("/{id}/undo", async (string id, SecretForm form, Caller me, Db db, Secrets secrets, Live live, CancellationToken cancel) =>
        {
            var invite = await Mine(id, me, db, cancel);
            if (invite.SecretHash != Ids.Hash(form.Secret)) throw Dead(InviteState.Gone);
            if (!await db.People.AnyAsync(p => p.Id == invite.ById && (p.Role == Role.Owner || p.Role == Role.Admin && invite.Role != Role.Admin), cancel)) throw new Problem("invite", "Whoever made this invite can't invite people any more. Make a new one.");
            (invite.Withdrawn, invite.Locked) = (false, secrets.Lock(form.Secret));
            await db.SaveChangesAsync(cancel);
            await live.Changed("invites");
        });

        api.MapPost("/open", async (SecretForm form, Db db, TimeProvider clock, CancellationToken cancel) =>
        {
            var invite = await Find(form.Secret, db, cancel);
            var state = invite?.State(clock.GetUtcNow()) ?? InviteState.Gone;
            // An old link stays in chats and histories for years. Once it opens nothing, it names nobody either
            if (state is not InviteState.Open) return new InviteOffer(state, null, Role.Viewer, null, false, null, null);
            var by = await By(invite!, db, cancel);
            return new InviteOffer(state, by?.Name, invite!.Role, invite.Limit, invite.SkipsApproval, invite.Times == 1 ? invite.SentTo : null, by?.Picture);
        }).AllowAnonymous();

        // Said while somebody types, so they needn't press first. Only a working invite may ask
        api.MapPost("/free", async (NameForm form, HttpContext c, Db db, Tries tries, TimeProvider clock, CancellationToken cancel) =>
        {
            tries.Take($"asks {Tries.From(c)}", 200);
            if ((await Find(form.Secret, db, cancel))?.State(clock.GetUtcNow()) is not InviteState.Open) throw Dead(InviteState.Gone);
            var people = await db.People.AsNoTracking().ToListAsync(cancel);
            return new NameIsFree(Words.Find(people, form.Name.Replace("@", "")) is null, form.Email?.Contains('@') is not true || Words.Find(people, form.Email) is null);
        }).AllowAnonymous();

        api.MapPost("/join", Join).AllowAnonymous();
    }

    static async Task<JoinedView> Join(JoinForm form, HttpContext c, Db db, Door door, Passwords passwords, Tries tries, IPlayer player, INotify notify, Bus bus, Live live, TimeProvider clock, CancellationToken cancel)
    {
        tries.Take($"joins {Tries.From(c)}", 30);
        var invite = await Find(form.Secret, db, cancel);
        if (invite?.State(clock.GetUtcNow()) is not InviteState.Open) throw Dead(invite?.State(clock.GetUtcNow()) ?? InviteState.Gone);

        var (email, wish) = (Words.Email(form.Email), Words.Picture(form.Picture));
        var there = form.Jellyfin ? await AskJellyfin(player, form, cancel) : null;
        if (there is not null && await db.People.FirstOrDefaultAsync(p => p.JellyfinId == there.Id, cancel) is { } known) return await In(known, false);

        var name = there is null ? Words.Name(form.Name) : Words.Name(there.Name.Replace('@', ' ') is { Length: > 26 } much ? much[..26] : there.Name.Replace('@', ' '));
        var hash = there is null ? passwords.Hash(form.Password, name, owner: false) : null;
        Person? person = null;
        await db.InTurn(async () =>
        {
            invite = await Find(form.Secret, db, cancel);
            if (invite?.State(clock.GetUtcNow()) is not InviteState.Open) throw Dead(invite?.State(clock.GetUtcNow()) ?? InviteState.Gone);
            if (there is not null && await db.People.AnyAsync(p => p.JellyfinId == there.Id, cancel)) throw new Problem("taken", "This Jellyfin account has a place here already. Sign in instead.");
            // Jellyfin chose the name, so a second Aron gets something behind it instead of a question
            if (there is not null && (await db.People.AsNoTracking().ToListAsync(cancel)).Any(p => Words.Same(p.Name, name))) name = $"{name} (Jellyfin)";
            await db.MustBeFree(name, email, null, cancel);

            person = new() { Id = Ids.New(), Name = name, Email = email, Picture = await db.FreePicture(wish, cancel), JellyfinId = there?.Id, PasswordHash = hash, JoinedAt = clock.GetUtcNow(), Role = invite.Role, SkipsApproval = invite.SkipsApproval, Limit = invite.Limit };
            db.People.Add(person);
            if (++invite.Used >= invite.Times) invite.Locked = null;
            await db.SaveChangesAsync(cancel);
        }, cancel);

        await bus.Say(new PersonJoined(person!.Id), cancel);
        await notify.Tell(new(NoteKind.Joined, [invite!.ById], $"{person.Name} joined with the invite you made", Link: $"/people/{person.Id}"), cancel);
        var joined = await In(person, true);
        await live.Changed("people", "invites");
        return joined;

        async Task<JoinedView> In(Person who, bool isNew) =>
            form.Device is not { } device ? new(await door.LetIn(c, who, cancel), isNew) : App(await door.LetIn(who, device, cancel), isNew);
        static JoinedView App(SignedInView app, bool isNew) => new(app.Person, isNew) { Token = app.Token, Key = app.Key };
    }

    static async Task<JellyfinPerson> AskJellyfin(IPlayer player, JoinForm form, CancellationToken cancel)
    {
        try
        {
            return await player.SignIn(form.Name.Trim(), form.Password, cancel) ?? throw new Problem("wrong", "Jellyfin didn't accept this name and password. Check both and try again.", "password");
        }
        catch (Exception e) when (!cancel.IsCancellationRequested && e is HttpRequestException or OperationCanceledException or Problem { Code: not "wrong" })
        {
            throw new Problem("jellyfin", "Jellyfin doesn't answer. Try again later, or make a movo account instead.");
        }
    }

    static Task<Invite?> Find(string secret, Db db, CancellationToken cancel)
    {
        var hash = Ids.Hash(secret);
        return db.Set<Invite>().FirstOrDefaultAsync(i => i.SecretHash == hash, cancel);
    }

    /// <summary>Whoever made it. An admin may look at the owner's, so it isn't always the person who asks.</summary>
    static async Task<PersonRef?> By(Invite invite, Db db, CancellationToken cancel) => (await db.People.AsNoTracking().FirstOrDefaultAsync(p => p.Id == invite.ById, cancel))?.Ref();

    static async Task<Invite> Mine(string id, Caller me, Db db, CancellationToken cancel)
    {
        var invite = await db.Set<Invite>().FirstOrDefaultAsync(i => i.Id == id, cancel) ?? throw Problem.Missing("This invite is gone.");
        return May(invite, me) ? invite : throw Problem.NotAllowed("An invite for an admin is up to the owner.");
    }

    static string Open(Invite invite, Secrets secrets, TimeProvider clock) =>
        invite.State(clock.GetUtcNow()) is InviteState.Open && invite.Locked is { } locked ? secrets.Open(locked) : throw Dead(invite.State(clock.GetUtcNow()));

    static bool May(Invite invite, Caller me) => me.Role is Role.Owner || invite.Role is not Role.Admin;

    static InviteView View(Invite i, Caller me, PersonRef? by) => new(i.Id, i.Code, i.Role, i.Limit, i.SkipsApproval, i.Times, i.Used, i.MadeAt, i.EndsAt, by, i.SentTo, May(i, me));

    static async Task<InviteLink> Link(Invite invite, string secret, Caller me, HttpContext c, Db db, Links links, CancellationToken cancel)
    {
        var (at, reach) = await links.Find(c, cancel);
        return new(View(invite, me, await By(invite, db, cancel)), secret, $"{at}/join/{invite.Code}#{secret}", reach);
    }

    static Problem Dead(InviteState state) => new("invite", state switch
    {
        InviteState.Used => "This invite was used already. Ask for a new one.",
        InviteState.Ended => "This invite has run out. Ask for a new one.",
        _ => "This invite doesn't work any more. Ask for a new one.",
    });
}
