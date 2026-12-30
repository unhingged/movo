using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace Movo.Downloads;

/// <summary>
/// Reads the subtitles inside a Matroska file. Its index says when each line begins and where it lies, so movo reads that and a few lines, and never the film. An mp4 has no such list, and
/// there movo only knows the languages.
/// </summary>
public sealed class Tracks : ITracks
{
    const int Most = 32 << 20, MostLines = 20_000;
    const uint Info = 0x1549A966, Entries = 0x1654AE6B, Seek = 0x114D9B74, Cues = 0x1C53BB6B, Cluster = 0x1F43B675;

    /// <summary>Packed is null when movo can't read how it is packed. Same is what every line of it begins with, left out to save room.</summary>
    sealed record Entry(VideoText Text, bool Ass, bool? Packed, byte[] Same);
    sealed record Film(FileStream File, long Start, double Scale, double? Minutes, double? Speed, IReadOnlyList<string> Sound, IReadOnlyList<Entry> Texts, long? CuesAt);

    public VideoFacts? Read(string path)
    {
        using var file = Open(path, out var film) ? film!.File : null;
        if (film is not null) return new(film.Minutes, film.Speed, film.Sound, [.. film.Texts.Select(t => t.Text)]);
        return Media.Read(path) is { } m ? new(m.Minutes, null, m.Sound, [.. m.Subtitles.Select((l, i) => new VideoText(i, l, false, false, false))]) : null;
    }

    public IReadOnlyList<VideoLine> Lines(string path, long number, int texts)
    {
        var lines = new List<(VideoLine Line, long Cluster, long? In)>();
        using var file = Open(path, out var film) ? film!.File : null;
        if (film?.CuesAt is not { } index || film.Texts.FirstOrDefault(t => t.Text.Number == number) is not { } track) return [];
        try
        {
            film.File.Position = index;
            if (Media.Element(film.File) is not { Id: Cues } cues || Body(film.File, cues) is not { } body) return [];
            foreach (var (id, point) in Media.Inside(body))
            {
                if (id != 0xBB || lines.Count >= MostLines) continue;
                var parts = Media.Inside(point).ToArray();
                var time = parts.Where(p => p.Id == 0xB3).Select(p => Media.Number(p.Body.Span)).FirstOrDefault();
                foreach (var (_, place) in parts.Where(p => p.Id == 0xB7))
                {
                    var says = Media.Inside(place).GroupBy(p => p.Id).ToDictionary(p => p.Key, p => Media.Number(p.First().Body.Span));
                    if (says.GetValueOrDefault(0xF7u) == number) lines.Add((new(time * film.Scale / 1e9, says.GetValueOrDefault(0xB2u) * film.Scale / 1e9, null), film.Start + says.GetValueOrDefault(0xF1u), says.TryGetValue(0xF0u, out var inside) ? inside : null));
                }
            }

            lines.Sort((a, b) => a.Line.At.CompareTo(b.Line.At));
            if (track.Text.Words && track.Packed is not null)
                for (var n = 0; n < Math.Min(texts, lines.Count); n++)
                {
                    var i = (int)((n + 1L) * lines.Count / (texts + 1L));
                    lines[i] = lines[i] with { Line = lines[i].Line with { Text = Text(film, track, number, lines[i].Cluster, lines[i].In) } };
                }
        }
        catch (Exception e) when (e is IOException or OverflowException or ArgumentException or IndexOutOfRangeException or InvalidDataException) { }

        return [.. lines.Select(l => l.Line)];
    }

    /// <summary>One line, from the block that the index points to.</summary>
    static string? Text(Film film, Entry track, long number, long cluster, long? inside)
    {
        if (inside is null) return null;
        film.File.Position = cluster;
        if (Media.Element(film.File) is not { Id: Cluster } c) return null;
        film.File.Position = c.Start + inside.Value;
        if (Media.Element(film.File) is not { Id: 0xA0 or 0xA3 } block || block.End - block.Start > 1 << 20 || Body(film.File, block) is not { } body) return null;
        if (block.Id == 0xA0) body = Media.Inside(body).FirstOrDefault(p => p.Id == 0xA1).Body;
        // The number of the track, two bytes of time, one of flags, and then the words. A number of one byte has its first bit set
        if (body.Length < 5 || (body.Span[0] & 0x80) == 0 || (body.Span[0] & 0x7F) != number) return null;
        byte[] words = [.. track.Same, .. body.Span[4..]];
        if (track.Packed is true)
        {
            using var from = new ZLibStream(new MemoryStream(words), CompressionMode.Decompress);
            var open = new byte[1 << 16];
            words = open[..from.ReadAtLeast(open, open.Length, false)];
        }

        var text = Encoding.UTF8.GetString(words);
        return track.Ass ? text.Split(',', 9) is { Length: 9 } parts ? parts[8] : null : text;
    }

    static ReadOnlyMemory<byte>? Body(FileStream file, (uint Id, long Start, long End) e)
    {
        if (e.End < 0 || e.End - e.Start > Most || e.End > file.Length) return null;
        var body = new byte[e.End - e.Start];
        file.Position = e.Start;
        file.ReadExactly(body);
        return body;
    }

