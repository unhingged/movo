using Movo;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;
using Movo.Notify;
using Movo.People;
using Movo.Requests;

namespace Staging;

/// <summary>
/// Makes the prototype's world real. What lies on the disks is written there and read by movo itself. A request goes its real way, at the times the
/// prototype says: somebody asks, somebody approves, movo looks, picks and hands over. Only what is long past is put into the database.
/// </summary>
public sealed class Fill(World w)
{
    readonly JsonObject s = w.State;
    readonly DateTimeOffset now = w.State.Moment("now")!.Value;
    bool Ready => s["setup"].Is("done");
    bool Anybody => s.Each("people").Any();

    /// <summary>The first setup looks through the same folders, so what lies in them is the same. A home that is set up and has nothing really has nothing.</summary>
    JsonObject Have => s["have"]!.AsObject() is var have && (have.Count > 0 || Ready) ? have : Worlds.World("home")!["have"]!.AsObject();
    /// <summary>Folders movo was told to leave out, and what lies in them.</summary>
    IEnumerable<JsonObject> Left => s.Each("left").SelectMany(l => l.Each("l"));
    /// <summary>What is in the library under a title that isn't its own.</summary>
    IEnumerable<(string Path, string Title)> Wrong => s["have"]!.AsObject().Where(h => h.Value?.AsObject().Text("file") is not null).Select(h => ($"/media/{h.Value!.AsObject().Text("file")}", Worlds.Title(h.Key).MovoId));
    IEnumerable<JsonObject> Unmatched => s["have"]!.AsObject().Count > 0 || Ready ? s.Each("unmatched") : Worlds.World("home")!.Each("unmatched");

    public async Task Run()
    {
        var clock = System.Diagnostics.Stopwatch.StartNew();
        List<string> took = [];
        FillSubtitles.Of(s, Have);
        async Task Do(string name, Func<Task> what) { var from = clock.ElapsedMilliseconds; await what(); took.Add($"{name} {clock.ElapsedMilliseconds - from}"); }
        Disks();
        w.Clock.Set(now.AddDays(-8));
        Services();
        await Do("start", () => w.Start());
        if (w.Locked) return;
        w.Forget();
        w.Secrets.Clear();
        w.Devices.Clear();
        if (answers is { } had) await w.Rows(db => { foreach (var a in had.Answers) a.At = now; db.AddRange(had.Answers); db.AddRange(had.Titles); });
        await Do("people", People);
        await Do("connected", Connected);
        var past = s.Each("requests").Where(r => r.Text("state") == "ready").ToList();
        if (s.Each("folders").Any()) await w.Rows(db =>
        {
            foreach (var (f, i) in s.Each("folders").Select((f, i) => (f, i))) db.Add(new Folder { Id = f.Text("id")!, Path = f.Text("path")!, Kind = f.Text("kind") == "series" ? TitleKind.Series : TitleKind.Movie, Tag = f.Text("tag"), QualityId = f.Text("quality"), AddedAt = now.AddDays(-200).AddMinutes(i) });
        });
        await Do("past", async () => { foreach (var r in past) await Request(r); });
        Library();
        await Do("read", Read);
        await Do("lately", Lately);
        await Do("backup", Backup);
        await Do("requests", async () => { foreach (var r in s.Each("requests").Except(past).OrderBy(r => r.Number("at"))) await Request(r); });
        // movo knows a disk by its name once it has seen it
        if (Drives.Any(d => d.Is("gone"))) await w.Ask("nora", "GET", "/files/places");
        Full();
        w.Clock.Set(now);
        if (!w.Outside.Programs.QBittorrentDown) await Do("moved", () => w.Rounds.Settle());
        Loose();
        Closed();
        await Do("told", Told);
        await Do("tidy", Tidy);
        await Do("looked", Looked);
        await Do("counts", Counts);
        await Do("refused", Refuse);
        await Do("parted", Parted);
        await Do("subtitles", () => FillSubtitles.Run(w));
        Machine.Level();
        await Do("notify", () => FillNotify.Run(w));
        if (Anybody) await Do("places", () => Film.Fill(w));
        if (Anybody && answers is null) await w.Use<Db>(async db => answers = ([.. await db.Set<Answer>().AsNoTracking().Where(a => !a.Key.StartsWith("omdb/")).ToListAsync()], [.. await db.Set<Known>().AsNoTracking().ToListAsync()]));
        // Everything above needed the movie database. A setup that hasn't come that far, or left it out, has no key yet
        if (Anybody && !Ready && (Step("step") is "welcome" or "owner" or "tmdb" || s["setup"].Texts("skipped").Contains("tmdb"))) await w.Set<Movo.Catalogue.CatalogueSettings>(c => c.Key = null);
        w.Outside.Web.Quick = false;
        if (Environment.GetEnvironmentVariable("STAGE_TIMES") is not null) Console.WriteLine(string.Join(", ", took));
    }

    /// <summary>What the movie database said when the first world was filled. movo asks it 20 times a second at most, and a movo that runs for a while has most of it.</summary>
    static (IReadOnlyList<Answer> Answers, IReadOnlyList<Known> Titles)? answers;

    // ---------- Disks ----------

    /// <summary>The prototype adds the third one as soon as a page about folders opens: M.fit in files.js.</summary>
    IEnumerable<JsonObject> Drives => (s.Each("disks").Any() ? s.Each("disks") : Worlds.World("home")!.Each("disks")).ToList() is var all && all.Any(d => d.Text("at") == "/archive") ? all
        : all.Append(new JsonObject { ["at"] = "/archive", ["free"] = 310.0, ["total"] = 2000.0 });

