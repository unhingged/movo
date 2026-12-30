using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

public sealed class NoteRow
{
    public required string Id { get; init; }
    public required string PersonId { get; init; }
    public NewsKind Kind { get; init; }
    public required string Text { get; init; }
    public string? TitleId { get; init; }
    public string? Link { get; init; }
    public DateTimeOffset At { get; init; }
    public DateTimeOffset? ReadAt { get; set; }
}

/// <summary>A note that was told already. It is saved together with the note, so a part that isn't sure after a crash can tell it again.</summary>
public sealed class ToldKey
{
    public required string Key { get; init; }
    public DateTimeOffset At { get; init; }
}

/// <summary>Somebody wanted a new password while no email could go out.</summary>
public sealed class Missed
{
    public required string PersonId { get; init; }
    public DateTimeOffset At { get; init; }
}

/// <summary>What one person chose. Topics that aren't in Choices follow the usual way.</summary>
public sealed class Reaches
{
    public required string PersonId { get; init; }
    public bool PhoneOn { get; set; }
    /// <summary>Through the household's own ntfy server, where there is one, and not through ntfy.sh.</summary>
    public bool Own { get; set; }
    /// <summary>Locked: whoever knows it can read what movo sends to this person's phone.</summary>
    public string? Topic { get; set; }
    public IReadOnlyList<NewsChoice> Choices { get; set; } = [];

    static NewsTopic TopicOf(NewsKind kind) => kind switch
    {
        NewsKind.Asked or NewsKind.Answer => NewsTopic.Asked,
        NewsKind.Approved or NewsKind.Declined or NewsKind.Question => NewsTopic.Approved,
        NewsKind.Ready => NewsTopic.Ready,
        NewsKind.Joined => NewsTopic.Joined,
        NewsKind.SignIn => NewsTopic.SignIn,
        _ => NewsTopic.Stuck,
    };

    /// <summary>One message for one thing: email steps in where no phone can be reached. A new sign-in is the other way round, because it may be about that phone.</summary>
    public NewsChoice For(NewsKind kind, bool phone, bool email) => For(TopicOf(kind), phone, email);

    public NewsChoice For(NewsTopic topic, bool phone, bool email) =>
        topic is NewsTopic.Password ? new(topic, false, false, true, true)
        : topic is NewsTopic.Joined ? new(topic, true, false, false, true)
        : Choices.FirstOrDefault(c => c.Topic == topic) ?? (topic is NewsTopic.SignIn ? new(topic, true, !email, true, false) : new(topic, true, true, !phone, false));

    /// <summary>What there is to choose for this person. The rest never happens to them.</summary>
    public static IEnumerable<NewsTopic> TopicsFor(Person p)
    {
        var runs = p.Role is Role.Owner or Role.Admin;
        if (runs) { yield return NewsTopic.Asked; yield return NewsTopic.Stuck; }
        if (p.Role is Role.Member) yield return NewsTopic.Approved;
        if (p.Role is not Role.Viewer) yield return NewsTopic.Ready;
        yield return NewsTopic.SignIn;
        if (p.JellyfinId is null) yield return NewsTopic.Password;
    }
}

static class Changes
{
    /// <summary>Reads a setting, changes it and saves it in one turn, so that two at once don't take back each other's change.</summary>
    public static Task Change<T>(this Db db, Action<T> change, CancellationToken cancel) where T : class, new() => db.InTurn(async () =>
    {
        var settings = new Settings(db);
        var value = await settings.Get<T>(cancel);
        change(value);
        await settings.Save(value, cancel);
    }, cancel);

    /// <summary>The steps that are done, with one more and without those to do again.</summary>
    public static IReadOnlyList<T> With<T>(this IReadOnlyList<T> done, T? did, IReadOnlyList<T> again) where T : struct, Enum => [.. (did is { } one ? done.Append(one) : done).Except(again)];
}

