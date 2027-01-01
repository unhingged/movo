using System.Collections.Concurrent;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>Takes the place of the parts that aren't there: small, always the same, and it remembers what it was asked.</summary>
public sealed class StandIns : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings)
    {
        services.TryAddSingleton<ICatalogue, StandInCatalogue>();
        services.TryAddSingleton<ILibrary, StandInLibrary>();
        services.TryAddSingleton<IReleases, StandInReleases>();
        services.TryAddSingleton<IDownloads, StandInDownloads>();
        services.TryAddSingleton<IRequests, StandInRequests>();
        services.TryAddSingleton<IPlayer, StandInPlayer>();
        services.TryAddSingleton<INotify, StandInNotify>();
        services.TryAddSingleton<IUpdates, StandInUpdates>();
        services.TryAddScoped<IPeople, StandInPeople>();
        services.TryAddSingleton<INewServer, StandInNewServer>();
    }

    /// <summary>The pages ask this on every start, and a browser writes down each address that isn't there.</summary>
    public void Endpoints(IEndpointRouteBuilder api)
    {
        if (api.ServiceProvider.GetService<ISubtitles>() is null) api.MapGet("/subtitles", () => new SubtitlesView(SubtitleService.Off, null, null, null, null, "", [], [], null));
    }
}

public sealed class StandInCatalogue : ICatalogue
{
    static SeasonInfo S(int number, int episodes, int year) => new(number, episodes, new(year, 1, 10));

    public static readonly IReadOnlyList<TitleInfo> Titles =
    [
        new("m-666277", TitleKind.Movie, "Past Lives", "Past Lives", 2023, [], [], "en", "tt13238346", null, 106, new(2023, 6, 2)),
        new("m-496243", TitleKind.Movie, "Parasite", "기생충", 2019, ["Gisaengchung", "Élősködők"], [], "ko", "tt6751668", null, 133, new(2019, 5, 30)),
        new("m-335984", TitleKind.Movie, "Blade Runner 2049", "Blade Runner 2049", 2017, ["Szárnyas fejvadász 2049"], [], "en", "tt1856101", null, 164, new(2017, 10, 4)),
        new("s-95480", TitleKind.Series, "Slow Horses", "Slow Horses", 2022, ["Utolsó befutók"], [S(1, 6, 2022), S(2, 6, 2022), S(3, 6, 2023), S(4, 6, 2024)], "en", "tt5875444", 370524, 50, new(2022, 4, 1)),
        new("s-95396", TitleKind.Series, "Severance", "Severance", 2022, ["Különválás"], [S(1, 9, 2022), S(2, 10, 2025)], "en", "tt11280740", 371980, 50, new(2022, 2, 18)),
    ];

    public Task<TitleInfo> Title(string titleId, CancellationToken cancel = default) => Task.FromResult(Titles.FirstOrDefault(t => t.Id == titleId) ?? throw Problem.Missing("movo doesn't know this title."));

    public Task<IReadOnlyList<TitleGuess>> Guess(string name, int? year, TitleKind? kind, CancellationToken cancel = default) =>
        Task.FromResult<IReadOnlyList<TitleGuess>>([.. Titles.Where(t => kind is null || t.Kind == kind).Where(t => t.Name.Contains(name, StringComparison.OrdinalIgnoreCase) || name.Contains(t.Name, StringComparison.OrdinalIgnoreCase)).Select(t => new TitleGuess(t, year == t.Year ? 1 : .6)).OrderByDescending(g => g.Sure)]);

    public async Task<IReadOnlyList<EpisodeInfo>> Episodes(string titleId, int season, CancellationToken cancel = default) =>
        (await Title(titleId, cancel)).Seasons.FirstOrDefault(s => s.Number == season) is { } s ? [.. Enumerable.Range(1, s.Episodes).Select(n => new EpisodeInfo(season, n, $"Episode {n}", s.Airs?.AddDays(7 * (n - 1)), n % 2 == 1, 50))] : [];

    /// <summary>As if all of them were in the library.</summary>
    public Task<IReadOnlyList<TitleCard>> Newest(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel = default) =>
        Task.FromResult<IReadOnlyList<TitleCard>>([.. Titles.Where(t => !without.Contains(t.Id)).Take(take).Select(t => new TitleCard(t.Id, t.Kind, t.Name, t.Year, "", null, [], new(StandingKind.Here, null, null, 0, 0)))]);