    /// <summary>The names that movo has made white already. A movo that just started begins with them after a few minutes, and the prototype shows one that has been here for a while.</summary>
    static void Names()
    {
        var art = Directory.CreateDirectory(Path.Combine(World.Data, "art")).FullName;
        foreach (var t in Worlds.Titles) if (Worlds.Picture($"{t.Id}-white.png") is var white && File.Exists(white)) File.Copy(white, Path.Combine(art, $"{t.Id}-logo.png{Whites.Made}"), true);
    }

    void Disks()
    {
        Machine.NoRooms();
        Machine.Disk(World.Data);
        Names();
        foreach (var d in new[] { "/media", "/ssd", "/archive" }) Machine.Gone(d);
        foreach (var d in Drives)
        {
            var at = d.Text("at")!;
            Machine.Disk(at);
            Machine.Room(at, d.Number("total")!.Value * .4, d.Number("total")!.Value);
        }

        foreach (var folder in s.Each("folders").Select(f => f.Text("path")!).Concat(["/media/Movies", "/media/Series", "/media/Kids", "/media/Home", "/media/downloads", "/archive/Old movies", .. (s["co"].Each("seen")).Select(f => f.Text("path")!)])) Directory.CreateDirectory(folder);
        Directory.CreateDirectory("/ssd/unfinished");
        if (s.Each("clients").Any(c => c.Text("id") == "sabnzbd")) Directory.CreateDirectory("/media/incomplete");
        if (s["paths"]?["temp"].Text("path") is { Length: > 0 } temp && !temp.StartsWith("/ssd")) Directory.CreateDirectory(temp);
    }

    /// <summary>The disks are as full as this world says, and one may be gone. Before this there was room, or nothing of the past could have come in.</summary>
    void Full()
    {
        foreach (var d in Drives)
        {
            var (at, free) = (d.Text("at")!, d.Number("free")!.Value);
            if (at == "/media") free = s.Each("folders").Where(f => f.Number("free") is not null).Select(f => f.Number("free")!.Value).Append(free).Min();
            if (d.Is("gone")) Machine.Gone(at);
            else Machine.Room(at, free, d.Number("total")!.Value);
        }
    }

    /// <summary>A folder movo may read and not write in. movo is root in here, so only a disk of its own can say no.</summary>
    void Closed()
    {
        const string old = "/archive/Old movies";
        if (w.What != "co-write") return;
        Machine.Disk(old);
        Machine.Lock(old, true);
    }

    void Library()
    {
        foreach (var (id, h) in Have)
        {
            if (h is null) continue;
            var (title, folder, size, q, added) = (Worlds.Title(id), h.Text("path")!, (long)(h.Number("size")!.Value * 1e9), h.Text("q")!, h.Moment("added")!.Value);
            var name = Path.GetFileName(folder);
            if (Directory.Exists(folder)) Directory.Delete(folder, true);
            // movo reads the languages from the names, and the prototype's rule for them is this one
            string first = title.Language, sound = string.Join(' ', (h.Texts("sound") is { Length: > 0 } said ? said : id.Length % 2 == 1 ? ["English", "Hungarian"] : ["English"]).Select(l => l == "English" ? first : l).Distinct());
            // One that movo took for this title, and that is another one
            if (h.Text("file") is { } wrong) { Put($"/media/{wrong}", size, q, added, h.Number("min") ?? 155, title, "English"); continue; }
            // One that somebody had before movo, alone or beside the one movo brought
            if (h.Text("mine") is { } mine)
            {
                var alone = h.Number("mineSize") is null;
                Put($"{folder}/{mine}", (long)((h.Number("mineSize") ?? h.Number("size"))!.Value * 1e9), mine.Contains("720p") ? "720p" : "1080p", added.AddDays(-30), title.Minutes, alone ? title : null, sound);
                if (alone) continue;
            }
            if (title.Kind is TitleKind.Movie) { Put($"{folder}/{name} {q} {sound}.mkv", size, q, added, title.Minutes, title, sound); continue; }

            // What isn't out yet can't be here
            var (gaps, today) = (h["gaps"]?.AsObject(), now.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));
            var all = h.Numbers("seasons").SelectMany(n => Enumerable.Range(1, title.Seasons[n - 1].Count).Where(e => string.CompareOrdinal(title.Seasons[n - 1][e - 1].Date, today) <= 0 && (gaps?[$"{n}"] is not JsonArray g || g.All(x => (int)x! != e))).Select(e => (Season: n, Number: e))).ToList();
            var show = name[..name.LastIndexOf(" (", StringComparison.Ordinal)];
            foreach (var e in all) Put($"{folder}/Season {e.Season:00}/{show} S{e.Season:00}E{e.Number:00} {q} {sound}.mkv", size / all.Count, q, added, title.Seasons[e.Season - 1][e.Number - 1].Minutes, title, sound);
        }

        foreach (var u in Unmatched.Concat(Left)) Put($"/media/{u.Text("file")}", (long)((u.Number("size") ?? 8) * 1e9), u.Text("file")!.Contains("2160p") ? "2160p" : u.Text("file")!.Contains("720p") ? "720p" : "1080p", now.AddDays(-20), u.Number("min") is { } min and > 0 ? min : 34);

