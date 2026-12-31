namespace Movo.Contracts;

// ---------- Notes, and what reaches whom ----------

/// <summary>What a note is about. The same names as NoteKind, and SignIn, which Notify notices by itself.</summary>
public enum NewsKind { Asked, Approved, Declined, Ready, Stuck, Check, Question, Answer, Problem, Joined, System, SignIn }

/// <summary>Link is a page in movo, or a whole address somewhere else.</summary>
public sealed record NoteView(string Id, NewsKind Kind, string Text, DateTimeOffset At, bool Read, string? TitleId, string? Link);

/// <summary>The newest first.</summary>
public sealed record NotesView(IReadOnlyList<NoteView> Notes, int Unread);

/// <summary>Null means all of them.</summary>
public sealed record ReadNotes(IReadOnlyList<string>? Ids);

/// <summary>What a person can choose about. More than one NewsKind can belong to one.</summary>
public enum NewsTopic { Asked, Stuck, Joined, Approved, Ready, SignIn, Password }

/// <summary>Always means that it can't be changed.</summary>
public sealed record NewsChoice(NewsTopic Topic, bool Movo, bool Phone, bool Email, bool Always);

/// <summary>How movo reaches the person who asks. Phones is the address of ntfy.sh and Ntfy that of their own server, each null while it is off. Own says which of the two this person hears from. The topic is as good as a password: only its owner sees it. Owner is the name of whoever can switch on what is off.</summary>
public sealed record MyNews(string? Email, bool EmailWorks, string? Phones, string? Ntfy, bool PhoneOn, bool Own, string? Topic, IReadOnlyList<NewsChoice> Choices, string Owner);

/// <summary>Only what changes, here and in everything else that is saved: the page may show something older than what the server has. Null stays as it is.</summary>
public sealed record NewsChange(NewsTopic Topic, bool? Movo = null, bool? Phone = null, bool? Email = null);

public sealed record SaveMyNews(bool? PhoneOn, IReadOnlyList<NewsChange>? Choices, bool? Own = null);

// ---------- Email ----------

public enum EmailState { Off, Works, Full, Refused }

public enum EmailStep { Account, Domain, Records, Key, From }

/// <summary>DayLimit is null on a paid plan. Kept is how many of the day's emails wait for new passwords and invites. Again is when a full day is over. Missed are people who wanted a new password while no email could go out.</summary>
public sealed record EmailView(EmailState State, string? From, string? Domain, string? Key, int SentToday, int? DayLimit, int Kept, int Waiting, int Failed, string? Trouble, DateTimeOffset? Again, EmailDraft? Draft, IReadOnlyList<PersonRef> Missed);

/// <summary>A setup that isn't finished yet. Key is masked: the key itself never comes back.</summary>
public sealed record EmailDraft(IReadOnlyList<EmailStep> Done, string? Domain, string? Key, string? From);

/// <summary>Null means: as it was.</summary>
/// <summary>Did is a step that is done now, and Again are those to do once more.</summary>
public sealed record SaveEmailDraft(EmailStep? Did, string? Domain, string? Key, string? From, IReadOnlyList<EmailStep>? Again = null);

public sealed record SendTest(string To);

public sealed record LetterSample(string Id, string Name, string Subject, string Html, string Text);

public enum SentState { Waiting, Sent, Failed }

/// <summary>What says which kind of email it was, never what was in it.</summary>
public sealed record SentView(string Id, string Subject, string To, DateTimeOffset At, SentState State, string? Why);

// ---------- ntfy ----------

public enum NtfyStep { Run, Connect, App, Topic, Test }

/// <summary>On, Address, Key, Users and Trouble are about a server of their own. Users are the names of the people who get news that way.</summary>
public sealed record NtfyView(PhonesView Phones, bool On, string? Address, string? Key, bool ShowTitles, IReadOnlyList<string> Users, string? Trouble, NtfyDraft? Draft);

