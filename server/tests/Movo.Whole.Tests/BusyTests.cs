using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;
using Xunit.Abstractions;

namespace Movo.Whole.Tests;

/// <summary>Somebody else writes for a long time. SQLite lets one writer in, and nobody who only looks may have to wait for it.</summary>
public sealed class BusyTests(ITestOutputHelper say)
{
    /// <summary>What an app asks when it opens, and what comes at once when movo is back after a break: about thirty questions within a tenth of a second.</summary>
    static readonly string[] Opening =
    [
        "/api/me", "/api/discover", "/api/play/carry-on", "/api/play/seen", "/api/play/unseen", "/api/play/busy", "/api/requests", "/api/library/folders", "/api/overview/needs", "/api/notify/mine", "/api/checks", "/api/clients",
        "/api/session", "/api/account", "/api/notes", "/api/library", "/api/library/asks", "/api/library/scan", "/api/indexers", "/api/catalogue", "/api/requests/progress", "/api/requests/counts", "/api/subtitles", "/api/quality",
        "/api/discover/filters", "/api/titles/m-101", "/api/play/titles/m-101", "/api/requests/title/m-101", "/api/titles/s-201/seasons/1", "/api/wrong/m-101",
    ];

    /// <summary>Another connection holds the one place to write, as a slow disk does. It lets go when it is disposed.</summary>
    static SqliteConnection Writer(Whole h)
    {
        var other = new SqliteConnection($"Data Source={Path.Combine(h.Data, "movo.db")};Pooling=False");
        other.Open();
        using var hold = other.CreateCommand();
        hold.CommandText = "BEGIN IMMEDIATE; UPDATE Settings SET Json = Json";
        hold.ExecuteNonQuery();
        return other;
    }

    [Fact]
    public async Task Whoever_only_looks_never_waits_for_a_writer()
    {
        // Whoever waits for the writer does so every time. A computer that stands still for a moment doesn't, so then a new movo is asked
        (string Path, HttpStatusCode Status, TimeSpan Took)[] answers;
        for (var i = 1; ; i++)
        {
            answers = await WhileSomebodyWrites();
            if (i == 3 || answers.All(a => a.Took < TimeSpan.FromSeconds(1))) break;
        }

        foreach (var (path, status, took) in answers) say.WriteLine($"{(int)status} {took.TotalSeconds,6:0.00} s  {path}");
        Assert.All(answers, a => Assert.True(a.Status is HttpStatusCode.OK && a.Took < TimeSpan.FromSeconds(1), $"{a.Path}: {(int)a.Status} after {a.Took.TotalSeconds:0.0} s"));
    }

    static async Task<(string Path, HttpStatusCode Status, TimeSpan Took)[]> WhileSomebodyWrites()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        // Everybody was here a while ago, so movo wants to note that they are back
        h.Clock.Ahead += TimeSpan.FromMinutes(2);

