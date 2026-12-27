using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes;

/// <summary>
/// A SABnzbd that downloads nothing and still finishes: every look at its queue takes a job a third further, and then a film lies in the finished folder.
/// The key is "0123456789abcdef0123456789abcdef". A name with FAIL can't be put together, one with STALL never moves, and one with BAD is turned away at once.
/// </summary>
public sealed class FakeSabnzbd : IOutside
{
    public const string Key = "0123456789abcdef0123456789abcdef", AddKey = "fedcba9876543210fedcba9876543210";

    public sealed class Job
    {
        public required string Id { get; init; }
        public required string Name { get; init; }
        public required string Category { get; init; }
        public double Done { get; set; }
        public bool Paused { get; set; }
        public string? Ended { get; set; }
        public string Storage { get; set; } = "";
    }

    public string Name => "sabnzbd";

    /// <summary>Where it keeps its files. "Finished" and "unfinished" are folders in it.</summary>
    public string Folder { get; init; } = Environment.GetEnvironmentVariable("MOVO_FAKE_FOLDER") ?? Path.Combine(Path.GetTempPath(), "movo-fake-sabnzbd");

    /// <summary>How it calls that folder itself, as in a container.</summary>
    public string? Calls { get; init; }
    public ConcurrentDictionary<string, Job> Jobs { get; } = new();
    public ConcurrentQueue<string> Asked { get; } = new();
    public Dictionary<string, string> Categories { get; } = new() { ["*"] = "", ["tv"] = "tv" };
    /// <summary>Which files it turns away.</summary>
    public Func<string, bool> Refuses { get; set; } = name => name.Contains("BAD", StringComparison.Ordinal);
    public bool Locked { get; set; }
    public string Unfinished { get; set; } = "";

    /// <summary>How much of a job is done between two questions. /sabnzbd/pace?n=0.01 changes it while it runs.</summary>
    public double Pace { get; set; } = .34;

    /// <summary>What a finished job brings. When there is a folder "next" in its own folder, that one is brought once. Left out, it is one film that fits its name.</summary>
    public Func<string, IReadOnlyDictionary<string, byte[]>>? Brings { get; set; }

