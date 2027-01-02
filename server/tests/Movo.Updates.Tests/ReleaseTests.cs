using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Keeper;

namespace Movo.Updates.Tests;

/// <summary>A made-up place for releases, with a key of its own.</summary>
public sealed class Shelf : IDisposable
{
    readonly ECDsa key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    readonly string at = Directory.CreateTempSubdirectory("movo-shelf-").FullName;

    public Shelf()
    {
        File.WriteAllText(Path.Combine(at, "movo.pub"), key.ExportSubjectPublicKeyInfoPem());
        Net = new((asked, _) => Files.TryGetValue(asked.RequestUri!.AbsolutePath, out var file) ? new(HttpStatusCode.OK) { Content = new ByteArrayContent(file()) } : new(HttpStatusCode.NotFound));
        Directory.CreateDirectory(Path.Combine(at, "home"));
        File.WriteAllText(Path.Combine(at, "home", "movo.json"), $$"""{"data":"{{at}}/data"}""");
    }

    public Dictionary<string, Func<byte[]>> Files { get; } = [];
    public Fake Net { get; }
    public Home Home => new(Path.Combine(at, "home"));
    public string[] Settings => ["--Outside:Releases", "https://releases.example/latest", "--Updates:Key", Path.Combine(at, "movo.pub"), "--kept", Path.Combine(at, "home")];

    public byte[] Put(string version, string? program = null, Func<Release, Release>? change = null, bool sign = true)
    {
        var zip = new MemoryStream();
        using (var all = new ZipArchive(zip, ZipArchiveMode.Create, true))
        {
            using var to = new StreamWriter(all.CreateEntry(program ?? Home.Program).Open());
            to.Write($"the program {version}");
        }

        var file = zip.ToArray();
        var release = new Release(version, [$"Something new in {version}"], new Dictionary<string, ReleaseFile> { [Releases.System] = new("movo.zip", file.Length, Convert.ToHexString(SHA256.HashData(file))) });
        var says = JsonSerializer.SerializeToUtf8Bytes(change?.Invoke(release) ?? release, Json.Options);
        Files["/latest"] = () => Encoding.UTF8.GetBytes($$"""{ "tag_name": "v{{version}}", "assets": [{{string.Join(",", new[] { "release.json", "release.json.sig", "movo.zip" }.Select(n => $$"""{ "name": "{{n}}", "browser_download_url": "https://releases.example/{{n}}" }"""))}}] }""");
        Files["/release.json"] = () => says;
        var signature = sign ? key.SignData(says, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence) : ECDsa.Create(ECCurve.NamedCurves.nistP256).SignData(says, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        Files["/release.json.sig"] = () => signature;
        Files["/movo.zip"] = () => file;
        return file;
    }

    public Task<TestApp> Movo(params string[] more) => TestApp.Start([new UpdatesModule()], s =>
    {
        s.AddHttpClient(Releases.Client).ConfigurePrimaryHttpMessageHandler(() => Net);
        s.AddSingleton<IBackups>(Backups);
        s.AddSingleton<Heard>().AddSingleton<IHandle<Updated>>(p => p.GetRequiredService<Heard>()).AddSingleton<IHandle<UpdateFailed>>(p => p.GetRequiredService<Heard>()).AddSingleton<IHandle<Started>>(p => p.GetRequiredService<Heard>());
    }, [.. Settings, .. more]);

    public Kept Backups { get; } = new();

    public sealed class Kept : IBackups
    {
        public List<string> Made { get; } = [];
        public Problem? Trouble { get; set; }
        public Task Make(string why, CancellationToken cancel = default) { if (Trouble is not null) throw Trouble; Made.Add(why); return Task.CompletedTask; }
    }

    public void Dispose()
    {
        key.Dispose();
        Directory.Delete(at, true);
    }
}

public sealed class Heard : IHandle<Updated>, IHandle<UpdateFailed>, IHandle<Started>
{
    public List<object> All { get; } = [];
    public Task Handle(Updated e, CancellationToken cancel) => Add(e);
    public Task Handle(UpdateFailed e, CancellationToken cancel) => Add(e);
    public Task Handle(Started e, CancellationToken cancel) => Add(e);
    Task Add(object e) { All.Add(e); return Task.CompletedTask; }
}

public sealed class ReleaseTests : IDisposable
{
    readonly Shelf shelf = new();

    public void Dispose() => shelf.Dispose();

    static IUpdates Of(TestApp app) => app.Services.GetRequiredService<IUpdates>();

