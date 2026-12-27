using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Movo;

/// <summary>One part of movo. The server finds every module by itself. Parts talk to each other only through the interfaces in Ports.cs and the events in Events.cs.</summary>
public interface IModule
{
    void Services(IServiceCollection services, IConfiguration settings);

    /// <summary>This part's own tables.</summary>
    void Tables(ModelBuilder model) { }

    /// <summary>Everything under /api. An endpoint needs a signed-in person unless it says <c>.AllowAnonymous()</c>, <c>.RunsMovo()</c> or <c>.OwnerOnly()</c>.</summary>
    void Endpoints(IEndpointRouteBuilder api);
}
