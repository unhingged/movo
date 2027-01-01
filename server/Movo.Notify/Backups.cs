using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>How often movo makes a backup by itself, and why the last try didn't work.</summary>
public sealed class BackupPlan
{
    public BackupEvery Every { get; set; }
    public string? Trouble { get; set; }
}

/// <summary>
/// Makes, keeps and restores backups. A backup holds the database, copied by SQLite itself while movo runs, and the keys that open the secrets in it.
/// Sessions and unsent messages stay out: an old cookie signs nobody in, and nothing is sent a second time.
/// This server opens its own backups by itself. Another one needs the owner's password from the day the backup was made.
/// </summary>
public partial class Backups(IServiceScopeFactory scopes, IDbContextFactory<Db> dbs, DataFolder data, Secrets secrets, IKeyManager keys, Bus bus, Live live, TimeProvider clock, IConfiguration config, Pulse pulse, ILogger<Backups> log) : Loop(scopes, log), IBackups
{
    public const int Kept = 7;
    public const string Usual = "The last seven are kept";
    const string Uploaded = "uploaded.movo";
    /// <summary>At night, when nobody asks for anything.</summary>
    const int Hour = 3;
    static readonly TimeSpan KeepUploaded = TimeSpan.FromDays(1), Night = TimeSpan.FromHours(3), Quiet = TimeSpan.FromMinutes(10);

    /// <summary>What lies in the file, next to the database. Probe is a word locked with the keys, to see that they fit.</summary>
    sealed record Inside(string Version, DateTimeOffset MadeAt, string Probe);

    /// <summary>One line of the file with the keys of the backups. The newest is the last one, the older ones open what was made with them.</summary>
    sealed record KeptKey(string Key, KeyLock? Lock);

    const string Word = "movo opens its secrets";
    readonly IServiceScopeFactory scopes = scopes;
    readonly SemaphoreSlim one = new(1), door = new(1);
    (int Count, DateTimeOffset Since) wrong;

    public string Folder { get; } = data.In("backups");

