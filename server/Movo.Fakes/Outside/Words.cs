using System.Buffers.Binary;
using System.Globalization;
using System.IO.Compression;
using System.Text;

namespace Movo.Fakes;

/// <summary>When something is said, for how long, and what.</summary>
public sealed record FakeLine(double At, double Long, string Text);

/// <summary>Subtitles inside a made-up film. Language is what the file says, "hun" or "hu", or null when it says nothing.</summary>
public sealed record FakeTrack(string? Language, IReadOnlyList<FakeLine> Lines, bool Pictures = false, bool Forced = false, bool Sounds = false, bool Packed = false);

/// <summary>
/// Words for made-up subtitles. For the same film they always begin at the same times, a little apart in each language, and every fifth line is split somewhere else, as people do it. All
/// sentences are invented.
/// </summary>
public static class FakeWords
{
    static readonly Dictionary<string, string[]> Said = new()
    {
        ["hu"] = ["Hol van a kulcs? Itt volt az asztalon.", "Nem tudom, hogy mit mondjak erről.", "Az ő hajója már elindult a kikötőből.", "És most mit csinálunk? Várunk még?", "Csak egy kis időt kérek, nem többet.", "Ezt a levelet meg kell mutatni neki.", "Volt itt valaki, vagy csak a szél?", "Gyűrűt keresünk, egy régi, törött gyűrűt.", "De hát ez nem az, amit kértem!", "Őrizd meg jól, mert nincs belőle több."],
        ["en"] = ["Where is the key? It was on the table.", "I don't know what to say about this.", "The ship has left the harbour already.", "And what do we do now? Do you want to wait?", "All I need is a little time, not more.", "You have to show this letter to them.", "Was that somebody, or only the wind?", "We are looking for an old, broken ring.", "But this is not what I asked for!", "Keep it well, for there is no other."],
        ["de"] = ["Wo ist der Schlüssel? Er lag auf dem Tisch.", "Ich weiß nicht, was ich dazu sagen soll.", "Das Schiff ist schon aus dem Hafen gelaufen.", "Und was machen wir jetzt? Warten wir noch?", "Ich brauche nur ein wenig Zeit, mehr nicht.", "Du musst ihnen diesen Brief zeigen.", "War das jemand, oder nur der Wind?", "Wir suchen einen alten, zerbrochenen Ring.", "Aber das ist nicht, was ich wollte!", "Pass gut auf ihn auf, es gibt nur einen."],
        ["fr"] = ["Où est la clé ? Elle était sur la table.", "Je ne sais pas ce que je dois dire.", "Le bateau est déjà parti avec les autres.", "Et maintenant, qu'est-ce que nous faisons ?", "Il me faut un peu de temps, pas plus.", "Vous devez leur montrer cette lettre.", "C'est quelqu'un, ou est-ce le vent ?", "Nous cherchons une vieille bague pour elle.", "Mais ce n'est pas ce que je voulais !", "Garde-la bien, il n'y en a pas une autre."],
    };

    public static IReadOnlyList<FakeLine> Lines(string language, int film, double minutes = 100, int? most = null)
    {
        var (random, own, lines) = (new Random(film), new Random(film * 31 + language[0] * 7 + language[1]), new List<FakeLine>());
        var words = Said.GetValueOrDefault(language) ?? Said["en"];
        for (var at = 42.0; at < minutes * 60 - 150 && lines.Count < (most ?? int.MaxValue); at += 2.5 + random.NextDouble() * 9)
        {
            var apart = own.Next(5) == 0 ? .6 + own.NextDouble() : own.NextDouble() * .2 - .1;
            lines.Add(new(Math.Round(at + apart, 3), 1.8, words[lines.Count % words.Length]));
        }

        return lines;
    }

    public static IReadOnlyList<FakeLine> Moved(this IReadOnlyList<FakeLine> lines, double by, double stretch = 1) => [.. lines.Select(l => l with { At = l.At * stretch + by })];

    public static string Srt(this IEnumerable<FakeLine> lines)
    {
        static string T(double s) => TimeSpan.FromSeconds(s).ToString(@"hh\:mm\:ss\,fff", CultureInfo.InvariantCulture);
        return string.Concat(lines.Select((l, i) => $"{i + 1}\n{T(l.At)} --> {T(l.At + l.Long)}\n{l.Text}\n\n"));
    }

