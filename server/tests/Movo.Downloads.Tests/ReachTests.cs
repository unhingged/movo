using Movo.Downloads;

namespace Movo.Tests;

/// <summary>What movo says when nothing answers at an address, and which one it offers in its place.</summary>
public sealed class ReachTests
{
    const string Own = "Use the server's own address.";

    static Task<(Problem Why, string? Fix)> Ask(Home home, string address, string? host, bool boxed, bool known, params string[] there) => home.With<Settings, (Problem, string?)>(s =>
        new Reach(s) { Boxed = boxed }.Silent("qBittorrent", "qbittorrent", [8080], address, known, host, at => Task.FromResult(there.Contains(at)), default));

    [Theory]
    // Opened at the server's address: that one is offered, whether something answers there or not
    [InlineData("192.168.1.20:6700", "http://192.168.1.20:8080", "http://192.168.1.20:8080")]
    [InlineData("192.168.1.20:6700", null, "http://192.168.1.20:8080")]
    // Opened at localhost: the computer Docker runs on, then a container with the usual name
    [InlineData("localhost:6700", "http://host.docker.internal:8080", "http://host.docker.internal:8080")]
    [InlineData("localhost:6700", "http://qbittorrent:8080", "http://qbittorrent:8080")]
    public async Task In_Docker_localhost_is_movo_itself_and_the_right_address_is_offered(string host, string? there, string fix)
    {
        await using var home = await Home.Open();
        var (why, offered) = await Ask(home, "http://localhost:8080", host, true, false, there is null ? [] : [there]);
        Assert.Equal(("localhost", "address", fix), (why.Code, why.Field, offered));
        Assert.EndsWith(Own, why.Message, StringComparison.Ordinal);
    }

    [Theory, InlineData("localhost:6700"), InlineData("127.0.0.1:6700"), InlineData(null)]
    public async Task Without_an_address_to_offer_movo_says_where_to_find_it(string? host)
    {
        await using var home = await Home.Open();
        var (why, offered) = await Ask(home, "http://127.0.0.1:8080", host, true, false);
        Assert.Null(offered);
        Assert.Contains(Own, why.Message);
        Assert.All(["System Settings under Network", "ipconfig", "hostname -I", "Check too that qBittorrent is running"], s => Assert.Contains(s, why.Message));
    }

    [Fact]
    public async Task The_address_from_the_settings_is_offered_when_movo_is_opened_at_localhost()
    {
        await using var home = await Home.Open();
        await home.Set<ServerInfo>(s => s.Address = "http://nas.lan:6700");
        Assert.Equal("http://nas.lan:8080", (await Ask(home, "http://localhost:8080", "localhost:6700", true, false)).Fix);
    }

    [Fact]
    public async Task Outside_Docker_movo_says_what_to_check()
    {
        await using var home = await Home.Open();
        Assert.Contains("Start qBittorrent on the server", (await Ask(home, "http://192.168.1.20:8080", null, false, true)).Why.Message);
        var (why, fix) = await Ask(home, "http://192.168.1.20:8081", null, false, false, "http://192.168.1.20:8080");
        Assert.Contains("The usual port is 8080", why.Message);
        Assert.Equal("http://192.168.1.20:8080", fix);
        Assert.Contains("the number after the colon", (await Ask(home, "http://192.168.1.20:8081", null, false, false)).Why.Message);
    }
}
