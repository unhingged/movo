using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Ten thousand titles, as somebody has who collected for years, and five thousand files movo isn't sure about.</summary>
public sealed class LargeTests
{
    const int Titles = 10_000;

    static async Task Fill(Whole h)
    {
        var folder = await h.Rows(db => db.Set<Folder>().FirstAsync(f => f.Kind == TitleKind.Movie));
        var shows = await h.Rows(db => db.Set<Folder>().FirstAsync(f => f.Kind == TitleKind.Series));
        var facts = new ReleaseFacts("x", 2020, 1080, "WEB-DL", "x264", false, false, "DDP", ["English"], [], [], "HARBOR", false);
        string[] genres = ["Drama", "Comedy", "Family", "Animation", "Thriller"];
        await h.Rows(async db =>
        {
            db.ChangeTracker.AutoDetectChangesEnabled = false;
            for (var i = 0; i < Titles; i++)
            {
                var show = i % 5 == 0;
                var (id, at) = ($"{(show ? "s" : "m")}-{500_000 + i}", DateTimeOffset.UtcNow.AddHours(-i));
                db.Add(new Known { Id = id, Kind = show ? TitleKind.Series : TitleKind.Movie, Name = $"Title number {i}", Year = 1950 + i % 75, Rating = i % 10, Genres = [genres[i % 5]], Poster = "/p.png", At = DateTimeOffset.UtcNow });
                db.Add(new HeldTitle { TitleId = id, Kind = show ? TitleKind.Series : TitleKind.Movie, Name = $"Title number {i}", AddedAt = at, FoundAt = at, Size = 4_000_000_000, Resolution = 1080 });
                for (var e = 1; e <= (show ? 10 : 1); e++)
                    db.Add(new HeldRow { FolderId = show ? shows.Id : folder.Id, Path = show ? $"{h.Series}/Title number {i}/Season 01/S01E{e:00}.mkv" : $"{h.Movies}/Title number {i}/film.mkv", SetId = $"set-{i}", Size = 4_000_000_000, ChangedAt = at, AddedAt = at, State = FileState.Held, TitleId = id, Facts = facts, Episodes = show ? [new(1, e)] : [] });
            }

            for (var i = 0; i < 5000; i++)
            {
                db.Add(new HeldRow { FolderId = folder.Id, Path = $"{h.Movies}/unsorted {i % 90}/name{i}.mkv", SetId = $"ask-{i}", Size = 3_000_000_000, ChangedAt = DateTimeOffset.UtcNow, AddedAt = DateTimeOffset.UtcNow, State = FileState.Unsure, Facts = facts, Episodes = [] });
                db.Add(new FileSet { Id = $"ask-{i}", FolderId = folder.Id, Read = $"Title number {i}", Guesses = i % 4 == 0 ? [] : [$"{(i % 5 == 0 ? "s" : "m")}-{500_000 + i}"] });
            }

            return await db.SaveChangesAsync();
        });
    }

    [Fact]
    public async Task Every_page_opens_quickly_with_ten_thousand_titles()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        await Fill(h);
        List<string> slow = [], times = [];
        foreach (var path in new[] { "/api/library", "/api/library?sort=name", "/api/library?kind=series&gaps=true", "/api/library?genre=Drama", "/api/library?skip=9900", "/api/library/scan", "/api/library/folders", "/api/library/unsure", "/api/library/asks?take=6", "/api/library/asks?take=1&without=ask-1&without=ask-2&first=ask-4000", "/api/library/asks/clear", "/api/library/left", "/api/discover", "/api/discover/search?q=quiet", "/api/titles/m-101", "/api/overview",
            "/api/health", "/api/downloads", "/api/checks", "/api/checks?take=40", "/api/tags", "/api/tags/fits?kind=movie&tag=family", "/api/files/places", "/api/requests", "/api/requests/counts", "/api/requests/title/m-101", "/api/quality", "/api/notes", "/api/people", "/api/server", "/api/me" })
        {
            // The first time may take longer, and never so long that somebody gives up
            var nora = h.Nora;
            nora.Timeout = TimeSpan.FromSeconds(10);
            var clock = Stopwatch.StartNew();
            try
            {
                await nora.Send("GET", path).Json();
                var first = clock.ElapsedMilliseconds;
                clock.Restart();
                await nora.Send("GET", path).Json();
                times.Add($"{first,5} ms, then {clock.ElapsedMilliseconds,5} ms {path}");
                if (first > 3000 || clock.ElapsedMilliseconds > 700) slow.Add(times[^1]);
            }
            catch (TaskCanceledException) { slow.Add($"more than 10 s {path}"); }
        }

        Assert.True(slow.Count == 0, $"Too slow:\n{string.Join('\n', slow)}\nAll:\n{string.Join('\n', times)}");
        Assert.Equal(Titles, (await h.Nora.Send("GET", "/api/library").Json()).GetProperty("total").GetInt32());
    }
}
