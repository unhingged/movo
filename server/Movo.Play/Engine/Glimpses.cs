using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>Never: this film can't have one, and only another file changes that. Later: it took too long, so in a month once more. Room: it had to go for others, and comes back when somebody looks at the title.</summary>
enum GlimpseEnd { Made, Never, Later, Room }

/// <summary>
/// Short pieces of the films in the library, for the top of Home on a TV: twenty seconds from the first fifth of a film, with their sound. movo makes them itself, one at a time and gently, while
/// nobody watches. Each lies in the data folder under the id of its title, with a small file beside it that says what it was made from. That one is written last, and without it there is no piece.
/// They can be made again at any time, so no backup has them.
/// </summary>
sealed class Glimpses : IGlimpses
{
    public const int Widest = 1920, Narrow = 1280;
    /// <summary>In kbit a second, for the two widths. Slow is a line on which a piece still has to begin within Soon seconds.</summary>
    const int Rate = 3000, Less = 1800;
    const double Slow = 2_000_000, Soon = 2, Shortest = 120, Every = 10, Around = 28, Before = 4;
    /// <summary>A film that was too slow gets so many tries, with this long between them.</summary>
    const int Tries = 3;
    static readonly TimeSpan Rest = TimeSpan.FromDays(30), Look = TimeSpan.FromMinutes(1), Read = TimeSpan.FromMinutes(4), Work = TimeSpan.FromMinutes(15), Enough = TimeSpan.FromSeconds(12);

    readonly ConcurrentDictionary<string, Kept> kept = new(StringComparer.Ordinal);
    readonly LinkedList<string> wanted = new();
    readonly Programs programs;
    readonly Films films;
    readonly Shelf shelf;
    readonly Abilities abilities;
    readonly TimeProvider clock;
    readonly ILogger<Glimpses> log;
    readonly DataFolder data;
    readonly long most;

    /// <summary>
    /// Of is the path without saying it, Size and Time are those of the film, and Bytes is how large the piece is. Sound: whether the piece has one. Null is a piece from a movo that made them all
    /// without, and then Tries and Again count how often movo tried to give it one.
    /// </summary>
    internal sealed record Kept(GlimpseEnd End, string Of, long Size, long Time, long Bytes, int Tries, DateTimeOffset? Again, bool? Sound = null)
    {
        [JsonIgnore] public long UsedAt { get; set; }
    }

    public Glimpses(DataFolder data, IConfiguration settings, Programs programs, Films films, Shelf shelf, Abilities abilities, TimeProvider clock, ILogger<Glimpses> log)
    {
        (this.data, this.programs, this.films, this.shelf, this.abilities, this.clock, this.log, Folder) = (data, programs, films, shelf, abilities, clock, log, data.In("glimpses"));
        // One takes 1 to 8 MB. 0 is none at all
        most = settings.GetValue<long?>("Play:GlimpseRoom") ?? 2L << 30;
        try
        {
            if (!Directory.Exists(Folder)) return;
            // Whoever wants none any more gets the room back
            if (most <= 0) { Directory.Delete(Folder, true); return; }
            foreach (var one in new DirectoryInfo(Folder).EnumerateFiles().ToList())
                if (one.Extension is ".json" && Said(one.FullName) is { } said && (said.End is not GlimpseEnd.Made || File.Exists(Piece(Named(one))))) kept[Named(one)] = said;
                else if (one.Extension is not ".mp4" || !File.Exists(Beside(Named(one)))) one.Delete();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.LogWarning("The pieces of films from before can't be read"); }

        static string Named(FileInfo f) => Path.GetFileNameWithoutExtension(f.Name);
    }

    /// <summary>1 is as long as written above. Tests don't have that much time.</summary>
    internal double Patience { get; set; } = 1;

    public string Folder { get; }
    public long Size => kept.Values.Sum(k => k.Bytes);

    /// <summary>Nothing more by itself. What somebody looks at still comes, and the one nobody has seen for the longest time goes for it.</summary>
    public bool Full => Size >= most * 9 / 10;

