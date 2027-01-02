using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Movo.Contracts;

namespace Movo.Downloads;

public sealed class DownloadsModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        services.TryAddSingleton<AppDoor>();
        services.TryAddSingleton<DiskNames>();
        services.TryAddSingleton<Spots>();
        services.AddSingleton<Twins>();
        services.AddSingleton<IDisks>(s => s.GetRequiredService<DiskNames>());
        services.TryAddSingleton<ILengths, Lengths>();
        services.TryAddSingleton<ITracks, Tracks>();
        services.TryAddSingleton<Between>();
        services.AddHttpContextAccessor();
        services.AddSingleton<Apps>().AddSingleton<Turns>().AddSingleton<PlayerState>().AddSingleton<FileLoopNudge>().AddSingleton<Copies>();
        services.AddScoped<Where>().AddScoped<Finder>().AddScoped<Asked>().AddScoped<Filing>().AddScoped<Comparer>().AddScoped<Follows>().AddScoped<Doubts>().AddScoped<Runner>().AddScoped<Desk>().AddScoped<Screens>().AddScoped<Jellyfin>().AddScoped<Reach>().AddScoped<Storage>().AddScoped<MakeRoom>();
        services.AddScoped<IDownloads>(s => s.GetRequiredService<Desk>());
        services.AddScoped<IPlayer>(s => s.GetRequiredService<Jellyfin>());
        services.AddScoped<IHealth, Health>().AddScoped<IHandle<DataRestored>, Ears>().AddScoped<IHandle<PersonLeft>, Ears>().AddScoped<IHandle<LibraryChanged>, Ears>().AddScoped<IHandle<Reachable>, Ears>();
        services.AddHostedService<FollowLoop>().AddHostedService<FileLoop>().AddHostedService<PastLoop>().AddHostedService<CompareLoop>().AddHostedService<SweepLoop>().AddHostedService<PlayerLoop>();
    }

    public void Tables(ModelBuilder model)
    {
        model.Entity<Job>(j =>
        {
            j.ToTable("Downloads");
            j.HasIndex(x => x.Stage);
            // Whoever still works on a row from before a restored backup can't write into the row that took its place
            j.Property(x => x.Stage).IsConcurrencyToken();
            j.HasIndex(x => new { x.RequestId, x.Name });
            j.HasIndex(x => x.AppId);
            j.HasIndex(x => x.From);
            foreach (var column in new[] { nameof(Job.Real), nameof(Job.Part), nameof(Job.Alive) }) j.Ignore(column);
            j.Property(x => x.Title).AsJson();
            j.Property(x => x.Seasons).AsJson();
            j.Property(x => x.Episodes).AsJson();
            j.Property(x => x.Files).AsJson();
            j.Property(x => x.Tags).AsJson();
            j.Property(x => x.Doubt).AsJson();
            j.Property(x => x.Instead).AsJson();
            j.Property(x => x.Plan).AsJson();
            j.Property(x => x.Say).AsJson();
            j.Property(x => x.Back).AsJson();
            j.Property(x => x.Old).AsJson();
        });
        model.Entity<Filed>(f => { f.HasKey(x => x.Path); f.HasIndex(x => x.TitleId); f.HasIndex(x => x.JobId); f.Property(x => x.Episodes).AsJson(); f.Ignore(x => x.StillOurs); });
        model.Entity<Copied>(c => { c.HasKey(x => x.Path); c.HasIndex(x => x.JobId); });
        model.Entity<Correction>(c => { c.HasKey(x => x.TitleId); c.Property(x => x.Tags).AsJson(); });
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        var clients = api.MapGroup("/clients").RunsMovo();
        clients.MapGet("/", (Screens s, CancellationToken cancel) => s.Apps(cancel));
        clients.MapPost("/{kind}/look", async (string kind, Finder f) => new Addresses(await f.Look(Kind(kind))));
        clients.MapPost("/{kind}/try", (string kind, AppSignIn form, Finder f, HttpRequest request, CancellationToken cancel) => f.Try(Kind(kind), form, request.Host.Value, cancel));
        clients.MapPost("/{kind}/folder", (string kind, FolderTry form, Finder f, CancellationToken cancel) => f.Try(Kind(kind), form, cancel));
        clients.MapPost("/{kind}/test", async (string kind, Where where, Apps apps, FileLoopNudge nudge, Live live, CancellationToken cancel) =>
        {
            var saved = (await where.Apps(cancel)).Of(Kind(kind)) ?? throw Problem.Missing($"{Apps.NameOf(Kind(kind))} isn't connected.");
            var (was, now) = (apps.Silent(saved.Kind), await apps.Test(saved, cancel));
            if (now) nudge.Now();
            if (now != was is null) await live.Changed("clients", "health", "downloads");
            return apps.Silent(saved.Kind) is { } silent ? throw new Problem(silent.Why.Code, silent.Why.Code == "no-answer" ? $"{saved.Name} still doesn't answer." : silent.Why.Message) : Results.NoContent();
        });
        clients.MapPut("/{kind}", async (string kind, FolderTry form, Finder f, FileLoopNudge nudge, Live live, CancellationToken cancel) =>
        {
            await f.Save(Kind(kind), form, cancel);
            nudge.Now();
            await live.Changed("clients", "health", "downloads");
        });
        clients.MapDelete("/{kind}", async (string kind, Settings settings, Apps apps, Live live, CancellationToken cancel) =>
        {
            var saved = await settings.Get<SavedApps>(cancel);
            // The folders stay chosen, and the next qBittorrent is asked whether it sees them
            if (Kind(kind) is AppKind.QBittorrent && saved.Of(AppKind.QBittorrent) is { } gone)
            {
                var places = await settings.Get<Places>(cancel);
                (places.Finished, places.TheirUnfinished) = (gone.Ours, null);
                await settings.Save(places, cancel);
            }

            saved.All = [.. saved.All.Where(a => a.Kind != Kind(kind))];
            await settings.Save(saved, cancel);
            apps.Forget(Kind(kind));
            await live.Changed("clients", "health", "downloads");
        });

        var files = api.MapGroup("/files").RunsMovo();
        files.MapGet("/places", (Screens s, CancellationToken cancel) => s.Places(cancel));
        files.MapGet("/place", (string path, string? what, Where where, CancellationToken cancel) => where.Look(path, what, cancel));
        files.MapGet("/storage", (Storage s, CancellationToken cancel) => s.View(cancel));
        files.MapGet("/titles", (string? kind, string? sort, int? skip, int? take, Storage s, CancellationToken cancel) => s.Titles(Only(kind), sort, skip ?? 0, take ?? 60, cancel));
        files.MapGet("/room", (int? skip, int? take, MakeRoom room, CancellationToken cancel) => room.Look(cancel, skip ?? 0, take ?? 12));
        files.MapPost("/room", (RoomPress press, MakeRoom room, CancellationToken cancel) => room.Take(press.Titles, cancel));
        files.MapPatch("/places", async (PlacesChange change, Settings settings, FileLoopNudge nudge, Live live, CancellationToken cancel) =>
        {
            var p = await settings.Get<Places>(cancel);
            if (change.Temp == true && p.Unfinished is null) throw new Problem("folder", "Choose a folder for it first.");
            (p.Temp, p.SkipFull, p.After, p.Apart) = (change.Temp ?? p.Temp, change.SkipFull ?? p.SkipFull, change.After ?? p.After, change.Apart ?? p.Apart);
            await settings.Save(p, cancel);
            nudge.Now();
            await live.Changed("clients", "health");
        });
        files.MapPost("/places/try", async (PlaceTry form, Finder f, Live live, FileLoopNudge nudge, CancellationToken cancel) =>
        {
            var trial = await f.Change(form, cancel);
            if (trial.Problem is null) { nudge.Now(); await live.Changed("clients", "health"); }
            return trial;
        });
        files.MapPost("/places/usenet", async (PlaceTry form, Finder f, Live live, CancellationToken cancel) =>
        {
            var trial = await f.Usenet(form, cancel);
            await live.Changed("clients");
            return trial;
        });

        var tags = api.MapGroup("/tags").RunsMovo();
        tags.MapGet("/", (Screens s, CancellationToken cancel) => s.TagsPage(cancel));
        tags.MapGet("/fits", (string kind, string tag, string? but, Screens s, CancellationToken cancel) => s.Fits(kind.Equals("series", StringComparison.OrdinalIgnoreCase) ? TitleKind.Series : TitleKind.Movie, tag, but, cancel));
        tags.MapPatch("/", async (TagsChange change, Settings settings, Live live, CancellationToken cancel) =>
        {
            var r = await settings.Get<TagRules>(cancel);
            (r.UpperWins, r.Ask, r.Order) = (change.UpperWins ?? r.UpperWins, change.Ask ?? r.Ask, change.Order is null ? r.Order : [.. change.Order]);
            await settings.Save(r, cancel);
            await live.Changed("clients", "checks", "library");
        });
        tags.MapGet("/{folderId}/strays", (string folderId, Screens s, CancellationToken cancel) => s.Strays(folderId, cancel));
        tags.MapPost("/{folderId}/move", async (string folderId, Desk d, CancellationToken cancel) =>
        {
            var (ids, stayed) = await d.MoveStrays(folderId, cancel, undo: true);
            return await d.Settle(ids, cancel) is var said && stayed is null ? said : said with { Stayed = stayed };
        });

        var downloads = api.MapGroup("/downloads").RunsMovo();
        downloads.MapGet("/", (Screens s, CancellationToken cancel) => s.Downloads(cancel));
        downloads.MapPost("/{id}/pause", async (string id, Desk d, Runner r, CancellationToken cancel) => { await d.Pause(id, cancel); await r.Moved(id, cancel); });
        downloads.MapPost("/{id}/resume", async (string id, Desk d, Runner r, CancellationToken cancel) => { await d.Resume(id, cancel); await r.Moved(id, cancel); });
        downloads.MapPost("/{id}/retry", (string id, Desk d, CancellationToken cancel) => d.Retry(id, cancel));
        downloads.MapPost("/{id}/direct", (string id, Desk d, CancellationToken cancel) => d.Direct(id, cancel));
        downloads.MapPost("/{id}/remove", (string id, RemoveDownload how, Desk d, CancellationToken cancel) => d.Drop(id, how.LookAgain, cancel));
        downloads.MapPost("/{id}/fix/preview", (string id, FixChange change, Screens s, CancellationToken cancel) => s.Fix(id, change, cancel));
        downloads.MapPost("/{id}/fix", async (string id, FixChange change, Desk d, CancellationToken cancel) => await d.Settle(await d.Fix(id, change, cancel, undo: true) is { } job ? [job] : [], cancel));
        downloads.MapPost("/undo", async (UndoPress what, Runner r, FileLoopNudge nudge, CancellationToken cancel) =>
        {
            foreach (var id in what.Ids.Take(500)) await r.Undo(id, cancel);
            nudge.Now();
        });

        var checks = api.MapGroup("/checks").RunsMovo();
        checks.MapGet("/", (int? take, string? first, string[]? without, Screens s, CancellationToken cancel) => s.Checks(cancel, take, first, [.. (without ?? []).Where(i => i.Length <= 40).TakeLast(400)]));
        checks.MapGet("/count", async (Db db, CancellationToken cancel) => new CheckCount(await db.Set<Job>().CountAsync(j => j.Stage == Stage.Checking, cancel)));
        checks.MapPatch("/{id}", (string id, CheckChange change, Desk d, CancellationToken cancel) => d.Change(id, change, cancel));
        checks.MapPost("/{id}/yes", async (string id, CheckAnswer answer, Desk d, Caller by, CancellationToken cancel) => { await d.Yes(id, answer.Always, by, cancel, undo: true, answer.Change); return await d.Settle([id], cancel); });
        checks.MapPost("/{id}/no", (string id, Desk d, CancellationToken cancel) => d.No(id, cancel));
        checks.MapPost("/{id}/leave", async (string id, Desk d, CancellationToken cancel) => { await d.Leave(id, cancel); return await d.Settle([id], cancel); });

        var player = api.MapGroup("/player").RunsMovo();
        player.MapGet("/", (Jellyfin j, CancellationToken cancel) => j.View(cancel));
        player.MapPost("/look", async (AppDoor door) => new Addresses(await Finder.Look("jellyfin", [8096], Plays(door))));
        player.MapPost("/try", (PlayerSignIn form, Jellyfin j, AppDoor door, HttpRequest request, CancellationToken cancel) => j.Connect(form, request.Host.Value, Plays(door), cancel));
        player.MapPut("/", async (PlayerSave form, Jellyfin j, Live live, CancellationToken cancel) => { await j.Keep(form, cancel); await live.Changed("player", "health"); });
        player.MapPost("/quick", (PlayerSignIn form, Jellyfin j, CancellationToken cancel) => j.Quick(form.Address, cancel));
        player.MapPost("/quick/{ticket}", async (string ticket, Jellyfin j, CancellationToken cancel) => await j.QuickDone(ticket, cancel) is { } trial ? Results.Ok(trial) : Results.NoContent());
        player.MapPatch("/", async (PlayerChange change, Jellyfin j, Live live, CancellationToken cancel) => { await j.Change(change, cancel); await live.Changed("player"); });
        player.MapDelete("/", async (Jellyfin j, Live live, CancellationToken cancel) => { await j.Disconnect(cancel); await live.Changed("player", "health"); });
    }

    static AppKind Kind(string said) => Enum.TryParse<AppKind>(said, ignoreCase: true, out var kind) && Enum.IsDefined(kind) ? kind : throw Problem.Missing("movo doesn't know this download app.");

    static Func<string, Task<bool>> Plays(AppDoor door) => at => Knock.At(door.Player(), at, HttpMethod.Get, "System/Info/Public", (status, said) => status is 200 && said.Contains("\"Version\""));

    /// <summary>"movie", "series", or both when nobody says, as in the library.</summary>
    static TitleKind? Only(string? kind) => kind switch { null or "" => null, "movie" => TitleKind.Movie, "series" => TitleKind.Series, _ => throw new Problem("filter", "movo only knows movies and series.") };
}

