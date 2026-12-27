using System.Formats.Asn1;
using System.IO.Compression;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json;
using Movo.Keeper;

namespace Movo.Updates;

public sealed record ReleaseFile(string Name, long Size, string Sha256);

/// <summary>release.json, signed. Files are by system: win-x64, osx-arm64, osx-x64. Keeper is the level the program that starts movo needs to have.</summary>
public sealed record Release(string Version, IReadOnlyList<string> News, IReadOnlyDictionary<string, ReleaseFile> Files, int Keeper = 1);

/// <summary>
/// The newest release, from the address in the settings (Outside:Releases). What it says is only believed when movo's own key has signed it, and a download
/// only when it is exactly what the signed list names. So it doesn't matter who had it in their hands on the way.
/// </summary>
public sealed class Releases(IHttpClientFactory http, IConfiguration config)
{
    public const string Client = "releases";
    const string At = "https://api.github.com/repos/unhingged/movo/releases/latest";
    static readonly TimeSpan Stall = TimeSpan.FromSeconds(60);

    readonly string? key = config["Updates:Key"] is { } file ? File.ReadAllText(file) : Own();

    static string? Own()
    {
        using var own = typeof(Releases).Assembly.GetManifestResourceStream("movo.pub");
        return own is null ? null : new StreamReader(own).ReadToEnd();
    }

    public static string System { get; } = $"{(OperatingSystem.IsWindows() ? "win" : OperatingSystem.IsMacOS() ? "osx" : "linux")}-{RuntimeInformation.ProcessArchitecture.ToString().ToLowerInvariant()}";

    /// <summary>This movo can tell a real release from another one.</summary>
    public bool CanCheck => key is not null;

    sealed record Page(string? Tag_name, IReadOnlyList<Asset>? Assets);

    sealed record Asset(string? Name, string? Browser_download_url);

    public sealed record Newest(Release Release, Uri? Download);

    /// <summary>Null when there is no release yet. Throws a <see cref="Problem"/> when it can't be read.</summary>
    public async Task<Newest?> Look(CancellationToken cancel)
    {
        // Without the key nothing that comes back could be believed. So a movo that somebody built, or that a test starts, asks nobody
        if (key is null) throw new Problem("releases", "This movo was built by hand, so it doesn't look for new versions.");
        var from = new Uri(config["Outside:Releases"] ?? At);
        try
        {
            using var all = await http.CreateClient(Client).GetAsync(from, HttpCompletionOption.ResponseHeadersRead, cancel);
            if (all.StatusCode is HttpStatusCode.NotFound) return null;
            if (all.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests) throw new Problem("releases", "GitHub says that this home asked too often. movo looks again tomorrow.");
            var page = JsonSerializer.Deserialize<Page>(await Small(all, cancel), Json.Options);
            var files = (page?.Assets ?? []).Where(a => a.Name is not null && Safe(from, a.Browser_download_url) is not null).DistinctBy(a => a.Name).ToDictionary(a => a.Name!, a => Safe(from, a.Browser_download_url)!);
            if (!files.TryGetValue("release.json", out var list) || !files.TryGetValue("release.json.sig", out var signed)) throw Odd();
            var (says, signature) = (await Get(list, cancel), await Get(signed, cancel));
            if (!Signed(says, signature)) throw new Problem("signature", "The newest version isn't signed by movo's makers, so movo leaves it alone.");
            var release = JsonSerializer.Deserialize<Release>(says, Json.Options);
            if (release is not { Version.Length: > 0 and < 40, News: not null, Files: not null } || $"v{release.Version}" != page!.Tag_name || !release.Version.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-')) throw Odd();
            return new(release with { News = [.. release.News.Where(n => n is { Length: > 0 }).Take(6).Select(n => n.Length > 200 ? n[..200] : n)] }, release.Files.TryGetValue(System, out var mine) ? files.GetValueOrDefault(mine.Name) : null);
        }
        catch (JsonException) { throw Odd(); }
        catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException && !cancel.IsCancellationRequested) { throw new Problem("releases", "movo couldn't ask for the newest version. Look at this server's way to the internet, then check again."); }
    }

