using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Indexers;

public sealed class IndexersModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        Lines.Clients(services, settings);
        services.AddSingleton<Lines>().AddSingleton<Lists>().AddSingleton<Quality>().AddSingleton<Refusals>().AddSingleton<Book>().AddSingleton<Releases>();
        services.AddSingleton<IReleases>(s => s.GetRequiredService<Releases>());
        // It holds nCore's session, so there is one. Only something on this computer may stand in for it
        services.AddSingleton(s =>
        {
            var fake = settings["Outside:NCore"] is { } at && new Uri(at) is { IsLoopback: true } here ? here : null;
            return new NCore(pause: fake is null ? null : TimeSpan.Zero, site: fake, kept: s.GetRequiredService<DataFolder>().In(NCore.Kept), clock: s.GetRequiredService<TimeProvider>());
        });
        services.AddScoped<IHealth, IndexersHealth>().AddScoped<Copies>();
        services.AddHostedService<Rounds>();
        services.AddScoped<IHandle<DataRestored>, Forget>();
    }

    sealed class Forget(Quality quality, Book book) : IHandle<DataRestored>
    {
        public Task Handle(DataRestored happened, CancellationToken cancel)
        {
            quality.Forget();
            return book.Forget(cancel);
        }
    }

    public void Tables(ModelBuilder model)
    {
        model.Entity<Indexer>(i =>
        {
            i.Property(x => x.Proxy).AsJson();
            i.Property(x => x.Own).AsJson();
            i.Property(x => x.Skipped).AsJson();
            i.Property(x => x.Caps).AsJson();
        });
        model.Entity<IndexerCount>().HasKey(c => new { c.IndexerId, c.Day });
        model.Entity<KeptOffer>(o => { o.HasIndex(x => x.At); o.Property(x => x.Offer).AsJson(); o.Property(x => x.Rule).AsJson(); });
        model.Entity<FeedItem>(f => { f.HasIndex(x => x.IndexerId); f.Property(x => x.Hit).AsJson(); });
    }

    sealed record Moment(DateTimeOffset? At);

    /// <summary>A test, as one answer or line by line while it runs.</summary>
    static async Task Tell(HttpContext http, Func<Steps, CancellationToken, Task<TestResult>> run)
    {
        var cancel = http.RequestAborted;
        if (!http.Request.Headers.Accept.ToString().Contains("application/x-ndjson")) { await http.Response.WriteAsJsonAsync(await run(new(), cancel), Json.Options, cancel); return; }
        async Task Line(TestResult result)
        {
            if (!http.Response.HasStarted) http.Response.ContentType = "application/x-ndjson; charset=utf-8";
            await http.Response.WriteAsync(System.Text.Json.JsonSerializer.Serialize(result, Json.Options) + "\n", cancel);
            await http.Response.Body.FlushAsync(cancel);
        }

        await Line(await run(new(steps => Line(new(steps, null, null, false))), cancel));
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        api.MapGet("/sites", (Book book) => book.Known()).RunsMovo();
        api.MapPost("/sites/refresh", async (Book book, CancellationToken cancel) => new ListRefreshed(await book.Refresh(cancel))).RunsMovo();
        // The document about site files, as it is in the source
        api.MapGet("/sites/how", () => typeof(IndexersModule).Assembly.GetManifestResourceStream("site-files.md") is { } text ? Results.Stream(text, "text/plain; charset=utf-8") : throw Problem.Missing("This copy of movo came without the document.")).RunsMovo();
        api.MapPost("/sites/look", (Book book, SiteLook at, CancellationToken cancel) => book.Look(at, cancel)).RunsMovo();
        api.MapPost("/sites/read", (SiteFile file) =>
        {
            try { return new SiteFileRead(Book.View(SiteText.Read(file.Text ?? "")), null); }
            catch (Problem e) { return new(null, e.Message); }
        }).RunsMovo();

        var all = api.MapGroup("/indexers").RunsMovo();
        all.MapGet("", (Book book, CancellationToken cancel) => book.All(cancel));
        all.MapPost("", (HttpContext http, Book book, IndexerDraft draft) => Tell(http, (steps, cancel) => book.Add(draft, steps, cancel)));
        all.MapGet("/{id}", async (Book book, Copies copies, string id, CancellationToken cancel) => await book.Page(id, cancel) is { Indexer.Site.Id: "ncore" } page ? page with { Copy = await copies.Last(cancel) } : await book.Page(id, cancel));
        all.MapPatch("/{id}", (Book book, string id, IndexerChange change, CancellationToken cancel) => book.Change(id, change, cancel));
        all.MapDelete("/{id}", (Book book, string id, CancellationToken cancel) => book.Remove(id, cancel));
        all.MapPost("/{id}/test", (HttpContext http, Book book, string id, IndexerDraft draft) => Tell(http, (steps, cancel) => book.Again(id, draft, steps, cancel)));
        all.MapPost("/{id}/repair", (HttpContext http, Book book, string id) => Tell(http, (steps, cancel) => book.Repair(id, steps, cancel)));
        all.MapPost("/{id}/proxy", (HttpContext http, Book book, string id, ProxyDraft draft) => Tell(http, (steps, cancel) => book.Proxy(id, draft, steps, cancel)));
        // Tests it with what is saved. The button on the health page needs nothing typed
        all.MapPost("/{id}/again", (Book book, string id, CancellationToken cancel) => book.Again(id, new(null, null, null, null, null, null, null, null, null, false), new(), cancel));
        all.MapPost("/{id}/copy", (Copies copies, string id, CancellationToken cancel) => copies.Make(id, cancel));
        all.MapGet("/{id}/copy", (Copies copies, string id, CancellationToken cancel) => copies.Open(id, cancel));

        api.MapGet("/quality", (Quality quality) => quality.View());
        api.MapPut("/quality", async (Quality quality, Live live, Bus bus, QualityChange change, CancellationToken cancel) => { await quality.Change(change, cancel); await live.Changed("quality"); await bus.Say(new TasteChanged(), cancel); return quality.View(); }).RunsMovo();
        api.MapPost("/quality/own", async (Quality quality, Live live, QualityDraft draft, CancellationToken cancel) => { var made = await quality.Keep(null, draft, cancel); await live.Changed("quality"); return made; }).RunsMovo();
        api.MapPut("/quality/own/{id}", async (Quality quality, Live live, Bus bus, string id, QualityDraft draft, CancellationToken cancel) => { var made = await quality.Keep(id, draft, cancel); await live.Changed("quality"); await bus.Say(new TasteChanged(), cancel); return made; }).RunsMovo();
        api.MapDelete("/quality/own/{id}", async (Quality quality, ILibrary library, Live live, string id, CancellationToken cancel) =>
        {
            if ((await library.Folders(cancel)).FirstOrDefault(f => f.QualityId == id && LibraryFolder.Sure(f.Tag)) is { } folder) throw new Problem("in-use", $"{folder.Path} uses it. Choose another one there first.");
            await quality.Remove(id, cancel);
            await live.Changed("quality");
        }).RunsMovo();
        api.MapGet("/quality/example", (Quality quality, string? id, string? kind, string? title) => quality.Example(id, kind == "series" ? TitleKind.Series : TitleKind.Movie, title)).RunsMovo();

        api.MapPost("/search/try", async (Releases releases, Quality quality, ICatalogue catalogue, TrySearch what, CancellationToken cancel) =>
        {
            var title = Archive.Free.FirstOrDefault(t => t.Id == what.TitleId) ?? await catalogue.Title(what.TitleId, cancel);
            var wanted = new Wanted(title, what.Season is { } s && title.Kind is TitleKind.Series ? [s] : [], [], what.QualityId, []);
            IReadOnlyList<int> seasons = [.. title.Seasons.Select(x => x.Number).Where(n => n > 0)];
            var chosen = quality.Of(what.QualityId, title.Kind);
            if (what.Offers is { } found) return new TryResult(title.Name, seasons, chosen.Id, Nearest(releases.Judge(found, wanted)), [], []);
            var round = await releases.Round(wanted, what.IndexerId, true, cancel);
            return new TryResult(title.Name, seasons, chosen.Id, Nearest(round.Offers), round.Asked, round.NotAsked);

            // The best one says so, when no other that fits is closer to the size this quality aims for
            IReadOnlyList<OfferView> Nearest(IReadOnlyList<OfferView> all) =>
                all is [{ Fits: true } best, ..] && best.Size > 0 && all.Where(o => o.Fits && o.Size > 0).MinBy(o => Judge.Off(o, title, chosen)) == best ? [best with { Why = [.. best.Why, "Closest to the size you want"] }, .. all.Skip(1)] : all;
        }).RunsMovo();

        // What only a movo with made-up sites has: the days before today
        if (!api.ServiceProvider.GetRequiredService<Lines>().MadeUp) return;
        all.MapPost("/{id}/past", (Book book, string id, Book.Before before, CancellationToken cancel) => book.Past(id, before, cancel));
        api.MapPost("/sites/past", (Lists lists, Moment when) => lists.Past(when.At)).RunsMovo();
    }
}