/// <summary>What the other parts say, and what it means for downloads.</summary>
sealed class Ears(Db db, Settings settings, Apps apps, Turns turns, PlayerState player, Runner runner, FileLoopNudge nudge, ILibrary library, Live live, TimeProvider clock) : IHandle<DataRestored>, IHandle<PersonLeft>, IHandle<LibraryChanged>, IHandle<Reachable>
{
    /// <summary>A file that is gone isn't movo's any more, so nothing with the same name is ever taken for it. A disk that is away says nothing about its files.</summary>
    public async Task Handle(LibraryChanged happened, CancellationToken cancel)
    {
        var folders = (await library.Folders(cancel)).Where(f => Directory.Exists(f.Path)).ToArray();
        var rows = await db.Set<Filed>().Where(f => happened.TitleIds.Contains(f.TitleId)).ToListAsync(cancel);
        bool Gone(string path) => !Path.Exists(path) && folders.Any(f => Disk.Inside(path, f.Path));
        db.RemoveRange(rows.Where(r => Gone(r.Path)));
        db.RemoveRange((await db.Set<Copied>().Where(c => happened.TitleIds.Contains(c.TitleId)).ToListAsync(cancel)).Where(c => Gone(c.Path)));
        await db.SaveChangesAsync(cancel);

        // What came along with another download, and somebody got it another way since. There is nothing left to ask
        foreach (var job in (await db.Set<Job>().AsNoTracking().Where(j => j.From != null && j.Stage == Stage.Checking).ToListAsync(cancel)).Where(j => happened.TitleIds.Contains(j.Real.Id)))
        {
            var have = (await library.Of(job.Real.Id, cancel))?.Files.SelectMany(f => f.Episodes).ToHashSet() ?? [];
            if (!job.Files.SelectMany(f => f.Episodes).All(have.Contains)) continue;
            await db.Set<Job>().Where(j => j.Id == job.Id && j.Stage == Stage.Checking).ExecuteUpdateAsync(s => s.SetProperty(j => j.Stage, Stage.Removed), cancel);
            await live.Changed("checks", "downloads");
        }
    }

    /// <summary>A finished film can wait for a library folder, or for the disk it is on.</summary>
    public Task Handle(Reachable happened, CancellationToken cancel)
    {
        if (happened.Kind is ReachableKind.Folder) nudge.Now();
        return Task.CompletedTask;
    }

    public async Task Handle(DataRestored happened, CancellationToken cancel)
    {
        turns.StopAll();
        apps.ForgetAll();
        player.Forget();
        await settings.Save(new Rewound { At = clock.GetUtcNow() }, cancel);
        await runner.CatchUp(cancel);
        nudge.Now();
    }

    // That somebody looked still counts, and nobody has to know who
    public Task Handle(PersonLeft happened, CancellationToken cancel) => db.Set<Job>().Where(j => j.CheckedBy == happened.PersonId).ExecuteUpdateAsync(s => s.SetProperty(j => j.CheckedBy, "somebody"), cancel);
}
