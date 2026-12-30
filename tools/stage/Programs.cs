using Movo;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Movo.Contracts;
using Movo.Fakes;

namespace Staging;

/// <summary>Something a made-up download app has.</summary>
public sealed class Load
{
    public required string Id { get; init; }
    public required string Name { get; init; }
    public required long Size { get; init; }
    public IReadOnlyList<(string Path, long Size)> Files { get; init; } = [];
    public int Lines { get; init; } = 1080;
    public string[] Sound { get; init; } = ["eng"];
    public double Minutes { get; init; } = 112;
    public Title? Title { get; init; }
    public string Category { get; set; } = "";
    public HashSet<string> Tags { get; init; } = [];
    public string Folder { get; set; } = "";
    /// <summary>Where it lies until it is whole, when that is somewhere else.</summary>
    public string? Until { get; set; }
    public double Done { get; set; }
    public bool Paused { get; set; }
    /// <summary>Nobody shares it any more.</summary>
    public bool Alone { get; set; }
    public bool Failed { get; set; }
    public string? Error { get; set; }
    public bool Ready => Done >= 1;
    /// <summary>One torrent of several files has a folder of its own.</summary>
    public string Root => Files.Count > 1 || Files.Count == 1 && Files[0].Path != Name ? Path.Combine(Folder, Name) : Folder;
}

/// <summary>qBittorrent and SABnzbd, made up. Nothing moves by itself: a step of time takes every download as far as a step in the prototype does.</summary>
public sealed class Programs
{
    /// <summary>MB a second, the prototype's Movo.SPEED.</summary>
    const double Speed = 42;

    public List<Load> Torrents { get; } = [];
    public List<Load> Jobs { get; } = [];
    public bool QBittorrentDown { get; set; }
    public bool SabnzbdDown { get; set; }
    public string Finished { get; set; } = "/media/downloads";
    public string? Unfinished { get; set; }

    /// <summary>Where a folder is that qBittorrent names in its own way. Null when it isn't given this disk: the prototype's archive.</summary>
    string? Here(string folder) => folder.StartsWith("/archive") ? null : !folder.StartsWith("/downloads") ? folder : Finished.StartsWith("/downloads") ? $"/media{folder}" : null;
    public string SabUnfinished { get; set; } = "/media/incomplete";
    public double Shown { get; set; } = Speed;

    /// <summary>What a release brings when it isn't what its name says.</summary>
    public Dictionary<string, IReadOnlyList<(string Path, long Size)>> Brings { get; } = [];

    static bool Runs(Load l) => l is { Ready: false, Paused: false, Alone: false, Failed: false };

    /// <summary>One step of time, and how long it took.</summary>
    public TimeSpan Step()
    {
        var running = Torrents.Where(_ => !QBittorrentDown).Concat(Jobs.Where(_ => !SabnzbdDown)).Where(Runs).ToList();
        var seconds = Math.Max(40, running.Select(l => l.Size / 1e9 * 110 / Speed).DefaultIfEmpty().Max());
        foreach (var l in running)
        {
            l.Done = Math.Min(1, l.Done + seconds * Speed / (l.Size / 1e9 * 1000));
            if (l.Ready) Write(l);
        }

        return TimeSpan.FromSeconds(seconds);
    }

    /// <summary>The files are as long as they say and take no room: a true head, and nothing behind it.</summary>
    public static void Write(Load l)
    {
        foreach (var (path, size) in l.Files)
        {
            var at = Path.Combine(l.Root, path);
            if (!path.EndsWith(".srt")) { File(at, size, l.Lines, l.Sound, l.Minutes, l.Title is { } t ? FillSubtitles.Film(t, path, l.Lines, l.Sound, l.Minutes) : null); continue; }
            Directory.CreateDirectory(l.Root);
            // As long as the torrent says, or movo waits for the rest
            System.IO.File.WriteAllText(at, "1\n00:00:01,000 --> 00:00:02,000\nHello\n".PadRight((int)size, '\n'));
        }
    }

