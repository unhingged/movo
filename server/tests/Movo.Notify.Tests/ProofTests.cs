using System.Net;
using System.Numerics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

/// <summary>movo shows that it is the one an app knows, before the app sends a sign-in.</summary>
public sealed class ProofTests
{
    const string At = "http://192.168.1.20:8080", Outside = "https://movo.example.com";
    sealed class HasBody : IHttpRequestBodyDetectionFeature { public bool CanHaveBody => true; }
    static string Nonce() => WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));

    /// <summary>As the apps do it: with whole numbers and nothing from a library but SHA-256. The whole block is compared, so there is nothing to read wrong.</summary>
    static bool Fits(ServerKey key, string address, string nonce, string signature)
    {
        static BigInteger Number(byte[] bytes) => new(bytes, isUnsigned: true, isBigEndian: true);
        var (n, s) = (WebEncoders.Base64UrlDecode(key.N), WebEncoders.Base64UrlDecode(signature));
        if (s.Length != n.Length) return false;
        byte[] about = [0x30, 0x31, 0x30, 0x0d, 0x06, 0x09, 0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x02, 0x01, 0x05, 0x00, 0x04, 0x20, .. SHA256.HashData(Encoding.UTF8.GetBytes($"movo-who-1\n{address}\n{nonce}"))];
        byte[] block = [0, 1, .. Enumerable.Repeat((byte)0xff, n.Length - about.Length - 3), 0, .. about];
        return BigInteger.ModPow(Number(s), Number(WebEncoders.Base64UrlDecode(key.E)), Number(n)) == Number(block);
    }

    /// <summary>A question as it comes over the network: from where, and which address the one who asks believes to be talking to.</summary>
    static async Task<(int Status, string? Code, string? Signature)> Ask(Home home, string address, string nonce, string host = "192.168.1.20:8080", string from = "192.168.1.55")
    {
        var body = JsonSerializer.SerializeToUtf8Bytes(new { address, nonce });
        var c = await home.App.Server().SendAsync(c =>
        {
            (c.Request.Method, c.Request.Scheme, c.Request.Path, c.Request.Host) = ("POST", "http", "/api/server/who", new HostString(host));
            (c.Request.ContentType, c.Request.ContentLength, c.Request.Body) = ("application/json", body.Length, new MemoryStream(body));
            c.Request.Headers["X-Movo"] = "1";
            c.Features.Set<IHttpRequestBodyDetectionFeature>(new HasBody());
            c.Connection.RemoteIpAddress = IPAddress.Parse(from);
        });
        using var said = await JsonDocument.ParseAsync(c.Response.Body);
        string? Text(string name) => said.RootElement.TryGetProperty(name, out var v) ? v.GetString() : null;
        return (c.Response.StatusCode, Text("code"), Text("signature"));
    }

    static Task<ServerKey?> KeyOf(Home home) => home.App.With(s => s.GetRequiredService<Proof>().Half(default));
    static async Task<bool> Proves(Home home, ServerKey key) => Nonce() is var n && Fits(key, At, n, (await Ask(home, At, n)).Signature!);

    [Fact]
    public async Task Somebody_who_is_signed_in_gets_the_key_and_a_stranger_only_a_proof()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        // Not made yet, and nobody waits for it
        Assert.Null((await nora.Send("GET", "/api/me").Read<Me>()).Key);
        await home.Loop();
        var key = (await nora.Send("GET", "/api/me").Read<Me>()).Key!;
        Assert.Equal((384, "AQAB"), (WebEncoders.Base64UrlDecode(key.N).Length, key.E));
        Assert.Null((await home.App.Browser().Send("GET", "/api/me").Read<Me>()).Key);

        var (one, two) = (Nonce(), Nonce());
        var (status, _, signature) = await Ask(home, At, one);
        Assert.Equal(200, status);
        Assert.True(Fits(key, At, one, signature!));
        Assert.False(Fits(key, At, two, signature!));
        Assert.False(Fits(key, "http://192.168.1.20", one, signature!));
        var last = signature![^2] == 'A' ? 'B' : 'A';
        Assert.False(Fits(key, At, one, $"{signature[..^2]}{last}{signature[^1]}"));
        // The library says the same as the sum above
        using var rsa = RSA.Create(new RSAParameters { Modulus = WebEncoders.Base64UrlDecode(key.N), Exponent = WebEncoders.Base64UrlDecode(key.E) });
        Assert.True(rsa.VerifyData(Encoding.UTF8.GetBytes(Proof.Text(At, one)), WebEncoders.Base64UrlDecode(signature), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1));
    }

    [Fact]
    public async Task The_key_is_made_once_and_stays_after_a_restart()
    {
        var folder = Directory.CreateTempSubdirectory("movo-proof-").FullName;
        try
        {
            ServerKey key;
            await using (var home = await Home.Start(folder))
            {
                var all = await Task.WhenAll(Enumerable.Range(0, 10).Select(async _ => { var n = Nonce(); return (n, (await Ask(home, At, n)).Signature); }));
                key = (await KeyOf(home))!;
                Assert.All(all, x => Assert.True(Fits(key, At, x.n, x.Signature!)));
                // Locked, as every secret
                var stored = await home.App.With(s => s.GetRequiredService<Db>().Settings.Where(x => x.Key == nameof(LastingKey)).Select(x => x.Json).SingleAsync());
                Assert.DoesNotContain("MII", stored);
            }

            await using var again = await Home.Start(folder);
            Assert.Equal(key, await KeyOf(again));
            Assert.True(await Proves(again, key));
        }
        finally { Directory.Delete(folder, true); }
    }

    /// <summary>Who asked what, how it got here, and whether movo signs it.</summary>
    [Theory]
    [InlineData(At, "192.168.1.20:8080", "192.168.1.55", true)]
    [InlineData("http://192.168.1.20", "192.168.1.20", "172.17.0.1", true)]
    [InlineData("http://movo.local:8080", "movo.local:8080", "2001:db8::5", true)]
    [InlineData("http://[fd00::20]:8080", "[fd00::20]:8080", "fd00::55", true)]
    [InlineData("http://100.101.102.103:8080", "100.101.102.103:8080", "100.90.80.70", true)]
    // Tailscale leads into the home network
    [InlineData(At, "192.168.1.20:8080", "100.90.80.70", true)]
    [InlineData("https://MOVO.example.com", "movo.example.com", "203.0.113.9", true)]
    // A proxy that only says its own name for movo. The address is saved on the Server page
    [InlineData(Outside, "movo:6650", "172.18.0.2", true)]
    // Somebody at a foreign Wi-Fi has the address of the server at home, and asks movo on the internet for the proof
    [InlineData(At, "movo.example.com", "203.0.113.9", false)]
    [InlineData(At, "movo.example.com", "172.18.0.2", false)]
    [InlineData(At, "192.168.1.20:8080", "203.0.113.9", false)]
    [InlineData(At, "192.168.1.20:8080", "::ffff:203.0.113.9", false)]
    // An address that somebody was talked into
    [InlineData("https://movo.evil.example", "movo.example.com", "203.0.113.9", false)]
    // A home address nobody asked for here isn't confirmed
    [InlineData("http://192.168.1.99:8080", "192.168.1.20:8080", "192.168.1.55", false)]
    public async Task A_question_that_was_passed_on_gets_no_proof(string address, string host, string from, bool signs)
    {
        await using var home = await Home.Start();
        await home.App.With(async s => { await s.GetRequiredService<Settings>().Save(new Addresses { Home = "http://192.168.1.99:8080", Outside = Outside }); return true; });
        var nonce = Nonce();
        var (status, code, signature) = await Ask(home, address, nonce, host, from);
        Assert.Equal((signs ? 200 : 409, signs ? null : "passed-on"), (status, code));
        // Exactly as the app has it, capitals too
        if (signs) Assert.True(Fits((await KeyOf(home))!, address, nonce, signature!));
        else Assert.Null(signature);
    }

    [Fact]
    public async Task It_only_signs_a_number_and_an_address_and_not_forever()
    {
        await using var home = await Home.Start();
        foreach (var wrong in new[] { "", "short", new string('a', 42), new string('a', 44), new string('a', 42) + "\n", new string('a', 42) + "=" }) Assert.Equal((422, "nonce"), ((await Ask(home, At, wrong)) is var a ? (a.Status, a.Code) : default));
        foreach (var wrong in new[] { "", "192.168.1.20:8080", "ftp://192.168.1.20", $"{At}\nmovo-who-1", $"{At} ", $"{At}/{new string('a', 300)}" }) Assert.Equal((422, "address"), ((await Ask(home, wrong, Nonce())) is var a ? (a.Status, a.Code) : default));

        var tries = home.App.Services.GetRequiredService<Tries>();
        while (tries.Allows("asks who from 192.168.1.55", 1000)) { }
        Assert.Equal((429, "wait"), (await Ask(home, At, Nonce())) is var full ? (full.Status, full.Code) : default);
        Assert.Equal(200, (await Ask(home, At, Nonce(), from: "192.168.1.56")).Status);
    }

    [Fact]
    public async Task A_backup_brings_its_key_to_a_new_server_and_one_without_a_key_takes_none_away()
    {
        const string password = "correct horse battery";
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.App.With(async s => { await s.GetRequiredService<Settings>().Save(new ServerInfo { Name = "Home", SetupDone = true }); await s.GetRequiredService<IBackups>().OwnerSaid("nora", password); return true; });
        var before = await nora.Send("POST", "/api/backup").Read<BackupView>();
        await home.Loop();
        var key = (await KeyOf(home))!;

        // From before there was a key: the apps of today know this one
        await nora.Send("POST", $"/api/backup/{before.Id}/restore", new RestoreBackup(null)).Read<RestoredView>();
        Assert.Equal(key, await KeyOf(home));
        Assert.True(await Proves(home, key));

        var after = await nora.Send("POST", "/api/backup").Read<BackupView>();
        var file = await (await nora.Send("GET", $"/api/backup/{after.Id}/file")).Content.ReadAsByteArrayAsync();
        await using var other = await Home.Start();
        await other.Loop();
        Assert.NotEqual(key, await KeyOf(other));
        var eve = other.App.Browser();
        await eve.PostAsync("/api/backup/upload", new ByteArrayContent(file) { Headers = { ContentType = new("application/octet-stream") } }).Read<BackupView>();
        await eve.Send("POST", "/api/backup/uploaded.movo/restore", new RestoreBackup(password)).Read<RestoredView>();
        Assert.Equal(key, await KeyOf(other));
        Assert.True(await Proves(other, key));
    }

    [Fact]
    public async Task A_key_that_cant_be_opened_any_more_makes_room_for_a_new_one()
    {
        await using var home = await Home.Start();
        await home.App.With(async s => { await s.GetRequiredService<Settings>().Save(new LastingKey { Locked = "CfDJ8AAAA-not-ours" }); return true; });
        Assert.Null(await KeyOf(home));
        await home.Loop();
        Assert.True(await Proves(home, (await KeyOf(home))!));
    }
}

static class ProofLoops
{
    public static Task<bool> Loop(this Home home) => home.App.With(async s => { await s.GetRequiredService<Proof>().Load(make: true, default); return true; });
}
