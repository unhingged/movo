using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

public class ApiTests
{
    static async Task<IReadOnlyList<HealthLine>> Health(Home home) => [.. (await Task.WhenAll(home.App.Services.GetServices<IHealth>().Where(h => h.GetType().Assembly == typeof(CatalogueModule).Assembly).Select(h => h.Look()))).SelectMany(l => l)];

    static RequestView Request(string title, string by, RequestState state = RequestState.Downloading) => new(
        "req1", title, Tmdb.Read(title).Kind, "", null, [new(by, by, null)], DateTimeOffset.UtcNow, state, 40, 12, null, null, false, [], [], null, [],
        new("o1", "Some.Release", "i", "Indexer", Protocol.Torrent, 9_000_000_000, 5, null, Sets.Nothing with { Resolution = 2160, Hdr = true, Subtitles = ["English", "Hungarian"] }, true, 5, [], []), "because", [new(DateTimeOffset.UtcNow, "step")]);

    static void Ask(Home home, RequestView r) => ((StandInRequests)home.App.Services.GetRequiredService<IRequests>()).All[r.TitleId] = r;

    // ---------- The key ----------

    [Fact]
    public async Task Keeps_a_key_only_when_TMDB_takes_it()
    {
        await using var home = await Home.Start(key: false);
        var (nora, eszter, aron) = (await home.App.SignIn("Nora", Role.Owner), await home.App.SignIn("Eszter", Role.Admin), await home.App.SignIn("Aron"));
        Assert.Equal(CatalogueState.Missing, (await nora.Send("GET", "/api/catalogue").Read<CatalogueView>()).State);
        Assert.Equal("no-key", (await aron.Send("GET", "/api/discover").Problem()).Code);
        Assert.Contains(await Health(home), l => l is { Id: "tmdb", Level: HealthLevel.Broken });

        Assert.Equal("not-allowed", (await aron.Send("PUT", "/api/catalogue/key", new CatalogueKey(Home.Key, null)).Problem()).Code);
        Assert.Equal("not-allowed", (await eszter.Send("PUT", "/api/catalogue/key", new CatalogueKey(Home.Key, null)).Problem()).Code);
        Assert.Equal("not-allowed", (await aron.Send("GET", "/api/catalogue").Problem()).Code);
        Assert.Equal("key", (await nora.Send("PUT", "/api/catalogue/key", new CatalogueKey("short", null)).Problem()).Field);
        Assert.Contains("doesn't accept", (await nora.Send("PUT", "/api/catalogue/key", new CatalogueKey("the-wrong-key-0123456", null)).Problem()).Message);
        home.Tmdb.Down = true;
        Assert.Equal("away", (await nora.Send("PUT", "/api/catalogue/key", new CatalogueKey(Home.Key, null)).Problem()).Code);
        home.Tmdb.Down = false;

        var saved = await nora.Send("PUT", "/api/catalogue/key", new CatalogueKey($" {Home.Key} ", "HU")).Read<CatalogueView>();
        Assert.Equal((CatalogueState.Fine, "••••••••6789", "HU"), (saved.State, saved.Key, saved.Region));
        Assert.NotEmpty((await aron.Send("GET", "/api/discover").Read<DiscoverView>()).Rows);
        Assert.DoesNotContain(Home.Key, await home.Data(db => db.Settings.Where(s => s.Key == nameof(CatalogueSettings)).Select(s => s.Json).SingleAsync()));

        await home.Restart();
        Assert.NotEmpty((await (await home.App.SignIn("Aron")).Send("GET", "/api/discover/search?q=lantern").Read<SearchView>()).Titles);
    }