/// <summary>What other parts call. It only writes things down, so nobody waits for a mail server: the Outbox does the sending.</summary>
public sealed class Notifier(IDbContextFactory<Db> dbs, Outbox outbox, Films films, Live live, TimeProvider clock) : INotify
{
    public Task Tell(Note note, CancellationToken cancel = default) => Tell(Enum.Parse<NewsKind>(note.Kind.ToString()), note.To, note.Text, note.TitleId, PathOf(note), cancel, note.Key, note.More, note.RequestId, note.Short, note.About, note.Since);

    static string PathOf(Note note) => note.Link is { } link && (link.StartsWith('/') && !link.StartsWith("//", StringComparison.Ordinal) || Uri.TryCreate(link, UriKind.Absolute, out var u) && u.Scheme is "http" or "https") ? note.Link
        // What is ready opens the page that plays it. Everything else about a request opens the request
        : note is { Kind: NoteKind.Ready, TitleId: { } ready } ? $"/title/{Uri.EscapeDataString(ready)}"
        : note.RequestId is { } request ? $"/requests/{Uri.EscapeDataString(request)}" : note.TitleId is { } title ? $"/title/{Uri.EscapeDataString(title)}" : "/notes";

    public async Task Tell(NewsKind kind, IReadOnlyList<string> to, string text, string? titleId, string link, CancellationToken cancel, string? key = null, string? more = null, string? requestId = null, string? under = null, string? wants = null, DateTimeOffset? since = null)
    {
        List<object> news = [];
        await using var db = await dbs.CreateDbContextAsync(cancel);
        if (key is not null)
        {
            var old = clock.GetUtcNow().AddDays(-7);
            await db.Set<ToldKey>().Where(t => t.At < old).ExecuteDeleteAsync(cancel);
            if (await db.Set<ToldKey>().AnyAsync(t => t.Key == key, cancel)) return;
            news.Add(new ToldKey { Key = key, At = clock.GetUtcNow() });
        }

        var settings = new Settings(db);
        var people = await db.People.AsNoTracking().Where(p => to.Contains(p.Id)).ToListAsync(cancel);
        var reaches = await db.Set<Reaches>().AsNoTracking().Where(r => to.Contains(r.PersonId)).ToDictionaryAsync(r => r.PersonId, cancel);
        var (ntfy, email) = ((await settings.Get<NtfyServer>(cancel)).Works, (await settings.Get<EmailAccount>(cancel)).Key is not null);
        var letters = await Letters.For(db, cancel);
        text = Letters.Clean(text, 300);
        var now = clock.GetUtcNow();
        // Only outside movo a message says more than the note, so only then somebody asks the catalogue
        Mail? letter = null;
        Push? push = null;
        Film? film = null;
        async Task<Film?> Film() => film ??= titleId is null ? null : await films.Of(titleId, cancel);

        // Whatever asks for a yes about one request is one message on a phone. The next one takes the place of the last
        var about = kind is NewsKind.Asked && requestId is not null ? $"asked {requestId}" : null;
        foreach (var person in people)
        {
            var me = reaches.GetValueOrDefault(person.Id) ?? new() { PersonId = person.Id };
            var (phone, mail) = (ntfy && me is { PhoneOn: true, Topic: not null }, email && person.Email is not null);
            var way = me.For(kind, phone, mail);
            if (way.Movo) news.Add(new NoteRow { Id = Ids.New(), PersonId = person.Id, Kind = kind, Text = text, TitleId = titleId, Link = link == "/notes" ? null : link, At = now });
            // Yesterday's news isn't worth a sound. An email can wait longer
            push ??= way.Phone && phone ? Push.About(kind, text, link, await Film(), under, requestId, wants) : null;
            if (way.Phone && phone) news.Add(outbox.New(Way.Phone, PostKind.News, person.Id, "", outbox.Lock(push! with { InPlaceOf = about is null ? null : Ids.Hash($"{about} {person.Id}")[..32] }), TimeSpan.FromHours(12), about));
            if (way.Email && mail) news.Add(outbox.Letter(PostKind.News, person.Id, person.Email!, letter ??= letters.News(kind, text, link, await Film(), more, clock.GetLocalNow()), TimeSpan.FromDays(3), about));
        }

        async Task Save()
        {
            db.AddRange(news);
            await db.SaveChangesAsync(cancel);
        }

        // What isn't true any more goes in the same moment in which the new one is there
        async Task Instead(DateTimeOffset from)
        {
            var ids = people.Select(p => p.Id).ToList();
            await db.Set<NoteRow>().Where(n => n.Kind == kind && n.Link == link && n.At >= from && ids.Contains(n.PersonId)).ExecuteDeleteAsync(cancel);
            var before = db.Set<Outgoing>().Where(o => o.About == about && o.At >= from && ids.Contains(o.PersonId!));
            await before.Where(o => o.SentAt == null && (o.Way == Way.Phone || o.UnsureSince == null)).ExecuteDeleteAsync(cancel);
            // An email that is out can't be taken back. One more says what is asked for now, and that is enough
            var enough = await before.Where(o => o.Way == Way.Email).GroupBy(o => o.PersonId).Where(g => g.Count() > 1).Select(g => g.Key).ToListAsync(cancel);
            news.RemoveAll(x => x is Outgoing { Way: Way.Email } o && enough.Contains(o.PersonId));
        }

        try
        {
            if (about is not null && since is { } from) await db.InTurn(async () => { await Instead(from); await Save(); }, cancel);
            else await Save();
        }
        catch (DbUpdateException) when (key is not null)
        {
            // Told twice at the same moment: the other one was first, and nothing of this one was saved
            db.ChangeTracker.Clear();
            if (await db.Set<ToldKey>().AnyAsync(t => t.Key == key, cancel)) return;
            throw;
        }

        await live.Changed("notes");
        outbox.Nudge();
    }

