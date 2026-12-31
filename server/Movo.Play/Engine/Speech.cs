using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using static Movo.Play.Ebml;

namespace Movo.Play;

sealed record Line(double From, double To, string Text);

/// <summary>Subtitles as WebVTT, from inside a film and from the files beside it. Times count from the beginning of the film.</summary>
static partial class Speech
{
    const int Largest = 8 << 20, Most = 30_000;

    // ---------- Beside the film ----------

    /// <summary>
    /// Film.hu.srt, Film.en.forced.srt, Film.srt: whatever lies in the same folder and begins with the name of the film. When it is the only film there, the others belong to it too,
    /// whatever they are called.
    /// </summary>
    public static IReadOnlyList<Words> Beside(string film)
    {
        var (folder, name) = (Path.GetDirectoryName(film), Path.GetFileNameWithoutExtension(film));
        if (folder is null || name.Length == 0) return [];
        List<Words> all = [];
        try
        {
            var files = new DirectoryInfo(folder).EnumerateFiles().ToList();
            var size = files.Find(f => f.Name == Path.GetFileName(film))?.Length ?? 0;
            var only = !files.Any(f => Head.Endings.Contains(f.Extension) && f.Name != Path.GetFileName(film) && !(Extra().IsMatch(f.Name) && f.Length < size / 2));
            foreach (var file in files)
            {
                var kind = file.Extension.ToLowerInvariant();
                if (kind is not (".srt" or ".vtt" or ".ass" or ".ssa") || file.Length is 0 or > Largest) continue;
                var bare = file.Name[..^kind.Length];
                var its = bare.StartsWith(name, StringComparison.OrdinalIgnoreCase) && (bare.Length == name.Length || bare[name.Length] == '.');
                if (!its && (!only || Extra().IsMatch(bare) && !Extra().IsMatch(name) || Which(bare) is { } n && n != Which(name))) continue;
                var (language, forced, sounds, title) = its ? Said(bare[name.Length..]) : Ending(bare, name);
                all.Add(new("by-" + Ids.Hash(file.Name)[..10], -1, file.FullName, kind[1..], language, title, forced, sounds, false, 0, 0, file.LastWriteTimeUtc.Ticks));
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }

        return [.. all.OrderBy(w => w.Path, StringComparer.Ordinal).Take(100)];
    }

    [GeneratedRegex("(?<![a-z])(sample|trailer|teaser|featurette|interview|extra|bonus|deleted|behind.the.scene)s?(?![a-z])", RegexOptions.IgnoreCase)]
    private static partial Regex Extra();

    [GeneratedRegex(@"(?<![a-z\d])s?(\d{1,2})[ ._-]?[ex](\d{1,3})(?!\d)", RegexOptions.IgnoreCase)]
    private static partial Regex Episode();

    /// <summary>S01E02 and 1x02 are the same. In a season with one episode so far, the subtitles of the others may lie there already.</summary>
    static (int Season, int Episode)? Which(string name) => Episode().Match(name) is { Success: true } m ? (int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture), int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture)) : null;

    static bool Mark(string word, ref bool forced, ref bool sounds)
    {
        if (word.Equals("forced", StringComparison.OrdinalIgnoreCase)) return forced = true;
        return word.ToLowerInvariant() is "sdh" or "cc" or "hi" && (sounds = true);
    }

    /// <summary>What stands behind the name of the film. A word that means nothing here is what somebody called these subtitles.</summary>
    static (string? Language, bool Forced, bool Sounds, string? Title) Said(string rest)
    {
        var (language, forced, sounds, title) = ((string?)null, false, false, new List<string>());
        foreach (var word in rest.Split('.', StringSplitOptions.RemoveEmptyEntries))
            if (Mark(word, ref forced, ref sounds) || word is "default") continue;
            else if (language is null && Tongue.Written(word) is { } tongue) language = tongue;
            else title.Add(word);
        return (language, forced, sounds, title.Count > 0 ? string.Join(' ', title) : null);
    }

    /// <summary>Of another name only the end counts, up to the first word that isn't one of these: "2_English" and "Fire.2023.hu", but not the It of "It".</summary>
    static (string? Language, bool Forced, bool Sounds, string? Title) Ending(string bare, string film)
    {
        var (language, forced, sounds) = ((string?)null, false, false);
        var words = bare.Split(['.', '_', ' ', '-', '[', ']', '(', ')'], StringSplitOptions.RemoveEmptyEntries);
        for (var i = words.Length - 1; i >= 0; i--)
        {
            if (Mark(words[i], ref forced, ref sounds)) continue;
            var begins = i == 0 && film.StartsWith(words[0], StringComparison.OrdinalIgnoreCase) && (film.Length == words[0].Length || !char.IsLetterOrDigit(film[words[0].Length]));
            if (language is null && !begins && Tongue.Written(words[i]) is { } tongue) language = tongue;
            else break;
        }

        return (language, forced, sounds, null);
    }

    public static async Task<IReadOnlyList<Line>> Read(Words w, CancellationToken cancel)
    {
        if (new FileInfo(w.Path!) is not { Exists: true, Length: <= Largest }) return [];
        var text = Decoded(await File.ReadAllBytesAsync(w.Path!, cancel), w.Language);
        return w.Codec is "ass" or "ssa" ? Styled(text) : Blocks(text);
    }

    /// <summary>Nearly all are UTF-8. An old one is in the letters of its language.</summary>
    static string Decoded(byte[] raw, string? language)
    {
        if (raw is [0xEF, 0xBB, 0xBF, ..]) return Encoding.UTF8.GetString(raw, 3, raw.Length - 3);
        if (raw is [0xFF, 0xFE, ..]) return Encoding.Unicode.GetString(raw, 2, raw.Length - 2);
        if (raw is [0xFE, 0xFF, ..]) return Encoding.BigEndianUnicode.GetString(raw, 2, raw.Length - 2);
        try { return new UTF8Encoding(false, true).GetString(raw); }
        catch (DecoderFallbackException) { }

        return CodePagesEncodingProvider.Instance.GetEncoding(language switch
        {
            "Hungarian" or "Polish" or "Czech" or "Slovak" or "Romanian" or "Croatian" or "Slovenian" or "Bosnian" or "Albanian" => 1250,
            "Russian" or "Ukrainian" or "Bulgarian" or "Serbian" or "Macedonian" or "Belarusian" => 1251,
            "Greek" => 1253, "Turkish" => 1254, "Hebrew" => 1255, "Arabic" or "Persian" => 1256, "Estonian" or "Latvian" or "Lithuanian" => 1257, "Vietnamese" => 1258, _ => 1252,
        })!.GetString(raw);
    }

    /// <summary>SubRip and WebVTT are nearly the same: a line with two times, then the words up to an empty line.</summary>
    internal static List<Line> Blocks(string text)
    {
        List<Line> all = [];
        var lines = text.ReplaceLineEndings("\n").Split('\n');
        for (var i = 0; i < lines.Length && all.Count < Most; i++)
        {
            if (Times().Match(lines[i]) is not { Success: true } m) continue;
            var (from, to, words) = (Time(m, 1), Time(m, 5), new StringBuilder());
            while (++i < lines.Length && lines[i].Trim().Length > 0) words.Append(words.Length > 0 ? "\n" : "").Append(lines[i].Trim());
            if (to > from && Clean(words.ToString()) is { Length: > 0 } says) all.Add(new(from, to, says));
        }

        return all;

        static double Time(Match m, int at) => (m.Groups[at].Success ? int.Parse(m.Groups[at].ValueSpan, CultureInfo.InvariantCulture) * 3600 : 0) + int.Parse(m.Groups[at + 1].ValueSpan, CultureInfo.InvariantCulture) * 60
            + int.Parse(m.Groups[at + 2].ValueSpan, CultureInfo.InvariantCulture) + int.Parse(m.Groups[at + 3].Value.PadRight(3, '0'), CultureInfo.InvariantCulture) / 1000d;
    }

    static List<Line> Styled(string text)
    {
        List<Line> all = [];
        foreach (var line in text.ReplaceLineEndings("\n").Split('\n'))
            if (all.Count < Most && line.StartsWith("Dialogue:", StringComparison.Ordinal) && line[9..].Split(',', 10) is { Length: 10 } p && Moment(p[1]) is { } from && Moment(p[2]) is { } to && to > from && Clean(p[9]) is { Length: > 0 } says)
                all.Add(new(from, to, says));
        return [.. all.OrderBy(l => l.From)];

        static double? Moment(string s) => TimeSpan.TryParse(s.Trim(), CultureInfo.InvariantCulture, out var t) ? t.TotalSeconds : null;
    }

    /// <summary>Only the words, and which of them are slanted, bold or underlined. Nothing else that stands in a file gets to a page.</summary>
    internal static string Clean(string text)
    {
        text = Drawing().IsMatch(text) ? "" : Slanted().Replace(text, m => m.Groups[1].Value is "0" ? "</i>" : "<i>");
        text = Marks().Replace(text, "").Replace("\\N", "\n", StringComparison.Ordinal).Replace("\\n", "\n", StringComparison.Ordinal).Replace("\\h", " ", StringComparison.Ordinal);
        var (safe, open) = (new StringBuilder(), new Stack<string>());
        var at = 0;
        foreach (Match m in Tags().Matches(text))
        {
            safe.Append(Plain(text[at..m.Index]));
            at = m.Index + m.Length;
            var tag = m.Groups[2].Value.ToLowerInvariant();
            if (tag is not ("i" or "b" or "u")) continue;
            if (m.Groups[1].Length == 0) { open.Push(tag); safe.Append('<').Append(tag).Append('>'); }
            else if (open.TryPeek(out var last) && last == tag) { open.Pop(); safe.Append("</").Append(tag).Append('>'); }
        }

        safe.Append(Plain(text[at..]));
        while (open.TryPop(out var tag)) safe.Append("</").Append(tag).Append('>');
        return string.Join('\n', safe.ToString().Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0));

        static string Plain(string s) => s.Replace("&nbsp;", " ", StringComparison.Ordinal).Replace("&amp;", "&", StringComparison.Ordinal).Replace("&lt;", "<", StringComparison.Ordinal).Replace("&gt;", ">", StringComparison.Ordinal)
            .Replace("&", "&amp;", StringComparison.Ordinal).Replace("<", "&lt;", StringComparison.Ordinal).Replace(">", "&gt;", StringComparison.Ordinal);
    }

    [GeneratedRegex(@"(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})\s*-->\s*(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{1,3})")] private static partial Regex Times();
    [GeneratedRegex(@"\{[^}]*\\p[1-9]")] private static partial Regex Drawing();
    [GeneratedRegex(@"\{[^}]*?\\i([01])[^}]*\}")] private static partial Regex Slanted();
    [GeneratedRegex(@"\{[^}]*\}")] private static partial Regex Marks();
    [GeneratedRegex(@"<(/?)([a-zA-Z]+)[^<>]*>")] private static partial Regex Tags();

    // ---------- Inside the film ----------

    /// <summary>
    /// Everything that is said, from the list a Matroska file has of it. That takes a moment and reads a few kilobytes, where going through a large film would take minutes. Null when the file
    /// has no such list. The lines lie all over the film, so before each one it asks whether the disk is needed for something else.
    /// </summary>
    public static async Task<IReadOnlyList<Line>?> Listed(string path, Facts f, Words w, Func<Task> rest)
    {
        if (f.Form is not "matroska" || w.Codec is not ("subrip" or "ass" or "ssa" or "webvtt" or "text")) return null;
        try
        {
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 4096);
            if (Element(file) is not { } head) return null;
            file.Position = head.End;
            if (Element(file) is not { Id: 0x18538067 } segment) return null;
            var (scale, cues, tracks, end) = (1_000_000d, -1L, new List<ReadOnlyMemory<byte>>(), segment.End < 0 ? file.Length : Math.Min(segment.End, file.Length));
            while (file.Position < end && Element(file) is { } e && e.Id != 0x1F43B675 && e.End >= 0 && e.End <= file.Length)
            {
                if (e.Id == 0x1C53BB6B) { cues = e.At; break; }
                if (e.Id is 0x114D9B74 or 0x1549A966 or 0x1654AE6B && e.End - e.Start < 32 << 20)
                    foreach (var (what, part) in Inside(Body(file, e)))
                        if (e.Id == 0x1549A966 && what == 0x2AD7B1) scale = Number(part.Span);
                        else if (e.Id == 0x1654AE6B && what == 0xAE) tracks.Add(part);
                        else if (e.Id == 0x114D9B74 && what == 0x4DBB && Inside(part).ToDictionary(x => x.Id, x => Number(x.Body.Span)) is var seek && seek.GetValueOrDefault(0x53ABu) == 0x1C53BB6B && seek.TryGetValue(0x53AC, out var at)) cues = segment.Start + at;
                file.Position = e.End;
            }

            if (cues < 0 || w.Index >= tracks.Count) return null;
            var track = Inside(tracks[w.Index]).GroupBy(p => p.Id).ToDictionary(g => g.Key, g => g.First().Body);
            if (!track.TryGetValue(0xD7, out var numbered) || !track.TryGetValue(0x83, out var kind) || Number(kind.Span) != 17 || Packing(track) is not { } packed) return null;
            var number = Number(numbered.Span);
            file.Position = cues;
            if (Element(file) is not { Id: 0x1C53BB6B } index || index.End < 0 || index.End > file.Length || index.End - index.Start > 96 << 20) return null;

            List<(double At, double? Lasts, long Cluster, long Inside)> places = [];
            foreach (var (id, point) in Inside(Body(file, index)))
            {
                if (id != 0xBB) continue;
                var parts = Inside(point).ToList();
                var time = parts.Where(p => p.Id == 0xB3).Select(p => Number(p.Body.Span)).FirstOrDefault() * scale / 1e9;
                foreach (var (_, place) in parts.Where(p => p.Id == 0xB7))
                {
                    var says = Inside(place).GroupBy(p => p.Id).ToDictionary(g => g.Key, g => Number(g.First().Body.Span));
                    if (says.GetValueOrDefault(0xF7u) == number && says.TryGetValue(0xF1, out var cluster) && says.TryGetValue(0xF0, out var inside))
                        places.Add((time, says.TryGetValue(0xB2, out var lasts) ? lasts * scale / 1e9 : null, segment.Start + cluster, inside));
                }
            }

            if (places.Count is 0 or > Most) return null;
            List<Line> all = [];
            // What stands before the inside of a cluster is as long in nearly all of them, so only one that is different has to be looked at first
            var before = 12L;
            foreach (var p in places.OrderBy(p => p.At))
            {
                await rest();
                if (Block(p.Cluster + before + p.Inside) is not var (body, said))
                {
                    file.Position = p.Cluster;
                    if (Element(file) is not { Id: 0x1F43B675 } cluster) return null;
                    before = cluster.Start - cluster.At;
                    if (Block(cluster.Start + p.Inside) is not var (again, saidAgain)) return null;
                    (body, said) = (again, saidAgain);
                }

                var lasts = said * scale / 1e9 ?? p.Lasts;
                // The number of the track, two bytes of time, one of marks, and then the words
                var taken = Counted(body);
                if (body.Length < taken + 3 || (body.Span[taken + 2] & 0x06) != 0) continue;
                var text = Unpacked(body[(taken + 3)..], packed);
                if (w.Codec is "ass" or "ssa") text = text.Split(',', 9) is { Length: 9 } fields ? fields[8] : "";
                if (Clean(text) is { Length: > 0 } words) all.Add(new(p.At - f.Start, p.At - f.Start + (lasts is > 0 ? lasts.Value : 4), words));
            }

            return all;

            static int Counted(ReadOnlyMemory<byte> body) => body.Length > 0 && body.Span[0] != 0 ? byte.LeadingZeroCount(body.Span[0]) + 1 : 9;

            // A block of this track, and how long its line lasts. Null when there is none at this place
            (ReadOnlyMemory<byte> Body, long? Lasts)? Block(long at)
            {
                file.Position = at;
                if (Element(file) is not { Id: 0xA0 or 0xA3 } block || block.End < 0 || block.End - block.Start > 1 << 20 || block.End > file.Length) return null;
                ReadOnlyMemory<byte> body = Body(file, block);
                var inner = block.Id == 0xA0 ? Inside(body).ToList() : [];
                if (block.Id == 0xA0) body = inner.FirstOrDefault(x => x.Id == 0xA1).Body;
                return Counted(body) is var n && n <= body.Length && (Number(body.Span[..n]) ^ 1L << 7 * n) == number ? (body, inner.Where(x => x.Id == 0x9B).Select(x => (long?)Number(x.Body.Span)).FirstOrDefault()) : null;
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or OverflowException or InvalidDataException or IndexOutOfRangeException) { return null; }
    }

    /// <summary>How the words of a track are packed. Null when movo doesn't know the way. Same is what every line begins with, left out to save room.</summary>
    static (bool Zip, byte[] Same)? Packing(Dictionary<uint, ReadOnlyMemory<byte>> track)
    {
        if (!track.TryGetValue(0x6D80, out var ways)) return (false, []);
        var all = Inside(ways).Where(p => p.Id == 0x6240).ToList();
        if (all.Count != 1 || Inside(all[0].Body).FirstOrDefault(p => p.Id == 0x5034) is not { Id: 0x5034 } one) return null;
        var says = Inside(one.Body).ToDictionary(p => p.Id, p => p.Body);
        return (says.TryGetValue(0x4254, out var how) ? Number(how.Span) : 0) switch { 0 => (true, []), 3 => (false, says.TryGetValue(0x4255, out var same) ? same.ToArray() : []), _ => null };
    }

    static string Unpacked(ReadOnlyMemory<byte> words, (bool Zip, byte[] Same) packed)
    {
        if (!packed.Zip) return Encoding.UTF8.GetString([.. packed.Same, .. words.Span]);
        using var from = new ZLibStream(new MemoryStream(words.ToArray()), CompressionMode.Decompress);
        var open = new byte[1 << 16];
        return Encoding.UTF8.GetString(open, 0, from.ReadAtLeast(open, open.Length, false));
    }

    /// <summary>One after the other as ffmpeg finds them, between two times.</summary>
    public static async IAsyncEnumerable<Line> Found(string path, Facts f, Words w, double from, double? to, Programs programs, [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken cancel)
    {
        static string N(double n) => n.ToString("0.###", CultureInfo.InvariantCulture);
        // What began a little before is still to be read
        var begin = Math.Max(0, from - 15);
        await using var one = programs.Ffmpeg(["-copyts", .. f.Start + begin - f.Begin > 0 ? (string[])["-ss", N(f.Start + begin - f.Begin)] : [], .. to is { } t ? (string[])["-to", N(f.Start + t - f.Begin)] : [], .. Programs.In(path, f.Form), "-map", $"0:{w.Index}", "-c:s", "webvtt", "-output_ts_offset", N(-f.Start), "-flush_packets", "1", "-f", "webvtt", "pipe:1"], true);
        using var ends = cancel.Register(() => _ = one.DisposeAsync().AsTask());
        using var reader = new StreamReader(one.Out, Encoding.UTF8);
        var block = new StringBuilder();
        while (true)
        {
            var line = await reader.ReadLineAsync(cancel);
            if (line is { Length: > 0 }) { block.Append(line).Append('\n'); continue; }
            foreach (var said in Blocks(block.ToString()))
                if (said.To > from) yield return said;
            block.Clear();
            if (line is null) yield break;
        }
    }

    // ---------- As WebVTT ----------

    /// <summary>Map is for a playlist: it says which time of the picture is the beginning of the film.</summary>
    public static string Top(bool map) => map ? $"WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:{(long)(Making.Lead * 90000)},LOCAL:00:00:00.000\n\n" : "WEBVTT\n\n";

    public static string Vtt(Line l) => $"{Moment(l.From)} --> {Moment(l.To)}\n{l.Text}\n\n";

    static string Moment(double s) => TimeSpan.FromSeconds(Math.Max(0, s)).ToString(@"hh\:mm\:ss\.fff", CultureInfo.InvariantCulture);
}
