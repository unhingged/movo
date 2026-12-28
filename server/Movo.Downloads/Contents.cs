using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Downloads;

/// <summary>Looks at what a download brought. Nothing outside its own folder is ever read, whatever the names in a torrent say.</summary>
public static partial class Contents
{
    const RegexOptions Any = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;

    static readonly HashSet<string> Video = Set("mkv mp4 m4v avi ts mts m2ts mov wmv mpg mpeg webm flv ogm ogv vob");
    static readonly HashSet<string> Subtitles = Set("srt ass ssa sub idx vtt sup");
    static readonly HashSet<string> Programs = Set("exe msi bat cmd com scr lnk vbs vbe js jse wsf ps1 hta jar apk dmg pkg app deb rpm run sh reg cpl dll");
    static readonly HashSet<string> Archives = Set("rar zip 7z tar gz bz2 xz iso img nrg mdf ace cab 001");

    [GeneratedRegex(@"^(?:E|Ep|Episode)?[ ._]?(?<e>\d{1,3})(?=[ ._-]|$)", RegexOptions.IgnoreCase)] private static partial Regex StartsWithNumber();
    [GeneratedRegex(@"^r\d\d$|^z\d\d$", Any)] private static partial Regex Volume();
    [GeneratedRegex(@"^(?:extras?|featurettes?|behind the scenes|deleted scenes|interviews?|scenes|shorts|trailers?|bonus|extrák)$", Any)] private static partial Regex ExtraFolder();
    [GeneratedRegex(@"(?:^|[ ._-])(?:trailer|featurette|making[ ._]of|behind[ ._]the[ ._]scenes|deleted[ ._]scenes?|interview)(?:$|[ ._-])", Any)] private static partial Regex ExtraName();
    [GeneratedRegex(@"(?:^|[ ._-])(?:sample|proof)(?:$|[ ._-])", Any)] private static partial Regex Sample();
    [GeneratedRegex(@"(?:^|[/\\])(?:BDMV|VIDEO_TS)[/\\]", Any)] private static partial Regex Disc();
    [GeneratedRegex(@"[ ._-]?(?:cd|disc|disk)[ ._-]?(?<n>\d)$", Any)] private static partial Regex Part();
    [GeneratedRegex(@"(?:season|évad|evad|s)[ ._-]*(?<s>\d{1,2})(?!\d)|(?<!\d)(?<s>\d{1,2})\.? ?(?:évad|evad)", Any)] private static partial Regex SeasonFolder();

    static HashSet<string> Set(string words) => new(words.Split(' '), StringComparer.OrdinalIgnoreCase);

    /// <summary>
    /// The whole path of a file inside a folder, or null when the name would leave it: "../x", "/etc/x", "C:\x", or a link that points somewhere else.
    /// </summary>
    public static string? Within(string root, string inside)
    {
        var parts = inside.Split('/', '\\');
        if (parts.Any(p => p is "" or "." or ".." || p.Contains(':') && OperatingSystem.IsWindows()) || Path.IsPathRooted(inside)) return null;
        var full = Path.GetFullPath(Path.Combine([root, .. parts]));
        if (!Disk.Inside(full, root)) return null;
        for (var at = full; at is not null && at.Length > Path.TrimEndingDirectorySeparator(root).Length; at = Path.GetDirectoryName(at))
            if (new FileInfo(at) is { LinkTarget: not null }) return null;
        return full;
    }

    /// <summary>Every file in a folder that is one download, relative to it. Links are left out.</summary>
    public static IReadOnlyList<AppFile> All(string root) =>
        [.. new DirectoryInfo(root).EnumerateFiles("*", new EnumerationOptions { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint, MaxRecursionDepth = 8 }).Take(5000).Select(f => new AppFile(Path.GetRelativePath(root, f.FullName), f.Length))];

