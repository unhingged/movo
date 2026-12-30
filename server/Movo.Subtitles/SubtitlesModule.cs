using System.Net;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Subtitles;

public sealed class SubtitlesModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        // The key and the sign-in go with every question, so where an answer points is looked at first and never followed by itself
        services.AddHttpClient(OpenSubtitles.Client, c => c.Timeout = TimeSpan.FromSeconds(30))
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseCookies = false, AutomaticDecompression = DecompressionMethods.All, PooledConnectionLifetime = TimeSpan.FromMinutes(10), ConnectTimeout = TimeSpan.FromSeconds(10) });
        services.AddSingleton<Between>().AddSingleton<Store>().AddSingleton<Others>().AddSingleton<TitleTurns>().AddSingleton<Looking>().AddSingleton<ISite, OpenSubtitles>().AddSingleton<Shelving>().AddSingleton<Survey>().AddSingleton<Views>().AddSingleton<News>().AddSingleton<Desk>();
        services.AddSingleton<Finder>().AddHostedService<FindLoop>().AddSingleton<ISubtitles, Tells>().AddSingleton<IHealth, Health>();
        services.AddSingleton<Ears>();
        Hears<DownloadLanded>(services);
        Hears<LibraryChanged>(services);
        Hears<PersonLeft>(services);
        Hears<DataRestored>(services);
    }

    static void Hears<T>(IServiceCollection services) => services.AddSingleton(s => (IHandle<T>)(object)s.GetRequiredService<Ears>());

    public void Tables(ModelBuilder model)
    {
        model.Entity<VideoRow>(v => { v.ToTable("SubtitleVideos"); v.HasKey(x => x.Path); v.HasIndex(x => x.TitleId); v.Property(x => x.Speaks).AsJson(); v.Property(x => x.Inside).AsJson(); v.Property(x => x.Beside).AsJson(); });
        model.Entity<PieceRow>(p => { p.ToTable("SubtitlePieces"); p.HasIndex(x => new { x.VideoPath, x.Language, x.Kind }).IsUnique(); p.HasIndex(x => x.TitleId); p.HasIndex(x => x.NextAt); p.Property(x => x.Held).AsJson(); });
        model.Entity<FileRow>(f => { f.ToTable("SubtitleFiles"); f.HasIndex(x => x.TitleId); f.HasIndex(x => x.Stage); });
        model.Entity<ChangeRow>(c => { c.ToTable("SubtitleChanges"); c.HasIndex(x => x.At); });
        model.Entity<RefusalRow>(r => { r.ToTable("SubtitleRefusals"); r.HasIndex(x => x.Place); });
        model.Entity<TakenRow>(t => { t.ToTable("SubtitleTaken"); t.HasKey(x => x.Offer); });
        model.Entity<TellRow>(t => { t.ToTable("SubtitleTells"); t.HasKey(x => new { x.PersonId, x.TitleId, x.Language }); });
        model.Entity<NewsRow>(n => { n.ToTable("SubtitleNews"); n.HasKey(x => new { x.PersonId, x.TitleId, x.Language }); });
        model.Entity<ReaderRow>(r => { r.ToTable("SubtitleReaders"); r.HasKey(x => x.PersonId); r.Property(x => x.Languages).AsJson(); });
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        var all = api.MapGroup("/subtitles");
        all.MapGet("", (Views views, Caller me, CancellationToken cancel) => views.Now(me, cancel));

        all.MapGet("/titles/{id}", (string id, Views views, Caller me, CancellationToken cancel) => views.Title(Title(id), me, cancel));
        all.MapGet("/titles/{id}/{lang}", (string id, string lang, int? season, int? episode, Views views, Caller me, CancellationToken cancel) => views.Detail(Title(id), lang, season, episode, me, cancel));

        // Not for somebody who only watches
        var asks = all.MapGroup("").AddEndpointFilter(async (c, next) => Caller.Of(c.HttpContext.User) is { Role: Role.Viewer } ? throw Problem.NotAllowed("Your account can look around and watch, but not change subtitles.") : await next(c));
        asks.MapPost("/titles/{id}/{lang}/look", (string id, string lang, SubtitleLook what, Desk desk, Caller me, CancellationToken cancel) => desk.Look(Title(id), lang, what, me, cancel));
        asks.MapPut("/titles/{id}/{lang}/tell", (string id, string lang, SubtitleTell say, Desk desk, Caller me, CancellationToken cancel) => desk.Tell(Title(id), lang, say.On, me, cancel));
        asks.MapPost("/titles/{id}/{lang}/wrong", (string id, string lang, SayWrong say, Desk desk, Caller me, CancellationToken cancel) => desk.Wrong(Title(id), lang, say, me, cancel));
        asks.MapGet("/titles/{id}/{lang}/timing", (string id, string lang, int? season, int? episode, Desk desk, Caller me, CancellationToken cancel) => desk.Timing(Title(id), lang, season, episode, me, cancel));
        asks.MapPut("/titles/{id}/{lang}/timing", (string id, string lang, SaveTiming to, Desk desk, Caller me, CancellationToken cancel) => desk.Move(Title(id), lang, to, me, cancel));
        asks.MapPost("/titles/{id}/{lang}/timing/still", (string id, string lang, int? season, int? episode, Desk desk, Caller me, CancellationToken cancel) => desk.Still(Title(id), lang, season, episode, me, cancel));

        all.MapGet("/titles/{id}/{lang}/offers", (string id, string lang, int? season, int? episode, Desk desk, CancellationToken cancel) => desk.Offers(Title(id), lang, season, episode, cancel)).RunsMovo();
        all.MapPost("/titles/{id}/{lang}/offers/{offer}", (string id, string lang, string offer, Desk desk, Caller me, CancellationToken cancel) => desk.Choose(Title(id), lang, offer, me, cancel)).RunsMovo();
        all.MapPost("/titles/{id}/{lang}/file", async (string id, string lang, int? season, int? episode, string? name, HttpContext c, Desk desk) => await desk.Read(Title(id), lang, season, episode, name, await Body(c), c.RequestAborted)).RunsMovo();
        all.MapPut("/titles/{id}/{lang}/file/{ticket}", (string id, string lang, string ticket, PutSubtitleFile where, Desk desk, Caller me, CancellationToken cancel) => desk.PutIn(Title(id), lang, ticket, where, me, cancel)).RunsMovo();
        all.MapDelete("/titles/{id}/{lang}", (string id, string lang, int? season, int? episode, Desk desk, Caller me, CancellationToken cancel) => desk.Remove(Title(id), lang, season, episode, me, cancel)).RunsMovo();

        all.MapGet("/mine", (Views views, Caller me, CancellationToken cancel) => views.Mine(me, cancel));
        all.MapPut("/mine", (SaveMySubtitles say, Desk desk, Caller me, CancellationToken cancel) => desk.Read(me, say, cancel));
        all.MapDelete("/mine", (Desk desk, Caller me, CancellationToken cancel) => desk.Read(me, null, cancel));

        all.MapGet("/settings", (Views views, CancellationToken cancel) => views.Settings(cancel)).RunsMovo();
        all.MapPut("/settings", (SaveSubtitleSettings say, Desk desk, CancellationToken cancel) => desk.Save(say, cancel)).RunsMovo();
        all.MapPost("/site/try", (SubtitleSignIn say, Desk desk, CancellationToken cancel) => desk.Try(say, cancel)).RunsMovo();
        all.MapPut("/site", (SubtitleStart say, Desk desk, CancellationToken cancel) => desk.Start(say, cancel)).RunsMovo();
        all.MapDelete("/site", (Desk desk, CancellationToken cancel) => desk.End(false, cancel)).RunsMovo();
        all.MapPost("/site/undo", (Desk desk, CancellationToken cancel) => desk.End(true, cancel)).RunsMovo();
        all.MapPost("/site/check", (Desk desk, CancellationToken cancel) => desk.Check(cancel)).RunsMovo();
        all.MapPost("/folders/check", (Desk desk, CancellationToken cancel) => desk.Folders(cancel)).RunsMovo();
        all.MapGet("/needs", (Views views, CancellationToken cancel) => views.Needs(cancel)).RunsMovo();
        all.MapGet("/history", (int? skip, int? take, Views views, CancellationToken cancel) => views.History(skip ?? 0, take ?? 50, cancel)).RunsMovo();
        all.MapPost("/history/{id}/undo", (string id, Desk desk, Caller me, CancellationToken cancel) => desk.Undo(id, false, me, cancel)).RunsMovo();
        all.MapPost("/history/{id}/again", (string id, Desk desk, Caller me, CancellationToken cancel) => desk.Undo(id, true, me, cancel)).RunsMovo();
    }

    static string Title(string id) => id is ['m' or 's', '-', .. var n] && n.Length is > 0 and < 11 && n.All(char.IsAsciiDigit) ? id : throw Problem.Missing("movo doesn't know this title.");

    /// <summary>At most as much as subtitles can have, whatever the browser says about it.</summary>
    static async Task<byte[]> Body(HttpContext c)
    {
        var large = new Problem("large", "This file is too large for subtitles.");
        if (c.Request.ContentLength > Text.Largest) throw large;
        if (c.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } size) size.MaxRequestBodySize = Text.Largest + 1;
        using var body = new MemoryStream();
        var part = new byte[81920];
        for (int n; (n = await c.Request.Body.ReadAsync(part, c.RequestAborted)) > 0;)
            if (body.Length + n > Text.Largest) throw large;
            else body.Write(part, 0, n);
        return body.ToArray();
    }
}

