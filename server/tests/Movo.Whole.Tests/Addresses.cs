using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace Movo.Whole.Tests;

/// <summary>Every address the server has, read from the server itself, so none can be forgotten.</summary>
static class Addresses
{
    public static IReadOnlyList<(string Method, string Path)> Of(Whole h) =>
        [.. h.App.Services.GetServices<EndpointDataSource>().SelectMany(s => s.Endpoints).OfType<RouteEndpoint>()
            .Where(e => e.RoutePattern.RawText is { } t && t.StartsWith("/api/", StringComparison.Ordinal) && !t.Contains("{*"))
            .SelectMany(e => (e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? ["GET"]).Select(m => (m, e.RoutePattern.RawText!.TrimEnd('/')))).Distinct().OrderBy(a => a.Item2, StringComparer.Ordinal).ThenBy(a => a.m)];

    /// <summary>The address with something in the places of its names.</summary>
    public static string Fill(string path, string id = "nothing-like-this") =>
        Regex.Replace(path, @"\{(\w+)(:[^}]*(?:\{[^}]*\})?[^}]*)?\}", m => (m.Groups[1].Value, m.Groups[2].Value) switch { (_, ":int") => "1", ("kind", _) => "qbittorrent", ("which", _) => "poster", _ => id });
}
