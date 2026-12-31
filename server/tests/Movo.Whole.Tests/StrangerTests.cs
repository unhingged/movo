using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Somebody on the same network, or on the internet, who has no account. First while movo belongs to nobody yet, then when it does.</summary>
public sealed class StrangerTests
{
    const string Elsewhere = "192.168.1.77";

    static async Task<(int Status, string Text)> Ask(HttpClient browser, string method, string path, object? body = null, string? code = null)
    {
        if (code is not null) browser.DefaultRequestHeaders.Add("X-Movo-Code", code);
        try
        {
            using var answer = await browser.Send(method, path, body);
            return ((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
        }
        catch (Exception e) when (e is not Xunit.Sdk.XunitException) { return (500, ""); }
    }

    static string CodeIn(Whole h) => Regex.Match(string.Join('\n', h.Window.Said), @"[A-Z0-9]{4}-[A-Z0-9]{4}").Value;

    /// <summary>Every address, before anybody has an account. What a stranger may do is look at the door, and nothing of it says anything about this computer.</summary>
    [Fact]
    public async Task A_stranger_gets_nothing_out_of_a_new_server_and_nothing_into_it()
    {
        await using var h = await Whole.Open();
        List<string> wrong = [];
        foreach (var (method, path) in Addresses.Of(h))
        {
            var (status, text) = await Ask(h.From(Elsewhere), method, Addresses.Fill(path), method == "GET" ? null : new { name = "Mallory", password = Whole.Password, serverName = "Mine", secret = "x", titleId = "m-101" });
            // Somebody without a name on this computer, as in a container, has an empty one, and that is in every text
            if (text.Contains(h.Data) || text.Contains(Path.GetTempPath().TrimEnd('/')) || Environment.UserName is { Length: > 0 } me && Regex.IsMatch(text, $@"\b{Regex.Escape(me)}\b")) wrong.Add($"{method} {path} says where things are: {text}");
            if (status is >= 200 and < 300 && $"{method} {path}" is not ("GET /api/me" or "GET /api/server/hello" or "GET /api/setup" or "GET /api/session" or "POST /api/invites/open" or "GET /api/art/door" or "POST /api/password/open" or "POST /api/pair" or "GET /api/pair/{ticket}")) wrong.Add($"{method} {path} let them: {text}");
        }

        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
        Assert.Equal(0, await h.Rows(db => Task.FromResult(db.People.Count())));
        Assert.Empty(Files(h.Data, "backups"));
    }

    /// <summary>The posters beside the sign-in are what the world watches. A stranger can't use them to find out what is in this library.</summary>
    [Fact]
    public async Task The_pictures_at_the_door_say_nothing_about_the_library()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var before = (await Ask(h.From(Elsewhere), "GET", "/api/art/door")).Text;
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        await h.Once<DoorLoop>();
        var after = (await Ask(h.From(Elsewhere), "GET", "/api/art/door")).Text;
        var shown = JsonDocument.Parse(after).RootElement.EnumerateArray().Select(p => p.Text("id")).ToHashSet();
        Assert.True(before == "[]" || before == after, "The wall changed because of a request.");

        // Here or not, known or not: every title that doesn't hang there gets the same answer
        var said = new List<(int, string)>();
        foreach (var other in new[] { "m-101", "m-106", "m-112", "s-201", "m-999999" }.Where(t => !shown.Contains(t))) said.Add(await Ask(h.From(Elsewhere), "GET", $"/api/art/{other}/poster"));
        Assert.NotEmpty(said);
        Assert.Single(said.Distinct());
        Assert.Equal(401, said[0].Item1);
    }

    static string[] Files(string data, string folder) => Directory.Exists(Path.Combine(data, folder)) ? Directory.GetFiles(Path.Combine(data, folder)) : [];

    /// <summary>A program on movo's computer that passes calls on, such as Tailscale or a proxy, makes everybody look as if they sat there.</summary>
    [Theory]
    [InlineData("X-Forwarded-For", "203.0.113.9")]
    [InlineData("X-Forwarded-For", "127.0.0.1")]
    [InlineData("X-Forwarded-Host", "localhost")]
    [InlineData("Forwarded", "for=127.0.0.1;host=localhost")]
    [InlineData("X-Real-IP", "127.0.0.1")]
    [InlineData("Origin", "http://evil.example")]
    [InlineData("Host", "evil.example:6686")]
    [InlineData("Host", "localhost.evil.example")]
    [InlineData("Host", "192.168.1.20:6686")]
    public async Task Whoever_comes_through_a_proxy_is_not_at_the_computer(string header, string value)
    {
        await using var h = await Whole.Open();
        foreach (var (path, body) in new (string, object)[] { ("/api/setup/owner", new { name = "Mallory", password = Whole.Password, serverName = "Mine" }), ("/api/backup/upload", new { }), ("/api/backup/x/restore", new { password = "x" }) })
        {
            var browser = h.From("here");
            if (header == "Host") browser.DefaultRequestHeaders.Host = value; else browser.DefaultRequestHeaders.Add(header, value);
            var (status, text) = await Ask(browser, "POST", path, body);
            Assert.True(status == 422 && JsonDocument.Parse(text).RootElement.Text("code") == "code", $"{path} with {header}: {status} {text}");
        }
    }

    /// <summary>Another computer that isn't named as a proxy says where a call comes from. It isn't believed.</summary>
    [Fact]
    public async Task A_computer_that_only_says_it_is_a_proxy_is_not_believed()
    {
        await using var h = await Whole.Open();
        var browser = h.From(Elsewhere);
        browser.DefaultRequestHeaders.Host = "localhost:6686";
        browser.DefaultRequestHeaders.Add("X-Forwarded-For", "127.0.0.1");
        var (status, text) = await Ask(browser, "POST", "/api/setup/owner", new { name = "Mallory", password = Whole.Password, serverName = "Mine" });
        Assert.True(status == 422 && text.Contains("\"code\""), $"{status} {text}");

        // And it can't get around the count of wrong codes by naming a new address each time
        for (var i = 0; i < 10; i++)
        {
            var next = h.From(Elsewhere);
            next.DefaultRequestHeaders.Add("X-Forwarded-For", $"198.51.100.{i}");
            await Ask(next, "POST", "/api/setup/code", new { code = "AAAA-AAAA" });
        }

        var last = h.From(Elsewhere);
        last.DefaultRequestHeaders.Add("X-Forwarded-For", "198.51.100.200");
        Assert.Equal(429, (await Ask(last, "POST", "/api/setup/code", new { code = "AAAA-AAAA" })).Status);
    }

    [Fact]
    public async Task A_backup_can_only_be_put_back_with_the_code_and_a_refused_file_leaves_nothing()
    {
        await using var h = await Whole.Open();
        async Task<(int, string)> Upload(string? code, HttpContent file)
        {
            var browser = h.From(Elsewhere);
            if (code is not null) browser.DefaultRequestHeaders.Add("X-Movo-Code", code);
            using var answer = await browser.PostAsync("/api/backup/upload", file);
            return ((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
        }

        var (status, _) = await Upload(null, new ByteArrayContent(new byte[3_000_000]));
        Assert.Equal(422, status);
        (status, _) = await Upload("AAAA-AAAA", new ByteArrayContent(new byte[3_000_000]));
        Assert.Equal(422, status);
        Assert.Empty(Files(h.Data, "backups"));

        // Whoever has the code sends something else, or stops in the middle
        var code = CodeIn(h);
        Assert.NotEqual("", code);
        (status, var said) = await Upload(code, new ByteArrayContent(Encoding.UTF8.GetBytes("this is no backup")));
        Assert.True(status == 422, said);
        try { Assert.NotEqual(200, (await Upload(code, new StreamContent(new Breaks(2_000_000)))).Item1); } catch (Exception e) when (e is HttpRequestException or IOException) { }
        await Task.Delay(300);
        Assert.Empty(Files(h.Data, "backups"));
        var (listed, list) = await Ask(h.From(Elsewhere), "GET", "/api/backup", code: code);
        Assert.True(listed == 200, list);
        Assert.Equal(422, (await Ask(h.From(Elsewhere), "GET", "/api/backup")).Status);
        Assert.Equal(0, await h.Rows(db => Task.FromResult(db.People.Count())));
    }

    /// <summary>A connection that ends before the file does.</summary>
    sealed class Breaks(int after) : Stream
    {
        int sent;
        public override int Read(byte[] buffer, int offset, int count) => sent >= after ? throw new IOException("gone") : Give(count);
        int Give(int count) { var n = Math.Min(count, after - sent); sent += n; return n; }
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false; public override long Length => throw new NotSupportedException();
        public override long Position { get => sent; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    [Fact]
    public async Task Once_somebody_has_an_account_the_code_opens_nothing()
    {
        await using var h = await Whole.Open();
        await Ask(h.From(Elsewhere), "GET", "/api/setup");
        var code = CodeIn(h);
        // Two people at the same moment: one becomes the owner, and the other one gets nothing
        var both = await Task.WhenAll(Enumerable.Range(0, 8).Select(i => Ask(h.From(Elsewhere), "POST", "/api/setup/owner", new { name = $"Person {i}", password = Whole.Password, serverName = "Home", code })));
        Assert.Single(both, b => b.Status == 200);
        Assert.Equal(1, await h.Rows(db => Task.FromResult(db.People.Count())));

        foreach (var (method, path, body) in new (string, string, object?)[] { ("GET", "/api/backup", null), ("POST", "/api/backup/upload", new { }), ("POST", "/api/backup/x/restore", new { password = "x" }) })
            Assert.Equal(401, (await Ask(h.From(Elsewhere), method, path, body, code)).Status);
        Assert.Contains("taken", (await Ask(h.From(Elsewhere), "POST", "/api/setup/owner", new { name = "Late", password = Whole.Password, serverName = "Home", code })).Text);
        Assert.NotEqual(200, (await Ask(h.From(Elsewhere), "POST", "/api/setup/code", new { code })).Status);
    }

    /// <summary>
    /// What a stranger hears from a server that is in use: which movo it is, and nothing about who lives there or who runs it. Every address is asked, in every state the pages
    /// before the sign-in know: while setup isn't through, with email and without, and with links that worked once.
    /// </summary>
    [Fact]
    public async Task A_stranger_learns_nothing_about_the_household()
    {
        List<string> wrong = [];
        await using (var early = await Whole.Open())
        {
            await early.Owner();
            await Listen(early, "before setup is through");
        }

        await using var h = await Whole.Open();
        await h.SetUp();
        await h.Nora.Send("PUT", "/api/setup/name", new { name = "Nora's place" }).Json();
        await h.Join("Aron", email: "aron@example.com");
        await h.Join("Zita", Role.Admin, email: "zita@example.com");
        await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json();

        async Task<string> Invite(int days = 7) => (await h.Nora.Send("POST", "/api/invites", new { role = "member", skipsApproval = false, times = 1, endsAt = h.Clock.GetUtcNow().AddDays(days) }).Json()).Text("secret")!;
        var (used, over) = (await Invite(), await Invite(1));
        await h.From(Elsewhere).Send("POST", "/api/invites/join", new { secret = used, jellyfin = false, name = "Lili", password = "another green sofa" }).Json();
        h.Clock.Ahead += TimeSpan.FromHours(25);
        await h.SignInAgain();
        var off = await h.Nora.Send("POST", "/api/invites", new { role = "member", skipsApproval = false, times = 1, endsAt = h.Clock.GetUtcNow().AddDays(7) }).Json();
        await h.Nora.Send("DELETE", $"/api/invites/{off.GetProperty("invite").Text("id")}").Json();
        await Listen(h, "without email", used, over, off.Text("secret")!);

        await h.Nora.Send("PUT", "/api/server/home", new { address = "http://192.168.1.20:6686", anyway = true }).Json();
        await h.Nora.Send("PUT", "/api/email/draft", new { domain = "letters.example", key = "re_made_up_0123456789", from = "movo" }).Json();
        await h.Nora.Send("POST", "/api/email/on").Json();
        Assert.Contains("\"email\":true", (await Ask(h.From(Elsewhere), "GET", "/api/session")).Text);
        await Listen(h, "with email", used, over);

        Assert.True(wrong.Count == 0, string.Join('\n', wrong));

        // An invite that works says who invites, because whoever holds it has it from that person. It names nobody else
        var good = (await Ask(h.From(Elsewhere), "POST", "/api/invites/open", new { secret = await Invite() })).Text;
        Assert.Contains("Nora", good);
        Assert.DoesNotContain("Zita", good);

        async Task Listen(Whole h, string when, params string[] links)
        {
            foreach (var (method, path) in Addresses.Of(h).Concat([("GET", "/"), ("GET", "/signin"), ("GET", "/live/ready"), ("POST", "/live/negotiate")]))
                foreach (var secret in links.Append("x"))
                {
                    var (status, text) = await Ask(h.From(Elsewhere), method, Addresses.Fill(path), method == "GET" ? null : new { name = "Aron", password = "not theirs", serverName = "Mine", secret, titleId = "m-101" });
                    foreach (var word in new[] { "Nora", "nora", "Zita", "zita", "Lili", "Aron", "aron", "example.com", h.Data, h.Movies, "Harbor", "localhost", "127.0.0.1", "qbittorrent" })
                        if (text.Contains(word)) wrong.Add($"{when}: {method} {path} says {word}: {text}");
                    // No body to send, so another link changes nothing
                    if (method == "GET") break;
                }
        }
    }
}
