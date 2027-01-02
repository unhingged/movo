using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>Watching in movo itself: what plays, where everybody is, and signing in on a TV. <c>Engine/</c> looks into the files and sends them.</summary>
public sealed class PlayModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        services.AddEngine(settings);
        services.AddSingleton<Limits>().AddSingleton<Chosen>().AddSingleton<Places>().AddSingleton<Watching>().AddSingleton<Pairing>().AddHostedService<WatchLoop>();
        services.AddSingleton<IHandle<PersonLeft>>(s => s.GetRequiredService<Watching>()).AddSingleton<IHandle<DataRestored>>(s => s.GetRequiredService<Watching>())
            .AddSingleton<IHandle<SubtitlesLooked>>(s => s.GetRequiredService<Watching>());
        services.AddSingleton<Drawing>().AddHostedService<Draws>().AddSingleton<IHandle<LibraryChanged>>(s => s.GetRequiredService<Drawing>());
        services.AddSingleton<Forget>().AddSingleton<IHandle<PersonLeft>>(s => s.GetRequiredService<Forget>()).AddSingleton<IHandle<DataRestored>>(s => s.GetRequiredService<Forget>());
    }

    public void Tables(ModelBuilder model)
    {
        model.EngineTables();
        model.Entity<PlaceRow>(p =>
        {
            p.ToTable("PlayPlaces");
            p.HasKey(x => new { x.PersonId, x.TitleId, x.Season, x.Episode });
            p.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<ChoiceRow>(c =>
        {
            c.ToTable("PlayChoices");
            c.HasKey(x => new { x.PersonId, x.TitleId });
            c.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<EvenRow>(e =>
        {
            e.ToTable("PlayEvens");
            e.HasKey(x => x.SessionId);
            e.HasOne<Session>().WithMany().HasForeignKey(x => x.SessionId).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<TakenOutRow>(t =>
        {
            t.ToTable("PlayTakenOut");
            t.HasKey(x => new { x.PersonId, x.TitleId });
            t.HasOne<Person>().WithMany().HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade);
        });
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        var play = api.MapGroup("/play");
        play.MapPost("", (PlayAsk ask, Watching watching, Caller me, CancellationToken cancel) => watching.Start(ask, me, cancel));
        play.MapGet("/{id}", (string id, Watching watching, Caller me, CancellationToken cancel) => watching.Again(id, me, cancel));
        play.MapPut("/{id}", (string id, PlayChange change, Watching watching, Caller me, CancellationToken cancel) => watching.Change(id, change, me, cancel));
        play.MapPut("/{id}/place", async (string id, PlayPlace place, Watching watching, Caller me, CancellationToken cancel) => { await watching.Place(id, place, me, cancel); return Results.NoContent(); });
        play.MapDelete("/{id}", async (string id, double? at, Watching watching, Caller me, CancellationToken cancel) => { await watching.Stop(id, at, me, cancel); return Results.NoContent(); });

        play.MapGet("/carry-on", (Places places, Caller me, CancellationToken cancel) => places.CarryOn(me.Id, cancel));
        play.MapDelete("/carry-on/{titleId}", async (string titleId, Places places, Caller me, CancellationToken cancel) => { await places.TakeOut(titleId, me.Id, cancel); return Results.NoContent(); });
        play.MapPost("/carry-on/{titleId}/undo", async (string titleId, Places places, Caller me, CancellationToken cancel) => { await places.PutBack(titleId, me.Id, cancel); return Results.NoContent(); });
        play.MapGet("/unseen", async (int? take, string? order, Places places, Glimpses glimpses, Caller me, CancellationToken cancel) =>
        {
            var all = await places.Unseen(take ?? 20, order == "best", me, cancel);
            // A TV shows six of the best thirty as large cards, others every day, and each of them plays its piece. Up to six more stand at the top of Home already, and then others move up
            if (order == "best") glimpses.Follow(all.Where(t => t.Rating > 0).Take(36).Select(t => t.Id));
            return all;
        });
        play.MapGet("/seen", (Places places, Caller me, CancellationToken cancel) => places.Marks(me.Id, cancel));
        play.MapGet("/titles/{titleId}", (string titleId, Places places, Caller me, CancellationToken cancel) => places.Title(titleId, me.Id, cancel));
        play.MapPut("/titles/{titleId}/place", async (string titleId, PlayLate late, Places places, Caller me, CancellationToken cancel) => { await places.Late(titleId, late, me, cancel); return Results.NoContent(); });
        play.MapPut("/titles/{titleId}/watched", async (string titleId, WatchedForm form, Places places, Caller me, CancellationToken cancel) =>
        {
            await places.Mark(titleId, form, me.Id, cancel);
            return await places.Title(titleId, me.Id, cancel);
        });
        play.MapGet("/light/{titleId}", async (string titleId, Glow glow, HttpContext c) =>
        {
            var light = await glow.Of(titleId, c.RequestAborted) ?? throw Problem.Missing("movo has no cover of this title whose colours it can read.");
            c.Response.Headers.CacheControl = "private, max-age=86400";
            return Results.Ok(light);
        });
        play.MapGet("/busy", (Watching watching) => watching.Busy).RunsMovo();
        play.MapGet("/settings", async (Chosen chosen, CancellationToken cancel) => new PlaySettings(await chosen.AtOnce(cancel))).RunsMovo();
        play.MapPut("/settings", async (PlaySettings form, Chosen chosen, Live live, CancellationToken cancel) =>
        {
            await chosen.Save(form.AtOnce, cancel);
            await live.Changed("play/settings");
            return form;
        }).RunsMovo();
        api.ServiceProvider.GetRequiredService<IEngine>().Endpoints(play);

        // Among the pictures, because it is one that moves, and it isn't watching: nobody's place or list changes
        api.MapGet("/art/glimpse/{titleId}", async (string titleId, Glimpses glimpses, ILibrary library, HttpContext c) =>
        {
            // A title can leave the library a while before its piece is cleared away
            if (!glimpses.Has(titleId) || await library.Of(titleId, c.RequestAborted) is not { Files.Count: > 0 } || glimpses.Take(titleId) is not var (file, mark)) return Results.NotFound();
            c.Response.Headers.CacheControl = "private, max-age=86400, stale-while-revalidate=604800";
            return Results.File(file, "video/mp4", entityTag: new Microsoft.Net.Http.Headers.EntityTagHeaderValue($"\"{mark}\""), enableRangeProcessing: true);
        });

        var pair = api.MapGroup("/pair");
        pair.MapPost("", (PairForm form, HttpContext c, Pairing pairing) => pairing.Begin(form, c)).AllowAnonymous();
        pair.MapGet("/{ticket}", (string ticket, Pairing pairing, Db db, Sessions sessions, Live live, CancellationToken cancel) => pairing.Look(ticket, db, sessions, live, cancel)).AllowAnonymous();
        pair.MapGet("/code/{code}", (string code, HttpContext c, Pairing pairing, Caller me) => pairing.Ask(code, me, c));
        pair.MapPost("/code/{code}", (string code, HttpContext c, Pairing pairing, Caller me) => { pairing.Yes(code, me, c); return Results.NoContent(); });
    }
}

/// <summary>The one that draws is asked for by name, and this only starts it.</summary>
sealed class Draws(Drawing drawing) : IHostedService
{
    public Task StartAsync(CancellationToken cancel) => drawing.StartAsync(cancel);
    public Task StopAsync(CancellationToken cancel) => drawing.StopAsync(cancel);
}

/// <summary>A code somebody said yes to is worth nothing once they are gone.</summary>
sealed class Forget(Pairing pairing, Chosen chosen) : IHandle<PersonLeft>, IHandle<DataRestored>
{
    public Task Handle(PersonLeft happened, CancellationToken cancel)
    {
        pairing.Forget(happened.PersonId);
        return Task.CompletedTask;
    }

    public Task Handle(DataRestored happened, CancellationToken cancel)
    {
        pairing.Forget();
        chosen.Forget();
        return Task.CompletedTask;
    }
}