        var writer = Writer(h);
        var let = Task.Delay(TimeSpan.FromSeconds(20));
        try
        {
            var all = Task.WhenAll(Opening.Select(path => Task.Run(async () =>
            {
                var clock = Stopwatch.StartNew();
                using var answer = await h.Nora.GetAsync(path);
                return (path, answer.StatusCode, clock.Elapsed);
            })));
            // Nobody has to sit here for 20 seconds when everything was there at once
            await Task.WhenAny(all, let);
            await writer.DisposeAsync();
            return await all;
        }
        finally { await writer.DisposeAsync(); }
    }

    /// <summary>A film of four seconds that is really one. What makes it as large as a film is empty and takes no room.</summary>
    static void Film(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using var made = Process.Start(new ProcessStartInfo("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=320x180:r=24:d=4", "-f", "lavfi", "-i", "sine=d=4", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", path]))!;
        made.WaitForExit();
        Assert.Equal(0, made.ExitCode);
        using var f = File.OpenWrite(path);
        f.SetLength(60_000_000);
    }

    /// <summary>What a player asks for first: the file, or the lists and then the first part that they name.</summary>
    static async Task First(HttpClient who, string at)
    {
        while (true)
        {
            using var answer = await who.GetAsync(at);
            Assert.True(answer.IsSuccessStatusCode, $"{at}: {(int)answer.StatusCode}");
            var text = await answer.Content.ReadAsStringAsync();
            if (!text.StartsWith("#EXTM3U", StringComparison.Ordinal)) return;
            at = new Uri(new Uri($"http://localhost{at}"), text.Split('\n').First(l => l.Length > 0 && l[0] != '#').Trim()).PathAndQuery;
        }
    }

    [Fact]
    public async Task Playing_and_signing_in_never_wait_for_what_TMDB_has_just_said()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        Film(Path.Combine(h.Movies, "Glass Orchard (2023) {tmdb-103}", "Glass Orchard (2023).mp4"));
        Film(Path.Combine(h.Series, "Low Tide (2022)", "Season 01", "Low Tide S01E01.mp4"));
        await h.Nora.Send("POST", "/api/library/scan").Json();
        await h.Once<ScanLoop>();
        Assert.Equal(["m-103", "s-201"], (await h.Nora.Send("GET", "/api/library").Json()).GetProperty("titles").EnumerateArray().Select(x => x.GetProperty("title").Text("id")!).Order());
        var (tmdb, line, late) = (h.App.Services.GetRequiredService<Tmdb>(), h.App.Services.GetRequiredService<Line>(), h.App.Services.GetRequiredService<SavesLate>());
        await tmdb.Settled();
        // From here on nothing TMDB says is saved
        late.By = TimeSpan.FromMinutes(10);
        foreach (var id in new[] { "m-103", "s-201", "m-106" }) await tmdb.Again(id);
        var before = line.Waits;

        await h.SignInAgain();
        await h.Nora.Send("GET", "/api/me").Json();
        foreach (var (title, season) in new (string, int?)[] { ("m-103", null), ("s-201", 1) })
        {
            await h.Nora.Send("GET", $"/api/play/titles/{title}").Json();
            // One screen plays the file as it is, and for the other one movo makes parts
            foreach (var box in new[] { "mp4", "webm" })
            {
                var play = await h.Nora.Send("POST", "/api/play", new PlayAsk(title, new(ScreenKind.Browser, [box], [new("h264", 8, 1080)], [], [new("aac", 2)]), season, season)).Json();
                Assert.Equal(box == "webm", play.GetProperty("hls").GetBoolean());
                await First(h.Nora, play.Text("url")!);
                await h.Nora.Send("PUT", $"/api/play/{play.Text("id")}/place", new PlayPlace(2, true)).Json();
            }
        }

        Assert.Equal(before, line.Waits);
        // And there was something to wait for: a list does
        await h.Nora.Send("GET", "/api/play/unseen").Json();
        Assert.Equal(before + 1, line.Waits);

        // Pulse counts what somebody waited as time for the database, and only once
        late.By = default;
        await tmdb.Settled();
        late.By = TimeSpan.FromMinutes(10);
        await tmdb.Again("m-106");
        using (Doing.Start("somebody", asked: true))
        {
            await h.App.Services.GetRequiredService<ICatalogue>().Newest(60, [], new("nora", "Nora", Role.Owner, ""));
            var one = Doing.Now!;
            Assert.InRange(one.InDatabase, TimeSpan.FromMilliseconds(250), one.For);
        }
    }

    sealed class Lines : ILoggerProvider, ILogger
    {
        public ConcurrentQueue<string> All { get; } = new();
        public ILogger CreateLogger(string categoryName) => this;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => logLevel >= LogLevel.Warning;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => All.Enqueue($"{logLevel} {formatter(state, exception)} {exception}");
        public void Dispose() { }
    }

    [Fact]
    public async Task Whoever_can_not_save_hears_why_and_the_log_says_it_once()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var log = new Lines();
        h.App.Services.GetRequiredService<ILoggerFactory>().AddProvider(log);
        (HttpStatusCode Status, string Text)[] answers;
        await using (Writer(h))
            answers = await Task.WhenAll(Enumerable.Range(0, 12).Select(async i =>
            {
                using var answer = await h.Nora.Send("PUT", "/api/play/titles/m-101/watched", new { on = i % 2 == 0 });
                return (answer.StatusCode, await answer.Content.ReadAsStringAsync());
            }));
        Assert.All(answers, a => Assert.True(a.Status is HttpStatusCode.ServiceUnavailable && a.Text.Contains("\"busy\""), $"{(int)a.Status} {a.Text}"));
        foreach (var line in log.All) say.WriteLine(line);
        Assert.StartsWith("Warning The database was busy for too long", Assert.Single(log.All));
    }

    static readonly AsyncLocal<string?> Asked = new();

    /// <summary>Notes every change in the database that somebody waits for who only asked.</summary>
    sealed class Ear : IObserver<DiagnosticListener>, IObserver<KeyValuePair<string, object?>>
    {
        public ConcurrentQueue<string> Wrote { get; } = new();

        public void OnNext(DiagnosticListener one) { if (one.Name == DbLoggerCategory.Name) one.Subscribe(this); }

        public void OnNext(KeyValuePair<string, object?> said)
        {
            if (Asked.Value is not { } path) return;
            if (said.Value is TransactionEventData && said.Key == RelationalEventId.TransactionStarted.Name) Wrote.Enqueue($"{path}: begins to write");
            if (said.Value is CommandEventData { Command.CommandText: var text } && said.Key == RelationalEventId.CommandExecuting.Name && !text.TrimStart().StartsWith("SELECT", StringComparison.OrdinalIgnoreCase) && !text.TrimStart().StartsWith("PRAGMA", StringComparison.OrdinalIgnoreCase))
                Wrote.Enqueue($"{path}: {text.ReplaceLineEndings(" ")[..Math.Min(110, text.Length)]}");
        }

        public void OnCompleted() { }
        public void OnError(Exception error) { }
    }

    [Fact]
    public async Task Nothing_that_is_only_asked_writes()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        h.App.Server().PreserveExecutionContext = true;
        string[] ids = ["m-101", "s-201", (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!, await h.Rows(db => db.People.Select(p => p.Id).SingleAsync()),
            (await h.Nora.Send("GET", "/api/indexers").Json())[0].Text("id")!, (await h.Nora.Send("GET", "/api/library/folders").Json())[0].Text("id")!];
        h.Clock.Ahead += TimeSpan.FromMinutes(2);
        var ear = new Ear();
        using var all = DiagnosticListener.AllListeners.Subscribe(ear);
        foreach (var path in Opening.Concat(Addresses.Of(h).Where(a => a.Method == "GET").SelectMany(a => ids.Select(id => Addresses.Fill(a.Path.Replace("{lang}", "hungarian"), id)))).Distinct())
        {
            Asked.Value = path;
            try { using var answer = await h.Nora.GetAsync(path, HttpCompletionOption.ResponseHeadersRead); say.WriteLine($"{(int)answer.StatusCode} {path}"); }
            catch (Exception e) when (e is HttpRequestException or OperationCanceledException or InvalidOperationException) { say.WriteLine($"{e.GetType().Name} {path}"); }
            finally { Asked.Value = null; }
        }

        foreach (var wrote in ear.Wrote.Distinct()) say.WriteLine(wrote);
        Assert.Empty(ear.Wrote);
    }
}