    public static void File(string path, long size, int lines = 1080, string[]? sound = null, double minutes = 112, byte[]? film = null)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        using var file = System.IO.File.Create(path);
        file.Write(film ?? FakeFilm.Matroska(minutes, sound ?? ["eng"], null, lines == 2160 ? 3840 : lines == 720 ? 1280 : 1920, lines));
        file.SetLength(Math.Max(size, file.Length));
    }

    /// <summary>The release that came first for a title. Only that one is odd, so another copy is better.</summary>
    readonly Dictionary<string, string> first = [];

    public Load Make(string id, string name, long size, Release? release, string category, string folder)
    {
        if (release is null) return new() { Id = id, Name = name, Size = size, Category = category, Folder = folder, Files = [(name, size)] };
        first.TryAdd(release.Title.Id, release.Name);
        var odd = first[release.Title.Id] == release.Name;
        return new()
        {
            Id = id, Name = release.Name, Size = release.Size, Category = category, Folder = folder, Lines = release.Lines, Minutes = release.Title.Minutes, Title = release.Title,
            Files = Brings.GetValueOrDefault(release.Name) ?? (odd ? release.Odd : release.Files), Sound = odd && release.Title.Id == "portrait-lady-fire" ? ["fre"] : [.. release.Sound.Select(l => l switch { "Hungarian" => "hun", "German" => "ger", _ => "eng" })],
        };
    }

    // ---------- qBittorrent ----------

    public void MapQBittorrent(IEndpointRouteBuilder all)
    {
        var at = all.MapGroup("/qbittorrent/api/v2");
        at.MapPost("/auth/login", async (HttpRequest r) => (await r.ReadFormAsync())["password"].ToString().Contains("wrong") ? Results.Text("Fails.") : Signed(r.HttpContext));
        at.MapGet("/app/version", () => "v5.2");
        at.MapGet("/app/webapiVersion", () => "2.11.4");
        at.MapGet("/app/preferences", () => Results.Json(new { save_path = Finished, temp_path_enabled = Unfinished is not null, temp_path = Unfinished ?? "" }));
        at.MapGet("/app/getDirectoryContent", (string? dirPath) => string.IsNullOrEmpty(dirPath) ? Results.BadRequest() : Here(dirPath) is { } there && Directory.Exists(there) ? Results.Json(Directory.EnumerateFileSystemEntries(there).Select(f => Path.Combine(dirPath, Path.GetFileName(f)))) : Results.NotFound());
        at.MapGet("/sync/maindata", () => Results.Json(new { rid = 1, full_update = true, server_state = new { free_space_on_disk = Movo.Downloads.Disk.Free(Finished) ?? 0, connection_status = "connected" } }));
        at.MapGet("/log/main", () => Results.Json(Torrents.Where(t => t.Error is not null).Select(t => new { message = $"\"{t.Name}\" {t.Error}" })));
        at.MapGet("/torrents/info", (string? category, string? hashes) => Results.Json(Torrents.Where(t => (category is null || t.Category == category) && (hashes is null || hashes.Split('|').Contains(t.Id))).Select(View)));
        at.MapGet("/torrents/files", (string hash) => Results.Json(Torrents.Where(t => t.Id == hash).SelectMany(t => t.Files.Select((f, i) => new { index = i, name = t.Root == t.Folder ? f.Path : $"{t.Name}/{f.Path}", size = f.Size, priority = 1, progress = t.Done }))));
        at.MapPost("/torrents/createCategory", () => Results.Ok());
        at.MapPost("/torrents/add", async (HttpRequest r) =>
        {
            var form = await r.ReadFormAsync();
            byte[]? file = null;
            if (form.Files.Count > 0) { using var m = new MemoryStream(); await form.Files[0].CopyToAsync(m); file = m.ToArray(); }
            var magnet = form["urls"].ToString();
            var hash = file is null ? Movo.Downloads.TorrentFile.MagnetHash(magnet) : Movo.Downloads.TorrentFile.Hash(file);
            var name = file is null ? Uri.UnescapeDataString(Regex.Match(magnet, "dn=([^&]+)").Groups[1].Value) : Called(file) ?? hash;
            var folder = form["savepath"].ToString() is { Length: > 0 } f ? f : Finished;
            var load = Make(hash, name, file is null ? 4_000_000_000 : Movo.Downloads.TorrentFile.Size(file), Sites.Named(name), form["category"].ToString(), folder);
            foreach (var tag in form["tags"].ToString().Split(',', StringSplitOptions.RemoveEmptyEntries)) load.Tags.Add(tag);
            // movo's own test: a small file that is there already
            if (Here(folder) is { } here && System.IO.File.Exists(Path.Combine(here, name))) load.Done = 1;
            else if (name.StartsWith(".movo-test") || name == "movo-test") load.Failed = true;
            Torrents.RemoveAll(t => t.Id == hash);
            Torrents.Add(load);
            return Results.Text("Ok.");
        });
        Do("delete", (t, form) => { Torrents.Remove(t); if (form["deleteFiles"] == "true") Clean(t); });
        foreach (var stop in new[] { "stop", "pause" }) Do(stop, (t, _) => t.Paused = true);
        foreach (var go in new[] { "start", "resume" }) Do(go, (t, _) => t.Paused = false);
        Do("recheck", (t, _) => (t.Failed, t.Error) = (false, null));
        Do("setDownloadPath", (t, form) => t.Until = form["path"]);
        Do("setSavePath", (t, form) => t.Folder = form["path"].ToString());
        Do("addTags", (t, form) => t.Tags.UnionWith(form["tags"].ToString().Split(',')));
        Do("removeTags", (t, form) => t.Tags.ExceptWith(form["tags"].ToString().Split(',')));

        void Do(string action, Action<Load, IFormCollection> what) => at.MapPost($"/torrents/{action}", async (HttpRequest r) =>
        {
            var form = await r.ReadFormAsync();
            // The two that set a path call it id
            var which = (form.ContainsKey("id") ? form["id"] : form["hashes"]).ToString().Split('|');
            foreach (var t in Torrents.Where(t => which.Contains(t.Id)).ToList()) what(t, form);
            return Results.Ok();
        });
    }

    /// <summary>The name in a torrent stands after its length in bytes, and after the names of its files.</summary>
    static string? Called(byte[] file)
    {
        // One letter for each byte, so that places in the text are places in the file
        if (Regex.Matches(Encoding.Latin1.GetString(file), @"4:name(\d+):").LastOrDefault() is not { } m) return null;
        return Encoding.UTF8.GetString(file, m.Index + m.Length, int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture));
    }

    static IResult Signed(HttpContext c) { c.Response.Cookies.Append("SID", "made-up"); return Results.Text("Ok."); }

    static void Clean(Load l)
    {
        foreach (var (path, _) in l.Files) try { System.IO.File.Delete(Path.Combine(l.Root, path)); } catch (IOException) { }
        if (l.Root != l.Folder && Directory.Exists(l.Root) && !Directory.EnumerateFileSystemEntries(l.Root).Any()) Directory.Delete(l.Root);
    }

    object View(Load t) => new
    {
        hash = t.Id, name = t.Name, progress = t.Done, size = t.Size, dlspeed = Runs(t) ? (long)(Shown * 1e6) : 0, eta = Runs(t) ? (long)(t.Size * (1 - t.Done) / (Speed * 1e6)) : 8640000,
        state = t.Failed ? t.Error is null ? "missingFiles" : "error" : t.Ready ? "stalledUP" : t.Paused ? "stoppedDL" : t.Alone ? "stalledDL" : "downloading", error = t.Error ?? "", save_path = t.Folder, download_path = t.Until ?? "", content_path = t.Root == t.Folder ? Path.Combine(t.Folder, t.Name) : t.Root,
        category = t.Category, tags = string.Join(", ", t.Tags), ratio = 0.4, seeding_time = 60, num_seeds = t.Alone ? 0 : 12, num_leechs = t.Alone ? 0 : 3,
    };

    // ---------- SABnzbd ----------

    public void MapSabnzbd(IEndpointRouteBuilder at) => at.MapMethods("/sabnzbd/api", ["GET", "POST"], async (HttpRequest r) =>
    {
        var form = r.HasFormContentType ? await r.ReadFormAsync() : null;
        string Of(string key) => form is not null && form.TryGetValue(key, out var v) ? v.ToString() : r.Query[key].ToString();
        var (mode, name, value) = (Of("mode"), Of("name"), Of("value"));
        if (mode == "version") return Results.Json(new { version = "5.2" });
        if (Of("apikey") is { } key && (key.Length == 0 || key.Contains("wrong"))) return Results.Json(new { status = false, error = "API Key Incorrect" });
        switch (mode)
        {
            case "get_config" when Of("section") == "categories": return Results.Json(new { config = new { categories = new[] { new { name = "*", dir = "" }, new { name = "movo", dir = "" } } } });
            case "get_config": return Results.Json(new { config = new { misc = new { download_dir = SabUnfinished, complete_dir = Finished } } });
            case "set_config": if (Of("keyword") == "download_dir") SabUnfinished = value; return Results.Json(new { config = new { misc = new { download_dir = SabUnfinished } } });
            case "status": return Results.Json(new { status = new { completedir = Finished, downloaddir = SabUnfinished } });
            case "addfile":
                using (var m = new MemoryStream())
                {
                    if (form is null || form.Files.Count == 0) return Results.Json(new { status = false, error = "No file" });
                    await form.Files[0].CopyToAsync(m);
                    var nzb = Encoding.UTF8.GetString(m.ToArray());
                    var called = Of("nzbname") is { Length: > 0 } n ? n : Regex.Match(nzb, "subject=\"([^\"]+)").Groups[1].Value;
                    var load = Make($"SABnzbd_nzo_{Guid.NewGuid():N}"[..20], called, Regex.Matches(nzb, "bytes=\"(\\d+)").Sum(b => long.Parse(b.Groups[1].Value, CultureInfo.InvariantCulture)), Sites.Named(called), Of("cat"), Finished);
                    Jobs.Add(load);
                    return Results.Json(new { status = true, nzo_ids = new[] { load.Id } });
                }
            // movo asks it to open a file on its own disk, to see whether both mean the same folder
            case "addlocalfile":
                if (Here(name) is not { } there || !System.IO.File.Exists(there)) return Results.Json(new { status = false, error = "No file" });
                var opened = Make($"SABnzbd_nzo_{Guid.NewGuid():N}"[..20], Of("nzbname"), new FileInfo(there).Length, null, Of("cat"), Finished);
                opened.Paused = Of("priority") == "-2";
                Jobs.Add(opened);
                return Results.Json(new { status = true, nzo_ids = new[] { opened.Id } });
            case "queue" when name is "pause" or "resume": foreach (var j in Jobs.Where(j => j.Id == value)) j.Paused = name == "pause"; return Results.Json(new { status = true });
            case "queue" or "history" when name == "delete": return Results.Json(new { status = Jobs.RemoveAll(j => j.Id == value) > 0 });
            case "queue": return Results.Json(new { queue = new { paused = false, kbpersec = $"{Shown * 1000:0.0}", slots = Jobs.Where(j => j is { Ready: false, Failed: false }).Select(j => new { nzo_id = j.Id, filename = j.Name, cat = j.Category, status = j.Paused ? "Paused" : "Downloading", mb = Mb(j.Size), mbleft = Mb(j.Size * (1 - j.Done)), timeleft = TimeSpan.FromSeconds(Math.Round(j.Size * (1 - j.Done) / (Speed * 1e6))).ToString("h\\:mm\\:ss", CultureInfo.InvariantCulture), labels = Array.Empty<string>() }) } });
            case "history": return Results.Json(new { history = new { slots = Jobs.Where(j => j.Ready || j.Failed).Select(j => new { nzo_id = j.Id, name = j.Name, category = j.Category, status = j.Failed ? "Failed" : "Completed", storage = j.Root, fail_message = j.Error ?? "", bytes = j.Size }) } });
            case "retry": foreach (var j in Jobs.Where(j => j.Id == value)) (j.Failed, j.Error, j.Done) = (false, null, 0); return Results.Json(new { status = true, nzo_id = value });
            default: return Results.Json(new { status = false, error = "not implemented" });
        }
    });

    static string Mb(double bytes) => (bytes / (1 << 20)).ToString("0.00", CultureInfo.InvariantCulture);
}

