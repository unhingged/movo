using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Movo.Fakes;

// The services outside movo, made up, on this computer only: dotnet run --project server/Movo.Fakes -- --port 7700
// Each one lives under its own name: http://localhost:7700/tmdb/..., http://localhost:7700/jellyfin/...
var builder = WebApplication.CreateBuilder(args);
var port = builder.Configuration.GetValue("port", 7700);
builder.WebHost.ConfigureKestrel(k => k.ListenLocalhost(port));
var app = builder.Build();
foreach (var outside in Outsiders.All()) outside.Map(app.MapGroup($"/{outside.Name}"));
app.MapGet("/", () => Outsiders.All().Select(o => o.Name));
app.Run();

namespace Movo.Fakes
{
    /// <summary>One made-up service, in a file of its own in the folder Outside. Keep names, people and releases invented.</summary>
    public interface IOutside
    {
        string Name { get; }
        void Map(IEndpointRouteBuilder at);
    }

    public static class Outsiders
    {
        public static IEnumerable<IOutside> All() => typeof(IOutside).Assembly.GetTypes().Where(t => t is { IsClass: true, IsAbstract: false } && t.IsAssignableTo(typeof(IOutside))).Select(t => (IOutside)Activator.CreateInstance(t)!);
    }
}
