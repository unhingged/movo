using System.Data.Common;
using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

public class FinderTests
{
    /// <summary>What somebody types, and what has to come first. A name is a person.</summary>
    static readonly (string Typed, string First)[] Searches =
    [
        // As it is written
        ("The Quiet Harbor", "m-101"), ("glass orchard", "m-103"), ("station 2049", "m-105"), ("2061", "m-106"), ("everything twice", "m-121"), ("Low Tide", "s-201"), ("NIGHT SHIFT", "s-205"), ("  desert   kings ", "m-115"),
        // Not finished yet
        ("du", ""), ("ligh", ""), ("lante", "m-125"), ("the lan", "m-125"), ("quiet har", "m-101"), ("penn", "m-113"), ("small pl", "s-213"), ("beyond the mer", "m-123"),
        // Typing mistakes: a letter wrong, missing, too many, or two swapped
        ("quiet harbro", "m-101"), ("quite harbor", "m-101"), ("quiet habor", "m-101"), ("glas orchard", "m-103"), ("glass orchrad", "m-103"), ("orchardd", "m-103"), ("lantren thief", "m-125"), ("lantern theif", "m-125"), ("the lanten tief", "m-125"),
        ("beyond the meridain", "m-123"), ("beyound the meridien", "m-123"), ("meridan", "m-123"), ("penywistle", "m-113"), ("pennywhislte", "m-113"), ("amadnine", "m-118"), ("amandin", "m-118"), ("nothern line", "m-111"), ("northen line", "m-111"),
        ("desret kings", "m-115"), ("dessert kings", "m-115"), ("cold harvets", "m-126"), ("evrything twice", "m-121"), ("corner kichen", "s-203"), ("harbour court", "s-207"), ("bulding four", "s-211"), ("sky curier", "s-206"), ("smal planets", "s-213"),
        // What sounds the same
        ("filip penywhistle", ""), ("nite shift", ""), ("mister pennywhistle", "m-113"),
        // Without accents, and with Hungarian ones
        ("üvegkert", "m-103"), ("uvegkert", "m-103"), ("ÜVEGKERT", "m-103"), ("Kőház", "m-107"), ("kohaz", "m-107"), ("az eső kertje", "m-108"), ("eso kertje", "m-108"), ("a hosszú asztal", "m-109"), ("hosszu asztal", "m-109"), ("papíroroszlánok", "m-110"),
        ("paprioroszlanok", "m-110"), ("sivatagi kiralyok", "m-115"), ("mindent kétszer", "m-121"), ("a lampastolvaj", "m-125"), ("lampastolvja", "m-125"), ("tul a meridianon", "m-123"), ("apály", "s-201"), ("kis bolygók", "s-213"), ("levelek senkinek", "m-117"),
        // In its own language
        ("Lettres à personne", "m-117"), ("lettres a personne", "m-117"), ("sieben winter", "m-128"), ("zwei flusse", "s-210"), ("雨の庭", "m-108"),
        // Small words missing or too many, another order, words missing, words written together
        ("quiet harbor the", "m-101"), ("lantern thief", "m-125"), ("a long table", "m-109"), ("the glass orchard", "m-103"), ("orchard glass", "m-103"), ("harbor quiet", "m-101"), ("twice everything", "m-121"), ("letters nobody", "m-117"), ("house stone", "m-107"),
        ("glassorchard", "m-103"), ("lowtide", "s-201"), ("night shift series", "s-205"), ("desert kings 2", "m-116"), ("desert kings part 2", "m-116"), ("desert kings ii", "m-116"), ("mr pennywhistle two", "m-114"),
        // A year
        ("quiet harbor 1994", "m-102"), ("quiet harbor 2021", "m-101"), ("quiet harbor (1994)", "m-102"), ("1994 quiet harbor", "m-102"), ("glass orchard 2008", "m-104"), ("night shift 1999", "s-204"), ("night shift 2020", "s-205"), ("glas orchard 2008", "m-104"), ("station 2049 2017", "m-105"),
        // A season
        ("low tide s2", "s-201"), ("low tide season 3", "s-201"), ("low tide s02e04", "s-201"), ("apály 2. évad", "s-201"), ("the cut s1", "s-202"),
        // Links and numbers
        ("https://www.imdb.com/title/tt9000123/", "m-123"), ("https://m.imdb.com/title/tt9000203/?ref_=nv_sr", "s-203"), ("tt9000107", "m-107"), ("https://www.themoviedb.org/movie/125-the-lantern-thief?language=hu-HU", "m-125"), ("themoviedb.org/tv/211", "s-211"),
        ("tmdb:118", "m-118"), ("118", "m-118"), ("212", "s-212"),
        // People
        ("haru minase", "Haru Minase"), ("Haru Minsae", "Haru Minase"), ("minase haru", "Haru Minase"), ("elise garnier", "Élise Garnier"), ("aiko tann", "Aiko Tan"), ("theo brant", "Theo Brandt"),
    ];