    static async Task<UpdateState> Until(TestApp app, Func<UpdateState, bool> there)
    {
        for (var n = 0; n < 1200; n++)
        {
            var state = await Of(app).State();
            if (there(state)) return state;
            await Task.Delay(25);
        }

        throw new TimeoutException("It never came to that.");
    }

    [Fact]
    public async Task Finds_a_newer_version_and_remembers_it()
    {
        await using var app = await shelf.Movo();
        Assert.Null((await Of(app).State()).Newer);
        Assert.Equal((null, null), ((await Of(app).Look()).Newer, (await Of(app).State()).Trouble));
        shelf.Put("99.0.0");
        var state = await Of(app).Look();
        Assert.Equal(("99.0.0", "Something new in 99.0.0", true, null), (state.Newer!.Version, state.Newer.News.Single(), state.ByButton, state.Command));
        Assert.All(shelf.Net.Asked, a => Assert.Equal(("GET", ""), (a.Method, a.At.Query)));
        // The next look fails, and what was known stays
        shelf.Files["/latest"] = () => "<html>"u8.ToArray();
        state = await Of(app).Look();
        Assert.Equal(("99.0.0", true), (state.Newer!.Version, state.Trouble is not null));
        shelf.Put("0.0.1");
        Assert.Null((await Of(app).Look()).Newer);
    }

    [Theory]
    [InlineData("another key")]
    [InlineData("another number")]
    [InlineData("changed list")]
    public async Task A_list_that_movos_makers_did_not_sign_is_ignored(string how)
    {
        shelf.Put("99.0.0", sign: how != "another key");
        if (how is "changed list") { var list = shelf.Files["/release.json"](); shelf.Files["/release.json"] = () => [.. list, (byte)' ']; }
        if (how is "another number") shelf.Files["/latest"] = Replace(shelf.Files["/latest"], "v99.0.0", "v99.0.1");
        await using var app = await shelf.Movo();
        var state = await Of(app).Look();
        Assert.Null(state.Newer);
        Assert.NotNull(state.Trouble);
        await Assert.ThrowsAsync<Problem>(() => Of(app).Start());
    }

    [Fact]
    public async Task Without_the_key_it_asks_nobody()
    {
        shelf.Put("99.0.0");
        await using var app = await TestApp.Start([new UpdatesModule()], s => s.AddHttpClient(Releases.Client).ConfigurePrimaryHttpMessageHandler(() => shelf.Net));
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var settings = scope.ServiceProvider.GetRequiredService<Settings>();
            await settings.Save(new ServerInfo { SetupDone = true });
            await app.Services.GetRequiredService<Updates>().Once(scope.ServiceProvider, default);
        }

        Assert.Equal((false, "This movo can't check for new versions. The list of versions is on GitHub."), ((await Of(app).Look()).CanCheck, (await Of(app).Look()).Trouble));
        // Nothing of it is written down, so the first movo with a key isn't told that it can't
        Assert.Equal((false, null, null), ((await Of(app).State()).CanCheck, (await Of(app).State()).Trouble, (await Of(app).State()).LookedAt));
        Assert.Empty(shelf.Net.Asked);
    }

