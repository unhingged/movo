using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>Connects a download app step by step, and finds out which folder of movo's is the one the app saves to.</summary>
public sealed class Finder(AppDoor door, Apps apps, Where where, ILibrary library, Settings settings, DiskNames disks, Reach reach, Db db)
{
    // SABnzbd's own port is 8080, the same as qBittorrent's, and many put it on 8085 for that reason. Each is known by its answer
    static int[] Ports(AppKind kind) => kind is AppKind.QBittorrent ? [8080] : [8085, 8080];

    async Task<(string? Password, string? Key)> Secrets(AppKind kind, AppSignIn form, CancellationToken cancel)
    {
        // A field left alone keeps what movo has
        var old = (await where.Apps(cancel)).Of(kind);
        return form.Password is null && form.Key is null ? (apps.Open(old?.LockedPassword), apps.Open(old?.LockedKey)) : (form.Password, form.Key);
    }

    async Task<(IApp App, AppFacts Facts)> Open(AppKind kind, AppSignIn form, CancellationToken cancel)
    {
        var (password, key) = await Secrets(kind, form, cancel);
        return await door.Open(kind, form.Address, form.User, password, key, cancel);
    }

    /// <summary>Signs in and asks where finished downloads go. Which folder that is here comes next: the same name, the one movo has already, or one somebody picks from the guesses.</summary>
    public async Task<AppTrial> Try(AppKind kind, AppSignIn form, string? host, CancellationToken cancel)
    {
        var name = Apps.NameOf(kind);
        var steps = new Steps();
        AppFacts? facts = null;
        string? ours = null;
        IReadOnlyList<string> guesses = [];
        var old = (await where.Apps(cancel)).Of(kind);
        var trial = await steps.Run(async () =>
        {
            IApp? app = null;
            Problem? refused = null;
            await steps.Step("Reach the address", async () =>
            {
                try { (app, facts) = await Open(kind, form, cancel); }
                catch (Problem p) when (p.Code is "no-answer")
                {
                    var (why, fix) = await reach.Silent(name, kind is AppKind.QBittorrent ? "qbittorrent" : "sabnzbd", Ports(kind), form.Address, old is not null && Address.Base(old.Address, "") == Address.Base(form.Address, ""), host, a => door.Answers(kind, a), cancel);
                    steps.Fix(fix);
                    throw why;
                }
                catch (Problem p) when (p.Code is "refused" or "banned" or "port") { refused = p; }
                return (0, (string?)(facts is null ? $"{name} answers" : $"{name} {facts.Version.TrimStart('v')} answers"));
            });
            using var _ = app;
            await steps.Step(kind is AppKind.Sabnzbd || form.Key is { Length: > 0 } || form.Password is null && old?.LockedKey is not null ? "Use the key" : "Sign in", () => refused is null ? Task.FromResult((0, (string?)"Accepted")) : throw refused);
            await steps.Step("Make a category called movo", async () => { await app!.List(cancel); return (0, "movo only touches its own downloads, never yours"); });
            var wish = kind is AppKind.QBittorrent && old is null ? (await where.Places(cancel)).Finished : null;
            if (wish is not null && (Directory.Exists(wish) || Make(wish)) && await Seen(app!, kind, [wish, facts!.Folder], wish, cancel) is { } seen) (facts, ours) = (facts with { Folder = seen }, wish);
            await steps.Step("Ask where it saves", () => Task.FromResult((0, (string?)$"Finished ones go to {facts!.Folder}")));
            string[] shelves = [.. (await library.Folders(cancel)).Select(f => f.Path)];
            // The folder movo has already, as long as the app still saves to the same one
            var known = old is not null && old.Theirs == facts!.Folder ? old.Ours : null;
            guesses = [.. Guesses(facts!.Folder, shelves).Concat(Above(kind, facts.Folder) is { } above ? Guesses(above, shelves) : []).Distinct()];
            ours ??= known ?? guesses.FirstOrDefault(g => g == Path.TrimEndingDirectorySeparator(facts.Folder) || Above(kind, facts.Folder) == g);
            if (known is not null && !guesses.Contains(known)) guesses = [known, .. guesses];
        });
        return new(trial, facts?.Version.TrimStart('v'), facts?.Folder, ours, false, guesses);
    }

