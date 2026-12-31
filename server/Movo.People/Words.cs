using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;

namespace Movo.People;

/// <summary>Names, addresses and passwords as people type them.</summary>
static partial class Words
{
    const string Accents = "àáâãäåāăąèéêëēėęěìíîïīįòóôõöøōőùúûüūůűųýÿçćčñńňšśşșžźżďđťțţřłľĺğ";
    const string Plain = "aaaaaaaaaeeeeeeeeiiiiiioooooooouuuuuuuuyycccnnnssssszzzddtttrlllg";

    /// <summary>Nóra and nora are the same person. The runtime has no Unicode tables here, so the accents are listed.</summary>
    public static string Key(string name) => string.Concat(Tidy(name).ToLowerInvariant().Select(c => Accents.IndexOf(c) is >= 0 and var i ? Plain[i] : c));

    public static bool Same(string a, string b) => Key(a) == Key(b);

    static string Tidy(string? text) => Spaces().Replace(text ?? "", " ").Trim();

    public static string Name(string? typed)
    {
        var name = Tidy(typed);
        return name.Length == 0 ? throw new Problem("name", "Write a name.", "name")
            : name.Length > 40 ? throw new Problem("name", "That is a long name. Use 40 characters or less.", "name")
            // Somebody could call themselves by another person's address and catch what is meant for it
            : name.Contains('@') || name.Any(char.IsControl) ? throw new Problem("name", "Use a name here, without an @.", "name")
            : name;
    }

    public static string? Email(string? typed)
    {
        var email = (typed ?? "").Trim();
        return email.Length == 0 ? null : email.Length <= 254 && WholeAddress().IsMatch(email) ? email : throw new Problem("email", "This isn't an email address yet.", "email");
    }

    /// <summary>The id of a drawing. Which ones there are is up to the apps, and a newer one may bring more, so only its form is looked at.</summary>
    public static string? Picture(string? id) => id is null || Drawing().IsMatch(id) ? id : throw new Problem("picture", "movo can't use this picture. Its id may only have small letters, digits and hyphens, 40 at most.", "picture");

    /// <summary>A name or an address: which person is meant.</summary>
    public static Person? Find(IEnumerable<Person> people, string typed) =>
        typed.Length > 254 ? null : people.FirstOrDefault(p => typed.Contains('@') ? string.Equals(p.Email, typed.Trim(), StringComparison.OrdinalIgnoreCase) : Same(p.Name, typed));

    [GeneratedRegex(@"^[a-z0-9-]{1,40}\z")]
    private static partial Regex Drawing();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    [GeneratedRegex(@"^[^\s@<>,;""]+@[^\s@<>,;""]+\.[^\s@<>,;""]{2,}$")]
    private static partial Regex WholeAddress();
}

public sealed partial class Passwords(IPasswordHasher<Person> hasher)
{
    static readonly Person Nobody = new() { Id = "", Name = "" };
    readonly string nobodys = hasher.HashPassword(Nobody, Ids.Secret());

    /// <summary>The owner's opens everything, so it has to be longer.</summary>
    public string Hash(string password, string name, bool owner)
    {
        var least = owner ? 10 : 8;
        return password.Length < least ? throw new Problem("short", $"Use at least {least} characters.", "password")
            : password.Length > 200 ? throw new Problem("long", "Use 200 characters or less.", "password")
            : Usual().IsMatch(password) ? throw new Problem("easy", "This is one of the first that people try. Pick another.", "password")
            : name.Length > 2 && Words.Key(password).Contains(Words.Key(name)) ? throw new Problem("easy", "Leave your name out of it.", "password")
            : hasher.HashPassword(Nobody, password);
    }

    /// <summary>Does the same work for somebody who doesn't exist, so the time tells nothing.</summary>
    public bool Fits(Person? person, string password) =>
        hasher.VerifyHashedPassword(Nobody, person?.PasswordHash ?? nobodys, password.Length > 200 ? "" : password) is not PasswordVerificationResult.Failed && person?.PasswordHash is not null;

    /// <summary>The same list is in web/src/slices/people/password.ts, for the hint while somebody types.</summary>
    [GeneratedRegex(@"^(?:(?:my|the)?(?:password|passw0rd|jelszo|jelszó|qwert[a-z]*|asdf[a-z]*|letmein|welcome|iloveyou|admin|movo|abc|abcd)+[\d\W_]*|\d{1,11}|(.)\1+)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Usual();
}
