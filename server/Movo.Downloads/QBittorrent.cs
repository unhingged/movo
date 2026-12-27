using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Movo.Downloads;

public sealed record QBittorrentLogin(string Address, string? Name, string? Password, string? ApiKey);

public sealed record QBittorrentFacts(string Address, string Version, string ApiVersion, string Folder, string? UnfinishedFolder, long? FreeSpace, bool Reachable);

/// <summary>Talks to qBittorrent 4.1 and later. Everything movo adds goes into the category "movo", and movo touches nothing outside it.</summary>
public sealed class QBittorrent : IApp
{
    public const string Category = "movo";

    readonly HttpClient http;
    readonly QBittorrentLogin login;

    QBittorrent(QBittorrentLogin login, HttpMessageHandler handler)
    {
        this.login = login;
        http = new HttpClient(handler) { BaseAddress = Address.Base(login.Address, "http://192.168.1.20:8080"), Timeout = TimeSpan.FromSeconds(15), MaxResponseContentBufferSize = 32 << 20 };
    }

    bool UsesKey => !string.IsNullOrWhiteSpace(login.ApiKey);

    /// <summary>Signs in and reads what movo needs to know. Throws a <see cref="Problem"/> that says what to change.</summary>
    public static async Task<(QBittorrent Client, QBittorrentFacts Facts)> Connect(QBittorrentLogin login, HttpMessageHandler? handler = null, CancellationToken cancel = default)
    {
        // The session cookie has a different name in each version, so the container keeps whatever comes
        var client = new QBittorrent(login, handler ?? new SocketsHttpHandler { CookieContainer = new CookieContainer(), AllowAutoRedirect = false, ConnectTimeout = TimeSpan.FromSeconds(6) });
        try
        {
            if (!client.UsesKey) await client.SignIn(cancel);
            return (client, await client.Facts(cancel));
        }
        catch
        {
            client.Dispose();
            throw;
        }
    }

    async Task SignIn(CancellationToken cancel)
    {
        using var answer = await Send(() => new HttpRequestMessage(HttpMethod.Post, "api/v2/auth/login")
        {
            Content = new FormUrlEncodedContent([new("username", login.Name?.Trim() ?? ""), new("password", login.Password ?? "")]),
        }, cancel);

        switch (answer.StatusCode)
        {
            case HttpStatusCode.Forbidden:
                throw new Problem("banned", "qBittorrent blocks this computer for a while, after too many wrong passwords. Wait an hour, or restart qBittorrent.");
            case HttpStatusCode.Unauthorized:
                throw await WhyRefused(cancel);
            case HttpStatusCode.NoContent:
                return;
            case HttpStatusCode.OK:
                // Until 5.2 the status is the same for a right and a wrong password
                var said = (await answer.Content.ReadAsStringAsync(cancel)).Trim();
                if (said == "Ok.") return;
                throw said == "Fails." ? Refused() : NotIt();
            default:
                throw NotIt();
        }
    }

    /// <summary>
    /// qBittorrent also says 401 when it is asked on another port than its own, whatever the password is. That happens when Docker maps the port.
    /// Asked without signing in, it then says 401 again, where it would normally say 403.
    /// </summary>
    async Task<Problem> WhyRefused(CancellationToken cancel)
    {
        using var answer = await Send(() => new HttpRequestMessage(HttpMethod.Get, "api/v2/app/version"), cancel, signed: false);
        if (answer.StatusCode is HttpStatusCode.Unauthorized)
            return new("port", $"qBittorrent turns away everything that comes in on port {http.BaseAddress!.Port}, because it runs on another port itself. In Docker, make both port numbers the same and set WEBUI_PORT or QBT_WEBUI_PORT to it.");
        return UsesKey ? new("refused", "qBittorrent refuses this key. Copy it again from its Web UI settings.", "key") : Refused();
    }

    static Problem Refused() => new("refused", "qBittorrent refuses this name and password. Use the name and password of its web page. After several wrong tries it blocks movo for a while.", "password");
    static Problem NotIt() => new("not-qbittorrent", "Something answers at this address, but it isn't qBittorrent's web interface.");