    public async Task<bool> CanWrite(CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var settings = new Settings(db);
        var day = (await settings.Get<EmailDay>(cancel)).On(clock.GetUtcNow());
        return (await settings.Get<EmailAccount>(cancel)).Key is not null && day is { Full: false, Refused: false };
    }

    public async Task<bool> Writes(CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return (await new Settings(db).Get<EmailAccount>(cancel)).Key is not null;
    }

    public async Task Write(Letter letter, CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        if ((await new Settings(db).Get<EmailAccount>(cancel)).Key is null) throw new Problem("email-off", "Email isn't set up on this server.");
        var mail = (await Letters.For(db, cancel)).Letter(letter, clock, letter.Kind is LetterKind.Invite ? await films.Some(cancel) : null);
        var to = (await db.People.AsNoTracking().FirstOrDefaultAsync(p => p.Email == letter.Email, cancel))?.Id;
        if (letter.Kind is not LetterKind.PasswordChanged)
        {
            var kind = letter.Kind is LetterKind.Invite ? PostKind.Invite : PostKind.NewPassword;
            try { await outbox.SendNow(outbox.Letter(kind, to, letter.Email, mail, TimeSpan.FromMinutes(30)), cancel); }
            catch (Problem) when (kind is PostKind.NewPassword && to is not null)
            {
                // The code would be too old by the time it can go out, so somebody has to help
                await db.InTurn(async () =>
                {
                    if (!await db.Set<Missed>().AnyAsync(m => m.PersonId == to, cancel)) db.Add(new Missed { PersonId = to, At = clock.GetUtcNow() });
                    await db.SaveChangesAsync(cancel);
                }, cancel);
                await live.Changed("notify");
                throw;
            }

            if (to is not null) await db.Set<Missed>().Where(m => m.PersonId == to).ExecuteDeleteAsync(cancel);
            return;
        }

        // Nobody waits for this one, but it has to arrive
        db.Add(outbox.Letter(PostKind.PasswordChanged, to, letter.Email, mail, TimeSpan.FromDays(3)));
        await db.SaveChangesAsync(cancel);
        outbox.Nudge();
    }

