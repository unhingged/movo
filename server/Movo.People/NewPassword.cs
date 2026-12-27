using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.People;

/// <summary>Choosing a new password: with the button in an email or a link somebody gives, or with the six digits that come with both.</summary>
public sealed class NewPassword(Db db, Resets resets, Links links, INotify notify, Post post, Tries tries, TimeProvider clock)
{
    const int Guesses = 5, WrongADay = 15, LettersADay = 10;

    public async Task<PasswordLink> LinkFor(Person person, HttpContext page, CancellationToken cancel)
    {
        if (person.PasswordHash is null) throw new Problem("jellyfin", $"{person.Name} signs in with Jellyfin, so the password is changed there.");
        var (at, reach) = await links.Find(page, cancel);
        var made = await resets.Make(person.Id, at, byHand: true, cancel);
        await notify.Helped(person.Id, cancel);
        return new(made.Link, made.Code, reach, made.EndsAt, person.Email is not null && await notify.CanWrite(cancel) ? person.Email : null);
    }

    /// <summary>Sends what somebody just made by hand. movo kept no copy, so the page says it again and movo checks that it is the same.</summary>
    public async Task Send(Person person, PasswordLetterForm form, HttpContext page, CancellationToken cancel)
    {
        if (person.Email is null || !await notify.CanWrite(cancel)) throw new Problem("email", "The email couldn't go out. Give them the link yourself.");
        var (link, state) = await Read(form.Secret, cancel);
        if (state is not PasswordLinkState.Open || link!.PersonId != person.Id || link.CodeHash != await resets.HashOf(form.Code, cancel)) throw Dead();
        await notify.Write(new(LetterKind.NewPassword, person.Email, person.Name, Resets.LinkTo((await links.Find(page, cancel)).Base, form.Secret), EndsAt: link.EndsAt, Code: form.Code), cancel);
    }

    public async Task Forgot(string name, CancellationToken cancel)
    {
        var (at, reach) = await links.Find(null, cancel);
        if (!await notify.Writes(cancel) || reach is Reach.Unknown) throw new Problem("email", "movo can't send email here. Ask whoever runs it for a link.");
        // A new code has new tries, and it looks the same for a name nobody has
        tries.Forget(For(name));
        if (Words.Find(await db.People.ToListAsync(cancel), name) is not { PasswordHash: not null, Email: { } email } person || !tries.Allows($"forgot {person.Id}", 3)) return;
        var day = clock.GetUtcNow().AddDays(-1);
        if (await db.Set<PasswordReset>().CountAsync(r => r.PersonId == person.Id && r.CodeHash != null && r.MadeAt > day, cancel) >= LettersADay) return;
        var made = await resets.Make(person.Id, at, byHand: false, cancel);
        post.Send(new(LetterKind.NewPassword, email, person.Name, made.Link, EndsAt: made.EndsAt, Code: made.Code));
    }

    static string For(string name) => $"code for {Words.Key(name)}";

    /// <summary>
    /// The right six digits open the same page as the link, and five wrong ones end them. After fifteen in a day only the button in the email works for that
    /// person. What the page says is counted by the name as it was typed and not by person, so the answers are the same for a name nobody has.
    /// Without a name one guess is a guess at every code there is, and anybody can have emails sent, so then only codes made by hand fit.
    /// </summary>
    public async Task<string> Open(string? name, string typed, string from, CancellationToken cancel)
    {
        var whose = name is null ? $"code {from}" : For(name);
        if (!tries.Allows(whose, Guesses)) throw Wrong("many");
        if (name is null) tries.Take("a code without a name", 30);

        var id = name is null ? "" : Words.Find(await db.People.AsNoTracking().ToListAsync(cancel), name)?.Id ?? "";
        var (secret, now, all) = (Ids.Secret(), clock.GetUtcNow(), db.Set<PasswordReset>());
        var (day, may) = (now.AddDays(-1), name is null ? all.Where(r => r.ByHand) : all.Where(r => r.PersonId == id));
        string? no = null;
        await db.InTurn(async () =>
        {
            var hash = await resets.HashOf(string.Concat(typed.Where(char.IsAsciiDigit)), cancel);
            var hit = await may.Where(r => r.CodeHash == hash).OrderBy(r => r.Used).ThenByDescending(r => r.MadeAt).FirstOrDefaultAsync(cancel);
            var enough = hit is { ByHand: false } && await all.Where(r => r.PersonId == id && r.MadeAt > day).SumAsync(r => r.Wrong, cancel) >= WrongADay;
            no = hit is null || enough ? "wrong" : hit.Used ? "used" : hit.EndsAt <= now ? "late" : hit.Wrong >= Guesses ? "many" : null;
            if (no is null) db.Add(new PasswordReset { Id = Ids.New(), SecretHash = Ids.Hash(secret), PersonId = hit!.PersonId, MadeAt = now, EndsAt = hit.EndsAt });
            await db.SaveChangesAsync(cancel);
            if (no is "wrong") await all.Where(r => r.PersonId == id && !r.Used && r.CodeHash != null).ExecuteUpdateAsync(r => r.SetProperty(x => x.Wrong, x => x.Wrong + 1), cancel);
        }, cancel);

        if (no is not null) throw Wrong(no is "wrong" && tries.Left(whose, Guesses) == 0 ? "many" : no);
        tries.GiveBack(whose);
        if (name is null) tries.GiveBack("a code without a name");
        return secret;
    }

