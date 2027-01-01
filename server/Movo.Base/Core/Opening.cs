using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Server.Kestrel.Transport.Sockets;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;

namespace Movo;

/// <summary>Whom movo asks itself for. It comes beside the question and not in it, so nobody can send it.</summary>
sealed record Inside(Caller Who);

/// <summary>
/// The last step of the start. Much is made only when it is needed for the first time, and on a small computer that takes seconds. So movo asks itself what people ask first, while <see cref="Meanwhile"/>
/// still answers at the port, and gets the port from it after that. Whoever connects in that moment waits for movo, and no connection breaks off.
/// </summary>
public sealed class Opening(IServer server, Meanwhile? meanwhile, Gate gate, IDbContextFactory<Db> dbs) : IServer
{
    /// <summary>Only what movo answers by itself: the way out into the internet can take as long as it likes.</summary>
    static readonly string[] First = ["/api/me", "/api/library", "/api/play/unseen?take=60&order=best"];
    /// <summary>After that it opens anyway, and the rest is made when somebody asks.</summary>
    static readonly TimeSpan Most = TimeSpan.FromSeconds(10);

    // Begins as soon as movo's parts are made. The addresses are put together at the same time, so a second processor has something to do
    readonly Task<Inside?> owner = Task.Run(async () =>
    {
        if (gate.Trouble is not null) return null;
        await using var db = await dbs.CreateDbContextAsync();
        return await db.People.AsNoTracking().FirstOrDefaultAsync(p => p.Role == Role.Owner) is { } p ? new Inside(new(p.Id, p.Name, p.Role, "")) : null;
    });

    public static void Last(IServiceCollection all, Meanwhile? meanwhile)
    {
        var own = all.Last(s => s.ServiceType == typeof(IServer)).ImplementationType!;
        all.AddSingleton<IServer>(s => new Opening((IServer)ActivatorUtilities.CreateInstance(s, own), meanwhile, s.GetRequiredService<Gate>(), s.GetRequiredService<IDbContextFactory<Db>>()));
        all.Configure<SocketTransportOptions>(o => o.CreateBoundListenSocket = at => meanwhile?.Given ?? SocketTransportOptions.CreateDefaultBoundListenSocket(at));
    }

    public IFeatureCollection Features => server.Features;

    public async Task StartAsync<T>(IHttpApplication<T> app, CancellationToken cancel) where T : notnull
    {
        using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        time.CancelAfter(Most);
        try
        {
            var who = await owner.WaitAsync(time.Token);
            await Ask(app, "/live/ready", who, time.Token).WaitAsync(time.Token);
            if (who is not null) await Task.WhenAll(First.Select(path => Ask(app, path, who, time.Token))).WaitAsync(time.Token);
        }
        // Whatever it is, whoever asks hears it too
        catch (Exception) when (!cancel.IsCancellationRequested) { }

        if (meanwhile is not null) await meanwhile.Give();
        await server.StartAsync(app, cancel);
    }

    static async Task Ask<T>(IHttpApplication<T> app, string path, Inside? who, CancellationToken cancel) where T : notnull
    {
        var (at, more) = path.Split('?') is [var a, var b] ? (a, $"?{b}") : (path, "");
        var all = new FeatureCollection();
        all.Set<IHttpRequestFeature>(new HttpRequestFeature { Method = HttpMethods.Get, Scheme = "http", Protocol = HttpProtocol.Http11, Path = at, QueryString = more, Headers = new HeaderDictionary { ["Host"] = "localhost" } });
        all.Set<IHttpResponseFeature>(new HttpResponseFeature());
        all.Set<IHttpResponseBodyFeature>(new StreamResponseBodyFeature(Stream.Null));
        all.Set<IHttpRequestLifetimeFeature>(new HttpRequestLifetimeFeature { RequestAborted = cancel });
        if (who is not null) all.Set(who);
        var one = app.CreateContext(all);
        try { await app.ProcessRequestAsync(one); }
        finally { app.DisposeContext(one, null); }
    }

    public Task StopAsync(CancellationToken cancel) => server.StopAsync(cancel);

    public void Dispose() => server.Dispose();
}