    static Func<byte[]> Replace(Func<byte[]> file, string a, string b) => () => Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(file()).Replace(a, b));

    [Fact]
    public async Task Backs_up_downloads_and_hands_over()
    {
        shelf.Put("99.0.0");
        await using var app = await shelf.Movo();
        await Of(app).Look();
        await Of(app).Start();
        Assert.Equal("busy", (await Assert.ThrowsAsync<Problem>(() => Of(app).Start())).Code);
        await Until(app, s => s.Step is UpdateStep.Start);
        Assert.Equal(["Before the update"], shelf.Backups.Made);
        Assert.Equal((MovoHost.Version, "99.0.0", Trying.Ready), (shelf.Home.Read().From, shelf.Home.Read().To, shelf.Home.Read().State));
        Assert.Equal("the program 99.0.0", File.ReadAllText(Path.Combine(shelf.Home.Place("99.0.0"), Home.Program)));
        var stopping = app.Services.GetRequiredService<Microsoft.Extensions.Hosting.IHostApplicationLifetime>().ApplicationStopping;
        for (var n = 0; n < 1200 && !stopping.IsCancellationRequested; n++) await Task.Delay(25);
        Assert.True(stopping.IsCancellationRequested);
        Assert.Equal(Ending.HandOver, app.Services.GetRequiredService<Ending>().Code);
    }

    [Theory]
    [InlineData("changed on the way", "isn't what movo's makers signed")]
    [InlineData("longer", "isn't what movo's makers signed")]
    [InlineData("shorter", "isn't what movo's makers signed")]
    [InlineData("leads out", "couldn't be saved")]
    [InlineData("no program", "doesn't look as it should")]
    [InlineData("not for this computer", "no 99.0.0 for this computer")]
    [InlineData("new installer", "needs its own installer")]
    [InlineData("no backup", "The disk is full.")]
    [InlineData("gone", "The download stopped")]
    public async Task What_goes_wrong_before_the_switch_changes_nothing(string how, string says)
    {
        var file = shelf.Put("99.0.0", how switch { "leads out" => "../../out", "no program" => "readme.txt", _ => null }, r => how switch { "new installer" => r with { Keeper = 2 }, "not for this computer" => r with { Files = new Dictionary<string, ReleaseFile>() }, _ => r });
        if (how is "changed on the way") shelf.Files["/movo.zip"] = () => { var other = (byte[])file.Clone(); other[^30] ^= 1; return other; };
        if (how is "longer") shelf.Files["/movo.zip"] = () => [.. file, 1];
        if (how is "shorter") shelf.Files["/movo.zip"] = () => file[..^1];
        if (how is "gone") shelf.Files.Remove("/movo.zip");
        if (how is "no backup") shelf.Backups.Trouble = new("backup", "The backup wasn't made. The disk is full.");
        await using var app = await shelf.Movo();
        await Of(app).Look();
        await Of(app).Start();
        var state = await Until(app, s => s.Step is null && s.Trouble is not null);
        Assert.Contains(says, state.Trouble);
        Assert.Equal((Trying.None, null), (shelf.Home.Read().State, state.Failed));
        Assert.Empty(Directory.Exists(shelf.Home.Versions) ? Directory.GetFileSystemEntries(shelf.Home.Versions) : []);
        Assert.Contains(app.Services.GetRequiredService<Heard>().All, e => e is UpdateFailed { To: "99.0.0" });
        // And it can be tried again
        shelf.Put("99.0.0");
        shelf.Backups.Trouble = null;
        await Of(app).Start();
        await Until(app, s => s.Step is UpdateStep.Start);
    }

    [Fact]
    public async Task Says_once_how_the_update_ended()
    {
        shelf.Home.Write(new(null, "0.1.0", "99.0.0", Trying.Failed, 1, "It didn't answer in time."));
        await using var app = await shelf.Movo();
        shelf.Put("99.0.0");
        var state = await Of(app).Look();
        Assert.Equal(("99.0.0", "It didn't answer in time.", "99.0.0"), (state.Failed, state.Why, state.Newer!.Version));
        async Task Start() => await ActivatorUtilities.CreateInstance<Starts>(app.Services).StartAsync(default);
        await Start();
        await Start();
        Assert.Equal([new UpdateFailed("99.0.0", MovoHost.Version, "It didn't answer in time."), new Started(StartedAfter.Crash)], app.Services.GetRequiredService<Heard>().All);
        shelf.Put("99.0.1");
        Assert.Null((await Of(app).Look()).Failed);
    }

    [Fact]
    public async Task Tells_a_power_cut_from_a_fall_and_from_an_ordinary_stop()
    {
        await using var app = await shelf.Movo();
        var heard = app.Services.GetRequiredService<Heard>().All;
        var starts = ActivatorUtilities.CreateInstance<Starts>(app.Services);
        await starts.StartAsync(default);
        await starts.StopAsync(default);
        await starts.StartAsync(default);
        Assert.Empty(heard);
        await starts.StartAsync(default);
        File.WriteAllText(app.Services.GetRequiredService<DataFolder>().In("running"), """{"at":"2020-01-01T00:00:00Z"}""");
        await starts.StartAsync(default);
        Assert.Equal([new Started(StartedAfter.Crash), new Started(StartedAfter.PowerCut)], heard);
    }

    [Fact]
    public async Task The_menu_next_to_the_clock_needs_its_key()
    {
        await using var app = await shelf.Movo();
        await app.Services.GetRequiredService<TrayKey>().Show(default);
        var file = Path.Combine(shelf.Home.Run, "tray.json");
        Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite, File.GetUnixFileMode(file));
        var key = JsonDocument.Parse(File.ReadAllText(file)).RootElement.GetProperty("key").GetString()!;
        var wrong = app.Browser();
        foreach (var (method, path) in new[] { ("GET", "/api/tray"), ("PUT", "/api/tray/pause"), ("POST", "/api/tray/look"), ("POST", "/api/tray/owner") })
        {
            Assert.Equal("missing", (await wrong.Send(method, path, method is "PUT" ? new TrayPause(true) : null).Problem()).Code);
            // The right key from another computer. The test server says so with this address
            var far = new HttpRequestMessage(new(method), path) { Content = method is "PUT" ? System.Net.Http.Json.JsonContent.Create(new TrayPause(true)) : null, Headers = { { "X-Movo-Key", key } } };
            Assert.Equal(HttpStatusCode.NotFound, (await wrong.SendAsync(far)).StatusCode);
        }
    }

    [Fact]
    public async Task Without_a_place_for_the_key_movo_starts_all_the_same()
    {
        await using var app = await shelf.Movo();
        File.WriteAllText(shelf.Home.Run, "a file where the folder should be");
        await app.Services.GetRequiredService<TrayKey>().Show(default);
        Assert.True(File.Exists(shelf.Home.Run));
    }

    /// <summary>What the two scripts write is what movo believes, with a throw-away key. It is asked once a day, and by itself.</summary>
    [Fact]
    public async Task A_release_for_Docker_made_with_the_scripts()
    {
        if (OperatingSystem.IsWindows()) return;
        static string Here([System.Runtime.CompilerServices.CallerFilePath] string file = "") => file;
        var scripts = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Here())!, "../../../install/release"));
        var box = Directory.CreateTempSubdirectory("movo-scripts-").FullName;
        try
        {
            string In(string name) => Path.Combine(box, name);
            void Run(string script, params string[] args)
            {
                var start = new System.Diagnostics.ProcessStartInfo("sh", [Path.Combine(scripts, script), .. args]) { RedirectStandardOutput = true, RedirectStandardError = true };
                (start.Environment["MOVO_KEY"], start.Environment["MOVO_PUB"]) = (In("movo.key"), In("movo.pub"));
                using var p = System.Diagnostics.Process.Start(start)!;
                var said = p.StandardOutput.ReadToEnd() + p.StandardError.ReadToEnd();
                p.WaitForExit();
                Assert.True(p.ExitCode == 0, said);
            }

            Run("new-key.sh", In("movo.key"));
            File.WriteAllText(In("news.txt"), "Says when there is a new version\nStarts \"faster\"\n");
            Run("make.sh", "99.0.0", In("out"), In("news.txt"), "docker");
            shelf.Put("99.0.0");
            foreach (var name in new[] { "release.json", "release.json.sig" }) shelf.Files[$"/{name}"] = () => File.ReadAllBytes(Path.Combine(In("out"), name));

            await using var app = await TestApp.Start([new UpdatesModule()], s => s.AddHttpClient(Releases.Client).ConfigurePrimaryHttpMessageHandler(() => shelf.Net), "--Outside:Releases", "https://releases.example/latest", "--Updates:Key", In("movo.pub"));
            await using var scope = app.Services.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<Settings>().Save(new ServerInfo { SetupDone = true });
            for (var i = 0; i < 3; i++) await app.Services.GetRequiredService<Updates>().Once(scope.ServiceProvider, default);
            Assert.Single(shelf.Net.Asked, a => a.At.AbsolutePath == "/latest");
            var state = await Of(app).State();
            Assert.Equal(("99.0.0", true, false, null), (state.Newer!.Version, state.CanCheck, state.ByButton, state.Trouble));
            Assert.Equal(["Says when there is a new version", "Starts \"faster\""], state.Newer.News);
        }
        finally { Directory.Delete(box, true); }
    }

    [Fact]
    public async Task In_Docker_there_are_two_commands_and_no_button()
    {
        Environment.SetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER", "true");
        try
        {
            // As install/release/make.sh writes it for Docker: no files at all
            shelf.Put("99.0.0", change: r => r with { Files = new Dictionary<string, ReleaseFile>(), News = [.. Enumerable.Range(1, 8).Select(n => $"Line {n}")] });
            await using var app = await TestApp.Start([new UpdatesModule()], s => s.AddHttpClient(Releases.Client).ConfigurePrimaryHttpMessageHandler(() => shelf.Net), shelf.Settings[..4]);
            var state = await Of(app).Look();
            Assert.Equal((false, "docker compose pull\ndocker compose up -d", "99.0.0", 6, null), (state.ByButton, state.Command, state.Newer!.Version, state.Newer.News.Count, state.Trouble));
            Assert.Equal("update", (await Assert.ThrowsAsync<Problem>(() => Of(app).Start())).Code);
        }
        finally { Environment.SetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER", null); }
    }
}