    /// <summary>Tests the folder somebody chose.</summary>
    public async Task<AppTrial> Try(AppKind kind, FolderTry form, CancellationToken cancel)
    {
        var name = Apps.NameOf(kind);
        var steps = new Steps();
        var linked = false;
        AppFacts? facts = null;
        var ours = form.Ours;
        var trial = await steps.Run(async () =>
        {
            (var app, facts) = await Open(kind, form.SignIn, cancel);
            using var _ = app;
            await steps.Step($"Put a small test file in {form.Ours}", () => Task.FromResult((0, Writable(form.Ours))));
            await steps.Step($"See if {name} finds it in {form.Theirs}", async () => await Match(app, kind, form.Theirs, form.Ours, cancel) is { } found ? (ours = found, (string?)"It does, so both mean the same folder") : throw new Problem("other-folder", $"This is another folder. {name} doesn't see the test file. Pick a different one.", "ours"));
            linked = await Link(steps, ours, cancel);
        });
        return new(trial, facts?.Version.TrimStart('v'), form.Theirs, trial.Problem is null ? ours : null, linked, []);
    }

    static string? Writable(string folder) => !Path.IsPathFullyQualified(folder) ? throw new Problem("folder", "Choose a folder.", "ours") : Disk.WhyNot(folder) switch
    {
        "gone" => throw new Problem("folder", $"{folder} isn't there.", "ours"),
        "locked" => throw new Problem("folder", $"movo may not write to {folder}. Give the account it runs as access to it.", "ours"),
        _ => null,
    };

    async Task<string?> Library(CancellationToken cancel) => (await library.Folders(cancel)).OrderBy(f => f.Tag is not null).ThenBy(f => f.Kind).FirstOrDefault()?.Path;
    async Task<bool> Linked(string ours, CancellationToken cancel) => await Library(cancel) is not { } to || Disk.CanLink(ours, to);

    async Task<bool> Link(Steps steps, string ours, CancellationToken cancel) => await Library(cancel) is not { } to || await steps.Step($"Put it in {to} too", async () => await Linked(ours, cancel) ? (true, "Works, same disk") : (false, (string?)"That is another disk, so movo makes a copy"));

    /// <summary>SABnzbd makes the folder of a category with its first download. Until then only the one above it is there.</summary>
    static string? Above(AppKind kind, string theirs) => kind is AppKind.Sabnzbd && theirs.LastIndexOfAny(['/', '\\']) is > 0 and var at && theirs[(at + 1)..] == Sabnzbd.Category ? theirs[..at] : null;

    /// <summary>The folder here that is the app's own. When somebody means the one above it, movo makes the one inside. Null when it's another folder.</summary>
    static async Task<string?> Match(IApp app, AppKind kind, string theirs, string ours, CancellationToken cancel)
    {
        if (await Same(app, kind, theirs, ours, cancel)) return ours;
        if (Above(kind, theirs) is not { } above || !await Same(app, kind, above, ours, cancel)) return null;
        var inside = Path.Combine(ours, Sabnzbd.Category);
        Directory.CreateDirectory(inside);
        return inside;
    }

    /// <summary>Whether the app and movo mean the same folder: movo writes a small file into its own, and the app has to find it in the other.</summary>
    static async Task<bool> Same(IApp app, AppKind kind, string theirs, string ours, CancellationToken cancel) => await Seen(app, kind, [theirs], ours, cancel) is not null;

