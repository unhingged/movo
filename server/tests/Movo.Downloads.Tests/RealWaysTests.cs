using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>What the real SABnzbd 5.2.0 and Jellyfin 12.4 do, and the made-up ones didn't until they were tried on 27 December 2026.</summary>
public class RealWaysTests
{
    const string Lives = "m-666277", Release = "Past.Lives.2023.1080p.WEB-DL-ONE";

    static Task<string> Usenet(Home home, string release) => home.With<IDownloads, string>(d => d.Start(new(Protocol.Usenet, release, Sabnzbd.TestFile(), null, null), new("r1", Titles.Of(Lives), [], [])));

    [Fact]
    public async Task An_NZB_that_SABnzbd_turns_away_is_the_release_and_not_the_app()
    {
        await using var home = await Home.Open(usenet: true);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var no = await Assert.ThrowsAsync<Problem>(() => Usenet(home, $"{Release}-BAD"));
        Assert.Equal(("not-an-nzb", "SABnzbd can't use this file"), (no.Code, no.Message.Split('.')[0]));
        Assert.Empty(await home.Jobs());
        Assert.All(await nora.Send("GET", "/api/clients").Read<AppView[]>(), a => Assert.True(a.Answers));

        // The same when it had to wait first: it fails, and Requests hears it
        const string id = "waited";
        await home.Do<Db>(async db => { db.Add(new Job { Id = id, RequestId = "r1", Name = $"{Release}-BAD", Title = Titles.Of(Lives), Protocol = Protocol.Usenet, App = AppKind.Sabnzbd, File = Sabnzbd.TestFile(), Stage = Stage.Sending, At = home.Clock.Now, MovedAt = home.Clock.Now }); await db.SaveChangesAsync(); });
        await home.Round();
        Assert.Equal(Stage.Failed, (await home.Job(id)).Stage);
        Assert.Equal(id, Assert.Single(home.Said.OfType<DownloadFailed>()).DownloadId);
    }

    [Theory, InlineData("film.mkv"), InlineData("film.mkv,film.nfo"), InlineData("film.mkv,film.nfo,Subs/eng.srt"), InlineData("deep/deeper/film.mkv"), InlineData("film.mkv,deep/Sample/sample.mkv")]
    public async Task Nothing_empty_stays_behind_in_the_folder_of_Usenet(string files)
    {
        await using var home = await Home.Open(usenet: true);
        home.Usenet.Brings = name => files.Split(',').ToDictionary(f => f.Replace("film", name), f => f.Contains("film.mkv") ? FakeFilm.Matroska(106, ["eng"]) : new byte[] { 1 });
        var own = Path.Combine(home.Root, "sab", "finished", "movo");
        // Somebody else's empty folder isn't movo's to delete
        var theirs = Directory.CreateDirectory(Path.Combine(own, "Mine")).FullName;
        var id = await Usenet(home, Release);
        for (var i = 0; i < 6; i++) await home.Round();
        await home.Settled();
        Assert.Equal((Stage.Landed, false), ((await home.Job(id)).Stage, (await home.Job(id)).InApp));
        Assert.Contains("Movies/Past Lives (2023)/Past Lives (2023).mkv", home.InLibrary);
        Assert.Equal([theirs], Directory.EnumerateFileSystemEntries(own));
    }

    [Theory]
    [InlineData(8080, "sabnzbd", new[] { "sabnzbd" }), InlineData(8085, "sabnzbd", new[] { "sabnzbd" }), InlineData(8080, "qbittorrent", new[] { "qbittorrent" }), InlineData(8096, "jellyfin", new[] { "jellyfin" })]
    public async Task Finds_each_program_at_the_ports_it_has(int port, string program, string[] found)
    {
        // One program is there, and it answers only to its own question
        async Task<IReadOnlyList<string>> Look(string name, AppKind? kind) => kind is { } k ? await Finder.Look(k, at => Task.FromResult(name == program && at.EndsWith($"localhost:{port}", StringComparison.Ordinal))) : await Finder.Look("jellyfin", [8096], at => Task.FromResult(name == program && at.EndsWith($"localhost:{port}", StringComparison.Ordinal)));
        foreach (var (name, kind) in new (string, AppKind?)[] { ("sabnzbd", AppKind.Sabnzbd), ("qbittorrent", AppKind.QBittorrent), ("jellyfin", null) })
            Assert.Equal(found.Contains(name) ? [$"http://localhost:{port}"] : [], await Look(name, kind));
    }

