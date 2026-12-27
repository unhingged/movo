using System.Text.Json;
using Movo.Keeper;

namespace Movo.Updates.Tests;

public sealed class KeeperTests : IDisposable
{
    readonly string at = Directory.CreateTempSubdirectory("movo-keeper-").FullName;
    readonly Home home;
    readonly Pretend world = new();
    readonly CancellationTokenSource stop = new();

    public KeeperTests()
    {
        home = new(at, Path.Combine(at, "server"));
        File.WriteAllText(Path.Combine(at, "movo.json"), """{"data":"/data","port":6707,"args":["--Updates:Key=/a/key"],"patience":20}""");
        Put(home.Server);
    }

    public void Dispose() => Directory.Delete(at, true);

    void Put(string folder)
    {
        Directory.CreateDirectory(folder);
        File.WriteAllText(Path.Combine(folder, Home.Program), "");
    }

    void Ready(string version, int tries = 0, Trying state = Trying.Ready)
    {
        Put(home.Place(version));
        home.Write(home.Read() with { From = "0.1.0", To = version, State = state, Tries = tries });
    }

    Task<int?> Once(int falls = 0) => new Movo.Keeper.Keeper(home, world, "0.1.0").Once(falls, stop.Token).WaitAsync(TimeSpan.FromSeconds(20));

    string Says() => JsonDocument.Parse(File.ReadAllText(Path.Combine(home.Run, "keeper.json"))).RootElement is var j ? $"{j.GetProperty("state")} {j.GetProperty("version")} {j.GetProperty("port")}" : "";

    /// <summary>What each version does: says whether it is ready, or ends by itself.</summary>
    sealed class Pretend : IWorld
    {
        public Dictionary<string, Func<int, Answer?>> Does { get; } = [];
        public Dictionary<string, int> Ends { get; } = [];
        public List<string> Started { get; } = [];
        public List<string> Said { get; } = [];
        public IReadOnlyList<string> Args { get; private set; } = [];
        public Action<Child>? Running { get; set; }
        string now = "";
        int asked;

        public Problem? NoCopy { get; set; }
        public void Copy(string data, string version)
        {
            if (NoCopy is not null) throw NoCopy;
            Started.Add($"copy for {version}");
        }

        public IChild? Start(string folder, IReadOnlyList<string> args)
        {
            if (!File.Exists(Path.Combine(folder, Home.Program))) return null;
            now = Path.GetFileName(folder) is "server" ? "0.1.0" : Path.GetFileName(folder);
            (Args, asked) = (args, 0);
            Started.Add(args.Contains("--trial=true") ? $"{now} on trial" : now);
            var child = new Child(this);
            if (Ends.TryGetValue(now, out var code)) child.End(code);
            return child;
        }

        public Task<Answer?> Ask(int port, CancellationToken cancel) => Task.FromResult(Does.TryGetValue(now, out var does) ? does(asked++) : new(true, now, null));
        public Task Wait(TimeSpan time, CancellationToken cancel) => Task.Delay(1, cancel);

        public sealed class Child(Pretend world) : IChild
        {
            readonly TaskCompletionSource<int> ended = new(TaskCreationOptions.RunContinuationsAsynchronously);
            public Task<int> Ended => ended.Task;
            public void End(int code) => ended.TrySetResult(code);
            public void Say(string word) { world.Said.Add(word); world.Running?.Invoke(this); }
            public Task Stop() { world.Said.Add("stop"); End(0); return Task.CompletedTask; }
            public void Dispose() { }
        }
    }

    [Fact]
    public async Task Gives_movo_what_the_installer_chose()
    {
        world.Ends["0.1.0"] = 0;
        await Once();
        Assert.Equal(["--Updates:Key=/a/key", "--data=/data", "--port=6707", "--listen=any", $"--kept={at}"], world.Args);
    }

    [Fact]
    public async Task A_good_version_is_told_to_go_and_stays()
    {
        Ready("0.2.0");
        world.Does["0.2.0"] = n => n < 3 ? null : new(true, "0.2.0", null);
        world.Running = c => { Assert.Equal("running 0.2.0 6707", Says()); c.End(75); };
        Assert.Null(await Once());
        Assert.Equal(["go"], world.Said);
        Assert.Equal(new("0.2.0", "0.1.0", "0.2.0", Trying.Done), home.Read());
        world.Ends["0.2.0"] = 0;
        await Once();
        Assert.Equal(["copy for 0.2.0", "0.2.0 on trial", "0.2.0"], world.Started);
    }