    async Task<QBittorrentFacts> Facts(CancellationToken cancel)
    {
        var version = await Text("api/v2/app/version", cancel);
        if (!version.StartsWith('v') || version.Length > 40) throw NotIt();

        var api = Text("api/v2/app/webapiVersion", cancel);
        var settings = Json<Preferences>("api/v2/app/preferences", cancel);
        var main = Json<MainData>("api/v2/sync/maindata?rid=0", cancel);
        await Task.WhenAll(api, settings, main);
        var unfinished = settings.Result.TempPathEnabled ? settings.Result.TempPath : null;
        return new(http.BaseAddress!.ToString().TrimEnd('/'), version, api.Result, settings.Result.SavePath ?? "", unfinished, main.Result.Server?.FreeSpace is >= 0 and var free ? free : null, main.Result.Server?.Connection is "connected");
    }

    /// <summary>Hands over a torrent or a magnet link and gives back its hash. One that is in movo's category already counts as added.</summary>
    public async Task<string> Add(Handover what, CancellationToken cancel = default)
    {
        var hash = what.File is null ? TorrentFile.MagnetHash(what.Magnet ?? "") : TorrentFile.Hash(what.File);
        if (await Find(hash, cancel) is { } there)
            return there.Category == Category ? hash : throw new Problem("client", $"qBittorrent has this download already, but not in the category {Category}, so movo leaves it alone. Give it that category there, or remove it.");

        // 409 means the category is there already
        using (var made = await Send(() => Form("createCategory", new KeyValuePair<string, string>("category", Category)), cancel))
            if (!made.IsSuccessStatusCode && made.StatusCode != HttpStatusCode.Conflict)
                throw new Problem("client", "qBittorrent didn't let movo make its category.");

        using var answer = await Send(() =>
        {
            var form = new MultipartFormDataContent();
            void Put(string key, string value) => form.Add(new StringContent(value), key);
            if (what.File is null) Put("urls", what.Magnet!);
            else
            {
                var file = new ByteArrayContent(what.File);
                file.Headers.ContentType = new MediaTypeHeaderValue("application/x-bittorrent");
                form.Add(file, "torrents", $"{hash}.torrent");
            }

            Put("category", Category);
            Put("tags", string.Join(',', what.Tags));
            // With automatic management on, qBittorrent ignores both folders
            Put("autoTMM", "false");
            if (what.Folder is { } folder) Put("savepath", folder);
            Put("useDownloadPath", what.Unfinished is null ? "false" : "true");
            if (what.Unfinished is { } unfinished) Put("downloadPath", unfinished);
            // Version 5 says "stopped" where version 4 says "paused"
            Put("stopped", what.Paused ? "true" : "false");
            Put("paused", what.Paused ? "true" : "false");
            if (what.MovoEndsSharing) foreach (var limit in Limits) Put(limit, "-1");
            return new HttpRequestMessage(HttpMethod.Post, "api/v2/torrents/add") { Content = form };
        }, cancel);

        // Until 5.2 a refusal is "200 Fails."; later it is a 409, and 415 for a file that isn't a torrent. It means this one download, so another release can still work
        var refused = answer.StatusCode is HttpStatusCode.Conflict or HttpStatusCode.UnsupportedMediaType || (await answer.Content.ReadAsStringAsync(cancel)).Trim() == "Fails.";
        if (answer.IsSuccessStatusCode && !refused) return hash;
        // It also refuses what it is just adding, when an earlier answer got lost
        if (refused && (await Find(hash, cancel))?.Category == Category) return hash;
        throw refused ? new Problem("not-a-torrent", "qBittorrent can't use this torrent. Its own log says why.") : new Problem("client", $"qBittorrent didn't take \"{what.Name}\".");
    }

    /// <summary>Without a limit of their own, qBittorrent's general ones could end sharing before the site's rule is kept.</summary>
    static readonly string[] Limits = ["ratioLimit", "seedingTimeLimit", "inactiveSeedingTimeLimit"];

    static HttpRequestMessage Form(string action, params KeyValuePair<string, string>[] values) => new(HttpMethod.Post, $"api/v2/torrents/{action}") { Content = new FormUrlEncodedContent(values) };

