using Microsoft.Extensions.Configuration;

namespace Movo.Tests;

public class AloneTests
{
    static IConfiguration With(params (string Name, string Value)[] settings) =>
        new ConfigurationBuilder().AddInMemoryCollection(settings.Select(s => KeyValuePair.Create(s.Name, (string?)s.Value))).Build();

    [Theory]
    [InlineData("http://localhost:7704/tmdb/", true)]
    [InlineData("http://127.0.0.1:9/", true)]
    [InlineData("http://[::1]:7704/", true)]
    [InlineData("http://host.docker.internal:7707/tmdb/", true)]
    [InlineData("http://qbittorrent:8080/", true)]
    [InlineData("http://192.168.1.20:8096/", true)]
    [InlineData("http://172.18.0.3/", true)]
    [InlineData("http://172.32.0.3/", false)]
    [InlineData("https://192.0.2.1/", false)]
    [InlineData("https://image.example.org/", false)]
    [InlineData("https://localhost.example.org/", false)]
    [InlineData("https://[2001:db8::1]/", false)]
    public void It_knows_what_is_near(string address, bool near) => Assert.Equal(near, Alone.Near(new(address)));

    /// <summary>The two that went out: the database was made up and the pictures weren't, or nothing was said about releases.</summary>
    [Fact]
    public void One_made_up_service_is_enough()
    {
        Assert.True(Alone.Trial(With(("Outside:Tmdb", "http://host.docker.internal:7707/tmdb/"), ("Outside:TmdbKey", "stage"))));
        Assert.False(Alone.Trial(With(("Outside:TmdbKey", "a-real-key"))));
        Assert.False(Alone.Trial(With(("Outside:Tmdb", "https://database.example.org/"))));
        Assert.False(Alone.Trial(With()));
    }

    [Fact]
    public async Task Alone_it_reaches_nobody_else()
    {
        using var client = new HttpClient(new SocketsHttpHandler { Proxy = new Alone() }) { Timeout = TimeSpan.FromSeconds(5) };
        await Assert.ThrowsAsync<HttpRequestException>(() => client.GetAsync("http://192.0.2.1/"));
        await Assert.ThrowsAsync<HttpRequestException>(() => client.GetAsync("https://192.0.2.1/"));
    }
}
