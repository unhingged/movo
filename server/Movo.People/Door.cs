using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.People;

/// <summary>Everybody who comes in goes through here: with a password, with Jellyfin, with an invite or with a new password.</summary>
public sealed class Door(Db db, Sessions sessions, Passwords passwords, Tries tries, IPlayer player, Post post, Proof proof, TimeProvider clock)
{
    static readonly TimeSpan Evenly = TimeSpan.FromSeconds(1);

    /// <summary>Starts a session on the device that asks. Whoever was signed in there no longer is.</summary>
    public async Task<PersonView> LetIn(HttpContext c, Person person, CancellationToken cancel = default)
    {
        if (Caller.Of(c.User) is { } before) await sessions.End(before.Id, before.SessionId, cancel: cancel);
        person.SeenAt = clock.GetUtcNow();
        Sessions.GiveCookie(c, await sessions.Start(person.Id, Device.Name(c.Request.Headers.UserAgent.ToString()), cancel));
        return person.View();
    }

    /// <summary>An app keeps what lets it in by itself. Nobody is signed out for it: on a TV several people stay signed in, side by side.</summary>
    public async Task<SignedInView> LetIn(Person person, AppDevice device, CancellationToken cancel)
    {
        person.SeenAt = clock.GetUtcNow();
        var token = await sessions.Start(person.Id, Devices.Full(device.Kind, device.Name), cancel);
        return new(person.View(), token) { Key = await proof.Half(cancel) };
    }

    /// <summary>The same words after the same time, whether the name is wrong, the password is, or there is no such person.</summary>
    public async Task<Person> SignIn(HttpContext c, string name, string password, CancellationToken cancel)
    {
        var (started, from) = (clock.GetTimestamp(), Tries.From(c));
        tries.Take(from, 40);
        var people = await db.People.ToListAsync(cancel);
        var person = Words.Find(people, name);
        var whose = $"signs in {person?.Id ?? Words.Key(name)}";
        tries.Take(whose, 10);

        var fits = passwords.Fits(person, password);
        if (fits && person!.Role is Role.Owner) post.OwnerSaid(person.Id, password);
        var silent = false;
        if (!fits)
            try { (person, fits) = await AskJellyfin(people, person, name, password, cancel); }
            catch (Exception e) when (!cancel.IsCancellationRequested && e is Problem or HttpRequestException or OperationCanceledException) { silent = true; }

        if (fits)
        {
            tries.GiveBack(from);
            tries.Forget(whose);
            return person!;
        }

        if (Evenly - clock.GetElapsedTime(started) is { Ticks: > 0 } rest) await Task.Delay(rest, clock, cancel);
        throw new Problem("wrong", $"This name and password don't match. Check both and try again.{(silent ? " Jellyfin doesn't answer now, so nobody can sign in with a Jellyfin account." : "")}", "password");
    }

    /// <summary>The list is asked for whoever it is, so a Jellyfin that is slow or off tells nothing either. The password only goes to Jellyfin for somebody who joined with it.</summary>
    async Task<(Person?, bool)> AskJellyfin(List<Person> people, Person? person, string name, string password, CancellationToken cancel)
    {
        if (!await player.Connected(cancel)) return (person, false);
        var there = await player.People(cancel);
        // Somebody may have another name in movo than in Jellyfin
        var one = there.FirstOrDefault(j => j.Id == person?.JellyfinId) ?? there.FirstOrDefault(j => Words.Same(j.Name, name));
        var theirs = one is null ? null : people.FirstOrDefault(p => p.JellyfinId == one.Id);
        return theirs is null ? (person, false) : (theirs, (await player.SignIn(one!.Name, password, cancel))?.Id == one.Id);
    }
}

static class SigningIn
{
    public static readonly Computer On = Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true" ? Computer.Docker : OperatingSystem.IsWindows() ? Computer.Windows : OperatingSystem.IsMacOS() ? Computer.Mac : Computer.Linux;

    public static void Map(RouteGroupBuilder api)
    {
        api.MapGet("", async (IPlayer player, INotify notify, Links links, CancellationToken cancel) =>
        {
            var email = await notify.Writes(cancel) && (await links.Find(null, cancel)).Reach is not Reach.Unknown;
            return new DoorView(await player.Connected(cancel), email, email ? null : On);
        }).AllowAnonymous();

        api.MapPost("", async (SignInForm form, HttpContext c, Door door, CancellationToken cancel) =>
        {
            var person = await door.SignIn(c, form.Name, form.Password, cancel);
            return form.Device is { } device ? Results.Ok(await door.LetIn(person, device, cancel)) : Results.Ok(await door.LetIn(c, person, cancel));
        }).AllowAnonymous();

        api.MapDelete("", async (Caller me, HttpContext c, Sessions sessions, Live live, CancellationToken cancel) =>
        {
            await sessions.End(me.Id, me.SessionId, cancel: cancel);
            Sessions.TakeCookie(c);
            await live.Changed("people", "me");
        });
    }
}

static class Device
{
    /// <summary>"Safari on a Mac", "movo on iPhone": enough for people to recognise their own. movo's own apps call themselves "movo/0.1.0 (Apple TV)".</summary>
    public static string Name(string agent)
    {
        bool Has(string s) => agent.Contains(s, StringComparison.OrdinalIgnoreCase);
        var on = Has("Apple TV") ? "Apple TV" : Has("Android TV") ? "Android TV" : Has("iPhone") ? "iPhone" : Has("iPad") ? "iPad" : Has("Android") ? Has("Mobile") ? "Android phone" : "Android tablet" : Has("Macintosh") ? "a Mac" : Has("Windows") ? "Windows" : Has("CrOS") ? "a Chromebook" : Has("Linux") ? "Linux" : null;
        var with = agent.StartsWith("movo/", StringComparison.Ordinal) ? "movo" : Has("Edg/") || Has("EdgA/") ? "Edge" : Has("OPR/") ? "Opera" : Has("SamsungBrowser") ? "Samsung Internet" : Has("Firefox/") || Has("FxiOS") ? "Firefox" : Has("Chrome/") || Has("CriOS") ? "Chrome" : Has("Safari/") ? "Safari" : null;
        return (with, on) switch { (null, null) => "Another device", (null, _) => on, (_, null) => with, _ => $"{with} on {on}" };
    }
}