    /// <summary>None at all: whoever runs movo doesn't want any, or the disk is nearly full.</summary>
    public bool Off => most <= 0 || Drives.Room(data.Path) is { Free: < 5L << 30 };

    // ---------- What is there ----------

    string Piece(string titleId) => Path.Combine(Folder, titleId + ".mp4");
    string Beside(string titleId) => Path.Combine(Folder, titleId + ".json");

    static (long Size, long Time)? Stamp(string path)
    {
        try { return new FileInfo(path) is { Exists: true } f ? (f.Length, f.LastWriteTimeUtc.Ticks) : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    static Kept? Said(string path)
    {
        try { return JsonSerializer.Deserialize<Kept>(File.ReadAllText(path), Json.Options) is { Of.Length: > 0 } k ? k with { UsedAt = File.GetLastWriteTimeUtc(path).Ticks } : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException or NotSupportedException) { return null; }
    }

    public void Miss(IReadOnlyCollection<string> titleIds)
    {
        if (most <= 0) return;
        lock (wanted)
            foreach (var id in titleIds.Where(id => !kept.TryGetValue(id, out var k) || k.End is GlimpseEnd.Room || IsMute(k)).Reverse())
            {
                wanted.Remove(id);
                wanted.AddFirst(id);
                if (wanted.Count > 40) wanted.RemoveLast();
            }
    }

    /// <summary>These can be on a screen today or tomorrow. They come after what somebody looks at, and never push anything of that out.</summary>
    public void Follow(IEnumerable<string> titleIds)
    {
        if (most <= 0) return;
        lock (wanted)
            foreach (var id in titleIds)
            {
                if (wanted.Count >= 40) return;
                if ((!kept.TryGetValue(id, out var k) || k.End is GlimpseEnd.Room || IsMute(k)) && !wanted.Contains(id)) wanted.AddLast(id);
            }
    }

    public bool Has(string titleId) => kept.TryGetValue(titleId, out var k) && k.End is GlimpseEnd.Made;

    /// <summary>The file with the piece of this title, and a mark that changes with it. Null when there is none. It counts as seen.</summary>
    public (string File, string Mark)? Take(string titleId)
    {
        if (!kept.TryGetValue(titleId, out var k) || k.End is not GlimpseEnd.Made || !File.Exists(Piece(titleId))) return null;
        shownAt[titleId] = clock.GetTimestamp();
        var now = clock.GetUtcNow();
        if (now.UtcTicks - k.UsedAt > TimeSpan.TicksPerHour)
        {
            k.UsedAt = now.UtcTicks;
            try { File.SetLastWriteTimeUtc(Beside(titleId), now.UtcDateTime); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }

        return (Piece(titleId), $"{k.Time:x}-{k.Bytes:x}");
    }

    /// <summary>What somebody looks at and doesn't have one, the last one first, and behind those the ones that are still without sound.</summary>
    public IReadOnlyList<string> Wanted() { lock (wanted) return [.. wanted.OrderBy(Mute)]; }
    void Done(string titleId) { lock (wanted) wanted.Remove(titleId); }

    /// <summary>Whether something is to do for this title. Asked: somebody looks at it, so it also comes when it had to go once.</summary>
    public bool Lacks(string titleId, bool asked = false) => !kept.TryGetValue(titleId, out var k) || k.End is GlimpseEnd.Later && k.Again <= clock.GetUtcNow() || asked && k.End is GlimpseEnd.Room;

    bool IsMute(Kept k) => k is { End: GlimpseEnd.Made, Sound: null } && (k.Again is null || k.Again <= clock.GetUtcNow());

    /// <summary>There is a piece, and it is from the time when they had no sound. It stays until the new one is ready.</summary>
    public bool Mute(string titleId) => kept.TryGetValue(titleId, out var k) && IsMute(k);

    /// <summary>All of those, and the one that was on a screen last is the first.</summary>
    public IReadOnlyList<string> Mutes() => [.. kept.Where(k => IsMute(k.Value)).OrderByDescending(k => k.Value.UsedAt).Select(k => k.Key)];

    /// <summary>The file a piece is taken from. Of a series it is always the first episode, so that nothing is given away. Of several copies it is the one with the least work.</summary>
    public static string? From(Holding title)
    {
        IEnumerable<HeldFile> files = title.Files;
        if (title.Files.SelectMany(f => f.Episodes).Where(e => e is { Season: > 0, Number: 1 }).Select(e => (int?)e.Season).Min() is { } season) files = files.Where(f => f.Episodes.Any(e => e.Season == season && e.Number == 1));
        else if (title.TitleId.StartsWith('s')) return null;
        return files.OrderBy(f => f.Facts.Hdr || f.Facts.DolbyVision).ThenBy(f => Math.Abs((f.Facts.Resolution ?? 1080) - 1080)).ThenBy(f => f.Path, StringComparer.Ordinal).FirstOrDefault()?.Path;
    }

    // ---------- Making one ----------

    /// <summary>
    /// True when there is a piece now. Stopped in the middle, nothing of it stays, and it begins anew next time. Speaks chooses one of the sounds it is given, by its id. Without it, or when it has no
    /// answer, it is the one the file begins with.
    /// </summary>
    public async Task<bool> Make(string titleId, string path, CancellationToken cancel, Func<IReadOnlyList<PlaySound>, string?>? speaks = null)
    {
        if (Stamp(path) is not var (size, time)) { Done(titleId); return false; }
        Directory.CreateDirectory(Folder);
        // Never the same names: on some disks a file that was just deleted is still there for a moment
        var (first, second, heard) = (Path.Combine(Folder, $"{Ids.New()}.part"), Path.Combine(Folder, $"{Ids.New()}.part"), Path.Combine(Folder, $"{Ids.New()}.part"));
        var old = kept.GetValueOrDefault(titleId) is { End: GlimpseEnd.Made } had && File.Exists(Piece(titleId)) ? had : null;
        try
        {
            var (end, sound) = await Make(path, first, second, heard, speaks, cancel);
            // It was replaced while this worked, or somebody is still copying it. The library says when it has changed
            if (Stamp(path) != (size, time)) { Done(titleId); return false; }
            var tries = end is GlimpseEnd.Later ? (kept.GetValueOrDefault(titleId)?.Tries ?? 0) + 1 : 0;
            if (tries >= Tries) end = GlimpseEnd.Never;
            var made = end is GlimpseEnd.Made;
            // The silent one is better than none. It isn't tried again, unless the film came too slowly
            if (old is not null && !made)
            {
                Write(titleId, old with { Sound = end is GlimpseEnd.Later ? null : false, Tries = tries, Again = end is GlimpseEnd.Later ? clock.GetUtcNow() + Rest : null }, old.UsedAt);
                Done(titleId);
                return true;
            }

            if (old is not null) await Unseen(titleId, cancel);
            if (made) File.Move(first, Piece(titleId), true);
            Write(titleId, new(end, Ids.Hash(path)[..32], size, time, made ? new FileInfo(Piece(titleId)).Length : 0, tries, end is GlimpseEnd.Later ? clock.GetUtcNow() + Rest : null, made ? sound : null), old?.UsedAt);
            if (made) Shrink(titleId);
            Done(titleId);
            return made;
        }
        finally
        {
            Clear(first);
            Clear(second);
            Clear(heard);
        }
    }

    /// <summary>
    /// A screen that is in the middle of the old one would get the end of the new one. It is over soon, and a screen that shows it again and again doesn't hold this up for long. Whoever starts a film
    /// meanwhile doesn't look at it any more, and the new one is finished, so then it takes its place at once.
    /// </summary>
    async Task Unseen(string titleId, CancellationToken cancel)
    {
        for (var i = 0; i < 60 && shownAt.TryGetValue(titleId, out var at) && clock.GetElapsedTime(at) < TimeSpan.FromSeconds(25) && !cancel.IsCancellationRequested; i++)
            await Task.Delay(TimeSpan.FromSeconds(2), cancel).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
    }

    readonly ConcurrentDictionary<string, long> shownAt = new(StringComparer.Ordinal);

    async Task<(GlimpseEnd End, bool Sound)> Make(string path, string first, string second, string heard, Func<IReadOnlyList<PlaySound>, string?>? speaks, CancellationToken cancel)
    {
        // Whole, because what an older movo read doesn't say yet which sound describes the picture
        if (await films.Of(path, cancel, whole: true) is not { } f) return (GlimpseEnd.Later, false);
        if (f.Shown < Shortest || f.Picture.Under is Light.DolbyVision || f.Picture.Width * (long)f.Picture.Height is <= 0 or > Making.MostPoints) return (GlimpseEnd.Never, false);
        var sound = Telling.Plain(f) is { Count: > 0 } plain ? f.Sounds.FirstOrDefault(s => s.Id == (speaks?.Invoke(plain) ?? plain.FirstOrDefault(p => p.On)?.Id)) ?? f.Sounds.First(s => s.Id == plain[0].Id) : null;
        var calm = f.Picture.Under is not Light.Normal;
        if (calm) shelf.Lay(Colours.File(f.Picture.Under is Light.Hlg), () => Colours.Table(f.Picture.Under is Light.Hlg));
        var zscale = calm && (await abilities.Of(cancel)).Zscale;
        // Half as many are enough from 50 a second on, and the piece has no more than that either
        var speed = Math.Clamp(f.Picture.Speed > 31 ? f.Picture.Speed / 2 : f.Picture.Speed, 10, 31);

        // From the first fifth, after the opening. In a short film that would be too little to choose from
        var from = Math.Max(Math.Min(20, f.Shown * 0.1), f.Shown * 0.08);
        var until = Math.Min(Math.Max(Math.Min(f.Shown * 0.2, from + 480), from + 90), f.Shown * 0.6);
        Inside? shape = null;
        foreach (var (a, b) in new[] { (from, until), (until, Math.Min(until + Math.Max(60, (until - from) / 2), f.Shown * 0.7)) })
        {
            if (b - a < Moments.Lasts) continue;
            var (place, late) = await Choose(a, b);
            if (late) return (GlimpseEnd.Later, false);
            if (place is null) continue;
            shape ??= await Shape();
            if (await Finish(place, Bars.Stay(shape, place.Pictures) ? shape : Inside.All) is { } end) return (end, place.Sound is not null);
        }

        return (GlimpseEnd.Never, false);

        // Late: the file comes too slowly, or not at all
        async Task<(Place? Place, bool Late)> Choose(double a, double b)
        {
            List<byte[]> shots = [];
            var (missing, empty) = (0, 0);
            for (var at = a; at < b; at += Every)
            {
                var one = await programs.Quietly(Making.Small(path, f, [at], 12, Moments.Wide, Moments.High, zscale), Moments.Size * 2, Look * Patience, path, Trouble, cancel);
                if (one is null && ++missing >= 2) return (null, true);
                if (one is not { Length: >= Moments.Size }) empty++;
                // Black: nothing to see there. The light of a picture stands before its colours
                shots.Add(one is { Length: >= Moments.Size } ? one[..Moments.Size] : new byte[Moments.Size]);
            }

            // Nothing can be read at most places: that says something about the file or its disk, and nothing about the film
            if (empty > shots.Count / 2) return (null, true);
            Place? best = null;
            var began = clock.GetTimestamp();
            foreach (var n in Moments.Places(shots).Take(3))
            {
                var at = Math.Max(0, a + n * Every - Before);
                var raw = await Grey(at);
                // A sound that can't be read must not cost the film its piece
                if (raw is { Length: 0 } && sound is not null)
                {
                    sound = null;
                    raw = await Grey(at);
                }

                if (raw is null) return (null, true);
                var all = Enumerable.Range(0, raw.Length / Moments.Size).Select(i => raw[(i * Moments.Size)..((i + 1) * Moments.Size)]).ToList();
                if (Moments.Best(all, speed) is { } m)
                {
                    var aloud = sound is null ? null : await Part((m.First + 0.25) / speed, (m.Count - 0.5) / speed);
                    // Silence isn't wrong, and among good places one where somebody speaks is better. Without any sound in the film all are the same
                    var silent = aloud is not null && Loud.Quiet(aloud) > 0.5;
                    if (best is null || (!m.Good, silent, -m.Worth).CompareTo((!best.Moment.Good, best.Silent, -best.Moment.Worth)) < 0) best = new(at, m, m.AtCut ? all[m.First - 1] : null, all.GetRange(m.First, m.Count), aloud, silent);
                }

                // The next place costs as much again, and a film in 4K would take minutes
                if (best is { Moment.Good: true, Silent: false } || best is not null && clock.GetElapsedTime(began) > Enough) break;
            }

            return (best, false);

            Task<byte[]?> Grey(double at) =>
                programs.Quietly(Making.Grey(path, f, at, Math.Min(Around, f.Shown - at), speed, zscale, sound, heard), (long)(Around * 32) * Moments.Size, Read * Patience, path, Trouble, cancel);

            // Only what belongs to the piece. The file is small, and the next place writes over it
            async Task<byte[]?> Part(double from, double lasts)
            {
                if (!File.Exists(heard)) return null;
                var (all, start, length) = (await File.ReadAllBytesAsync(heard, cancel), (int)Math.Round(from * Loud.Rate) * 4, (int)Math.Ceiling(lasts * Loud.Rate) * 4);
                return start >= all.Length ? null : all[start..Math.Min(all.Length, start + length)];
            }
        }

        // Without its black bars. A place that can't be read says nothing, and then the picture rather stays as it is
        async Task<Inside> Shape()
        {
            List<Edges> all = [];
            var missing = 0;
            foreach (var at in Bars.In(f.Shown))
            {
                if (await programs.Quietly(Bars.Look(path, f, at), Bars.Size(f) * 2, Look * Patience, path, Trouble, cancel) is not { } raw) { if (++missing >= 2) return Inside.All; }
                // In a short film two places can have the same picture, and it counts once
                else if (Bars.Read(raw, f) is { } one && !all.Any(o => o.Lines.SequenceEqual(one.Lines))) all.Add(one);
                if (!Bars.Possible(all)) return Inside.All;
            }

            return Bars.Find(all);
        }

        async Task<GlimpseEnd?> Finish(Place p, Inside inside)
        {
            // A quarter of a picture later, because the times in a file are rounded. So it begins with the first or the second picture of the scene, and never with the last one of the scene before
            var (at, lasts) = (p.At + (p.Moment.First + 0.25) / speed, (p.Moment.Count - 0.5) / speed);
            if (p.Sound is not null) await File.WriteAllBytesAsync(heard, p.Sound, cancel);
            var aloud = p.Sound is null ? null : new Making.Aloud(heard, 0, Loud.By(Loud.Of(p.Sound)));
            if (await programs.Quietly(Making.Piece(path, f, at, lasts, inside, Widest, Rate, zscale, aloud, first), 1024, Work * Patience, path, Trouble, cancel) is not { } said) return GlimpseEnd.Later;
            // Nothing came out, or only half of it. That can also be a full disk, or one that went away
            if (!File.Exists(first) || await Wait(first, cancel) is not { } wait) return GlimpseEnd.Later;
            if (wait > Soon)
            {
                if (await programs.Quietly(Making.Lighter(first, speed, Narrow, Less, second), 1024, Work * Patience, path, Trouble, cancel) is null) return GlimpseEnd.Later;
                if (!File.Exists(second) || await Wait(second, cancel) is not { } still) return GlimpseEnd.Later;
                if (still > Soon) return GlimpseEnd.Never;
                File.Move(second, first, true);
            }

            if (await programs.Quietly(Making.Again(first), (long)(Around * 32) * Moments.Size, Read * Patience, path, Trouble, cancel) is not { } raw) return GlimpseEnd.Later;
            var made = Enumerable.Range(0, raw.Length / Moments.Size).Select(i => raw[(i * Moments.Size)..((i + 1) * Moments.Size)]).ToList();
            // Not this place then. The next part of the film may have a better one
            return Moments.Right(made, speed, p.Before, p.Pictures[0], inside) ? GlimpseEnd.Made : null;
        }

        void Trouble(string why) => log.LogDebug("A piece of a film: {Trouble}", why);
    }

    /// <summary>Before is the last picture of the scene before it. Sound is what is to be heard meanwhile, and Silent says that this is hardly anything.</summary>
    sealed record Place(double At, Moment Moment, byte[]? Before, IReadOnlyList<byte[]> Pictures, byte[]? Sound, bool Silent);

    /// <summary>How long somebody waits for it on a slow line. Null when it can't be read.</summary>
    async Task<double?> Wait(string piece, CancellationToken cancel)
    {
        if (await programs.Ffprobe(piece, "mov", ["-select_streams", "v:0", "-show_entries", "packet=pts_time,pos,size"], Look * Patience, cancel) is not { } said) return null;
        using var all = JsonDocument.Parse(said);
        if (!all.RootElement.TryGetProperty("packets", out var packets) || packets.GetArrayLength() == 0) return null;
        static double Real(JsonElement p, string name) => p.TryGetProperty(name, out var v) && double.TryParse(v.GetString(), CultureInfo.InvariantCulture, out var n) ? n : 0;
        return Moments.Wait(packets.EnumerateArray().Select(p => ((long)(Real(p, "pos") + Real(p, "size")), Real(p, "pts_time"))), Slow);
    }

    /// <summary>Used is when somebody saw the one before. Its new one counts as seen then, and not now.</summary>
    void Write(string titleId, Kept said, long? used = null)
    {
        var file = Beside(titleId);
        File.WriteAllText(file + ".part", JsonSerializer.Serialize(said, Json.Options));
        File.Move(file + ".part", file, true);
        said.UsedAt = used ?? clock.GetUtcNow().UtcTicks;
        if (used is { } at) File.SetLastWriteTimeUtc(file, new DateTime(at, DateTimeKind.Utc));
        kept[titleId] = said;
    }

    // ---------- Clearing away ----------

    /// <summary>Those nobody has seen for the longest time make room. Never the one that was just made. movo remembers that they had to go, so it doesn't make them again at once.</summary>
    void Shrink(string keep)
    {
        if (Size is var size && size <= most) return;
        foreach (var (id, k) in kept.Where(k => k.Key != keep && k.Value.Bytes > 0).OrderBy(k => k.Value.UsedAt).ToList())
        {
            if (size <= most * 9 / 10) return;
            size -= k.Bytes;
            Write(id, k with { End = GlimpseEnd.Room, Bytes = 0, Sound = null, Tries = 0, Again = null });
            Clear(Piece(id));
        }
    }

    /// <summary>
    /// What belongs to no title of the library any more goes, and what was made from a file that changed or isn't the right one any more. Paths are the films by their titles. One whose disk is away
    /// can't be looked at, and its piece waits for it.
    /// </summary>
    public void Sweep(IReadOnlyDictionary<string, string> paths)
    {
        if (paths.Count == 0) return;
        foreach (var (id, k) in kept.ToList())
            if (!paths.TryGetValue(id, out var path) || k.Of != Ids.Hash(path)[..32] || Stamp(path) is { } now && now != (k.Size, k.Time)) Forget(id);
    }

    void Forget(string titleId)
    {
        kept.TryRemove(titleId, out _);
        Clear(Piece(titleId));
        Clear(Beside(titleId));
    }

    static void Clear(string file)
    {
        try { File.Delete(file); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