    /// <summary>Does something to one download, and only when it is in movo's own category.</summary>
    async Task Do(string hash, string[] actions, CancellationToken cancel, params KeyValuePair<string, string>[] more)
    {
        if ((await Find(hash, cancel))?.Category != Category) throw new Problem("not-ours", "movo only touches downloads in its own category.");
        foreach (var action in actions)
        {
            using var answer = await Send(() => Form(action, [new("hashes", hash), .. more]), cancel);
            if (answer.IsSuccessStatusCode) return;
            // The name of the action in the other version
            if (answer.StatusCode is not HttpStatusCode.NotFound) break;
        }

        throw new Problem("client", "qBittorrent didn't do it. Its own log says more.");
    }

    /// <summary>Since version 5. An older one doesn't know the question and says 404 to it as well.</summary>
    public async Task<bool?> Has(string folder, CancellationToken cancel = default)
    {
        using var answer = await Send(() => new HttpRequestMessage(HttpMethod.Get, $"api/v2/app/getDirectoryContent?dirPath={Uri.EscapeDataString(folder)}"), cancel);
        return answer.IsSuccessStatusCode ? true : null;
    }

    public async Task<bool> Shift(IReadOnlyCollection<string> ids, string folder, bool unfinished, CancellationToken cancel = default)
    {
        var mine = (await List(cancel)).Select(d => d.Id).Where(ids.Contains).ToArray();
        if (mine.Length == 0) return true;
        using var answer = await Send(() => Form(unfinished ? "setDownloadPath" : "setSavePath", new KeyValuePair<string, string>("id", string.Join('|', mine)), new("path", folder)), cancel);
        return answer.IsSuccessStatusCode;
    }

    public Task Pause(string hash, CancellationToken cancel = default) => Do(hash, ["stop", "pause"], cancel);
    public Task Resume(string hash, CancellationToken cancel = default) => Do(hash, ["start", "resume"], cancel);

    /// <summary>Looks at the files again and carries on. For files that were gone, and after an error.</summary>
    public async Task<string> Retry(string hash, CancellationToken cancel = default)
    {
        await Do(hash, ["recheck"], cancel);
        await Resume(hash, cancel);
        return hash;
    }

    /// <summary>Replaces the tags movo gave earlier. Tags somebody else added stay.</summary>
    public async Task Tag(string hash, IReadOnlyList<string> tags, IReadOnlyList<string> before, CancellationToken cancel = default)
    {
        if (before.Except(tags).ToArray() is { Length: > 0 } gone) await Do(hash, ["removeTags"], cancel, new KeyValuePair<string, string>("tags", string.Join(',', gone)));
        if (tags.Except(before).ToArray() is { Length: > 0 } added) await Do(hash, ["addTags"], cancel, new KeyValuePair<string, string>("tags", string.Join(',', added)));
    }

    /// <summary>The files of one download, relative to its folder. Files somebody chose not to download are left out.</summary>
    public async Task<IReadOnlyList<AppFile>?> Files(string hash, CancellationToken cancel = default) =>
        [.. (await Json<TorrentPart[]>($"api/v2/torrents/files?hash={Checked(hash)}", cancel)).Where(f => f.Priority != 0).Select(f => new AppFile(f.Name, f.Size))];

    /// <summary>
    /// Whether qBittorrent finds a small file movo wrote, under each of these names for the folder it is in.
    /// It gets a torrent of that file that nobody else has: when it says the torrent is complete, it has read the file. That works in every version.
    /// </summary>
    public async Task<string?> Sees(string file, IReadOnlyList<string> folders, CancellationToken cancel = default)
    {
        var name = System.IO.Path.GetFileName(file);
        var content = await System.IO.File.ReadAllBytesAsync(file, cancel);
        foreach (var folder in folders)
        {
            // The folder is part of the torrent, so each try has a hash of its own
            var hash = await Add(new(name, TorrentFile.Make(name, content, folder), null, [], folder, null, false), cancel);
            try
            {
                for (var until = DateTime.UtcNow.AddSeconds(12); DateTime.UtcNow < until; await Task.Delay(300, cancel))
                {
                    var state = await Find(hash, cancel);
                    if (state is { Progress: >= 1, State: "done" }) return folder;
                    if (state is { State: "getting" or "waiting" or "failed" }) break;
                }
            }
            finally { await Remove(hash, true, CancellationToken.None); }
        }

        return null;
    }