/// <summary>The finder is asked for by name, and this only starts it.</summary>
sealed class FindLoop(Finder finder) : IHostedService
{
    public Task StartAsync(CancellationToken cancel) => finder.StartAsync(cancel);
    public Task StopAsync(CancellationToken cancel) => finder.StopAsync(cancel);
}

/// <summary>It only takes note, and the finder does the work: whoever tells it isn't held up.</summary>
sealed class Ears(Survey survey, Finder finder, Desk desk, ISite site, IDbContextFactory<Db> dbs) : IHandle<DownloadLanded>, IHandle<LibraryChanged>, IHandle<PersonLeft>, IHandle<DataRestored>
{
    public Task Handle(DownloadLanded happened, CancellationToken cancel) => Look([happened.TitleId]);
    public Task Handle(LibraryChanged happened, CancellationToken cancel) => Look(happened.TitleIds);

    Task Look(IReadOnlyList<string> ids)
    {
        survey.Soon(ids);
        finder.Nudge();
        return Task.CompletedTask;
    }

    public async Task Handle(PersonLeft happened, CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var who = happened.PersonId;
        await db.Set<ReaderRow>().Where(r => r.PersonId == who).ExecuteDeleteAsync(cancel);
        await db.Set<TellRow>().Where(r => r.PersonId == who).ExecuteDeleteAsync(cancel);
        await db.Set<NewsRow>().Where(r => r.PersonId == who).ExecuteDeleteAsync(cancel);
        await db.Set<PieceRow>().Where(r => r.WrongBy == who).ExecuteUpdateAsync(u => u.SetProperty(r => r.WrongBy, (string?)null), cancel);
        survey.All();
    }

