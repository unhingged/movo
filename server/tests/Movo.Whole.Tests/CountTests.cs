using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Xunit.Abstractions;

namespace Movo.Whole.Tests;

/// <summary>How many questions to the database an address takes. That may depend on the address, and never on how many titles, requests or people there are.</summary>
public sealed class CountTests(ITestOutputHelper say)
{
    static readonly AsyncLocal<ConcurrentQueue<string>?> Here = new();

    /// <summary>Hears every question to the database that somebody waits for.</summary>
    sealed class Ear : IObserver<DiagnosticListener>, IObserver<KeyValuePair<string, object?>>
    {
        public void OnNext(DiagnosticListener one) { if (one.Name == DbLoggerCategory.Name) one.Subscribe(this); }
        public void OnNext(KeyValuePair<string, object?> said) { if (Here.Value is { } all && said.Value is CommandEventData { Command.CommandText: var text } && said.Key == RelationalEventId.CommandExecuting.Name) all.Enqueue(text.ReplaceLineEndings(" ")); }
        public void OnCompleted() { }
        public void OnError(Exception error) { }
    }

    /// <summary>With more in them than the address alone. The others are read from the server itself.</summary>
    static readonly string[] More =
    [
        "/api/library?take=200", "/api/library?kind=series&gaps=true", "/api/library?subtitles=true", "/api/library?q=title", "/api/library/asks?take=40", "/api/discover/search?q=title", "/api/discover/search?q=title&only=library", "/api/discover/rows/new?page=1", "/api/play/unseen?take=60", "/api/play/unseen?take=60&order=best",
        "/api/files/titles?take=60", "/api/files/titles?kind=series&sort=name", "/api/files/room?take=60", "/api/checks?take=40", "/api/tags/fits?kind=movie&tag=family", "/api/requests?mine=true", "/api/requests?who=p-0", $"/api/requests/title/{Crowded.Movie}?look=true", $"/api/requests/title/{Crowded.Series}?look=true", "/api/subtitles/history?take=200",
    ];

    /// <summary>
    /// So many for each thing on the page, and why that is fine. Each title waits for its own disk when somebody makes room, and one that sleeps must not hold up the others. What lies around a
    /// file movo asks about is a short stretch of the index, another one for each file. Both pages show a few at a time and have a limit.
    /// </summary>
    static readonly Dictionary<string, int> Each = new() { ["/api/files/room"] = 1, ["/api/library/asks"] = 2 };

    const int Few = 3, Many = 30;

    static async Task<Dictionary<string, string[]>> Ask(int n)
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        await Crowded.Fill(h, n);
        h.App.Server().PreserveExecutionContext = true;
        var folder = (await h.Nora.Send("GET", "/api/library/folders").Json())[0].Text("id")!;
        string[] ids = [Crowded.Movie, Crowded.Series, Crowded.Asked, Crowded.Ready, Crowded.Person, Crowded.Indexer, Crowded.Invite, Crowded.Check];
        var all = More.Concat(Addresses.Of(h).Where(a => a.Method == "GET").SelectMany(a => ids.Append(folder).Select(id => Addresses.Fill(a.Path.Replace("{lang}", "hu"), id)))).Distinct().ToArray();
        var counts = new Dictionary<string, string[]>();
        // The first time something may be read that stays in memory. What counts is what it takes every time
        for (var round = 0; round < 2; round++)
            foreach (var path in all)
            {
                var asked = Here.Value = [];
                try
                {
                    // Not its body: some go on for as long as somebody listens
                    using var answer = await h.Nora.GetAsync(path, HttpCompletionOption.ResponseHeadersRead);
                    counts[path.Replace(folder, "{folder}")] = answer.IsSuccessStatusCode ? [.. asked] : [];
                }
                catch (Exception e) when (e is HttpRequestException or OperationCanceledException or InvalidOperationException) { }
                finally { Here.Value = null; }
            }

        return counts;
    }

    static string Short(string sql) => Regex.Replace(sql, @"\s+", " ") is var s && Regex.Match(s, "FROM \"(\\w+)\"") is { Success: true } from ? $"{from.Groups[1].Value}: {s[..Math.Min(160, s.Length)]}" : sql[..Math.Min(160, sql.Length)];

    [Fact]
    public async Task No_address_asks_the_database_more_often_because_there_is_more_to_show()
    {
        using var ears = DiagnosticListener.AllListeners.Subscribe(new Ear());
        var (few, many) = (await Ask(Few), await Ask(Many));
        List<string> grown = [];
        foreach (var (path, some) in few.OrderByDescending(f => many.GetValueOrDefault(f.Key)?.Length ?? 0))
        {
            var more = many[path];
            if (some.Length + more.Length == 0) continue;
            say.WriteLine($"{some.Length,4} {more.Length,4} {path}");
            // One or two more are something that only shows when there is enough of it
            if (more.Length <= some.Length + 2 + Each.GetValueOrDefault(path.Split('?')[0]) * (Many - Few)) continue;
            grown.Add($"{path}: {some.Length} questions with {Few} of everything, {more.Length} with {Many}\n{string.Join('\n', more.GroupBy(x => x).OrderByDescending(g => g.Count()).Take(4).Select(g => $"      {g.Count(),3} times {Short(g.Key)}"))}");
        }

        Assert.True(grown.Count == 0, string.Join('\n', grown));
    }
}