    public async Task Helped(string personId, CancellationToken cancel = default)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        if (await db.Set<Missed>().Where(m => m.PersonId == personId).ExecuteDeleteAsync(cancel) > 0) await live.Changed("notify");
    }
}

/// <summary>/api/notes: a person's own notes, and never anybody else's.</summary>
public static class Notes
{
    const int Shown = 100;

    public static void Map(RouteGroupBuilder at)
    {
        at.MapGet("", async (Caller me, Db db, CancellationToken cancel) =>
        {
            var mine = db.Set<NoteRow>().AsNoTracking().Where(n => n.PersonId == me.Id);
            var latest = await mine.OrderByDescending(n => n.At).ThenByDescending(n => n.Id).Take(Shown).ToListAsync(cancel);
            return new NotesView([.. latest.Select(n => new NoteView(n.Id, n.Kind, n.Text, n.At, n.ReadAt is not null, n.TitleId, n.Link))], await mine.CountAsync(n => n.ReadAt == null, cancel));
        });

        at.MapPost("/read", async (ReadNotes read, Caller me, Db db, Live live, TimeProvider clock, CancellationToken cancel) =>
        {
            var now = clock.GetUtcNow();
            var mine = db.Set<NoteRow>().Where(n => n.PersonId == me.Id && n.ReadAt == null);
            if (read.Ids is { } ids) mine = mine.Where(n => ids.Contains(n.Id));
            if (await mine.ExecuteUpdateAsync(n => n.SetProperty(x => x.ReadAt, now), cancel) > 0) await live.Changed("notes");
            return Results.NoContent();
        });
    }
}