    [Fact]
    public async Task Each_app_is_known_by_its_own_answer_at_a_port_they_share()
    {
        // As the real ones answer the question for the other: SABnzbd sends the browser to its page, and qBittorrent knows no such address
        var sab = new Answers((path, _) => path.StartsWith("/api?mode=version", StringComparison.Ordinal) ? (200, """{"version": "5.2.0"}""") : (302, ""));
        var torrents = new Answers((path, _) => path == "/api/v2/app/version" ? (403, "Forbidden") : (404, "Not Found"));
        Assert.Equal((true, false, true, false), (await sab.Answers(AppKind.Sabnzbd, "http://x:8080"), await sab.Answers(AppKind.QBittorrent, "http://x:8080"), await torrents.Answers(AppKind.QBittorrent, "http://x:8080"), await torrents.Answers(AppKind.Sabnzbd, "http://x:8080")));
    }

    sealed class Answers(Func<string, HttpMethod, (int, string)> say) : AppDoor
    {
        public override HttpMessageHandler Handler(AppKind kind) => new Say(say);
        sealed class Say(Func<string, HttpMethod, (int, string)> say) : HttpMessageHandler
        {
            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
            {
                var (status, text) = say(request.RequestUri!.PathAndQuery, request.Method);
                return Task.FromResult(new HttpResponseMessage((System.Net.HttpStatusCode)status) { Content = new StringContent(text) });
            }
        }
    }

    [Fact]
    public async Task Jellyfin_whose_own_setup_isnt_finished_says_so()
    {
        await using var home = await Home.Open();
        home.Jellyfin.Fresh = true;
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var trial = await nora.Send("POST", "/api/player/try", new PlayerSignIn("http://jelly:8096", "Nora", "right", null)).Read<PlayerTrial>();
        Assert.Equal(("setup", "Jellyfin's own setup isn't finished. Open http://jelly:8096 in a browser and go through it, then test again."), (trial.Trial.Problem?.Code, trial.Trial.Problem?.Message));
        Assert.Equal("setup", (await nora.Send("POST", "/api/player/quick", new PlayerSignIn("http://jelly:8096", null, null, null)).Problem()).Code);
        home.Jellyfin.Fresh = false;
        Assert.Null((await nora.Send("POST", "/api/player/try", new PlayerSignIn("http://jelly:8096", "Nora", "right", null)).Read<PlayerTrial>()).Trial.Problem);
    }

    /// <summary>movo's own way to Jellyfin is often one that no browser can take. The sentence has the address of whoever asks, or none.</summary>
    [Theory]
    [InlineData(true, "http://jellyfin:8096", "192.168.1.20:6686", "http://192.168.1.20:8096")]
    [InlineData(true, "http://host.docker.internal:8096", "localhost:6686", "http://localhost:8096")]
    [InlineData(true, "http://192.168.1.5:8096", "movo.example", "http://192.168.1.5:8096")]
    [InlineData(false, "http://nas:8096", "localhost:6686", "http://nas:8096")]
    [InlineData(true, "http://jellyfin:8096", "evil.example@192.168.1.20:6686", "Jellyfin")]
    [InlineData(true, "http://jellyfin:8096", null, "Jellyfin")]
    public async Task The_sentence_about_its_setup_has_an_address_that_opens(bool boxed, string jellyfin, string? movo, string opens)
    {
        await using var home = await Home.Open(boxed: boxed);
        home.Jellyfin.Fresh = true;
        var said = await home.With<IServiceProvider, string?>(async s =>
        {
            var context = new DefaultHttpContext { Request = { Method = "POST", Scheme = "http" } };
            if (movo is not null) context.Request.Headers.Host = movo;
            var open = s.GetRequiredService<IHttpContextAccessor>();
            open.HttpContext = context;
            try { return (await s.GetRequiredService<Jellyfin>().Connect(new(jellyfin, "Nora", "right", null), movo, _ => Task.FromResult(false), default)).Trial.Problem?.Message; }
            finally { open.HttpContext = null; }
        });
        Assert.Equal($"Jellyfin's own setup isn't finished. Open {opens} in a browser and go through it, then test again.", said);
    }

    // ---------- Jellyfin after a film landed ----------