    public async Task<IReadOnlyList<Download>> List(CancellationToken cancel = default) =>
        await Read($"api/v2/torrents/info?category={Category}", cancel);

    public async Task<IReadOnlyList<Held>> Holds(CancellationToken cancel = default) =>
        [.. from t in await Json<Torrent[]>("api/v2/torrents/info", cancel) let whole = t.Progress >= 1 && t.State != "moving"
            from path in new[] { t.ContentPath, t.SavePath is { Length: > 0 } folder ? Theirs.Join(folder, t.Name) : null }.OfType<string>().Where(p => p.Length > 0).Distinct() select new Held(t.Hash, path, whole)];

    public async Task<Download?> Find(string hash, CancellationToken cancel = default) =>
        (await Read($"api/v2/torrents/info?hashes={Checked(hash)}", cancel)).FirstOrDefault();

        public Task Remove(string hash, bool files, CancellationToken cancel = default) => Do(hash, ["delete"], cancel, new KeyValuePair<string, string>("deleteFiles", files ? "true" : "false"));

    static string Checked(string hash) => hash.Length is 40 or 64 && hash.All(char.IsAsciiHexDigit) ? hash : throw new Problem("hash", "This isn't a download.");

    async Task<IReadOnlyList<Download>> Read(string path, CancellationToken cancel)
    {
        var torrents = await Json<Torrent[]>(path, cancel);
        // Up to 5.3 the reason for an error is only in qBittorrent's own log
        var log = torrents.Any(t => t.State == "error" && string.IsNullOrEmpty(t.Error)) ? await Json<LogLine[]>("api/v2/log/main?normal=false&info=false", cancel) : [];
        return [.. torrents.Select(t => Read(t, t.Error is { Length: > 0 } said ? said : log.LastOrDefault(l => l.Message.Contains($"\"{t.Name}\""))?.Message ?? ""))];
    }

    static string Why(string said, string? folder) =>
        said.Contains("denied", StringComparison.OrdinalIgnoreCase) ? $"qBittorrent may not write to {folder}"
        : Full(said) ? $"The disk with {folder} is full"
        : "qBittorrent reports an error. Its own log says more";

    static bool Full(string said) => said.Contains("no space", StringComparison.OrdinalIgnoreCase) || said.Contains("not enough space", StringComparison.OrdinalIgnoreCase);

    static Download Read(Torrent t, string said)
    {
        // Version 5 says "stopped" where version 4 says "paused"
        var (state, detail) = t.State switch
        {
            "downloading" or "forcedDL" => ("getting", "Downloading"),
            "metaDL" or "forcedMetaDL" => ("waiting", "Reading what is inside"),
            "stalledDL" => ("waiting", "Waiting for somebody who shares it"),
            "queuedDL" => ("waiting", "Waiting its turn"),
            "allocating" => ("waiting", "Making room on the disk"),
            "checkingDL" or "checkingUP" or "checkingResumeData" => ("checking", "Checking the files"),
            "moving" => ("checking", "Moving to the finished folder"),
            "pausedDL" or "stoppedDL" => ("paused", "Paused in qBittorrent"),
            "uploading" or "forcedUP" or "stalledUP" or "queuedUP" => ("done", "Complete, and sharing"),
            "pausedUP" or "stoppedUP" => ("done", "Complete"),
            "missingFiles" => ("failed", "The files are gone from the disk"),
            "error" => ("failed", Why(said, t.SavePath)),
            _ => ("waiting", "Starting"),
        };
        // A hundred days is how qBittorrent says that it doesn't know
        return new(t.Hash, t.Name, t.Progress, t.Size, t.Speed, t.SecondsLeft is > 0 and < 8640000 ? (int)t.SecondsLeft : null, state, detail)
        {
            Category = t.Category ?? "", Folder = t.SavePath, Ratio = t.Ratio, Shared = TimeSpan.FromSeconds(t.SharedSeconds), Full = state == "failed" && Full(said),
            Shares = t.State is "uploading" or "forcedUP" or "stalledUP", Stopped = t.State is "pausedUP" or "stoppedUP", Alone = t.State is "stalledDL" or "metaDL" && t.Seeds + t.Leeches == 0,
        };
    }