    /// <summary>What each file is for. The names decide, and then the first bytes, because a program can be called film.mkv.</summary>
    public static async Task<IReadOnlyList<Inside>> Look(string root, IReadOnlyList<AppFile> files, TitleInfo title, string release, Func<string, ReleaseFacts> read, ICatalogue catalogue, CancellationToken cancel)
    {
        var overall = read(release);
        var seen = new List<Inside>();
        foreach (var file in files)
        {
            if (Within(root, file.Path) is not { } full || !File.Exists(full)) continue;
            var (stem, folders) = (Path.GetFileNameWithoutExtension(file.Path), file.Path.Split('/', '\\')[..^1]);
            var kind = KindOf(full, file);
            if (kind is InsideKind.Video && (Sample().IsMatch(stem) || folders.Any(f => Sample().IsMatch(f)))) kind = InsideKind.Junk;
            else if (kind is InsideKind.Video && (folders.Any(ExtraFolder().IsMatch) || ExtraName().IsMatch(stem) && !Names.Fits(read(stem).Title ?? stem, title))) kind = InsideKind.Extra;

            var facts = read(stem);
            var media = kind is InsideKind.Video ? Media.Read(full) : null;
            IReadOnlyList<EpisodeRef> episodes = title.Kind is TitleKind.Series && kind is InsideKind.Video or InsideKind.Subtitles ? Episodes(facts, stem, folders, overall, title) : [];
            seen.Add(new(root, file.Path.Replace('\\', Path.DirectorySeparatorChar), new FileInfo(full).Length, kind, episodes, Merge(facts, overall, media), media?.Minutes, media?.Sound ?? []) { Cut = media?.Cut == true, Stamp = Disk.Stamp(full) });
        }

        if (title.Kind is TitleKind.Series && seen.Any(Dated)) await Date(seen, title, catalogue, cancel);

        // Next to a film, a video that is much smaller isn't a second film
        if (title.Kind is TitleKind.Movie && seen.Where(f => f.Kind is InsideKind.Video).Select(f => f.Size).DefaultIfEmpty().Max() is > 0 and var most)
            return [.. seen.Select(f => f.Kind is InsideKind.Video && f.Size < most / 5 ? f with { Kind = InsideKind.Extra } : f)];
        // The making of a series has no number of an episode
        return title.Kind is TitleKind.Series && seen.Any(f => f.Episodes.Count > 0) ? [.. seen.Select(f => f.Kind is InsideKind.Video && f.Episodes.Count == 0 ? f with { Kind = InsideKind.Extra } : f)] : seen;
    }

    static bool Dated(Inside file) => file is { Episodes.Count: 0, Facts.Aired: not null, Kind: InsideKind.Video or InsideKind.Subtitles };

    /// <summary>A daily show names the day in place of the episode, and the catalogue knows which one aired then. When it doesn't answer, movo asks somebody.</summary>
    static async Task Date(List<Inside> seen, TitleInfo title, ICatalogue catalogue, CancellationToken cancel)
    {
        try
        {
            var days = new Dictionary<DateOnly, EpisodeRef>();
            foreach (var season in title.Seasons) foreach (var e in await catalogue.Episodes(title.Id, season.Number, cancel)) if (e.Airs is { } day) days.TryAdd(day, new(e.Season, e.Number));
            for (var i = 0; i < seen.Count; i++) if (Dated(seen[i]) && days.TryGetValue(seen[i].Facts.Aired!.Value, out var episode)) seen[i] = seen[i] with { Episodes = [episode] };
        }
        catch (Exception e) when (e is Problem or HttpRequestException) { }
    }

    /// <summary>By its path inside a title's folder: a trailer, or the making of it.</summary>
    public static bool IsExtra(string root, string inside) => inside.Split('/', '\\')[..^1].Any(ExtraFolder().IsMatch) || Path.GetFileNameWithoutExtension(inside) is var stem && (stem.EndsWith("-trailer", StringComparison.OrdinalIgnoreCase) || stem.EndsWith("-featurette", StringComparison.OrdinalIgnoreCase)) && MayBeFilm(Path.Combine(root, inside));

    public static bool IsSeason(string folder) => SeasonFolder().Match(folder) is { Success: true, Index: 0 } || folder.Equals("Specials", StringComparison.OrdinalIgnoreCase);

    /// <summary>A video that isn't a sample. The name says so, and what is in the file when its ending says too little.</summary>
    public static bool MayBeFilm(string full) => Video.Contains(Path.GetExtension(full).TrimStart('.')) && !Sample().IsMatch(Path.GetFileNameWithoutExtension(full)) && MayHold(full, full);

    /// <summary>
    /// False only when it is sure that no video is in it. A file movo can't read, or one that still has holes, may hold one: what isn't a video can be deleted with its download.
    /// </summary>
    /// <param name="whole">Nothing more comes, so an empty file stays empty.</param>
    static bool MayHold(string full, string name, bool whole = false)
    {
        if (!Head.IsUnclear(name)) return true;
        try { return new FileInfo(full).Length is > 0 and var size ? Head.IsVideo(full, name, size, holes: true) is not false : !whole; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return true; }
    }