    public Task Handle(DataRestored happened, CancellationToken cancel)
    {
        site.Restart();
        desk.Forget();
        survey.Restart();
        finder.Nudge();
        return Task.CompletedTask;
    }
}

sealed class Health(ISite site, Views views, IDbContextFactory<Db> dbs, TimeProvider clock) : IHealth
{
    public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel = default)
    {
        const string page = "/settings/subtitles";
        if (await site.State(cancel) is not { Service: not SubtitleService.Off } s) return [];
        HealthLine Line(HealthLevel level, string title, string text, HealthAct? act = null) => new("subtitles", level, title, text, page, HealthGroup.Finding, "subtitles", act);
        var lines = new List<HealthLine>
        {
            s.Service switch
            {
                SubtitleService.Refused when s.KeyRefused => Line(HealthLevel.Broken, $"{site.Name} doesn't accept the key", site.Fixed ? "The key was given when movo was started, so it can only be changed there. movo finds no subtitles until then." : "movo finds no subtitles until it has another one.", site.Fixed ? null : new("Change the key", page)),
                SubtitleService.Refused => Line(HealthLevel.Broken, $"{site.Name} doesn't accept the sign-in", "The password was probably changed there. movo finds no subtitles until somebody signs in again.", new("Sign in again", page)),
                SubtitleService.Away => Line(HealthLevel.Attention, $"{site.Name} doesn't answer", "movo tries again every half hour, and nothing is lost.", new("Try now", Post: "/subtitles/site/check")),
                SubtitleService.UsedUp => Line(HealthLevel.Fine, site.Name, $"Today's {s.Most} are used up. movo goes on {When(s.GoesOnAt)}"),
                _ => Line(HealthLevel.Fine, site.Name, s is { Left: { } left, Most: { } most } ? $"Answers. {Math.Max(0, most - left)} of {most} subtitles used today" : "Answers"),
            },
        };
        await using var db = await dbs.CreateDbContextAsync(cancel);
        lines.AddRange((await views.Locked(db, cancel)).Select(f => new HealthLine($"subtitles-{Ids.Hash(f.Path)[..12]}", HealthLevel.Broken, "movo can't save subtitles", $"It may look in {f.Path}, but not write. {(f.Titles == 1 ? "1 title has" : $"{f.Titles} titles have")} subtitles waiting.", page, HealthGroup.Files, "folder", new("Check again", Post: "/subtitles/folders/check"))));
        return lines;
    }

    string When(DateTimeOffset? at)
    {
        if (at is not { } utc) return "later today";
        var (then, now) = (TimeZoneInfo.ConvertTime(utc, clock.LocalTimeZone), clock.GetLocalNow());
        return $"{(then.Date == now.Date ? "today" : "tomorrow")} at {then:HH:mm}";
    }

    public Task Check(CancellationToken cancel = default) => site.Check(cancel);
}
