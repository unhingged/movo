using Movo.Fakes;

namespace Movo.Tests;

public class NoNetTests
{
    /// <summary>192.0.2.1 is an address that belongs to nobody, kept free for examples.</summary>
    [Theory]
    [InlineData("http://192.0.2.1/")]
    [InlineData("https://192.0.2.1/")]
    public async Task A_test_reaches_no_other_computer(string address)
    {
        // By itself, as in a test that forgot to say where to ask
        await using var app = await TestApp.Start([]);
        using var client = new HttpClient { Timeout = TimeSpan.FromSeconds(5) };
        await Assert.ThrowsAsync<HttpRequestException>(() => client.GetAsync(address));
        Assert.Contains("192.0.2.1", NoNet.Asked);
    }
}
