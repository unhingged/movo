using System.Security.Cryptography;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>What a power cut would interrupt. A test ends movo at one of these places.</summary>
public sealed class Between
{
    public Action<string>? Cut { get; set; }
    public void Here(string step) => Cut?.Invoke(step);
}

/// <summary>
/// Subtitles in movo's own folder, each under the hash of what is in it: what was downloaded and still waits, and what was replaced or taken away. After 30 days they go.
/// </summary>
sealed class Store(DataFolder data, TimeProvider clock)
{
    public static readonly TimeSpan Keeps = TimeSpan.FromDays(30);
    string Folder => data.In("subtitles");
    string At(string hash) => hash.Length == 64 && hash.All(char.IsAsciiHexDigitLower) ? Path.Combine(Folder, hash) : throw new ArgumentException("This is no hash.");

    public static string Hash(byte[] words) => Convert.ToHexStringLower(SHA256.HashData(words));

    public string Put(byte[] words)
    {
        var hash = Hash(words);
        var at = At(hash);
        if (!Has(hash))
        {
            Directory.CreateDirectory(Folder);
            var part = $"{at}.{Ids.New()}.part";
            using (var file = new FileStream(part, FileMode.CreateNew, FileAccess.Write))
            {
                file.Write(words);
                file.Flush(true);
            }

            File.Move(part, at, overwrite: true);
        }

        File.SetLastWriteTimeUtc(at, clock.GetUtcNow().UtcDateTime);
        return hash;
    }

    public bool Has(string hash) => File.Exists(At(hash));

