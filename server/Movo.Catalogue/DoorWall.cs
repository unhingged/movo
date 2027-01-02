using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>
/// The twelve posters beside the sign-in. Anybody who reaches the server can read them, so they are only what the whole world watches this week, never anything of this
/// household. movo hangs them up by itself once a day. Whoever looks at them gets what hangs there, and never makes movo ask TMDB or fetch a picture.
/// </summary>
public sealed class DoorWall(Tmdb tmdb, Art art, IDbContextFactory<Db> dbs, TimeProvider clock)
{
    const int Places = 12;
    /// <summary>The wall is kept among the answers. No question to TMDB looks like this.</summary>
    const string Key = "door";
    /// <summary>What hung there before. A page that got its list a moment ago still loads these.</summary>
    const string Before = "door-before";

    sealed record Hung(string Id, string Name, string File);

    /// <summary>Hang them up now if it is time. The loop fills this in.</summary>
    public Action Soon { get; set; } = () => { };

    public async Task Hang(CancellationToken cancel)
    {
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var row = await db.Set<Answer>().FirstOrDefaultAsync(a => a.Key == Key, cancel);
        if (await tmdb.Key(cancel) is null || row is not null && clock.GetUtcNow() - row.At < TimeSpan.FromDays(1) && Hangs(Read(row.Json))) return;
        var next = new List<Hung>();
        try
        {
            foreach (var k in ((await tmdb.Trending(cancel)).Value.Results ?? []).Select(i => i.Known(null)).OfType<Known>())
                if (next.Count < Places && await art.Get(k.Poster, Art.Poster, default, cancel) is { } p) next.Add(new(k.Id, k.Name, p.Mark));
        }
        // Yesterday's posters hang on until TMDB answers again
        catch (Problem) { return; }
        if (next.Count == 0) return;
        if (row is null) db.Add(row = new() { Key = Key, Json = "" });
        else if (await db.Set<Answer>().FirstOrDefaultAsync(a => a.Key == Before, cancel) is { } old) (old.Json, old.At) = (row.Json, row.At);
        else db.Add(new Answer { Key = Before, Json = row.Json, At = row.At });
        (row.Json, row.At) = (JsonSerializer.Serialize(next, Json.Options), clock.GetUtcNow());
        await db.SaveChangesAsync(cancel);
    }

    async Task<IReadOnlyList<Hung>> Wall(string key, CancellationToken cancel)
    {
        Tmdb.NoWait();
        if (await tmdb.Key(cancel) is null) return [];
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<Answer>().Where(a => a.Key == key).Select(a => a.Json).FirstOrDefaultAsync(cancel) is { } json ? Read(json) : [];
    }

    static List<Hung> Read(string json) => JsonSerializer.Deserialize<List<Hung>>(json, Json.Options)!;
    /// <summary>Whether every picture is here, for every browser. A backup brings the list back, but no pictures. The question alone keeps TMDB's own files: see <see cref="Smaller"/>.</summary>
    bool Hangs(IReadOnlyList<Hung> list) => list.All(h => art.Kept(h.File, default) is not null);

    /// <summary>Nothing until every picture is here: a page asks again while it gets nothing.</summary>
    public async Task<IReadOnlyList<PosterView>> Look(CancellationToken cancel) => await Wall(Key, cancel) is var list && Hangs(list) ? [.. list.Select(h => new PosterView(h.Id, h.Name, true))] : [];

    /// <summary>The picture of a title that hangs there, or did until the last change. Null for every other title, known or not, so a stranger can't find out what movo has.</summary>
    public async Task<Picture?> Of(string titleId, Opens opens, CancellationToken cancel) =>
        ((await Wall(Key, cancel)).FirstOrDefault(h => h.Id == titleId) ?? (await Wall(Before, cancel)).FirstOrDefault(h => h.Id == titleId)) is { } h ? art.Kept(h.File, opens) : null;
}

public sealed class DoorLoop : Loop
{
    readonly DoorWall wall;

    public DoorLoop(IServiceScopeFactory scopes, ILogger<DoorLoop> log, DoorWall wall) : base(scopes, log)
    {
        this.wall = wall;
        wall.Soon = Nudge;
    }

    protected override TimeSpan Begins => TimeSpan.FromMinutes(2);
    protected override TimeSpan Every => TimeSpan.FromHours(1);
    public override Task Once(IServiceProvider services, CancellationToken cancel) => wall.Hang(cancel);
}