    public static TheoryData<string, string> Bad => new()
    {
        { "ends", "It stopped right after it started." }, { "silent", "It didn't answer in time." }, { "tables", "It couldn't use the data." },
        { "room", "There isn't enough room." }, { "other", "Something else answered on port 6707." }, { "port", "Another program took port 6707 in the meantime." }, { "gone", "Its files weren't all there." },
        { "falls", "It stopped right after it started." },
    };

    [Theory, MemberData(nameof(Bad))]
    public async Task A_bad_version_is_stopped_and_the_old_one_comes_back(string how, string why)
    {
        Ready("0.2.0");
        world.Does["0.2.0"] = n => how switch { "silent" => null, "tables" => new(false, "0.2.0", null), "room" => new(false, "0.2.0", "There isn't enough room."), "other" => new(true, null, null), _ => new(true, "0.2.0", null) };
        if (how is "ends" or "falls") world.Ends["0.2.0"] = how is "ends" ? 1 : 134;
        if (how is "port") world.Ends["0.2.0"] = 76;
        if (how is "gone") Directory.Delete(home.Place("0.2.0"), true);
        Assert.Null(await Once());
        Assert.Equal((Trying.Failed, "0.2.0", "0.1.0", why), (home.Read().State, home.Read().To, home.Read().From, home.Read().Why));
        Assert.DoesNotContain("go", world.Said);
        world.Ends["0.1.0"] = 0;
        await Once();
        Assert.Equal("0.1.0", world.Started[^1]);
        // What didn't work doesn't lie around
        Assert.False(Directory.Exists(home.Place("0.2.0")));
    }

    [Fact]
    public async Task After_a_power_cut_in_the_middle_it_tries_once_more_and_then_goes_back()
    {
        Ready("0.2.0", tries: 1, state: Trying.Now);
        world.Running = c => c.End(75);
        await Once();
        Assert.Equal(Trying.Done, home.Read().State);

        Ready("0.3.0", tries: 2, state: Trying.Now);
        world.Ends["0.2.0"] = 0;
        await Once();
        Assert.Equal((Trying.Failed, "0.2.0"), (home.Read().State, world.Started[^1]));
    }

    [Fact]
    public async Task Switching_the_computer_off_in_the_middle_says_nothing_about_the_new_version()
    {
        Ready("0.2.0");
        world.Does["0.2.0"] = n => { if (n == 2) stop.Cancel(); return null; };
        await Once();
        Assert.Equal((Trying.Now, 0), (home.Read().State, home.Read().Tries));
        Assert.Equal(["stop"], world.Said);
    }

    [Fact]
    public async Task Without_a_copy_of_the_data_the_new_version_never_starts()
    {
        Ready("0.2.0");
        world.NoCopy = new("data", "There isn't enough room.");
        await Once();
        Assert.Equal((Trying.Failed, "There isn't enough room."), (home.Read().State, home.Read().Why));
        Assert.Empty(world.Started);
    }

    [Fact]
    public async Task A_taken_port_and_a_fall_wait_a_little_longer_each_time()
    {
        world.Ends["0.1.0"] = 76;
        Assert.Equal(10, await Once());
        Assert.Equal("port 0.1.0 6707", Says());
        world.Ends["0.1.0"] = 134;
        Assert.Equal([1, 5, 60, 60], new[] { await Once(0), await Once(2), await Once(5), await Once(50) });
    }

    [Fact]
    public async Task An_installed_version_that_is_newer_wins_over_an_older_download()
    {
        Put(home.Place("0.0.9"));
        home.Write(new(Current: "0.0.9"));
        world.Ends["0.1.0"] = 0;
        await Once();
        Assert.Equal(["0.1.0"], world.Started);
    }

    [Fact]
    public void A_journal_that_can_not_be_read_means_the_installed_version()
    {
        home.Write(new(Current: "0.2.0"));
        File.WriteAllText(Path.Combine(home.Versions, "journal.json"), "{ half");
        Assert.Equal(new(), home.Read());
    }
}