    protected override TimeSpan Begins => TimeSpan.FromMinutes(10);
    protected override TimeSpan Every => TimeSpan.FromMinutes(10);

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        Sweep();
        var settings = services.GetRequiredService<Settings>();
        var every = (await settings.Get<BackupPlan>(cancel)).Every;
        if (every is BackupEvery.Never || !(await settings.Get<ServerInfo>(cancel)).SetupDone) return;
        var now = clock.GetLocalNow();
        var night = new DateTimeOffset(now.Date.AddHours(now.Hour >= Hour ? Hour : Hour - 24), now.Offset);
        var due = night.AddDays(every is BackupEvery.Week ? -6 : 0);
        var newest = (await List(cancel)).Where(b => b.Here).Select(b => (DateTimeOffset?)b.MadeAt).Max();
        if (newest >= due) return;
        // The one of last night is missing, for example because the computer was off. It keeps the disk busy, so it waits until nobody uses movo, but never until a second one is missing
        if (now - night > Night && newest >= due.AddDays(-1) && pulse.Unasked < Quiet) return;
        await Make(Usual, cancel);
    }

    /// <summary>What a restart in the middle has left behind: unencrypted working copies, and halves of files.</summary>
    void Sweep()
    {
        if (!Directory.Exists(Folder) || !one.Wait(0)) return;
        try
        {
            foreach (var left in Directory.GetDirectories(Folder, ".work-*")) Directory.Delete(left, true);
            foreach (var old in Directory.GetFiles(Folder, "*.part").Append(Path.Combine(Folder, Uploaded)).Where(f => File.Exists(f) && clock.GetUtcNow() - File.GetLastWriteTimeUtc(f) > KeepUploaded)) File.Delete(old);
        }
        finally { one.Release(); }
    }

    /// <summary>Also what somebody put in the folder by hand.</summary>
    public async Task<IReadOnlyList<BackupView>> List(CancellationToken cancel)
    {
        var all = new List<BackupView>();
        if (!Directory.Exists(Folder)) return all;
        var mine = Keys();
        foreach (var path in Directory.GetFiles(Folder, "*.movo"))
        {
            await using var file = File.OpenRead(path);
            if (await Vault.Peek(file, cancel) is not { } start) continue;
            all.Add(new(Path.GetFileName(path), start.About.MadeAt, file.Length, start.About.Version, start.About.People, start.About.Titles, mine.Any(k => Vault.Fits(start, k.Key)), TooNew(start.About.Version)));
        }

        return [.. all.OrderByDescending(b => b.MadeAt)];
    }

    /// <summary>"running" is for trying out an update that isn't one.</summary>
    string Running => config["running"] ?? MovoHost.Version;

    bool TooNew(string version) => Number(version) > Number(Running);

    static Version Number(string version) => System.Version.TryParse(version.Split('-')[0] is var v && v.Contains('.') ? v : $"{v}.0", out var n) ? n : new(0, 0);

    /// <summary>The path of a kept backup. The name is checked, so it can't lead anywhere else.</summary>
    public string Find(string id) => id.EndsWith(".movo", StringComparison.Ordinal) && id == Path.GetFileName(id) && !id.Contains('\\') && Path.Combine(Folder, id) is var path && File.Exists(path) ? path : throw Problem.Missing("This backup is gone. The list shows the ones that are still there.");

    // ---------- The keys ----------

    string KeyFile => data.In("keys", "backups.json");

    List<BackupKey> Keys() => File.Exists(KeyFile) ? [.. JsonSerializer.Deserialize<List<KeptKey>>(File.ReadAllBytes(KeyFile), Json.Options)!.Select(k => new BackupKey(Convert.FromBase64String(secrets.Open(k.Key)), k.Lock))] : [];

    /// <summary>In one step, so that a power cut leaves the old file or the new one.</summary>
    void Keep(IEnumerable<BackupKey> all)
    {
        Directory.CreateDirectory(data.In("keys"));
        File.WriteAllBytes($"{KeyFile}.new", JsonSerializer.SerializeToUtf8Bytes(all.Select(k => new KeptKey(secrets.Lock(Convert.ToBase64String(k.Key)), k.Lock)), Json.Options));
        File.Move($"{KeyFile}.new", KeyFile, true);
    }

    BackupKey Newest()
    {
        var all = Keys();
        if (all.Count == 0) Keep(all = [new(RandomNumberGenerator.GetBytes(32), null)]);
        return all[^1];
    }

    /// <summary>Whether another computer could open what is made from now on.</summary>
    public bool OpensElsewhere() => Keys() is [.., { Lock: not null }];

    public async Task OwnerSaid(string personId, string password, CancellationToken cancel = default)
    {
        string? trouble = null;
        await door.WaitAsync(cancel);
        try
        {
            await Task.Run(() =>
            {
                var all = Keys();
                if (all is [.., { Lock: { } box }] && Vault.Unlock(box, password) is not null) return;
                // Whoever knew the old password can't open what is made from now on
                var key = all is [.., { Lock: null } last] ? last.Key : RandomNumberGenerator.GetBytes(32);
                Keep([.. all.Where(k => k.Key != key), new(key, Vault.Lock(key, password))]);
            }, default);
        }
        catch (Exception e)
        {
            log.LogError("The backups couldn't be locked with the owner's password: {Why}", e.GetType().Name);
            trouble = Unlocked;
        }
        finally { door.Release(); }

        try { await Note(p => p.Trouble is null or Unlocked ? trouble : p.Trouble); }
        catch (Exception e) { log.LogError(e, "The trouble with the backups couldn't be written down"); }
    }

    const string Unlocked = "movo couldn't lock the backups with your password. Until it can, they only open on this server. It tries again when you sign in the next time.";

    /// <summary>Remembers why something didn't work, or that it works again.</summary>
    async Task Note(Func<BackupPlan, string?> trouble)
    {
        await using var db = await dbs.CreateDbContextAsync();
        if (await new Settings(db).Get<BackupPlan>() is var plan && trouble(plan) == plan.Trouble) return;
        await db.Change<BackupPlan>(p => p.Trouble = trouble(p), default);
        await live.Changed("notify", "health", "settings");
    }

    // ---------- Making one ----------

    /// <summary>Makes one now. Throws a <see cref="Problem"/> when it can't, and remembers why for the health page.</summary>
    public async Task<string> Make(string why, CancellationToken cancel)
    {
        await one.WaitAsync(cancel);
        try { return await MakeOne(why, cancel); }
        finally { one.Release(); }
    }

    Task IBackups.Make(string why, CancellationToken cancel) => Make(why, cancel);

    async Task<string> MakeOne(string why, CancellationToken cancel)
    {
        string trouble;
        try
        {
            var id = await Write(cancel);
            await Note(p => p.Trouble is Unlocked ? Unlocked : null);
            await bus.Say(new Happened("Backup made", why), default);
            await live.Changed("notify", "health", "settings");
            return id;
        }
        catch (IOException e)
        {
            log.LogError(e, "A backup couldn't be written");
            trouble = Room() < 100_000_000 ? "There was no room for it on the disk." : "movo couldn't write it. Check that the folder for backups is still there and that movo may write in it.";
        }
        catch (Exception e) when (e is not (OperationCanceledException or Problem))
        {
            log.LogError(e, "A backup failed");
            trouble = "Something went wrong while making it. movo's log says more.";
        }

        var new_ = false;
        await Note(p => { new_ = p.Trouble != trouble; return trouble; });
        // Every ten minutes the same would tell nobody anything
        if (new_) await bus.Say(new Happened("The backup failed", trouble, true), default);
        throw new Problem("backup", $"The backup wasn't made. {trouble}");
    }

    long Room() => Drives.Room(data.Path)?.Free ?? long.MaxValue;

    async Task<string> Write(CancellationToken cancel)
    {
        Directory.CreateDirectory(Folder);
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var now = clock.GetUtcNow();
        var work = Directory.CreateDirectory(Path.Combine(Folder, $".work-{Ids.New()}")).FullName;
        try
        {
            var copy = Path.Combine(work, "movo.db");
            await Task.Run(() =>
            {
                Tidied(copy);
                using var file = Open(copy);
                // So that nothing is left of it, also not where it stood
                Run(file, "PRAGMA secure_delete=ON");
                foreach (var table in (string[])[Table<Outgoing>(db), Table<Session>(db)]) Run(file, $"DELETE FROM \"{table}\"");
            }, cancel);

            var zip = Path.Combine(work, "movo.zip");
            await using (var file = new Steady(zip))
            await using (var all = await ZipArchive.CreateAsync(file, ZipArchiveMode.Create, false, null, cancel))
            {
                await using (var inside = await all.CreateEntry("movo.json").OpenAsync(cancel)) await JsonSerializer.SerializeAsync(inside, new Inside(Running, now, secrets.Lock(Word)), Json.Options, cancel);
                await all.CreateEntryFromFileAsync(copy, "movo.db", CompressionLevel.Fastest, cancel);
                // After the word was locked: the key it was locked with is among them
                foreach (var path in Directory.GetFiles(data.In("keys"), "*.xml")) await all.CreateEntryFromFileAsync(path, $"keys/{Path.GetFileName(path)}", cancel);
            }

            int titles;
            await using (var scope = scopes.CreateAsyncScope()) titles = (await scope.ServiceProvider.GetRequiredService<ILibrary>().All(cancel)).Count;
            await door.WaitAsync(cancel);
            BackupKey key;
            try { key = Newest(); }
            finally { door.Release(); }

            var half = Path.Combine(Folder, $"{Ids.New()}.part");
            await using (var from = File.OpenRead(zip))
            await using (var to = new Steady(half))
            {
                await Vault.Close(from, to, key, new(Running, now, await db.People.CountAsync(cancel), titles), cancel);
                to.Flush(true);
            }

            var (day, n) = ($"movo-{clock.GetLocalNow().ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}", 1);
            string id;
            do id = n++ == 1 ? $"{day}.movo" : $"{day}-{n - 1}.movo"; while (File.Exists(Path.Combine(Folder, id)));
            File.Move(half, Path.Combine(Folder, id));
            // Only now that the new one is there, and never what somebody put there themselves
            foreach (var old in (await List(cancel)).Where(b => b.Here && Named().IsMatch(b.Id)).Skip(Kept)) File.Delete(Find(old.Id));
            return id;
        }
        finally { Directory.Delete(work, true); }
    }

    /// <summary>Takes a file from the browser. It is only looked at here; the rest is checked when somebody restores it.</summary>
    public async Task<string> Take(Stream body, CancellationToken cancel)
    {
        Directory.CreateDirectory(Folder);
        var half = Path.Combine(Folder, $"{Ids.New()}.part");
        try
        {
            var room = Room() - 200_000_000;
            await using (var file = new Steady(half))
            {
                var part = new byte[128 * 1024];
                for (int n; (n = await body.ReadAsync(part, cancel)) > 0;)
                {
                    if (file.Length + n > room) throw new Problem("space", "There isn't enough room on the server's disk for this file.");
                    await file.WriteAsync(part.AsMemory(0, n), cancel);
                    // The first bytes say whether it is one of ours, so nobody waits for a movie to arrive
                    if (file.Length >= 8 && file.Length - n < 8)
                    {
                        var at = file.Position;
                        file.Position = 0;
                        var magic = new byte[8];
                        await file.ReadExactlyAsync(magic, cancel);
                        file.Position = at;
                        if (!magic.AsSpan().SequenceEqual(Vault.Magic)) throw NotOurs();
                    }
                }

                file.Position = 0;
                if (await Vault.Peek(file, cancel) is null) throw NotOurs();
            }

            File.Move(half, Path.Combine(Folder, Uploaded), true);
            return Uploaded;
        }
        finally { File.Delete(half); }
    }

    static Problem NotOurs() => new("file", "This isn't a backup from movo. Its name ends with .movo.");

    /// <summary>
    /// Checks everything first, and brings a backup of an older movo to what this one needs. Then it replaces the database in one step that either happens or
    /// doesn't, even if the power fails. What was there before is kept as a backup, and put back when the new one doesn't open.
    /// </summary>
    /// <param name="password">The owner's, from the day of the backup. Only looked at when this server can't open it by itself.</param>
    /// <param name="fresh">Somebody without an account does it, on a server where nobody has one yet.</param>
    public async Task<RestoredView> Restore(string id, string? password, bool fresh, CancellationToken cancel)
    {
        if (!await one.WaitAsync(0, cancel)) throw new Problem("busy", "movo is busy with another backup. Try again in a minute.");
        var work = Directory.CreateDirectory(Path.Combine(Folder, $".work-{Ids.New()}")).FullName;
        try
        {
            var path = Find(id);
            var (inside, key) = await Unpack(path, password, work, cancel);
            var next = Path.Combine(work, "movo.db");
            await Task.Run(() => CheckDatabase(next, Path.Combine(work, "keys"), inside), cancel);

            // On a server where nobody has an account there is nothing to go back to
            var used = await HasPeople(cancel);
            if (used && fresh) throw Problem.NotAllowed("Somebody has set up movo in the meantime. The owner can restore a backup on the Server page.");
            if (used) await MakeOne("Before restoring an older one", cancel);
            var before = Path.Combine(work, "before.db");
            await Task.Run(() =>
            {
                CopyLive(before);
                if (used) Stay(before, next);
            }, cancel);

            // From here on it goes to its end, whoever closes the page
            Directory.CreateDirectory(data.In("keys"));
            foreach (var one in Directory.GetFiles(Path.Combine(work, "keys")))
                if (data.In("keys", Path.GetFileName(one)) is var to && !File.Exists(to)) File.Copy(one, to);
            // Makes movo read the folder again. The new key does no harm
            keys.CreateNewKey(clock.GetUtcNow(), clock.GetUtcNow().AddDays(90));

            int people;
            try
            {
                await Task.Run(() => Replace(next), default);
                people = await Opens(inside.Probe);
            }
            catch (Exception e)
            {
                log.LogError(e, "The restored database didn't open, so the old one was put back");
                await Task.Run(() => Replace(before), default);
                throw new Problem("restore", "The backup didn't open, so movo went back to what it had. Nothing is lost.");
            }

            // The owner's password came along, so what is made here from now on is locked with the same one
            if (key is not null) Keep([.. Keys().Where(k => !k.Key.SequenceEqual(key.Key)), key]);
            if (Path.GetFileName(path) == Uploaded) File.Delete(path);
            log.LogInformation("A backup from {MadeAt} was restored", inside.MadeAt);
            await bus.Say(new DataRestored(), default);
            await bus.Say(new Happened("Restored a backup", $"From {TimeZoneInfo.ConvertTime(inside.MadeAt, clock.LocalTimeZone).ToString("d MMMM, HH:mm", CultureInfo.InvariantCulture)}"), default);
            await live.Changed("me", "settings", "notes", "notify", "health", "people", "invites", "requests", "titles", "library", "downloads", "checks", "clients", "player", "indexers", "quality");
            return await WhatCameBack(inside.MadeAt, people);
        }
        finally
        {
            Directory.Delete(work, true);
            one.Release();
        }
    }

    /// <summary>What isn't part of going back: who is signed in, what happened on this server, and its lasting key when the backup is from before there was one. It is in the new database before that takes its place, or a page that asks at that moment would be signed out.</summary>
    void Stay(string before, string next)
    {
        using var db = dbs.CreateDbContext();
        using var file = Open(next);
        var (sessions, history) = (Table<Session>(db), Table<Happening>(db));
        Run(file, $"ATTACH '{before.Replace("'", "''")}' AS was");
        Run(file, $"INSERT INTO \"{sessions}\" ({Columns<Session>()}) SELECT {Columns<Session>()} FROM was.\"{sessions}\" WHERE \"PersonId\" IN (SELECT \"Id\" FROM \"{Table<Person>(db)}\")");
        Run(file, $"DELETE FROM \"{history}\"");
        Run(file, $"INSERT INTO \"{history}\" ({Columns<Happening>()}) SELECT {Columns<Happening>()} FROM was.\"{history}\"");
        Run(file, $"INSERT OR IGNORE INTO \"{Table<Setting>(db)}\" ({Columns<Setting>()}) SELECT {Columns<Setting>()} FROM was.\"{Table<Setting>(db)}\" WHERE \"Key\" = '{nameof(LastingKey)}'");
        Run(file, "DETACH was");

        // By name: a column that came with an update stands at the end of a table that was there before, and in its place in a new one
        string Columns<T>() => string.Join(", ", db.Model.FindEntityType(typeof(T))!.GetProperties().Select(p => $"\"{p.GetColumnName()}\""));
    }

    async Task<RestoredView> WhatCameBack(DateTimeOffset madeAt, int people)
    {
        await using var scope = scopes.CreateAsyncScope();
        var library = scope.ServiceProvider.GetRequiredService<ILibrary>();
        var titles = await library.All();
        var indexers = (await scope.ServiceProvider.GetRequiredService<Watch>().Look(default)).Groups.Where(g => g.Group is HealthGroup.Finding).SelectMany(g => g.Lines).Count(l => l.Id.StartsWith("indexer-", StringComparison.Ordinal));
        return new(madeAt, people, titles.Count(t => !Series(t.TitleId)), titles.Count(t => Series(t.TitleId)), indexers, [.. (await library.Folders()).Select(f => f.Path).Where(f => !Directory.Exists(f))], false);
    }

    static bool Series(string titleId) => titleId.StartsWith('s');

    async Task<bool> HasPeople(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.People.AnyAsync(cancel);
    }

    /// <summary>Opened the way movo opens it, with somebody in it who can use it, and its secrets can be read.</summary>
    protected virtual async Task<int> Opens(string probe)
    {
        await using var db = await dbs.CreateDbContextAsync();
        if (secrets.Open(probe) != Word || !await db.People.AnyAsync(p => p.Role == Role.Owner)) throw new InvalidDataException("There is no owner in it.");
        return await db.People.CountAsync();
    }

    /// <summary>Key is only given when the password opened it: this server doesn't have it yet.</summary>
    async Task<(Inside Inside, BackupKey? Key)> Unpack(string path, string? password, string work, CancellationToken cancel)
    {
        var zip = Path.Combine(work, "movo.zip");
        BackupKey? fresh = null;
        await using (var from = File.OpenRead(path))
        {
            if (await Vault.Peek(from, cancel) is not { } start) throw NotOurs();
            if (TooNew(start.About.Version)) throw new Problem("newer", $"This backup needs movo {start.About.Version}. This is {Running}, and an older movo can't read what a newer one saved. Update first. The backup isn't touched.");
            if (Keys().FirstOrDefault(k => Vault.Fits(start, k.Key)) is not { } key) key = fresh = await Task.Run(() => Unlock(start, password), cancel);
            from.Position = 0;
            await using var to = File.Create(zip);
            await Vault.Open(from, to, key.Key, cancel);
        }

        Inside? inside = null;
        Directory.CreateDirectory(Path.Combine(work, "keys"));
        try
        {
            await using var all = await ZipFile.OpenReadAsync(zip, cancel);
            if (all.Entries.Sum(e => e.Length) > Room() - 100_000_000) throw new Problem("space", "There isn't enough room on the server's disk to restore this backup.");
            foreach (var entry in all.Entries)
            {
                // Only what movo puts in, under the names it uses
                if (entry.FullName == "movo.json")
                {
                    await using var json = await entry.OpenAsync(cancel);
                    inside = await JsonSerializer.DeserializeAsync<Inside>(json, Json.Options, cancel);
                }
                else if (entry.FullName == "movo.db") await entry.ExtractToFileAsync(Path.Combine(work, "movo.db"), cancel);
                else if (KeyEntry().Match(entry.FullName) is { Success: true } key) await entry.ExtractToFileAsync(Path.Combine(work, "keys", key.Groups[1].Value), cancel);
            }
        }
        catch (Exception e) when (e is InvalidDataException or JsonException) { throw Broken(); }
        return inside is not null && File.Exists(Path.Combine(work, "movo.db")) ? (inside, fresh) : throw Broken();
    }

    BackupKey Unlock(Vault.Start start, string? password)
    {
        if (start.Lock is null) throw new Problem("only-there", "This backup only opens on the server that made it. Nobody had signed in there with the owner's password yet.");
        if (string.IsNullOrEmpty(password)) throw new Problem("password", "Type the password the owner had when this backup was made.", "password");
        lock (scopes)
        {
            var now = clock.GetUtcNow();
            if (now - wrong.Since > TimeSpan.FromMinutes(15)) wrong = (0, now);
            if (wrong.Count >= 5) throw new Problem("wait", $"Too many tries. Wait {Math.Max(2, (int)Math.Ceiling(15 - (now - wrong.Since).TotalMinutes))} minutes, then try again.", status: 429);
            wrong.Count++;
        }

        if (Vault.Unlock(start.Lock, password) is not { } key) throw new Problem("password", "This password doesn't open it. It needs the one the owner had when this backup was made.", "password");
        lock (scopes) wrong = default;
        return Vault.Fits(start, key) ? new(key, start.Lock) : throw Broken();
    }

    static Problem Broken() => new("damaged", "Something is missing in this backup, so movo didn't touch anything. Use another one.");

    void CheckDatabase(string path, string keys, Inside inside)
    {
        try
        {
            using var fresh = Open(path);
            if (Ask(fresh, "PRAGMA integrity_check") is not ["ok"] || Ask(fresh, "SELECT 1 FROM pragma_foreign_key_check LIMIT 1").Count > 0) throw Broken();
            using var db = dbs.CreateDbContext();
            db.Database.SetDbConnection(fresh);
            try
            {
                if (Ask(fresh, "SELECT name FROM sqlite_master WHERE type NOT IN ('table', 'index') LIMIT 1").Count > 0) throw new Growth.Unfit("It holds something movo never puts in.");
                Growth.Run(db);
            }
            catch (Exception e) when (e is Growth.Unfit or SqliteException { SqliteErrorCode: not (11 or 26) })
            {
                log.LogError(e, "A backup from movo {Version} doesn't fit this one", inside.Version);
                throw new Problem("version", $"This backup comes from movo {inside.Version}, which keeps its data in another way than this one ({MovoHost.Version}). Use the same version of movo to restore it.");
            }

            if (Ask(fresh, $"SELECT 1 FROM \"{Table<Person>(db)}\" WHERE \"Role\" = 'Owner'").Count == 0) throw Broken();
        }
        catch (SqliteException) { throw Broken(); }

        try
        {
            if (new Secrets(DataProtectionProvider.Create(new DirectoryInfo(keys), o => o.SetApplicationName("movo"))).Open(inside.Probe) != Word) throw Broken();
        }
        catch (CryptographicException) { throw Broken(); }
    }

    /// <summary>SQLite's own backup: a whole copy of one moment, while others go on writing.</summary>
    void CopyLive(string to)
    {
        using var from = Live();
        using var copy = Open(to);
        Copy(from, copy);
    }

    /// <summary>
    /// A copy of one moment too, for a backup: one file, without what was deleted in the past. SQLite writes it once, and lets this look at it now and then, so that it goes to the disk in small
    /// pieces (<see cref="Writeout"/>).
    /// </summary>
    void Tidied(string to)
    {
        using var from = Live();
        Microsoft.Win32.SafeHandles.SafeFileHandle? file = null;
        var writeout = new Writeout();
        SQLitePCL.raw.sqlite3_progress_handler(from.Handle!, 100, _ =>
        {
            file ??= Writeout.Beside(to);
            // SQLite calls this, so what is thrown here would end movo
            try { if (file is not null) writeout.Wrote(file, RandomAccess.GetLength(file)); }
            catch (IOException) { }

            return 0;
        }, null);
        try { Run(from, $"VACUUM INTO '{to.Replace("'", "''")}'"); }
        finally { file?.Dispose(); }
    }

    /// <summary>The same the other way round. For the live database it is one transaction: whoever reads sees all of the old one or all of the new one.</summary>
    void Replace(string with)
    {
        using var from = Open(with);
        using var live = Live();
        Copy(from, live);
    }

    static void Copy(SqliteConnection from, SqliteConnection to)
    {
        for (var tries = 0; ; tries++)
            try
            {
                from.BackupDatabase(to);
                return;
            }
            // Somebody is writing. SQLite doesn't wait by itself here
            catch (SqliteException e) when (e.SqliteErrorCode is 5 or 6 && tries < 60) { Thread.Sleep(250); }
    }

    SqliteConnection Live()
    {
        var file = Open(data.In("movo.db"));
        Stays.On(file);
        return file;
    }

    // Without a pool, so that the file is free again when it is closed
    static SqliteConnection Open(string path)
    {
        var file = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = path, Pooling = false, DefaultTimeout = 15 }.ToString());
        file.Open();
        return file;
    }

    static void Run(SqliteConnection file, string sql)
    {
        using var command = file.CreateCommand();
        command.CommandText = sql;
        command.ExecuteNonQuery();
    }

    static List<string> Ask(SqliteConnection file, string sql)
    {
        using var command = file.CreateCommand();
        command.CommandText = sql;
        using var rows = command.ExecuteReader();
        var all = new List<string>();
        while (rows.Read()) all.Add(rows.GetString(0));
        return all;
    }

    static string Table<T>(Db db) => db.Model.FindEntityType(typeof(T))!.GetTableName()!;

    [GeneratedRegex(@"^movo-\d{4}-\d{2}-\d{2}(-\d{1,4})?\.movo\z")]
    private static partial Regex Named();

    [GeneratedRegex(@"^keys/([A-Za-z0-9-]{1,80}\.xml)\z")]
    private static partial Regex KeyEntry();
}
