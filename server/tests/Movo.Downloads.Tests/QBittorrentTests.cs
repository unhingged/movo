using System.Net;
using System.Text;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

public class QBittorrentTests
{
    static readonly QBittorrentLogin Login = new("192.168.1.20:8080", "admin", "right", null);
    static readonly byte[] Torrent = Encoding.ASCII.GetBytes("d8:announce9:udp://a.b4:infod6:lengthi3e4:name1:x12:piece lengthi16384e6:pieces20:aaaaaaaaaaaaaaaaaaaaee");

    static readonly Handover Give = new("x", Torrent, null, ["movo-test"], "/downloads", "/unfinished", true);

    /// <summary>Behaves like 4.6 (always 200, "Ok." or "Fails.") or like 5.2 and later (204, 401, 409).</summary>
    static Fake Server(bool modern, string torrents = "[]", Func<string, HttpResponseMessage?>? first = null)
    {
        var signedIn = false;
        return new((request, body) =>
    {
        var path = request.RequestUri!.AbsolutePath;
        if (first?.Invoke(path) is { } special) return special;
        if (path == "/api/v2/auth/login") signedIn = body.Contains("password=right");
        return path switch
        {
            "/api/v2/auth/login" when body.Contains("password=right") => modern ? new(HttpStatusCode.NoContent) : Fake.Say("Ok."),
            "/api/v2/auth/login" => modern ? new(HttpStatusCode.Unauthorized) : Fake.Say("Fails."),
            "/api/v2/app/version" when body == "" && !signedIn => new(HttpStatusCode.Forbidden),
            "/api/v2/app/version" => Fake.Say(modern ? "v5.3.2" : "v4.6.7"),
            "/api/v2/app/webapiVersion" => Fake.Say("2.9.3"),
            "/api/v2/app/preferences" => Fake.Say("""{"save_path":"/downloads","temp_path_enabled":true,"temp_path":"/unfinished"}""", type: "application/json"),
            "/api/v2/sync/maindata" => Fake.Say("""{"rid":1,"server_state":{"free_space_on_disk":5000,"connection_status":"connected"}}""", type: "application/json"),
            "/api/v2/torrents/info" => Fake.Say(torrents, type: "application/json"),
            "/api/v2/torrents/createCategory" => new(HttpStatusCode.Conflict),
            "/api/v2/torrents/add" => modern ? Fake.Say("""{"success_count":1}""", type: "application/json") : Fake.Say("Ok."),
            "/api/v2/torrents/delete" => new(HttpStatusCode.OK),
            _ => new(HttpStatusCode.NotFound),
        };
    });
    }

    static async Task<string> Refusal(Func<Task> run) => (await Assert.ThrowsAsync<Problem>(run)).Code;