    static async Task<string?> Seen(IApp app, AppKind kind, IReadOnlyList<string> theirs, string ours, CancellationToken cancel)
    {
        var file = Path.Combine(ours, $".movo-test-{Ids.New()}{(kind is AppKind.Sabnzbd ? ".nzb" : "")}");
        string? mine = null;
        try
        {
            // Only a name nobody has: what is there already isn't movo's
            await using (var test = new FileStream(file, FileMode.CreateNew, FileAccess.Write)) await test.WriteAsync(kind is AppKind.Sabnzbd ? Sabnzbd.TestFile() : System.Text.Encoding.ASCII.GetBytes($"movo looks whether both see this file. {Ids.Secret()}"), cancel);
            mine = Disk.Stamp(file);
            return await app.Sees(file, theirs, cancel);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
        finally
        {
            try { Disk.Delete(file, mine); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }

    /// <summary>
    /// Folders here that could be the one the app means: the same name, then the same last part next to the library or where Docker usually puts things. It looks for two seconds at most.
    /// </summary>
    public IReadOnlyList<string> Guesses(string theirs, IReadOnlyList<string> library)
    {
        var until = DateTime.UtcNow.AddSeconds(2);
        var parts = theirs.Split('/', '\\').Where(p => p.Length > 0 && !p.EndsWith(':')).ToArray();
        if (parts.Length == 0) return [];
        List<string> near = [.. library.SelectMany(Above), .. ((string[])["/data", "/media", "/mnt", "/srv", "/downloads", "/volume1", "/home", "/"]).Where(Directory.Exists), Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)];
        near.AddRange(Drives.All().Select(d => d.Name).Where(d => !d.StartsWith("/System", StringComparison.Ordinal) && !d.StartsWith("/dev", StringComparison.Ordinal) && !d.StartsWith("/proc", StringComparison.Ordinal) && !d.StartsWith("/sys", StringComparison.Ordinal)).Take(20));
        near.AddRange(disks.All().Select(d => d.Path).Where(d => d.Length > 1));
        var found = new List<string>();
        // On Windows and Mac "downloads" and "Downloads" are one folder, and it is shown as it is written on the disk
        var same = OperatingSystem.IsLinux() ? StringComparer.Ordinal : StringComparer.OrdinalIgnoreCase;
        void Add(string path)
        {
            path = Written(path, same);
            if (found.Count < 12 && DateTime.UtcNow < until && Path.IsPathFullyQualified(path) && Directory.Exists(path) && !found.Contains(path, same) && !library.Any(l => Disk.Inside(path, l)) && Path.GetPathRoot(path) != path && Disk.WhyNot(path) is null) found.Add(path);
        }

        if (Path.IsPathFullyQualified(theirs)) Add(Path.TrimEndingDirectorySeparator(theirs));
        // D:\Media\Downloads is likelier /media/Media/Downloads than /media/Downloads, so more parts come first
        for (var take = Math.Min(3, parts.Length); take > 0; take--)
            foreach (var folder in near.Where(n => n.Length > 0).Distinct()) Add(Path.Combine([folder, .. parts[^take..]]));
        foreach (var folder in near.Where(n => n.Length > 1).Distinct())
        {
            if (DateTime.UtcNow > until) break;
            try { foreach (var inside in Directory.EnumerateDirectories(folder).Take(200).Where(d => Path.GetFileName(d).Equals(parts[^1], StringComparison.OrdinalIgnoreCase) || Path.GetFileName(d).Contains("download", StringComparison.OrdinalIgnoreCase))) Add(inside); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }

        return found;
    }

    static string Written(string path, StringComparer same)
    {
        try { return Directory.Exists(path) && Path.GetDirectoryName(path) is { } above ? Directory.EnumerateDirectories(above).FirstOrDefault(d => same.Equals(d, path)) ?? path : path; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return path; }
    }

    static IEnumerable<string> Above(string folder)
    {
        for (var (at, n) = (Path.GetDirectoryName(Path.TrimEndingDirectorySeparator(folder)), 0); at is { Length: > 1 } && n < 2; (at, n) = (Path.GetDirectoryName(at), n + 1)) yield return at;
    }

    public async Task Save(AppKind kind, FolderTry form, CancellationToken cancel)
    {
        if (form.SignIn is null || string.IsNullOrWhiteSpace(form.Theirs)) throw new Problem("folder", "Test the connection first.");
        form = form with { Ours = Whole(form.Ours, "ours"), Theirs = form.Theirs.Trim() };
        Writable(form.Ours);
        if ((await library.Folders(cancel)).FirstOrDefault(f => Disk.Inside(form.Ours, f.Path)) is { } inside) throw new Problem("folder", $"{form.Ours} is inside {inside.Path}, so Jellyfin would show everything twice. Let {Apps.NameOf(kind)} save somewhere else.", "ours");
        var (password, key) = await Secrets(kind, form.SignIn, cancel);
        var (app, facts) = await door.Open(kind, form.SignIn.Address, form.SignIn.User, password, key, cancel);
        app.Dispose();
        var saved = await where.Apps(cancel);
        // What is still on its way keeps the folder it started with
        var was = saved.Of(kind);
        IReadOnlyList<SameFolder> before = was is null ? [] : [.. was.Before.Append(new(was.Theirs, was.Ours)).Where(b => (b.Theirs, b.Ours) != (form.Theirs, form.Ours)).Distinct()];
        saved.All = [.. saved.All.Where(a => a.Kind != kind), new(kind, facts.Address, form.SignIn.User?.Trim(), apps.Lock(password), apps.Lock(key), facts.Version.TrimStart('v'), form.Theirs, form.Ours) { Before = before }];
        await settings.Save(saved, cancel);
        apps.Forget(kind);
        // A temporary folder that was chosen before this app came. When the app doesn't see it, the page says so
        var places = await where.Places(cancel);
        if (kind is not AppKind.QBittorrent || places is not { Temp: true, Unfinished: { } temp, TheirUnfinished: null } || !facts.HasUnfinished) return;
        Make(temp);
        var open = await apps.Open(saved.Of(kind)!, cancel);
        places.TheirUnfinished = await Seen(open, kind, Where.TheirNames(saved.Of(kind)!, temp), temp, cancel);
        await settings.Save(places, cancel);
    }

    // ---------- Changing a folder on the way ----------

    /// <summary>Tests a new temporary or finished folder with the download app and with the next folder on the way, and saves it when everything works.</summary>
    public async Task<Trial> Change(PlaceTry form, CancellationToken cancel)
    {
        var temp = form.What == "unfinished";
        var places = await where.Places(cancel);
        var saved = await where.Apps(cancel);
        // Without qBittorrent movo keeps the choice, and asks qBittorrent about the folder when it's connected
        var q = saved.Of(AppKind.QBittorrent);
        var done = q?.Ours ?? (await where.Finished(cancel)).Path;
        var (folder, was) = (Whole(form.Path), temp && places.Temp ? places.Unfinished : done);
        var steps = new Steps();
        var made = false;
        var trial = await steps.Run(async () =>
        {
            if (temp && q is not null && !(await apps.Facts(q, cancel)).HasUnfinished) throw new Problem("version", "This qBittorrent is too old for a separate folder. It needs version 4.4 or later.");
            // The one in use is gone with its disk. A new folder in its place would fill the wrong disk
            if ((await where.Look(folder, form.What, cancel)).Fault is { } f && (f.Code is "inside" or "same" || f.Code == "gone" && folder == was)) throw new Problem(f.Code, $"{f.Title}. {f.Text}", "path");
            made = (temp || q is null) && Make(folder);
            await steps.Step($"Put a small test file in {folder}", () => Task.FromResult((0, Writable(folder))));
            var app = q is null ? null : await apps.Open(q, cancel);
            // Inside the finished folder is a place that qBittorrent can certainly see
            if (temp && q is not null) steps.Fix(new[] { await where.Suggest(q, "unfinished", cancel), Path.Combine(q.Ours, "unfinished") }.FirstOrDefault(p => p is not null && p != folder));
            var theirs = q is null || app is null ? null : await steps.Step("See if qBittorrent finds it", async () =>
                // It can be the folder from before, which only movo calls something else now
                await Seen(app, q.Kind, form.Theirs is { Length: > 0 } said ? [said.Trim()] : [.. Where.TheirNames(q, folder).Append(temp ? places.TheirUnfinished : q.Theirs).OfType<string>().Distinct()], folder, cancel) is { } seen
                    ? (seen, seen == folder ? "It does, so both mean the same folder" : $"It does, and calls it {seen}")
                    : throw new Problem("blind", form.Theirs is { Length: > 0 } ? $"qBittorrent doesn't find the test file in {form.Theirs}. Check the name, or use another folder." : $"qBittorrent can't see this folder. {Blind(folder)}", "theirs"));
            var next = temp ? done : await Library(cancel);
            if (next is not null)
                await steps.Step(temp ? $"Move it to {next}" : $"Put it in {next} too", async () => temp
                    ? (0, (Directory.Exists(next) ? Disk.CanLink(folder, next) : Disk.OneDisk(next, folder)) ? "Same disk, so it takes no time" : "Another disk, so a large film takes a minute or two")
                    : (0, await Linked(folder, cancel) ? "Works, same disk" : "That is another disk, so movo makes a copy"));

            if (temp) (places.Temp, places.Unfinished, places.TheirUnfinished) = (true, folder, theirs);
            else if (q is null) places.Finished = folder;
            else saved.All = [.. saved.All.Select(a => a.Kind == q.Kind ? a with { Theirs = theirs!, Ours = folder, Before = [.. a.Before.Where(b => b.Theirs != a.Theirs), new(a.Theirs, a.Ours)] } : a)];
            if (temp || q is null) await settings.Save(places, cancel); else await settings.Save(saved, cancel);
            if (q is null) return;

            // The ones that are running got their folder when they started
            var running = await db.Set<Job>().AsNoTracking().Where(j => j.App == q.Kind && j.Stage == Stage.Downloading && j.AppId != null && (!temp || !j.Direct)).Select(j => j.AppId!).ToListAsync(cancel);
            if (running.Count > 0 && folder != was)
                await steps.Step(running.Count == 1 ? "Move the running download too" : $"Move the {running.Count} running downloads too", async () =>
                    (0, await app!.Shift(running, theirs!, temp, cancel) ? "They carry on where they were" : "qBittorrent didn't move them, so they stay in the old folder"));
        });
        if (trial.Problem is not null) Unmake(folder, made);
        return trial.Problem?.Code is "blind" ? trial : trial with { Fix = null };
    }

    string Blind(string folder) => Reach.InDocker ? $"Its container has no {(disks.Of(folder) is { Path.Length: > 1 } d ? d.Path : folder)}. Add it to the compose file, the same way movo has it, or use another folder." : "Give the account it runs as access to it, or use another folder.";

    static string Whole(string? path, string field = "path") => path?.Trim() is { Length: > 0 } p && Path.IsPathFullyQualified(p) ? Path.TrimEndingDirectorySeparator(Path.GetFullPath(p)) : throw new Problem("folder", "Choose a folder first.", field);

    /// <summary>SABnzbd has one temporary folder for everything, and can only change it while nothing is downloading. Otherwise movo waits for that moment.</summary>
    public async Task<Trial> Usenet(PlaceTry form, CancellationToken cancel)
    {
        var saved = (await where.Apps(cancel)).Of(AppKind.Sabnzbd) ?? throw new Problem("client", "SABnzbd isn't connected.");
        var folder = Whole(form.Path);
        var steps = new Steps();
        var made = false;
        var trial = await steps.Run(async () =>
        {
            if ((await library.Folders(cancel)).FirstOrDefault(f => Disk.Inside(folder, f.Path)) is { } inside) throw new Problem("inside", $"{folder} is inside {inside.Path}. Choose another folder.", "path");
            made = Make(folder);
            await steps.Step($"Put a small test file in {folder}", () => Task.FromResult((0, Writable(folder))));
            var app = await apps.Open(saved, cancel);
            var theirs = await steps.Step("See if SABnzbd finds it", async () => await Seen(app, saved.Kind, form.Theirs is { Length: > 0 } said ? [said.Trim()] : Where.TheirNames(saved, folder), folder, cancel) is { } seen
                ? (seen, (string?)"It does, so both mean the same folder") : throw new Problem("blind", $"SABnzbd can't see this folder. {Blind(folder)}", "theirs"));
            var places = await where.Places(cancel);
            await steps.Step("Change it in SABnzbd", async () =>
            {
                var now = app is Sabnzbd sab && await sab.Unfinished(theirs, cancel);
                (places.UsenetSoon, places.UsenetSoonOurs) = now ? (null, null) : (theirs, folder);
                await settings.Save(places, cancel);
                return (0, now ? "Done" : "Something is downloading, so movo changes it when the queue is empty");
            });
            if (places.UsenetSoon is null) apps.Forget(saved.Kind);
        });
        if (trial.Problem is not null) Unmake(folder, made);
        return trial;
    }

    /// <summary>The page says that a suggested folder is new and that movo makes it. True when it did.</summary>
    static bool Make(string folder)
    {
        if (Directory.Exists(folder) || Path.GetDirectoryName(folder) is not { } up || Disk.WhyNot(up) is not null) return false;
        Directory.CreateDirectory(folder);
        return true;
    }

    static void Unmake(string folder, bool made)
    {
        if (made) try { Directory.Delete(folder); } catch (IOException) { }
    }

    // ---------- Another address ----------

    /// <summary>Tries the places where these programs usually are: this computer, the computer Docker runs on, and a container with the program's own name.</summary>
    public static async Task<IReadOnlyList<string>> Look(string program, int[] ports, Func<string, Task<bool>> answers)
    {
        List<string> hosts = ["localhost", "host.docker.internal", program];
        try
        {
            foreach (var n in NetworkInterface.GetAllNetworkInterfaces().Where(n => n.OperationalStatus is OperationalStatus.Up && n.NetworkInterfaceType is not NetworkInterfaceType.Loopback))
                hosts.AddRange(n.GetIPProperties().GatewayAddresses.Select(g => g.Address).Concat(n.GetIPProperties().UnicastAddresses.Select(u => u.Address)).Where(a => a.AddressFamily is AddressFamily.InterNetwork && !IPAddress.Any.Equals(a)).Select(a => a.ToString()));
        }
        catch (NetworkInformationException) { }

        var found = await Task.WhenAll(hosts.Distinct().Take(12).SelectMany(h => ports.Select(p => $"http://{h}:{p}")).Select(async at => (At: at, Yes: await answers(at))));
        return [.. found.Where(f => f.Yes).Select(f => f.At)];
    }

    public static Task<IReadOnlyList<string>> Look(AppKind kind, Func<string, Task<bool>> answers) => Look(kind is AppKind.QBittorrent ? "qbittorrent" : "sabnzbd", Ports(kind), answers);
    public Task<IReadOnlyList<string>> Look(AppKind kind) => Look(kind, a => door.Answers(kind, a));
}