    static Problem Wrong(string why) => new(why, why switch
    {
        "used" => "This code was used already. Or a newer one was sent. Use the newest email, or send another one.",
        "late" => "This code has run out. It works for 30 minutes. Send another one.",
        "many" => "Five wrong codes. To be safe, this code stopped working. Send another one.",
        _ => "This code isn't right. Compare the six digits with the ones you got.",
    }, "code");

    public async Task<(PasswordReset? Link, PasswordLinkState State)> Read(string secret, CancellationToken cancel)
    {
        var hash = Ids.Hash(secret);
        var link = await db.Set<PasswordReset>().FirstOrDefaultAsync(r => r.SecretHash == hash, cancel);
        return (link, link is null ? PasswordLinkState.Gone : link.Used ? PasswordLinkState.Used : link.EndsAt <= clock.GetUtcNow() ? PasswordLinkState.Ended : PasswordLinkState.Open);
    }

    /// <summary>Every other link and code stops working, and the person hears about it, in case it wasn't them.</summary>
    public async Task Changed(Person person, string password, CancellationToken cancel)
    {
        await db.Set<PasswordReset>().Where(r => r.PersonId == person.Id).ExecuteUpdateAsync(r => r.SetProperty(x => x.Used, true), cancel);
        if (person.Role is Role.Owner) post.OwnerSaid(person.Id, password);
        if (person.Email is null || !await notify.Writes(cancel) || await links.Find(null, cancel) is not (var at, not Reach.Unknown)) return;
        post.Send(new(LetterKind.PasswordChanged, person.Email, person.Name, $"{at}/forgot"));
    }

    public static void Map(RouteGroupBuilder api)
    {
        api.MapPost("/forgot", async (ForgotForm form, HttpContext c, NewPassword news, Tries tries, TimeProvider clock, CancellationToken cancel) =>
        {
            tries.Take($"forgot {Tries.From(c)}", 10);
            await Evenly(clock, 500, async () => { await news.Forgot(form.Name, cancel); return true; }, cancel);
        }).AllowAnonymous();

        api.MapPost("/code", (PasswordCodeForm form, HttpContext c, NewPassword news, Tries tries, TimeProvider clock, CancellationToken cancel) =>
        {
            tries.Take($"new password {Tries.From(c)}", 20);
            return Evenly(clock, 300, async () => new PasswordTicket(await news.Open(form.Name, form.Code, Tries.From(c), cancel)), cancel);
        }).AllowAnonymous();

        api.MapPost("/open", async (SecretForm form, NewPassword news, Db db, CancellationToken cancel) =>
        {
            var (link, state) = await news.Read(form.Secret, cancel);
            return new PasswordLinkOffer(state, state is PasswordLinkState.Open ? (await db.People.FindAsync([link!.PersonId], cancel))!.Name : null);
        }).AllowAnonymous();

        api.MapPost("", async (NewPasswordForm form, HttpContext c, NewPassword news, Passwords passwords, Door door, Tries tries, Db db, Live live, CancellationToken cancel) =>
        {
            tries.Take($"new password {Tries.From(c)}", 20);
            if ((await news.Read(form.Secret, cancel)).Link is not { } asked || await db.People.FindAsync([asked.PersonId], cancel) is not { } person) throw Dead();
            var (hash, signedOut) = (passwords.Hash(form.Password, person.Name, person.Role is Role.Owner), 0);
            await db.InTurn(async () =>
            {
                var (link, state) = await news.Read(form.Secret, cancel);
                if (state is not PasswordLinkState.Open) throw Dead();
                person = await db.People.FirstAsync(p => p.Id == link!.PersonId, cancel);
                person.PasswordHash = hash;
                link!.Used = true;
                await db.SaveChangesAsync(cancel);
                signedOut = await db.Sessions.Where(s => s.PersonId == person.Id).ExecuteDeleteAsync(cancel);
            }, cancel);
            await news.Changed(person, form.Password, cancel);
            tries.Forget($"signs in {person.Id}");
            var view = await door.LetIn(c, person, cancel);
            await live.Changed("people", "me");
            return new NewPasswordDone(view, signedOut);
        }).AllowAnonymous();
    }

    /// <summary>The answer takes the same time whatever it says.</summary>
    static async Task<T> Evenly<T>(TimeProvider clock, int milliseconds, Func<Task<T>> work, CancellationToken cancel)
    {
        var started = clock.GetTimestamp();
        try { return await work(); }
        finally { if (TimeSpan.FromMilliseconds(milliseconds) - clock.GetElapsedTime(started) is { Ticks: > 0 } rest) await Task.Delay(rest, clock, cancel); }
    }

    static Problem Dead() => new("link", "This link doesn't work any more. Get a new one.");
}
