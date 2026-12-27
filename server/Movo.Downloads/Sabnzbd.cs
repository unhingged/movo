using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Movo.Downloads;

/// <summary>Finished is the folder movo's own category goes to.</summary>
public sealed record SabnzbdFacts(string Address, string Version, string Finished, string Unfinished);

/// <summary>
/// Talks to SABnzbd, as its public documentation describes it: https://sabnzbd.org/wiki/configuration/5.2/api. Everything movo adds goes into the category "movo".
/// The key travels in the body of the request, so it is in no address and in no log.
/// </summary>
public sealed class Sabnzbd : IApp
{
    public const string Category = "movo";

    readonly HttpClient http;
    readonly string key;

    Sabnzbd(string address, string key, HttpMessageHandler handler)
    {
        this.key = key.Trim();
        http = new HttpClient(handler) { BaseAddress = Address.Base(address, "http://192.168.1.20:8085"), Timeout = TimeSpan.FromSeconds(20), MaxResponseContentBufferSize = 32 << 20 };
    }

    public static async Task<(Sabnzbd Client, SabnzbdFacts Facts)> Connect(string address, string key, HttpMessageHandler? handler = null, CancellationToken cancel = default)
    {
        var client = new Sabnzbd(address, key, handler ?? new SocketsHttpHandler { UseCookies = false, AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(6) });
        try { return (client, await client.Facts(cancel)); }
        catch
        {
            client.Dispose();
            throw;
        }
    }

    async Task<SabnzbdFacts> Facts(CancellationToken cancel)
    {
        // Needs no key, so it tells SABnzbd apart from another program
        var version = (await Ask<VersionAnswer>(cancel, ("mode", "version"))).Version ?? throw NotIt();
        if (key.Length == 0) throw Refused();
        var misc = (await Ask<ConfigAnswer>(cancel, ("mode", "get_config"), ("section", "misc"))).Config?.Misc ?? throw OnlyAdds();
        var status = (await Ask<StatusAnswer>(cancel, ("mode", "status"), ("skip_dashboard", "1"))).Status;

        // The category decides the folder. movo makes it once and leaves it as it is when it is there
        var categories = (await Ask<ConfigAnswer>(cancel, ("mode", "get_config"), ("section", "categories"))).Config?.Categories ?? [];
        var ours = categories.FirstOrDefault(c => c.Name == Category);
        if (ours is null)
        {
            await Ask<JsonElement>(cancel, ("mode", "set_config"), ("section", "categories"), ("name", Category), ("dir", Category));
            ours = new(Category, Category);
        }

        var finished = Full(status?.Finished) ?? misc.Finished ?? "";
        // A star at the end means: no folder for each job
        return new(http.BaseAddress!.ToString().TrimEnd('/'), version, Path(finished, ours.Folder?.TrimEnd('*')), Full(status?.Unfinished) ?? misc.Unfinished ?? "");
    }

    static string? Full(string? path) => string.IsNullOrWhiteSpace(path) ? null : path;

    static string Path(string folder, string? inside) => string.IsNullOrEmpty(inside) ? folder : inside[0] is '/' or '\\' || inside.Contains(':') ? inside : Theirs.Join(folder, inside);

    /// <summary>Hands over an NZB. Its name carries a mark, so it is found again when the answer with its id got lost.</summary>
    public async Task<string> Add(Handover what, CancellationToken cancel = default)
    {
        if ((await List(cancel)).FirstOrDefault(d => d.Name == what.Name) is { } there) return there.Id;
        // -2 is "paused", and -100 what the category says
        var answer = await Ask<AddAnswer>(cancel, what.File ?? throw new Problem("client", "SABnzbd needs an NZB file."), ("mode", "addfile"), ("nzbname", what.Name), ("cat", Category), ("priority", what.Paused ? "-2" : "-100"));
        if (answer is { Status: true, Ids: [var id, ..] }) return id;
        // Without a reason it means this one file: broken, empty, or turned away by a rule of its own. Another release can still work
        throw answer.Error is null ? new Problem("not-an-nzb", "SABnzbd can't use this file. Its own log says why.") : new Problem("client", $"SABnzbd didn't take it. {Said(answer.Error)}".TrimEnd());
    }

