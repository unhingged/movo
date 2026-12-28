using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Text.RegularExpressions;

namespace Movo.Catalogue;

public sealed record Picture(string Path, string Type, string Mark);

/// <summary>Posters, wide pictures, the lettering of a title and pictures of episodes. Each one is fetched once and then comes from the data folder.</summary>
public sealed partial class Art(IHttpClientFactory http, IConfiguration config, DataFolder data, Tmdb tmdb, Titles titles, TimeProvider clock, ILogger<Art> log)
{
    public const string Poster = "w500";
    const string Wide = "w1280", Whole = "original";
    const int MostBytes = 6_000_000;
    readonly long room = config.GetValue("Pictures:MegaBytes", 1000L) * 1_000_000;
    readonly Uri at = new(config["Outside:TmdbImages"] ?? "https://image.tmdb.org/");
    readonly string folder = data.In("art");
    readonly ConcurrentDictionary<string, Lazy<Task<bool>>> coming = new();
    readonly ConcurrentDictionary<string, DateTimeOffset> failed = new();
    readonly SemaphoreSlim few = new(8);

    [GeneratedRegex(@"^/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png)$")] private static partial Regex Name();

    /// <summary>Large is as TMDB has it, for a picture that fills a whole screen. When that is more than movo takes, it is the smaller one.</summary>
    public async Task<Picture?> Of(string titleId, bool wide, CancellationToken cancel, bool large = false)
    {
        Tmdb.Read(titleId);
        var known = (await titles.Known([titleId], cancel)).GetValueOrDefault(titleId);
        if (known is null)
        {
            await tmdb.About(titleId, cancel);
            known = (await titles.Known([titleId], cancel)).GetValueOrDefault(titleId);
        }

        return (wide && large ? await Get(known?.Backdrop, Whole, cancel) : null) ?? await Get(wide ? known?.Backdrop : known?.Poster, wide ? Wide : Poster, cancel);
    }

    public async Task<Picture?> Lettering(string titleId, string language, CancellationToken cancel)
    {
        if ((await tmdb.About(titleId, cancel)).Value.Lettering(language) is not { } found) return null;
        // TMDB also gives a drawing (SVG) as a PNG, under the same name
        var name = Path.ChangeExtension(found.FilePath, ".png");
        return (name == found.FilePath && found.Width <= 2400 ? await Get(name, Whole, cancel) : null) ?? await Get(name, "w500", cancel);
    }

    public async Task<Picture?> Of(string titleId, int season, int number, CancellationToken cancel) =>
        await Get((await tmdb.Season(titleId, season, cancel))?.Value.Episodes?.FirstOrDefault(e => e.EpisodeNumber == number)?.StillPath, "w300", cancel);

    public async Task<Picture?> Get(string? name, string size, CancellationToken cancel)
    {
        if (name is null || !Name().IsMatch(name)) return null;
        var mark = $"{size}-{name[1..]}";
        var file = Path.Combine(folder, mark);
        if (!File.Exists(file))
        {
            if (failed.TryGetValue(mark, out var until) && clock.GetUtcNow() < until) return null;
            // Ten screens asking for the same poster fetch it once, and one that goes away doesn't stop it for the others
            var there = await coming.GetOrAdd(mark, _ => new(() => Fetch($"t/p/{size}{name}", file))).Value.WaitAsync(cancel);
            coming.TryRemove(mark, out _);
            if (!there) { failed[mark] = clock.GetUtcNow().AddMinutes(2); return null; }
            failed.TryRemove(mark, out _);
        }

        return Kept(mark);
    }

    /// <summary>A picture that is here already, by its mark. Never fetches one.</summary>
    public Picture? Kept(string mark)
    {
        var file = Path.Combine(folder, mark);
        if (!File.Exists(file)) return null;
        // When it was last wanted, for Sweep. When it was fetched stays as it is
        try { if (File.GetLastAccessTimeUtc(file) < DateTime.UtcNow.AddHours(-12)) File.SetLastAccessTimeUtc(file, DateTime.UtcNow); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return new(file, file.EndsWith(".png", StringComparison.Ordinal) ? "image/png" : "image/jpeg", mark);
    }

    async Task<bool> Fetch(string from, string file)
    {
        await few.WaitAsync();
        try
        {
            using var answer = await http.CreateClient(Tmdb.Client).GetAsync(new Uri(at, from));
            if (!answer.IsSuccessStatusCode) return false;
            var bytes = await answer.Content.ReadAsByteArrayAsync();
            if (bytes.Length > MostBytes || Look(bytes) is not (var png, var wide, var high) || wide is < 1 or > 6000 || high is < 1 or > 6000 || png != file.EndsWith(".png", StringComparison.Ordinal))
            {
                log.LogWarning("A picture from TMDB wasn't a picture movo can show");
                return false;
            }

            Directory.CreateDirectory(folder);
            var part = $"{file}.{Ids.New()}.part";
            await File.WriteAllBytesAsync(part, bytes);
            File.Move(part, file, overwrite: true);
            return true;
        }
        catch (Exception e) when (e is HttpRequestException or IOException or UnauthorizedAccessException or TaskCanceledException)
        {
            log.LogWarning("A picture didn't arrive: {Error}", e.GetType().Name);
            return false;
        }
        finally { few.Release(); }
    }

    /// <summary>Whether these bytes are a JPEG or PNG, and its size. The name and the header a server sends prove nothing.</summary>
    public static (bool Png, int Wide, int High)? Look(ReadOnlySpan<byte> b)
    {
        if (b.Length > 32 && b[..8].SequenceEqual<byte>([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) && b[12..16].SequenceEqual("IHDR"u8))
            return (true, BinaryPrimitives.ReadInt32BigEndian(b[16..]), BinaryPrimitives.ReadInt32BigEndian(b[20..]));
        if (b.Length < 4 || b[0] != 0xFF || b[1] != 0xD8 || b[2] != 0xFF) return null;
        for (var i = 2; i + 9 < b.Length && b[i] == 0xFF;)
        {
            var kind = b[i + 1];
            if (kind == 0xFF) { i++; continue; }
            if (kind is >= 0xC0 and <= 0xCF and not (0xC4 or 0xC8 or 0xCC)) return (false, BinaryPrimitives.ReadUInt16BigEndian(b[(i + 7)..]), BinaryPrimitives.ReadUInt16BigEndian(b[(i + 5)..]));
            if (kind is 0xD9 or 0xDA) return null;
            i += 2 + BinaryPrimitives.ReadUInt16BigEndian(b[(i + 2)..]);
        }

        return null;
    }

    /// <summary>Takes away what is older than TMDB allows, and then what nobody looked at for the longest time, until it fits.</summary>
    public void Sweep()
    {
        try
        {
            if (!Directory.Exists(folder)) return;
            long sum = 0;
            foreach (var f in new DirectoryInfo(folder).GetFiles().OrderByDescending(f => f.LastAccessTimeUtc))
                if ((sum += f.Length) > room || f.LastWriteTimeUtc < DateTime.UtcNow - Tmdb.Oldest || f.Extension == ".part" && f.LastWriteTimeUtc < DateTime.UtcNow.AddHours(-1)) { sum -= f.Length; f.Delete(); }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning("Old pictures couldn't be removed: {Error}", e.GetType().Name); }
    }
}
