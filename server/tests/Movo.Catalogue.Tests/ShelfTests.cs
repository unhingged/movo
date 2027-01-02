using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>movo keeps the library in memory, and nobody can tell.</summary>
public sealed class ShelfTests
{
    static readonly string[] Looks =
    [
        "/api/library", "/api/library?sort=name", "/api/library?sort=year", "/api/library?sort=size", "/api/library?skip=1&take=2", "/api/library?kind=movie", "/api/library?kind=series&gaps=true", "/api/library?gaps=true",
        "/api/library?genre=Western", "/api/library?subtitles=true", "/api/library?q=harbor", "/api/library?q=harbro&sort=name", "/api/library?q=zzz", "/api/discover/search?q=harbor&only=library", "/api/discover/search?q=harbor", "/api/discover/known",
    ];

    [Fact]
    public async Task Everybody_gets_the_same_from_memory_as_from_the_database_whatever_happened()
    {
        await using var home = await Home.Start();
        home.Movie("The Quiet Harbor (2021).mkv", 1);
        home.Movie("Moth Season (2024).mkv", 9);
        home.Episode("The Cut (2022)/The Cut S01E01.mkv");
        home.Words.Lacks = who => who.Name is "Lili" ? new Dictionary<string, SubtitleLack> { ["m-101"] = new(new("hu", "Hungarian"), 0) } : new Dictionary<string, SubtitleLack>();
        await home.Both();
        var (nora, shelf) = (await home.App.SignIn("Nora", Role.Owner), home.App.Services.GetRequiredService<Shelf>());
        HttpClient[] people = [nora, await home.App.SignIn("Adam", Role.Admin), await home.App.SignIn("Aron"), await home.App.SignIn("Lili"), await home.App.SignIn("Vera", Role.Viewer)];

        async Task<List<string>> All()
        {
            List<string> all = [];
            foreach (var who in people) foreach (var path in Looks) all.Add($"{path} {await who.GetStringAsync(path)}");
            return all;
        }

        async Task<string[]> Same()
        {
            // What was asked for the first time is asked for once more, so both find the same said already
            await All();
            await home.App.Services.GetRequiredService<Tmdb>().Settled();
            var kept = await All();
            shelf.Anew = true;
            var anew = await All();
            shelf.Anew = false;
            Assert.Equal(anew, kept);
            return [.. (await nora.Send("GET", "/api/library?sort=name").Read<LibraryView>()).Titles.Select(t => t.Title.Name)];
        }

        var first = await Same();
        Assert.Equal(3, first.Length);
        // Not everybody gets the same, and what one person gets never reaches another
        Assert.Equal(1, (await people[3].Send("GET", "/api/library?subtitles=true").Read<LibraryView>()).Total);
        Assert.Equal(0, (await people[2].Send("GET", "/api/library?subtitles=true").Read<LibraryView>()).Total);

        // A file arrives
        home.Movie("Salt Road (1978).mkv", 4);
        await home.Look();
        Assert.Contains("Salt Road", await Same());

        // Another name, and nobody told anybody
        await home.Data(db => db.Set<Known>().Where(k => k.Id == "m-127").ExecuteUpdateAsync(k => k.SetProperty(x => x.Name, "Another Road")));
        Assert.Contains("Another Road", await Same());

        // Its files vanish
        File.Delete(Path.Combine(home.Movies, "Moth Season (2024).mkv"));
        await home.Look();
        await Same();
        Assert.NotNull((await nora.Send("GET", "/api/library").Read<LibraryView>()).Titles.Single(t => t.Title.Id == "m-129").GoneAt);

        // Somebody deletes it
        var size = new FileInfo(Path.Combine(home.Movies, "Salt Road (1978).mkv")).Length;
        await nora.Send("DELETE", $"/api/library/titles/m-127?files=1&size={size}").Read<Removal>();
        Assert.DoesNotContain("Another Road", await Same());

        // A backup comes back: the tables are others, and no change went through movo
        await home.App.Services.GetRequiredService<Bus>().Say(new DataRestored());
        await Same();
    }

    [Fact]
    public async Task It_is_read_once_and_then_only_after_a_change()
    {
        await using var home = await Home.Start();
        home.Movie("The Quiet Harbor (2021).mkv", 1);
        await home.Both();
        var (aron, shelf) = (await home.App.SignIn("Aron"), home.App.Services.GetRequiredService<Shelf>());
        await home.App.Services.GetRequiredService<Tmdb>().Settled();
        await aron.GetStringAsync("/api/library");
        var reads = shelf.Reads;
        for (var i = 0; i < 5; i++) await aron.GetStringAsync("/api/library?sort=name");
        // Somebody else's sign-in, and a place in a film, have nothing to do with it
        await home.App.SignIn("Lili");
        await aron.GetStringAsync("/api/library");
        Assert.Equal(reads, shelf.Reads);
        // What TMDB says counts before it is saved
        await aron.GetStringAsync("/api/titles/m-129");
        await aron.GetStringAsync("/api/library");
        Assert.InRange(shelf.Reads, reads + 1, reads + 3);
    }

    [Fact]
    public async Task What_movo_has_just_heard_counts_before_it_is_saved()
    {
        await using var home = await Home.Start();
        var (shelf, tmdb, late) = (home.App.Services.GetRequiredService<Shelf>(), home.App.Services.GetRequiredService<Tmdb>(), home.App.Services.GetRequiredService<SavesLate>());
        await home.Data(async db => { db.Add(new HeldTitle { TitleId = "m-106", Kind = TitleKind.Movie, Name = "As the folder is called", AddedAt = DateTimeOffset.UtcNow, FoundAt = DateTimeOffset.UtcNow }); return await db.SaveChangesAsync(); });
        Assert.Equal("As the folder is called", Assert.Single(await shelf.All(default)).Name);
        late.By = TimeSpan.FromMinutes(10);
        await tmdb.Again("m-106");
        Assert.Single(tmdb.Unsaved(["m-106"]));
        // Whoever reads waits for what isn't saved yet, and it is saved as soon as it may be
        var reading = shelf.All(default);
        late.By = default;
        Assert.Equal("2061", Assert.Single(await reading).Name);
        await tmdb.Settled();
        Assert.Equal("2061", Assert.Single(await shelf.All(default)).Name);
    }

    [Fact]
    public async Task What_was_just_changed_is_there_while_many_look()
    {
        await using var home = await Home.Start();
        var shelf = home.App.Services.GetRequiredService<Shelf>();
        using var over = new CancellationTokenSource();
        var many = Enumerable.Range(0, 4).Select(_ => Task.Run(async () => { while (!over.IsCancellationRequested) await shelf.All(default); })).ToArray();
        for (var i = 0; i < 150; i++)
        {
            var id = $"m-{700_000 + i}";
            await home.Data(async db =>
            {
                async Task Add()
                {
                    db.Add(new HeldTitle { TitleId = id, Kind = TitleKind.Movie, Name = id, AddedAt = DateTimeOffset.UtcNow, FoundAt = DateTimeOffset.UtcNow });
                    await db.SaveChangesAsync();
                }

                // Alone, and as one of several changes
                await (i % 2 == 0 ? Add() : db.InTurn(Add, default));
                return i;
            });
            Assert.Contains(await shelf.All(default), t => t.Id == id);
            if (i % 3 > 0) continue;
            await home.Data(db => db.Set<HeldTitle>().Where(t => t.TitleId == id).ExecuteDeleteAsync());
            Assert.DoesNotContain(await shelf.All(default), t => t.Id == id);
        }

        await over.CancelAsync();
        await Task.WhenAll(many);
    }
}