    [Theory, InlineData(true), InlineData(false)]
    public async Task Connects_and_reads_the_folders(bool modern)
    {
        var (client, facts) = await QBittorrent.Connect(Login, Server(modern));
        using var _ = client;
        Assert.Equal(new("http://192.168.1.20:8080", modern ? "v5.3.2" : "v4.6.7", "2.9.3", "/downloads", "/unfinished", 5000, true), facts);
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task Says_when_the_password_is_wrong(bool modern) =>
        Assert.Equal("refused", await Refusal(() => QBittorrent.Connect(Login with { Password = "no" }, Server(modern))));

    [Fact]
    public async Task Says_when_too_many_tries_got_this_computer_blocked() =>
        Assert.Equal("banned", await Refusal(() => QBittorrent.Connect(Login, Server(true, first: p => p.EndsWith("login", StringComparison.Ordinal) ? new(HttpStatusCode.Forbidden) : null))));

    [Fact]
    public async Task Says_when_the_port_is_the_reason() =>
        Assert.Equal("port", await Refusal(() => QBittorrent.Connect(Login, new Fake((_, _) => new(HttpStatusCode.Unauthorized)))));

    [Fact]
    public async Task Says_when_another_program_answers() =>
        Assert.Equal("not-qbittorrent", await Refusal(() => QBittorrent.Connect(Login, new Fake((_, _) => Fake.Say("<html>router</html>")))));

    [Theory, InlineData(""), InlineData("ftp://x"), InlineData("http://"), InlineData("http://me:pw@host")]
    public async Task Refuses_what_is_no_address(string address) =>
        Assert.Equal("address", await Refusal(() => QBittorrent.Connect(Login with { Address = address }, Server(true))));

    [Fact]
    public async Task A_key_is_sent_as_a_header_and_never_signs_in()
    {
        var seen = "";
        var server = new Fake((r, _) => { seen += r.Headers.Authorization; return new(r.Headers.Authorization is null ? HttpStatusCode.Forbidden : HttpStatusCode.Unauthorized); });
        Assert.Equal("refused", await Refusal(() => QBittorrent.Connect(new("host", null, null, "qbt_123"), server)));
        Assert.Equal("Bearer qbt_123", seen);
        Assert.DoesNotContain(server.Asked, a => a.At.AbsolutePath.EndsWith("login", StringComparison.Ordinal));
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task Hands_over_a_torrent_in_its_own_category(bool modern)
    {
        var server = Server(modern);
        var (client, _) = await QBittorrent.Connect(Login, server);
        using var __ = client;
        var hash = await client.Add(Give);
        var add = Assert.Single(server.Asked, a => a.At.AbsolutePath.EndsWith("/add", StringComparison.Ordinal)).Body;
        Assert.Equal(TorrentFile.Hash(Torrent), hash);
        Assert.Contains("name=category\r\n\r\nmovo\r\n", add);
        Assert.Contains("name=tags\r\n\r\nmovo-test\r\n", add);
        Assert.Contains("application/x-bittorrent", add);
    }

    [Theory, InlineData(200, "Fails."), InlineData(409, "")]
    public async Task Says_when_a_torrent_is_not_taken(int status, string text)
    {
        var (client, _) = await QBittorrent.Connect(Login, Server(true, first: p => p.EndsWith("/add", StringComparison.Ordinal) ? Fake.Say(text, (HttpStatusCode)status) : null));
        using var __ = client;
        Assert.Equal("not-a-torrent", await Refusal(() => client.Add(Give)));
    }

    [Fact]
    public async Task A_torrent_that_it_was_just_adding_is_taken()
    {
        // An earlier answer got lost on the way: it isn't in the list yet, and a moment later it is
        var asked = false;
        var (client, _) = await QBittorrent.Connect(Login, Server(true, $$"""[{"hash":"{{TorrentFile.Hash(Torrent)}}","category":"movo"}]""", p =>
        {
            if (p.EndsWith("/add", StringComparison.Ordinal)) { asked = true; return new(HttpStatusCode.Conflict); }
            return p.EndsWith("/info", StringComparison.Ordinal) && !asked ? Fake.Say("[]", type: "application/json") : null;
        }));
        using var __ = client;
        Assert.Equal(TorrentFile.Hash(Torrent), await client.Add(Give));
    }

    [Fact]
    public async Task Signs_in_again_when_the_session_has_ended()
    {
        var ended = false;
        var server = Server(true, first: p => { if (!p.EndsWith("/info", StringComparison.Ordinal) || ended) return null; ended = true; return new(HttpStatusCode.Forbidden); });
        var (client, _) = await QBittorrent.Connect(Login, server);
        using var __ = client;
        Assert.Empty(await client.List());
        Assert.Equal(2, server.Asked.Count(a => a.At.AbsolutePath.EndsWith("login", StringComparison.Ordinal)));
    }

    [Theory]
    [InlineData("stoppedDL", "paused"), InlineData("pausedDL", "paused"), InlineData("stoppedUP", "done"), InlineData("pausedUP", "done"), InlineData("stalledUP", "done")]
    [InlineData("downloading", "getting"), InlineData("stalledDL", "waiting"), InlineData("moving", "checking"), InlineData("missingFiles", "failed"), InlineData("something new", "waiting")]
    public async Task Reads_the_state_of_old_and_new_versions(string theirs, string ours)
    {
        var (client, _) = await QBittorrent.Connect(Login, Server(true, $$"""[{"hash":"{{new string('a', 40)}}","name":"x","progress":0.5,"size":10,"dlspeed":1,"eta":2,"state":"{{theirs}}"}]"""));
        using var __ = client;
        Assert.Equal(ours, Assert.Single(await client.List()).State);
    }

    [Theory, InlineData("mkdir error: Permission denied", "qBittorrent may not write to /downloads"), InlineData("write error: No space left on device", "The disk with /downloads is full")]
    public async Task Finds_the_reason_for_an_error_in_the_log(string reason, string says)
    {
        var torrent = $$"""[{"hash":"{{new string('a', 40)}}","name":"x","progress":0,"size":10,"dlspeed":0,"eta":2,"state":"error","save_path":"/downloads"}]""";
        var server = Server(true, torrent, p => p.EndsWith("log/main", StringComparison.Ordinal) ? Fake.Say($$"""[{"message":"File error alert. Torrent: \"y\". Reason: \"other\""},{"message":"File error alert. Torrent: \"x\". Reason: \"{{reason}}\""}]""", type: "application/json") : null);
        var (client, _) = await QBittorrent.Connect(Login, server);
        using var __ = client;
        Assert.Equal(says, Assert.Single(await client.List()).Detail);
    }

    [Fact]
    public async Task Never_removes_a_download_that_is_not_its_own()
    {
        var server = Server(true);
        var (client, _) = await QBittorrent.Connect(Login, server);
        using var __ = client;
        Assert.Equal("not-ours", await Refusal(() => client.Remove(new string('b', 40), true)));
        Assert.DoesNotContain(server.Asked, a => a.At.AbsolutePath.EndsWith("/delete", StringComparison.Ordinal));
    }

    [Theory, InlineData(""), InlineData("<html>"), InlineData("d4:info"), InlineData("d4:infod6:pieces99:xee"), InlineData("d3:fooi1ee")]
    public void Refuses_a_file_that_is_no_torrent(string file) =>
        Assert.Equal("not-a-torrent", Assert.Throws<Problem>(() => TorrentFile.Hash(Encoding.ASCII.GetBytes(file))).Code);
}
