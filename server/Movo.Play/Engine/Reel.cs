using System.Text;
using static Movo.Play.Ebml;

namespace Movo.Play;

/// <summary>One picture, sound or kind of subtitles, as the head of a Matroska file describes it. All is that description, byte by byte.</summary>
sealed record Track(long Number, long Kind, string Codec, byte[] All);

/// <summary>
/// What a Matroska file says about itself. A film lies in it in pieces called clusters. Pictures: where the picture can be cut, with its time in the file, its track and the cluster it lies in.
/// Clusters: those the index names, with the first time it names in each. First is the first of all, and End the end of the film in the file.
/// </summary>
sealed record Contents(byte[] Head, byte[] Info, IReadOnlyList<Track> Tracks, IReadOnlyList<(double Time, long Track, long At)> Pictures, IReadOnlyList<(double Time, long At)> Clusters, long First, long End)
{
    const int Most = 96 << 20;

    /// <summary>Reads the head and the index, in a few large bites. Null when it isn't Matroska as movo knows it. Without an index, Pictures and Clusters are empty.</summary>
    public static Contents? Of(FileStream file)
    {
        if (Element(file) is not { Id: 0x1A45DFA3, End: > 0 and < 4096 } head) return null;
        file.Position = head.End;
        if (Element(file) is not { Id: 0x18538067 } segment) return null;
        var (unit, info, tracks, cues, first, end) = (1_000_000d, (byte[]?)null, new List<Track>(), -1L, -1L, segment.End < 0 ? file.Length : Math.Min(segment.End, file.Length));
        while (file.Position < end && Element(file) is { } e)
        {
            if (e.Id is 0x1F43B675) { first = e.At; break; }
            if (e.End < 0 || e.End > file.Length) break;
            if (e.Id is 0x1C53BB6B) cues = e.At;
            else if (e.Id is 0x114D9B74 or 0x1549A966 or 0x1654AE6B && e.End - e.Start < Most)
            {
                var body = Body(file, e);
                if (e.Id is 0x1549A966) info = [.. Named(e.Id, body.Length), .. body];
                foreach (var (what, part) in Inside(body))
                    if (e.Id is 0x1549A966 && what == 0x2AD7B1) unit = Number(part.Span);
                    else if (e.Id is 0x1654AE6B && what == 0xAE) tracks.Add(Described(part));
                    else if (e.Id is 0x114D9B74 && what == 0x4DBB)
                    {
                        var (which, at) = (0L, -1L);
                        foreach (var (name, value) in Inside(part))
                            if (name == 0x53AB) which = Number(value.Span);
                            else if (name == 0x53AC) at = Number(value.Span);
                        if (which == 0x1C53BB6B && at >= 0 && cues < 0) cues = segment.Start + at;
                    }
            }

            file.Position = e.End;
        }

        if (info is null || tracks.Count == 0 || unit <= 0) return null;
        var top = new byte[head.End];
        file.Position = 0;
        file.ReadExactly(top);
        var (pictures, clusters) = Index(file, cues, segment.Start, unit / 1e9, [.. tracks.Where(t => t.Kind == 1).Select(t => t.Number)]);
        return new(top, info, tracks, pictures, clusters, first, end);
    }

    static Track Described(ReadOnlyMemory<byte> entry)
    {
        var (number, kind, codec) = (-1L, 0L, "");
        foreach (var (name, value) in Inside(entry))
            if (name == 0xD7) number = Number(value.Span);
            else if (name == 0x83) kind = Number(value.Span);
            else if (name == 0x86) codec = Encoding.ASCII.GetString(value.Span).TrimEnd('\0');
        return new(number, kind, codec, [.. Named(0xAE, entry.Length), .. entry.Span]);
    }

