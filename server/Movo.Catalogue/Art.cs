using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Text.RegularExpressions;

namespace Movo.Catalogue;

/// <summary>The lettering of a title: what TMDB calls it, and how large movo takes it.</summary>
public sealed record Sign(string Name, string Size);

/// <summary>Soon: a better one is on its way, so a browser asks again the next time.</summary>
public sealed record Picture(string Path, string Type, string Mark, bool Soon = false);

/// <summary>Posters, wide pictures, the lettering of a title, pictures of episodes and of people. Each one is fetched once and then comes from the data folder, after a while in a smaller file: see <see cref="Smaller"/>.</summary>
public sealed partial class Art(IHttpClientFactory http, IConfiguration config, DataFolder data, Tmdb tmdb, Titles titles, TimeProvider clock, ILogger<Art> log)
{
    public const string Poster = "w500", Still = "w300-", Avif = ".avif", Webp = ".webp";
    const string Wide = "w1280", Whole = "original", Narrow = "w500", Passing = "passing";
    const int MostBytes = 6_000_000;
    /// <summary>Off, only TMDB's own files are shown, and the smaller ones go with the next <see cref="Sweep"/>.</summary>
    public bool MakesSmaller { get; } = config.SmallerPictures();
    readonly long room = config.GetValue("Pictures:MegaBytes", 1000L) * 1_000_000;
    readonly Uri at = new(config["Outside:TmdbImages"] ?? "https://image.tmdb.org/");
    readonly string folder = data.In("art");
    readonly ConcurrentDictionary<string, Lazy<Task<bool>>> coming = new();
    readonly ConcurrentDictionary<string, DateTimeOffset> failed = new();
    readonly SemaphoreSlim few = new(8);

    [GeneratedRegex(@"^/[A-Za-z0-9_-]{1,80}\.(jpg|jpeg|png)$")] private static partial Regex Name();

    /// <summary>Large is as TMDB has it, for a picture that fills a whole screen. When that is more than movo takes, it is the smaller one.</summary>
    public async Task<Picture?> Of(string titleId, bool wide, Opens opens, CancellationToken cancel, bool large = false)
    {
        Tmdb.Read(titleId);
        var known = (await titles.Known([titleId], cancel)).GetValueOrDefault(titleId);
        if (known is null)
        {
            await tmdb.About(titleId, cancel);
            known = (await titles.Known([titleId], cancel)).GetValueOrDefault(titleId);
        }

        return (wide && large ? await Get(known?.Backdrop, Whole, opens, cancel) : null) ?? await Get(wide ? known?.Backdrop : known?.Poster, wide ? Wide : Poster, opens, cancel);
    }

    /// <summary>One of the other wide pictures of a title, counted from 1.</summary>
    public async Task<Picture?> Scene(string titleId, int number, Opens opens, CancellationToken cancel) =>
        await Get((await tmdb.About(titleId, cancel)).Value.Scenes?.ElementAtOrDefault(number - 1), Wide, opens, cancel);

    public async Task<Picture?> Lettering(string titleId, string language, Opens opens, CancellationToken cancel)
    {
        return await Sign(titleId, language, cancel) is { } sign ? await Lettering(sign, opens, cancel) : null;
    }

    public async Task<Picture?> Lettering(Sign sign, Opens opens, CancellationToken cancel) =>
        await Get(sign.Name, sign.Size, opens, cancel) ?? (sign.Size == Whole ? await Get(sign.Name, Narrow, opens, cancel) : null);

    public async Task<Sign?> Sign(string titleId, string language, CancellationToken cancel) => Sign((await tmdb.About(titleId, cancel)).Value, language);

    internal static Sign? Sign(Full title, string language)
    {
        if (title.Lettering(language) is not { FilePath: { } path } found) return null;
        // TMDB also gives a drawing (SVG) as a PNG, under the same name
        var name = Path.ChangeExtension(path, ".png");
        return Name().IsMatch(name) ? new(name, name == path && found.Width <= 2400 ? Whole : Narrow) : null;
    }

    /// <summary>What movo has made of a picture and laid beside it, or null. It was wanted now, for <see cref="Sweep"/>.</summary>
    internal string? Beside(string name) => Here(name[1..], "")?.Path;

    /// <summary>All pictures beside which lies something with this ending. One look at the folder, for whoever would otherwise ask the disk for every title of a page.</summary>
    internal IReadOnlyList<string> Having(string ending)
    {
        try { return Directory.Exists(folder) ? [.. Directory.EnumerateFiles(folder, "*" + ending).Select(f => "/" + Path.GetFileName(f)[..^ending.Length])] : []; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return []; }
    }

    /// <summary>Lays something there, as old as the picture it was made of.</summary>
    internal async Task Lay(string name, byte[] bytes, DateTime came, CancellationToken cancel)
    {
        var file = Path.Combine(folder, name[1..]);
        var part = $"{file}.{Ids.New()}.part";
        await File.WriteAllBytesAsync(part, bytes, cancel);
        File.SetLastWriteTimeUtc(part, came);
        File.Move(part, file, overwrite: true);
    }

