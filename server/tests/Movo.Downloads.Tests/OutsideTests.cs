using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>SABnzbd and Jellyfin, against made-up ones that answer like their documentation says.</summary>
public class OutsideTests
{
    static async Task<string> Refusal(Func<Task> run) => (await Assert.ThrowsAsync<Problem>(run)).Code;

    [Fact]
    public async Task SABnzbd_gets_its_own_category_and_nothing_else_is_touched()
    {
        var sab = new FakeSabnzbd { Folder = Directory.CreateTempSubdirectory("movo-sab-").FullName, Calls = "/config" };
        sab.Jobs["theirs"] = new() { Id = "theirs", Name = "Mine", Category = "tv" };
        var (app, facts) = await Sabnzbd.Connect("http://sab:8085", FakeSabnzbd.Key, Home.Serve(sab));
        using var _ = app;
        Assert.Equal(("5.2.0", "/config/finished/movo", "/config/unfinished"), (facts.Version, facts.Finished, facts.Unfinished));
        Assert.Equal("movo", sab.Categories["movo"]);
        Assert.Empty(await app.List());
        foreach (var run in new Func<Task>[] { () => app.Remove("theirs", true), () => app.Pause("theirs"), () => app.Resume("theirs"), () => app.Retry("theirs") }) Assert.Equal("not-ours", await Refusal(run));

        var give = new Handover("Film.movo-abc", Sabnzbd.TestFile(), null, [], null, null, false);
        var id = await app.Add(give);
        await app.Pause(id);
        Assert.Equal(id, await app.Add(give));
        Assert.Equal("paused", Assert.Single(await app.List()).State);
        await app.Resume(id);
        Assert.Equal(("getting", 250), Assert.Single(await app.List()) is var d ? (d.State, d.SecondsLeft) : default);
        await app.List();
        await app.List();
        var done = Assert.Single(await app.List());
        Assert.Equal(("done", "/config/finished/movo/Film.movo-abc/Film.mkv"), (done.State, done.Folder));
        await app.Remove(id, true);
        Assert.Equal(["theirs"], sab.Jobs.Keys);
        Directory.Delete(sab.Folder, true);
    }

    [Theory, InlineData("", "refused"), InlineData("wrong", "refused"), InlineData(FakeSabnzbd.AddKey, "refused")]
    public async Task SABnzbd_says_what_is_wrong_with_a_key(string key, string code) => Assert.Equal(code, await Refusal(() => Sabnzbd.Connect("http://sab", key, Home.Serve(new FakeSabnzbd()))));

    [Theory]
    [InlineData("<html>Access denied - Hostname verification failed: https://sabnzbd.org/hostname-check</html>", "host"), InlineData("<html>a router</html>", "not-sabnzbd"), InlineData("{}", "not-sabnzbd")]
    public async Task SABnzbd_explains_why_it_does_not_work(string answer, string code) => Assert.Equal(code, await Refusal(() => Sabnzbd.Connect("http://sab", "k", new Fake((_, _) => Fake.Say(answer)))));

    [Fact]
    public async Task SABnzbd_with_locked_settings_says_so() => Assert.Equal("locked", await Refusal(() => Sabnzbd.Connect("http://sab", FakeSabnzbd.Key, Home.Serve(new FakeSabnzbd { Locked = true }))));

    [Fact]
    public async Task The_key_is_never_in_an_address()
    {
        var fake = new Fake((_, _) => Fake.Say("""{"version":"5.2.0"}"""));
        await Assert.ThrowsAsync<Problem>(() => Sabnzbd.Connect("http://sab", "verysecret", fake));
        Assert.All(fake.Asked, a => Assert.DoesNotContain("verysecret", a.At.ToString()));
    }

