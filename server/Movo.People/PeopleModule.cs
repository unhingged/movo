using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.People;

public sealed class PeopleModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        services.AddSingleton<Tries>().AddSingleton<Window>().AddSingleton<FirstOwner>().AddSingleton<Passwords>().AddSingleton<Post>();
        services.AddSingleton<SignedOut>().AddHostedService<Tidy>().AddScoped<Resets>();
        services.AddScoped<Links>().AddScoped<Door>().AddScoped<NewPassword>().AddScoped<Household>().AddScoped<IPeople, Household>().AddScoped<INewServer, NewServer>();
    }

    public void Tables(ModelBuilder model)
    {
        model.Entity<Invite>(i => { i.HasIndex(x => x.SecretHash).IsUnique(); i.Property(x => x.Limit).AsJson(); });
        model.Entity<PasswordReset>(r => { r.HasIndex(x => x.SecretHash).IsUnique(); r.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade); });
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        Setup.Map(api.MapGroup("/setup"));
        SigningIn.Map(api.MapGroup("/session"));
        Account.Map(api.MapGroup("/account"));
        PeoplePages.Map(api.MapGroup("/people").RunsMovo());
        Invites.Map(api.MapGroup("/invites"));
        NewPassword.Map(api.MapGroup("/password"));
    }
}

/// <summary>A link that makes an account.</summary>
public sealed class Invite
{
    public required string Id { get; init; }
    public required string SecretHash { get; init; }
    /// <summary>The secret itself, locked, so the link can be shown again while it works. Gone as soon as it doesn't.</summary>
    public string? Locked { get; set; }
    public required string ById { get; init; }
    public Role Role { get; init; }
    public Limit? Limit { get; init; }
    public bool SkipsApproval { get; init; }
    public int Times { get; init; }
    public int Used { get; set; }
    public DateTimeOffset MadeAt { get; init; }
    public DateTimeOffset EndsAt { get; init; }
    public string? SentTo { get; set; }
    public bool Withdrawn { get; set; }

    public string Code => Id[..6].ToUpperInvariant();

    public InviteState State(DateTimeOffset now) => Withdrawn ? InviteState.Gone : Used >= Times ? InviteState.Used : EndsAt <= now ? InviteState.Ended : InviteState.Open;
}

/// <summary>Once an hour, what is over goes.</summary>
public sealed class Tidy(IServiceScopeFactory scopes, ILogger<Tidy> log) : Loop(scopes, log)
{
    bool said;

    protected override TimeSpan Every => TimeSpan.FromHours(1);

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        var (db, now) = (services.GetRequiredService<Db>(), services.GetRequiredService<TimeProvider>().GetUtcNow());
        await db.Set<Invite>().Where(i => i.Locked != null && i.EndsAt <= now).ExecuteUpdateAsync(i => i.SetProperty(x => x.Locked, (string?)null), cancel);
        await db.Set<Invite>().Where(i => i.EndsAt < now.AddDays(-90)).ExecuteDeleteAsync(cancel);
        await db.Set<PasswordReset>().Where(r => r.EndsAt < now.AddDays(-7)).ExecuteDeleteAsync(cancel);

        // A proxy on this computer that says nothing about itself looks like somebody who sits at it, and movo can't tell the two apart
        if (said || services.GetRequiredService<IConfiguration>()["listen"] != "any" || await db.People.AnyAsync(cancel)) return;
        said = true;
        services.GetRequiredService<Window>().Say("movo is new, and other devices can reach it. Finish the setup before you open movo to the internet. Until movo has an owner, whoever gets here first could become it.");
    }
}