    public async Task<IReadOnlyList<Held>> Holds(CancellationToken cancel = default) => [.. (await List(cancel)).Where(d => d.Folder is { Length: > 0 }).Select(d => new Held(d.Id, d.Folder!, d.State is "done"))];

    public async Task<IReadOnlyList<Download>> List(CancellationToken cancel = default)
    {
        // The queue first: a job that moves on in between is then seen twice, never missed
        var queue = (await Ask<QueueAnswer>(cancel, ("mode", "queue"), ("cat", Category), ("limit", "500"))).Queue ?? throw NotIt();
        var history = (await Ask<HistoryAnswer>(cancel, ("mode", "history"), ("cat", Category), ("limit", "500"))).History ?? throw NotIt();
        var done = history.Slots.Where(s => s.Category == Category).Select(Read).ToArray();
        return [.. done, .. queue.Slots.Where(s => s.Category == Category && done.All(d => d.Id != s.Id)).Select(s => Read(s, queue))];
    }

    static Download Read(QueueSlot s, Queue queue)
    {
        var (size, left) = ((long)(Number(s.Size) * 1048576), (long)(Number(s.Left) * 1048576));
        var moves = s.Status is "Downloading" && !queue.Paused;
        var (state, detail) = (s.Status, s.Labels) switch
        {
            (_, var l) when l?.Contains("ENCRYPTED") == true => ("paused", "It needs a password, so SABnzbd paused it"),
            ("Paused", var l) when l?.Contains("DUPLICATE") == true => ("paused", "SABnzbd paused it, because it had the same one before"),
            ("Paused", _) => ("paused", "Paused in SABnzbd"),
            _ when queue.Paused => ("paused", "SABnzbd is paused"),
            ("Downloading", _) => ("getting", "Downloading"),
            ("Grabbing", _) => ("waiting", "Fetching the NZB"),
            ("Propagating", _) => ("waiting", "Waiting until every server has it"),
            ("Checking" or "Fetching", _) => ("checking", "Checking what is needed"),
            _ => ("waiting", "Waiting its turn"),
        };
        return new(s.Id, s.Name, size > 0 ? Math.Clamp(1 - (double)left / size, 0, 1) : 0, size, moves ? (long)(Number(queue.Speed) * 1024) : 0, moves ? Seconds(s.TimeLeft) : null, state, detail) { Category = Category };
    }

    static Download Read(HistorySlot s)
    {
        var (state, detail) = s.Status switch
        {
            "Completed" => ("done", "Complete"),
            "Failed" => ("failed", Said(s.Failed) is { Length: > 0 } said ? $"SABnzbd says: {said}" : "SABnzbd couldn't put it together"),
            "Queued" => ("checking", "Waiting to be unpacked"),
            "QuickCheck" or "Verifying" => ("checking", "Checking the files"),
            "Repairing" => ("checking", "Repairing the files"),
            "Fetching" => ("checking", "Fetching repair files"),
            "Extracting" => ("checking", "Unpacking"),
            "Moving" => ("checking", "Moving to the finished folder"),
            _ => ("checking", "Finishing up"),
        };
        var full = state == "failed" && (s.Failed?.Contains("disk full", StringComparison.OrdinalIgnoreCase) == true || s.Failed?.Contains("no space", StringComparison.OrdinalIgnoreCase) == true || s.Failed?.Contains("not enough space", StringComparison.OrdinalIgnoreCase) == true);
        return new(s.Id, s.Name, 1, s.Bytes, 0, null, state, detail) { Category = Category, Folder = Full(s.Storage), Stopped = true, Full = full, Broken = state == "failed" && !full };
    }

