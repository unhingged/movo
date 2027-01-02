using System.Net;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

public sealed class CatalogueModule : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        // The key goes with every question, so an answer that points somewhere else is not followed
        services.AddHttpClient(Tmdb.Client, c => { c.Timeout = TimeSpan.FromSeconds(12); c.MaxResponseContentBufferSize = 8 << 20; })
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, AutomaticDecompression = DecompressionMethods.All, PooledConnectionLifetime = TimeSpan.FromMinutes(10) });
        services.AddHostedService<ReadLoop>();
        services.AddSingleton<Disk>().AddSingleton<Tmdb>().AddSingleton<Finder>().AddSingleton<Art>().AddSingleton<Titles>().AddSingleton<Library>().AddSingleton<Shelf>().AddSingleton<Scan>().AddSingleton<Pages>().AddSingleton<Asks>();
        services.AddSingleton<ICatalogue>(s => s.GetRequiredService<Titles>()).AddSingleton<ILibrary>(s => s.GetRequiredService<Library>());
        services.AddSingleton<IHealth, Health>().AddSingleton<IHandle<RequestMoved>, Followers>().AddSingleton<IHandle<DataRestored>, Restored>().AddHostedService<ScanLoop>().AddHostedService<FolkLoop>();
        services.AddSingleton<DoorWall>().AddHostedService<DoorLoop>().AddHostedService<Smaller>().AddSingleton<Stills>().AddHostedService<StillLoop>().AddSingleton<Whites>().AddHostedService<WhiteLoop>();
        Scores.Services(services);
    }

    public void Tables(ModelBuilder model)
    {
        model.Entity<Answer>().ToTable("CatalogueAnswers").HasKey(a => a.Key);
        model.Entity<Known>(k => { k.ToTable("CatalogueKnown"); k.Property(x => x.Genres).AsJson(); });
        model.Entity<Face>(f => { f.ToTable("CatalogueFaces"); f.Property(x => x.Id).ValueGeneratedNever(); });
        model.Entity<Folder>(f => { f.ToTable("CatalogueFolders"); f.HasIndex(x => x.Path).IsUnique(); });
        model.Entity<HeldRow>(f =>
        {
            f.ToTable("CatalogueFiles");
            f.HasIndex(x => x.Path).IsUnique();
            f.HasIndex(x => x.TitleId);
            f.HasIndex(x => new { x.SetId, x.State });
            f.HasIndex(x => x.State);
            // Saved only while they are as they were read, so the scan never writes over what a person decided meanwhile
            f.Property(x => x.State).IsConcurrencyToken();
            f.Property(x => x.TitleId).IsConcurrencyToken();
            f.Property(x => x.Facts).AsJson();
            f.Property(x => x.Episodes).AsJson();
            f.Property(x => x.Subtitles).AsJson();
            f.HasOne<Folder>().WithMany().HasForeignKey(x => x.FolderId).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<HeldTitle>(t => { t.ToTable("CatalogueTitles"); t.HasKey(x => x.TitleId); });
        model.Entity<FileSet>(s => { s.ToTable("CatalogueSets"); s.Property(x => x.Guesses).AsJson(); });
    }

    public void Endpoints(IEndpointRouteBuilder api)
    {
        CatalogueApi.Map(api);
        Scores.Map(api);
        LibraryApi.Map(api);
    }
}

/// <summary>A request that moves changes where its title stands, on every card.</summary>
sealed class Followers(Live live) : IHandle<RequestMoved>
{
    public Task Handle(RequestMoved happened, CancellationToken cancel) => live.Changed("titles");
}

sealed class Restored(Tmdb tmdb, Omdb omdb, Finder finder, Shelf shelf, Scan scan, DoorWall wall, Asks asks) : IHandle<DataRestored>
{
    public Task Handle(DataRestored happened, CancellationToken cancel)
    {
        tmdb.Restart();
        omdb.Restart();
        finder.Restart();
        shelf.Restart();
        wall.Soon();
        asks.Forget();
        return scan.Restart(cancel);
    }
}

public sealed class CatalogueSettings
{
    /// <summary>The owner's TMDB key, locked.</summary>
    public string? Key { get; set; }
    /// <summary>The country the streaming services are for.</summary>
    public string Region { get; set; } = "US";
}
