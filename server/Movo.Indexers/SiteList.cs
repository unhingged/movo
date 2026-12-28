using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>One site of the list. Its file is read again when somebody uses it, because hundreds of them take a lot of room.</summary>
public sealed record Listed(string Id, string? Program, DateTimeOffset? Repaired, ISiteText Text, Func<string> Get)
{
    /// <summary>Whole: what its program adds is in it already.</summary>
    public string File => Get();
}

/// <summary>A site of a list in movo's own form, as it is kept.</summary>
public sealed record KeptSite(string Id, string? Program, string File, DateTimeOffset? Repaired);

/// <summary>What movo keeps of the list of sites. The public one is an archive in the data folder, and only a list in movo's own form is in here.</summary>
public sealed class SiteList
{
    /// <summary>When movo last saw that this is the newest one.</summary>
    public DateTimeOffset? At { get; set; }
    /// <summary>Where it came from. A list from another address says nothing about this one.</summary>
    public string? Source { get; set; }
    public string? Version { get; set; }
    /// <summary>What the server calls this copy, so that it needn't send the same one again, and which archive belongs to it.</summary>
    public string? Tag { get; set; }
    public string? Archive { get; set; }
    public string? Write { get; set; }
    public string? Report { get; set; }
    public string? Offer { get; set; }
    public SiteListFrom? From { get; set; }
    public List<KeptSite> Sites { get; set; } = [];
    /// <summary>Sites it only has a name for.</summary>
    public List<string> Names { get; set; } = [];
}

/// <summary>
/// The public list of site files, read once a day. movo takes the whole list, so nobody learns which sites a home uses, and sends nothing along. The setting
/// SiteList turns it off, or names another one: the same kind of archive, or a list in movo's own form. Without the internet the last one counts.
/// </summary>
public sealed partial class Lists(IServiceScopeFactory scopes, Lines lines, IConfiguration settings, DataFolder data, TimeProvider clock, ILogger<Lists> log)
{
    public const string Public = "https://codeload.github.com/Prowlarr/Indexers/zip/HEAD";
    public const string Never = "The list of sites doesn't answer. The sites that come with movo work without it, and movo tries again in a few minutes.";
    public const string NoFile = "No public file says how it works. If it has a Newznab or Torznab address, add it by that.";
    public static string ByProgram(string program) => $"It runs {program}, and movo can read that. Add it by its address, with your account there.";
    /// <summary>The page where somebody can write that a site no longer works. movo only opens it and sends nothing. It is public, so null here turns these reports off everywhere.</summary>
    static readonly string? Mend = "https://github.com/unhingged/movo/issues/new?title={site}";
    /// <summary>The newest form of the public files that movo reads.</summary>
    const int Newest = 12;
    const int Most = 30_000_000, MostSites = 3000, MostFile = 300_000, MostFiles = 60_000_000, MostNames = 30_000;

    static readonly SiteListFrom Makers = new("Prowlarr", "https://github.com/Prowlarr/Indexers");
    /// <summary>movo reads these better than any file could. Where it only has a feed, a file that can search is better.</summary>
    static readonly string[] Better = ["ncore.pro", "archive.org", .. Searched.Select(b => new Uri(b.View.Address).Host)], Taken = ["ncore", "archive", "newznab", "torznab", "feed", "file", Unit3d.Name, RecipeSite.Kind, .. Searched.Select(b => b.View.Id)];
    static IEnumerable<BuiltIn> Searched => BuiltIn.All.Where(b => b.Make is not null);

    sealed record File(string? Version, string? Write, string? Report, string? Offer, SiteListFrom? From, Dictionary<string, string>? Programs, List<Entry>? Sites, List<string>? Names = null);
    sealed record Entry(string? Id, string? File, DateTimeOffset? Repaired);
    sealed record Read(SiteList List, IReadOnlyList<Listed> Sites, IReadOnlyDictionary<string, Listed> ById, IReadOnlyDictionary<string, Listed> ByHost, IReadOnlyDictionary<string, int> Alike);

    readonly Uri? address = settings["SiteList"] switch { null or "" => new(Public), "off" => null, var at => Uri.TryCreate(at, UriKind.Absolute, out var uri) && (uri.Scheme == "https" || uri.IsLoopback) ? uri : throw new InvalidOperationException("SiteList has to be an https address, or off.") };
    readonly string path = data.In("sites.zip");
    readonly SemaphoreSlim one = new(1, 1);
    readonly Lock reading = new();
    volatile Read? known;
    volatile string? problem;
    DateTimeOffset next = DateTimeOffset.MinValue;

    public bool On => address is not null;
    /// <summary>The sites are real ones, so those movo knows by itself belong to them. A made-up list has only its own.</summary>
    public bool Real => address is null || address.AbsoluteUri == Public;