    public static byte[] Bytes(this IEnumerable<FakeLine> lines, int page = 65001)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        return page == 65001 ? Encoding.UTF8.GetBytes(lines.Srt()) : Encoding.GetEncoding(page).GetBytes(lines.Srt());
    }

    /// <summary>A Matroska file with an index at its end, the way the usual programs write it. Mark makes its fingerprint another one.</summary>
    public static byte[] Film(double minutes, string[] sound, IReadOnlyList<FakeTrack> texts, int mark = 0, int height = 1080, double speed = 24)
    {
        byte[] E(uint id, params byte[][] inside) => FakeFilm.Element(id, inside);
        byte[] N(long n) => FakeFilm.Number(n);
        byte[] Eight(long n) { var all = new byte[8]; BinaryPrimitives.WriteInt64BigEndian(all, n); return all; }
        byte[] Pack(byte[] words) { using var to = new MemoryStream(); using (var z = new ZLibStream(to, CompressionLevel.Fastest)) z.Write(words); return to.ToArray(); }

        var length = new byte[8];
        BinaryPrimitives.WriteDoubleBigEndian(length, minutes * 60_000);
        var info = E(0x1549A966, E(0x2AD7B1, N(1_000_000)), E(0x4489, length));
        var first = 2 + sound.Length;
        var tracks = E(0x1654AE6B,
        [
            E(0xAE, E(0xD7, [1]), E(0x83, [1]), E(0x23E383, N((long)(1e9 / speed))), E(0xE0, E(0xB0, N(height * 16 / 9)), E(0xBA, N(height)))),
            .. sound.Select((l, i) => E(0xAE, E(0xD7, [(byte)(2 + i)]), E(0x83, [2]), E(0x22B59C, Encoding.ASCII.GetBytes(l)))),
            .. texts.Select((t, i) => E(0xAE,
            [
                E(0xD7, [(byte)(first + i)]), E(0x83, [17]), E(0x86, Encoding.ASCII.GetBytes(t.Pictures ? "S_HDMV/PGS" : "S_TEXT/UTF8")),
                .. t.Language is { } l ? [E(0x22B59C, Encoding.ASCII.GetBytes(l))] : Array.Empty<byte[]>(),
                .. t.Forced ? [E(0x55AA, [1])] : Array.Empty<byte[]>(), .. t.Sounds ? [E(0x55AB, [1])] : Array.Empty<byte[]>(),
                .. t.Packed ? [E(0x6D80, E(0x6240, E(0x5034, E(0x4254, []))))] : Array.Empty<byte[]>(),
            ])),
        ]);
        byte[] Seek(long cues) => E(0x114D9B74, E(0x4DBB, E(0x53AB, N(0x1C53BB6B)), E(0x53AC, Eight(cues))));

        // Like a film: one part for each line, in the order in which they are said, and some picture in between
        var (at, parts, index) = ((long)(Seek(0).Length + info.Length + tracks.Length), new List<byte[]>(), new List<byte[]>());
        var start = E(0x1F43B675, E(0xE7, []), E(0xEC, [.. BitConverter.GetBytes((long)mark), .. new byte[64]]), E(0xEC, new byte[70_000]));
        parts.Add(start);
        at += start.Length;
        foreach (var (line, track) in texts.SelectMany((t, i) => t.Lines.Select(l => (l, i))).OrderBy(x => x.l.At))
        {
            var (time, words) = ((long)Math.Round(line.At * 1000), texts[track].Pictures ? [1, 2, 3] : Encoding.UTF8.GetBytes(line.Text));
            var clock = E(0xE7, N(time));
            var part = E(0x1F43B675, clock, E(0xA0, E(0xA1, [(byte)(0x80 | first + track), 0, 0, 0, .. texts[track].Packed ? Pack(words) : words]), E(0x9B, N((long)(line.Long * 1000)))));
            index.Add(E(0xBB, E(0xB3, N(time)), E(0xB7, E(0xF7, [(byte)(first + track)]), E(0xF1, N(at)), E(0xF0, N(clock.Length)), E(0xB2, N((long)(line.Long * 1000))))));
            parts.Add(part);
            at += part.Length;
        }

        var end = E(0x1F43B675, E(0xE7, N((long)(minutes * 60_000) - 10)), E(0xEC, new byte[70_000]));
        return [.. E(0x1A45DFA3, E(0x4282, "matroska"u8.ToArray())), .. E(0x18538067, [Seek(at + end.Length), info, tracks, .. parts, end, .. index.Count > 0 ? [E(0x1C53BB6B, [.. index])] : Array.Empty<byte[]>()])];
    }
}
