using System.Text.Json.Serialization;

namespace Movo.Contracts;

// ---------- Setup ----------

/// <summary>
/// At is the step the guide stopped at, Far the furthest one it reached, Skipped are the steps somebody left for later. They are only told to the owner.
/// On is what movo runs on, and only there when the code is needed, because where to look for it depends on that.
/// </summary>
public sealed record SetupView(bool HasOwner, bool NeedsCode, string? At, string? Far, IReadOnlyList<string> Skipped, Computer? On);

/// <summary>Code is what movo shows in its own window. It is only asked for when the page isn't opened on the computer movo runs on.</summary>
public sealed record OwnerForm(string Name, string Password, string? Email, string ServerName, string? Code);

public sealed record SetupCodeForm(string Code);

public sealed record SetupPlace(string At, string Far, IReadOnlyList<string> Skipped);

public sealed record ServerNameForm(string Name);

// ---------- Signing in ----------

public enum Computer { Docker, Windows, Mac, Linux }

/// <summary>
/// What the pages in front of the door may know: whether a Jellyfin account works, and whether movo can send an email with a code. Never who lives here or who runs movo.
/// On is what movo runs on. It only matters without email, and stays empty with it.
/// </summary>
public sealed record DoorView(bool Jellyfin, bool Email, Computer? On);

/// <summary>An app says what it runs on and what that is called: "Nora's iPhone". It then gets a token in the answer, which it sends as "Authorization: Bearer", and no cookie.</summary>
public sealed record AppDevice(ScreenKind Kind, string Name);

/// <summary>Name is a name or an email address. A browser leaves Device out.</summary>
public sealed record SignInForm(string Name, string Password, AppDevice? Device = null);

/// <summary>What an app gets. A browser gets the person alone, and a cookie.</summary>
public sealed record SignedInView(PersonView Person, string Token);

// ---------- An account and its devices ----------

/// <summary>Here is the device that asks.</summary>
public sealed record SignedInDevice(string Id, string Name, DateTimeOffset StartedAt, DateTimeOffset SeenAt, bool Here);

public sealed record AccountView(PersonView Person, bool HasPassword, bool MayLeave, IReadOnlyList<SignedInDevice> Devices);

/// <summary>Without a name it stays as it is, for a page that only asks for the email.</summary>
public sealed record AccountForm(string? Name, string? Email);

/// <summary>Where a phone finds this movo.</summary>
public sealed record MovoAddress(string Address, Reach Reach);

public sealed record PasswordForm(string Current, string Password);

// ---------- People ----------

/// <summary>What the person who asks may do to this person. Roles are the ones they may give.</summary>
public sealed record PersonMay(IReadOnlyList<Role> Roles, bool Change, bool HandOver);

public sealed record PersonPage(PersonView Person, DateTimeOffset JoinedAt, IReadOnlyList<SignedInDevice> Devices, PersonMay May);

public sealed record RoleForm(Role Role);

/// <summary>A null limit is no limit.</summary>
public sealed record AskingForm(bool SkipsApproval, Limit? Limit);

/// <summary>How far a link reaches. Here: movo only answers on its own computer. Unknown: movo answers at home, but nobody told it by which address, and the link leads to localhost.</summary>
public enum Reach { Anywhere, Home, Here, Unknown }

/// <summary>The six digits do the same as the link. movo keeps neither, so this is the only time they are shown. Email is where it can be sent, or null.</summary>
public sealed record PasswordLink(string Link, string Code, Reach Reach, DateTimeOffset EndsAt, string? Email);

public sealed record PasswordLetterForm(string Secret, string Code);

// ---------- Invites ----------

public enum InviteState { Open, Used, Ended, Gone }

public sealed record InviteForm(Role Role, Limit? Limit, bool SkipsApproval, int Times, DateTimeOffset EndsAt);

/// <summary>Code is the short part of the link, to tell one from another. It opens nothing. May: whether the person who asks may see the link and turn it off. An invite for an admin is the owner's.</summary>
public sealed record InviteView(string Id, string Code, Role Role, Limit? Limit, bool SkipsApproval, int Times, int Used, DateTimeOffset MadeAt, DateTimeOffset EndsAt, PersonRef? By, string? SentTo, bool May);

/// <summary>Only for people who may invite. movo keeps it locked until the invite is used, turned off or over.</summary>
public sealed record InviteLink(InviteView Invite, string Secret, string Link, Reach Reach);

public sealed record InviteLetterForm(string Email);

public sealed record SecretForm(string Secret);

/// <summary>What the person with the link sees.</summary>
public sealed record InviteOffer(InviteState State, string? By, Role Role, Limit? Limit, bool SkipsApproval, string? Email);

public sealed record NameForm(string Secret, string Name, string? Email);

public sealed record NameIsFree(bool Name, bool Email);

/// <summary>With Jellyfin, Name and Password are the ones Jellyfin knows. Device is for apps, as in <see cref="SignInForm"/>.</summary>
public sealed record JoinForm(string Secret, bool Jellyfin, string Name, string Password, string? Email, AppDevice? Device = null);

/// <summary>New is false for somebody whose Jellyfin account already had a place here. The invite isn't used up then.</summary>
public sealed record JoinedView(PersonView Person, bool New)
{
    /// <summary>Only there for an app.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Token { get; init; }
}

// ---------- A new password ----------

public sealed record ForgotForm(string Name);

public enum PasswordLinkState { Open, Used, Ended, Gone }

public sealed record PasswordLinkOffer(PasswordLinkState State, string? Name);

/// <summary>Name is what was typed before, or null for a code somebody handed over.</summary>
public sealed record PasswordCodeForm(string? Name, string Code);

/// <summary>What the right code gives: a secret for the page that chooses the password.</summary>
public sealed record PasswordTicket(string Secret);

public sealed record NewPasswordForm(string Secret, string Password);

public sealed record NewPasswordDone(PersonView Person, int SignedOut);