    Read Now
    {
        get
        {
            if (known is { } k) return k;
            lock (reading) return known ??= Kept();
        }
    }

    Read Kept()
    {
        if (address is null) return Of(new(), []);
        SiteList list;
        using (var scope = scopes.CreateScope()) list = scope.ServiceProvider.GetRequiredService<Settings>().Get<SiteList>().GetAwaiter().GetResult();
        if (list.Source != address.AbsoluteUri) return Of(new(), []);
        if (list.Archive is null) return Of(list, Own(list));
        try
        {
            // Another movo's settings may have been put back beside this archive
            var bytes = System.IO.File.ReadAllBytes(path);
            if (Ids.Hash(Convert.ToBase64String(bytes)) == list.Archive) return Of(list, All(bytes, out _));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or Problem) { log.LogWarning("The kept list of sites can't be read, so movo gets it again. {Why}", e.Message); }
        return Of(new(), []);
    }

    static Read Of(SiteList list, IReadOnlyList<Listed> sites)
    {
        var byHost = new Dictionary<string, Listed>(StringComparer.OrdinalIgnoreCase);
        // The address a site has now counts before one that another site had once
        foreach (var pick in new Func<ISiteText, IEnumerable<Uri>>[] { t => [t.Address], t => t.Others, t => t.Once })
            foreach (var s in sites) foreach (var at in pick(s.Text)) byHost.TryAdd(Bare(at.Host), s);
        return new(list, sites, sites.ToDictionary(s => s.Id), byHost, sites.Where(s => s.Program is not null).GroupBy(s => s.Program!).ToDictionary(g => g.Key, g => g.Count()));
    }

    static string Bare(string host) => host.StartsWith("www.", StringComparison.OrdinalIgnoreCase) ? host[4..] : host;

    static List<Listed> Own(SiteList list)
    {
        List<Listed> sites = [];
        foreach (var s in list.Sites) try { sites.Add(new(s.Id, s.Program, s.Repaired, Recipe.Is(s.File) ? Recipe.Read(s.File).Brief() : SiteText.Read(s.File), () => s.File)); } catch (Problem) { }
        return sites;
    }

    public SiteListView? View => address is null ? null : Now.List is var l ? new(l.At, l.Version, l.Write, l.Archive is null ? l.Report : Mend, l.Offer, l.From ?? (address.AbsoluteUri == Public ? Makers : null), problem) : null;
    public IReadOnlyList<Listed> Sites => Now.Sites;
    /// <summary>Sites that nobody could tell movo about, only that they are there. After a colon stands the program of one that movo can read by its address.</summary>
    public IReadOnlyList<string> Names => address?.AbsoluteUri == Public ? Untold : Now.List.Names;
    static readonly string[] Untold = [.. new StreamReader(typeof(Lists).Assembly.GetManifestResourceStream("names")!).ReadToEnd().Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Where(l => l[0] != '#')];
    public Listed? Find(string? id) => id is null ? null : Now.ById.GetValueOrDefault(id);
    /// <summary>The site at this address, with or without www.</summary>
    public Listed? At(string host) => Now.ByHost.GetValueOrDefault(Bare(host));
    /// <summary>How many other sites run the same program, so that one repair mends them all.</summary>
    public int Alike(string? id) => Find(id) is { Program: { } program } ? Now.Alike.GetValueOrDefault(program) - 1 : 0;

    /// <summary>Once a day, an hour later when it didn't answer, and every few minutes as long as there is none at all.</summary>
    public bool Due => address is not null && clock.GetUtcNow() >= next && !(Now.List.At is { } at && clock.GetUtcNow() < at.AddDays(1));

    /// <summary>Reads the list again. The one from before stays when that doesn't work.</summary>
    public async Task Refresh(CancellationToken cancel)
    {
        if (address is null) throw Problem.Missing("The list of sites is turned off here.");
        await one.WaitAsync(cancel);
        try
        {
            next = clock.GetUtcNow() + (Now.List.At is null ? TimeSpan.FromMinutes(5) : TimeSpan.FromHours(1));
            var (list, sites) = await Get(cancel);
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<Settings>().Save(list, cancel);
            (known, problem) = (Of(list, sites), null);
        }
        catch (Problem p) { problem = p.Message; throw; }
        finally { one.Release(); }
    }