    static (IReadOnlyList<(double, long, long)>, IReadOnlyList<(double, long)>) Index(FileStream file, long cues, long from, double unit, HashSet<long> films)
    {
        List<(double Time, long Track, long At)> pictures = [];
        Dictionary<long, double> clusters = [];
        if (cues < 0 || cues >= file.Length) return ([], []);
        file.Position = cues;
        if (Element(file) is not { Id: 0x1C53BB6B } index || index.End < 0 || index.End > file.Length || index.End - index.Start > Most) return ([], []);
        foreach (var (id, point) in Inside(Body(file, index)))
        {
            if (id != 0xBB) continue;
            var time = -1L;
            foreach (var (what, body) in Inside(point))
                if (what == 0xB3) time = Number(body.Span);
                else if (what == 0xB7 && time >= 0)
                {
                    var (track, at) = (-1L, -1L);
                    foreach (var (name, value) in Inside(body))
                        if (name == 0xF7) track = Number(value.Span);
                        else if (name == 0xF1) at = Number(value.Span);
                    if (films.Contains(track)) pictures.Add((time * unit, track, at < 0 ? -1 : from + at));
                    if (at >= 0 && (!clusters.TryGetValue(from + at, out var before) || time * unit < before)) clusters[from + at] = time * unit;
                }
        }

        return ([.. pictures.OrderBy(p => p.Time)], [.. clusters.Select(c => (c.Value, c.Key)).Order()]);
    }

    /// <summary>The track that ffmpeg calls by this number, when it is of this kind and movo knows how it lies in the file. What ffmpeg can't use has no number.</summary>
    public Track? Of(int index, int kind, string codec) =>
        Tracks.Where(t => t.Kind is 1 or 2 or 17 or 33 && t.Codec.Length > 0).ElementAtOrDefault(index) is { Number: > 0 } t && t.Kind == kind && Fits(codec, t.Codec) && Tracks.Count(o => o.Number == t.Number) == 1 ? t : null;

    static bool Fits(string codec, string id) => codec switch
    {
        "h264" => id is "V_MPEG4/ISO/AVC", "hevc" => id is "V_MPEGH/ISO/HEVC", "av1" => id is "V_AV1", "vp9" => id is "V_VP9", "vp8" => id is "V_VP8", "mpeg2video" => id is "V_MPEG2",
        "aac" => id.StartsWith("A_AAC", StringComparison.Ordinal), "ac3" => id is "A_AC3", "eac3" => id is "A_EAC3", "dts" => id.StartsWith("A_DTS", StringComparison.Ordinal), "trueHd" => id is "A_TRUEHD",
        "flac" => id is "A_FLAC", "opus" => id is "A_OPUS", "vorbis" => id is "A_VORBIS", "mp3" => id is "A_MPEG/L3", "mp2" => id is "A_MPEG/L2", "pcm" => id.StartsWith("A_PCM", StringComparison.Ordinal), _ => false,
    };

    /// <summary>
    /// The cluster to begin with for this time in the file. A picture begins at a place to cut. A sound isn't in the index, and its frames may lie a little before the picture of the same time, so
    /// it begins a little earlier. Null when the index doesn't say.
    /// </summary>
    public long? Where(Track track, double time)
    {
        if (track.Kind == 1)
        {
            for (var i = Pictures.Count - 1; i >= 0; i--)
                if (Pictures[i].Track == track.Number && Pictures[i].Time <= time) return Pictures[i].At < 0 ? null : Pictures[i].At;
        }
        else
            for (var i = Clusters.Count - 1; i >= 0; i--)
                if (Clusters[i].Time <= time - 0.5) return Clusters[i].At;
        return Clusters.Count > 0 && First >= 0 ? First : null;
    }
}

/// <summary>
/// movo reads the film itself and gives ffmpeg only what it needs: a head with one track, and then the blocks of that track from the right place on. By itself, ffmpeg looks at every track of the
/// file again each time it begins, jumps to its end and back, and reads in small bites. On a disk that answers slowly that takes seconds.
/// </summary>
static class Reel
{
    const int Largest = 64 << 20;
    /// <summary>What a cluster is made of: its time, blocks, and a few things nobody needs. And what lies beside clusters.</summary>
    static readonly HashSet<uint> Within = [0xE7, 0xA3, 0xA0, 0xAF, 0xA7, 0xAB, 0x5854, 0xEC, 0xBF], Beside = [0x1F43B675, 0x1C53BB6B, 0x1254C367, 0x1941A469, 0x1043A770, 0x114D9B74, 0x1549A966, 0x1654AE6B, 0xEC, 0xBF];
    static readonly byte[] NoEnd = [0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF];

    /// <summary>ffmpeg takes no more. That is nobody's fault.</summary>
    sealed class Enough : Exception;