    /// <summary>As if the last one had the best rating.</summary>
    public async Task<IReadOnlyList<TitleCard>> Best(int take, IReadOnlyCollection<string> without, Caller who, CancellationToken cancel = default) => [.. (await Newest(int.MaxValue, without, who, cancel)).Reverse().Take(take)];
}

public sealed class StandInLibrary : ILibrary
{
    public List<LibraryFolder> All { get; } = [new("movies", "/media/Movies", TitleKind.Movie, null, null), new("series", "/media/Series", TitleKind.Series, null, null)];
    public ConcurrentDictionary<string, Holding> Holdings { get; } = new();

    public Task<IReadOnlyList<LibraryFolder>> Folders(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<LibraryFolder>>(All);
    public Task<Holding?> Of(string titleId, CancellationToken cancel = default) => Task.FromResult(Holdings.GetValueOrDefault(titleId));

    public Task Add(string titleId, IReadOnlyList<HeldFile> files, IReadOnlyList<string> replaced, CancellationToken cancel = default)
    {
        Holdings.AddOrUpdate(titleId, new Holding(titleId, files), (_, old) => old with { Files = [.. old.Files.Where(f => !replaced.Contains(f.Path)), .. files] });
        return Task.CompletedTask;
    }
}

/// <summary>Three offers for everything: one that is best, one that fits, one that doesn't.</summary>
public sealed class StandInReleases : IReleases
{
    public bool Empty { get; set; }

    public ReleaseFacts Read(string name) => new(null, null, name.Contains("2160p") ? 2160 : name.Contains("1080p") ? 1080 : name.Contains("720p") ? 720 : null, "WEB-DL", "x265", name.Contains("HDR"), false, null, name.Contains("HUN") ? ["Hungarian"] : ["English"], [], [], null, false);

    public Task<Found> Search(Wanted wanted, CancellationToken cancel = default)
    {
        var seasons = wanted.Seasons.Count > 0 ? wanted.Seasons.Count : Math.Max(1, wanted.Title.Seasons.Count);
        var name = wanted.Title.Name.Replace(' ', '.');
        OfferView Make(string id, string rest, double gb, int? seeds, bool fits, int score, string[] why, string[] whyNot) =>
            new($"{wanted.Title.Id}-{id}", $"{name}.{rest}", "stand-in", "Stand-in", Protocol.Torrent, (long)(gb * seasons * 1e9), seeds, DateTimeOffset.UtcNow.AddDays(-20), Read(rest), fits, score, why, whyNot);
        return Task.FromResult(Empty ? new Found([], 1, 1) : new Found([Make("a", "2160p.WEB-DL.HDR.x265-ONE", 15, 84, true, 60, ["4K", "HDR"], []), Make("b", "1080p.WEB-DL.x265-TWO", 5, 212, true, 40, ["1080p", "Many people share it"], []), Make("c", "720p.WEB-DL.x264-THREE", 2, 3, false, 0, [], ["720p isn't in \"Good on a TV\"", "Almost nobody shares it"])], 1, 1));
    }

    public IReadOnlyList<OfferView> Judge(IReadOnlyList<OfferView> offers, Wanted wanted) => offers;
    public Task<Grab> Fetch(string offerId, CancellationToken cancel = default) => Task.FromResult(new Grab(Protocol.Torrent, offerId, null, $"magnet:?xt=urn:btih:{Ids.Hash(offerId)[..40]}", null));
    public async Task<OfferView> FromLink(string link, Wanted wanted, CancellationToken cancel = default) => (await Search(wanted, cancel)).Offers[1];
}

/// <summary>Takes everything and says nothing by itself. A test says the events on the Bus.</summary>
public sealed class StandInDownloads : IDownloads
{
    public ConcurrentDictionary<string, Order> Started { get; } = new();
    public ConcurrentQueue<string> Asked { get; } = new();
    public Problem? Refuses { get; set; }

    public Task<string> Start(Grab grab, Order order, CancellationToken cancel = default)
    {
        if (Refuses is not null) throw Refuses;
        var id = Ids.New();
        Started[id] = order;
        return Task.FromResult(id);
    }

