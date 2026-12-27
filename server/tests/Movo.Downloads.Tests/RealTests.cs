using System.Diagnostics;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Runs against a real qBittorrent in Docker, only when somebody asks: MOVO_QB="address|password|its /downloads on this computer|a folder it can't see".</summary>
sealed class RealFact : FactAttribute
{
    public static readonly string[]? Given = Environment.GetEnvironmentVariable("MOVO_QB")?.Split('|');
    public RealFact() { if (Given is null) Skip = "MOVO_QB isn't set."; Timeout = 400_000; }
}

public class RealTests
{
    /// <summary>A torrent nobody has, so it stays where it is while movo does everything to it that a page offers.</summary>
    [RealFact]
    public async Task Everything_a_page_can_press_works_in_the_real_app()
    {
        var (address, password, ours) = (RealFact.Given![0], RealFact.Given[1], RealFact.Given[2]);
        var (app, facts) = await QBittorrent.Connect(new(address, "admin", password, null));
        using var _ = app;
        async Task<Download> Until(string id, Func<Download, bool> fits, string what)
        {
            for (var i = 0; i < 60; i++) { if ((await app.List()).FirstOrDefault(d => d.Id == id) is { } d && fits(d)) return d; await Task.Delay(250); }
            throw new Xunit.Sdk.XunitException($"{facts.Version}: {what}. Now {(await app.List()).FirstOrDefault(d => d.Id == id)}");
        }

        foreach (var f in new[] { "first", "second", "half", "other-half" }) Directory.CreateDirectory(Path.Combine(ours, f));
        Handover Give(string name, bool paused) => new(name, TorrentFile.Make(name, [1, 2, 3, 4], $"real {Guid.NewGuid()}"), null, ["Movie", "1080p"], "/downloads/first", "/downloads/half", true) { Paused = paused };
        var (still, runs) = (await app.Add(Give("Held.Back.2020", true)), await app.Add(Give("On.Its.Way.2020", false)));
        try
        {
            await Until(still, d => d.State == "paused", "a download that is added while everything is paused has to wait");
            await Until(runs, d => d.State is "waiting" or "getting", "it has to run");
            await app.Resume(still);
            await Until(still, d => d.State is "waiting" or "getting", "it has to go on");
            await app.Pause(runs);
            await Until(runs, d => d.State == "paused", "it has to stop");
            await app.Resume(runs);

            // Version 4 can't say which folders it has
            Assert.Equal(facts.Version.TrimStart('v').StartsWith('4') ? null : true, await app.Has("/downloads"));
            Assert.Null(await app.Has("/there-is-no-such-folder"));

            // Both folders of what is running can change
            Assert.True(await app.Shift([still, runs, new string('a', 40)], "/downloads/second", false));
            Assert.True(await app.Shift([still, runs], "/downloads/other-half", true));

            await app.Tag(runs, ["Movie", "2160p"], ["Movie", "1080p"]);
            Assert.Equal(["On.Its.Way.2020"], (await app.Files(runs))!.Select(f => f.Path));
            Assert.All((await app.Holds()).Where(h => h.Id == runs), h => Assert.False(h.Whole));
            Assert.Contains((await app.Holds()).Where(h => h.Id == runs), h => h.Path.StartsWith("/downloads/second", StringComparison.Ordinal));
            Assert.Equal(runs, await app.Retry(runs));
        }
        finally { foreach (var id in new[] { still, runs }) await app.Remove(id, true); }

        Assert.DoesNotContain((await app.List()).Select(d => d.Id), id => id == still || id == runs);
    }

    /// <summary>A made-up film from a small, slow server on this computer. The torrent is private and names no tracker, so qBittorrent asks nobody else.</summary>
    static async Task<Shop> Source(string name, byte[] film)
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.WebHost.UseKestrel(k => k.Listen(System.Net.IPAddress.Loopback, 0));
        var app = builder.Build();
        app.MapGet("/film", async (HttpContext http) =>
        {
            var range = http.Request.GetTypedHeaders().Range?.Ranges.Single();
            var (from, to) = ((int)(range?.From ?? 0), (int)(range?.To ?? film.Length - 1));
            http.Response.StatusCode = range is null ? 200 : 206;
            http.Response.ContentLength = to - from + 1;
            if (range is not null) http.Response.GetTypedHeaders().ContentRange = new(from, to, film.Length);
            for (var at = from; at <= to; at += 65_536)
            {
                await http.Response.Body.WriteAsync(film.AsMemory(at, Math.Min(65_536, to - at + 1)), http.RequestAborted);
                await Task.Delay(40, http.RequestAborted);
            }
        });
        await app.StartAsync();