    static double Number(string? text) => double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var n) && double.IsFinite(n) ? Math.Max(0, n) : 0;

    /// <summary>"0:16:44", or with days in front: "1:04:12:30".</summary>
    static int? Seconds(string? text)
    {
        var parts = (text ?? "").Split(':').Select(p => int.TryParse(p, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : -1).ToArray();
        if (parts.Contains(-1) || parts.Length is < 3 or > 4) return null;
        var seconds = parts[^1] + 60L * parts[^2] + 3600L * parts[^3] + (parts.Length == 4 ? 86400L * parts[0] : 0);
        return seconds is > 0 and < int.MaxValue ? (int)seconds : null;
    }

    public Task Pause(string id, CancellationToken cancel = default) => Do(id, "queue", cancel, ("name", "pause"));
    public Task Resume(string id, CancellationToken cancel = default) => Do(id, "queue", cancel, ("name", "resume"));

    /// <summary>A failed job gets a new id when SABnzbd tries it again.</summary>
    public async Task<string> Retry(string id, CancellationToken cancel = default)
    {
        var there = await Mine(id, cancel);
        if (there.State != "failed") { await Resume(id, cancel); return id; }
        var answer = await Ask<RetryAnswer>(cancel, ("mode", "retry"), ("value", id));
        if (!answer.Status) throw new Problem("client", "SABnzbd can't try this one again.");
        return answer.Id is { Length: > 0 } now ? now : (await List(cancel)).FirstOrDefault(d => d.Name == there.Name && d.State != "failed")?.Id ?? id;
    }

    public async Task Remove(string id, bool files, CancellationToken cancel = default)
    {
        var done = (await Mine(id, cancel)).State is "done" or "failed";
        await Ask<StatusOnly>(cancel, [("mode", done ? "history" : "queue"), ("name", "delete"), ("value", id), ("del_files", files ? "1" : "0"), .. done ? [("archive", "0")] : Array.Empty<(string, string)>()]);
    }

    public Task<IReadOnlyList<AppFile>?> Files(string id, CancellationToken cancel = default) => Task.FromResult<IReadOnlyList<AppFile>?>(null);

    /// <summary>SABnzbd only has categories, so movo keeps the tags itself.</summary>
    public Task Tag(string id, IReadOnlyList<string> tags, IReadOnlyList<string> before, CancellationToken cancel = default) => Task.CompletedTask;

    /// <summary>Asks SABnzbd to open a paused job from that file on its own disk. It can only do that when it finds the file. The job goes away at once.</summary>
    public async Task<string?> Sees(string file, IReadOnlyList<string> folders, CancellationToken cancel = default)
    {
        foreach (var folder in folders)
        {
            var answer = await Ask<AddAnswer>(cancel, ("mode", "addlocalfile"), ("name", Theirs.Join(folder, System.IO.Path.GetFileName(file))), ("nzbname", "movo-test"), ("cat", Category), ("priority", "-2"));
            if (answer is not { Status: true, Ids: [_, ..] }) continue;
            foreach (var id in answer.Ids) await Ask<StatusOnly>(CancellationToken.None, ("mode", "queue"), ("name", "delete"), ("value", id), ("del_files", "1"));
            return folder;
        }

        return null;
    }

    /// <summary>An NZB that names one article nobody has, small enough to be only a test.</summary>
    public static byte[] TestFile() => Encoding.UTF8.GetBytes($"""
        <?xml version="1.0" encoding="UTF-8"?>
        <nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><file poster="movo" date="1700000000" subject="&quot;movo-test.txt&quot; yEnc (1/1)"><groups><group>alt.binaries.test</group></groups><segments><segment bytes="16" number="1">{Ids.New()}@movo.test</segment></segments></file></nzb>
        """);

    /// <summary>What the articles of an NZB add up to. 0 when it doesn't say.</summary>
    public static long Size(byte[] nzb) => System.Text.RegularExpressions.Regex.Matches(Encoding.UTF8.GetString(nzb), "<segment[^>]*?\\sbytes=\"(\\d{1,12})\"").Sum(m => long.Parse(m.Groups[1].ValueSpan, CultureInfo.InvariantCulture));

    /// <summary>Changes the one folder SABnzbd downloads into. False while something is downloading, because it can't change then.</summary>
    public async Task<bool> Unfinished(string folder, CancellationToken cancel = default)
    {
        if ((await Ask<QueueAnswer>(cancel, ("mode", "queue"), ("limit", "1"))).Queue is not { Slots.Count: 0 }) return false;
        await Ask<JsonElement>(cancel, ("mode", "set_config"), ("section", "misc"), ("keyword", "download_dir"), ("value", folder));
        return (await Ask<ConfigAnswer>(cancel, ("mode", "get_config"), ("section", "misc"))).Config?.Misc?.Unfinished == folder ? true : throw new Problem("client", "SABnzbd didn't take this folder. Check that it may write there.");
    }

    async Task<Download> Mine(string id, CancellationToken cancel) => (await List(cancel)).FirstOrDefault(d => d.Id == id) ?? throw new Problem("not-ours", "movo only touches downloads in its own category.");

    async Task Do(string id, string mode, CancellationToken cancel, params (string, string)[] more)
    {
        await Mine(id, cancel);
        if (!(await Ask<StatusOnly>(cancel, [("mode", mode), ("value", id), .. more])).Status) throw new Problem("client", "SABnzbd didn't do it. Its own log says more.");
    }

    Task<T> Ask<T>(CancellationToken cancel, params (string Key, string Value)[] values) => Ask<T>(cancel, null, values);

    async Task<T> Ask<T>(CancellationToken cancel, byte[]? file, params (string Key, string Value)[] values)
    {
        var form = new MultipartFormDataContent();
        foreach (var (name, value) in values.Append(("output", "json")).Append(("apikey", key))) form.Add(new StringContent(value), name);
        if (file is not null)
        {
            var nzb = new ByteArrayContent(file);
            nzb.Headers.ContentType = new MediaTypeHeaderValue("application/x-nzb");
            form.Add(nzb, "nzbfile", "movo.nzb");
        }

        string said;
        HttpStatusCode status;
        try
        {
            using var answer = await http.PostAsync("api", form, cancel);
            (said, status) = (await answer.Content.ReadAsStringAsync(cancel), answer.StatusCode);
        }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new Problem("no-answer", "Nothing answered in time. Check the address, and that this computer may reach it."); }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError) { throw new Problem("certificate", "This address doesn't have a certificate that can be trusted. At home, try http:// in place of https://."); }
        catch (HttpRequestException) { throw new Problem("no-answer", "Nothing answers at this address. Check that SABnzbd runs. Its port is in its settings: press the gear at the top right, then the one at the top left."); }

        if (said.Length < 2000)
        {
            if (said.Contains("Hostname verification failed", StringComparison.OrdinalIgnoreCase)) throw new Problem("host", "SABnzbd turns this name away. Use its number address, such as 192.168.1.20, or add the name in SABnzbd: press the gear at the top right, then the graduation cap, and look for host_whitelist.");
            if (said.Contains("internet access denied", StringComparison.OrdinalIgnoreCase)) throw new Problem("host", "SABnzbd thinks movo is outside your home and turns it away. In SABnzbd, press the gear at the top right, then the one at the top left, and set External internet access to Full API.");
            if (said.Contains("API Key Incorrect", StringComparison.OrdinalIgnoreCase) || said.Contains("API Key Required", StringComparison.OrdinalIgnoreCase)) throw Refused();
            if (said.Contains("Configuration locked", StringComparison.OrdinalIgnoreCase)) throw new Problem("locked", $"SABnzbd's settings are locked, so movo can't make its category. Add one called {Category} there, or unlock the settings.");
        }

        if (status is not HttpStatusCode.OK) throw NotIt();
        try { return JsonSerializer.Deserialize<T>(said, Options) ?? throw NotIt(); }
        catch (JsonException) { throw NotIt(); }
    }

    static readonly JsonSerializerOptions Options = new() { NumberHandling = JsonNumberHandling.AllowReadingFromString };

    static string Said(string? text) => text is null ? "" : new string([.. text.Where(c => !char.IsControl(c)).Take(200)]).Trim();

    static Problem Refused() => new("refused", "SABnzbd refuses this key. Copy it again. In SABnzbd, press the gear at the top right, then the one at the top left.", "key");
    static Problem OnlyAdds() => new("refused", "This is SABnzbd's NZB key, which can only add downloads. movo needs the API Key, right above it on the same page.", "key");
    static Problem NotIt() => new("not-sabnzbd", "Something answers at this address, but it isn't SABnzbd.");

    public void Dispose() => http.Dispose();

    sealed record VersionAnswer([property: JsonPropertyName("version")] string? Version);
    sealed record StatusOnly([property: JsonPropertyName("status")] bool Status);
    sealed record AddAnswer([property: JsonPropertyName("status")] bool Status, [property: JsonPropertyName("nzo_ids")] IReadOnlyList<string>? Ids, [property: JsonPropertyName("error")] string? Error);
    sealed record RetryAnswer([property: JsonPropertyName("status")] bool Status, [property: JsonPropertyName("nzo_id")] string? Id);
    sealed record ConfigAnswer([property: JsonPropertyName("config")] Config? Config);
    sealed record Config([property: JsonPropertyName("misc")] Misc? Misc, [property: JsonPropertyName("categories")] IReadOnlyList<CategoryRow>? Categories);
    sealed record Misc([property: JsonPropertyName("download_dir")] string? Unfinished, [property: JsonPropertyName("complete_dir")] string? Finished);
    sealed record CategoryRow([property: JsonPropertyName("name")] string Name, [property: JsonPropertyName("dir")] string? Folder);
    sealed record StatusAnswer([property: JsonPropertyName("status")] Paths? Status);
    sealed record Paths([property: JsonPropertyName("completedir")] string? Finished, [property: JsonPropertyName("downloaddir")] string? Unfinished);
    sealed record QueueAnswer([property: JsonPropertyName("queue")] Queue? Queue);
    sealed record Queue([property: JsonPropertyName("paused")] bool Paused, [property: JsonPropertyName("kbpersec")] string? Speed, [property: JsonPropertyName("slots")] IReadOnlyList<QueueSlot> Slots);

    sealed record QueueSlot(
        [property: JsonPropertyName("nzo_id")] string Id, [property: JsonPropertyName("filename")] string Name, [property: JsonPropertyName("cat")] string? Category, [property: JsonPropertyName("status")] string Status,
        [property: JsonPropertyName("mb")] string? Size, [property: JsonPropertyName("mbleft")] string? Left, [property: JsonPropertyName("timeleft")] string? TimeLeft, [property: JsonPropertyName("labels")] IReadOnlyList<string>? Labels);

    sealed record HistoryAnswer([property: JsonPropertyName("history")] History? History);
    sealed record History([property: JsonPropertyName("slots")] IReadOnlyList<HistorySlot> Slots);

    sealed record HistorySlot(
        [property: JsonPropertyName("nzo_id")] string Id, [property: JsonPropertyName("name")] string Name, [property: JsonPropertyName("category")] string? Category, [property: JsonPropertyName("status")] string Status,
        [property: JsonPropertyName("storage")] string? Storage, [property: JsonPropertyName("fail_message")] string? Failed, [property: JsonPropertyName("bytes")] long Bytes);
}
