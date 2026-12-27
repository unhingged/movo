using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Whatever comes in, and whatever goes wrong inside, the answer is a sentence.</summary>
public class BodyTests
{
    sealed record Inner(string Name);
    sealed record Said(string Name, Inner Inner, string? Note, IReadOnlyList<string> Tags, string Kind = "movie");
    sealed record Told(string Name, string? Note);

    sealed class Part : IModule
    {
        public void Services(IServiceCollection services, IConfiguration settings) { }
        public void Tables(ModelBuilder model) { }
        public void Endpoints(IEndpointRouteBuilder api)
        {
            api.MapPost("/body/say", (Said said) => new Told($"{said.Name.Length} {said.Inner.Name.Length} {said.Tags.Count} {said.Kind}", said.Note)).AllowAnonymous();
            api.MapPost("/body/null", () => new Told(null!, null)).AllowAnonymous();
            api.MapPost("/body/breaks", IResult () => throw new InvalidOperationException("the key is 12345")).AllowAnonymous();
        }
    }

    static async Task<(HttpStatusCode, string)> Send(HttpClient client, string path, string body)
    {
        using var ask = new HttpRequestMessage(HttpMethod.Post, $"/api/body/{path}") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        if (!client.DefaultRequestHeaders.Contains("X-Movo")) ask.Headers.Add("X-Movo", "1");
        using var answer = await client.SendAsync(ask);
        return (answer.StatusCode, await answer.Content.ReadAsStringAsync());
    }

    [Theory]
    [InlineData("""{"name":"a","inner":{"name":"b"},"tags":[]}""", true)]
    [InlineData("""{"name":"a","inner":{"name":"b"},"tags":[],"note":null,"more":1}""", true)]
    [InlineData("""{"inner":{"name":"b"},"tags":[]}""", false)]
    [InlineData("""{"name":null,"inner":{"name":"b"},"tags":[]}""", false)]
    [InlineData("""{"name":"a","tags":[]}""", false)]
    [InlineData("""{"name":"a","inner":{},"tags":[]}""", false)]
    [InlineData("""{"name":"a","inner":{"name":null},"tags":[]}""", false)]
    [InlineData("""{"name":"a","inner":{"name":"b"}}""", false)]
    [InlineData("""{"name":"a","inner":{"name":"b"},"tags":[],"kind":null}""", false)]
    [InlineData("{}", false)]
    [InlineData("null", false)]
    [InlineData("[]", false)]
    [InlineData("nonsense", false)]
    public async Task What_has_to_be_there_is_asked_for(string body, bool fits)
    {
        await using var app = await TestApp.Start([new Part()]);
        var (status, text) = await Send(await app.SignIn("Nora", Role.Owner), "say", body);
        if (fits) Assert.Equal((HttpStatusCode.OK, """{"name":"1 1 0 movie","note":null}"""), (status, text));
        else
        {
            Assert.Equal(HttpStatusCode.BadRequest, status);
            Assert.Contains("movo didn't understand that.", System.Text.Json.JsonDocument.Parse(text).RootElement.GetProperty("message").GetString());
        }
    }

    [Fact]
    public async Task What_movo_sends_is_never_refused()
    {
        await using var app = await TestApp.Start([new Part()]);
        Assert.Equal((HttpStatusCode.OK, """{"name":null,"note":null}"""), await Send(await app.SignIn("Nora", Role.Owner), "null", ""));
    }

    [Fact]
    public async Task Something_unexpected_is_a_sentence_without_details()
    {
        await using var app = await TestApp.Start([new Part()]);
        var (status, text) = await Send(await app.SignIn("Nora", Role.Owner), "breaks", "");
        Assert.Equal(HttpStatusCode.InternalServerError, status);
        Assert.Contains("Its log says more.", text);
        Assert.DoesNotContain("12345", text);
    }

    /// <summary>Older rows in the database may lack a field that is there today.</summary>
    [Fact]
    public void The_database_is_read_as_before() =>
        Assert.Null(System.Text.Json.JsonSerializer.Deserialize<Said>("""{"name":"a"}""", Json.Options)!.Inner);
}
