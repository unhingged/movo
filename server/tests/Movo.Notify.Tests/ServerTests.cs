using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

public class ServerTests
{
    static Task<List<HappenedView>> History(HttpClient who) => who.Send("GET", "/api/server/history").Read<List<HappenedView>>();
    static Task<int> Say<T>(Home home, T what) where T : notnull => home.App.With(async s => { await s.GetRequiredService<Bus>().Say(what); return 0; });

    sealed class Part(HealthLevel level) : IHealth
    {
        public HealthLevel Level { get; set; } = level;
        public Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel) => Task.FromResult<IReadOnlyList<HealthLine>>([new("site", Level, Level is HealthLevel.Fine ? "Northlight" : "Northlight doesn't answer", "movo tries again in a minute.", null, HealthGroup.Finding)]);
    }

    [Fact]
    public async Task What_happened_is_told_in_plain_words_and_only_when_it_is_true()
    {
        var part = new Part(HealthLevel.Fine);
        await using var home = await Home.Start(change: s => s.AddSingleton<IHealth>(part));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var history = home.App.Services.GetRequiredService<History>();
        await Say(home, new Started(StartedAfter.PowerCut));
        await history.Asking;
        await Say(home, new Updated("0.1.0", "0.2.0"));
        await history.Asking;
        part.Level = HealthLevel.Broken;
        await Say(home, new Started(StartedAfter.Asked));
        await history.Asking;
        await Say(home, new Started(StartedAfter.Crash));
        await history.Asking;
        await Say(home, new UpdateFailed("0.3.0", "0.2.0", "made up"));
        Assert.Equal([("Update to 0.3.0 failed", "Back on 0.2.0, nothing lost", true), ("Restarted after movo stopped by itself", "Northlight doesn't answer", true), ("Restarted by you", "Northlight doesn't answer", false),
            ("Updated to 0.2.0", "Everything answered", false), ("Restarted after a power cut", "Everything answered", false)], (await History(nora)).Select(h => (h.Title, h.Text, h.Problem)));

        var aron = await home.App.SignIn("Aron", Role.Admin);
        foreach (var path in new[] { "history", "log" }) Assert.Equal("not-allowed", (await aron.Send("GET", $"/api/server/{path}").Problem()).Code);
        foreach (var path in new[] { "restart", "update", "look" }) Assert.Equal("not-allowed", (await aron.Send("POST", $"/api/server/{path}").Problem()).Code);
    }

    [Fact]
    public async Task Something_that_stops_for_a_while_says_afterwards_how_long()
    {
        var part = new Part(HealthLevel.Fine);
        await using var home = await Home.Start(change: s => s.AddSingleton<IHealth>(part));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Run<Watch>();
        part.Level = HealthLevel.Broken;
        await home.Run<Watch>();
        Assert.Empty(await History(nora));
        for (var i = 0; i < 12; i++) { home.Clock.Now = home.Clock.Now.AddMinutes(1); await home.Run<Watch>(); }
        Assert.Equal("Northlight doesn't answer", Assert.Single(await History(nora)).Title);
        part.Level = HealthLevel.Fine;
        await home.Run<Watch>();
        var line = Assert.Single(await History(nora));
        Assert.Equal(("Northlight didn't answer for 12 minutes", "movo tried again and it worked", true), (line.Title, line.Text, line.Problem));
        home.Clock.Now = home.Clock.Now.AddDays(31);
        await Say(home, new Happened("New", ""));
        Assert.Equal("New", Assert.Single(await History(nora)).Title);
    }

    /// <summary>As in Docker, where the compose file can say 8080:6686.</summary>
    [Fact]
    public async Task The_page_at_localhost_knows_the_port_that_people_use()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        async Task<string> At(string host) { nora.DefaultRequestHeaders.Host = host; return (await nora.Send("GET", "/api/server").Read<ServerView>()).Home; }
        Assert.Equal("http://localhost:8080", await At("localhost:8080"));
        Assert.Equal("http://127.0.0.1:8080", await At("127.0.0.1:8080"));
        Assert.Equal("http://localhost:6686", await At("movo.example.com:8080"));

        // Nobody's phone can open localhost, so no message says it
        Assert.Null(await home.App.With(async s => (await s.GetRequiredService<Settings>().Get<ServerInfo>()).Address));
        Assert.Equal("http://192.168.1.20:8080", await At("192.168.1.20:8080"));
        Assert.Equal("http://192.168.1.20:8080", await At("localhost:8080"));
    }

    [Fact]
    public async Task Whoever_runs_movo_can_type_where_the_others_find_it()
    {
        List<Uri> asked = [];
        Func<string> there = () => throw new HttpRequestException("made up");
        await using var home = await Home.Start(change: s => s.AddHttpClient(Outside.Client).ConfigurePrimaryHttpMessageHandler(() => new Fake((ask, _) => { asked.Add(ask.RequestUri!); return Fake.Say(there(), type: "application/json"); })));
        // A no always takes that long. A yes comes as soon as it is there, and on a busy computer that can be later
        var outside = home.App.Services.GetRequiredService<Outside>();
        outside.Patience = TimeSpan.FromMilliseconds(50);
        var (nora, aron, lili) = (await home.App.SignIn("Nora", Role.Owner), await home.App.SignIn("Aron", Role.Admin), await home.App.SignIn("Lili"));
        foreach (var one in new[] { nora, aron, lili }) one.DefaultRequestHeaders.Host = "localhost:8080";
        Task<HttpResponseMessage> Say(HttpClient who, string address, bool anyway = false) => who.Send("PUT", "/api/server/home", new SaveHome(address, anyway));
        async Task<string?> Used() => await home.App.With(async s => (await s.GetRequiredService<Settings>().Get<ServerInfo>()).Address);

        // Not usable, whatever somebody presses. Nothing is asked at such an address
        foreach (var not in new[] { "", "localhost", "http://localhost:6686", "movo.localhost", "127.0.0.1", "127.1", "0.0.0.0", "[::1]", "[::ffff:127.0.0.1]", "movo.example.com", "http://8.8.8.8", "home.tail1234.ts.net", "ftp://192.168.1.20", "http://nora:secret@192.168.1.20", "192.168.1.20/admin", "192.168.1.20?a=b" })
        {
            var no = await Say(nora, not, true).Problem();
            Assert.True((no.Code, no.Field) == ("address", "address"), $"{not}: {no.Code}");
        }

        Assert.Equal(HttpStatusCode.Forbidden, (await Say(lili, "192.168.1.20", true)).StatusCode);
        Assert.Empty(asked);

        // Nothing there, a page of something else, and another movo sound the same
        var silent = await Say(aron, "192.168.1.20").Problem();
        Assert.Equal(("unreachable", "address"), (silent.Code, silent.Field));
        foreach (var other in new[] { "<html>", "{\"id\":\"another\"}" })
        {
            there = () => other;
            var same = await Say(aron, "192.168.1.20").Problem();
            Assert.Equal((silent.Code, silent.Message), (same.Code, same.Message));
        }

        Assert.Null(await Used());
        Assert.All(asked, a => Assert.Equal("http://192.168.1.20:8080/api/server/hello", a.ToString()));

        var hello = await home.App.Browser().Send("GET", "/api/server/hello").Read<string>();
        there = () => hello;
        outside.Patience = TimeSpan.FromSeconds(60);
        foreach (var (typed, becomes) in new[] { (" 192.168.1.20 ", "http://192.168.1.20:8080"), ("192.168.1.20:9000", "http://192.168.1.20:9000"), ("http://movo.local/", "http://movo.local:8080"), ("http://192.168.1.20:80", "http://192.168.1.20"), ("https://movo.lan", "https://movo.lan"), ("[fd00::5]", "http://[fd00::5]:8080") })
        {
            Assert.Equal(becomes, (await Say(aron, typed).Read<ServerView>()).Home);
            Assert.Equal(becomes, await Used());
        }

        there = () => throw new HttpRequestException("made up");
        outside.Patience = TimeSpan.FromMilliseconds(50);
        Assert.Equal("http://10.0.0.7:8080", (await Say(aron, "10.0.0.7", true).Read<ServerView>()).Home);
    }

    [Fact]
    public async Task An_update_that_works_and_one_that_does_not()
    {
        await using var home = await Home.Start(change: s => s.AddSingleton<IUpdates, StandInUpdates>());
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var updates = (StandInUpdates)home.App.Services.GetRequiredService<IUpdates>();
        (updates.Pace, updates.Newer, updates.Bad) = (TimeSpan.FromMilliseconds(10), new("99.0.0", ["Faster start"]), true);
        Task<ServerView> Look() => nora.Send("GET", "/api/server").Read<ServerView>();
        var before = await Look();
        Assert.Equal(("99.0.0", "Faster start", null), (before.Update.Newer, before.Update.News.Single(), before.Update.Step));

        await nora.Send("POST", "/api/server/update");
        await updates.Running;
        var after = await Look();
        Assert.Equal((before.Version, "99.0.0", "99.0.0"), (after.Version, after.Update.Failed, after.Update.Newer));
        Assert.Equal([($"Update to 99.0.0 failed", true), ("Backup made", false)], (await History(nora)).Select(h => (h.Title, h.Problem)));
        Assert.Equal("Before the update", (await History(nora))[1].Text);

        await nora.Send("POST", "/api/server/update");
        await updates.Running;
        after = await Look();
        Assert.Equal(("99.0.0", null, null), (after.Version, after.Update.Failed, after.Update.Newer));

        await nora.Send("POST", "/api/server/restart");
        Assert.Equal(1, updates.Restarts);
        updates.CanRestart = false;
        Assert.Equal("restart", (await nora.Send("POST", "/api/server/restart").Problem()).Code);
        Assert.Equal(1, updates.Restarts);
        await home.App.Services.GetRequiredService<History>().Asking;
    }

    public sealed class SiteSecrets { public string? Locked { get; set; } }

    /// <summary>The log goes to strangers. So every kind of secret is written into it here, in every way it could get there.</summary>
    [Fact]
    public async Task The_full_log_holds_no_secret_of_any_kind()
    {
        await using var home = await Home.Start();
        var nora = await home.WithEmail("re_Zq81LmXw7733KpTr");
        await nora.Send("PUT", "/api/notify/ntfy/draft", new SaveNtfyDraft(null, null));
        await nora.Send("POST", "/api/notify/ntfy/connect", new ConnectNtfy("http://localhost/ntfy", "tk_Wd93kfPq2mv7xb41zs"));
        await nora.Send("POST", "/api/notify/ntfy/on");
        await nora.Send("PUT", "/api/notify/mine", new SaveMyNews(true, null));
        // What other parts keep: a short password without any shape, and a few secrets locked together
        var (plain, cookie, passkey) = ("blue tomato", "c_uid=48213; c_pass=short", "9f2b");
        await home.App.With(async s =>
        {
            var (settings, secrets) = (s.GetRequiredService<Settings>(), s.GetRequiredService<Secrets>());
            await settings.Save(new SiteSecrets { Locked = secrets.Lock(JsonSerializer.Serialize(new { password = plain, cookie, list = new[] { passkey } })) });
            await settings.Save(new KeptAlone { Locked = secrets.Lock("four words and more") });
            return 0;
        });
        var topic = await home.App.With(async s => s.GetRequiredService<Secrets>().Open((await s.GetRequiredService<Db>().Set<Reaches>().FirstAsync()).Topic!));

        var log = home.App.Services.GetRequiredService<ILoggerFactory>().CreateLogger("Test");
        string[] known = ["re_Zq81LmXw7733KpTr", "tk_Wd93kfPq2mv7xb41zs", topic, plain, cookie, passkey, "four words and more"];
        foreach (var secret in known)
        {
            log.LogInformation("It said {Secret} here", secret);
            log.LogError(new InvalidOperationException($"asked http://site.example/x?v={Uri.EscapeDataString(secret)}&n=1"), "A site refused {Body}", JsonSerializer.Serialize(new { v = secret }));
        }

        // What movo never kept, or doesn't know any more
        (string Line, string Secret)[] shapes =
        [
            ("GET http://nora:hunter2@192.168.1.5:8080/api", "hunter2"), ("asked /rss?apikey=abc123&t=movie", "abc123"), ("asked /dl?id=5&passkey=zzz9", "zzz9"), ("asked /dl?torrent_pass=q1w2", "q1w2"),
            ("""{"user":"nora","password":"tiny"}""", "tiny"), ("Password: s3same", "s3same"), ("Cookie: uid=77; pass=beef; phpsessid=x1", "beef"), ("Cookie: uid=77; pass=beef; phpsessid=x1", "x1"), ("Authorization: Bearer eyJhb.abc.def", "eyJhb.abc.def"),
            ("Authorization: MediaBrowser Token=\"9a8b7c\"", "9a8b7c"), ("X-Api-Key: 5e5e5e", "5e5e5e"), ("SID=ab+cd/12", "ab+cd/12"), ("opened /join/K7M4Q9#s3cr3t", "K7M4Q9"), ("opened /new-password/482913", "482913"), ("The code is code=482913", "482913"),
            ("magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&dn=x", "0123456789abcdef0123456789abcdef01234567"), ("sent to dora@example.com", "dora@example.com"), ("CfDJ8N0tARealOne0123456789abcdefghijABCDEFGHIJ0123456789", "CfDJ8N0t"),
            ("token 6f1ed002ab5595859014ebf0951522d9 was used", "6f1ed002ab5595859014ebf0951522d9"),
        ];
        foreach (var (line, _) in shapes) log.LogWarning("{Line}", line);
        log.LogInformation("Moved Slow.Horses.S01E01.1080p.WEB-DL.x265-MADEUP.mkv to /media/series/Slow Horses (2022)/Season 01");

        var text = (await nora.Send("GET", "/api/server/log").Read<LogView>()).Text;
        foreach (var secret in known.Concat(shapes.Select(s => s.Secret)))
            foreach (var way in new[] { secret, Uri.EscapeDataString(secret) }) Assert.DoesNotContain(way, text);
        Assert.DoesNotContain("c_pass=short", text);
        // And it is still of use
        Assert.Contains("movo's own log", text);
        Assert.Contains("A site refused", text);
        Assert.Contains("/media/series/Slow Horses (2022)/Season 01", text);
        Assert.Contains("No backup yet", text);
        // What has a shape isn't in the file either
        var file = await File.ReadAllTextAsync(Path.Combine(home.App.Folder, "data", "log", "movo.log"));
        foreach (var (_, secret) in shapes) Assert.DoesNotContain(secret, file);
    }

    public sealed class KeptAlone { public string? Locked { get; set; } }

    [Fact]
    public async Task A_new_server_updates_itself_before_it_reads_a_newer_backup()
    {
        var folder = Directory.CreateTempSubdirectory("movo-old-").FullName;
        try
        {
            string made;
            await using (var old = await Home.Start())
            {
                old.App.Services.GetRequiredService<IConfiguration>()["running"] = "99.0.0";
                var owner = await old.App.SignIn("Nora", Role.Owner);
                await old.App.With(async s => { await s.GetRequiredService<IBackups>().OwnerSaid("nora", "blue tomato soup"); return 0; });
                var one = await owner.Send("POST", "/api/backup").Read<BackupView>();
                made = Path.Combine(folder, one.Id);
                await File.WriteAllBytesAsync(made, await owner.GetByteArrayAsync($"/api/backup/{one.Id}/file"));
            }

            await using var home = await Home.Start(change: s => s.AddSingleton<IUpdates, StandInUpdates>());
            var fresh = home.App.Browser();
            var view = await fresh.Send("GET", "/api/backup").Read<BackupsView>();
            Directory.CreateDirectory(view.Folder);
            File.Copy(made, Path.Combine(view.Folder, Path.GetFileName(made)));
            var found = Assert.Single((await fresh.Send("GET", "/api/backup").Read<BackupsView>()).Backups);
            Assert.Equal(("99.0.0", true, false), (found.Version, found.TooNew, found.Here));
            Assert.Equal("newer", (await fresh.Send("POST", $"/api/backup/{found.Id}/restore", new RestoreBackup("blue tomato soup")).Problem()).Code);
            Assert.Equal("update", (await fresh.Send("POST", "/api/backup/update").Problem()).Code);

            var updates = (StandInUpdates)home.App.Services.GetRequiredService<IUpdates>();
            (updates.Pace, updates.Newer) = (TimeSpan.FromMilliseconds(5), new("99.0.0", []));
            await fresh.Send("POST", "/api/backup/update");
            await updates.Running;
            var after = await fresh.Send("GET", "/api/backup").Read<BackupsView>();
            Assert.Equal(("99.0.0", false), (after.Version, after.Backups.Single(b => b.Id == found.Id).TooNew));
            await fresh.Send("POST", $"/api/backup/{found.Id}/restore", new RestoreBackup("blue tomato soup")).Read<RestoredView>();
            Assert.Equal("signed-out", (await fresh.Send("GET", "/api/backup").Problem()).Code);
            await home.App.Services.GetRequiredService<History>().Asking;
        }
        finally { Directory.Delete(folder, true); }
    }
}