using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

public sealed class NotifyModule : IModule
{
    /// <summary>re_ and tk_ say whose key it is, and give nothing away.</summary>
    public static string Mask(string key) => $"{(key.Length > 3 && key[2] == '_' ? key[..3] : "")}{Secrets.Mask(key)}";

    public void Services(IServiceCollection services, IConfiguration settings)
    {
        foreach (var name in (string[])[Resend.Client, Ntfy.Client, Outside.Client])
            services.AddHttpClient(name, c => { c.Timeout = TimeSpan.FromSeconds(20); c.MaxResponseContentBufferSize = 64 * 1024; })
                // A key never follows to another address
                .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(8), PooledConnectionLifetime = TimeSpan.FromMinutes(5) });

        services.AddSingleton<Films>().AddSingleton<Resend>().AddSingleton<Ntfy>().AddSingleton<Outbox>().AddSingleton<Outside>().AddSingleton<Backups>().AddSingleton<IBackups>(s => s.GetRequiredService<Backups>()).AddSingleton<Watch>().AddSingleton<SignIns>().AddSingleton<Damage>();
        services.AddSingleton<Notifier>().AddSingleton<INotify>(s => s.GetRequiredService<Notifier>());
        services.AddHostedService<Runs<Outbox>>().AddHostedService<Runs<Backups>>().AddHostedService<Runs<Watch>>().AddHostedService<Runs<SignIns>>();
        services.AddSingleton<LogFile>().AddSingleton<ILoggerProvider>(s => s.GetRequiredService<LogFile>()).AddScoped<FullLog>();
        services.AddSingleton<History>().AddSingleton<IHandle<Happened>>(s => s.GetRequiredService<History>()).AddSingleton<IHandle<Updated>>(s => s.GetRequiredService<History>())
            .AddSingleton<IHandle<UpdateFailed>>(s => s.GetRequiredService<History>()).AddSingleton<IHandle<Started>>(s => s.GetRequiredService<History>());
        services.AddScoped<IHandle<PersonLeft>, Forget>().AddSingleton<IHandle<RequestMoved>, Answered>();
        services.AddScoped<IHealth, EmailHealth>().AddScoped<IHealth, NtfyHealth>().AddScoped<IHealth, BackupHealth>().AddScoped<IHealth, OwnHealth>();
    }

    public void Tables(ModelBuilder model)
    {
        model.Entity<NoteRow>(n => { n.HasIndex(x => new { x.PersonId, x.At }); n.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade); });
        model.Entity<Reaches>(r => { r.HasKey(x => x.PersonId); r.Property(x => x.Choices).AsJson(); r.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade); });
        model.Entity<KnownDevice>(d => { d.HasKey(x => new { x.PersonId, x.Device }); d.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade); });
        model.Entity<ToldKey>().HasKey(t => t.Key);
        model.Entity<Outgoing>(o => o.HasIndex(x => x.NextAt));
        model.Entity<Missed>(m => { m.HasKey(x => x.PersonId); m.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade); });
        model.Entity<Once>(o => { o.HasKey(x => x.Hash); o.HasIndex(x => x.Until); });
        model.Entity<Happening>(h => h.HasIndex(x => x.At));
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        Notes.Map(api.MapGroup("/notes"));
        News.Map(api.MapGroup("/notify/mine"));
        NtfySetup.Map(api.MapGroup("/notify").RunsMovo());
        EmailSetup.Map(api.MapGroup("/email").RunsMovo());
        HealthPage.Map(api.MapGroup("/health").RunsMovo());
        OnceLinks.Map(api.MapGroup("/once"));
        BackupPages.Map(api.MapGroup("/backup"));
        ServerPages.Map(api.MapGroup("/server"));
    }
}

/// <summary>Runs a loop that others can also reach, to nudge it. A test takes the loop itself and calls Once.</summary>
public sealed class Runs<T>(T loop) : IHostedService where T : Loop
{
    public Task StartAsync(CancellationToken cancel) => loop.StartAsync(cancel);
    public Task StopAsync(CancellationToken cancel) => loop.StopAsync(cancel);
}

/// <summary>Somebody left: what movo kept to tell them goes too. Their notes go with the person, by the foreign key, and here for whoever has already lost the row.</summary>
public sealed class Forget(Db db) : IHandle<PersonLeft>
{
    public async Task Handle(PersonLeft left, CancellationToken cancel)
    {
        await db.Set<NoteRow>().Where(x => x.PersonId == left.PersonId).ExecuteDeleteAsync(cancel);
        await db.Set<Reaches>().Where(x => x.PersonId == left.PersonId).ExecuteDeleteAsync(cancel);
        await db.Set<KnownDevice>().Where(x => x.PersonId == left.PersonId).ExecuteDeleteAsync(cancel);
        await db.Set<Outgoing>().Where(x => x.PersonId == left.PersonId).ExecuteDeleteAsync(cancel);
    }
}
