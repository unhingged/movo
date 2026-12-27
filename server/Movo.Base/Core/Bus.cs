using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Movo;

public interface IHandle<in T>
{
    Task Handle(T happened, CancellationToken cancel);
}

/// <summary>Says inside movo that something happened. Whoever wants to know registers an <see cref="IHandle{T}"/>. One that fails doesn't stop the others.</summary>
public sealed class Bus(IServiceScopeFactory scopes, ILogger<Bus> log)
{
    public async Task Say<T>(T happened, CancellationToken cancel = default) where T : notnull
    {
        await using var scope = scopes.CreateAsyncScope();
        foreach (var handler in scope.ServiceProvider.GetServices<IHandle<T>>())
            try { await handler.Handle(happened, cancel); }
            catch (Exception e) when (e is not OperationCanceledException) { log.LogError(e, "{Handler} failed on {Event}", handler.GetType().Name, typeof(T).Name); }
    }
}

/// <summary>Work that repeats while movo runs. A test calls <see cref="Once"/> itself. <see cref="Nudge"/> starts the next round now.</summary>
public abstract class Loop(IServiceScopeFactory scopes, ILogger log) : BackgroundService
{
    readonly SemaphoreSlim nudged = new(0, 1);

    protected abstract TimeSpan Every { get; }

    public abstract Task Once(IServiceProvider services, CancellationToken cancel);

    public void Nudge()
    {
        try { nudged.Release(); }
        catch (SemaphoreFullException) { }
    }

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        while (!stopping.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await Once(scope.ServiceProvider, stopping);
            }
            catch (Exception e) when (!stopping.IsCancellationRequested) { log.LogError(e, "{Loop} failed and tries again", GetType().Name); }

            try { await nudged.WaitAsync(Every, stopping); }
            catch (OperationCanceledException) { return; }
        }
    }
}