    static Problem Odd() => new("releases", "The list of versions doesn't look as it should, so movo leaves it alone.");

    static Uri? Safe(Uri from, string? to) => Uri.TryCreate(to, UriKind.Absolute, out var u) && (u.Scheme == "https" || u.IsLoopback && from.IsLoopback) ? u : null;

    async Task<byte[]> Get(Uri at, CancellationToken cancel)
    {
        using var answer = await http.CreateClient(Client).GetAsync(at, HttpCompletionOption.ResponseHeadersRead, cancel);
        return await Small(answer, cancel);
    }

    static async Task<byte[]> Small(HttpResponseMessage answer, CancellationToken cancel)
    {
        answer.EnsureSuccessStatusCode();
        await using var body = await answer.Content.ReadAsStreamAsync(cancel);
        var all = new byte[512 * 1024];
        var size = await body.ReadAtLeastAsync(all, all.Length, false, cancel).AsTask().WaitAsync(Stall, cancel);
        return size < all.Length ? all[..size] : throw Odd();
    }

    bool Signed(byte[] says, byte[] signature)
    {
        using var maker = ECDsa.Create();
        maker.ImportFromPem(key!);
        try { return maker.VerifyData(says, signature, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence); }
        catch (Exception e) when (e is CryptographicException or AsnContentException) { return false; }
    }

    /// <summary>Into the folder for versions, under its own number only once everything is there. A power cut leaves a ".part", which the next start clears away.</summary>
    public async Task Fetch(Newest newest, Home home, CancellationToken cancel)
    {
        var (file, to) = (newest.Release.Files[System], home.Place(newest.Release.Version));
        var (zip, part) = ($"{to}.zip.part", $"{to}.part");
        Directory.CreateDirectory(home.Versions);
        if ((Drives.Room(Path.GetFullPath(home.Versions))?.Free ?? long.MaxValue) < file.Size * 4 + 100_000_000) throw new Problem("space", "There isn't enough room on the disk for the new version. Make some room, then try again.");
        try
        {
            using (var answer = await http.CreateClient(Client).GetAsync(newest.Download, HttpCompletionOption.ResponseHeadersRead, cancel))
            {
                answer.EnsureSuccessStatusCode();
                await using var from = await answer.Content.ReadAsStreamAsync(cancel);
                await using var save = File.Create(zip);
                using var sum = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                var some = new byte[256 * 1024];
                for (int n; (n = await from.ReadAsync(some, cancel).AsTask().WaitAsync(Stall, cancel)) > 0;)
                {
                    if (save.Length + n > file.Size) throw Changed();
                    sum.AppendData(some, 0, n);
                    await save.WriteAsync(some.AsMemory(0, n), cancel);
                }

                if (save.Length != file.Size || !Convert.ToHexString(sum.GetHashAndReset()).Equals(file.Sha256, StringComparison.OrdinalIgnoreCase)) throw Changed();
            }

            if (Directory.Exists(part)) Directory.Delete(part, true);
            // It throws when a name in it leads out of the folder.
            await ZipFile.ExtractToDirectoryAsync(zip, part, cancel);
            if (!File.Exists(Path.Combine(part, Home.Program))) throw Odd();
            if (Directory.Exists(to)) Directory.Delete(to, true);
            Directory.Move(part, to);
        }
        catch (Exception e) when (e is HttpRequestException or HttpIOException or TimeoutException) { throw new Problem("download", "The download stopped before its end. Nothing has changed. Try again."); }
        catch (InvalidDataException) { throw Odd(); }
        catch (IOException e) { throw new Problem("download", $"The new version couldn't be saved. Nothing has changed. {(e.HResult is unchecked((int)0x80070070) or 28 ? "The disk is full." : "Look at the disk, then try again.")}"); }
        finally
        {
            File.Delete(zip);
            if (Directory.Exists(part)) Directory.Delete(part, true);
        }
    }

    static Problem Changed() => new("signature", "What arrived isn't what movo's makers signed, so movo threw it away. Nothing has changed.");
}
