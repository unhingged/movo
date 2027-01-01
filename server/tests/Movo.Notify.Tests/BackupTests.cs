using System.Net;
using System.Net.Http.Headers;
using System.Text;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

public class BackupTests
{
    const string Password = "correct horse battery";

    static Task<BackupsView> All(HttpClient who) => who.Send("GET", "/api/backup").Read<BackupsView>();
    static Task<int> Save(Home home, string name) => home.App.With(async s => { await s.GetRequiredService<Settings>().Save(new ServerInfo { Name = name, SetupDone = true }); return 0; });
    static Task<string> NameOf(Home home) => home.App.With(async s => (await s.GetRequiredService<Settings>().Get<ServerInfo>()).Name);

    static Task<int> Say(Home home, string password) => home.App.With(async s => { await s.GetRequiredService<IBackups>().OwnerSaid("nora", password); return 0; });
    static async Task<byte[]> FileOf(HttpClient who, BackupView of) => await (await who.Send("GET", $"/api/backup/{of.Id}/file")).Content.ReadAsByteArrayAsync();

    static async Task<(HttpClient Nora, BackupView Backup)> WithBackup(Home home)
    {
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await Save(home, "Before");
        await Say(home, Password);
        return (nora, await nora.Send("POST", "/api/backup").Read<BackupView>());
    }

    static Task<HttpResponseMessage> Upload(HttpClient who, byte[] file) => who.PostAsync("/api/backup/upload", new ByteArrayContent(file) { Headers = { ContentType = new MediaTypeHeaderValue("application/octet-stream") } });

    [Fact]
    public async Task A_backup_holds_everything_but_nobody_can_read_the_file()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail();
        var made = await nora.Send("POST", "/api/backup").Read<BackupView>();
        Assert.Equal(("movo-2026-12-27.movo", 1, true, false), (made.Id, made.People, made.Here, made.TooNew));
        Assert.Equal("movo-2026-12-27-2.movo", (await nora.Send("POST", "/api/backup").Read<BackupView>()).Id);
        // Nobody has said the password yet, so this one only opens here, and the page says so
        Assert.False((await All(nora)).Elsewhere);