/// <summary>Phones through ntfy.sh, the public server, until movo has an app of its own. Topic is that of the person who asks.</summary>
public sealed record PhonesView(bool On, string Address, IReadOnlyList<NtfyStep> Done, string? Topic, string? Trouble);

public sealed record SavePhones(bool? On, NtfyStep? Did = null, NtfyStep? Again = null);

/// <summary>A server of their own that isn't connected yet. Topic is that of the person who asks.</summary>
public sealed record NtfyDraft(IReadOnlyList<NtfyStep> Done, string? Address, string? Key, string? Topic);

public sealed record SaveNtfyDraft(NtfyStep? Did, string? Key, NtfyStep? Again = null);

public sealed record ConnectNtfy(string Address, string? Key);

public sealed record ShowTitles(bool On);

// ---------- Health ----------

/// <summary>Lines in the order of the page.</summary>
public sealed record HealthPart(HealthGroup Group, IReadOnlyList<HealthLine> Lines);

public sealed record HealthView(IReadOnlyList<HealthPart> Groups, DateTimeOffset At);

// ---------- Backup ----------

public enum BackupEvery { Night, Week, Never }

/// <summary>Id is the name of the file. Here: this server opens it by itself; any other one needs the owner's password from that day. TooNew: a newer movo made it, so this one can't read it.</summary>
public sealed record BackupView(string Id, DateTimeOffset MadeAt, long Size, string Version, int People, int Titles, bool Here, bool TooNew);

/// <summary>Elsewhere: another computer could open the next one. For that movo has to hear the owner's password once. Update: a new server may have to be newer to read one.</summary>
public sealed record BackupsView(string Folder, BackupEvery Every, string? Trouble, bool Elsewhere, string Version, IReadOnlyList<BackupView> Backups, UpdateView Update);

public sealed record SaveBackupEvery(BackupEvery Every);

public sealed record RestoreBackup(string? Password);

/// <summary>Lost are the library folders that aren't where they were. Restarts: movo is away for a moment now.</summary>
public sealed record RestoredView(DateTimeOffset MadeAt, int People, int Movies, int Series, int Indexers, IReadOnlyList<string> Lost, bool Restarts);

// ---------- The server ----------

public enum OutsideWay { Tailscale, Domain }

public enum UpdateStage { Backup, Download, Start, Check }

/// <summary>The same as UpdateState in Ports.cs, for the page.</summary>
public sealed record UpdateView(string? Newer, IReadOnlyList<string> News, bool ByButton, string? Command, UpdateStage? Step, string? Failed, string? Why, DateTimeOffset? LookedAt, string? Trouble, bool CanCheck = true);

/// <summary>Home is how people at home reach movo. OnlyHere: no other device can reach it. Runs says how, such as "In Docker".</summary>
public sealed record ServerView(string Name, string Version, string Runs, string Home, bool OnlyHere, string? Outside, OutsideWay? Way, bool CanRestart, UpdateView Update);

/// <summary>Anyway takes the address although movo couldn't reach itself through it.</summary>
public sealed record OpenOutside(OutsideWay Way, string Address, bool Anyway);

/// <summary>The address at home, for when nobody opened movo there yet. "192.168.1.20" is enough. Anyway takes it although movo couldn't reach itself there.</summary>
public sealed record SaveHome(string Address, bool Anyway);

/// <summary>Something under What happened.</summary>
public sealed record HappenedView(string Id, DateTimeOffset At, string Title, string Text, bool Problem);

public sealed record LogView(string Text);

public sealed record HelloView(string Id);

/// <summary>Asks movo who it is. Address is the one the app asks, exactly as the app has it. Nonce is 32 random bytes in base64url, new each time.</summary>
public sealed record WhoForm(string Address, string Nonce);

/// <summary>Signature: over "movo-who-1", the address and the nonce, each on a line of its own, in base64url. RSA, PKCS#1 v1.5, SHA-256.</summary>
public sealed record WhoView(string Signature);