    // SABnzbd makes the folder of a category with its first download, so it can be missing
    [Theory, InlineData(true), InlineData(false)]
    public async Task Connects_SABnzbd_finds_its_folder_and_keeps_the_key_locked(bool there)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var ours = Path.Combine(home.Usenet.Folder, "finished", "movo");
        var mine = there ? ours : Path.GetDirectoryName(ours)!;
        Directory.CreateDirectory(mine);
        var sign = new AppSignIn("sab:8085", null, null, FakeSabnzbd.Key);
        var trial = await nora.Send("POST", "/api/clients/sabnzbd/try", sign).Read<AppTrial>();
        Assert.Null(trial.Trial.Problem);
        Assert.Equal("/config/finished/movo", trial.Theirs);

        var wrong = await nora.Send("POST", "/api/clients/sabnzbd/folder", new FolderTry(sign, trial.Theirs!, home.Finished)).Read<AppTrial>();
        Assert.Equal(("other-folder", "ours"), (wrong.Trial.Problem!.Code, wrong.Trial.Problem.Field));
        var right = await nora.Send("POST", "/api/clients/sabnzbd/folder", new FolderTry(sign, trial.Theirs!, mine)).Read<AppTrial>();
        Assert.Null(right.Trial.Problem);
        Assert.Equal((ours, true), (right.Ours, right.Linked));
        Assert.Empty(home.Usenet.Jobs);
        Assert.Empty(Directory.GetFiles(ours));

        await nora.Send("PUT", "/api/clients/sabnzbd", new FolderTry(sign, trial.Theirs!, ours)).Read<string>();
        var view = Assert.Single(await nora.Send("GET", "/api/clients").Read<IReadOnlyList<AppView>>(), a => a.Kind is AppKind.Sabnzbd);
        Assert.Equal(("SABnzbd", true, "5.2.0"), (view.Name, view.UsesKey, view.Version));
        await home.Do<Settings>(async s => Assert.DoesNotContain(FakeSabnzbd.Key, System.Text.Json.JsonSerializer.Serialize(await s.Get<SavedApps>())));
        Assert.DoesNotContain(FakeSabnzbd.Key, await nora.Send("GET", "/api/clients").Read<string>());

