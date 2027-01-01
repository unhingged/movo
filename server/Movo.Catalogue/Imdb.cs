using System.Buffers;
using System.Buffers.Binary;
using System.Buffers.Text;
using System.IO.Compression;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Win32.SafeHandles;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>
/// What IMDb's visitors think of everything, from the file IMDb makes anew every day for personal and non-commercial use. Each home gets it for itself, once a
/// day, and movo never passes it on. It is the whole file, so nobody learns which titles a home looks at.
/// <para>movo keeps eight bytes for each title, in order, in a file of its own beside the database: 14 MB for 1.7 million titles. Finding one is a few short
/// reads, nothing of it stays in memory, and no backup carries it.</para>
/// </summary>
public sealed class Imdb(IHttpClientFactory http, IConfiguration config, DataFolder data, IDbContextFactory<Db> dbs, Live live, TimeProvider clock, ILogger<Imdb> log)
{
    public const string Client = "imdb";
    /// <summary>IMDb asks for these words.</summary>
    public const string Credit = "Information courtesy of IMDb (https://www.imdb.com). Used with permission.";
    /// <summary>In December 2026 it had 1.75 million titles: 9 MB, and 31 MB unpacked.</summary>
    const long MostPacked = 60_000_000, MostUnpacked = 250_000_000;
    const int MostTitles = 8_000_000, MostLine = 4096;
    /// <summary>A home whose newest scores are older than this hears how old they are.</summary>
    static readonly TimeSpan Fresh = TimeSpan.FromDays(3);

    readonly Uri at = new(new Uri(config["Outside:Imdb"] ?? "https://datasets.imdbws.com/"), "title.ratings.tsv.gz");
    readonly string path = data.In("imdb.scores");
    readonly SemaphoreSlim one = new(1);
    DateTimeOffset next;
    volatile bool wanted;
    volatile string? problem;

    /// <summary>When at night movo asks, by the clock of the home. Every home has its own minute, so that they don't all come at once.</summary>
    public TimeSpan Quiet { get; set; } = TimeSpan.FromMinutes(Random.Shared.Next(2 * 60, 6 * 60));
    /// <summary>Look now if it is time. The loop fills this in.</summary>
    public Action Soon { get; set; } = () => { };

    public sealed record Rated(double Value, int Votes, DateTimeOffset? OldSince);

    // ---------- Asking what movo has ----------

    /// <summary>What a title page shows. The first page somebody opens makes movo get the file, and nobody waits for it.</summary>
    public Rated? Of(string? imdbId)
    {
        if (!wanted)
        {
            wanted = true;
            if (!File.Exists(path)) Soon();
        }

        if (imdbId is null || !imdbId.StartsWith("tt", StringComparison.Ordinal) || !uint.TryParse(imdbId.AsSpan(2), System.Globalization.NumberStyles.None, null, out var id)) return null;
        using var file = Open();
        if (Front.Read(file) is not { } front) return null;
        Span<byte> row = stackalloc byte[8];
        for (var (low, high) = (0L, front.Titles - 1L); low <= high;)
        {
            var middle = (low + high) / 2;
            if (RandomAccess.Read(file!, row, Front.Size + middle * 8) != 8) return null;
            var found = BinaryPrimitives.ReadUInt64LittleEndian(row);
            if (found >> 32 == id) return new((found & 0x7F) / 10.0, (int)((uint)found >> 7), clock.GetUtcNow() - front.LookedAt > Fresh ? front.LookedAt : null);
            if (found >> 32 < id) low = middle + 1; else high = middle - 1;
        }

        return null;
    }