        var file = await FileOf(nora, made);
        Assert.Equal(made.Size, file.Length);
        var text = Encoding.Latin1.GetString(file);
        Assert.DoesNotContain("SQLite format", text);
        Assert.DoesNotContain("nora@example.com", text);
        // No unencrypted working copy stays behind
        Assert.Empty(Directory.GetDirectories((await All(nora)).Folder));
    }

    [Fact]
    public async Task The_owners_password_is_nowhere_and_a_new_one_makes_a_new_key()
    {
        await using var home = await Home.Start();
        var (nora, first) = await WithBackup(home);
        Assert.True((await All(nora)).Elsewhere);
        var kept = Path.Combine(home.App.Folder, "data", "keys", "backups.json");
        var before = await File.ReadAllTextAsync(kept);
        await Say(home, Password);
        Assert.Equal(before, await File.ReadAllTextAsync(kept));

        await Say(home, "another long password");
        var second = await nora.Send("POST", "/api/backup").Read<BackupView>();
        Assert.All((await All(nora)).Backups, b => Assert.True(b.Here));

        await using (var other = await Home.Start())
        {
            var eve = other.App.Browser();
            await Upload(eve, await FileOf(nora, second)).Read<BackupView>();
            Assert.Equal("password", (await eve.Send("POST", "/api/backup/uploaded.movo/restore", new RestoreBackup(Password)).Problem()).Code);
            await Upload(eve, await FileOf(nora, first)).Read<BackupView>();
            await eve.Send("POST", "/api/backup/uploaded.movo/restore", new RestoreBackup(Password)).Read<RestoredView>();
        }

        await nora.Send("GET", "/api/server/log").Read<LogView>();
        await home.App.With(s => s.GetRequiredService<Db>().Database.ExecuteSqlRawAsync("PRAGMA wal_checkpoint(TRUNCATE)"));
        foreach (var file in Directory.GetFiles(home.App.Folder, "*", SearchOption.AllDirectories))
        {
            await using var open = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
            using var all = new MemoryStream();
            await open.CopyToAsync(all);
            foreach (var password in new[] { Password, "another long password" })
                foreach (var shape in new[] { password, Convert.ToBase64String(Encoding.UTF8.GetBytes(password))[..20], Convert.ToHexString(Encoding.UTF8.GetBytes(password)), Uri.EscapeDataString(password), password.Replace(' ', '+') })
                    foreach (var text in new[] { Encoding.Latin1.GetString(all.ToArray()), Encoding.Unicode.GetString(all.ToArray()) })
                        Assert.False(text.Contains(shape, StringComparison.OrdinalIgnoreCase), $"{Path.GetFileName(file)} holds the password");
        }
    }

    [Fact]
    public async Task When_the_key_cannot_be_kept_signing_in_goes_on_and_the_page_says_it()
    {
        await using var home = await Home.Start();
        var (nora, _) = await WithBackup(home);
        var kept = Path.Combine(home.App.Folder, "data", "keys", "backups.json");
        Directory.CreateDirectory($"{kept}.new");
        await Say(home, "another long password");
        Assert.Contains("only open on this server", (await All(nora)).Trouble);
        Directory.Delete($"{kept}.new");
        await Say(home, "another long password");
        Assert.Null((await All(nora)).Trouble);
    }

    [Fact]
    public async Task Restoring_brings_everything_back_and_nobody_has_to_sign_in_again()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail();
        var (_, backup) = await WithBackup(home);
        await home.Do(n => n.Tell(new(NoteKind.Asked, ["nora"], "Waits, and isn't in the backup")));
        await Save(home, "After");
        var lili = await home.App.SignIn("Lili");

        var back = await nora.Send("POST", $"/api/backup/{backup.Id}/restore", new RestoreBackup(null)).Read<RestoredView>();
        Assert.Equal((backup.MadeAt, 1), (back.MadeAt, back.People));
        Assert.Equal("Before", await NameOf(home));
        Assert.Empty((await nora.Send("GET", "/api/notes").Read<NotesView>()).Notes);
        // Lili came after it was made, so there is no Lili now
        Assert.Equal("signed-out", (await lili.Send("GET", "/api/notes").Problem()).Code);
        Assert.Equal(0, await home.App.With(s => s.GetRequiredService<Db>().Set<Outgoing>().CountAsync()));

        // The secrets in it still open, and what was there before is kept
        await nora.Send("POST", "/api/email/test", new SendTest("nora@example.com"));
        Assert.Single(home.Resend.Inbox);
        var before = (await All(nora)).Backups.First();
        var history = await nora.Send("GET", "/api/server/history").Read<List<HappenedView>>();
        Assert.Equal([("Restored a backup", "From 27 December, 12:00"), ("Backup made", "Before restoring an older one"), ("Backup made", "The last seven are kept")], history.Select(h => (h.Title, h.Text)));
        await nora.Send("POST", $"/api/backup/{before.Id}/restore", new RestoreBackup(null)).Read<RestoredView>();
        Assert.Equal(("After", 2), (await NameOf(home), await home.App.With(s => s.GetRequiredService<Db>().People.CountAsync())));
    }

    [Fact]
    public async Task Moving_to_a_new_server_with_only_the_file()
    {
        byte[] file;
        await using (var old = await Home.Start())
        {
            await old.WithEmail();
            var (nora, backup) = await WithBackup(old);
            file = await (await nora.Send("GET", $"/api/backup/{backup.Id}/file")).Content.ReadAsByteArrayAsync();
        }

        await using var home = await Home.Start();
        var nobody = home.App.Browser();
        Assert.Equal("file", (await Upload(nobody, "just a text file, long enough"u8.ToArray()).Problem()).Code);
        Assert.Equal("file", (await Upload(nobody, "MOVOBK02 but nothing else"u8.ToArray()).Problem()).Code);
        var here = await Upload(nobody, file).Read<BackupView>();
        Assert.False(here.Here);
        var restore = $"/api/backup/{here.Id}/restore";
        Assert.Equal("password", (await nobody.Send("POST", restore, new RestoreBackup(null)).Problem()).Field);
        for (var i = 0; i < 5; i++) Assert.Equal("password", (await nobody.Send("POST", restore, new RestoreBackup($"wrong {i}")).Problem()).Code);
        // Not even the right one now, so that nobody can go through a list of them
        Assert.Equal("wait", (await nobody.Send("POST", restore, new RestoreBackup(Password)).Problem()).Code);
        home.Clock.Now = home.Clock.Now.AddMinutes(16);
        await nobody.Send("POST", restore, new RestoreBackup(Password)).Read<RestoredView>();
        Assert.Equal("Before", await NameOf(home));

        // Now it has an owner, and the door is shut
        Assert.Equal("signed-out", (await nobody.Send("GET", "/api/backup").Problem()).Code);
        Assert.Equal("signed-out", (await Upload(nobody, file).Problem()).Code);
        Assert.Equal("signed-out", (await nobody.Send("GET", $"/api/backup/{here.Id}/file").Problem()).Code);
        var owner = await home.App.SignIn("Nora");
        await owner.Send("POST", "/api/email/test", new SendTest("nora@example.com"));
        Assert.Single(home.Resend.Inbox);
        // What is made here opens with the same password, and here without one
        var next = await owner.Send("POST", "/api/backup").Read<BackupView>();
        Assert.True(next.Here);
        Assert.True((await All(owner)).Elsewhere);
    }

    [Fact]
    public async Task A_damaged_file_changes_nothing()
    {
        await using var home = await Home.Start();
        // More than one block, so that there is something to swap and to cut
        await home.App.With(async s => { await s.GetRequiredService<Settings>().Save(new Heavy { Text = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(3_000_000)) }); return 0; });
        var (nora, backup) = await WithBackup(home);
        var good = await (await nora.Send("GET", $"/api/backup/{backup.Id}/file")).Content.ReadAsByteArrayAsync();
        await Save(home, "After");
        var (start, block) = (12 + BitConverter.ToInt32([.. good[8..12].Reverse()]), 1024 * 1024 + 16);
        Assert.True(good.Length > start + 2 * block);

        byte[] Change(int at) { var x = good.ToArray(); x[at] ^= 1; return x; }
        byte[] Swap() => [.. good[..start], .. good[(start + block)..(start + 2 * block)], .. good[start..(start + block)], .. good[(start + 2 * block)..]];
        foreach (var bad in new[] { Change(good.Length - 1), Change(start + 5), good[..(start + block)], good[..(start + 2 * block)], good[..^1], [.. good, 0], Swap() })
        {
            var here = await Upload(nora, bad).Read<BackupView>();
            Assert.Equal("damaged", (await nora.Send("POST", $"/api/backup/{here.Id}/restore", new RestoreBackup(null)).Problem()).Code);
        }

        Assert.Equal("After", await NameOf(home));
        Assert.Empty(Directory.GetDirectories((await All(nora)).Folder));
        // And the good one still works
        await nora.Send("POST", $"/api/backup/{backup.Id}/restore", new RestoreBackup(null)).Read<RestoredView>();
        Assert.Equal("Before", await NameOf(home));
    }

    public sealed class Heavy { public string Text { get; set; } = ""; }

    [Fact]
    public async Task A_database_that_is_not_the_same_kind_is_refused()
    {
        await using var home = await Home.Start();
        var (nora, _) = await WithBackup(home);
        await home.App.With(s => s.GetRequiredService<Db>().Database.ExecuteSqlRawAsync("CREATE TRIGGER planted AFTER INSERT ON Sessions BEGIN DELETE FROM People; END"));
        var odd = await nora.Send("POST", "/api/backup").Read<BackupView>();
        await home.App.With(s => s.GetRequiredService<Db>().Database.ExecuteSqlRawAsync("DROP TRIGGER planted"));
        Assert.Equal("version", (await nora.Send("POST", $"/api/backup/{odd.Id}/restore", new RestoreBackup(null)).Problem()).Code);
    }

    /// <summary>A backup whose tables are as an older movo had them. The running one gets its own back right after.</summary>
    static async Task<string> Older(Home home, string sql)
    {
        using var live = new SqliteConnection($"Data Source={Path.Combine(home.App.Folder, "data", "movo.db")};Pooling=False");
        using var kept = new SqliteConnection("Data Source=:memory:");
        await live.OpenAsync();
        await kept.OpenAsync();
        live.BackupDatabase(kept);
        using var change = live.CreateCommand();
        change.CommandText = sql;
        await change.ExecuteNonQueryAsync();
        try { return await home.App.With(s => s.GetRequiredService<Backups>().Make("Older", default)); }
        finally { kept.BackupDatabase(live); }
    }

    [Fact]
    public async Task A_backup_from_before_an_update_grows_before_it_takes_the_place()
    {
        await using var home = await Home.Start();
        var (nora, _) = await WithBackup(home);
        var file = await Older(home, """ALTER TABLE "Sessions" DROP COLUMN "Device"; ALTER TABLE "Outgoing" DROP COLUMN "Payload"; DROP TABLE "ToldKey"; DROP INDEX "IX_Happening_At";""");
        await Save(home, "After");
        await nora.Send("POST", $"/api/backup/{file}/restore", new RestoreBackup(null)).Read<RestoredView>();
        Assert.Equal("Before", await NameOf(home));
        // Whoever was signed in still is, with the columns in another order than before
        var here = await home.App.With(s => s.GetRequiredService<Db>().Sessions.AsNoTracking().SingleAsync());
        Assert.Equal("nora", here.PersonId);
        Assert.NotEmpty(here.Device);
        Assert.Contains((await nora.Send("GET", "/api/server/history").Read<List<HappenedView>>()), h => h.Title == "Restored a backup");
        Assert.Equal(0, await home.App.With(s => s.GetRequiredService<Db>().Set<ToldKey>().CountAsync()));
        await nora.Send("POST", "/api/backup").Read<BackupView>();
    }

    [Fact]
    public async Task A_backup_that_cannot_grow_changes_nothing()
    {
        await using var home = await Home.Start();
        var (nora, _) = await WithBackup(home);
        await Save(home, "After");
        foreach (var odd in new[] { "PRAGMA user_version=99", """ALTER TABLE "People" ADD COLUMN "Newer" TEXT NOT NULL DEFAULT ''; ALTER TABLE "ToldKey" RENAME COLUMN "At" TO "Else";""", """DROP INDEX "IX_People_Name"; CREATE TEMP TABLE same AS SELECT * FROM "People"; UPDATE same SET "Id" = 'again'; INSERT INTO "People" SELECT * FROM same;""" })
        {
            var file = await Older(home, odd);
            var said = await nora.Send("POST", $"/api/backup/{file}/restore", new RestoreBackup(null)).Problem();
            Assert.Equal("version", said.Code);
            Assert.Contains($"This backup comes from movo {MovoHost.Version}", said.Message);
        }

        Assert.Equal("After", await NameOf(home));
        Assert.Empty(Directory.GetDirectories((await All(nora)).Folder));
    }

    sealed class NeverOpens(IServiceScopeFactory scopes, IDbContextFactory<Db> dbs, DataFolder data, Secrets secrets, Microsoft.AspNetCore.DataProtection.KeyManagement.IKeyManager keys, Bus bus, Live live, TimeProvider clock, Pulse pulse, Microsoft.Extensions.Logging.ILogger<Backups> log)
        : Backups(scopes, dbs, data, secrets, keys, bus, live, clock, new ConfigurationBuilder().Build(), pulse, log)
    {
        protected override Task<int> Opens(string probe) => throw new InvalidDataException("made up");
    }

    [Fact]
    public async Task When_the_new_one_does_not_open_the_old_one_is_put_back()
    {
        await using var home = await Home.Start(change: s => s.Replace(ServiceDescriptor.Singleton<Backups, NeverOpens>()));
        var (nora, backup) = await WithBackup(home);
        await Save(home, "After");
        Assert.Equal("restore", (await nora.Send("POST", $"/api/backup/{backup.Id}/restore", new RestoreBackup(null)).Problem()).Code);
        Assert.Equal("After", await NameOf(home));
        // Nobody was signed out either
        await nora.Send("GET", "/api/backup").Read<BackupsView>();
    }

    [Fact]
    public async Task Every_night_one_and_the_last_seven_stay()
    {
        await using var home = await Home.Start();
        var (nora, _) = await WithBackup(home);
        var folder = (await All(nora)).Folder;
        File.Copy(Path.Combine(folder, "movo-2026-12-27.movo"), Path.Combine(folder, "my own copy.movo"));
        async Task Days(int days)
        {
            for (var hour = 0; hour < days * 24; hour += 4) { await home.Run<Backups>(); home.Clock.Now = home.Clock.Now.AddHours(4); }
        }

        await Days(9);
        var all = (await All(nora)).Backups;
        Assert.Equal(8, all.Count);
        Assert.Contains(all, b => b.Id == "my own copy.movo");
        Assert.Equal(7, all.Where(b => b.Id != "my own copy.movo").Select(b => b.MadeAt.Date).Distinct().Count());

        Assert.True((await nora.Send("PUT", "/api/backup/every", new SaveBackupEvery(BackupEvery.Never))).IsSuccessStatusCode);
        await Days(9);
        Assert.Equal(all, (await All(nora)).Backups);
        await nora.Send("PUT", "/api/backup/every", new SaveBackupEvery(BackupEvery.Week));
        await Days(14);
        Assert.InRange((await All(nora)).Backups.Count(b => b.MadeAt > all[0].MadeAt), 2, 3);
    }

    [Fact]
    public async Task A_backup_that_is_missing_waits_until_nobody_uses_movo_but_not_until_two_are()
    {
        await using var home = await Home.Start();
        var (nora, first) = await WithBackup(home);
        async Task<int> After(DateTimeOffset when, bool used)
        {
            home.Clock.Now = when;
            if (used) await nora.Send("GET", "/api/backup").Read<BackupsView>();
            await home.Run<Backups>();
            return (await All(nora)).Backups.Count(b => b.MadeAt > first.MadeAt);
        }

        // The computer was off in the night, and is turned on by somebody who wants to watch something. By the clock of this computer, because that is how the hour of the night is meant
        var noon = new DateTimeOffset(home.Clock.Now.LocalDateTime.Date.AddDays(1).AddHours(12));
        Assert.Equal(0, await After(noon, used: true));
        Assert.Equal(0, await After(noon.AddMinutes(9), used: false));
        // They are gone
        Assert.Equal(1, await After(noon.AddMinutes(30), used: false));
        // Somebody is always there: then it is made all the same before a second one would be missing
        Assert.Equal(1, await After(noon.AddDays(1), used: true));
        Assert.Equal(2, await After(noon.AddDays(2), used: true));
        // At night it never waits
        Assert.Equal(3, await After(noon.AddDays(2).AddHours(16), used: true));
    }

    [Fact]
    public async Task What_a_crash_left_behind_is_cleared_away()
    {
        await using var home = await Home.Start();
        var (nora, _) = await WithBackup(home);
        var left = Directory.CreateDirectory(Path.Combine((await All(nora)).Folder, ".work-crash"));
        await File.WriteAllTextAsync(Path.Combine(left.FullName, "movo.db"), "not encrypted");
        await home.Run<Backups>();
        Assert.False(left.Exists && Directory.Exists(left.FullName));
    }

    [Theory]
    [InlineData("..%2f..%2fmovo")]
    [InlineData("movo-2026-12-28.movo")]
    [InlineData("..%2fmovo.movo")]
    public async Task Only_the_files_in_the_list_can_be_taken(string id)
    {
        await using var home = await Home.Start();
        var (nora, _) = await WithBackup(home);
        Assert.Equal("missing", (await nora.Send("GET", $"/api/backup/{id}/file").Problem()).Code);
    }

    [Fact]
    public async Task A_page_that_asks_while_a_backup_is_put_back_stays_signed_in()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nóra", Role.Owner);
        var backup = await nora.Send("POST", "/api/backup").Read<BackupView>();
        using var done = new CancellationTokenSource();
        var asking = Task.WhenAll(Enumerable.Range(0, 4).Select(async _ =>
        {
            List<HttpStatusCode> answers = [];
            while (!done.IsCancellationRequested) answers.Add((await nora.Send("GET", "/api/notes")).StatusCode);
            return answers;
        }));
        for (var i = 0; i < 5; i++) await nora.Send("POST", $"/api/backup/{backup.Id}/restore", new RestoreBackup(null)).Read<RestoredView>();
        await done.CancelAsync();
        Assert.Equal(HttpStatusCode.OK, Assert.Single((await asking).SelectMany(a => a).Distinct()));
    }

    [Fact]
    public async Task People_can_go_on_writing_while_a_backup_is_made_and_restored()
    {
        await using var home = await Home.Start();
        var (nora, backup) = await WithBackup(home);
        using var stop = new CancellationTokenSource();
        var writing = Task.Run(async () => { for (var i = 0; !stop.IsCancellationRequested; i++) await home.Do(n => n.Tell(new(NoteKind.System, ["nora"], $"Note {i}"))); });
        for (var i = 0; i < 2; i++) await nora.Send("POST", "/api/backup").Read<BackupView>();
        await nora.Send("POST", $"/api/backup/{backup.Id}/restore", new RestoreBackup(null)).Read<RestoredView>();
        stop.Cancel();
        await writing;
        Assert.Equal(1, await home.App.With(s => s.GetRequiredService<Db>().People.CountAsync()));
    }
}