        static void Put(string path, long size, string q, DateTimeOffset at, double minutes, Title? title = null, string sound = "")
        {
            var lines = q == "2160p" ? 2160 : q == "720p" ? 720 : 1080;
            Programs.File(path, size, lines, minutes: minutes, film: title is not null ? FillSubtitles.Film(title, path, lines, FillSubtitles.Sounds(sound.Split(' ')), minutes) : null);
            File.SetLastWriteTimeUtc(path, at.UtcDateTime);
            if (title is not null) FillSubtitles.Beside(title, path, minutes);
        }
    }

    // ---------- What is connected ----------

    void Services()
    {
        var o = w.Outside;
        o.Sites.Wanted = Wanted;
        o.Programs.Unfinished = s["paths"]?["temp"].Is("on") == true ? s["paths"]!["temp"].Text("path") : null;
        o.Resend.UsedToday = (int)(s["mail"].Number("used") ?? 0);
    }

    /// <summary>What a request for this series asks for. Without one, what the library doesn't have.</summary>
    IReadOnlyList<int> Wanted(Title t) => w.Use<Db, IReadOnlyList<int>>(async db =>
    {
        int[] every = [.. Enumerable.Range(1, t.Seasons.Count)];
        var ask = (await db.Set<Request>().AsNoTracking().Where(r => r.TitleId == t.MovoId && r.GoneAt == null).ToListAsync()).FirstOrDefault(r => r.State is not (RequestState.Ready or RequestState.Declined));
        if (ask is not null) return ask.Wish.Episodes.Count > 0 ? [] : ask.Wish.Seasons.Count > 0 ? [.. ask.Wish.Seasons.Order()] : every;
        return s["have"]?[t.Id] is JsonObject h ? h.Numbers("missing") : every;
    }).GetAwaiter().GetResult();

    static string Lock(IServiceProvider all, string secret) => all.GetRequiredService<Secrets>().Lock(secret);

    async Task People()
    {
        await w.Rows(db =>
        {
            foreach (var (p, i) in s.Each("people").Select((p, i) => (p, i)))
            {
                var (id, jellyfin) = (p.Text("id")!, p.Text("via") == "jellyfin" || s["seen"]?[p.Text("id")!] is not null);
                db.People.Add(new()
                {
                    Id = id, Name = p.Text("name")!, Email = p.Text("email"), Role = Enum.Parse<Role>(p.Text("role")!, true), SkipsApproval = p.Text("role") == "owner", JellyfinId = jellyfin ? $"j-{id}" : null, PasswordHash = jellyfin ? null : "stage:1", JoinedAt = now.AddDays(-60).AddMinutes(i),
                    Limit = p["limit"] is JsonObject l ? new((int)l.Number("n")!, Enum.Parse<LimitPer>(l.Text("per")!, true)) : null, SeenAt = p.Moment("seen"), Picture = p.Text("picture"),
                });
            }
        });
        await w.Rows(db =>
        {
            foreach (var p in s.Each("people"))
                foreach (var (d, i) in p["devices"]!.AsArray().Select((d, i) => (d, i)))
                {
                    var (id, device, secret) = (p.Text("id")!, (string)d![0]!, Ids.Secret());
                    db.Sessions.Add(new() { Id = Ids.New(), PersonId = id, TokenHash = Ids.Hash(secret), Device = device, StartedAt = now.AddDays(-30).AddMinutes(-i), SeenAt = p.Moment("seen")!.Value });
                    // The prototype is on a computer
                    if (i == 0 || device.Contains("Mac")) w.Devices[id] = secret;
                    db.Add(new KnownDevice { PersonId = id, Device = device });
                }
        });
        // The prototype's page for joining takes the link as given, and movo wants an invite behind it
        var link = Worlds.Case(w.What)?["web"] is { } web && web.Text("at") == "join" && web["p"].Text("code") is { } open && s.Each("invites").All(i => i.Text("code") != open)
            ? new[] { new JsonObject { ["code"] = open, ["role"] = "member", ["by"] = web["p"].Text("by"), ["at"] = (double)now.AddMinutes(-40).ToUnixTimeMilliseconds(), ["until"] = (double)now.AddDays(7).ToUnixTimeMilliseconds() } } : [];
        foreach (var i in s.Each("invites").Concat(link))
        {
            var (secret, code) = (Ids.Secret(), i.Text("code")!);
            w.Secrets[code] = secret;
            await w.Rows(db => db.Add(new Invite
            {
                Id = $"{code.ToLowerInvariant()}xx"[..6] + Ids.New(), SecretHash = Ids.Hash(secret), Locked = Lock(w.Host.Services, secret), ById = i.Text("by")!, Role = Enum.Parse<Role>(i.Text("role")!, true), Times = 1, MadeAt = i.Moment("at")!.Value, EndsAt = i.Moment("until")!.Value, SentTo = i.Text("mail"),
            }));
        }
    }

    /// <summary>The steps of the first setup, by the names the real pages give them.</summary>
    string[] Guide => ["welcome", "owner", "tmdb", "folders", "library", "quality", "indexers", "clients", "player", "subtitles", "scores", "messages", "household", "done"];

    string Step(string key) => Guide[(int)(s["setup"].Number(key) ?? s["setup"].Number("step") ?? 0)];

    async Task Connected()
    {
        var all = w.Host.Services;
        var address = s["server"].Text("url")!;
        // The prototype's household lives in Hungary
        await w.Set<Movo.Catalogue.CatalogueSettings>(c => (c.Region, c.Key) = ("HU", Anybody ? Lock(all, "5a6e5a6e5a6e5a6e5a6e5a6e5a6e5a6e") : null));
        // IMDb's scores came this morning, and what OMDb says about the prototype's titles is here already when there is a key
        Scores.Had(World.Data, now);
        await w.Set<Movo.Catalogue.ScoreSettings>(c => (c.Imdb, c.Key) = (s["imdb"] is not JsonValue off || (bool)off, s["omdb"].Text("key") is { } omdb ? Lock(all, omdb) : null));
        if (s["omdb"] is JsonObject o)
        {
            await w.Set<Movo.Catalogue.OmdbUse>(u => (u.Day, u.Asked) = (DateOnly.FromDateTime(now.UtcDateTime), (int)(o.Number("asked") ?? 0)));
            await w.Rows(db => db.AddRange(Scores.Known(now)));
        }

        foreach (var (person, series) in s["seen"] as JsonObject ?? [])
            foreach (var (title, at) in series!.AsObject()) w.Outside.Player.Seen[($"j-{person}", title)] = ((int)at![0]!, (int)at[1]!, (int)(at[2] ?? 0)!);
        await w.Set<ServerInfo>(i => { i.Name = Anybody ? s["server"].Text("name")! : i.Name; i.SetupDone = Ready; if (Ready) i.Address = address; });
        if (Ready) await w.Set<Movo.Notify.Addresses>(a => a.Home = address);
        // Without a download app the past couldn't have happened, so an owner who has none yet had one until now
        await Apps(Bare ? Worlds.World("home")! : s);
        if (!Ready && Anybody)
        {
            await w.Set<Movo.People.SetupGuide>(g => (g.At, g.Far, g.Skipped) = (Step("step"), Step("max"), [.. s["setup"].Texts("skipped")]));
        }

        if (s["paths"] is JsonObject paths)
            await w.Set<Places>(p =>
            {
                p.Temp = paths["temp"].Is("on");
                p.Unfinished = p.TheirUnfinished = p.Temp ? paths["temp"].Text("path") : null;
                p.After = Enum.Parse<AfterDownload>(paths.Text("after")!, true);
            });
        if (s["player"] is JsonObject player) await w.Set<SavedPlayer>(p => (p.Address, p.LockedKey, p.ServerId, p.Version, p.Libraries) = (player.Text("url"), Lock(all, Player.Key), "server1", "10.11.4", [.. player.Texts("libs").Select(l => l == "Series" ? "l2" : "l1")]));
        if (s["mail"] is JsonObject mail)
        {
            await w.Set<EmailAccount>(e => (e.From, e.Domain, e.Key) = (mail.Text("from"), mail.Text("domain"), Lock(all, "re_StageStageStage9fQ2")));
            await w.Set<EmailDay>(d => (d.Day, d.Used, d.Full) = (DateOnly.FromDateTime(now.UtcDateTime), (int)(mail.Number("used") ?? 0), mail.Text("state") == "limit"));
        }

        if (s["mailSetup"] is JsonObject draft)
            await w.Set<EmailPlan>(p => (p.Started, p.Done, p.Domain, p.From, p.Key) = (true, [EmailStep.Account, EmailStep.Domain, EmailStep.Records, EmailStep.Key, EmailStep.From], draft.Text("domain"), draft.Text("from"), Lock(all, "re_StageStageStage9fQ2")));
        if (all.GetRequiredService<IUpdates>() is StandInUpdates updates)
        {
            if (s["server"].Text("host") == "docker") (updates.ByButton, updates.Command) = (false, "docker compose pull\ndocker compose up -d");
            updates.CanCheck = !s["server"].Is("noKey");
            if (s["server"].Text("newer") is { } newer) await Newer(updates, newer);
        }
        if (!Anybody)
        {
            // Nobody has connected anything, and movo has read its list of sites all the same
            w.Clock.Set(now);
            using var sites = new HttpClient { BaseAddress = new($"{w.Outside.At}/sites/") };
            (await sites.PostAsJsonAsync("_reset?quick=true", new { })).EnsureSuccessStatusCode();
            await all.GetRequiredService<Movo.Indexers.Lists>().Refresh(default);
            return;
        }

        if (Ready && s["quality"] is JsonObject q) await w.Ask("nora", "PUT", "/quality", new { movies = q.Text("movies"), series = q.Text("series"), languages = q.Texts("langs") }, false);
        await Indexers();
    }

    bool Bare => Ready && !s.Each("clients").Any();

    async Task Parted()
    {
        if (Bare) await Apps(s);
        if (s["co"].Text("theirs") is { } theirs) w.Outside.Programs.Finished = theirs;
    }

    Task Apps(JsonObject world) => w.Set<SavedApps>(a => a.All = [.. world.Each("clients").Select(c => c.Text("id") == "qbittorrent"
            ? new SavedApp(AppKind.QBittorrent, c.Text("url")!, "admin", Lock(w.Host.Services, "a-password"), null, c.Text("version"), "/media/downloads", "/media/downloads")
            : new SavedApp(AppKind.Sabnzbd, c.Text("url")!, null, null, Lock(w.Host.Services, Player.Key), c.Text("version"), "/media/downloads", "/media/downloads"))]);

    Task Newer(StandInUpdates updates, string newer)
    {
        updates.Newer = new(newer, []);
        updates.Bad = s["server"].Is("upBad");
        return Task.CompletedTask;
    }

    /// <summary>The Indexers part fills its own. It takes a use case it knows, or a world.</summary>
    async Task Indexers()
    {
        w.Clock.Set(now);
        using var movo = await w.As("nora");
        using var sites = new HttpClient { BaseAddress = new($"{w.Outside.At}/sites/") };
        // The past was made with the sites of home. A use case may have others, and they come after it
        await FillSites.Fill("home", movo, sites, now);
        w.Outside.Web.Quick = true;
        foreach (var i in (await w.Ask("nora", "GET", "/indexers"))!.AsArray()) before[i!.Text("id")!] = (await w.Ask("nora", "GET", $"/indexers/{i.Text("id")}"))!;
        w.Clock.Set(now.AddDays(-8));
    }

    readonly Dictionary<string, JsonNode> before = [];

    /// <summary>Whether this use case begins with other indexers than home, or with one that is in trouble.</summary>
    bool Own => Anybody && !Refused && string.Join(' ', Listed(s)) != string.Join(' ', Listed(Worlds.World("home")!));
    static IEnumerable<string> Listed(JsonObject world) => world.Each("indexers").Select(i => $"{i.Text("id")} {i.Text("state")}");

    /// <summary>Northlight doesn't take the key any more. What it had before that is in the download app already, so this comes last.</summary>
    bool Refused => s.Each("indexers").Any(i => i.Text("id") == "northlight" && i.Text("state") == "down");

    async Task Refuse()
    {
        if (!Refused) return;
        using var sites = new HttpClient { BaseAddress = new($"{w.Outside.At}/sites/") };
        (await sites.PostAsJsonAsync("_set/northlight.example", new { wrong = true })).EnsureSuccessStatusCode();
        var id = (await w.Ask("nora", "GET", "/indexers"))!.AsArray().First(i => i!.Text("name") == "Northlight")!.Text("id");
        await w.Ask("nora", "POST", $"/indexers/{id}/past", new { trouble = "key", troubleAt = new DateTimeOffset(now.Date.AddHours(8), now.Offset) });
    }

    /// <summary>Making the past asked them too. The prototype's counts don't have that.</summary>
    async Task Counts()
    {
        if (Own)
        {
            using var movo = await w.As("nora");
            using var sites = new HttpClient { BaseAddress = new($"{w.Outside.At}/sites/") };
            foreach (var i in (await w.Ask("nora", "GET", "/indexers"))!.AsArray()) await w.Ask("nora", "DELETE", $"/indexers/{i!.Text("id")}");
            await FillSites.Fill(w.What, movo, sites, now);
            return;
        }

        foreach (var (id, i) in before) await w.Ask("nora", "POST", $"/indexers/{id}/past", new { days = i["days"], milliseconds = i["indexer"]?["milliseconds"] ?? i["milliseconds"] });
    }

    // ---------- The library ----------

    /// <summary>The posters beside the sign-in, in the prototype's order. movo hangs up what is popular, and that list has to stay as it is for Discover.</summary>
    async Task Door()
    {
        string[] order = ["dune", "spirited-away", "severance", "amelie", "interstellar", "bluey", "grand-budapest", "parasite", "arcane", "her", "coco", "fury-road"];
        var art = w.Host.Services.GetRequiredService<Art>();
        var wall = new JsonArray();
        foreach (var t in order.Select(Worlds.Title))
            wall.Add(new JsonObject { ["id"] = t.MovoId, ["name"] = t.Name, ["file"] = (await art.Get($"/{t.Id}.jpg", Art.Poster, default, default) ?? throw new InvalidOperationException($"There is no poster of {t.Name}.")).Mark });
        await w.Use<Db>(async db =>
        {
            (await db.Set<Answer>().FirstAsync(a => a.Key == "door")).Json = wall.ToJsonString();
            await db.SaveChangesAsync();
        });
    }

    /// <summary>What movo reads in the name of a file that it asks about.</summary>
    string Said(string path) => Movo.Catalogue.Names.Title(Path.GetFileNameWithoutExtension(path), path.StartsWith("/media/Series", StringComparison.Ordinal) ? TitleKind.Series : TitleKind.Movie, w.Host.Services.GetRequiredService<IReleases>().Read, now.Year)?.Name ?? Path.GetFileNameWithoutExtension(path);

    async Task Read()
    {
        if (!s.Each("folders").Any()) return;
        await w.Rounds.Now("ScanLoop", "DoorLoop");
        await Door();
        await w.Use<Db>(async db =>
        {
            // movo recognises more by itself than the prototype. These are the ones it isn't sure about there, and it has to have heard of what it guesses
            foreach (var g in s.Each("unmatched").Concat(Left).SelectMany(u => u.Texts("guess")).Distinct()) await w.Host.Services.GetRequiredService<ICatalogue>().Title(Worlds.Title(g).MovoId);
            foreach (var u in s.Each("unmatched").Concat(Left))
            {
                var path = $"/media/{u.Text("file")}";
                var row = await db.Set<HeldRow>().FirstAsync(r => r.Path == path);
                if (row.TitleId is { } had && !s["have"]!.AsObject().Any(h => h.Value is not null && Worlds.Title(h.Key).MovoId == had)) await db.Set<HeldTitle>().Where(t => t.TitleId == had).ExecuteDeleteAsync();
                (row.State, row.TitleId) = (FileState.Unsure, null);
                if (await db.Set<FileSet>().FindAsync(row.SetId) is not { } set) db.Add(set = new() { Id = row.SetId, FolderId = row.FolderId });
                (set.Guesses, set.TitleId, set.Said) = ([.. u.Texts("guess").Select(g => Worlds.Title(g).MovoId)], null, false);
                set.Read = Said(path);
            }

            await db.SaveChangesAsync();
            foreach (var l in s.Each("left")) await w.Use<Asks>(a => a.Leave(l.Text("path")!, default));
            foreach (var (path, title) in Wrong)
            {
                var row = await db.Set<HeldRow>().AsNoTracking().FirstAsync(r => r.Path == path);
                await w.Use<Asks>(a => a.Answer([new([row.SetId], title, row.TitleId)], default));
                await db.Set<FileSet>().Where(f => f.Id == row.SetId).ExecuteUpdateAsync(u => u.SetProperty(f => f.Read, Said(path)));
            }

            // movo takes the date of a file only when it reads a folder for the first time, and the past has been in these
            // In the prototype a file is new when somebody says what it is, and the one that was first stays first
            foreach (var (path, added) in Unmatched.Select((u, i) => ($"/media/{u.Text("file")}", now.AddMinutes(-1 - i)))) await db.Set<HeldRow>().Where(r => r.Path == path).ExecuteUpdateAsync(u => u.SetProperty(r => r.AddedAt, added));
            // The wall in setup shows the titles as movo found them, and the prototype has an order for it
            foreach (var ((id, h), n) in Have.Where(h => h.Value is not null).Select((h, n) => (h, n)))
            {
                var (title, added, found) = (Worlds.Title(id).MovoId, h.Moment("added")!.Value, now.AddDays(-8).AddSeconds(n));
                await db.Set<HeldRow>().Where(r => r.TitleId == title).ExecuteUpdateAsync(u => u.SetProperty(r => r.AddedAt, added));
                await db.Set<HeldTitle>().Where(r => r.TitleId == title).ExecuteUpdateAsync(u => u.SetProperty(r => r.AddedAt, added).SetProperty(r => r.FoundAt, found));
            }
        });
    }

    /// <summary>In the prototype movo brought everything in the library: the last five stand under "Filed lately", and a better copy takes the place of any of them.</summary>
    async Task Lately()
    {
        if (!Ready) return;
        // A ready request brought its title as well. What lies there now is the prototype's file, so that is what movo has to know
        var landed = await w.Use<Db, List<Job>>(db => db.Set<Job>().AsNoTracking().Where(j => j.Stage == Stage.Landed).ToListAsync());
        // What movo took for another title was there before movo, and what somebody had
        var mine = s["have"]!.AsObject().Where(h => h.Value is not null && h.Value.AsObject().Text("file") is null && (h.Value.AsObject().Text("mine") is null || h.Value.Number("mineSize") is not null)).OrderByDescending(h => h.Value.Number("added")).ToList();
        foreach (var (id, h) in mine)
        {
            var (title, at) = (await w.Host.Services.GetRequiredService<ICatalogue>().Title(Worlds.Title(id).MovoId), h.Moment("added")!.Value);
            var files = Directory.EnumerateFiles(h.Text("path")!, "*", SearchOption.AllDirectories).Where(f => Path.GetFileName(f) != h.Text("mine")).Order(StringComparer.Ordinal).Select(f => new FileInfo(f)).ToList();
            var facts = new ReleaseFacts(title.Name, title.Year, h.Text("q") == "2160p" ? 2160 : 1080, null, null, false, false, null, [], [], [], null, false);
            EpisodeRef[] Of(string path) => Regex.Match(path, @"S(\d+)E(\d+)") is { Success: true } m ? [new(int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value))] : [];
            string Stamp(FileInfo f) => Movo.Downloads.Disk.Stamp(f.FullName)!;
            static InsideKind Kind(FileInfo f) => f.Extension == ".srt" ? InsideKind.Subtitles : InsideKind.Video;
            var given = h.Texts("tags");
            Placement[] plan = [.. files.Select(f => new Placement($"/media/downloads/{f.Name}", f.FullName, How.Link, f.Length, Kind(f), Of(f.Name), facts) { Done = true, Stamp = Stamp(f) })];
            await w.Use<Db>(async db =>
            {
                var had = landed.FirstOrDefault(j => j.Title.Id == title.Id)?.Id;
                var job = had is null ? null : await db.Set<Job>().FirstAsync(j => j.Id == had);
                if (job is null)
                    db.Add(job = new()
                    {
                        Id = Ids.New(), RequestId = "", Name = Path.GetFileName(h.Text("path")!), Title = title, Protocol = Protocol.Torrent, App = AppKind.QBittorrent, AppId = Ids.Hash(id)[..40], Stage = Stage.Landed, At = at.AddHours(-1), MovedAt = at, EndedAt = at, Percent = 100,
                        Size = files.Where(f => Kind(f) is InsideKind.Video).Sum(f => f.Length), Tags = given.Length > 0 ? given : Tags.Of(title, facts),
                    });
                (job.Plan, job.EndedAt) = (plan, at);
                db.RemoveRange(await db.Set<Filed>().Where(f => f.JobId == job.Id).ToListAsync());
                await db.SaveChangesAsync();
                foreach (var f in files) db.Add(new Filed { Path = f.FullName, TitleId = title.Id, JobId = job.Id, Stamp = Stamp(f), Size = f.Length, Kind = Kind(f), Episodes = Of(f.Name), At = at });
                if (s["tagged"]?[id] is JsonObject fix) db.Add(new Correction { TitleId = title.Id, Tags = fix.ToDictionary(t => t.Key, t => (bool)t.Value!) });
                await db.SaveChangesAsync();
            });
        }

        // What movo asks about two copies stands with the request
        foreach (var r in s.Each("requests").Where(r => r.Text("both") is { Length: > 0 }))
            await w.Use<Db>(db => db.Set<Movo.Requests.Request>().Where(x => x.Id == r.Text("id")).ExecuteUpdateAsync(u => u.SetProperty(x => x.Both, r.Text("both"))));
    }

    // ---------- Requests ----------

    async Task Request(JsonObject r)
    {
        var (id, title, by, state) = (r.Text("id")!, Worlds.Title(r.Text("title")!), r.Texts("by"), r.Text("state")!);
        var steps = r.Each("log").Select(l => (At: l.Moment("at")!.Value, Text: l.Text("text")!)).ToList();
        DateTimeOffset When(string text, double minutes) => steps.FirstOrDefault(l => l.Text.Contains(text)) is { Text: not null } l ? l.At : r.Moment("at")!.Value.AddMinutes(minutes);
        w.Clock.Set(r.Moment("at")!.Value);
        if (r.Is("hand"))
        {
            // Somebody put it into movo's category in the download app
            var added = Sites.Named(r["rel"].Text("name")!)!;
            var there = w.Outside.Programs.Make(Ids.Hash(added.Name)[..40], added.Name, added.Size, added, "movo", "/media/downloads");
            w.Outside.Programs.Torrents.Add(there);
            Whole(there);
            for (var i = 0; i < 3; i++) await w.Rounds.Settle();
            return;
        }

        foreach (var who in by)
        {
            var real = (await w.Ask(who, "POST", "/requests", new { titleId = title.MovoId, seasons = r["seasons"] is JsonArray ? r.Numbers("seasons") : null }))!.Text("requestId") ?? throw new InvalidOperationException($"No request for {title.Name}.");
            if (who == by[0]) await Rename(real, id);
            w.Clock.Skip(TimeSpan.FromMinutes(1));
        }

        if (r.Text("note") is { } note) await w.Ask(by[0], "PUT", $"/requests/{id}/note", new { text = note });
        if (state == "asked") return;
        if (state == "declined")
        {
            w.Clock.Set(When("declined", 5));
            await w.Ask("nora", "POST", $"/requests/{id}/decline", new { reason = r.Text("why") });
            return;
        }

        var (o, stuck) = (w.Outside, r["stuck"].Text("code"));
        if (r["rel"].Text("name") is { } release) o.Sites.Only[title.Id] = release;
        if (state == "nothing") o.Sites.Poor.Add(title.Id);
        if (stuck == "client") o.Programs.QBittorrentDown = true;
        if (stuck == "space") Full();
        // Without an answer for a minute, movo says it of the other downloads as well. In the prototype it was only a moment ago
        var approved = stuck == "client" ? now.AddSeconds(-15) : When("approved", 2);
        w.Clock.Set(approved);
        await w.Ask("nora", "POST", $"/requests/{id}/approve", null, false);
        w.Clock.Set(stuck != "client" && When("Asking", 3) is var asking && asking > approved.AddSeconds(10) ? asking : approved.AddSeconds(10));
        await w.Rounds.Settle();
        if (state is "ready" or "downloading" or "importing" && o.Programs.Torrents.Concat(o.Programs.Jobs).LastOrDefault() is { } load)
        {
            // The clock never goes back: to movo that looks as if the download app had been away for long
            w.Clock.Skip(TimeSpan.FromSeconds(20));
            if (state == "ready")
            {
                Whole(load);
                w.Clock.Set(When("library", 12));
                // Filed, then found by the library, then over
                for (var i = 0; i < 3; i++) { await w.Rounds.Settle(); await w.Rounds.Now("ScanLoop"); }
            }
            else if (state == "importing")
            {
                Whole(load);
                var from = w.Clock.GetUtcNow();
                for (var i = 0; i < 3; i++) await w.Rounds.Settle();
                // It has only just come in
                await w.Use<Db>(async db =>
                {
                    await db.Set<Step>().Where(x => x.RequestId == id && x.At >= from).ExecuteUpdateAsync(u => u.SetProperty(x => x.At, now));
                    await db.Set<Job>().Where(j => j.RequestId == id).ExecuteUpdateAsync(u => u.SetProperty(j => j.MovedAt, now));
                });
            }
            else
            {
                load.Done = r.Number("pct")!.Value / 100;
                await w.Rounds.Settle();
                if (stuck == "stalled") await Stall(id, load);
            }
        }

        o.Sites.Only.Remove(title.Id);
    }

    /// <summary>movo waits 15 minutes before it says so. The prototype is at 40.</summary>
    async Task Stall(string id, Load load)
    {
        load.Alone = true;
        Task Since(DateTimeOffset at) => w.Use<Db>(db => db.Set<Job>().Where(j => j.RequestId == id).ExecuteUpdateAsync(u => u.SetProperty(j => j.MovedAt, at)));
        await Since(w.Clock.GetUtcNow().AddMinutes(-40));
        await w.Rounds.Settle();
        await Since(now.AddMinutes(-40));
        await w.Use<Db>(db => db.Set<Fetch>().Where(f => f.StalledAt != null).ExecuteUpdateAsync(u => u.SetProperty(f => f.StalledAt, now.AddMinutes(-40))));
    }

    static void Whole(Load load)
    {
        load.Done = 1;
        Programs.Write(load);
    }

    /// <summary>The prototype's own numbers for requests, r1 and so on, so an address there and here is the same.</summary>
    Task Rename(string from, string to) => w.Use<Db>(async db =>
    {
        await db.Database.OpenConnectionAsync();
        await db.Database.ExecuteSqlRawAsync("PRAGMA foreign_keys=OFF");
        foreach (var kind in db.Model.GetEntityTypes().Where(t => t.GetTableName() is not null))
            foreach (var p in kind.GetProperties().Where(p => p.GetColumnType() == "TEXT"))
#pragma warning disable EF1002 // Only names from movo's own model and ids it made
                await db.Database.ExecuteSqlRawAsync($"UPDATE \"{kind.GetTableName()}\" SET \"{p.GetColumnName()}\" = replace(\"{p.GetColumnName()}\", '{from}', '{to}') WHERE \"{p.GetColumnName()}\" LIKE '%{from}%'");
#pragma warning restore EF1002
        await db.Database.ExecuteSqlRawAsync("PRAGMA foreign_keys=ON");
    });

    // ---------- The rest ----------

    async Task Backup()
    {
        if (!Ready || s["server"].Moment("backup") is not { } at) return;
        w.Clock.Set(at);
        try { await w.Host.Services.GetRequiredService<IBackups>().Make("Every night"); }
        catch (Problem p) { Console.WriteLine($"No backup: {p.Message}"); }
    }

    /// <summary>What people were told, exactly as the prototype has it. The rest of what the past said goes.</summary>
    Task Told() => w.Use<Db>(async db =>
    {
        await db.Set<Outgoing>().ExecuteDeleteAsync();
        await db.Set<NoteRow>().ExecuteDeleteAsync();
        await db.Set<Telling>().ExecuteDeleteAsync();
        // Asking took a moment, and nobody is told before somebody asked
        var asked = await db.Set<Movo.Requests.Request>().ToDictionaryAsync(r => r.Id, r => r.AskedAt);
        DateTimeOffset At(JsonNode n) => n.Moment("at")!.Value is var at && n.Text("kind") is "asked" && asked.TryGetValue(n.Text("req") ?? "", out var since) && since > at ? since : at;
        foreach (var n in s.Each("notes"))
            db.Add(new NoteRow { Id = Ids.New(), PersonId = n.Text("to")!, Kind = n.Text("kind") == "subs" ? NewsKind.Ready : Enum.Parse<NewsKind>(n.Text("kind")!, true), Text = n.Text("text")!, TitleId = n.Text("title") is { } t ? Worlds.Title(t).MovoId : null, Link = n.Text("kind") == "ready" && n.Text("title") is { } ready ? $"/title/{Worlds.Title(ready).MovoId}" : n.Text("req") is { } r ? $"/requests/{r}" : null, At = At(n), ReadAt = n.Is("read") ? n.Moment("at") : null });
        await db.SaveChangesAsync();
    });

    /// <summary>The stage's own sign-ins go, and people were last seen when the prototype says.</summary>
    /// <summary>When somebody opens a request, movo looks for what there is. Here somebody has had these open already.</summary>
    async Task Looked()
    {
        var open = s.Each("requests").Where(r => !r.Is("hand") && r.Text("state") != "declined").ToList();
        // While the past was made, the sites had only the release that was taken
        var once = open.Where(r => r["rel"] is not null).Select(r => Worlds.Title(r.Text("title")!).MovoId).ToList();
        await w.Use<Db>(db => db.Set<Look>().Where(l => once.Contains(l.TitleId)).ExecuteDeleteAsync());
        foreach (var id in open.Select(r => r.Text("id")))
            for (var i = 0; i < 20 && (await w.Ask("nora", "GET", $"/requests/{id}", must: false))?["look"].Is("looking") == true; i++) await w.Rounds.Now("Engine");
        // The prototype knows at once what somebody would get. movo has looked already when others opened the page before
        if (Worlds.Case(w.What)?["web"] is { } web && web.Text("at") == "title" && web.Text("as") is { } who && Worlds.Title(web["p"].Text("id")!) is var title && !Have.ContainsKey(title.Id))
            for (var i = 0; i < 20 && (await w.Ask(who, "GET", $"/requests/title/{title.MovoId}?look=true", must: false)).Is("looking"); i++) await w.Rounds.Now("Engine");
    }

    /// <summary>For "Use a file you have": the prototype has a file that fits every request and one that fits only half.</summary>
    void Loose()
    {
        if (!Ready) return;
        // A use case about one request has only the files for that one, as its sheet in the prototype
        var one = Worlds.Case(w.What)?["web"] is { } web && web.Text("at") == "request" ? web["p"].Text("id") : null;
        // movo shows the newest file first, and the prototype the one that fits
        var at = now.AddHours(-1).UtcDateTime;
        foreach (var r in s.Each("requests").Where(r => one is null || r.Text("id") == one))
        {
            var (t, seasons) = (Worlds.Title(r.Text("title")!), r.Numbers("seasons"));
            Put($"{Sites.Plain(t.Name)}.{(t.Kind is TitleKind.Series ? $"S{seasons.FirstOrDefault(1):00}" : t.Year)}.1080p.BluRay.x265-HARBOR.mkv", 7_900_000_000, t.Minutes);
            Put($"{t.Name.Split(' ')[0].ToLowerInvariant()}_final.mkv", 1_400_000_000, 24);
        }

        void Put(string name, long size, double minutes)
        {
            Programs.File($"/media/downloads/{name}", size, minutes: minutes);
            File.SetLastWriteTimeUtc($"/media/downloads/{name}", at = at.AddMinutes(-1));
        }
    }

    Task Tidy() => w.Use<Db>(async db =>
    {
        await db.Sessions.Where(x => x.Device == "stage").ExecuteDeleteAsync();
        w.Forget();
        foreach (var p in s.Each("people"))
        {
            var (id, seen) = (p.Text("id")!, p.Moment("seen"));
            // Only now: what was asked before waited for an answer
            await db.People.Where(x => x.Id == id).ExecuteUpdateAsync(u => u.SetProperty(x => x.SeenAt, seen).SetProperty(x => x.SkipsApproval, p.Is("auto")));
        }

        // Nothing of the past can be undone
        await db.Set<Request>().ExecuteUpdateAsync(u => u.SetProperty(x => x.UndoUntil, (DateTimeOffset?)null));
    });
}