        // Testing again without typing the key uses the one movo has
        Assert.Null((await nora.Send("POST", "/api/clients/sabnzbd/try", new AppSignIn("sab:8085", null, null, null)).Read<AppTrial>()).Trial.Problem);
        await nora.Send("DELETE", "/api/clients/sabnzbd").Read<string>();
        Assert.Single(await nora.Send("GET", "/api/clients").Read<IReadOnlyList<AppView>>());
    }

    [Fact]
    public async Task Testing_an_app_again_does_not_ask_for_the_folder_movo_has()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var own = Directory.CreateDirectory(Path.Combine(home.App.Folder, "a", "b", "Nobody guesses this")).FullName;
        home.Torrents.Real = path => own + path["/downloads".Length..];
        await home.Set<SavedApps>(a => a.All[0] = a.All[0] with { Ours = own });
        var trial = await nora.Send("POST", "/api/clients/qbittorrent/try", new AppSignIn("http://qb:8080", "admin", null, null)).Read<AppTrial>();
        Assert.Null(trial.Trial.Problem);
        Assert.Equal(own, trial.Ours);

        // It saves somewhere else now, so the old folder doesn't count any more
        await home.Set<SavedApps>(a => a.All[0] = a.All[0] with { Theirs = "/elsewhere" });
        Assert.Null((await nora.Send("POST", "/api/clients/qbittorrent/try", new AppSignIn("http://qb:8080", "admin", null, null)).Read<AppTrial>()).Ours);
    }

    [Fact]
    public async Task The_temporary_folder_is_tested_before_it_is_used()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Task<Trial> Try(string path, string? theirs = null) => nora.Send("POST", "/api/files/places/try", new PlaceTry("unfinished", path, theirs)).Read<Trial>();
        var folder = Path.Combine(home.Root, "unfinished");
        Assert.Equal("folder", (await Try(Path.Combine(folder, "deep"))).Problem?.Code);
        Assert.Equal("inside", (await Try(Path.Combine(home.Movies, "x"))).Problem?.Code);
        Assert.Equal("same", (await Try(home.Finished)).Problem?.Code);
        var blind = await Try(folder);
        Assert.Equal(("blind", Path.Combine(home.Finished, "unfinished")), (blind.Problem?.Code, blind.Fix));
        Assert.False(Directory.Exists(folder));
        var good = await Try(folder, "/temp");
        Assert.Null(good.Problem);
        Assert.Equal(3, good.Steps.Count);
        var places = await nora.Send("GET", "/api/files/places").Read<PlacesView>();
        Assert.Equal((folder, true, true, true), (places.Unfinished.Path, places.Temp, places.Linked, places.OneDisk));
        await home.Start("m-666277", "Past.Lives.2023");
        Assert.Equal(("/temp", "/downloads"), home.Torrents.Added[0] is var a ? (a.Unfinished, a.Folder) : default);
        Assert.Empty(home.Files(folder));
    }

    [Fact]
    public async Task A_temporary_folder_whose_disk_is_gone_holds_new_downloads_back()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Task<Trial> Try(string path) => nora.Send("POST", "/api/files/places/try", new PlaceTry("unfinished", path, null)).Read<Trial>();
        home.Torrents.Real = path => path == "/downloads" ? home.Finished : path;
        Task<PlacesView> Now() => nora.Send("GET", "/api/files/places").Read<PlacesView>();
        // The disk is connected here, and its folder is on it. Later only the empty place for the disk is left
        var disk = Directory.CreateDirectory(Path.Combine(home.Root, "ssd")).FullName;
        var folder = Path.Combine(disk, "unfinished");
        Assert.Null((await Try(folder)).Problem);
        Assert.Null((await Now()).Unfinished.Fault);
        Directory.Delete(folder);

        var gone = (await Now()).Unfinished;
        Assert.Equal(("gone", false, null), (gone.Fault?.Code, gone.There, gone.Free));
        Assert.Contains($"movo can't find {folder}. Connect the disk again, or choose another folder.", gone.Fault!.Text);
        var id = await home.Start("m-666277", "Past.Lives.2023");
        await home.Round();
        Assert.Equal((Stage.Sending, StuckCode.Space), ((await home.Job(id)).Stage, (await home.Job(id)).Stuck));
        Assert.Equal("gone", (await Try(folder)).Problem?.Code);
        Assert.Empty(Directory.EnumerateFileSystemEntries(disk));
        Assert.Empty(home.Torrents.Added);

        // Another folder, and it goes on
        Assert.Null((await Try(Path.Combine(home.Root, "unfinished"))).Problem);
        Assert.Null((await Now()).Unfinished.Fault);
        for (var i = 0; i < 3; i++) await home.Round();
        Assert.Equal(Path.Combine(home.Root, "unfinished"), Assert.Single(home.Torrents.Added).Unfinished);
        Assert.Empty(Directory.EnumerateFileSystemEntries(disk));
    }

    [Theory, InlineData("incomplete", null), InlineData("away/incomplete", "gone")]
    public async Task The_folder_SABnzbd_has_yet_to_make_is_no_disk_that_is_gone(string folder, string? fault)
    {
        await using var home = await Home.Open(usenet: true);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var sab = Directory.CreateDirectory(Path.Combine(home.Root, "sab", "finished", "movo")).FullName;
        home.Usenet.Unfinished = $"/config/finished/movo/{folder}";
        var now = (await nora.Send("GET", "/api/files/places").Read<PlacesView>()).Usenet!;
        Assert.Equal((Path.Combine(sab, folder), false, fault, fault is null), (now.Path, now.There, now.Fault?.Code, now.Free > 0));
        Assert.Empty(home.Files(sab));
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task Folders_can_be_chosen_before_a_download_app_is_there(bool seen)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.Set<SavedApps>(a => a.All = []);
        Task<PlacesView> Now() => nora.Send("GET", "/api/files/places").Read<PlacesView>();
        Task<Trial> Try(string what, string path) => nora.Send("POST", "/api/files/places/try", new PlaceTry(what, path, null)).Read<Trial>();

        // What movo would take lies next to the library, and looking at the page writes nothing
        var before = await Now();
        Assert.Equal((home.Finished, true, null), (before.Finished.Path, before.Linked, before.TorrentApp));
        Assert.Equal(Path.Combine(home.Root, "unfinished"), before.Suggested);
        var (done, temp) = (Path.Combine(home.Root, "ready"), Path.Combine(home.Root, "half"));
        Assert.Equal(["Put a small test file in " + done, $"Put it in {home.Movies} too"], (await Try("finished", done)).Steps.Select(s => s.Text));
        Assert.Equal(["Put a small test file in " + temp, "Move it to " + done], (await Try("unfinished", temp)).Steps.Select(s => s.Text));
        Assert.Equal("same", (await Try("unfinished", done)).Problem?.Code);
        Assert.Equal((done, temp, true), (await Now()) is var p ? (p.Finished.Path, p.Unfinished.Path, p.Temp) : default);

        // qBittorrent comes. It knows the finished folder as /ready, and the temporary one only when seen
        home.Torrents.Real = path => path == "/downloads" ? home.Finished : path == done ? done : path == temp && seen ? temp : "/nowhere";
        var sign = new AppSignIn("http://qb:8080", "admin", "right", null);
        var app = await nora.Send("POST", "/api/clients/qbittorrent/try", sign).Read<AppTrial>();
        Assert.Equal((done, done), (app.Theirs, app.Ours));
        await nora.Send("PUT", "/api/clients/qbittorrent", new FolderTry(sign, app.Theirs!, app.Ours!)).Read<string>();
        var after = await Now();
        Assert.Equal((done, temp, seen ? null : "blind"), (after.Finished.Path, after.Unfinished.Path, after.Unfinished.Fault?.Code));
        await home.Start("m-666277", "Past.Lives.2023");
        Assert.Equal((seen ? temp : null, done), home.Torrents.Added[0] is var a ? (a.Unfinished, a.Folder) : default);
        Assert.Empty(home.Files(done));
        Assert.Empty(home.Files(temp));

        // Disconnected and connected again: the choice stays
        await nora.Send("DELETE", "/api/clients/qbittorrent").Read<string>();
        Assert.Equal((done, temp), (await Now()) is var last ? (last.Finished.Path, last.Unfinished.Path) : default);
    }

    // ---------- Jellyfin ----------

    static async Task<HttpClient> Connected(Home home, PlayerSignIn? with = null)
    {
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var trial = await nora.Send("POST", "/api/player/try", with ?? new("http://jelly:8096/web/#/home", "Nora", "right", null)).Read<PlayerTrial>();
        Assert.Null(trial.Trial.Problem);
        // Nothing counts before somebody chose the libraries
        Assert.False((await nora.Send("GET", "/api/player").Read<PlayerView>()).Connected);
        var save = new PlayerSave(trial.Ticket!, [.. trial.Libraries.Where(l => l.On).Select(l => l.Id)]);
        await nora.Send("PUT", "/api/player", save).Read<string>();
        Assert.Equal("old", (await nora.Send("PUT", "/api/player", save).Problem()).Code);
        return nora;
    }

    [Fact]
    public async Task Signs_in_to_Jellyfin_once_and_keeps_only_a_key()
    {
        await using var home = await Home.Open();
        var nora = await Connected(home);
        Assert.Empty(home.Jellyfin.Tokens);
        var key = Assert.Single(home.Jellyfin.Keys).Key;
        var said = await nora.Send("GET", "/api/player").Read<string>();
        Assert.DoesNotContain(key, said);
        var view = await nora.Send("GET", "/api/player").Read<PlayerView>();
        Assert.Equal((true, true, "Living room", "http://jelly:8096", 3), (view.Connected, view.Answers, view.Name, view.Address, view.Libraries.Count));
        Assert.Equal(["Movies", "Series"], view.Libraries.Where(l => l.On).Select(l => l.Name));
        var again = await nora.Send("POST", "/api/player/try", new PlayerSignIn("jelly:8096", "Nora", "right", null)).Read<PlayerTrial>();
        Assert.Equal(["Reach the address", "Sign in once", "Get a key of its own", "Read the libraries"], again.Trial.Steps.Select(s => s.Text));
        Assert.DoesNotContain(key, System.Text.Json.JsonSerializer.Serialize(again));
        Assert.Single(home.Jellyfin.Keys);
    }

    [Theory, InlineData("Nora", "wrong", null, "refused"), InlineData("Aron", "right", null, "not-admin"), InlineData(null, null, "abc", "refused"), InlineData(null, null, "a\" b", "refused")]
    public async Task Jellyfin_says_why_it_refuses(string? name, string? password, string? key, string code)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal(code, (await nora.Send("POST", "/api/player/try", new PlayerSignIn("jelly", name, password, key)).Read<PlayerTrial>()).Trial.Problem?.Code);
        Assert.False((await nora.Send("GET", "/api/player").Read<PlayerView>()).Connected);
        Assert.Empty(home.Jellyfin.Tokens);
    }

    [Fact]
    public async Task Quick_Connect_needs_no_password()
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var code = await nora.Send("POST", "/api/player/quick", new PlayerSignIn("jelly", null, null, null)).Read<QuickCode>();
        Assert.Equal("482913", code.Code);
        Assert.Equal(204, (int)(await nora.Send("POST", $"/api/player/quick/{code.Ticket}")).StatusCode);
        Assert.Equal(204, (int)(await nora.Send("POST", $"/api/player/quick/{code.Ticket}")).StatusCode);
        Assert.Null((await nora.Send("POST", $"/api/player/quick/{code.Ticket}").Read<PlayerTrial>()).Trial.Problem);
        Assert.Equal("quick-old", (await nora.Send("POST", $"/api/player/quick/{code.Ticket}").Problem()).Code);
        home.Jellyfin.Quick = false;
        Assert.Equal("quick-off", (await nora.Send("POST", "/api/player/quick", new PlayerSignIn("jelly", null, null, null)).Problem()).Code);
    }

    [Fact]
    public async Task Jellyfin_signs_people_in_but_never_without_a_password()
    {
        await using var home = await Home.Open();
        Assert.Null(await home.With<IPlayer, JellyfinPerson?>(p => p.SignIn("Aron", "right")));
        await Connected(home);
        Assert.Equal(new("j-aron", "Aron"), await home.With<IPlayer, JellyfinPerson?>(p => p.SignIn("Aron", "right")));
        Assert.Empty(home.Jellyfin.Tokens);
        Assert.Null(await home.With<IPlayer, JellyfinPerson?>(p => p.SignIn("Aron", "wrong")));
        Assert.Null(await home.With<IPlayer, JellyfinPerson?>(p => p.SignIn("Old", "right")));
        Assert.Null(await home.With<IPlayer, JellyfinPerson?>(p => p.SignIn("Guest", "")));
        Assert.Equal(["Nora", "Aron", "Guest"], (await home.With<IPlayer, IReadOnlyList<JellyfinPerson>>(p => p.People())).Select(p => p.Name));
        home.Jellyfin.Away = true;
        Assert.Equal("no-answer", await Refusal(() => home.With<IPlayer, JellyfinPerson?>(p => p.SignIn("Aron", "right"))));
    }

    [Fact]
    public async Task Links_to_the_right_title_of_two_with_the_same_name()
    {
        await using var home = await Home.Open();
        Assert.Null(await home.With<IPlayer, string?>(p => p.LinkTo("m-666277")));
        var nora = await Connected(home);
        Assert.Equal("http://jelly:8096/web/#/details?id=a1&serverId=server1", await home.With<IPlayer, string?>(p => p.LinkTo("m-666277")));
        Assert.Null(await home.With<IPlayer, string?>(p => p.LinkTo("m-438631")));
        await nora.Send("PATCH", "/api/player", new PlayerChange(null, "https://watch.example")).Read<string>();
        Assert.StartsWith("https://watch.example/web/", await home.With<IPlayer, string?>(p => p.LinkTo("m-666277")));
    }

    [Fact]
    public async Task Says_where_one_person_is_in_a_series_and_nobody_else()
    {
        await using var home = await Home.Open();
        Task<WatchView?> Of(string person, string title = "s-95480") => home.With<IPlayer, WatchView?>(p => p.PlaceIn(title, person));
        Assert.Null(await Of("j-aron"));
        await Connected(home);
        // Jellyfin calls the first episode next for somebody who never began
        Assert.Null(await Of("j-aron"));
        home.Jellyfin.Places[("j-nora", "b1")] = (new(2, 3), 40.6, [new(1, 1), new(2, 1), new(2, 2)]);
        Assert.Null(await Of("j-aron"));
        var nora = (await Of("j-nora"))!;
        Assert.Equal((new EpisodeRef(2, 3), 40, "http://jelly:8096/web/#/details?id=b1-2-3&serverId=server1"), (nora.Next, nora.Percent, nora.Link));
        Assert.Equal([new(1, 1), new(2, 1), new(2, 2)], nora.Seen);
        // In the middle of the very first one is a place too
        home.Jellyfin.Places[("j-aron", "b1")] = (new(1, 1), 12, []);
        Assert.Equal((new EpisodeRef(1, 1), 12), ((await Of("j-aron"))!.Next, (await Of("j-aron"))!.Percent));
        // An account that Jellyfin doesn't have any more, and a title it doesn't have
        Assert.Equal("not-jellyfin", await Refusal(() => Of("j-gone")));
        Assert.Null(await Of("j-nora", "s-1"));
        home.Jellyfin.Away = true;
        Assert.Equal("no-answer", await Refusal(() => Of("j-nora")));
    }

    [Theory, InlineData(true), InlineData(false)]
    public async Task Jellyfin_hears_about_a_new_file_by_its_own_name_for_it(bool knows)
    {
        await using var home = await Home.Open();
        home.Jellyfin.Movies = knows ? "/data/Movies" : "/data/Films";
        await Connected(home);
        await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { ["Past.Lives.2023.1080p.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        if (knows) Assert.Equal(("/data/Movies/Past Lives (2023)/Past Lives (2023).mkv", "Created"), Assert.Single(home.Jellyfin.Heard));
        else Assert.Equal((0, 1), (home.Jellyfin.Heard.Count, home.Jellyfin.LookedAtAll));
    }

    [Fact]
    public async Task Jellyfin_hears_later_when_it_was_away()
    {
        await using var home = await Home.Open();
        await Connected(home);
        home.Jellyfin.Away = true;
        await home.Arrives("m-666277", "Past.Lives.2023.1080p", new() { ["Past.Lives.2023.1080p.mkv"] = FakeFilm.Matroska(106, ["eng"]) });
        Assert.Contains(home.Said, s => s is DownloadLanded);
        Assert.Contains(await home.With<IEnumerable<IHealth>, HealthLine[]>(async h => [.. await h.OfType<Health>().Single().Look()]), l => l is { Id: "player", Level: HealthLevel.Broken });
        home.Jellyfin.Away = false;
        await home.Do<Jellyfin>(j => j.Tell(default));
        Assert.Single(home.Jellyfin.Heard);
        await home.Do<Jellyfin>(j => j.Tell(default));
        Assert.Single(home.Jellyfin.Heard);
    }
}