    public Task<string> Use(string path, Order order, CancellationToken cancel = default) => Start(new(Protocol.Torrent, path, null, null, null), order, cancel);
    public Task Pause(string downloadId, CancellationToken cancel = default) => Note($"pause {downloadId}");
    public Task Resume(string downloadId, CancellationToken cancel = default) => Note($"resume {downloadId}");
    public Task Remove(string downloadId, CancellationToken cancel = default) => Note($"remove {downloadId}");
    public Task<Room> RoomFor(TitleKind kind, long size, CancellationToken cancel = default) => Task.FromResult(new Room(kind is TitleKind.Movie ? "/media/Movies" : "/media/Series", 1_840_000_000_000, size < 1_840_000_000_000));

    Task Note(string what)
    {
        Asked.Enqueue(what);
        return Task.CompletedTask;
    }
}

public sealed class StandInRequests : IRequests
{
    public ConcurrentDictionary<string, RequestView> All { get; } = new();

    /// <summary>By person.</summary>
    public Dictionary<string, int> MayAsk { get; } = [];

    public Task<IReadOnlyDictionary<string, int>> Left(IReadOnlyCollection<string> personIds, CancellationToken cancel = default) =>
        Task.FromResult<IReadOnlyDictionary<string, int>>(MayAsk.Where(p => personIds.Contains(p.Key)).ToDictionary());

    public Task<IReadOnlyDictionary<string, RequestView>> Open(IReadOnlyCollection<string> titleIds, CancellationToken cancel = default) =>
        Task.FromResult<IReadOnlyDictionary<string, RequestView>>(All.Where(r => titleIds.Contains(r.Key)).ToDictionary());
}

public sealed class StandInNotify : INotify
{
    public ConcurrentQueue<Note> Told { get; } = new();
    public ConcurrentQueue<Letter> Written { get; } = new();
    public bool HasEmail { get; set; } = true;

    public Task Tell(Note note, CancellationToken cancel = default)
    {
        Told.Enqueue(note);
        return Task.CompletedTask;
    }

    /// <summary>Today's emails are used up.</summary>
    public bool IsFull { get; set; }
    public ConcurrentQueue<string> Helped { get; } = new();

    public Task<bool> CanWrite(CancellationToken cancel = default) => Task.FromResult(HasEmail && !IsFull);

    public Task<bool> Writes(CancellationToken cancel = default) => Task.FromResult(HasEmail);

    Task INotify.Helped(string personId, CancellationToken cancel)
    {
        Helped.Enqueue(personId);
        return Task.CompletedTask;
    }

    public Task Write(Letter letter, CancellationToken cancel = default)
    {
        if (IsFull && letter.Kind is not LetterKind.PasswordChanged) throw new Problem("email", "Today's emails are used up.");
        Written.Enqueue(letter);
        return Task.CompletedTask;
    }
}

/// <summary>Every browser is on movo's own computer, until a test sets a code.</summary>
public sealed class StandInNewServer : INewServer
{
    public string? Code { get; set; }

    public Task Check(Microsoft.AspNetCore.Http.HttpContext c, string? code, CancellationToken cancel = default) =>
        Code is null || code == Code ? Task.CompletedTask : throw new Problem("code", "This isn't the code in movo's window. Look for the newest one.", "code");
}

public sealed class StandInPeople(Db db) : IPeople
{
    public async Task<PersonView?> Get(string id, CancellationToken cancel = default) => (await db.People.FindAsync([id], cancel))?.View();
    public Task<IReadOnlyList<PersonView>> All(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<PersonView>>([.. db.People.AsEnumerable().Select(p => p.View())]);
}

/// <summary>A Jellyfin where Aron's password is "right".</summary>
public sealed class StandInPlayer : IPlayer
{
    public bool IsConnected { get; set; } = true;

    public Task<bool> Connected(CancellationToken cancel = default) => Task.FromResult(IsConnected);
    public Task<JellyfinPerson?> SignIn(string name, string password, CancellationToken cancel = default) => Task.FromResult(IsConnected && name == "Aron" && password == "right" ? new JellyfinPerson("jf-aron", "Aron") : null);
    public Task<IReadOnlyList<JellyfinPerson>> People(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<JellyfinPerson>>(IsConnected ? [new("jf-aron", "Aron"), new("jf-mate", "Mate")] : []);
    public Task<string?> LinkTo(string titleId, CancellationToken cancel = default) => Task.FromResult<string?>(null);
}
