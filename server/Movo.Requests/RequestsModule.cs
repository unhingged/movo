using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Requests;

public sealed class RequestsModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        services.AddSingleton<Book>().AddSingleton<Eyes>().AddSingleton<Engine>().AddSingleton<RequestHealth>().AddSingleton<IHealth>(s => s.GetRequiredService<RequestHealth>());
        services.AddScoped<Looker>().AddScoped<Desk>().AddScoped<Pages>().AddScoped<Work>().AddScoped<Follows>().AddSingleton<IRequests, OpenRequests>();
        services.AddHostedService<Run>();
        services.AddScoped<Ears>();
        Hears<DownloadMoved>(services);
        Hears<DownloadFinished>(services);
        Hears<DownloadStuck>(services);
        Hears<DownloadFreed>(services);
        Hears<Reachable>(services);
        Hears<TasteChanged>(services);
        Hears<DownloadFailed>(services);
        Hears<CheckNeeded>(services);
        Hears<DownloadLanded>(services);
        Hears<LibraryChanged>(services);
        Hears<PersonLeft>(services);
        Hears<DataRestored>(services);
        Hears<OldFilmSettled>(services);
    }

    static void Hears<T>(IServiceCollection services) => services.AddScoped(s => (IHandle<T>)(object)s.GetRequiredService<Ears>());

    public void Tables(ModelBuilder model)
    {
        model.Entity<Request>(r =>
        {
            r.ToTable("Requests");
            r.HasIndex(x => x.OpenFor).IsUnique();
            r.HasIndex(x => x.DueAt);
            r.HasIndex(x => new { x.State, x.AskedAt });
            r.HasIndex(x => new { x.State, x.DoneAt });
            r.HasIndex(x => x.TitleId);
            r.Property(x => x.Wish).AsJson();
            r.Property(x => x.Was).AsJson();
            r.Property(x => x.Pieces).AsJson();
            r.Property(x => x.More).AsJson();
            r.Property(x => x.Stuck).AsJson();
            r.Property(x => x.Before).AsJson();
            r.HasMany(x => x.Askers).WithOne().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Cascade);
            r.HasMany(x => x.Fetches).WithOne().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Cascade);
            r.HasMany(x => x.Steps).WithOne().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Cascade);
            r.HasMany(x => x.Questions).WithOne().HasForeignKey(x => x.RequestId).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<Asker>(a => { a.ToTable("RequestAskers"); a.HasKey(x => new { x.RequestId, x.PersonId }); a.HasIndex(x => x.PersonId); });
        model.Entity<Fetch>(f =>
        {
            f.ToTable("RequestFetches");
            f.HasIndex(x => x.DownloadId);
            f.Property(x => x.Offer).AsJson();
            f.Property(x => x.Brings).AsJson();
            f.Property(x => x.Stuck).AsJson();
            f.Property(x => x.Old).AsJson();
            f.Ignore(x => x.Name).Ignore(x => x.Key);
        });
        model.Entity<Step>(s => { s.ToTable("RequestSteps"); s.HasIndex(x => x.RequestId); });
        model.Entity<Question>().ToTable("RequestQuestions");
        model.Entity<Telling>(t => { t.ToTable("RequestTellings"); t.HasIndex(x => x.After); t.Property(x => x.Note).AsJson(); t.Property(x => x.Grown).AsJson(); });
        model.Entity<Look>(l => { l.ToTable("RequestLooks"); l.HasKey(x => x.TitleId); l.Property(x => x.Scopes).AsJson(); l.Property(x => x.Offers).AsJson(); });
        model.Entity<Refusal>(r => { r.ToTable("RequestRefusals"); r.HasKey(x => new { x.TitleId, x.Key }); });
        model.Entity<Follow>(f => { f.ToTable("RequestFollows"); f.HasKey(x => x.TitleId); f.Property(x => x.Tell).AsJson(); });
        model.Entity<Wrong>(w => { w.ToTable("RequestWrongs"); w.HasIndex(x => x.TitleId); });
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        api.MapGet("/overview", (Caller who, Pages p, CancellationToken c) => p.Overview(who, c)).RunsMovo();
        api.MapGet("/overview/needs", (Pages p, CancellationToken c) => p.Needs(c)).RunsMovo();

        var r = api.MapGroup("/requests");
        r.MapGet("", (Caller who, Pages p, [FromQuery(Name = "who")] string? person, bool? mine, int? take, CancellationToken c) => p.Lists(who, mine == true ? who.Id : person, take ?? 50, c));
        r.MapGet("/progress", (Caller who, Pages p, CancellationToken c) => p.Progress(who, c));
        r.MapGet("/counts", (Caller who, Pages p, CancellationToken c) => p.Counts(who, c)).RunsMovo();
        r.MapPost("", (Caller who, AskFor ask, Desk d, CancellationToken c) => d.Ask(who, ask, c));

        r.MapGet("/person/{personId}", (Caller who, string personId, Pages p, CancellationToken c) => p.Newest(who, personId, c));
        r.MapGet("/title/{titleId}", (Caller who, string titleId, bool? look, Pages p, CancellationToken c) => p.Title(who, titleId, look == true, c));
        r.MapGet("/title/{titleId}/episodes/{season:int}", (string titleId, int season, Pages p, CancellationToken c) => p.Episodes(titleId, season, c));
        r.MapGet("/title/{titleId}/better", (Caller who, string titleId, int? season, string? kind, Desk d, CancellationToken c) => d.Better(who, titleId, season, Enum.TryParse<WrongKind>(kind, true, out var k) ? k : null, c)).RunsMovo();
        r.MapPost("/title/{titleId}/better", (Caller who, string titleId, SwapCopy swap, Desk d, CancellationToken c) => d.Swap(who, titleId, swap, c)).RunsMovo();
        r.MapGet("/title/{titleId}/follow", (Caller who, string titleId, Follows f, CancellationToken c) => f.View(who, titleId, c));
        r.MapPut("/title/{titleId}/follow", (Caller who, string titleId, FollowChange change, Follows f, CancellationToken c) => f.Change(who, titleId, change, c));

        r.MapGet("/{id}", (Caller who, string id, Pages p, CancellationToken c) => p.Page(who, id, c));
        r.MapPatch("/{id}", (Caller who, string id, RequestChange change, Desk d, CancellationToken c) => d.Change(who, id, change, c));
        r.MapPut("/{id}/note", (Caller who, string id, NoteRequest note, Desk d, CancellationToken c) => d.SaveNote(who, id, note.Text, c));
        r.MapPost("/{id}/cancel", (Caller who, string id, Desk d, CancellationToken c) => d.Cancel(who, id, c));
        r.MapPost("/{id}/undo", (Caller who, string id, Desk d, CancellationToken c) => d.TakeBack(who, id, c));
        r.MapPost("/{id}/answer", (Caller who, string id, AnswerRequest a, Desk d, CancellationToken c) => d.Answer(who, id, a.Yes, c));

        var run = r.MapGroup("/{id}").RunsMovo();
        run.MapPost("/approve", (Caller who, string id, Desk d, CancellationToken c) => d.Approve(who, id, c));
        run.MapPost("/decline", (Caller who, string id, DeclineRequest no, Desk d, CancellationToken c) => d.Decline(who, id, no.Reason, c));
        run.MapPost("/reset", (Caller who, string id, Desk d, CancellationToken c) => d.Reset(who, id, c));
        run.MapPost("/ask", (Caller who, string id, AskPerson q, Desk d, CancellationToken c) => d.AskBack(who, id, q.Kind, c));
        run.MapPost("/start", (Caller who, string id, Desk d, CancellationToken c) => d.StartNow(who, id, c));
        run.MapPost("/pause", (Caller who, string id, Desk d, CancellationToken c) => d.Pause(who, id, true, c));
        run.MapPost("/resume", (Caller who, string id, Desk d, CancellationToken c) => d.Pause(who, id, false, c));
        run.MapPost("/next", (Caller who, string id, Desk d, CancellationToken c) => d.NextBest(who, id, c));
        run.MapPost("/wait", (Caller who, string id, Desk d, CancellationToken c) => d.KeepWaiting(who, id, c));
        run.MapPost("/again", (Caller who, string id, Desk d, CancellationToken c) => d.TryAgain(who, id, c));
        run.MapPost("/test", (Caller who, string id, Desk d, CancellationToken c) => d.TestApp(who, id, c));
        run.MapPost("/look", (string id, Pages p, CancellationToken c) => p.LookAgain(id, c));
        run.MapPost("/take", (Caller who, string id, TakeRelease t, Desk d, CancellationToken c) => d.Take(who, id, t.OfferId, t.Anyway, c, t.Old));
        run.MapPost("/old", (Caller who, string id, OldChoice o, Desk d, CancellationToken c) => d.Old(who, id, o.Delete, c));
        run.MapPost("/link", (Caller who, string id, TakeLink l, Desk d, CancellationToken c) => d.Link(who, id, l.Link, l.Anyway, c));
        run.MapGet("/files", (Caller who, string id, Desk d, CancellationToken c) => d.Files(who, id, c));
        run.MapPost("/file", (Caller who, string id, TakeFile f, Desk d, CancellationToken c) => d.File(who, id, f.Path, c));

        var wrong = api.MapGroup("/wrong");
        wrong.MapGet("/{titleId}", (Caller who, string titleId, Pages p, CancellationToken c) => p.Wrong(who, titleId, c));
        wrong.MapPost("", (Caller who, ReportWrong w, Desk d, CancellationToken c) => d.Report(who, w, c));
        wrong.MapPost("/{titleId}/fine", (Caller who, string titleId, Desk d, CancellationToken c) => d.Fine(who, titleId, true, c)).RunsMovo();
        wrong.MapPost("/{titleId}/not-fine", (Caller who, string titleId, Desk d, CancellationToken c) => d.Fine(who, titleId, false, c)).RunsMovo();
    }
}

/// <summary>Runs the engine others can also reach. A test takes the engine itself and calls Once.</summary>
public sealed class Run(Engine engine) : IHostedService
{
    public Task StartAsync(CancellationToken cancel) => engine.StartAsync(cancel);
    public Task StopAsync(CancellationToken cancel) => engine.StopAsync(cancel);
}