/// <summary>Jellyfin with the household's accounts. Every password is right, except one with "wrong" in it.</summary>
public sealed class Player
{
    static readonly JsonSerializerOptions AsIs = new();
    static readonly (string Id, string Name, bool Admin)[] People = [("j-nora", "Nóra", true), ("j-aron", "Áron", false), ("j-lili", "Lili", false), ("j-mate", "Máté", false), ("j-dora", "Dóra", false)];

    public bool Down { get; set; }
    public HashSet<string> Has { get; } = [];
    public Dictionary<(string Person, string Series), (int Season, int Number, int Percent)> Seen { get; } = [];
    readonly Dictionary<string, bool> keys = new() { [Key] = true };
    int looks;

    public const string Key = "0123456789abcdef0123456789abcdef";

    static object View((string Id, string Name, bool Admin) p) => new { p.Id, p.Name, Policy = new { IsAdministrator = p.Admin, IsDisabled = false } };
    static IResult Say(object? o) => Results.Json(o, AsIs);

    public void Map(IEndpointRouteBuilder all)
    {
        var at = all.MapGroup("/jellyfin");
        bool Admin(HttpRequest r) => Regex.Match(r.Headers.Authorization.ToString(), "Token=\"(\\w+)\"") is { Success: true } m && !m.Groups[1].Value.Contains("wrong");
        IResult Signed((string Id, string Name, bool Admin) p) => Say(new { User = View(p), AccessToken = $"t{p.Id[2..]}", ServerId = "server1" });
        var info = new { Id = "server1", ServerName = "Jellyfin", Version = "10.11.4", ProductName = "Jellyfin Server" };
        at.MapGet("/System/Info/Public", () => Say(info));
        at.MapGet("/System/Info", (HttpRequest r) => Admin(r) ? Say(info) : Results.Unauthorized());
        at.MapPost("/Users/AuthenticateByName", async (HttpRequest r) =>
        {
            var body = (await JsonDocument.ParseAsync(r.Body)).RootElement.EnumerateObject().ToDictionary(p => p.Name.ToLowerInvariant(), p => p.Value.GetString() ?? "");
            var who = People.FirstOrDefault(p => Movo.Catalogue.Titles.Fold(p.Name) == Movo.Catalogue.Titles.Fold(body["username"]));
            // Any other name is somebody who manages Jellyfin, as in the prototype
            if (who.Id is null) who = ("j-admin", body["username"], true);
            return body["username"].Length > 0 && body["pw"].Length > 0 && !body["pw"].Contains("wrong") ? Signed(who) : Results.Unauthorized();
        });
        at.MapGet("/QuickConnect/Enabled", () => Say(true));
        at.MapPost("/QuickConnect/Initiate", () => { looks = 0; return Say(new { Secret = "quicksecret", Code = "482913", Authenticated = false }); });
        at.MapGet("/QuickConnect/Connect", (string secret) => Say(new { Secret = secret, Code = "482913", Authenticated = ++looks >= 3 }));
        at.MapPost("/Users/AuthenticateWithQuickConnect", () => Signed(People[0]));
        at.MapPost("/Sessions/Logout", () => Results.NoContent());
        at.MapGet("/Auth/Keys", () => Say(new { Items = keys.Select(k => new { AccessToken = k.Key, AppName = "movo", DateCreated = "2026-12-01T10:00:00Z" }) }));
        at.MapPost("/Auth/Keys", () => Results.NoContent());
        at.MapGet("/Users", (HttpRequest r) => Admin(r) ? Say(People.Select(View)) : Results.Unauthorized());
        at.MapGet("/Library/VirtualFolders", (HttpRequest r) => Admin(r) ? Say(new object[] { new { Name = "Movies", Locations = new[] { "/media/Movies" }, CollectionType = "movies", ItemId = "l1" }, new { Name = "Series", Locations = new[] { "/media/Series" }, CollectionType = "tvshows", ItemId = "l2" } }) : Results.Unauthorized());
        // Where somebody is in a series, and what they have seen of it
        object Episode(string series, int season, int n, int percent) => new { Id = $"{series}-{season}-{n}", Name = $"Episode {n}", ParentIndexNumber = season, IndexNumber = n, UserData = new { PlayedPercentage = percent, Played = false } };
        at.MapGet("/Shows/NextUp", (string userId, string seriesId) => Say(new { Items = Seen.TryGetValue((userId, seriesId), out var x) ? new[] { Episode(seriesId, x.Season, x.Number, x.Percent) } : [] }));
        at.MapPost("/Library/Media/Updated", () => { All = true; return Results.NoContent(); });
        at.MapPost("/Library/Refresh", () => { All = true; return Results.NoContent(); });
// Everything in one library, or what fits a search, with its place on the disk
        at.MapGet("/Items", (string? parentId, string? searchTerm, string? includeItemTypes, string? userId, bool? isPlayed) => isPlayed == true ? Say(new { Items = Seen.TryGetValue((userId ?? "", parentId ?? ""), out var x)
            ? Worlds.Title(parentId!).Seasons.SelectMany((s, i) => s.Select((_, n) => (Season: i + 1, Number: n + 1))).TakeWhile(e => (e.Season, e.Number) != (x.Season, x.Number)).Select(e => Episode(parentId!, e.Season, e.Number, 100)) : [] }) : Say(new { Items = Worlds.Titles
            .Where(t => (All || Has.Contains(t.Id)) && (searchTerm is null || t.Name.Contains(searchTerm, StringComparison.OrdinalIgnoreCase)))
            .Select(t => (Title: t, Kind: t.Kind is TitleKind.Movie ? "Movie" : "Series", Path: At(t)))
            .Where(x => (includeItemTypes is null || includeItemTypes.Split(',').Contains(x.Kind)) && (parentId is null || x.Path is not null && x.Kind == (parentId == "l1" ? "Movie" : "Series")))
            .Select(x => new { x.Title.Id, x.Title.Name, ProductionYear = x.Title.Year, ProviderIds = new Dictionary<string, string> { ["Tmdb"] = $"{x.Title.Number}" }, x.Path }) }));

        // A film is its file, and a series its folder
        static string? At(Title t)
        {
            var root = t.Kind is TitleKind.Movie ? "/media/Movies" : "/media/Series";
            static string Plain(string text) => Movo.Catalogue.Titles.Fold(text.Replace(":", ""));
            var folder = Directory.Exists(root) ? Directory.EnumerateDirectories(root).FirstOrDefault(d => Plain(System.IO.Path.GetFileName(d)) == Plain($"{t.Name} ({t.Year})")) : null;
            return folder is null || t.Kind is TitleKind.Series ? folder : Directory.EnumerateFiles(folder, "*.mkv").Order(StringComparer.Ordinal).FirstOrDefault();
        }
    }

    /// <summary>After the first news it looked at its folders again.</summary>
    public bool All { get; set; }
}