/// <summary>/api/notify/mine: what reaches the person who asks, and how.</summary>
public static class News
{
    public static void Map(RouteGroupBuilder at)
    {
        at.MapGet("", View);

        at.MapPut("", async (SaveMyNews say, Caller caller, Db db, Settings settings, Ntfy ntfy, Secrets secrets, Live live, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                var me = await db.Set<Reaches>().FindAsync([caller.Id], cancel);
                if (me is null) db.Add(me = new() { PersonId = caller.Id });
                var (phone, email) = await Can(db, settings, me, cancel);
                foreach (var c in say.Choices ?? [])
                    if (me.For(c.Topic, phone, email) is { Always: false } now)
                        me.Choices = [.. me.Choices.Where(x => x.Topic != c.Topic), now with { Movo = c.Movo ?? now.Movo, Phone = c.Phone ?? now.Phone, Email = c.Email ?? now.Email }];
                if (say.Own is { } own) me.Own = own;
                if (say.PhoneOn is { } on)
                {
                    if (on && !(await settings.Get<NtfyServer>(cancel)).Works) throw new Problem("phone", "ntfy isn't set up on this server yet.");
                    if (on) me.Topic ??= secrets.Lock(Ntfy.NewTopic());
                    else await db.Set<Outgoing>().Where(o => o.Way == Way.Phone && o.PersonId == caller.Id && o.SentAt == null).ExecuteDeleteAsync(cancel);
                    me.PhoneOn = on;
                }

                await db.SaveChangesAsync(cancel);
            }, cancel);
            await live.Changed("notify");
            return await View(caller, db, settings, secrets, ntfy, cancel);
        });

        // For somebody whose topic was seen by the wrong person
        at.MapPost("/topic", async (Caller caller, Db db, Settings settings, Secrets secrets, Ntfy ntfy, Live live, CancellationToken cancel) =>
        {
            await db.InTurn(async () =>
            {
                if (await db.Set<Reaches>().FindAsync([caller.Id], cancel) is not { Topic: not null } me) throw Problem.Missing("There is no topic to change.");
                me.Topic = secrets.Lock(Ntfy.NewTopic());
                await db.SaveChangesAsync(cancel);
            }, cancel);
            await live.Changed("notify");
            return await View(caller, db, settings, secrets, ntfy, cancel);
        });

        at.MapPost("/test", async (Caller caller, Db db, Settings settings, Outbox outbox, CancellationToken cancel) =>
        {
            if (!(await settings.Get<NtfyServer>(cancel)).Works || await db.Set<Reaches>().AsNoTracking().FirstOrDefaultAsync(r => r.PersonId == caller.Id, cancel) is not { PhoneOn: true }) throw new Problem("phone", "Switch it on first.");
            await outbox.SendNow(outbox.New(Way.Phone, PostKind.Mine, caller.Id, "", outbox.Lock(Ntfy.Hello), TimeSpan.FromMinutes(5)), cancel);
            return Results.NoContent();
        });
    }

    /// <summary>What can reach this person at all.</summary>
    static async Task<(bool Phone, bool Email)> Can(Db db, Settings settings, Reaches me, CancellationToken cancel) =>
        (me.PhoneOn && (await settings.Get<NtfyServer>(cancel)).Works, (await settings.Get<EmailAccount>(cancel)).Key is not null && await db.People.AnyAsync(p => p.Id == me.PersonId && p.Email != null, cancel));

    static async Task<MyNews> View(Caller caller, Db db, Settings settings, Secrets secrets, Ntfy ntfy, CancellationToken cancel)
    {
        var person = await db.People.AsNoTracking().FirstAsync(p => p.Id == caller.Id, cancel);
        var me = await db.Set<Reaches>().AsNoTracking().FirstOrDefaultAsync(r => r.PersonId == caller.Id, cancel) ?? new() { PersonId = caller.Id };
        var (server, works) = (await settings.Get<NtfyServer>(cancel), (await settings.Get<EmailAccount>(cancel)).Key is not null);
        var (phone, email) = await Can(db, settings, me, cancel);
        return new(person.Email, works, server.Public ? ntfy.Public : null, server.Address, phone, server.OwnFor(me), phone && me.Topic is not null ? secrets.Open(me.Topic) : null, [.. Reaches.TopicsFor(person).Select(t => me.For(t, phone, email))],
            await db.People.Where(p => p.Role == Role.Owner).Select(p => p.Name).FirstOrDefaultAsync(cancel) ?? "");
    }
}

/// <summary>A device movo has seen this person use. Signing out and in again on it is no news.</summary>
public sealed class KnownDevice
{
    public required string PersonId { get; init; }
    public required string Device { get; init; }
}

/// <summary>Tells people when their account is opened on a device it wasn't on before, so they notice when it isn't them.</summary>
public sealed class SignIns(IServiceScopeFactory scopes, Notifier notifier, ILogger<SignIns> log) : Loop(scopes, log)
{
    protected override TimeSpan Every => TimeSpan.FromSeconds(30);

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        var db = services.GetRequiredService<Db>();
        var known = db.Set<KnownDevice>();
        var fresh = await db.Sessions.Where(s => !known.Any(k => k.PersonId == s.PersonId && k.Device == s.Device)).OrderBy(s => s.StartedAt).Select(s => new { s.PersonId, s.Device }).ToListAsync(cancel);
        foreach (var one in fresh.Distinct())
        {
            // The first device is the one the account was made on
            var first = !await known.AnyAsync(k => k.PersonId == one.PersonId, cancel);
            known.Add(new() { PersonId = one.PersonId, Device = one.Device });
            await db.SaveChangesAsync(cancel);
            if (!first) await notifier.Tell(NewsKind.SignIn, [one.PersonId], $"New sign-in: {one.Device}", null, "/account", cancel, more: one.Device, under: Letters.Opened(one.Device));
        }
    }
}
