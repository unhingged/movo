using System.Net.Http.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>
/// movo in memory, with a folder and a database of its own. The parts you pass are real, all others are stand-ins, and loops only run when a test calls them.
/// <code>await using var app = await TestApp.Start([new PeopleModule()]); var nora = await app.SignIn("Nora", Role.Owner);</code>
/// </summary>
public sealed class TestApp : IAsyncDisposable
{
    /// <summary>
    /// Without this every host watches appsettings.json for changes, and on a Mac each watcher first makes the whole disk write what it holds back.
    /// That cost a second or more for every test.
    /// </summary>
    static TestApp() => Environment.SetEnvironmentVariable("DOTNET_hostBuilder__reloadConfigOnChange", "false");

    readonly WebApplication app;

    TestApp(WebApplication app, string folder) => (this.app, Folder) = (app, folder);

    public string Folder { get; }
    public IServiceProvider Services => app.Services;
    public TestServer Server() => app.GetTestServer();
    public HttpMessageHandler Handler() => app.GetTestServer().CreateHandler();

    public static async Task<TestApp> Start(IReadOnlyList<IModule> modules, Action<IServiceCollection>? change = null, params string[] settings)
    {
        var folder = Directory.CreateTempSubdirectory("movo-test-").FullName;
        var app = await MovoHost.Build(["--data", Path.Combine(folder, "data"), .. settings.Contains("--SiteList") || settings.Contains("--Outside:Sites") ? (string[])[] : ["--SiteList", "off"], .. settings], [.. modules, new StandIns()], b =>
        {
            b.WebHost.UseTestServer();
            foreach (var loop in b.Services.Where(s => s.ServiceType == typeof(IHostedService) && s.ImplementationType?.Namespace?.StartsWith("Movo", StringComparison.Ordinal) == true).ToList()) b.Services.Remove(loop);
            b.Services.AddSingleton<SavesLate>().ConfigureDbContext<Db>((s, o) => o.AddInterceptors(s.GetRequiredService<SavesLate>()));
            change?.Invoke(b.Services);
        });
        await app.StartAsync();
        return new(app, folder);
    }

    /// <summary>A browser. It sends the header movo's own pages send.</summary>
    public HttpClient Browser(string? token = null)
    {
        var client = app.GetTestClient();
        client.DefaultRequestHeaders.Add("X-Movo", "1");
        if (token is not null) client.DefaultRequestHeaders.Add("Cookie", $"{Sessions.Cookie}={token}");
        return client;
    }

    /// <summary>Makes the person if there is none by that name, and gives back their browser.</summary>
    public async Task<HttpClient> SignIn(string name, Role role = Role.Member)
    {
        await using var scope = Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<Db>();
        var person = await db.People.FirstOrDefaultAsync(p => p.Name == name) ?? db.People.Add(new() { Id = name.ToLowerInvariant(), Name = name, Role = role, JoinedAt = DateTimeOffset.UtcNow }).Entity;
        await db.SaveChangesAsync();
        return Browser(await scope.ServiceProvider.GetRequiredService<Sessions>().Start(person.Id, "Test"));
    }

    /// <summary>Runs something against movo's services, such as a loop's Once.</summary>
    public async Task<T> With<T>(Func<IServiceProvider, Task<T>> run)
    {
        await using var scope = Services.CreateAsyncScope();
        return await run(scope.ServiceProvider);
    }

    public async ValueTask DisposeAsync()
    {
        await app.DisposeAsync();
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        // On a busy computer something may still finish a file in there
        for (var i = 0; ; i++)
            try { Directory.Delete(Folder, recursive: true); return; }
            catch (IOException) when (i < 20) { await Task.Delay(100); }
    }
}

public static class Answers
{
    /// <summary>Reads what came back, or fails with what the server said.</summary>
    public static async Task<T> Read<T>(this Task<HttpResponseMessage> sent)
    {
        using var answer = await sent;
        return typeof(T) == typeof(string) && answer.IsSuccessStatusCode ? (T)(object)await answer.Content.ReadAsStringAsync()
            : answer.IsSuccessStatusCode ? (await answer.Content.ReadFromJsonAsync<T>(Json.Options))! : throw new InvalidOperationException($"{(int)answer.StatusCode}: {await answer.Content.ReadAsStringAsync()}");
    }

    public static async Task<ProblemView> Problem(this Task<HttpResponseMessage> sent)
    {
        using var answer = await sent;
        return !answer.IsSuccessStatusCode ? (await answer.Content.ReadFromJsonAsync<ProblemView>(Json.Options))! : throw new InvalidOperationException($"It worked: {(int)answer.StatusCode}");
    }

    public static Task<HttpResponseMessage> Send(this HttpClient client, string method, string path, object? body = null) =>
        client.SendAsync(new(new(method), path) { Content = body is null ? null : JsonContent.Create(body, body.GetType(), options: Json.Options) });
}