    static readonly string[] Nonsense = ["zzzzz", "asdfgh", "qwertyuiop", "xkcd blorp", "blargh the wug", "plmokn ijbuhv", "999999", "tt0000001", "themoviedb.org/movie/999999", "!!!", "🍿🍿", "kjhgf 2021"];

    static async Task<SearchView> Ask(HttpClient who, string typed, string more = "") => await who.Send("GET", $"/api/discover/search?q={Uri.EscapeDataString(typed)}{more}").Read<SearchView>();

    static string First(SearchView v) => v.Exactly ?? v.Titles.FirstOrDefault()?.Id ?? v.People.FirstOrDefault()?.Name ?? "";

    /// <summary>As if movo had just been set up: it has heard of no title at all.</summary>
    static async Task Forget(Home home)
    {
        await home.Data(async db => await db.Set<Answer>().ExecuteDeleteAsync() + await db.Set<Known>().ExecuteDeleteAsync());
        home.App.Services.GetRequiredService<Finder>().Restart();
        home.Tmdb.Asked.Clear();
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(false, true)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task Finds_what_was_meant(bool knowsSome, bool wholeWords)
    {
        await using var home = await Home.Start();
        home.Tmdb.WholeWords = wholeWords;
        var aron = await home.App.SignIn("Aron");
        var wrong = new List<string>();
        if (knowsSome) await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        var before = await home.Data(async db => (await db.Set<Known>().AsNoTracking().ToListAsync(), await db.Set<Answer>().AsNoTracking().ToListAsync()));
        foreach (var (typed, first) in Searches)
        {
            // Each one starts with what movo knew before the others
            await Forget(home);
            await home.Data(async db => { db.AddRange(before.Item1); db.AddRange(before.Item2); return await db.SaveChangesAsync(); });
            var found = await Ask(aron, typed);
            if (First(found) != first) wrong.Add($"\"{typed}\": {First(found)} ({found.Titles.FirstOrDefault()?.Name}), not {first}");
            if (home.Tmdb.Asked.Count > 6) wrong.Add($"\"{typed}\" took {home.Tmdb.Asked.Count} questions");
            // Now that movo knows the title it may ask by its right name, and then never again
            await Ask(aron, typed);
            home.Tmdb.Asked.Clear();
            var again = await Ask(aron, typed);
            if (First(again) != first) wrong.Add($"\"{typed}\" the third time: {First(again)}");
            if (home.Tmdb.Asked.Any(a => a.StartsWith("search", StringComparison.Ordinal))) wrong.Add($"\"{typed}\" was asked again");
        }

        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    /// <summary>movo 0.1.0 asked for less of a title's page, and that answer is still kept under its own address after an update.</summary>
    [Fact]
    public async Task Finds_a_title_that_two_versions_of_movo_have_asked_about()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.True((await aron.Send("GET", "/api/titles/m-125")).IsSuccessStatusCode);
        await home.Data(async db =>
        {
            var now = await db.Set<Answer>().AsNoTracking().SingleAsync(a => a.Key.StartsWith("movie/125?"));
            db.Add(new Answer { Key = "movie/125?language=en-US&append_to_response=credits,videos,external_ids,alternative_titles,translations", Json = now.Json, At = now.At.AddDays(-1) });
            return await db.SaveChangesAsync();
        });
        home.App.Services.GetRequiredService<Finder>().Restart();
        Assert.Equal("m-125", First(await Ask(aron, "the lantern thief")));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Finds_nothing_when_there_is_nothing(bool knowsSome)
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        foreach (var typed in Nonsense)
        {
            if (knowsSome) await aron.Send("GET", "/api/discover").Read<DiscoverView>();
            home.Tmdb.Asked.Clear();
            var found = await Ask(aron, typed);
            Assert.True(found.Titles.Count + found.People.Count + found.With.Count == 0 && found is { Instead: null, Meant: null }, $"{typed}: {First(found)}");
            Assert.InRange(home.Tmdb.Asked.Count, 0, 6);
        }
    }

    [Fact]
    public async Task Says_when_it_shows_something_else_than_was_typed()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        // Nothing has that name: movo shows what was meant, and says so
        var meant = await Ask(aron, "lantren thief");
        Assert.Equal(("The Lantern Thief", null, "m-125"), (meant.Instead, meant.Meant, First(meant)));
        // The way back to the exact words finds nothing, and still names the nearest
        var exact = await Ask(aron, "lantren thief", "&exact=true");
        Assert.Empty(exact.Titles);
        Assert.Null(exact.Instead);
        Assert.Contains(exact.Near, t => t.Id == "m-125");
        // Right as it is: nothing to say
        Assert.Equal((null, null, null), await Ask(aron, "lantern thief") is var r ? (r.Instead, r.Meant, r.Called) : default);
        // Found by what it is called elsewhere
        Assert.Equal(("Üvegkert", null), await Ask(aron, "uvegkert") is var u ? (u.Called, u.Instead) : default);
        Assert.Equal("Haru Minase", (await Ask(aron, "haru minsae")).Instead);
    }