        const int piece = 65_536;
        var made = new MemoryStream();
        void Put(string text) => made.Write(System.Text.Encoding.ASCII.GetBytes(text));
        var (pieces, at) = (film.Chunk(piece).ToArray(), $"http://host.docker.internal:{new Uri(app.Urls.Single()).Port}/film");
        Put($"d4:infod6:lengthi{film.Length}e4:name{name.Length}:{name}12:piece lengthi{piece}e6:pieces{pieces.Length * 20}:");
        foreach (var p in pieces) made.Write(System.Security.Cryptography.SHA1.HashData(p));
        Put($"7:privatei1ee8:url-list{at.Length}:{at}e");
        return new(app, made.ToArray());
    }

    sealed record Shop(WebApplication App, byte[] Torrent) : IAsyncDisposable { public ValueTask DisposeAsync() => App.DisposeAsync(); }

    [RealFact]
    public async Task A_film_goes_all_the_way()
    {
        var (address, password, ours, other) = (RealFact.Given![0], RealFact.Given[1], RealFact.Given[2], RealFact.Given[3]);
        await using var home = await Home.Open(real: true);
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var sign = new AppSignIn(address, "admin", password, null);

        // Connecting: a wrong password, a wrong port, the wrong folder, the right one
        async Task<AppTrial> Folder(string mine) => await nora.Send("POST", "/api/clients/qbittorrent/folder", new FolderTry(sign, "/downloads", mine)).Read<AppTrial>();
        Assert.Equal("refused", (await nora.Send("POST", "/api/clients/qbittorrent/try", sign with { Password = "wrong" }).Read<AppTrial>()).Trial.Problem?.Code);
        Assert.Equal("no-answer", (await nora.Send("POST", "/api/clients/qbittorrent/try", sign with { Address = "http://127.0.0.1:18099" }).Read<AppTrial>()).Trial.Problem?.Code);
        var trial = await nora.Send("POST", "/api/clients/qbittorrent/try", sign).Read<AppTrial>();
        Assert.Null(trial.Trial.Problem);
        Assert.Equal("/downloads", trial.Theirs);
        Assert.Equal("other-folder", (await Folder(other)).Trial.Problem?.Code);
        var good = await Folder(ours);
        Assert.Null(good.Trial.Problem);
        Assert.True(good.Linked);
        await nora.Send("PUT", "/api/clients/qbittorrent", new FolderTry(sign, "/downloads", ours)).Read<string>();

        var temp = Path.Combine(ours, "unfinished");
        Directory.CreateDirectory(temp);
        Assert.Null((await nora.Send("POST", "/api/files/places/try", new PlaceTry("unfinished", temp, null)).Read<Trial>()).Problem);
        Assert.Empty(Directory.EnumerateFiles(ours, "*movo-test*", SearchOption.AllDirectories));

        const string name = "Past.Lives.2023.1080p.WEB-DL-ONE";
        await using var source = await Source($"{name}.mkv", FakeFilm.Matroska(106, ["eng"], padding: 7_000_000));
        var id = await home.Start("m-666277", name, source.Torrent, new Sharing(null, TimeSpan.FromMinutes(1)));
        Assert.Equal(id, await home.Start("m-666277", name, source.Torrent, new Sharing(null, TimeSpan.FromMinutes(1))));

        var (watch, seen, inTemp) = (Stopwatch.StartNew(), new List<string>(), false);
        Job job;
        do
        {
            home.Clock.Now = DateTimeOffset.UtcNow;
            await home.Round();
            job = await home.Job(id);
            inTemp |= job.Percent < 100 && Directory.EnumerateFiles(temp, "*", SearchOption.AllDirectories).Any();
            var line = $"{job.Stage} {job.Percent}% {job.Detail} {job.Trouble}".Trim();
            if (seen.LastOrDefault() != line) seen.Add(line);
            if (job.Stage is Stage.Checking)
            {
                seen.Add($"asks {job.Doubt!.Code}: {job.Doubt.Why} [{string.Join(", ", job.Files.Select(f => $"{f.Path} {f.Kind}"))}]");
                await nora.Send("POST", $"/api/checks/{id}/yes", new CheckAnswer(false)).Read<string>();
            }

            await Task.Delay(500);
        }
        while (job.Stage is not (Stage.Landed or Stage.Failed) && watch.Elapsed < TimeSpan.FromMinutes(4));

        var story = string.Join("\n", seen);
        Console.WriteLine(story);
        Assert.True(job.Stage is Stage.Landed, story);
        var film = Assert.Single(home.InLibrary, f => f.EndsWith(".mp4", StringComparison.Ordinal) || f.EndsWith(".mkv", StringComparison.Ordinal) || f.EndsWith(".mpeg", StringComparison.Ordinal) || f.EndsWith(".ogv", StringComparison.Ordinal) || f.EndsWith(".avi", StringComparison.Ordinal) || f.EndsWith(".mpg", StringComparison.Ordinal));
        var plan = job.Plan.First(p => p.To.EndsWith(Path.GetFileName(film), StringComparison.Ordinal));
        Assert.True(Disk.SameFile(plan.From, plan.To));
        Assert.True(inTemp, "it never lay in the temporary folder");
        Assert.StartsWith(ours, plan.From);

        // Sharing goes on for the minute the rule asks for, and then the download goes and the film stays
        while (watch.Elapsed < TimeSpan.FromMinutes(6) && (await home.Job(id)).InApp) { home.Clock.Now = DateTimeOffset.UtcNow; await home.Round(); await Task.Delay(2000); }
        Assert.False((await home.Job(id)).InApp);
        Assert.True(File.Exists(plan.To));
        Console.WriteLine($"clean after {watch.Elapsed.TotalSeconds:0} s, left over: {string.Join(", ", Directory.EnumerateFiles(ours, "*", SearchOption.AllDirectories).Select(f => Path.GetRelativePath(ours, f)))}");
    }
}
