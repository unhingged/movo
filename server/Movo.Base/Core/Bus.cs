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
            catch (Exception e) when (e.Busy()) { log.SayBusy(e); }
            catch (Exception e) when (e is not OperationCanceledException) { log.LogError(e, "{Handler} failed on {Event}", handler.GetType().Name, typeof(T).Name); }
    }
}

/// <summary>Work that repeats while movo runs. A test calls <see cref="Once"/> itself. <see cref="Nudge"/> starts the next round now.</summary>
public abstract class Loop(IServiceScopeFactory scopes, ILogger log) : BackgroundService
{
    readonly SemaphoreSlim nudged = new(0, 1);

    protected abstract TimeSpan Every { get; }
    /// <summary>
    /// How long after movo opened the first round begins. Somebody who just updated wants to use movo, so whatever has much to read or to make waits, each a little longer than the one before.
    /// <see cref="Nudge"/> doesn't wait: then somebody asked for it.
    /// </summary>
    protected virtual TimeSpan Begins => TimeSpan.Zero;
    /// <summary>That time isn't over, and somebody nudged. So only what they asked for is done now.</summary>
    protected bool Early => Environment.TickCount64 < Interlocked.Read(ref calm);
    long calm;
    /// <summary>What it is called in the log when movo is slow.</summary>
    protected virtual string What => GetType().Name;

    public abstract Task Once(IServiceProvider services, CancellationToken cancel);

    public void Nudge()
    {
        try { nudged.Release(); }
        catch (SemaphoreFullException) { }
    }

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        try
        {
            // First the door. A loop that writes would hold up everything that has to happen before it opens
            if (Opened() is { } opened) await opened.WaitAsync(stopping);
            Interlocked.Exchange(ref calm, Environment.TickCount64 + (long)Begins.TotalMilliseconds);
            if (Begins > TimeSpan.Zero) await nudged.WaitAsync(Begins, stopping);
        }
        catch (OperationCanceledException) { return; }

        while (!stopping.IsCancellationRequested)
        {
            try
            {
                using var doing = Doing.Start(What);
                await using var scope = scopes.CreateAsyncScope();
                await Once(scope.ServiceProvider, stopping);
            }
            catch (Exception e) when (e.Busy()) { log.SayBusy(e); }
            catch (Exception e) when (!stopping.IsCancellationRequested) { log.LogError(e, "{Loop} failed and tries again", GetType().Name); }

            try { await nudged.WaitAsync(Every, stopping); }
            catch (OperationCanceledException) { return; }
        }
    }

    Task? Opened()
    {
        using var scope = scopes.CreateScope();
        if (scope.ServiceProvider.GetService<IHostApplicationLifetime>() is not { } life) return null;
        var opened = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        life.ApplicationStarted.Register(opened.SetResult);
        return opened.Task;
    }
}