    /// <summary>Null when it isn't there any more, or isn't what it was.</summary>
    public byte[]? Read(string hash)
    {
        try { return File.ReadAllBytes(At(hash)) is var words && Hash(words) == hash ? words : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    public void Sweep(IReadOnlySet<string> needed)
    {
        if (!Directory.Exists(Folder)) return;
        var old = (clock.GetUtcNow() - Keeps).UtcDateTime;
        foreach (var file in new DirectoryInfo(Folder).EnumerateFiles())
            if (file.LastWriteTimeUtc < old && !needed.Contains(file.Name))
                try { file.Delete(); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}

/// <summary>What lies next to a film, and how movo's own files are called. Every name is made from the film's own path and a code movo knows, never from anything that came from outside.</summary>
static class Shelf
{
    static readonly HashSet<string> Endings = new(StringComparer.OrdinalIgnoreCase) { ".srt", ".ass", ".ssa", ".vtt", ".sub", ".sup" };
    /// <summary>What movo can read the words of.</summary>
    public static bool Readable(string name) => Path.GetExtension(name).ToLowerInvariant() is ".srt" or ".ass" or ".ssa" or ".vtt";

    public static readonly StringComparer Same = OperatingSystem.IsLinux() ? StringComparer.Ordinal : StringComparer.OrdinalIgnoreCase;

    public static string? Stamp(string path)
    {
        var file = new FileInfo(path);
        return file.Exists ? $"{file.Length}-{new DateTimeOffset(file.LastWriteTimeUtc, TimeSpan.Zero).ToUnixTimeMilliseconds()}" : null;
    }

    /// <summary>The names of a folder, read once for all episodes in it. Null when it can't be read.</summary>
    public static IReadOnlyList<string>? Names(string folder)
    {
        try { return [.. Directory.EnumerateFiles(folder).Select(f => Path.GetFileName(f)!).Where(n => Endings.Contains(Path.GetExtension(n)))]; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>Dune.hu.srt belongs to Dune.mkv, and Dune.Part.Two.srt doesn't.</summary>
    public static IReadOnlyList<Beside> Of(string video, IReadOnlyList<string> names)
    {
        var (folder, stem) = (Path.GetDirectoryName(video)!, Path.GetFileNameWithoutExtension(video));
        var found = new List<Beside>();
        foreach (var name in names.Order(StringComparer.Ordinal))
        {
            var bare = Path.GetFileNameWithoutExtension(name);
            if (!bare.StartsWith(stem, StringComparison.Ordinal) || Stamp(Path.Combine(folder, name)) is not { } stamp) continue;
            var words = bare[stem.Length..].Split('.', '_').Select(w => w.Trim('-')).Where(w => w.Length > 0).ToArray();
            var (language, foreign, sounds, fits) = ((Tongue?)null, false, false, bare.Length == stem.Length || bare[stem.Length] is '.' or '_' or '-');
            foreach (var word in words)
                if (word.ToLowerInvariant() is "forced" or "foreign") foreign = true;
                else if (word.ToLowerInvariant() is "sdh" or "cc" || word.Equals("hi", StringComparison.OrdinalIgnoreCase) && language is not null) sounds = true;
                else if (word.Equals("default", StringComparison.OrdinalIgnoreCase) || word.Length < 3 && word.All(char.IsAsciiDigit)) { }
                else if (Tongues.Of(word) is { } t) language ??= t;
                else fits = false;
            if (fits) found.Add(new(name, language?.Code, foreign, sounds, stamp));
        }

        return found;
    }

    /// <summary>Dune (2021).hu.srt, the way Jellyfin reads it. The second name is for when somebody else's file has the first: with "default" Jellyfin takes this one.</summary>
    public static IEnumerable<string> Paths(string video, string language, Kind kind, bool sounds)
    {
        var start = Path.Combine(Path.GetDirectoryName(video)!, Path.GetFileNameWithoutExtension(video));
        var end = kind is Kind.Foreign ? ".forced.srt" : sounds ? ".sdh.srt" : ".srt";
        yield return $"{start}.{Tongues.Need(language).Code}{end}";
        yield return $"{start}.{Tongues.Need(language).Code}.default{end}";
    }

    public static string Part(string path, string id) => Path.Combine(Path.GetDirectoryName(path)!, $".movo-subtitles-{id}.part");

    /// <summary>What is in a file of a library folder, or null when it isn't there or is no subtitle file at all.</summary>
    public static byte[]? Read(string path)
    {
        try { return new FileInfo(path) is { Exists: true, Length: <= Text.Largest } ? File.ReadAllBytes(path) : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    public static string? HashOf(string path) => Read(path) is { } words ? Store.Hash(words) : null;

    /// <summary>
    /// Whole or not at all: first into a file with a name of its own, on the disk for sure, and then it takes the name. Free says that nothing may be there; then a file that appeared
    /// meanwhile stays, and this throws.
    /// </summary>
    public static void Write(string path, string id, byte[] words, bool free, Between between)
    {
        var part = Part(path, id);
        File.Delete(part);
        try
        {
            using (var file = new FileStream(part, FileMode.CreateNew, FileAccess.Write))
            {
                file.Write(words.AsSpan(0, words.Length / 2));
                between.Here("half written");
                file.Write(words.AsSpan(words.Length / 2));
                file.Flush(true);
            }

            between.Here("written");
            if (free && Path.Exists(path)) throw new IOException("There is a file by now.");
            File.Move(part, path, overwrite: !free);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            try { File.Delete(part); } catch (Exception x) when (x is IOException or UnauthorizedAccessException) { }
            throw;
        }
    }

    /// <summary>Whether a new file can be made here. Rights say too little: a disk can be there only for reading.</summary>
    public static bool CanWrite(string folder)
    {
        try
        {
            using var probe = new FileStream(Path.Combine(folder, $".movo-subtitles-{Ids.New()}.part"), new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write, Options = FileOptions.DeleteOnClose });
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
    }

    /// <summary>
    /// The fingerprint OpenSubtitles knows files by: the size, and the first and the last 64 KB added up as numbers of eight bytes. Null for a file that is too small for it.
    /// </summary>
    public static string? Fingerprint(string path)
    {
        const int part = 65536;
        try
        {
            using var file = File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            var size = RandomAccess.GetLength(file);
            if (size < 2 * part) return null;
            var (sum, bytes) = ((ulong)size, new byte[part]);
            foreach (var at in new[] { 0, size - part })
            {
                for (var read = 0; read < part;)
                    if (RandomAccess.Read(file, bytes.AsSpan(read), at + read) is > 0 and var n) read += n;
                    else return null;
                for (var i = 0; i < part; i += 8) sum = unchecked(sum + System.Buffers.Binary.BinaryPrimitives.ReadUInt64LittleEndian(bytes.AsSpan(i)));
            }

            return sum.ToString("x16", System.Globalization.CultureInfo.InvariantCulture);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }
}