    async Task<(SiteList, IReadOnlyList<Listed>)> Get(CancellationToken cancel)
    {
        var before = Now;
        Problem Bad(string why) => new("list", before.List.At is null ? $"{why} The sites that come with movo work without it." : $"{why} The one from before still counts.");
        byte[] bytes;
        string? tag;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(60));
        try
        {
            using var ask = new HttpRequestMessage(HttpMethod.Get, address);
            ask.Headers.UserAgent.ParseAdd("movo");
            if (before.List.Tag is { } had) ask.Headers.TryAddWithoutValidation("If-None-Match", had);
            using var answer = await lines.To(address!.IsLoopback, null).SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, limit.Token);
            if ((int)answer.StatusCode == 304 && before.List.Tag is not null) return (Again(before.List), before.Sites);
            if (!answer.IsSuccessStatusCode) throw Bad($"The list of sites answered with the number {(int)answer.StatusCode}.");
            tag = answer.Headers.TryGetValues("ETag", out var tags) && tags.First() is { Length: < 200 } t ? t : null;
            bytes = await Web.Read(answer.Content, Most, limit.Token);
        }
        catch (SiteTrouble) { throw Bad("The list of sites is far too big, so movo stopped reading it."); }
        catch (Exception e) when (e is HttpRequestException or IOException || e is OperationCanceledException && !cancel.IsCancellationRequested) { throw new Problem("list", before.List.At is null ? Never : "The list of sites doesn't answer. The one from before still counts, and movo tries again in an hour."); }

        var list = new SiteList { At = clock.GetUtcNow(), Source = address.AbsoluteUri, Tag = tag };
        IReadOnlyList<Listed> sites;
        if (bytes is [(byte)'P', (byte)'K', 3, 4, ..])
        {
            try { sites = All(bytes, out var from); (list.Version, list.Archive) = (from, Ids.Hash(Convert.ToBase64String(bytes))); }
            catch (Problem p) { throw Bad(p.Message); }
        }
        else sites = Own(Made(list, bytes, Bad));

        // A list that lost nearly everything is broken, and the old one is better
        if (sites.Count == 0 || sites.Count < before.Sites.Count / 2) throw Bad("The list of sites holds almost nothing movo can read.");
        if (list.Archive is not null)
        {
            try
            {
                await System.IO.File.WriteAllBytesAsync($"{path}.new", bytes, cancel);
                System.IO.File.Move($"{path}.new", path, true);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { throw Bad("movo can't write the list of sites into its data folder."); }
        }

        return (list, sites);
    }

    SiteList Again(SiteList l) => new() { At = clock.GetUtcNow(), Source = l.Source, Version = l.Version, Tag = l.Tag, Archive = l.Archive, Write = l.Write, Report = l.Report, Offer = l.Offer, From = l.From, Sites = l.Sites, Names = l.Names };

    // ---------- The public archive ----------

    [GeneratedRegex(@"^[^/\\]+/definitions/v(?<form>\d{1,3})/(?<id>[A-Za-z0-9][A-Za-z0-9._-]{0,59})\.yml$")] private static partial Regex Named();

    /// <summary>The files in it, each in the newest form movo reads. Nothing is ever unpacked to the disk, so a name in an archive can't point anywhere.</summary>
    static Dictionary<string, ZipArchiveEntry> Files(ZipArchive zip)
    {
        var all = new Dictionary<string, (int Form, ZipArchiveEntry File)>(StringComparer.OrdinalIgnoreCase);
        if (zip.Entries.Count > MostNames) throw new Problem("list", "The list of sites has far too many files in it.");
        foreach (var e in zip.Entries)
            if (Named().Match(e.FullName) is { Success: true } m && int.Parse(m.Groups["form"].Value) is <= Newest and var form && (!all.TryGetValue(m.Groups["id"].Value, out var there) || there.Form < form)) all[m.Groups["id"].Value] = (form, e);
        return all.Count <= MostSites ? all.ToDictionary(a => a.Key, a => a.Value.File, StringComparer.OrdinalIgnoreCase) : throw new Problem("list", "The list of sites has far too many files in it.");
    }

    /// <summary>What an archive says about its own sizes isn't believed: what comes out of it is counted.</summary>
    static string Words(ZipArchiveEntry file)
    {
        using var from = file.Open();
        var bytes = new byte[MostFile + 1];
        var n = from.ReadAtLeast(bytes, bytes.Length, false);
        return n <= MostFile ? Encoding.UTF8.GetString(bytes, 0, n).TrimStart('\uFEFF') : throw new Problem("list", "It is too long.");
    }

    List<Listed> All(byte[] archive, out string? version)
    {
        List<Listed> sites = [];
        var (left, total, newest) = (0, 0L, DateTimeOffset.MinValue);
        try
        {
            using var zip = new ZipArchive(new MemoryStream(archive, false), ZipArchiveMode.Read);
            foreach (var (id, file) in Files(zip).OrderBy(f => f.Key, StringComparer.Ordinal))
            {
                try
                {
                    var text = Words(file);
                    if ((total += text.Length) > MostFiles) throw new InvalidDataException();
                    var site = Recipe.Read(text);
                    if (file.LastWriteTime > newest && file.LastWriteTime < clock.GetUtcNow().AddDays(2)) newest = file.LastWriteTime;
                    if (!site.Movies && !site.Series || Taken.Contains(id) || site.Others.Prepend(site.Address).Any(a => Better.Contains(Bare(a.Host)))) continue;
                    if (site.Why is not null) log.LogInformation("The list of sites: movo can't use {Site} yet. {Why}", id, site.Why);
                    sites.Add(new(id, null, null, site.Brief(), () => One(id)));
                }
                // A broken file takes out only itself
                catch (Exception e) when (e is not (InvalidDataException or OutOfMemoryException)) { left++; log.LogWarning("The list of sites: movo leaves {Site} out. {Why}", id, e.Message); }
            }
        }
        catch (InvalidDataException) { throw new Problem("list", "movo can't read the list of sites it got."); }

        if (left > 0) log.LogInformation("The list of sites: {Good} read, {Left} left out", sites.Count, left);
        version = newest > DateTimeOffset.MinValue ? newest.ToString("yyyy-MM-dd") : null;
        return sites;
    }

    string One(string id)
    {
        try
        {
            using var zip = ZipFile.OpenRead(path);
            return Words(Files(zip)[id]);
        }
        catch (Exception e) when (e is IOException or InvalidDataException or KeyNotFoundException or UnauthorizedAccessException) { throw new Problem("site", "This site isn't in the list any more."); }
    }

    // ---------- A list in movo's own form ----------

    SiteList Made(SiteList list, byte[] bytes, Func<string, Problem> bad)
    {
        File? file;
        try { file = JsonSerializer.Deserialize<File>(bytes, Json.Options); }
        catch (JsonException) { throw bad("movo can't read the list of sites it got."); }

        (list.Version, list.Write, list.Report, list.Offer) = (Short(file?.Version), Link(file?.Write), Link(file?.Report), Link(file?.Offer));
        list.From = file?.From is { } from && Short(from.Name) is { } name && Link(from.Address) is { } home ? new(name, home) : null;
        list.Names = [.. (file?.Names ?? []).Where(n => Short(n) is not null).Take(MostSites)];
        var left = 0;
        foreach (var e in (file?.Sites ?? []).Take(MostSites).DistinctBy(e => e.Id))
        {
            try
            {
                if (e.Id is not { Length: > 0 and <= 40 } id || !id.All(c => char.IsAsciiLetterOrDigit(c) || c == '-') || Taken.Contains(id)) throw new Problem("site-file", "It has no usable id.");
                if (Recipe.Is(e.File ?? ""))
                {
                    if (Recipe.Read(e.File!) is not { Movies: false, Series: false }) list.Sites.Add(new(id, null, e.File!, e.Repaired));
                    continue;
                }

                var lines = (e.File ?? "").ReplaceLineEndings("\n").Split('\n');
                var program = lines.FirstOrDefault(l => l.StartsWith("program:", StringComparison.Ordinal))?[8..].Trim();
                var text = string.Join('\n', lines.Where(l => !l.StartsWith("program:", StringComparison.Ordinal)));
                // The list may describe a program newer than this movo does
                if (program is not null) text = file!.Programs?.GetValueOrDefault(program) is { } shared ? SiteText.With(text, shared) : Programs.Text(program) is not null ? $"{text}\nprogram: {program}\n" : throw new Problem("site-file", $"Its program {program} isn't in the list.");
                SiteText.Read(text);
                list.Sites.Add(new(id, program, text, e.Repaired));
            }
            catch (Problem p) { left++; log.LogWarning("The list of sites: movo leaves {Site} out. {Why}", e.Id, p.Message); }
        }

        if (left > 0) log.LogInformation("The list of sites: {Good} read, {Left} left out", list.Sites.Count, left);
        return list;
    }

    static string? Short(string? s) => s is { Length: > 0 and < 60 } ? s : null;
    static string? Link(string? s) => s is { Length: < 300 } && Uri.TryCreate(s.Replace("{site}", "x"), UriKind.Absolute, out var at) && at.Scheme == "https" ? s : null;

    public void Forget() => known = null;

    /// <summary>Only with made-up sites: when the list was read, or that it never was.</summary>
    public async Task Past(DateTimeOffset? at)
    {
        await using var scope = scopes.CreateAsyncScope();
        var kept = scope.ServiceProvider.GetRequiredService<Settings>();
        var list = at is null ? new() : await kept.Get<SiteList>();
        list.At = at;
        await kept.Save(list);
        (known, problem, next) = (null, at is null ? Never : null, at is null ? clock.GetUtcNow().AddMinutes(5) : next);
    }
}