    [Fact]
    public async Task Only_offers_another_name_when_the_words_found_something()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        // Three people have rated the short film with exactly this name, and half the world the other one
        await Ask(aron, "low tide");
        home.App.Services.GetRequiredService<Finder>().Learn([new() { Id = "m-900001", Kind = TitleKind.Movie, Name = "Glass Orchart", Year = 2008, Votes = 40_000 }]);
        var found = await Ask(aron, "glass orchard 2008");
        Assert.Equal(("m-104", "Glass Orchart", null), (First(found), found.Meant, found.Instead));
        Assert.Null((await Ask(aron, "glass orchard")).Meant);
    }

    [Fact]
    public async Task A_usual_search_is_one_question_and_the_same_again_is_none()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        foreach (var typed in new[] { "glass orchard", "low tide", "haru", "du", "desert kings part two" })
        {
            home.Tmdb.Asked.Clear();
            await Ask(aron, typed);
            Assert.True(home.Tmdb.Asked.Count == 1, $"{typed}: {string.Join(" | ", home.Tmdb.Asked)}");
            await Ask(aron, typed);
            Assert.Single(home.Tmdb.Asked);
        }
    }

    [Fact]
    public async Task Looks_only_where_it_is_told_to()
    {
        await using var home = await Home.Start();
        home.Movie("Glass Orchard (2023).mkv");
        home.Movie("House of Stone (2020).mkv");
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal(["m-101", "m-102"], (await Ask(aron, "harbor", "&kind=movie")).Titles.Select(t => t.Id));
        Assert.Equal(["s-207"], (await Ask(aron, "harbor", "&kind=series")).Titles.Select(t => t.Id));
        Assert.Equal(["Haru Minase"], (await Ask(aron, "haru", "&only=people")).People.Select(p => p.Name));
        Assert.Equal("Haru Minase", (await Ask(aron, "hrau minase", "&only=people")).Instead);

        // The library answers from memory, also in Hungarian and with mistakes
        home.Tmdb.Asked.Clear();
        foreach (var typed in new[] { "glass orchard", "glas orchrad", "uvegkert", "üvegkret" })
        {
            var here = await Ask(aron, typed, "&only=library");
            Assert.Equal(["m-103"], here.Titles.Select(t => t.Id));
            Assert.Equal((1, 1), (here.Total, here.Here));
            Assert.Equal(typed is "glas orchrad" ? "Glass Orchard" : typed is "üvegkret" ? "Üvegkert" : null, here.Instead);
            Assert.Equal(here.Instead is null ? 1 : 0, (await Ask(aron, typed, "&only=library&exact=true")).Here);
            // From the page movo had read when the film came, so nobody is asked
            Assert.NotNull(here.Titles[0].Minutes);
        }

        // Halfway through "Glass Orchard" and "The Quiet Harbor"
        foreach (var typed in new[] { "gl", "Glass o" }) Assert.Equal(["m-103"], (await Ask(aron, typed, "&only=library")).Titles.Select(t => t.Id));
        foreach (var typed in new[] { "th", "the", "The q" }) Assert.Empty((await Ask(aron, typed, "&only=library")).Titles);

        Assert.Empty((await Ask(aron, "low tide", "&only=library")).Titles);
        Assert.Empty(home.Tmdb.Asked);
        var both = await Ask(aron, "glass orchard");
        Assert.Equal((1, 2), (both.Here, both.Total));
        Assert.Equal(StandingKind.Here, both.Titles[0].Standing.Kind);
        Assert.Equal((true, true), (both.Titles[0].Minutes is > 0, both.Titles.Skip(1).All(t => t.Minutes is null)));
    }

    [Fact]
    public async Task The_library_page_finds_what_is_here()
    {
        await using var home = await Home.Start();
        home.Movie("Glass Orchard (2023).mkv");
        home.Movie("The Quiet Harbor (2021).mkv");
        home.Episode("Low Tide/S01E01.mkv");
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        Task<LibraryView> Ask(string more) => aron.Send("GET", $"/api/library?{more}").Read<LibraryView>();
        async Task<string> List(string more) => string.Join(' ', (await Ask(more)).Titles.Select(t => t.Title.Id));
        Assert.Equal("m-101", await List("q=quite%20harbro"));
        // One word of two, with a mistake in it, says less. It counts when nothing else fits, and movo says what it took
        Assert.Equal("m-103", await List("q=orchad"));
        Assert.Equal("Glass Orchard", (await Ask("q=orchad")).Instead);
        Assert.Equal(["m-103"], (await FinderTests.Ask(aron, "orchad", "&only=library")).Titles.Select(t => t.Id));
        Assert.Null((await Ask("q=orchard")).Instead);
        Assert.Null((await Ask("q=zzzz")).Instead);
        // Halfway through "The Quiet Harbor"
        foreach (var typed in new[] { "t", "th", "the", "the%20", "the%20q" }) Assert.Equal("m-101", (await List($"q={typed}")).Split(' ')[^1]);
        Assert.Equal("m-101", await List("q=the"));
        // And the same in the search of the whole library
        foreach (var typed in new[] { "th", "the", "The q" }) Assert.Equal(["m-101"], (await FinderTests.Ask(aron, typed, "&only=library")).Titles.Select(t => t.Id));
        Assert.Null((await Ask("q=the")).Instead);
        Assert.Equal("m-103", await List("q=%C3%BCvegkert"));
        Assert.Equal("s-201", await List("q=ap%C3%A1ly"));
        Assert.Equal("", await List("q=low%20tide&kind=movie"));
        Assert.Equal("", await List("q=zzzz"));
        Assert.Equal(3, (await List("q=%20")).Split(' ').Length);
    }

    /// <summary>movo reads the names of all titles once and keeps them for a day. What it only hears at that moment would be missing for as long.</summary>
    [Fact]
    public async Task What_movo_has_not_saved_yet_is_found_from_the_first_search_on()
    {
        await using var home = await Home.Start();
        home.Movie("Glass Orchard (2023).mkv");
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        // As if it had only just heard about the film
        await home.Data(async db => await db.Set<Known>().ExecuteDeleteAsync() + await db.Set<Answer>().ExecuteDeleteAsync());
        var (tmdb, late) = (home.App.Services.GetRequiredService<Tmdb>(), home.App.Services.GetRequiredService<SavesLate>());
        late.By = TimeSpan.FromMinutes(10);
        await tmdb.Again("m-103");
        for (var saved = false; ; saved = true)
        {
            // What it is called in Hungarian stands only in its page
            Assert.Equal(["m-103"], (await Ask(aron, "uvegkert", "&only=library")).Titles.Select(t => t.Id));
            Assert.Equal("m-103", string.Join(' ', (await aron.Send("GET", "/api/library?q=uvegkert").Read<LibraryView>()).Titles.Select(t => t.Title.Id)));
            Assert.Equal(["Üvegkert"], (await aron.Send("GET", "/api/discover/known").Read<List<KnownTitle>>()).Where(k => k.Title.Id == "m-103").SelectMany(k => k.Names));
            Assert.Contains((await Ask(aron, "glas orchrad", "&exact=true")).Near, t => t.Id == "m-103");
            if (saved) return;
            late.By = default;
            await tmdb.Settled();
        }
    }

    [Fact]
    public async Task The_length_of_a_film_is_there_before_it_is_saved()
    {
        await using var home = await Home.Start();
        home.Movie("Glass Orchard (2023).mkv");
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        await home.Data(async db => await db.Set<Known>().ExecuteDeleteAsync() + await db.Set<Answer>().ExecuteDeleteAsync());
        home.App.Services.GetRequiredService<SavesLate>().By = TimeSpan.FromMinutes(10);
        await home.App.Services.GetRequiredService<Tmdb>().Again("m-103");
        Assert.Equal(131, Assert.Single((await Ask(aron, "glass orchard", "&only=library")).Titles).Minutes);
    }

    /// <summary>Everybody gets word for word what they get once it is saved, and a stranger nothing. So whatever somebody may not see, they don't see it a moment earlier either.</summary>
    [Fact]
    public async Task What_is_not_saved_yet_shows_nobody_more_than_what_is()
    {
        await using var home = await Home.Start();
        home.Movie("Glass Orchard (2023).mkv");
        home.Episode("Low Tide/S01E01.mkv");
        await home.Both();
        var all = new List<(string Name, HttpClient Who)> { ("a stranger", home.App.Browser()) };
        foreach (var role in new[] { Role.Owner, Role.Admin, Role.Member, Role.Viewer }) all.Add((role.ToString(), await home.App.SignIn($"A {role}", role)));
        var (tmdb, late) = (home.App.Services.GetRequiredService<Tmdb>(), home.App.Services.GetRequiredService<SavesLate>());
        string[] asks = ["/api/discover/search?q=glass%20orchard", "/api/discover/search?q=uvegkert&only=library", "/api/discover/search?q=lantren%20thief&exact=true", "/api/discover/known", "/api/library", "/api/library?q=orchad"];
        async Task<List<string>> Said()
        {
            var said = new List<string>();
            foreach (var (name, who) in all)
                foreach (var path in asks)
                {
                    using var answer = await who.GetAsync(path);
                    Assert.True(name != "a stranger" || answer.StatusCode is HttpStatusCode.Unauthorized, $"{path}: {answer.StatusCode}");
                    said.Add($"{name} {path} {(int)answer.StatusCode} {await answer.Content.ReadAsStringAsync()}");
                }

            return said;
        }

        await home.Data(async db => await db.Set<Known>().ExecuteDeleteAsync() + await db.Set<Answer>().ExecuteDeleteAsync());
        late.By = TimeSpan.FromMinutes(10);
        foreach (var id in new[] { "m-103", "s-201" }) await tmdb.Again(id);
        // The first time everything is asked, and from then on both times are alike but for where it comes from
        await Said();
        var before = await Said();
        Assert.NotEmpty(tmdb.Unsaved(["m-103", "s-201"]));
        late.By = default;
        await tmdb.Settled();
        Assert.Equal(before, await Said());
        Assert.Equal(before.Count, all.Count * asks.Length);
    }

    [Fact]
    public async Task The_names_in_memory_do_not_grow_with_every_answer()
    {
        await using var home = await Home.Start();
        var (tmdb, finder) = (home.App.Services.GetRequiredService<Tmdb>(), home.App.Services.GetRequiredService<Finder>());
        foreach (var id in new[] { "m-101", "m-103", "s-201" }) await tmdb.Again(id);
        await finder.Prepare(false, default);
        var names = finder.Names;
        Assert.InRange(names, 4, 1000);
        for (var i = 0; i < 20; i++) foreach (var id in new[] { "m-101", "m-103", "s-201" }) await tmdb.Again(id);
        Assert.Equal(names, finder.Names);
        await finder.Prepare(true, default);
        Assert.Equal(names, finder.Names);
    }

    [Fact]
    public async Task What_movo_hears_while_it_reads_all_names_is_not_forgotten()
    {
        var during = new During();
        await using var app = await TestApp.Start([new CatalogueModule()], s => s.ConfigureDbContext<Db>(o => o.AddInterceptors(during)));
        var finder = app.Services.GetRequiredService<Finder>();
        foreach (var anew in new[] { false, true })
        {
            var id = anew ? "m-902" : "m-901";
            during.Read = () => finder.Learn([new() { Id = id, Name = "Paper Lighthouse" }]);
            await finder.Prepare(anew, default);
            Assert.Null(during.Read);
            Assert.Contains(id, await finder.Remember(Typed.Read("paper lighthouse", 2027), null, default));
        }
    }

    /// <summary>A search box takes its question back with every letter, and right after a start each of them would begin to read all names anew.</summary>
    [Fact]
    public async Task The_names_are_read_once_even_when_whoever_asked_first_has_left()
    {
        var during = new During();
        await using var app = await TestApp.Start([new CatalogueModule()], s => s.ConfigureDbContext<Db>(o => o.AddInterceptors(during)));
        var finder = app.Services.GetRequiredService<Finder>();
        using var leaves = new CancellationTokenSource();
        during.Read = () =>
        {
            leaves.Cancel();
            finder.Learn([new() { Id = "m-901", Name = "Paper Lighthouse" }]);
        };
        await Record.ExceptionAsync(() => finder.Remember(Typed.Read("paper lighthouse", 2027), null, leaves.Token));
        Assert.Contains("m-901", await finder.Remember(Typed.Read("paper lighthouse", 2027), null, default));
        Assert.Equal(1, during.Times);
    }

    [Fact]
    public async Task Names_that_could_not_be_read_are_read_again_for_the_next_one()
    {
        var during = new During();
        await using var app = await TestApp.Start([new CatalogueModule()], s => s.ConfigureDbContext<Db>(o => o.AddInterceptors(during)));
        var finder = app.Services.GetRequiredService<Finder>();
        during.Read = () => throw new InvalidOperationException("The disk is gone");
        await Assert.ThrowsAsync<InvalidOperationException>(() => finder.Remember(Typed.Read("paper lighthouse", 2027), null, default));
        await finder.Remember(Typed.Read("paper lighthouse", 2027), null, default);
        Assert.Equal(2, during.Times);
    }

    [Fact]
    public async Task Nobody_reads_names_for_a_movo_that_stops()
    {
        var during = new During();
        await using var app = await TestApp.Start([new CatalogueModule()], s => s.ConfigureDbContext<Db>(o => o.AddInterceptors(during)));
        var finder = app.Services.GetRequiredService<Finder>();
        during.Read = () =>
        {
            finder.Learn([new() { Id = "m-901", Name = "Paper Lighthouse" }]);
            app.Services.GetRequiredService<IHostApplicationLifetime>().StopApplication();
        };
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => finder.Remember(Typed.Read("paper lighthouse", 2027), null, default));
        Assert.Equal(0, finder.Names);
    }

    /// <summary>Does something once, right after the titles were read.</summary>
    sealed class During : DbCommandInterceptor
    {
        int times;
        public int Times => times;
        public Action? Read { get; set; }

        public override ValueTask<DbDataReader> ReaderExecutedAsync(DbCommand command, CommandExecutedEventData e, DbDataReader result, CancellationToken cancel = default)
        {
            if (!command.CommandText.Contains("FROM \"CatalogueKnown\"", StringComparison.Ordinal)) return new(result);
            Interlocked.Increment(ref times);
            if (Read is { } read) { Read = null; read(); }
            return new(result);
        }
    }

    [Fact]
    public async Task Gives_the_browser_what_it_can_find_by_itself()
    {
        await using var home = await Home.Start();
        home.Movie("Letters to Nobody (2019).mkv");
        await home.Both();
        var aron = await home.App.SignIn("Aron");
        await aron.Send("GET", "/api/discover").Read<DiscoverView>();
        home.Tmdb.Asked.Clear();
        var known = await aron.Send("GET", "/api/discover/known").Read<List<KnownTitle>>();
        Assert.True(known.Count > 20);
        // Most of them only stood in a list so far, and the best known still comes first
        Assert.All(known.Where(k => k.Title.Rating is not null), k => Assert.True(k.Votes > 0, k.Title.Name));
        Assert.Equal(known.Select(k => k.Votes).OrderDescending(), known.Select(k => k.Votes));
        Assert.Equal(["Lettres à personne"], known.Single(k => k.Title.Id == "m-117").Names);
        Assert.Equal(StandingKind.Here, known.Single(k => k.Title.Id == "m-117").Title.Standing.Kind);
        Assert.Empty(home.Tmdb.Asked);
    }

    [Fact]
    public async Task Knows_after_a_restart_what_a_title_is_called_elsewhere()
    {
        await using var home = await Home.Start();
        await (await home.App.SignIn("Aron")).Send("GET", "/api/titles/m-110").Read<TitleView>();
        await home.Restart();
        home.Tmdb.Down = true;
        Assert.Equal(["m-110"], (await Ask(await home.App.SignIn("Aron"), "papiroroszlanko")).Titles.Select(t => t.Id));
    }

    [Fact]
    public async Task A_season_is_understood_and_only_told_for_a_series()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.Equal(2, (await Ask(aron, "low tide s2")).Season);
        Assert.Null((await Ask(aron, "glass orchard s2")).Season);
        Assert.Null((await Ask(aron, "low tide")).Season);
    }

    [Fact]
    public async Task Finds_among_twenty_thousand_titles_in_no_time()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        await home.Data(async db =>
        {
            string[] some = ["Silver", "Harvest", "Midnight", "Garden", "River", "Station", "Winter", "Stranger", "Empire", "Letters", "Island", "Machine", "Orchid", "Signal", "Paradise", "Thunder", "Velvet", "Compass"];
            db.AddRange(Enumerable.Range(0, 20_000).Select(n => new Known { Id = $"m-{600_000 + n}", Kind = TitleKind.Movie, Name = $"{some[n % 18]} {some[n / 18 % 18]} of the {some[n / 324 % 18]} {n}", Year = 1950 + n % 70, At = DateTimeOffset.UtcNow }));
            return await db.SaveChangesAsync();
        });
        await Ask(aron, "lantern thief");
        Assert.InRange((await Quickest.Of(TimeSpan.FromSeconds(1.5), () => Ask(aron, "velvte compas", "&exact=true"))).TotalMilliseconds, 0, 1500);
    }
}
