using System.Collections.Concurrent;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>
/// A qBittorrent 5.3 over HTTP, made up. Name "admin", password "right". Like a container it calls its folder /downloads. Every look at its list takes a download a step further,
/// and then the files lie there. A name in Stuck never moves.
/// </summary>
sealed partial class Torrents(string folder) : IOutside
{
    public sealed record Torrent(string Hash, string Name, long Size, string Folder, string Category)
    {
        public double Done { get; set; }
        public bool Paused { get; set; }
        public string[] Tags { get; set; } = [];
        public Dictionary<string, byte[]> Files { get; set; } = [];
        public double Ratio { get; set; }
        public long Shared { get; set; }
        public string Hands { get; init; } = "";
    }

    public string Name => "qbittorrent";
    public ConcurrentDictionary<string, Torrent> All { get; } = new();
    public ConcurrentQueue<string> Did { get; } = new();
    public double Pace { get; set; } = .5;
    public bool Away { get; set; }
    public string Stuck { get; set; } = "nothing is stuck";

    /// <summary>What a finished download has in it. Left out, it is one film of the length its title has.</summary>
    public Func<string, Dictionary<string, byte[]>>? Brings { get; set; }

    string Real(string theirs) => theirs.StartsWith("/downloads", StringComparison.Ordinal) ? folder + theirs["/downloads".Length..] : "/nowhere" + theirs;

    [GeneratedRegex(@"6:lengthi(\d+)e4:name(\d+):")] private static partial Regex Head();

    public void Map(IEndpointRouteBuilder at)
    {
        at = ((RouteGroupBuilder)at).MapGroup("/api/v2").AddEndpointFilter(async (c, next) =>
            Away ? Results.StatusCode(503) : c.HttpContext.Request.Path.Value!.EndsWith("/auth/login", StringComparison.Ordinal) || c.HttpContext.Request.Cookies["SID"] == "in" ? await next(c) : Results.Text("Forbidden", statusCode: 403));
        at.MapPost("/auth/login", (HttpRequest r, HttpResponse a) =>
        {
            if (r.Form["username"] != "admin" || r.Form["password"] != "right") return Results.Text("Fails.");
            a.Cookies.Append("SID", "in");
            return Results.Text("Ok.");
        });
        at.MapGet("/app/version", () => Results.Text("v5.3.2"));
        at.MapGet("/app/webapiVersion", () => Results.Text("2.11.4"));
        at.MapGet("/app/preferences", () => Results.Json(new { save_path = "/downloads", temp_path_enabled = false, temp_path = "/downloads/temp" }));
        at.MapGet("/sync/maindata", () => Results.Json(new { rid = 1, server_state = new { free_space_on_disk = 900_000_000_000, connection_status = "connected" } }));
        at.MapGet("/log/main", () => Results.Json(Array.Empty<object>()));
        at.MapPost("/torrents/createCategory", () => Results.Ok());
        at.MapGet("/torrents/info", (string? category, string? hashes) =>
        {
            foreach (var t in All.Values.Where(t => category is not null && !t.Paused && t.Done < 1 && !t.Name.Contains(Stuck))) Move(t);
            return Results.Json(All.Values.Where(t => (category is null || t.Category == category) && (hashes is null || t.Hash == hashes)).Select(t => new
            {
                hash = t.Hash, name = t.Name, progress = t.Done, size = t.Size, dlspeed = t.Done < 1 ? 12_000_000 : 0, eta = t.Done < 1 ? 300 : 8640000, error = "", save_path = t.Folder,
                state = t.Done >= 1 ? t.Paused ? "stoppedUP" : "stalledUP" : t.Paused ? "stoppedDL" : t.Name.Contains(Stuck) ? "stalledDL" : "downloading",
                content_path = $"{t.Folder}/{(t.Files.Keys.FirstOrDefault() ?? t.Name).Split('/')[0]}", category = t.Category, ratio = t.Ratio, seeding_time = t.Shared, num_seeds = t.Name.Contains(Stuck) ? 0 : 5, num_leechs = 0,
            }));
        });
        at.MapGet("/torrents/files", (string hash) => Results.Json(All[hash].Files.Select(f => new { name = f.Key, size = (long)f.Value.Length, priority = 1 })));
        at.MapPost("/torrents/add", (HttpRequest r) =>
        {
            var file = r.Form.Files.Single();
            using var held = new MemoryStream();
            file.CopyTo(held);
            var (bytes, text) = (held.ToArray(), Encoding.Latin1.GetString(held.ToArray()));
            var head = Head().Match(text);
            var name = Encoding.UTF8.GetString(bytes, head.Index + head.Length, int.Parse(head.Groups[2].Value));
            var t = new Torrent(TorrentFile.Hash(bytes), name, long.Parse(head.Groups[1].Value), r.Form["savepath"].ToString(), r.Form["category"].ToString()) { Tags = r.Form["tags"].ToString().Split(',', StringSplitOptions.RemoveEmptyEntries) };
            // movo's small test file is there already, so this one is complete at once
            if (File.Exists($"{Real(t.Folder)}/{name}")) (t.Done, t.Files) = (1, new() { [name] = File.ReadAllBytes($"{Real(t.Folder)}/{name}") });
            All[t.Hash] = t;
            if (!name.StartsWith(".movo-test", StringComparison.Ordinal)) Did.Enqueue($"add {name}");
            return Results.Text("Ok.");
        });
        at.MapPost("/torrents/{what}", (string what, HttpRequest r) =>
        {
            var t = All[r.Form["hashes"].ToString()];
            if (!t.Name.StartsWith(".movo-test", StringComparison.Ordinal)) Did.Enqueue($"{what} {t.Name}");
            if (what is "stop" or "start") t.Paused = what == "stop";
            else if (what == "addTags") t.Tags = [.. t.Tags.Union(r.Form["tags"].ToString().Split(','))];
            else if (what == "removeTags") t.Tags = [.. t.Tags.Except(r.Form["tags"].ToString().Split(','))];
            else if (what == "delete")
            {
                All.TryRemove(t.Hash, out _);
                if (r.Form["deleteFiles"] == "true") foreach (var f in t.Files.Keys) File.Delete($"{Real(t.Folder)}/{f}");
            }
            else if (what != "recheck") return Results.NotFound();
            return Results.Ok();
        });
    }

    void Move(Torrent t)
    {
        if ((t.Done = Math.Min(1, t.Done + Pace)) < 1) return;
        t.Files = Brings?.Invoke(t.Name) ?? new() { [t.Name] = FakeFilm.Matroska(118, ["eng"]) };
        foreach (var (name, content) in t.Files)
        {
            var path = $"{Real(t.Folder)}/{name}";
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, content);
        }
    }
}