    [Fact]
    public async Task A_key_from_the_start_settings_can_not_be_changed_on_a_screen()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.True((await nora.Send("GET", "/api/catalogue").Read<CatalogueView>()).Fixed);
        Assert.Equal("fixed", (await nora.Send("PUT", "/api/catalogue/key", new CatalogueKey(Home.Key, null)).Problem()).Code);
    }

    [Fact]
    public async Task Says_so_when_TMDB_refuses_the_key_and_shows_what_it_knows()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("GET", "/api/titles/m-101").Read<TitleView>();
        home.Clock.Ahead = TimeSpan.FromDays(20);
        home.Tmdb.Refuses = true;
        Assert.NotNull((await nora.Send("GET", "/api/titles/m-101").Read<TitleView>()).OldSince);
        Assert.Equal("key-refused", (await nora.Send("GET", "/api/titles/m-105").Problem()).Code);
        Assert.Equal(CatalogueState.Refused, (await nora.Send("GET", "/api/catalogue").Read<CatalogueView>()).State);
        Assert.Contains(await Health(home), l => l is { Id: "tmdb", Level: HealthLevel.Broken });
    }

    // ---------- Asking TMDB ----------

    [Fact]
    public async Task Asks_once_and_uses_what_it_has_when_TMDB_is_away()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var first = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        var asked = home.Tmdb.Asked.Count;
        await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.Equal(asked, home.Tmdb.Asked.Count);
        Assert.Null(first.OldSince);

        home.Clock.Ahead = TimeSpan.FromDays(3);
        home.Tmdb.Down = true;
        var old = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.NotNull(old.OldSince);
        Assert.Equal(first.Lead.Select(t => t.Id), old.Lead.Select(t => t.Id));
        // A search nobody made before still finds what movo has seen
        Assert.Contains((await aron.Send("GET", "/api/discover/search?q=desert").Read<SearchView>()).Titles, t => t.Id == "m-116");
        Assert.Equal("away", (await aron.Send("GET", "/api/discover/search?q=zzzzz").Problem()).Code);

        // TMDB allows six months, not more. All of it is saved by then
        await home.App.Services.GetRequiredService<Tmdb>().Settled();
        home.Clock.Ahead = TimeSpan.FromDays(181);
        aron = await home.App.SignIn("Aron");
        Assert.Equal("away", (await aron.Send("GET", "/api/discover").Problem()).Code);
        await home.App.Services.GetRequiredService<Tmdb>().Forget(default);
        Assert.Equal(0, await home.Data(db => db.Set<Answer>().CountAsync()));
        Assert.Equal(0, await home.Data(db => db.Set<Known>().CountAsync()));
    }

    [Fact]
    public async Task Waits_when_TMDB_says_it_is_too_much()
    {
        await using var home = await Home.Start();
        home.Tmdb.Busy = 2;
        Assert.Equal("The Quiet Harbor", (await (await home.App.SignIn("Aron")).Send("GET", "/api/titles/m-101").Read<TitleView>()).Name);
        Assert.Equal(CatalogueState.Fine, home.App.Services.GetRequiredService<Tmdb>().State);
    }

    // ---------- Discover and search ----------

    [Fact]
    public async Task Discover_has_its_rows_and_says_where_every_title_stands()
    {
        await using var home = await Home.Start();
        home.Movie("Moth Season (2024).mkv");
        home.Episode("Lord of Tides/S01E01.mkv");
        await home.Both();
        Ask(home, Request("m-116", "aron"));
        var (aron, mate) = (await home.App.SignIn("Aron"), await home.App.SignIn("Mate", Role.Viewer));
        var view = await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.Equal(["trending", "new", "soon", "movies", "series"], view.Rows.Select(r => r.Key));
        // What isn't out yet, the next one first, each with its day. Everything else has no such day
        Assert.Equal(["m-131", "m-132", "m-133"], view.Rows[2].Titles.Select(t => t.Id));
        Assert.All(view.Rows[2].Titles, t => Assert.True(t.Comes > DateOnly.FromDateTime(DateTime.UtcNow)));
        Assert.All(view.Rows.Where(r => r.Key != "soon").SelectMany(r => r.Titles).Concat(view.Lead), t => Assert.Null(t.Comes));
        // Nobody sees a title twice
        var shown = view.Rows.SelectMany(r => r.Titles.Select(t => t.Id)).ToList();
        Assert.Equal(shown.Distinct(), shown);
        Assert.Empty(shown.Intersect(view.Lead.Select(t => t.Id)).Except(view.Rows[1].Titles.Select(t => t.Id)));
        Assert.Equal(["Popular now", "New in the library", "Series"], view.Rows.Where(r => r.Key is "trending" or "new" or "series").Select(r => r.Name));
        Assert.All(view.Lead, t => Assert.True(t.Kind is TitleKind.Movie ? t.Minutes > 0 && t.Seasons is null : t.Seasons > 0));
        var all = view.Rows.SelectMany(r => r.Titles).Concat(view.Lead).DistinctBy(t => t.Id).ToDictionary(t => t.Id);
        Assert.Equal(StandingKind.Here, all["m-129"].Standing.Kind);
        Assert.Equal(StandingKind.Part, all["s-212"].Standing.Kind);
        Assert.Equal((StandingKind.OnTheWay, "req1"), (all["m-116"].Standing.Kind, all["m-116"].Standing.RequestId));
        // Mate sees first what is here to watch, sees that something comes, and can't open the request
        var his = await mate.Send("GET", "/api/discover").Read<DiscoverView>();
        Assert.Equal(["m-129", "s-212"], his.Lead.Select(t => t.Id).Order());
        var seen = his.Rows.SelectMany(r => r.Titles).First(t => t.Id == "m-116");
        Assert.Equal((StandingKind.OnTheWay, null), (seen.Standing.Kind, seen.Standing.RequestId));
        // The page Search shows all that is popular, also what already leads Discover, and the same to everybody
        Assert.Equal(view.Popular.Select(t => t.Id), his.Popular.Select(t => t.Id));
        Assert.Subset(view.Popular.Select(t => t.Id).ToHashSet(), view.Lead.Concat(view.Rows[0].Titles).Select(t => t.Id).ToHashSet());
        Assert.Equal(HttpStatusCode.Unauthorized, (await home.App.Browser().GetAsync("/api/discover")).StatusCode);
    }

    [Fact]
    public async Task Discover_narrows_down()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Task<TitlePage> Find(string by) => aron.Send("GET", $"/api/discover/find?{by}").Read<TitlePage>();
        Assert.All((await Find("genre=Sci-fi&kind=movie&rating=8")).Titles, t => Assert.True(t.Kind is TitleKind.Movie && t.Rating >= 8 && t.Genres.Contains("Sci-fi")));
        Assert.Equal(["m-107", "s-205"], (await Find("year=2020")).Titles.Select(t => t.Id).Where(t => t is "m-107" or "s-205").Order());
        Assert.Equal(["m-107"], (await Find("language=hu")).Titles.Select(t => t.Id));
        Assert.All((await Find("genre=Romance")).Titles, t => Assert.Equal(TitleKind.Movie, t.Kind));
        Assert.NotEmpty((await Find("service=12")).Titles);
        var best = (await Find("genre=Drama&sort=rating")).Titles.Select(t => t.Rating).ToList();
        Assert.True(best.Count > 3);
        Assert.Equal(best.OrderDescending(), best);
        Assert.Equal((2, 2), ((await Find("kind=movie&page=2")).Page, (await Find("kind=movie&page=2")).Pages));
        // Several years at once, and everything before one
        static int Year(TitleCard t) => t.Year ?? 0;
        Assert.All((await Find("year=2010&until=2019")).Titles, t => Assert.InRange(Year(t), 2010, 2019));
        Assert.All((await Find("until=2019&kind=series")).Titles, t => Assert.True(Year(t) <= 2019 && t.Kind is TitleKind.Series));
        Assert.Equal((await Find("year=2020")).Titles.Select(t => t.Id).Order(), (await Find("year=2020&until=2020")).Titles.Select(t => t.Id).Order());
        Assert.Empty((await Find("until=1900")).Titles);
        // Nothing at all is chosen, or an empty word: everything
        Assert.NotEmpty((await Find("")).Titles);
        Assert.NotEmpty((await Find("genre=&language=")).Titles);
        foreach (var wrong in new[] { "genre=Nonsense", "year=3000", "year=2020&until=2019", "until=99999", "until=2300", "language=xx", "language=%22", "service=1|2", "service=1%2C2", "service=-1", "rating=90", "rating=-1", "rating=NaN", "kind=Book" }) Assert.Equal("filter", (await aron.Send("GET", $"/api/discover/find?{wrong}").Problem()).Code);
        var filters = await aron.Send("GET", "/api/discover/filters").Read<DiscoverFilters>();
        Assert.Equal("Lantern", filters.Services[0].Name);
        Assert.Contains(filters.Languages, l => l is { Id: "hu", Name: "Hungarian" });
    }

    [Fact]
    public async Task Search_finds_titles_and_people()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal(["m-101", "m-102"], (await aron.Send("GET", "/api/discover/search?q=quiet%20harbor").Read<SearchView>()).Titles.Select(t => t.Id));
        Assert.Equal(["s-201"], (await aron.Send("GET", "/api/discover/search?q=low%20tide&kind=series").Read<SearchView>()).Titles.Select(t => t.Id));
        var found = await aron.Send("GET", "/api/discover/search?q=haru%20minase").Read<SearchView>();
        var haru = Assert.Single(found.People);
        Assert.Equal(("Haru Minase", found.With.Count), (found.Exactly, haru.Titles));
        Assert.All(found.With, w => Assert.Equal(["Haru Minase"], w.Names));
        var part = await aron.Send("GET", "/api/discover/search?q=haru").Read<SearchView>();
        Assert.Null(part.Exactly);
        Assert.Contains(part.With, w => w.Title.Id == "s-206");
        // Counting the titles of everybody would be a question to TMDB for each of them
        Assert.All(part.People, p => Assert.True(p.Titles is null && p.KnownFor.Length > 0));
        Assert.Contains("s-206", (await aron.Send("GET", $"/api/discover/people/{haru.Id}").Read<MakerTitles>()).Titles.Select(t => t.Id));
        Assert.Empty((await aron.Send("GET", "/api/discover/search?q=%20").Read<SearchView>()).Titles);
        Assert.Equal("long", (await aron.Send("GET", $"/api/discover/search?q={new string('a', 200)}").Problem()).Code);
    }

    // ---------- The page of a title ----------

    [Fact]
    public async Task The_page_of_a_title_tells_each_person_what_they_may_know()
    {
        await using var home = await Home.Start();
        home.Movie("Salt Road (1978)/Salt.Road.1978.1080p.hu.srt", .001);
        home.Movie("Salt Road (1978)/Salt.Road.1978.1080p.mkv", 6);
        await home.Both();
        Ask(home, Request("m-105", "aron"));
        var (nora, aron, mate) = (await home.App.SignIn("Nora", Role.Owner), await home.App.SignIn("Aron"), await home.App.SignIn("Mate", Role.Viewer));

        var here = await aron.Send("GET", "/api/titles/m-127").Read<TitleView>();
        Assert.Equal((StandingKind.Here, 1080, 6_000_000_000, false), (here.Standing.Kind, here.Copy!.Resolution, here.Copy.Size, here.Copy.Coming));
        Assert.Equal(["Hungarian"], here.Copy.Subtitles);
        Assert.Null(here.Files);
        Assert.Equal(["Nora"], here.Owners);
        Assert.Equal("Walter Finch", Assert.Single(here.By).Name);
        Assert.Equal("https://www.youtube.com/watch?v=fake-127xyz", here.Trailer);
        Assert.Contains("Salt.Road", Assert.Single((await nora.Send("GET", "/api/titles/m-127").Read<TitleView>()).Files!).Path);

        var coming = await aron.Send("GET", "/api/titles/m-105").Read<TitleView>();
        Assert.Equal(("req1", null, 0), (coming.Request!.Id, coming.Request.Release, coming.Request.Steps.Count));
        Assert.Equal((true, 2160, true), (coming.Copy!.Coming, coming.Copy.Resolution, coming.Copy.Hdr));
        Assert.Equal(["English", "Hungarian"], coming.Copy.Subtitles);
        Assert.Equal("", (await mate.Send("GET", "/api/titles/m-105").Read<TitleView>()).Request!.Id);
        Assert.NotNull((await nora.Send("GET", "/api/titles/m-105").Read<TitleView>()).Request!.Release);

        Assert.Equal("missing", (await aron.Send("GET", "/api/titles/m-999").Problem()).Code);
        Assert.Equal("missing", (await aron.Send("GET", "/api/titles/..%2F..%2Fme").Problem()).Code);
        Assert.Equal(StandingKind.None, (await aron.Send("GET", "/api/titles/m-101").Read<TitleView>()).Standing.Kind);
    }

    [Theory]
    [InlineData("m-101")]
    [InlineData("s-201")]
    public async Task What_is_like_it_shares_its_genres_most_of_them_first(string id)
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var own = (await aron.Send("GET", $"/api/titles/{id}").Read<TitleView>()).Genres;
        var like = await aron.Send("GET", $"/api/titles/{id}/like").Read<List<TitleCard>>();
        var shared = like.Select(t => t.Genres.Intersect(own).Count()).ToList();
        Assert.Equal(8, like.Count);
        Assert.All(shared, n => Assert.True(n > 0));
        Assert.Equal(shared.OrderDescending(), shared);
        Assert.DoesNotContain(like, t => t.Id == id);
        Assert.Contains(like, t => t.Kind is TitleKind.Movie);
        Assert.Contains(like, t => t.Kind is TitleKind.Series);

        // A second look costs TMDB nothing
        var asked = home.Tmdb.Asked.Count;
        await aron.Send("GET", $"/api/titles/{id}/like").Read<List<TitleCard>>();
        Assert.Equal(asked, home.Tmdb.Asked.Count);
    }

    [Fact]
    public async Task Every_episode_has_its_mark()
    {
        await using var home = await Home.Start();
        home.Episode("The Cut/S01E01.mkv");
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        var one = await aron.Send("GET", "/api/titles/s-202/seasons/1").Read<List<EpisodeView>>();
        Assert.Equal([EpisodeMark.Here, .. Enumerable.Repeat(EpisodeMark.Missing, 8)], one.Select(e => e.Mark));
        Assert.All(one, e => Assert.True(e.Picture && e.Name.Length > 0 && e.Airs is not null));
        Assert.All(await aron.Send("GET", "/api/titles/s-202/seasons/2").Read<List<EpisodeView>>(), e => Assert.Equal(EpisodeMark.None, e.Mark));
        Ask(home, Request("s-202", "aron") with { Seasons = [2] });
        Assert.All(await aron.Send("GET", "/api/titles/s-202/seasons/2").Read<List<EpisodeView>>(), e => Assert.Equal(EpisodeMark.OnTheWay, e.Mark));
        Assert.Equal("missing", (await aron.Send("GET", "/api/titles/s-202/seasons/7").Problem()).Code);
    }

    [Fact]
    public async Task Other_parts_get_the_official_names_of_genres()
    {
        await using var home = await Home.Start();
        var catalogue = home.App.Services.GetRequiredService<ICatalogue>();
        // The fake calls them "Genre 16". What counts is the number
        Assert.Equal(["Animation", "Fantasy", "Family"], (await catalogue.Title("m-108")).Genres);
        Assert.Equal(["Documentary"], (await catalogue.Title("s-213")).Genres);
        var guess = (await catalogue.Guess("sivatagi királyok", 2021, null))[0];
        Assert.Equal(("m-115", true), (guess.Title.Id, guess.Sure > .8));
        Assert.Equal(6, (await catalogue.Episodes("s-201", 1)).Count);
        Assert.All(await catalogue.Episodes("s-201", 1), e => Assert.True(e.Picture && e.Minutes > 0));
    }

    [Fact]
    public async Task Says_whether_it_can_be_played()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal(new PlayView(true, null), await aron.Send("GET", "/api/titles/m-101/play").Read<PlayView>());
        ((StandInPlayer)home.App.Services.GetRequiredService<IPlayer>()).IsConnected = false;
        Assert.Equal(new PlayView(false, null), await aron.Send("GET", "/api/titles/m-101/play").Read<PlayView>());
    }

    sealed class Linking : IPlayer
    {
        public Task<bool> Connected(CancellationToken cancel = default) => Task.FromResult(true);
        public Task<JellyfinPerson?> SignIn(string name, string password, CancellationToken cancel = default) => Task.FromResult<JellyfinPerson?>(null);
        public Task<IReadOnlyList<JellyfinPerson>> People(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<JellyfinPerson>>([]);
        public Task<string?> LinkTo(string titleId, CancellationToken cancel = default) => Task.FromResult<string?>($"http://jellyfin.example/web/#/details?id={titleId}");
    }

    [Fact]
    public async Task Gives_the_players_link_to_everybody_who_is_signed_in()
    {
        await using var app = await TestApp.Start([new CatalogueModule()], s => s.AddSingleton<IPlayer, Linking>(), "--Outside:TmdbKey", "an-invented-key");
        Assert.Equal(new PlayView(true, "http://jellyfin.example/web/#/details?id=m-101"), await (await app.SignIn("Vera", Role.Viewer)).Send("GET", "/api/titles/m-101/play").Read<PlayView>());
        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, (await app.Browser().GetAsync("/api/titles/m-101/play")).StatusCode);
    }

    sealed class Placing : IPlayer
    {
        public Task<bool> Connected(CancellationToken cancel = default) => Task.FromResult(true);
        public Task<JellyfinPerson?> SignIn(string name, string password, CancellationToken cancel = default) => Task.FromResult<JellyfinPerson?>(null);
        public Task<IReadOnlyList<JellyfinPerson>> People(CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<JellyfinPerson>>([]);
        public Task<string?> LinkTo(string titleId, CancellationToken cancel = default) => Task.FromResult<string?>(null);
        public Task<WatchView?> PlaceIn(string titleId, string jellyfinId, CancellationToken cancel = default) =>
            jellyfinId == "j-away" ? throw new Problem("no-answer", "Nothing answers.") : Task.FromResult<WatchView?>(new(new(2, jellyfinId.Length), 10, [], jellyfinId));
    }

    [Fact]
    public async Task Tells_everybody_only_their_own_place_in_a_series()
    {
        await using var app = await TestApp.Start([new CatalogueModule()], s => s.AddSingleton<IPlayer, Placing>(), "--Outside:TmdbKey", "an-invented-key");
        async Task<HttpClient> Joined(string name, string? there)
        {
            var client = await app.SignIn(name, name == "Nora" ? Role.Owner : Role.Member);
            await using var scope = app.Services.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<Db>();
            (await db.People.SingleAsync(p => p.Name == name)).JellyfinId = there;
            await db.SaveChangesAsync();
            return client;
        }

        async Task<string> Asked(HttpClient who, string id = "s-101") => await (await who.GetAsync($"/api/titles/{id}/place")).EnsureSuccessStatusCode().Content.ReadAsStringAsync();
        var (nora, aron, lili, away) = (await Joined("Nora", "j-nora"), await Joined("Aron", "j-aron-2"), await Joined("Lili", null), await Joined("Mate", "j-away"));
        Assert.Contains("\"link\":\"j-nora\"", await Asked(nora));
        Assert.Contains("\"link\":\"j-aron-2\"", await Asked(aron));
        // Whoever runs movo can't ask for anybody else, whatever stands in the address
        Assert.Contains("\"link\":\"j-nora\"", await (await nora.GetAsync("/api/titles/s-101/place?person=j-aron-2&jellyfinId=j-aron-2&userId=j-aron-2")).Content.ReadAsStringAsync());
        // Somebody without an account at Jellyfin has no place, and neither has a film. When Jellyfin is away, the page goes on without one
        Assert.True(await Asked(lili) is "" or "null");
        Assert.True(await Asked(nora, "m-101") is "" or "null");
        Assert.True(await Asked(away) is "" or "null");
        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, (await app.Browser().GetAsync("/api/titles/s-101/place")).StatusCode);
    }

    // ---------- Pictures ----------
    [Fact]
    public async Task Tells_other_parts_about_ten_thousand_titles_at_once_without_asking_outside()
    {
        await using var home = await Home.Start();
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("GET", "/api/discover").Read<DiscoverView>();
        await using (var db = await home.App.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync())
        {
            db.AddRange(Enumerable.Range(1, 10_000).Select(n => new Known { Id = $"m-{500_000 + n}", Kind = TitleKind.Movie, Name = $"Film {n}", Year = 1950 + n % 70, Genres = ["Sci-fi", "Family"], At = DateTimeOffset.UtcNow }));
            await db.SaveChangesAsync();
        }

        ICatalogue all = home.App.Services.GetRequiredService<ICatalogue>();
        home.Tmdb.Asked.Clear();
        string[] ids = [.. Enumerable.Range(1, 10_000).Select(n => $"m-{500_000 + n}"), "m-500001", "m-999999", "nonsense"];
        var before = home.Questions.Count;
        var known = await all.Known(ids);
        Assert.InRange(home.Questions.Count - before, 1, 12);
        Assert.Equal(10_000, known.Count);
        var one = known["m-510000"];
        Assert.Equal(("m-510000", TitleKind.Movie, "Film 10000", 2010), (one.Id, one.Kind, one.Name, one.Year));
        Assert.Equal(["Science Fiction", "Family"], one.Genres);
        Assert.Empty(await all.Known([]));
        Assert.Empty(home.Tmdb.Asked);

        // The genres are the ones the title itself has, so a rule for folders finds the same titles either way
        await using var look = await home.App.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
        var real = await look.Set<Known>().Where(k => k.Id.Length < 8).Select(k => k.Id).ToListAsync();
        Assert.True(real.Count > 20);
        foreach (var (id, brief) in await all.Known(real)) Assert.Equal((id, string.Join(", ", (await all.Title(id)).Genres.Order())), (id, string.Join(", ", brief.Genres.Order())));
    }

    [Fact]
    public async Task The_seasons_and_the_length_of_many_are_those_of_each_page()
    {
        await using var home = await Home.Start();
        var (all, tmdb) = (home.App.Services.GetRequiredService<ICatalogue>(), home.App.Services.GetRequiredService<Tmdb>());
        string[] ids = ["m-101", "m-108", "m-115", "s-201", "s-202", "s-206", "s-213"];
        var pages = new Dictionary<string, TitleInfo>();
        foreach (var id in ids) pages[id] = await all.Title(id);
        await tmdb.Settled();
        home.Tmdb.Asked.Clear();
        var before = home.Questions.Count;
        var seasons = await all.Seasons([.. ids, "s-999999"]);
        Assert.Equal(1, home.Questions.Count - before);
        Assert.Equal(ids.Order(), seasons.Keys.Order());
        Assert.Contains(seasons.Values, s => s.Count > 1);
        foreach (var id in ids) Assert.Equal(pages[id].Seasons, seasons[id]);

        var (whole, lengths) = (await tmdb.Had(ids, default), await tmdb.Lengths(ids, default));
        Assert.Contains(whole.Values, f => Titles.Minutes(f) > 0);
        foreach (var id in ids) Assert.Equal(Titles.Minutes(whole[id]), Titles.Minutes(lengths[id]));
        Assert.Empty(home.Tmdb.Asked);
    }

    [Fact]
    public async Task Gives_other_parts_the_poster_as_a_file_and_what_a_title_is_about()
    {
        await using var home = await Home.Start();
        var all = home.App.Services.GetRequiredService<ICatalogue>();
        var file = await all.Poster("m-101");
        Assert.NotNull(Art.Look(await File.ReadAllBytesAsync(file!)));
        Assert.StartsWith(home.App.Services.GetRequiredService<DataFolder>().In("art"), file);
        Assert.NotEmpty((await all.Title("m-101")).Overview);
        // Nothing a letter could wait for or stumble over
        Assert.Null(await all.Poster("m-99999999"));
        home.Tmdb.Down = true;
        Assert.Equal(file, await all.Poster("m-101"));
        Assert.Null(await all.Poster("m-127"));
    }

    [Fact]
    public async Task Fetches_a_picture_once_and_lets_the_browser_keep_it()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        using var first = await aron.GetAsync("/api/art/m-101/poster");
        Assert.Equal((HttpStatusCode.OK, "image/png"), (first.StatusCode, first.Content.Headers.ContentType!.MediaType));
        Assert.Contains("max-age=86400", first.Headers.CacheControl!.ToString());
        Assert.True(first.Headers.CacheControl.Private);
        home.Tmdb.Down = true;
        Assert.Equal(HttpStatusCode.OK, (await aron.GetAsync("/api/art/m-101/poster")).StatusCode);
        aron.DefaultRequestHeaders.IfNoneMatch.Add(first.Headers.ETag!);
        Assert.Equal(HttpStatusCode.NotModified, (await aron.GetAsync("/api/art/m-101/poster")).StatusCode);
        aron.DefaultRequestHeaders.IfNoneMatch.Clear();
        Assert.Equal(HttpStatusCode.NotFound, (await aron.GetAsync("/api/art/m-101/backdrop")).StatusCode);
        home.Tmdb.Down = false;
        home.Clock.Ahead = TimeSpan.FromMinutes(5);
        Assert.Equal(HttpStatusCode.OK, (await aron.GetAsync("/api/art/m-101/backdrop")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await aron.GetAsync("/api/art/s-201/1/2")).StatusCode);
        foreach (var none in new[] { "m-130/poster", "s-201/1/99", "m-101/other", "nothing/poster" }) Assert.Equal(HttpStatusCode.NotFound, (await aron.GetAsync($"/api/art/{none}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await home.App.Browser().GetAsync("/api/art/m-101/poster")).StatusCode);
    }

    [Fact]
    public async Task Pictures_never_take_more_room_than_they_may()
    {
        await using var home = await Home.Start(true, "--Pictures:MegaBytes=0");
        var aron = await home.App.SignIn("Aron");
        await aron.GetAsync("/api/art/m-101/poster");
        var folder = home.App.Services.GetRequiredService<DataFolder>().In("art");
        Assert.Single(Directory.GetFiles(folder));
        home.App.Services.GetRequiredService<Art>().Sweep();
        Assert.Empty(Directory.GetFiles(folder));
    }

    // ---------- Folders ----------

    [Fact]
    public async Task Folders_are_only_for_people_who_run_movo()
    {
        await using var home = await Home.Start();
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        foreach (var (method, path) in new[] { ("GET", "/api/folders"), ("POST", "/api/folders"), ("GET", "/api/library/folders"), ("POST", "/api/library/folders"), ("PUT", "/api/library/folders/x"), ("DELETE", "/api/library/folders/x"), ("GET", "/api/library/scan"), ("POST", "/api/library/scan"), ("GET", "/api/library/unsure"), ("PUT", "/api/library/unsure/x"), ("DELETE", "/api/library/unsure/x"), ("DELETE", "/api/library/titles/m-101") })
            Assert.Equal((method, path, "not-allowed"), (method, path, (await aron.Send(method, path, method is "POST" or "PUT" ? new { } : null).Problem()).Code));
        await aron.Send("GET", "/api/library").Read<LibraryView>();
    }

    [Fact]
    public async Task A_container_shows_the_disks_it_was_given_and_not_itself()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Task<FolderList> List(string path = "") => nora.Send("GET", $"/api/folders?path={Uri.EscapeDataString(path)}").Read<FolderList>();
        Directory.CreateDirectory(Path.Combine(home.Movies, "Kids"));
        Directory.CreateDirectory(home.Series);
        (home.Disk.Container, home.Disk.Has) = (true, ["/"]);

        // It was given nothing, and what lies in the container itself is gone with the next update
        var bare = await List();
        Assert.Equal(("", 0, true), (bare.Path, bare.Folders.Count, bare.InContainer));

        // With one folder there is nothing to choose, so it is open at once
        home.Disks.All.Add(new(home.Series, null, null));
        var one = await List();
        Assert.Equal((home.Series, null, 0), (one.Path, one.Parent, one.Things));
        home.Disks.All.Clear();

        home.Disks.All.AddRange([new(home.Movies, "Storage", "hard disk"), new(home.Series, home.Series, null), new(home.App.Services.GetRequiredService<DataFolder>().Path, null, "SSD")]);
        var top = await List();
        Assert.Equal(("", "Server", null, true), (top.Path, top.Name, top.Parent, top.InContainer));
        Assert.Equal([("Movies", "Storage, hard disk", true), ("Series", null, true)], top.Folders.Select(f => (f.Name, f.Says, f.IsDisk)));
        Assert.Equal("", (await List(home.Movies)).Parent);
        Assert.Equal("Kids", Assert.Single((await List(home.Movies)).Folders).Name);

        // Outside a container the disk the system runs from is one to choose too
        home.Disk.Container = false;
        Assert.Equal(["/", home.Movies, home.Series], (await List()).Folders.Select(f => f.Path));
    }

    [Fact]
    public async Task Lists_folders_and_makes_new_ones()
    {
        await using var home = await Home.Start();
        home.Movie("Kids/a.mkv");
        home.Movie(".trash/a.mkv");
        await home.Use(home.Movies, TitleKind.Movie);
        var eszter = await home.App.SignIn("Eszter", Role.Admin);
        Assert.NotEmpty((await eszter.Send("GET", "/api/folders").Read<FolderList>()).Folders);
        Task<FolderList> List(string path) => eszter.Send("GET", $"/api/folders?path={Uri.EscapeDataString(path)}").Read<FolderList>();
        var movies = await List(home.Movies);
        Assert.Equal(("Kids", true, "Your movies", null), (movies.Folders.Single().Name, movies.CanWrite, movies.UsedFor, movies.Problem));
        Assert.Contains((await List(Path.GetDirectoryName(home.Movies)!)).Folders, f => f is { Name: "Movies", Says: "Your movies", Things: 2 });

        var made = await eszter.Send("POST", "/api/folders", new NewFolder(home.Movies, "Animation")).Read<FolderList>();
        Assert.True(Directory.Exists(made.Path));
        foreach (var bad in new[] { "", "..", "a/b", ".hidden", "Animation", "a:b" }) Assert.Equal("name", (await eszter.Send("POST", "/api/folders", new NewFolder(home.Movies, bad)).Problem()).Field);
        foreach (var bad in new[] { "relative", "../x", "/nowhere/at/all" }) Assert.NotNull((await eszter.Send("GET", $"/api/folders?path={Uri.EscapeDataString(bad)}").Problem()).Message);
        home.Disk.ReadOnly.Add(home.Movies);
        Assert.Contains("belongs to another user on the server", (await List(home.Movies)).Problem);
        Assert.Equal("folder", (await eszter.Send("POST", "/api/folders", new NewFolder(home.Movies, "More")).Problem()).Code);
    }

    [Fact]
    public async Task Adds_changes_and_removes_library_folders_without_touching_the_disk()
    {
        await using var home = await Home.Start();
        var film = home.Movie("Salt Road (1978).mkv");
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var folder = await home.Use(home.Movies, TitleKind.Movie, "4k");
        await home.Look();
        Assert.Equal((1, "4k", FolderState.Fine), (await nora.Send("GET", "/api/library/folders").Read<List<LibraryFolderView>>()).Select(f => (f.Titles, f.Tag, f.State)).Single());
        Assert.Equal(["4k"], (await home.Library.Folders()).Select(f => f.Tag));

        var data = home.App.Services.GetRequiredService<DataFolder>().Path;
        foreach (var bad in new[] { home.Movies, home.Movies + "/", "/", "Movies", "/nowhere", data, Path.Combine(data, "art") }) Assert.Equal("path", (await nora.Send("POST", "/api/library/folders", new LibraryFolderForm(bad, TitleKind.Movie, null)).Problem()).Field);
        home.Disk.ReadOnly.Add(home.Series);
        Assert.Equal("path", (await nora.Send("POST", "/api/library/folders", new LibraryFolderForm(home.Series, TitleKind.Series, null)).Problem()).Field);

        // The disk got another name
        var moved = $"{home.Movies}2";
        Directory.Move(home.Movies, moved);
        await nora.Send("PUT", $"/api/library/folders/{folder.Id}", new LibraryFolderForm(moved, TitleKind.Movie, null)).Read<LibraryFolderView>();
        await home.Look();
        Assert.Equal((Path.Combine(moved, "Salt Road (1978).mkv"), "m-127"), (await home.Rows()).Select(r => (r.Path, r.TitleId)).Single());

        // It holds series after all
        await nora.Send("PUT", $"/api/library/folders/{folder.Id}", new LibraryFolderForm(moved, TitleKind.Series, null)).Read<LibraryFolderView>();
        await home.Look();
        Assert.Null((await home.Rows()).Single().TitleId);
        Assert.Null(await home.Library.Of("m-127"));

        await nora.Send("DELETE", $"/api/library/folders/{folder.Id}").Read<string>();
        Assert.Empty(await home.Rows());
        Assert.True(File.Exists(Path.Combine(moved, "Salt Road (1978).mkv")));
        Assert.False(File.Exists(film));
        Assert.Equal("missing", (await nora.Send("DELETE", $"/api/library/folders/{folder.Id}").Problem()).Code);
    }

    [Fact]
    public async Task Health_says_what_is_wrong_with_a_folder()
    {
        await using var home = await Home.Start();
        Assert.Contains(await Health(home), l => l is { Id: "folders", Level: HealthLevel.Attention, Title: "No folders yet", Act.Open: "/settings/folders" });
        await home.Both();
        // One line for each folder and one for the room, also while everything is fine. The movie database says nothing then
        home.Disk.Total = 3_600_000_000_000;
        Assert.Equal([(home.Movies, "folder"), (home.Series, "folder"), ("1.8 TB free", "disk")], (await Health(home)).Select(l => (l.Title, l.Icon!)));
        Assert.All(await Health(home), l => Assert.Equal((HealthLevel.Fine, HealthGroup.Files, null), (l.Level, l.Group, l.Act)));
        home.Disk.Total = 82_000_000_000;
        Assert.Contains(await Health(home), l => l is { Id: "space", Level: HealthLevel.Attention, Title: "41 GB left for movies and series", Act: null });
        home.Disk.ReadOnly.Add(home.Movies);
        Directory.Delete(home.Series, true);
        foreach (var h in home.App.Services.GetServices<IHealth>().Where(h => h.GetType().Assembly == typeof(CatalogueModule).Assembly)) await h.Check();
        Assert.Equal([HealthLevel.Attention, HealthLevel.Broken], (await Health(home)).Where(l => l.Id.StartsWith("folder-", StringComparison.Ordinal)).Select(l => l.Level));
    }

    static async Task Check(Home home)
    {
        foreach (var h in home.App.Services.GetServices<IHealth>().Where(h => h.GetType().Assembly == typeof(CatalogueModule).Assembly)) await h.Check();
    }

    [Fact]
    public async Task Check_again_reads_a_folder_that_is_back_and_does_not_wait_for_a_dead_disk()
    {
        await using var home = await Home.Start();
        home.Movie("Salt Road (1978).mkv");
        await home.Both();
        var asked = 0;
        home.Scan.Soon = () => asked++;
        await Check(home);
        Assert.Equal(0, asked);

        home.Disk.Hangs = home.Movies;
        var before = DateTime.UtcNow;
        await Check(home);
        Assert.InRange(DateTime.UtcNow - before, TimeSpan.Zero, TimeSpan.FromSeconds(12));
        Assert.Contains(await Health(home), l => l.Level is HealthLevel.Broken && l.Title == home.Movies && l.Path == "/settings/folders");
        Assert.NotNull(await home.Library.Of("m-127"));

        home.Disk.Hangs = null;
        home.Disk.LetGo.Set();
        await Check(home);
        Assert.Equal(1, asked);
        Assert.All(await Health(home), l => Assert.Equal(HealthLevel.Fine, l.Level));
    }

    [Fact]
    public async Task Says_that_the_key_works_only_after_asking()
    {
        await using var home = await Home.Start();
        home.Tmdb.Refuses = true;
        Assert.DoesNotContain(await Health(home), l => l.Text.Contains("It answers"));
        await home.Look();
        Assert.Contains(await Health(home), l => l is { Id: "tmdb", Level: HealthLevel.Broken, Path: "/settings/tmdb" });
    }

    [Fact]
    public async Task A_backup_that_comes_back_in_the_middle_of_a_scan_ends_it_and_the_disk_wins()
    {
        await using var home = await Home.Start(key: false);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await nora.Send("PUT", "/api/catalogue/key", new CatalogueKey("the-key-of-now-0123456789", null)).Read<CatalogueView>();
        home.Movie("Salt Road (1978).mkv");
        await home.Both();
        // What the backup holds: another key, and nothing of the film that was added since
        await home.Data(async db =>
        {
            await new Settings(db).Save(new CatalogueSettings { Key = home.App.Services.GetRequiredService<Secrets>().Lock("a-wrong-key-0123456789") }, default);
            await db.Set<HeldRow>().ExecuteDeleteAsync();
            return await db.Set<HeldTitle>().ExecuteDeleteAsync();
        });

        // The scan that is running waits for TMDB, which is busy
        home.Movie("Seven Winters (2011).mkv");
        home.Tmdb.Busy = 1000;
        var running = home.Look();
        while (!home.Scan.Running || (await home.Rows()).Count == 0) await Task.Delay(20);
        await home.App.Services.GetRequiredService<Bus>().Say(new DataRestored());
        await running.WaitAsync(TimeSpan.FromSeconds(30));
        Assert.False(home.Scan.Running);
        Assert.Null(home.Scan.Problem);

        home.Tmdb.Busy = 0;
        await home.Look();
        Assert.Contains(await Health(home), l => l is { Id: "tmdb", Level: HealthLevel.Broken });
        await nora.Send("PUT", "/api/catalogue/key", new CatalogueKey("the-key-of-now-0123456789", null)).Read<CatalogueView>();
        await home.Look();
        Assert.NotNull(await home.Library.Of("m-127"));
        Assert.NotNull(await home.Library.Of("m-128"));
    }

    [Fact]
    public async Task The_wall_fills_in_the_same_order()
    {
        await using var home = await Home.Start();
        foreach (var name in new[] { "Salt Road (1978)", "2061 (2019)", "Moth Season (2024)", "Paper Lions (2015)" }) home.Movie($"{name}.mkv");
        await home.Both();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var before = await nora.Send("GET", "/api/library/scan").Read<ScanView>();
        Assert.Equal((4, 0, 8_000_000_000, 4, 0, false), (before.Movies, before.Series, before.Size, before.Wall.Count, before.Waiting, before.Running));
        home.Movie("Seven Winters (2011).mkv");
        await home.Look();
        var after = await nora.Send("GET", "/api/library/scan").Read<ScanView>();
        Assert.Equal(before.Wall, after.Wall.Take(4));
        Assert.Equal("m-128", after.Wall[4].Id);
    }

    [Fact]
    public async Task The_library_sorts_and_filters()
    {
        await using var home = await Home.Start();
        home.Movie("The Quiet Harbor (2021).mkv", 1, new(2025, 1, 1, 0, 0, 0, DateTimeKind.Utc));
        home.Movie("Moth Season (2024).mkv", 9, new(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc));
        home.Movie("Salt Road (1978).mkv", 4, new(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc));
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        async Task<string> List(string by) => string.Join(' ', (await aron.Send("GET", $"/api/library?{by}").Read<LibraryView>()).Titles.Select(t => t.Title.Id));
        Assert.Equal("m-129 m-127 m-101", await List(""));
        Assert.Equal("m-129 m-101 m-127", await List("sort=name"));
        Assert.Equal("m-129 m-101 m-127", await List("sort=year"));
        Assert.Equal("m-129 m-127 m-101", await List("sort=size"));
        Assert.Equal("m-127", await List("genre=Western"));
        Assert.Equal("", await List("kind=series"));
        Assert.Equal("m-127", await List("skip=1&take=1"));
        Assert.Equal((3, 14_000_000_000), (await aron.Send("GET", "/api/library?take=1").Read<LibraryView>()) is var v ? (v.Total, v.Size) : default);
    }
}
