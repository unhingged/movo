using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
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
        await using var h = await Whole.Open();
        await h.SetUp();
        // Everybody was here a while ago, so movo wants to note that they are back
        h.Clock.Ahead += TimeSpan.FromMinutes(2);

        (string Path, HttpStatusCode Status, TimeSpan Took)[] answers;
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
            answers = await all;
        }
        finally { await writer.DisposeAsync(); }

        foreach (var (path, status, took) in answers) say.WriteLine($"{(int)status} {took.TotalSeconds,6:0.00} s  {path}");
        Assert.All(answers, a => Assert.True(a.Status is HttpStatusCode.OK && a.Took < TimeSpan.FromSeconds(1), $"{a.Path}: {(int)a.Status} after {a.Took.TotalSeconds:0.0} s"));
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