    async Task<string> Text(string path, CancellationToken cancel)
    {
        using var answer = await Get(path, cancel);
        return (await answer.Content.ReadAsStringAsync(cancel)).Trim();
    }

    async Task<T> Json<T>(string path, CancellationToken cancel)
    {
        using var answer = await Get(path, cancel);
        try { return await answer.Content.ReadFromJsonAsync<T>(cancel) ?? throw NotIt(); }
        catch (JsonException) { throw NotIt(); }
    }

    /// <summary>A session ends after a while, so one refusal means: sign in again and ask once more.</summary>
    async Task<HttpResponseMessage> Get(string path, CancellationToken cancel)
    {
        for (var again = false; ; again = true)
        {
            var answer = await Send(() => new HttpRequestMessage(HttpMethod.Get, path), cancel);
            if (answer.IsSuccessStatusCode) return answer;
            var status = answer.StatusCode;
            answer.Dispose();
            if (status is not (HttpStatusCode.Forbidden or HttpStatusCode.Unauthorized)) throw NotIt();
            if (UsesKey) throw await WhyRefused(cancel);
            if (again) throw Refused();
            await SignIn(cancel);
        }
    }

    async Task<HttpResponseMessage> Send(Func<HttpRequestMessage> make, CancellationToken cancel, bool signed = true)
    {
        using var request = make();
        if (UsesKey && signed) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", login.ApiKey!.Trim());
        try { return await http.SendAsync(request, cancel); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new Problem("no-answer", "Nothing answered in time. Check the address, and that this computer may reach it."); }
        catch (HttpRequestException e) when (e.HttpRequestError == HttpRequestError.SecureConnectionError) { throw new Problem("certificate", "This address doesn't have a certificate that can be trusted. At home, try http:// in place of https://."); }
        catch (HttpRequestException) { throw new Problem("no-answer", "Nothing answers at this address. Check that qBittorrent runs and that its web interface is on: Tools, Options, Web UI."); }
    }

    public void Dispose() => http.Dispose();

    sealed record LogLine([property: JsonPropertyName("message")] string Message);

    sealed record Preferences(
        [property: JsonPropertyName("save_path")] string? SavePath,
        [property: JsonPropertyName("temp_path_enabled")] bool TempPathEnabled,
        [property: JsonPropertyName("temp_path")] string? TempPath);

    sealed record MainData([property: JsonPropertyName("server_state")] ServerState? Server);

    sealed record ServerState(
        [property: JsonPropertyName("free_space_on_disk")] long FreeSpace,
        [property: JsonPropertyName("connection_status")] string? Connection);

    sealed record Torrent(
        [property: JsonPropertyName("hash")] string Hash,
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("progress")] double Progress,
        [property: JsonPropertyName("size")] long Size,
        [property: JsonPropertyName("dlspeed")] long Speed,
        [property: JsonPropertyName("eta")] long SecondsLeft,
        [property: JsonPropertyName("state")] string State,
        [property: JsonPropertyName("error")] string? Error,
        [property: JsonPropertyName("save_path")] string? SavePath,
        [property: JsonPropertyName("content_path")] string? ContentPath,
        [property: JsonPropertyName("category")] string? Category,
        [property: JsonPropertyName("ratio")] double Ratio,
        [property: JsonPropertyName("seeding_time")] long SharedSeconds,
        [property: JsonPropertyName("num_seeds")] int Seeds,
        [property: JsonPropertyName("num_leechs")] int Leeches);

    sealed record TorrentPart([property: JsonPropertyName("name")] string Name, [property: JsonPropertyName("size")] long Size, [property: JsonPropertyName("priority")] int Priority);
}