    /// <summary>
    /// From is a place in the file where a cluster begins. Ends with the film, or when ffmpeg takes no more. InvalidDataException: there is something in the file that movo doesn't know, so ffmpeg
    /// has to read it by itself. Turn is waited for before each new bite.
    /// </summary>
    public static async Task Give(Bites bites, Contents film, Track track, long from, Stream to, Func<Task> turn, CancellationToken cancel)
    {
        var pipe = new Pipe(to);
        using var file = new Reader(bites, from, film.End, async () =>
        {
            await pipe.Flush(cancel);
            await turn();
        });
        try
        {
            await pipe.Write((byte[])[.. film.Head, 0x18, 0x53, 0x80, 0x67, .. NoEnd, .. film.Info, .. Named(0x1654AE6B, track.All.Length), .. track.All], cancel);
            // Where the cluster ends. Never, when it doesn't say
            var until = from;
            while (await file.Look(20, cancel) is { Length: > 0 } next)
            {
                if (Ebml.Head(next.Span) is not var (id, size, taken)) throw new InvalidDataException("Something that isn't an element.");
                // Where a file is damaged, anything can look like an element, and a long one would hide the rest of the film
                var inside = file.At < until;
                if (!(inside && Within.Contains(id) || (!inside || until == long.MaxValue) && Beside.Contains(id)) || file.At == from && id is not 0x1F43B675) throw new InvalidDataException("An element in the wrong place.");
                if (inside && until < long.MaxValue && file.At + taken + size > until) throw new InvalidDataException("An element that is longer than what it lies in.");
                if (id is 0x1F43B675)
                {
                    until = size < 0 ? long.MaxValue : file.At + taken + size;
                    file.Skip(taken);
                    await pipe.Write((byte[])[0x1F, 0x43, 0xB6, 0x75, .. NoEnd], cancel);
                    continue;
                }

                if (size < 0 || Within.Contains(id) && size > Largest || id is 0xE7 && size > 8) throw new InvalidDataException("An element of an odd size.");
                // Encrypted
                if (id is 0xAF) throw new InvalidDataException("A block that is locked.");
                var whole = taken + size;
                if (id is 0xA0)
                {
                    var group = await file.Look((int)whole, cancel);
                    if (group.Length < whole) break;
                    if (Inside(group[taken..]).Any(b => b.Id == 0xA1 && Which(b.Body.Span) == track.Number)) await pipe.Write(group, cancel);
                    file.Skip((int)whole);
                    continue;
                }

                // The time of a cluster, and what belongs to this track. Everything else is passed over
                var wanted = id is 0xE7 || id is 0xA3 && Which(next.Span[taken..]) == track.Number;
                while (whole > 0 && await file.Some(whole, cancel) is { Length: > 0 } some)
                {
                    if (wanted) await pipe.Write(some, cancel);
                    file.Skip(some.Length);
                    whole -= some.Length;
                }
            }

            await pipe.Flush(cancel);
        }
        catch (Enough) { }
    }

    /// <summary>The number of the track a block belongs to, which is the first thing in it.</summary>
    static long Which(ReadOnlySpan<byte> block)
    {
        if (block.Length == 0 || block[0] == 0) return -1;
        var n = byte.LeadingZeroCount(block[0]) + 1;
        if (block.Length < n) return -1;
        long number = block[0] & (0xFF >> n);
        for (var i = 1; i < n; i++) number = number << 8 | block[i];
        return number;
    }

    /// <summary>The way to ffmpeg. Small things are collected first.</summary>
    sealed class Pipe(Stream to)
    {
        readonly byte[] held = new byte[1 << 16];
        int count;

        public async ValueTask Write(ReadOnlyMemory<byte> what, CancellationToken cancel)
        {
            if (count + what.Length > held.Length) await Flush(cancel);
            if (what.Length > held.Length) { await Out(what, cancel); return; }
            what.CopyTo(held.AsMemory(count));
            count += what.Length;
        }

        public async ValueTask Flush(CancellationToken cancel)
        {
            var n = count;
            count = 0;
            if (n > 0) await Out(held.AsMemory(0, n), cancel);
        }

        async ValueTask Out(ReadOnlyMemory<byte> what, CancellationToken cancel)
        {
            try { await to.WriteAsync(what, cancel); }
            catch (Exception e) when (e is IOException or ObjectDisposedException) { throw new Enough(); }
        }
    }
}