    /// <summary>The picture of an episode: the sharp one when it is here, for whoever can open it, and otherwise the small one TMDB has.</summary>
    public async Task<Picture?> Of(string titleId, int season, int number, Opens opens, CancellationToken cancel) => await Get(await Named(titleId, season, number, cancel), "w300", opens, cancel);

    /// <summary>What TMDB calls the picture of an episode.</summary>
    public async Task<string?> Named(string titleId, int season, int number, CancellationToken cancel) =>
        (await tmdb.Season(titleId, season, cancel))?.Value.Episodes?.FirstOrDefault(e => e.EpisodeNumber == number)?.StillPath is { } name && Name().IsMatch(name) ? name : null;

    /// <summary>The sharp picture of an episode, if it is here. It lies beside the small one and under its name, as every picture movo has made.</summary>
    public Picture? Sharp(string name) => Here(Still + name[1..] + Avif, "image/avif");

    /// <summary>TMDB's large one was looked at once, and nothing better came of it.</summary>
    public bool Stays(string name) => File.Exists(Path.Combine(folder, Still + name[1..] + Smaller.Same));

    /// <summary>Fetches the large picture of an episode, makes it so wide and throws the large one away. When a film begins meanwhile, the large one waits for the next try.</summary>
    public async Task<Pressed> Sharpen(string name, int wide, IPress press, CancellationToken cancel)
    {
        var (from, to) = (Path.Combine(folder, Passing, name[1..]), Path.Combine(folder, Still + name[1..]));
        try
        {
            if (!File.Exists(from) && !await Fetch($"t/p/{Whole}{name}", from)) return Pressed.Broken;
            var bytes = await File.ReadAllBytesAsync(from, cancel);
            var went = Smaller.Colours(bytes) is (true, false) && Look(bytes) is var (_, w, h) ? await press.Press(from, to + Avif, w, h, wide, cancel) : Pressed.Same;
            if (went is Pressed.Same) await File.WriteAllBytesAsync(to + Smaller.Same, [], cancel);
            if (went is not Pressed.Later) File.Delete(from);
            return went;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return Pressed.Broken; }
    }

    /// <summary>Takes away the large ones that nobody waits for any more.</summary>
    public void Forget()
    {
        try { if (Directory.Exists(Path.Combine(folder, Passing))) Directory.Delete(Path.Combine(folder, Passing), true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>Somebody's picture, 632 high, or 185 wide for a small round face. TMDB has no other size between a stamp and a whole screen. Only of people movo has heard of: a number somebody thought up never makes it ask.</summary>
    public async Task<Picture?> Of(int personId, bool small, Opens opens, CancellationToken cancel) => await Get((await tmdb.Faces([personId], cancel)).GetValueOrDefault(personId), small ? "w185" : "h632", opens, cancel);

    public async Task<Picture?> Get(string? name, string size, Opens opens, CancellationToken cancel)
    {
        if (name is null || !Name().IsMatch(name)) return null;
        var mark = $"{size}-{name[1..]}";
        if (Kept(mark, opens) is null)
        {
            var file = Path.Combine(folder, mark);
            if (failed.TryGetValue(mark, out var until) && clock.GetUtcNow() < until) return null;
            // Ten screens asking for the same poster fetch it once, and one that goes away doesn't stop it for the others
            var there = await coming.GetOrAdd(mark, _ => new(() => Fetch($"t/p/{size}{name}", file))).Value.WaitAsync(cancel);
            coming.TryRemove(mark, out _);
            if (!there) { failed[mark] = clock.GetUtcNow().AddMinutes(2); return null; }
            failed.TryRemove(mark, out _);
        }

        return Kept(mark, opens);
    }

    /// <summary>A picture that is here already, by its mark: the smaller one for whoever can open it. Never fetches one.</summary>
    public Picture? Kept(string mark, Opens opens) =>
        (MakesSmaller && opens.Avif ? Here(mark + Avif, "image/avif") : null) ?? (MakesSmaller && opens.Webp ? Here(mark + Webp, "image/webp") : null) ?? Here(mark, mark.EndsWith(".png", StringComparison.Ordinal) ? "image/png" : "image/jpeg");

    Picture? Here(string mark, string type)
    {
        var file = Path.Combine(folder, mark);
        if (!File.Exists(file)) return null;
        // When it was last wanted, for Sweep. When it was fetched stays as it is
        try { if (File.GetLastAccessTimeUtc(file) < DateTime.UtcNow.AddHours(-12)) File.SetLastAccessTimeUtc(file, DateTime.UtcNow); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        return new(file, type, mark);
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

            Directory.CreateDirectory(Path.GetDirectoryName(file)!);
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
                if ((sum += f.Length) > room || f.LastWriteTimeUtc < DateTime.UtcNow - Tmdb.Oldest || f.Extension == ".part" && f.LastWriteTimeUtc < DateTime.UtcNow.AddHours(-1) || !MakesSmaller && f.Extension is Avif or Webp) { sum -= f.Length; f.Delete(); }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning("Old pictures couldn't be removed: {Error}", e.GetType().Name); }
    }
}