    static async Task<HttpClient> Jelly(Home home, string address = "http://jellyfin:8096")
    {
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var trial = await nora.Send("POST", "/api/player/try", new PlayerSignIn(address, "Nora", "right", null)).Read<PlayerTrial>();
        await nora.Send("PUT", "/api/player", new PlayerSave(trial.Ticket!, [.. trial.Libraries.Where(l => l.On).Select(l => l.Id)])).Read<string>();
        return nora;
    }

    static Task Film(Home home) => home.Arrives(Lives, Release, new() { [$"{Release}.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
    static Task<string?> Link(Home home) => home.With<IPlayer, string?>(p => p.LinkTo(Lives));

    [Fact]
    public async Task A_library_that_was_empty_is_read_once_and_then_the_usual_message_works()
    {
        await using var home = await Home.Open();
        var shown = home.Jellyfin.Items.ToArray();
        home.Jellyfin.Items.Clear();
        (home.Jellyfin.Skipped[home.Jellyfin.Movies], home.Jellyfin.Skipped[home.Jellyfin.Series]) = (true, true);
        await Jelly(home);
        await Film(home);
        Assert.Equal((1, 0), (home.Jellyfin.LookedAtAll, home.Jellyfin.Heard.Count));
        home.Jellyfin.Items.AddRange(shown);
        await home.Do<Jellyfin>(j => j.Changed([Path.Combine(home.Movies, "Past Lives (2019)", "Past Lives (2019).mkv")], [], default));
        Assert.Equal((1, 1), (home.Jellyfin.LookedAtAll, home.Jellyfin.Heard.Count));
    }

    [Fact]
    public async Task An_empty_library_that_the_file_isnt_in_changes_nothing()
    {
        await using var home = await Home.Open();
        home.Jellyfin.Items.RemoveAll(i => i.Kind == "Series");
        home.Jellyfin.Skipped[home.Jellyfin.Series] = true;
        await Jelly(home);
        await Film(home);
        Assert.Equal((0, 1), (home.Jellyfin.LookedAtAll, home.Jellyfin.Heard.Count));
    }

    [Fact]
    public async Task A_Jellyfin_that_doesnt_say_what_it_has_still_hears_about_the_film()
    {
        await using var home = await Home.Open();
        home.Jellyfin.Lists = false;
        await Jelly(home);
        await Film(home);
        // It may be skipping the folder, so it looks at everything
        Assert.Equal((1, 0), (home.Jellyfin.LookedAtAll, home.Jellyfin.Heard.Count));
        Assert.Empty((await home.With<Settings, PlayerNews>(s => s.Get<PlayerNews>())).Here);
        Assert.Contains("id=a1&", await Link(home));

        // Away is something else: then the news waits
        home.Jellyfin.Away = true;
        await home.Do<Jellyfin>(j => j.Changed([Path.Combine(home.Movies, "A", "A.mkv")], [], default));
        Assert.Single((await home.With<Settings, PlayerNews>(s => s.Get<PlayerNews>())).Here);
    }

    [Fact]
    public async Task One_folder_that_works_doesnt_hide_one_that_was_empty()
    {
        await using var home = await Home.Open();
        home.Jellyfin.Items.RemoveAll(i => i.Kind == "Movie");
        home.Jellyfin.Skipped[home.Jellyfin.Movies] = true;
        await Jelly(home);
        await home.Do<Jellyfin>(j => j.Changed([Path.Combine(home.Movies, "A", "A.mkv"), Path.Combine(home.Series, "B", "Season 01", "B S01E01.mkv")], [], default));
        Assert.Equal((1, 0), (home.Jellyfin.LookedAtAll, home.Jellyfin.Heard.Count));
    }

    [Fact]
    public async Task A_second_folder_that_was_empty_is_read_once_too()
    {
        // The library has films, so how many there are says nothing about this folder
        await using var home = await Home.Open();
        (home.Jellyfin.Movies, home.Jellyfin.MoreMovies) = ("/data/Films", "/data/Movies");
        home.Jellyfin.Skipped["/data/Movies"] = true;
        await Jelly(home);
        await Film(home);
        Assert.Equal((1, 0), (home.Jellyfin.LookedAtAll, home.Jellyfin.Heard.Count));
        home.Jellyfin.Items.Add(("a9", "Movie", "Past Lives", 2023, null));
        home.Jellyfin.Paths["a9"] = "/data/Movies/Past Lives (2023)/Past Lives (2023).mkv";
        foreach (var name in new[] { "A", "B" }) await home.Do<Jellyfin>(j => j.Changed([Path.Combine(home.Movies, name, $"{name}.mkv")], [], default));
        Assert.Equal((1, 2), (home.Jellyfin.LookedAtAll, home.Jellyfin.Heard.Count));
        // Once movo knows that something is in there, it doesn't ask for everything again
        Assert.Equal(2, home.Jellyfin.Asked.Count(a => a == "GET /Items"));
    }

    [Theory]
    // In a container these names lead nowhere for people
    [InlineData(true, "http://jellyfin:8096", "192.168.1.20:6686", "http://192.168.1.20:8096")]
    [InlineData(true, "http://jellyfin:8096", "movo.example", "http://movo.example:8096")]
    // Set up on the server itself and never opened at home: the button is there all the same
    [InlineData(true, "http://jellyfin:8096", "localhost:6686", "http://localhost:8096")]
    [InlineData(true, "http://jellyfin:8096", "127.0.0.1:6686", "http://127.0.0.1:8096")]
    [InlineData(true, "http://host.docker.internal:8099/jelly", "nas.local:6686", "http://nas.local:8099/jelly")]
    [InlineData(true, "http://jellyfin:8096", "[fd00::5]:6686", "http://[fd00::5]:8096")]
    [InlineData(false, "http://localhost:8096", "192.168.1.20:6686", "http://192.168.1.20:8096")]
    // These people can open themselves. Without a container, a name without a dot is one of the home network
    [InlineData(true, "http://192.168.1.30:8096", "192.168.1.20:6686", "http://192.168.1.30:8096")]
    [InlineData(true, "https://films.example", "192.168.1.20:6686", "https://films.example")]
    [InlineData(false, "http://nas:8096", "192.168.1.20:6686", "http://nas:8096")]
    public async Task The_link_opens_for_whoever_presses_it(bool boxed, string jellyfin, string movo, string link)
    {
        await using var home = await Home.Open(boxed: boxed);
        var nora = await Jelly(home);
        await home.Set<SavedPlayer>(s => s.Address = jellyfin);
        await home.Do<PlayerState>(s => { s.Links[Lives] = ("a1", home.Clock.Now); return Task.CompletedTask; });
        Assert.StartsWith($"{link}/web/#/details?id=a1&", await Open(home, "GET", movo));

        // What the owner typed is stronger
        await nora.Send("PATCH", "/api/player", new PlayerChange(null, "https://watch.example")).Read<string>();
        Assert.StartsWith("https://watch.example/web/", await Open(home, "GET", movo));
    }

    /// <summary>As the title page asks for it: with the address that the browser of this person says.</summary>
    static Task<string?> Open(Home home, string method, string? host) => home.With<IServiceProvider, string?>(async s =>
    {
        var context = new DefaultHttpContext { Request = { Method = method, Scheme = "http" } };
        if (host is not null) context.Request.Headers.Host = host;
        var open = s.GetRequiredService<IHttpContextAccessor>();
        open.HttpContext = context;
        try { return await s.GetRequiredService<IPlayer>().LinkTo(Lives); }
        finally { open.HttpContext = null; }
    });

    [Theory]
    [InlineData("evil.example@192.168.1.20:6686"), InlineData("192.168.1.20:6686/x"), InlineData("a b"), InlineData("evil.example#"), InlineData("evil.example?x"), InlineData("\"><script>"), InlineData(""), InlineData(null), InlineData("evil.example\\x")]
    public async Task An_address_that_isnt_one_never_gets_into_a_link(string? host)
    {
        await using var home = await Home.Open(boxed: true);
        await Jelly(home);
        Assert.Null(await Open(home, "GET", host));
    }

    sealed class Addresses { public string? Home { get; set; } }

    [Fact]
    public async Task A_message_takes_the_address_at_home_and_never_the_one_somebody_pressed_at()
    {
        await using var home = await Home.Open(boxed: true);
        await Jelly(home);
        // Nobody opened movo at home yet, so there is no link in place of one that leads to nothing
        Assert.Null(await Link(home));
        Assert.Null(await Open(home, "POST", "evil.example"));
        await home.Set<ServerInfo>(s => s.Address = "https://movo.example");
        await home.Set<Addresses>(a => a.Home = "http://192.168.1.20:6686");
        Assert.StartsWith("http://192.168.1.20:8096/web/", await Link(home));
        Assert.StartsWith("http://192.168.1.20:8096/web/", await Open(home, "POST", "evil.example"));
        Assert.StartsWith("http://10.0.0.7:8096/web/", await Open(home, "GET", "10.0.0.7:6686"));
    }

    [Theory]
    // Its own name for the file is the same as movo's, or it sees the folder somewhere else, also on Windows
    [InlineData("/media/Movies/Past Lives (2023)/Past Lives (2023).mkv", true), InlineData("/films/Past Lives (2023)/Past Lives (2023).mkv", true), InlineData("D:\\Films\\Past Lives (2023)\\Past Lives (2023).mkv", true)]
    [InlineData("/media/Movies/Past Lives (2023)/Past Lives (2023) - 4K.mkv", false), InlineData("/media/Movies/Other/Something.mkv", false)]
    public async Task A_film_that_Jellyfin_doesnt_recognise_is_found_by_its_file(string path, bool found)
    {
        await using var home = await Home.Open();
        home.Jellyfin.Items.Clear();
        home.Jellyfin.Items.Add(("u1", "Movie", "Past Lives (2023)", 2023, null));
        home.Jellyfin.Paths["u1"] = path;
        await Jelly(home);
        await Film(home);
        Assert.Equal(found, await Link(home) is { } link && link.Contains("id=u1&"));
    }

    [Fact]
    public async Task Two_files_with_the_same_end_are_only_told_apart_by_the_whole_path()
    {
        await using var home = await Home.Open();
        home.Jellyfin.Items.Clear();
        home.Jellyfin.Items.AddRange([("u1", "Movie", "Past Lives (2023)", 2023, null), ("u2", "Movie", "Past Lives (2023)", 2023, null)]);
        (home.Jellyfin.Paths["u1"], home.Jellyfin.Paths["u2"]) = ("/a/Past Lives (2023)/Past Lives (2023).mkv", "/b/Past Lives (2023)/Past Lives (2023).mkv");
        await Jelly(home);
        await Film(home);
        Assert.Null(await Link(home));
        home.Jellyfin.Paths["u2"] = home.Library.Holdings[Lives].Files[0].Path;
        await home.Do<PlayerState>(s => { s.Links.Clear(); return Task.CompletedTask; });
        Assert.Contains("id=u2&", await Link(home));
    }

    [Fact]
    public async Task A_series_that_Jellyfin_doesnt_recognise_is_found_by_its_folder()
    {
        await using var home = await Home.Open();
        var title = Titles.Of("s-95480");
        home.Jellyfin.Items.Clear();
        home.Jellyfin.Items.AddRange([("s1", "Series", $"{title.Name} again", 1990, null), ("s2", "Series", $"{title.Name} by its folder", 1991, null)]);
        (home.Jellyfin.Paths["s1"], home.Jellyfin.Paths["s2"]) = ("/tv/Another", "/tv/Own Name");
        home.Library.Holdings[title.Id] = new(title.Id, [new(Path.Combine(home.Series, "Own Name", "Season 01", "e1.mkv"), 1, new Names().Read("Slow.Horses.S01E01"), [new(1, 1)])]);
        await Jelly(home);
        Assert.Contains("id=s2&", await home.With<IPlayer, string?>(p => p.LinkTo(title.Id)));
    }

    [Fact]
    public async Task Theres_no_link_to_a_file_that_was_just_replaced()
    {
        await using var home = await Home.Open();
        await Jelly(home);
        await Film(home);
        var file = home.Library.Holdings[Lives].Files[0].Path;
        home.Jellyfin.Paths["a1"] = "/media/Movies/Past Lives (2023)/Past Lives (2023) - 720p.mkv";
        Assert.Contains("id=a1&", await Link(home));
        // Jellyfin waits a minute before it looks, and shows the old one until then
        var old = Path.Combine(Path.GetDirectoryName(file)!, "Past Lives (2023) - 720p.mkv");
        await home.Do<Jellyfin>(j => j.Changed([file], [old], default));
        Assert.Null(await Link(home));
        home.Jellyfin.Items.Add(("a9", "Movie", "Past Lives", 2023, "666277"));
        home.Jellyfin.Paths["a9"] = "/media/Movies/Past Lives (2023)/Past Lives (2023).mkv";
        home.Clock.Now += TimeSpan.FromSeconds(31);
        Assert.Contains("id=a9&", await Link(home));
    }
}