    static bool Open(string path, out Film? film)
    {
        film = null;
        FileStream? file = null;
        try
        {
            file = new(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16);
            if (Media.Element(file) is not { Id: 0x1A45DFA3, End: > 0 } head) return false;
            file.Position = head.End;
            if (Media.Element(file) is not { Id: 0x18538067 } segment) return false;
            var end = segment.End < 0 ? file.Length : Math.Min(segment.End, file.Length);
            var places = new Dictionary<uint, long>();
            var (scale, length, speed, found, jumped) = (1_000_000d, (double?)null, (double?)null, false, false);
            var (sound, texts) = (new List<string>(), new List<Entry>());
            for (var next = file.Position; next >= 0 && next < end;)
            {
                file.Position = next;
                if (Media.Element(file) is not { } e) break;
                if (e.Id == Cluster || e.End < 0)
                {
                    // The film begins. When the list of tracks lies behind it, the index in front knows where. A bad one could send movo round and round
                    if (found || jumped || !places.TryGetValue(Entries, out next)) break;
                    jumped = true;
                    continue;
                }

                if (e.Id == Cues) places[Cues] = next;
                if (e.Id is Info or Entries or Seek && Body(file, e) is { } body)
                    foreach (var (id, part) in Media.Inside(body))
                        if (e.Id == Info && id == 0x2AD7B1) scale = Media.Number(part.Span);
                        else if (e.Id == Info && id == 0x4489) length = part.Length == 4 ? BinaryPrimitives.ReadSingleBigEndian(part.Span) : part.Length == 8 ? BinaryPrimitives.ReadDoubleBigEndian(part.Span) : null;
                        else if (e.Id == Seek && Media.Inside(part).ToArray() is var seek && seek.FirstOrDefault(p => p.Id == 0x53AB) is { Id: not 0 } what && seek.FirstOrDefault(p => p.Id == 0x53AC) is { Id: not 0 } at) places.TryAdd((uint)Media.Number(what.Body.Span), segment.Start + Media.Number(at.Body.Span));
                        else if (e.Id == Entries && id == 0xAE) { found = true; speed = Track(part, sound, texts) ?? speed; }
                next = e.End;
            }

            if (!found) return false;
            film = new(file, segment.Start, scale, length is > 0 && double.IsFinite(length.Value) ? length * scale / 60e9 : null, speed, [.. sound.Distinct()], texts, places.TryGetValue(Cues, out var index) ? index : null);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or OverflowException or IndexOutOfRangeException) { return false; }
        finally { if (film is null) file?.Dispose(); }
    }

    /// <summary>Gives back how many pictures a second it has, when it is the film's own track.</summary>
    static double? Track(ReadOnlyMemory<byte> track, List<string> sound, List<Entry> texts)
    {
        var (number, kind, language, name, codec, forced, deaf, each) = (0L, 0L, (string?)null, "", "", false, false, 0L);
        var (packed, same, known) = ((bool?)false, Array.Empty<byte>(), false);
        foreach (var (id, part) in Media.Inside(track))
            switch (id)
            {
                case 0xD7: number = Media.Number(part.Span); break;
                case 0x83: kind = Media.Number(part.Span); break;
                case 0x22B59C: if (!known) language = Encoding.ASCII.GetString(part.Span); break;
                case 0x22B59D: (language, known) = (Encoding.ASCII.GetString(part.Span), true); break;
                case 0x536E: name = Encoding.UTF8.GetString(part.Span); break;
                case 0x86: codec = Encoding.ASCII.GetString(part.Span).TrimEnd('\0'); break;
                case 0x55AA: forced = Media.Number(part.Span) == 1; break;
                case 0x55AB: deaf = Media.Number(part.Span) == 1; break;
                case 0x23E383: each = Media.Number(part.Span); break;
                case 0x6D80:
                    foreach (var (_, coding) in Media.Inside(part))
                        foreach (var (what, how) in Media.Inside(coding))
                            if (what == 0x5035) packed = null;
                            else if (what == 0x5034)
                            {
                                var says = Media.Inside(how).ToArray();
                                var algorithm = says.Where(p => p.Id == 0x4254).Select(p => Media.Number(p.Body.Span)).FirstOrDefault();
                                (packed, same) = (algorithm switch { 0 => true, 3 => false, _ => null }, algorithm == 3 ? says.FirstOrDefault(p => p.Id == 0x4255).Body.ToArray() : []);
                            }
                    break;
            }

        bool Says(params string[] any) => any.Any(a => name.Contains(a, StringComparison.OrdinalIgnoreCase));
        if (kind == 2 && !Says("comment") && Languages.OfCode(language) is { } heard) sound.Add(heard);
        if (kind == 17 && !Says("comment")) texts.Add(new(new(number, Languages.OfCode(language), forced || Says("forced", "foreign"), deaf || Says("sdh", "hearing"), codec is "S_TEXT/UTF8" or "S_TEXT/ASS" or "S_TEXT/SSA"), codec is "S_TEXT/ASS" or "S_TEXT/SSA", packed, same));
        return kind == 1 && each > 0 ? 1e9 / each : null;
    }
}