    SafeFileHandle? Open()
    {
        try { return File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    Front? Kept()
    {
        using var file = Open();
        return Front.Read(file);
    }

    public ImdbView View(bool on)
    {
        var front = Kept();
        return new(on, !on ? ScoresState.Off : problem is not null ? ScoresState.Away : front is null ? ScoresState.Waiting : ScoresState.Fine, front?.Titles ?? 0, front is null ? 0 : Front.Size + front.Titles * 8L, front?.MadeAt, front?.LookedAt,
            !on ? null : problem ?? (front is null ? "movo gets the scores as soon as something is in the library, or somebody opens the page of a title." : null));
    }

    // ---------- Getting the file ----------

    /// <summary>Once on each day of the calendar, and an hour after it didn't work.</summary>
    bool Due
    {
        get
        {
            var now = clock.GetUtcNow();
            // Never a longer wait than a day, or a clock that was wrong for a while would stop it for as long
            if (now < next && next - now <= TimeSpan.FromDays(1)) return false;
            if (Kept() is not { } front || front.LookedAt > now) return true;
            DateTime Here(DateTimeOffset when) => TimeZoneInfo.ConvertTime(when, clock.LocalTimeZone).DateTime;
            return Here(now) >= Here(front.LookedAt).Date.AddDays(1) + Quiet;
        }
    }

    /// <summary>A movo nobody uses yet asks for nothing.</summary>
    async Task<bool> Needed(CancellationToken cancel)
    {
        if (wanted || File.Exists(path)) return true;
        await using var db = await dbs.CreateDbContextAsync(cancel);
        return await db.Set<HeldTitle>().AnyAsync(t => t.GoneAt == null, cancel);
    }

    /// <summary>Asks for the newest file if it is time, and puts it in the place of the old one once all of it is good. Whatever goes wrong, the old one stays.</summary>
    public async Task Look(CancellationToken cancel)
    {
        await using (var db = await dbs.CreateDbContextAsync(cancel)) if (!(await new Settings(db).Get<ScoreSettings>(cancel)).Imdb) return;
        if (!Due || !await Needed(cancel)) return;
        await one.WaitAsync(cancel);
        try
        {
            // Somebody else may have done it while this one waited
            if (!Due) return;
            next = clock.GetUtcNow().AddHours(1);
            var began = clock.GetTimestamp();
            var titles = await Get(cancel);
            (problem, next) = (null, default);
            if (titles > 0) log.LogInformation("IMDb's scores for {Titles} titles are here, after {Seconds:0.0} seconds", titles, clock.GetElapsedTime(began).TotalSeconds);
            await live.Changed(titles > 0 ? ["settings", "titles"] : ["settings"]);
        }
        catch (Broken b)
        {
            // The same file would be as broken an hour later
            next = clock.GetUtcNow().AddDays(1);
            await Trouble($"{b.Message} movo keeps what it had, and asks again tomorrow.");
        }
        catch (Exception e) when (e is HttpRequestException || e is OperationCanceledException && !cancel.IsCancellationRequested) { await Trouble("IMDb doesn't answer right now. movo keeps what it had, and asks again in an hour."); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { await Trouble("movo can't write IMDb's scores into its data folder. Is the disk full?"); }
        finally { one.Release(); }

        async Task Trouble(string what)
        {
            problem = what;
            log.LogWarning("IMDb's scores: {What}", what);
            await live.Changed("settings");
        }
    }

    /// <summary>The file isn't what it should be. The message is for people.</summary>
    sealed class Broken(string message) : Exception(message);

    /// <summary>How many titles are in the new file. 0 when the one movo has is the newest.</summary>
    async Task<int> Get(CancellationToken cancel)
    {
        var had = Kept();
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromMinutes(10));
        using var ask = new HttpRequestMessage(HttpMethod.Get, at);
        if (had is { Tag.Length: > 0 }) ask.Headers.TryAddWithoutValidation("If-None-Match", had.Tag);
        using var answer = await http.CreateClient(Client).SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, limit.Token);
        if (answer.StatusCode is HttpStatusCode.NotModified && had is not null)
        {
            using var file = File.OpenHandle(path, FileMode.Open, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
            Front.Looked(file, clock.GetUtcNow());
            return 0;
        }

        if (answer.StatusCode is not HttpStatusCode.OK) throw (int)answer.StatusCode is >= 500 or 429 ? new HttpRequestException() : new Broken($"IMDb answered with the number {(int)answer.StatusCode} in place of its file.");
        if (answer.Content.Headers.ContentLength > MostPacked) throw new Broken("IMDb's file is far too big.");

        Scored all;
        // A line that breaks off half way is no fault of this computer's disk
        try { all = await Read(await answer.Content.ReadAsStreamAsync(limit.Token), limit.Token); }
        catch (InvalidDataException) { throw new Broken("IMDb's file is broken or cut off."); }
        catch (IOException) { throw new HttpRequestException(); }
        var (rows, titles) = all.Sorted();
        if (titles == 0 || titles < had?.Titles / 2) throw new Broken("IMDb's file holds almost nothing movo can read.");

        var fresh = $"{path}.new";
        try
        {
            await using (var to = File.Create(fresh))
            {
                to.Write(new Front(titles, clock.GetUtcNow(), answer.Content.Headers.LastModified, answer.Headers.TryGetValues("ETag", out var tags) ? tags.First() : "").Bytes());
                to.Write(MemoryMarshal.AsBytes(rows.AsSpan(0, titles)));
                to.Flush(true);
            }

            limit.Token.ThrowIfCancellationRequested();
            File.Move(fresh, path, true);
        }
        finally { File.Delete(fresh); }
        return titles;
    }

    // ---------- Reading it ----------

    static async Task<Scored> Read(Stream packed, CancellationToken cancel)
    {
        await using var counted = new Counted(packed);
        await using var file = new GZipStream(counted, CompressionMode.Decompress);
        var all = new Scored();
        var piece = ArrayPool<byte>.Shared.Rent(1 << 16);
        try
        {
            var (total, kept) = (0L, 0);
            while (true)
            {
                var more = await file.ReadAsync(piece.AsMemory(kept), cancel);
                if ((total += more) > MostUnpacked) throw new Broken("IMDb's file is far too big.");
                kept = all.Take(piece.AsSpan(0, kept + more), more == 0);
                if (more == 0) break;
            }

            // .NET takes a file that was cut off for a whole one. The last four bytes of a whole one say how long it is unpacked
            if (counted.Says != (uint)total) throw new InvalidDataException();
            return all;
        }
        finally { ArrayPool<byte>.Shared.Return(piece); }
    }

    /// <summary>One number for each title: its IMDb number in the upper half, below it the votes and ten times the score. Sorted, so by IMDb number.</summary>
    sealed class Scored
    {
        ulong[] rows = new ulong[2_000_000];
        int titles, broken;
        bool first = true;

        /// <summary>Reads the whole lines, moves the rest to the front, and says how long it is.</summary>
        public int Take(Span<byte> piece, bool last)
        {
            Span<byte> text = piece;
            while (text.Length > 0)
            {
                var end = text.IndexOf((byte)'\n');
                // The last line may end with the file
                if (end < 0 && !last) break;
                Line((end < 0 ? text : text[..end]).TrimEnd((byte)'\r'));
                text = end < 0 ? [] : text[(end + 1)..];
            }

            if (text.Length > MostLine) throw new Broken("IMDb's file has another form than movo knows.");
            text.CopyTo(piece);
            return text.Length;
        }

        void Line(ReadOnlySpan<byte> line)
        {
            if (first)
            {
                if (!line.StartsWith("tconst\taverageRating\tnumVotes"u8)) throw new Broken("IMDb's file has another form than movo knows.");
                first = false;
            }
            else if (Row(line) is not { } row) broken++;
            else if (titles == MostTitles) throw new Broken("IMDb's file is far too big.");
            else
            {
                if (titles == rows.Length) Array.Resize(ref rows, Math.Min(MostTitles, titles * 2));
                rows[titles++] = row;
            }
        }

        public (ulong[] Rows, int Titles) Sorted()
        {
            if (broken > titles / 10) throw new Broken("IMDb's file has another form than movo knows.");
            Array.Sort(rows, 0, titles);
            // The same title twice: one of them is enough
            var last = 0;
            for (var i = 1; i < titles; i++) if (rows[i] >> 32 != rows[last] >> 32) rows[++last] = rows[i];
            return (rows, titles == 0 ? 0 : last + 1);
        }
    }

    /// <summary>"tt0133093⇥8.7⇥2100000". Null for a line that says anything else.</summary>
    static ulong? Row(ReadOnlySpan<byte> line)
    {
        if (!line.StartsWith("tt"u8)) return null;
        line = line[2..];
        if (line.IndexOf((byte)'\t') is var a && (a < 1 || !Utf8Parser.TryParse(line[..a], out uint id, out var read) || read != a || id == 0)) return null;
        line = line[(a + 1)..];
        if (line.IndexOf((byte)'\t') is var b && (b < 1 || !Utf8Parser.TryParse(line[..b], out decimal value, out read) || read != b || value is < 1 or > 10)) return null;
        line = line[(b + 1)..];
        if (line.IndexOf((byte)'\t') is >= 0 and var c) line = line[..c];
        if (!Utf8Parser.TryParse(line, out uint votes, out read) || read != line.Length || votes == 0) return null;
        return (ulong)id << 32 | Math.Min(votes, (1u << 25) - 1) << 7 | (uint)Math.Round(value * 10);
    }

    /// <summary>Stops at the limit, whatever the server said about the length, and remembers the last four bytes.</summary>
    sealed class Counted(Stream from) : Stream
    {
        long read;
        public uint Says { get; private set; }

        public override async ValueTask<int> ReadAsync(Memory<byte> into, CancellationToken cancel = default)
        {
            var n = await from.ReadAsync(into, cancel);
            if ((read += n) > MostPacked) throw new Broken("IMDb's file is far too big.");
            foreach (var b in into.Span[Math.Max(0, n - 4)..n]) Says = Says >> 8 | (uint)b << 24;
            return n;
        }

        public override Task<int> ReadAsync(byte[] buffer, int offset, int count, CancellationToken cancel) => ReadAsync(buffer.AsMemory(offset, count), cancel).AsTask();
        public override int Read(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => read; set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }

    /// <summary>What stands before the scores in movo's own file.</summary>
    sealed record Front(int Titles, DateTimeOffset LookedAt, DateTimeOffset? MadeAt, string Tag)
    {
        public const int Size = 256;
        const int Tagged = 40;
        static ReadOnlySpan<byte> Mark => "movoimd1"u8;

        /// <summary>Null when there is no file, or it isn't whole.</summary>
        public static Front? Read(SafeFileHandle? file)
        {
            if (file is null) return null;
            var b = new byte[Size];
            if (RandomAccess.Read(file, b, 0) != Size || !b.AsSpan().StartsWith(Mark)) return null;
            long At(int n) => BinaryPrimitives.ReadInt64LittleEndian(b.AsSpan(n));
            var (looked, titles, made) = (At(8), At(16), At(24));
            if (titles is < 1 or > MostTitles || RandomAccess.GetLength(file) != Size + titles * 8) return null;
            return new((int)titles, DateTimeOffset.FromUnixTimeMilliseconds(looked), made == 0 ? null : DateTimeOffset.FromUnixTimeMilliseconds(made), Encoding.ASCII.GetString(b, Tagged, Math.Min((int)b[32], Size - Tagged)));
        }

        public byte[] Bytes()
        {
            var b = new byte[Size];
            Mark.CopyTo(b);
            BinaryPrimitives.WriteInt64LittleEndian(b.AsSpan(8), LookedAt.ToUnixTimeMilliseconds());
            BinaryPrimitives.WriteInt64LittleEndian(b.AsSpan(16), Titles);
            BinaryPrimitives.WriteInt64LittleEndian(b.AsSpan(24), MadeAt?.ToUnixTimeMilliseconds() ?? 0);
            // One that doesn't fit is left out, and then movo gets the whole file each time
            if (Tag.Length <= Size - Tagged && Tag.All(c => c is > ' ' and < '\x7f')) b[32] = (byte)Encoding.ASCII.GetBytes(Tag, b.AsSpan(Tagged));
            return b;
        }

        public static void Looked(SafeFileHandle file, DateTimeOffset at)
        {
            Span<byte> b = stackalloc byte[8];
            BinaryPrimitives.WriteInt64LittleEndian(b, at.ToUnixTimeMilliseconds());
            RandomAccess.Write(file, b, 8);
        }
    }
}

public sealed class ScoreLoop : Loop
{
    readonly Imdb imdb;

    public ScoreLoop(IServiceScopeFactory scopes, ILogger<ScoreLoop> log, Imdb imdb) : base(scopes, log)
    {
        this.imdb = imdb;
        imdb.Soon = Nudge;
    }

    protected override TimeSpan Begins => TimeSpan.FromMinutes(3);
    protected override TimeSpan Every => TimeSpan.FromMinutes(15);
    public override Task Once(IServiceProvider services, CancellationToken cancel) => imdb.Look(cancel);
}
