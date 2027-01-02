using System.Reflection;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Whoever types on, or closes a page, takes back what they asked. Then nobody works for them any more.</summary>
public sealed class LeftTests
{
    /// <summary>These only say what is in memory, or send a file.</summary>
    static readonly string[] AtOnce = ["/api/backup/{id}/file", "/api/play/busy", "/api/quality", "/api/quality/example", "/api/server/hello", "/api/sites", "/api/sites/how"];

    [Fact]
    public async Task Every_address_that_has_to_look_something_up_hears_when_somebody_left()
    {
        await using var h = await Whole.Open();
        Type[] hears = [typeof(CancellationToken), typeof(HttpContext)];
        var deaf = h.App.Services.GetServices<EndpointDataSource>().SelectMany(s => s.Endpoints).OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText?.StartsWith("/api/", StringComparison.Ordinal) is true && e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods.Contains("GET") is true)
            .Where(e => e.Metadata.GetMetadata<MethodInfo>() is { } work && !work.GetParameters().Any(p => hears.Contains(p.ParameterType))).Select(e => e.RoutePattern.RawText!.TrimEnd('/')).Except(AtOnce);
        Assert.Empty(deaf);
    }

    [Fact]
    public async Task A_search_that_was_taken_back_goes_no_further()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var (there, go) = (new TaskCompletionSource(), new TaskCompletionSource());
        h.Tmdb.Before = path => path.StartsWith("search/", StringComparison.Ordinal) && there.TrySetResult() ? go.Task : Task.CompletedTask;
        h.Tmdb.Asked.Clear();
        using var typed = new CancellationTokenSource();
        var older = h.Nora.GetAsync("/api/discover/search?q=zzqx", typed.Token);
        await there.Task;
        typed.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => older);
        go.SetResult();

        // Nothing has this name, so movo would try other spellings next
        await Task.Delay(500);
        Assert.Single(h.Tmdb.Asked);
        h.Tmdb.Asked.Clear();
        await h.Nora.Send("GET", "/api/discover/search?q=zzqx").Json();
        Assert.NotEmpty(h.Tmdb.Asked);
    }
}