    string Own(string inside) => $"{Calls ?? Folder}/{inside}";
    string Real(string own) => Calls is null ? own : Folder + own[Calls.Length..];

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/pace", (double n) => Pace = n);
        at.MapMethods("/api", ["GET", "POST"], async (HttpRequest request) =>
        {
            var form = request.HasFormContentType ? await request.ReadFormAsync() : null;
            string? Of(string key) => form is not null && form.TryGetValue(key, out var v) ? v.ToString() : request.Query.TryGetValue(key, out var q) ? q.ToString() : null;
            var (mode, name, value) = (Of("mode") ?? "", Of("name"), Of("value") ?? "");
            Asked.Enqueue($"{mode} {name} {value}".Trim());
            if (mode == "version") return Results.Json(new { version = "5.2.0" });
            var key = Of("apikey") ?? "";
            if (key.Length == 0) return Results.Json(new { status = false, error = "API Key Required" });
            if (key != Key && !(key == AddKey && mode is "addfile" or "addlocalfile")) return Results.Json(new { status = false, error = "API Key Incorrect" });
            if (Locked && mode == "set_config") return Results.Json(new { status = false, error = "Configuration locked" });
            return Answer(mode, name, value, Of, form?.Files);
        });
    }

    IResult Answer(string mode, string? name, string value, Func<string, string?> of, IFormFileCollection? files)
    {
        switch (mode)
        {
            case "get_config" when of("section") == "categories":
                return Results.Json(new { config = new { categories = Categories.Select(c => new { name = c.Key, dir = c.Value }) } });
            case "get_config":
                return Results.Json(new { config = new { misc = new { download_dir = Unfinished.Length > 0 ? Unfinished : Own("unfinished"), complete_dir = Own("finished") } } });
            case "set_config" when of("section") == "categories":
                Categories[name!] = of("dir") ?? "";
                return Results.Json(new { config = new { categories = new[] { new { name, dir = of("dir") } } } });
            case "set_config" when of("keyword") == "download_dir":
                Unfinished = value;
                return Results.Json(new { config = new { misc = new { download_dir = value } } });
            case "status":
                return Results.Json(new { status = new { completedir = Own("finished"), downloaddir = Unfinished.Length > 0 ? Unfinished : Own("unfinished") } });
            case "addfile" or "addlocalfile":
                if (mode == "addlocalfile" ? !File.Exists(Real(name!)) : files is not { Count: 1 }) return Results.Json(new { status = false, error = "No file" });
                // The real one gives no reason: 5.2.0 says no more than this about a file it can't use
                if (Refuses(of("nzbname") ?? "")) return Results.Json(new { status = false, nzo_ids = Array.Empty<string>() });
                var made = new Job { Id = $"SABnzbd_nzo_{Guid.NewGuid():N}"[..20], Name = of("nzbname") is { Length: > 0 } n ? n : "job", Category = of("cat") ?? "*", Paused = of("priority") == "-2" };
                Jobs[made.Id] = made;
                return Results.Json(new { status = true, nzo_ids = new[] { made.Id } });
            case "queue" when name is "pause" or "resume":
                if (!Jobs.TryGetValue(value, out var job)) return Results.Json(new { status = false });
                job.Paused = name == "pause";
                return Results.Json(new { status = true, nzo_ids = new[] { value } });
            case "queue" or "history" when name == "delete":
                return Results.Json(new { status = Jobs.TryRemove(value, out _) });
            case "queue":
                foreach (var j in Jobs.Values.Where(j => j is { Ended: null, Paused: false } && !j.Name.Contains("STALL"))) Move(j);
                return Results.Json(new
                {
                    queue = new
                    {
                        paused = false, kbpersec = "20480.0",
                        slots = Jobs.Values.Where(j => j.Ended is null && Fits(j, of("cat"))).Select(j => new { nzo_id = j.Id, filename = j.Name, cat = j.Category, status = j.Paused ? "Paused" : "Downloading", mb = "5000.00", mbleft = (5000 * (1 - j.Done)).ToString("0.00", CultureInfo.InvariantCulture), timeleft = "0:04:10", labels = Array.Empty<string>() }),
                    },
                });
            case "history":
                return Results.Json(new { history = new { slots = Jobs.Values.Where(j => j.Ended is not null && Fits(j, of("cat"))).Select(j => new { nzo_id = j.Id, name = j.Name, category = j.Category, status = j.Ended, storage = j.Storage, fail_message = j.Ended == "Failed" ? "Repair failed, not enough repair blocks (14 short)" : "", bytes = 5000L << 20 }) } });
            case "retry":
                return Results.Json(new { status = Jobs.ContainsKey(value), nzo_id = value });
            default:
                return Results.Json(new { status = false, error = "not implemented" });
        }
    }

    static bool Fits(Job job, string? category) => category is null || job.Category == category;

    void Move(Job job)
    {
        if ((job.Done += Pace) < 1) return;
        if (job.Name.Contains("FAIL")) { job.Ended = "Failed"; return; }
        var own = $"{Own("finished")}/{Categories.GetValueOrDefault(job.Category, "")}/{job.Name}".Replace("//", "/");
        if (Directory.Exists(Path.Combine(Folder, "next")))
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Real(own))!);
            Directory.Move(Path.Combine(Folder, "next"), Real(own));
            (job.Ended, job.Storage) = ("Completed", own);
            return;
        }

        Directory.CreateDirectory(Real(own));
        var release = Regex.Replace(job.Name, @"\.movo-[a-z0-9]+", "");
        foreach (var (file, content) in Brings?.Invoke(release) ?? new Dictionary<string, byte[]> { [$"{release}.mkv"] = FakeFilm.Matroska(106, ["eng"]) })
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.Combine(Real(own), file))!);
            File.WriteAllBytes(Path.Combine(Real(own), file), content);
        }

        // With only one thing in it, the real one names that and not its folder, however deep it lies
        while (Directory.Exists(Real(own)) && Directory.GetFileSystemEntries(Real(own)) is [var only]) own += $"/{Path.GetFileName(only)}";
        (job.Ended, job.Storage) = ("Completed", own);
    }
}
