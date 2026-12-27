using System.Text.Json;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>One site of the list. File is whole: what its program adds is in it already.</summary>
public sealed record ListedSite(string Id, string? Program, string File, DateTimeOffset? Repaired);

/// <summary>The list of sites as movo keeps it.</summary>
public sealed class SiteList
{
    /// <summary>When it was read.</summary>
    public DateTimeOffset? At { get; set; }
    public string? Version { get; set; }
    public string? Write { get; set; }
    public string? Report { get; set; }
    public string? Offer { get; set; }
    public List<ListedSite> Sites { get; set; } = [];
}

/// <summary>
/// A public list of site files, read once a day from the address in the setting SiteList. There is no such list yet, so without the setting nothing is read and
/// nothing is said about one. movo takes the whole list, so nobody learns which sites a home uses, and sends nothing along.
/// </summary>
public sealed class Lists(IServiceScopeFactory scopes, Lines lines, IConfiguration settings, TimeProvider clock, ILogger<Lists> log)
{
    const int Most = 5_000_000, MostSites = 2000;

    sealed record File(string? Version, string? Write, string? Report, string? Offer, Dictionary<string, string>? Programs, List<Entry>? Sites);
    sealed record Entry(string? Id, string? File, DateTimeOffset? Repaired);
    sealed record Read(SiteList List, IReadOnlyList<(ListedSite Site, SiteText Text)> Sites, IReadOnlyDictionary<string, int> Alike);

    readonly Uri? address = settings["SiteList"] is not { Length: > 0 } at ? null : new Uri(at) is var uri && (uri.Scheme == "https" || uri.IsLoopback) ? uri : throw new InvalidOperationException("SiteList has to be an https address.");
    readonly SemaphoreSlim one = new(1, 1);
    volatile Read? known;
    DateTimeOffset next = DateTimeOffset.MinValue;

    public bool On => address is not null;

    Read Now
    {
        get
        {
            if (address is null) return known ??= Of(new());
            if (known is { } k) return k;
            using var scope = scopes.CreateScope();
            return known = Of(scope.ServiceProvider.GetRequiredService<Settings>().Get<SiteList>().GetAwaiter().GetResult());
        }
    }

    static Read Of(SiteList list)
    {
        List<(ListedSite, SiteText)> sites = [];
        foreach (var s in list.Sites) try { sites.Add((s, SiteText.Read(s.File))); } catch (Problem) { }
        return new(list, sites, sites.Where(s => s.Item1.Program is not null).GroupBy(s => s.Item1.Program!).ToDictionary(g => g.Key, g => g.Count()));
    }

    public SiteListView? View => address is null ? null : Now.List is var l ? new(l.At, l.Version, l.Write, l.Report, l.Offer) : null;
    public IReadOnlyList<(ListedSite Site, SiteText Text)> Sites => Now.Sites;
    public (ListedSite Site, SiteText Text)? Find(string? id) => id is null ? null : Now.Sites.Where(s => s.Site.Id == id).Select(s => ((ListedSite, SiteText)?)s).FirstOrDefault();
    /// <summary>The site at this address.</summary>
    public (ListedSite Site, SiteText Text)? At(string host) => Now.Sites.Where(s => s.Text.Address.Host.Equals(host, StringComparison.OrdinalIgnoreCase)).Select(s => ((ListedSite, SiteText)?)s).FirstOrDefault();
    /// <summary>How many other sites run the same program, so that one repair mends them all.</summary>
    public int Alike(string? id) => Find(id) is { Site.Program: { } program } ? Now.Alike.GetValueOrDefault(program) - 1 : 0;

    /// <summary>Once a day, and an hour later when it didn't answer.</summary>
    public bool Due => address is not null && clock.GetUtcNow() >= next && !(Now.List.At is { } at && clock.GetUtcNow() < at.AddDays(1));

    /// <summary>Reads the list again. The one from before stays when that doesn't work.</summary>
    public async Task Refresh(CancellationToken cancel)
    {
        if (address is null) throw Problem.Missing("No list of sites is set up here.");
        await one.WaitAsync(cancel);
        try
        {
            next = clock.GetUtcNow().AddHours(1);
            var list = await Get(cancel);
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<Settings>().Save(list, cancel);
            known = Of(list);
        }
        finally { one.Release(); }
    }

    async Task<SiteList> Get(CancellationToken cancel)
    {
        File? file;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(20));
        try
        {
            using var answer = await lines.To(address!.IsLoopback, null).GetAsync(address, HttpCompletionOption.ResponseHeadersRead, limit.Token);
            if (!answer.IsSuccessStatusCode) throw new Problem("list", $"The list of sites answered with the number {(int)answer.StatusCode}. The one from before still counts.");
            file = JsonSerializer.Deserialize<File>(await Web.Read(answer.Content, Most, limit.Token), Json.Options);
        }
        catch (JsonException) { throw new Problem("list", "movo can't read the list of sites it got. The one from before still counts."); }
        catch (Exception e) when (e is HttpRequestException or IOException or SiteTrouble || e is OperationCanceledException && !cancel.IsCancellationRequested) { throw new Problem("list", "The list of sites doesn't answer. The one from before still counts, and movo tries again in an hour."); }

        var list = new SiteList { At = clock.GetUtcNow(), Version = Short(file?.Version), Write = Link(file?.Write), Report = Link(file?.Report), Offer = Link(file?.Offer) };
        var left = 0;
        foreach (var e in (file?.Sites ?? []).Take(MostSites).DistinctBy(e => e.Id))
        {
            try
            {
                if (e.Id is not { Length: > 0 and <= 40 } id || !id.All(c => char.IsAsciiLetterOrDigit(c) || c == '-') || id is "ncore" or "archive" or "newznab" or "torznab" or "feed" or "file") throw new Problem("site-file", "It has no usable id.");
                var lines = (e.File ?? "").ReplaceLineEndings("\n").Split('\n');
                var program = lines.FirstOrDefault(l => l.StartsWith("program:", StringComparison.Ordinal))?[8..].Trim();
                var text = string.Join('\n', lines.Where(l => !l.StartsWith("program:", StringComparison.Ordinal)));
                if (program is not null) text = SiteText.With(text, file!.Programs?.GetValueOrDefault(program) ?? throw new Problem("site-file", $"Its program {program} isn't in the list."));
                SiteText.Read(text);
                list.Sites.Add(new(id, program, text, e.Repaired));
            }
            catch (Problem p) { left++; log.LogWarning("The list of sites: movo leaves {Site} out. {Why}", e.Id, p.Message); }
        }

        // A list that lost nearly everything is broken, and the old one is better
        if (list.Sites.Count == 0 || list.Sites.Count < Now.List.Sites.Count / 2) throw new Problem("list", "The list of sites holds almost nothing movo can read. The one from before still counts.");
        if (left > 0) log.LogInformation("The list of sites: {Good} read, {Left} left out", list.Sites.Count, left);
        return list;
    }

    static string? Short(string? s) => s is { Length: > 0 and < 60 } ? s : null;
    static string? Link(string? s) => s is { Length: < 300 } && Uri.TryCreate(s.Replace("{site}", "x"), UriKind.Absolute, out var at) && at.Scheme == "https" ? s : null;

    public void Forget() => known = null;

    /// <summary>Only with made-up sites: when the list was read.</summary>
    public async Task Past(DateTimeOffset at)
    {
        await using var scope = scopes.CreateAsyncScope();
        var kept = scope.ServiceProvider.GetRequiredService<Settings>();
        var list = await kept.Get<SiteList>();
        list.At = at;
        await kept.Save(list);
        known = null;
    }
}
