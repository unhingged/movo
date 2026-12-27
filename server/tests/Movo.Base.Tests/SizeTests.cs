using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>On the real web server, because the one for tests has no limit on what it takes.</summary>
public class SizeTests
{
    sealed record Said(string Name);

    sealed class Part : IModule
    {
        public void Services(IServiceCollection services, IConfiguration settings) { }
        public void Tables(ModelBuilder model) { }
        public void Endpoints(IEndpointRouteBuilder api)
        {
            api.MapPost("/size/open", (Said said) => said.Name.Length).AllowAnonymous();
            api.MapPost("/size/large", async (HttpContext c) =>
            {
                c.Features.Get<IHttpMaxRequestBodySizeFeature>()!.MaxRequestBodySize = 10_000_000;
                using var all = new MemoryStream();
                await c.Request.Body.CopyToAsync(all);
                return all.Length;
            }).AllowAnonymous();
        }
    }

    [Fact]
    public async Task A_stranger_can_only_send_little()
    {
        var folder = Directory.CreateTempSubdirectory("movo-test-").FullName;
        try
        {
            await using var app = await MovoHost.Build(["--port", "0", "--data", folder], [new Part(), new StandIns()]);
            await app.StartAsync();
            string token;
            await using (var scope = app.Services.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<Db>();
                db.People.Add(new() { Id = "nora", Name = "Nora", Role = Role.Owner, JoinedAt = DateTimeOffset.UtcNow });
                await db.SaveChangesAsync();
                token = await scope.ServiceProvider.GetRequiredService<Sessions>().Start("nora", "Test");
            }

            using var client = new HttpClient(new SocketsHttpHandler { UseCookies = false }) { BaseAddress = new(app.Urls.Single()) };
            async Task<HttpStatusCode> Send(string path, HttpContent body, bool signedIn = false, bool sizeSaid = true)
            {
                using var ask = new HttpRequestMessage(HttpMethod.Post, $"/api/size/{path}") { Content = body };
                ask.Headers.Add("X-Movo", "1");
                if (signedIn) ask.Headers.Add("Cookie", $"{Sessions.Cookie}={token}");
                if (!sizeSaid) ask.Headers.TransferEncodingChunked = true;
                using var answer = await client.SendAsync(ask);
                return answer.StatusCode;
            }

            HttpContent Name(int length) => JsonContent.Create(new Said(new('a', length)));
            Assert.Equal(HttpStatusCode.OK, await Send("open", Name(50_000)));
            Assert.Equal(HttpStatusCode.RequestEntityTooLarge, await Send("open", Name(70_000)));
            // Without saying the size before
            Assert.Equal(HttpStatusCode.RequestEntityTooLarge, await Send("open", Name(70_000), sizeSaid: false));
            Assert.Equal(HttpStatusCode.OK, await Send("open", Name(70_000), signedIn: true));
            Assert.Equal(HttpStatusCode.OK, await Send("large", new ByteArrayContent(new byte[2_000_000])));
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            Directory.Delete(folder, recursive: true);
        }
    }
}