    static InsideKind KindOf(string full, AppFile file)
    {
        var path = file.Path;
        var end = Path.GetExtension(path).TrimStart('.');
        if (Disc().IsMatch(path)) return InsideKind.Archive;
        if (Programs.Contains(end)) return InsideKind.Program;
        if (Archives.Contains(end) || Volume().IsMatch(end)) return MayHold(full, path, file.Size == 0) ? InsideKind.Archive : InsideKind.Junk;
        if (Subtitles.Contains(end)) return InsideKind.Subtitles;
        if (!Video.Contains(end)) return InsideKind.Junk;

        var start = new byte[8];
        try
        {
            using var open = File.OpenHandle(full, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            RandomAccess.Read(open, start, 0);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return InsideKind.Video; }

        ReadOnlySpan<byte> s = start;
        return s.StartsWith("MZ"u8) || s.StartsWith("\u007fELF"u8) || s.StartsWith("#!"u8) || s.StartsWith((ReadOnlySpan<byte>)[0xCF, 0xFA, 0xED, 0xFE]) || s.StartsWith((ReadOnlySpan<byte>)[0xCA, 0xFE, 0xBA, 0xBE]) ? InsideKind.Program
            : s.StartsWith("Rar!"u8) || s.StartsWith("PK\u0003\u0004"u8) || s.StartsWith((ReadOnlySpan<byte>)[0x37, 0x7A, 0xBC, 0xAF]) ? InsideKind.Archive
            : MayHold(full, path, file.Size == 0) ? InsideKind.Video : InsideKind.Junk;
    }

    /// <summary>The episodes in one file. Its own name first, then the season of its folder, then the season of the release.</summary>
    static IReadOnlyList<EpisodeRef> Episodes(ReleaseFacts file, string stem, IReadOnlyList<string> folders, ReleaseFacts release, TitleInfo title)
    {
        var season = file.Seasons.Count > 0 ? file.Seasons[0] : folders.Reverse().Select(f => SeasonFolder().Match(f)).FirstOrDefault(m => m.Success) is { } m ? int.Parse(m.Groups["s"].ValueSpan) : release.Seasons.Count == 1 ? release.Seasons[0] : (int?)null;
        // "Season 1/02 - Work Drinks.mkv": the number alone, where the season is clear from around it
        if (file.Episodes.Count == 0) return file.Aired is null && season is { } around && StartsWithNumber().Match(stem) is { Success: true } first ? [new(around, int.Parse(first.Groups["e"].ValueSpan))] : [];
        if (season is { } s) return [.. file.Episodes.Select(e => new EpisodeRef(s, e))];

        // Counted through all seasons, as anime often is: episode 14 of a series with 12 in its first season is S02E02
        return [.. file.Episodes.Select(n =>
        {
            foreach (var part in title.Seasons.Where(x => x.Number > 0).OrderBy(x => x.Number))
                if (n <= part.Episodes) return new EpisodeRef(part.Number, n);
                else n -= part.Episodes;
            return null;
        }).OfType<EpisodeRef>()];
    }

    /// <summary>What the file itself says wins over its name, and its name over the name of the release.</summary>
    static ReleaseFacts Merge(ReleaseFacts file, ReleaseFacts release, MediaFacts? media) => file with
    {
        Resolution = media is { Width: > 0 } ? (media.Width >= 3000 || media.Height >= 1600 ? 2160 : media.Width >= 1800 || media.Height >= 900 ? 1080 : media.Width >= 1200 || media.Height >= 700 ? 720 : 480) : file.Resolution ?? release.Resolution,
        Source = file.Source ?? release.Source, Codec = file.Codec ?? release.Codec, Audio = file.Audio ?? release.Audio, Group = file.Group ?? release.Group,
        Hdr = file.Hdr || release.Hdr, DolbyVision = file.DolbyVision || release.DolbyVision, Proper = file.Proper || release.Proper,
        Languages = media is { Sound.Count: > 0 } ? media.Sound : file.Languages.Count > 0 ? file.Languages : release.Languages,
    };

    /// <summary>The number of a film that was cut in two for old discs: "film.cd1.avi".</summary>
    public static int? PartOf(Inside file) => Part().Match(Path.GetFileNameWithoutExtension(file.Path)) is { Success: true } m ? int.Parse(m.Groups["n"].ValueSpan) : null;

    /// <summary>Whether all the films inside are parts of one.</summary>
    public static bool AreParts(IReadOnlyList<Inside> films) => films.Count > 1 && films.Select(PartOf).ToArray() is var n && n.All(x => x is not null) && n.Distinct().Count() == n.Length;
}
