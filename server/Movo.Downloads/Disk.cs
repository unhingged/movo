using System.Buffers;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading.Channels;
using Microsoft.Win32.SafeHandles;

namespace Movo.Downloads;

/// <summary>What movo does with files. Nothing here overwrites or deletes something by accident: every call says what it expects to find.</summary>
public static partial class Disk
{
    /// <summary>For tests: this folder counts as another disk than everything else.</summary>
    public static readonly AsyncLocal<string?> OtherDisk = new();

    /// <summary>For tests: this folder is on the same disk as everything else, and still apart, as with a line of its own in a compose file.</summary>
    public static readonly AsyncLocal<string?> OtherLine = new();

    /// <summary>For tests: every look gives a file another number, as a computer does that keeps forgetting its files.</summary>
    public static readonly AsyncLocal<StrongBox<long>?> Forgets = new();

    static bool Apart(string a, string b) => new[] { OtherDisk.Value, OtherLine.Value }.OfType<string>().Any(other => Inside(a, other) != Inside(b, other));

    // Two questions with two answers. "Are these two paths one file right now?" is Number. "Is this still the file from before?" is Stamp, and only that one is saved

    static long Next => Forgets.Value is { } n ? Interlocked.Increment(ref n.Value) : 0;

    /// <summary>
    /// Which file this is right now: its disk, its number there, its size and its time. Docker Desktop forgets a file when its memory gets tight, and gives it another number at the next look.
    /// So this is only for looks right after each other. It is never saved, and never kept while something else happens.
    /// </summary>
    public static string? Number(string path) => Number(path, Next);

    static string? Number(string path, long look)
    {
        if (!File.Exists(path)) return null;
        if (OperatingSystem.IsWindows())
        {
            using var file = File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return GetFileInformationByHandle(file, out var w) ? $"{w.Volume:x}:{w.IndexHigh:x}{w.IndexLow:x8}:{w.SizeHigh:x}{w.SizeLow:x8}:{w.Written:x}" : null;
        }

        return Stat(path, out var s) == 0 ? $"{s.Dev:x}:{s.Ino + look:x}:{s.Size:x}:{s.MTime:x}.{s.MTimeNsec:x}" : null;
    }

    /// <summary>Whether two paths lead to one file. The first one is looked at again after the second, in case it was forgotten right in between.</summary>
    public static bool SameFile(string a, string b)
    {
        var look = Next;
        return Number(a, look) is { } x && Number(b, look) is { } y && (x == y || y == Number(a, look));
    }

    /// <summary>
    /// What a file looks like: its size, its time and a sample of what is in it. It stays the same when the file gets another name, when the computer forgot it, and when movo or the disk starts again. Null when there is no such file.
    /// </summary>
    public static string? Stamp(string path) => Seen(path, true);

    /// <summary>Only size and time, for a page that looks at hundreds of files.</summary>
    public static string? Glance(string path) => Seen(path, false);

    static string? Seen(string path, bool sample)
    {
        if (!File.Exists(path)) return null;
        try
        {
            using var file = File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return $"{RandomAccess.GetLength(file):x}:{File.GetLastWriteTimeUtc(file).Ticks:x}:{(sample ? Sample(file) : "")}";
        }
        // movo may rename a file that it isn't allowed to read, and never delete it
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return File.Exists(path) && new FileInfo(path) is var f ? $"{f.Length:x}:{f.LastWriteTimeUtc.Ticks:x}:" : null; }
    }

    /// <summary>
    /// Whether this is still the file with that stamp. Size and time are enough, and when only the time differs the sample decides: some disks round times when they are connected again, and
    /// some tools touch them. Sure: the sample has to fit in any case.
    /// </summary>
    public static bool Fits(string path, string? stamp, bool sure = false)
    {
        if (stamp?.Split(':') is not [var size, var time, var sample]) return false;
        if (!sure && Glance(path) == $"{size}:{time}:") return true;
        return sample.Length > 0 && Stamp(path)?.Split(':') is [var a, _, var b] && (a, b) == (size, sample);
    }

    /// <summary>The start, the end and seven places in between, of 64 KB each. A small file is read whole.</summary>
    static string Sample(SafeFileHandle file)
    {
        const int Piece = 64 << 10, Pieces = 9;
        var size = RandomAccess.GetLength(file);
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var buffer = ArrayPool<byte>.Shared.Rent(Piece);
        try
        {
            for (var n = 0; n < Pieces; n++)
            {
                var at = size <= Piece * Pieces ? (long)n * Piece : n == Pieces - 1 ? size - Piece : size / (Pieces - 1) * n;
                for (int got = 0, more; got < Piece && (more = RandomAccess.Read(file, buffer.AsSpan(got, Piece - got), at + got)) > 0; got += more) hash.AppendData(buffer, got, more);
            }
        }
        finally { ArrayPool<byte>.Shared.Return(buffer); }

        return Convert.ToHexStringLower(hash.GetHashAndReset())[..32];
    }

    /// <summary>
    /// Takes one name of a file away, when the other still leads to it afterwards. Two paths can be one name: other upper and lower case on a Mac or on
    /// Windows, or a link to the folder. Then it would be the only one, so it is put back. Aside is where it waits, in the same folder.
    /// </summary>
    public static bool LetGo(string path, string other, string aside)
    {
        File.Move(path, aside);
        if (SameFile(aside, other))
        {
            File.Delete(aside);
            return true;
        }

        File.Move(aside, path);
        return false;
    }

    /// <summary>Deletes a file only when it is still the one that is meant, down to the sample. When somebody put another file or a link in its place, that isn't movo's, and it stays.</summary>
    public static bool Delete(string path, string? stamp)
    {
        if (new FileInfo(path) is not { Exists: true, LinkTarget: null } file || !Fits(path, stamp, sure: true)) return false;
        file.Delete();
        return true;
    }

    /// <summary>Waits until a file and its name are really on the disk. Only then may another one be deleted because of it: a disk may write the two in any order.</summary>
    public static void Settle(string path)
    {
        if (OperatingSystem.IsWindows()) return;
        using (var file = File.OpenHandle(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) RandomAccess.FlushToDisk(file);
        // Some disks in a network can't do this for a folder. 5 is a broken disk, 28 a full one
        if (open(Path.GetDirectoryName(path)!, 0) is var folder and >= 0)
            try { if (fsync(folder) != 0 && Marshal.GetLastPInvokeError() is 5 or 28) throw new IOException($"The disk can't keep {path}."); }
            finally { close(folder); }
    }

    /// <summary>The same for the folder of a copied disc: the names and sizes of the disc's own files, and a sample of the largest. A picture or a note next to them changes nothing.</summary>
    public static string? FolderStamp(string path)
    {
        if (!Directory.Exists(path)) return null;
        var all = new DirectoryInfo(path).EnumerateFiles("*", Whole).Select(f => (Name: Path.GetRelativePath(path, f.FullName).Replace('\\', '/'), f.Length, f.FullName)).ToArray();
        if (all.Where(f => f.Name.Split('/')[..^1].Any(Filing.IsDisc)).ToArray() is { Length: > 0 } disc) all = disc;
        var names = string.Join('\n', all.OrderBy(f => f.Name, StringComparer.Ordinal).Select(f => $"{f.Name}:{f.Length}"));
        return Ids.Hash($"{names}\n{(all.Length == 0 ? "" : Stamp(all.MaxBy(f => (f.Length, f.Name)).FullName)?.Split(':')[^1])}");
    }

    static readonly EnumerationOptions Whole = new() { RecurseSubdirectories = true, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.ReparsePoint };

    /// <summary>When this file came to this disk, as well as anybody can tell.</summary>
    public static DateTimeOffset Came(string path) => File.GetCreationTimeUtc(path) is var made && File.GetLastWriteTimeUtc(path) is var written && made > written ? made : written;

    public static async Task<bool> SameContent(string a, string b, CancellationToken cancel) =>
        File.Exists(a) && File.Exists(b) && new FileInfo(a).Length == new FileInfo(b).Length && await Sum(a, cancel: cancel) == await Sum(b, cancel: cancel);

    /// <summary>Gives a file a second name. False when that can't be done here: another disk, or a file system without links.</summary>
    public static bool Link(string from, string to)
    {
        if (File.Exists(to)) throw new IOException($"There is a file at {to} already.");
        if (Apart(from, to)) return false;
        return OperatingSystem.IsWindows() ? CreateHardLink(to, from, 0) : link(from, to) == 0;
    }

    /// <summary>Whether a file in one folder can get a second name in the other. Tried for real, because two folders of one disk can still be apart in Docker.</summary>
    public static bool CanLink(string from, string to)
    {
        var a = Path.Combine(from, $".movo-test-{Ids.New()}");
        var b = Path.Combine(to, $".movo-test-{Ids.New()}");
        try
        {
            File.WriteAllBytes(a, [1]);
            return Link(a, b) && SameFile(a, b);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return false; }
        finally { Forget(a); Forget(b); }
    }

    /// <summary>Whether a link lies on the way from a folder to something in it, the end included.</summary>
    public static bool Linked(string path, string root)
    {
        for (var at = path; at is not null && Inside(at, root) && !Inside(root, at); at = Path.GetDirectoryName(at)) if (new FileInfo(at).LinkTarget is not null) return true;
        return false;
    }

    /// <summary>Whether a file can move into a folder without being copied.</summary>
    public static bool OneDisk(string file, string folder) => Path.GetDirectoryName(file) is { } from && CanMove(from, folder);

    static bool CanMove(string from, string to)
    {
        if (Apart(from, to)) return false;
        if (OperatingSystem.IsWindows()) return string.Equals(Path.GetPathRoot(from), Path.GetPathRoot(to), StringComparison.OrdinalIgnoreCase);
        return Stat(from, out var a) == 0 && Stat(to, out var b) == 0 && a.Dev == b.Dev;
    }

    /// <summary>
    /// Which disk a folder is on. Sure: the system knows it as a disk of its own, so another number is another disk. Folders that Docker shares from Windows or a Mac, disks in
    /// the network, and those that share one room between them get numbers that say less. Null when nobody can tell.
    /// </summary>
    public static (string Number, bool Sure)? Which(string folder)
    {
        if (OtherDisk.Value is { } other && Inside(folder, other)) return ("other", true);
        if (OperatingSystem.IsWindows()) return Path.GetPathRoot(Path.GetFullPath(folder)) is { Length: > 0 } root ? (root.ToUpperInvariant(), root.Length <= 3) : null;
        // A disk without a driver of its own has the first number 0
        return Stat(folder, out var s) == 0 ? ($"{s.Dev:x}", OperatingSystem.IsLinux() && (s.Dev >> 8 & 0xfff | s.Dev >> 32 & ~0xfff) != 0) : null;
    }

    /// <summary>A second file that takes no time and no room, where the file system can do that. False when it can't, and then there is nothing.</summary>
    public static bool Clone(string from, string to)
    {
        if (Apart(from, to) || OperatingSystem.IsWindows()) return false;
        if (OperatingSystem.IsMacOS()) { if (clonefile(from, to, 0) != 0) return false; }
        else
        {
            const uint FiClone = 0x40049409;
            using var source = File.OpenHandle(from, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            bool done;
            using (var target = File.OpenHandle(to, FileMode.CreateNew, FileAccess.Write, FileShare.None)) done = ioctl(target, FiClone, source) == 0;
            if (!done) { Forget(to); return false; }
        }

        Settle(to);
        return true;
    }

    /// <summary>
    /// How much is read at once, and how many such pieces there are at most, being read, waiting and being written. Two are on their way to the disk at most, and every answer of movo waits
    /// behind them. Measured on a disk with 20 MB a second: 0.2 s with these, 0.4 s with pieces of 4 MB. Much smaller ones would only send a disk with heads to and fro.
    /// </summary>
    const int Piece = 2 << 20, Pieces = 8;

    /// <summary>
    /// Copies and writes it through to the disk. Gives back the <see cref="Sum"/> of what it read. Compare: reads the copy again right away, and one that differs is removed. Without that, whoever
    /// calls it compares later, and until then keeps the first one. Each hears of every piece that was written or compared, and can hold up the next one.
    /// </summary>
    public static async Task<string> Copy(string from, string to, Func<long, CancellationToken, ValueTask>? each = null, bool compare = true, CancellationToken cancel = default)
    {
        // Outside the try: when a file is there already, it isn't movo's to remove
        await using var source = Open(from, FileMode.Open, FileAccess.Read);
        var target = Open(to, FileMode.CreateNew, FileAccess.Write);
        try
        {
            var (size, was) = (source.Length, Stamp(from));
            string sum;
            await using (target)
            {
                sum = await Pour(source, target, each, cancel);
                target.Flush(flushToDisk: true);
            }

            // Half of it can be from before a change, and half from after
            if (new FileInfo(to).Length != size || File.Exists(from) && !Fits(from, was)) throw new IOException($"{from} changed while movo copied it.");
            if (compare && await Sum(to, each, cancel) != sum) throw new IOException($"The copy at {to} isn't the same as the file it came from.");
            return sum;
        }
        catch
        {
            Forget(to);
            throw;
        }
    }

    static FileStream Open(string path, FileMode mode, FileAccess access) => new(path, new FileStreamOptions { Mode = mode, Access = access, Share = access is FileAccess.Read ? FileShare.ReadWrite | FileShare.Delete : FileShare.None, BufferSize = 0, Options = FileOptions.Asynchronous | FileOptions.SequentialScan });

    /// <summary>Reads the next piece while the last one is written. A folder that Docker shares takes its time for every answer, and like this the two don't wait for each other.</summary>
    static async Task<string> Pour(FileStream source, FileStream target, Func<long, CancellationToken, ValueTask>? each, CancellationToken cancel)
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        using var stop = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        var (empty, full) = (Channel.CreateUnbounded<byte[]>(), Channel.CreateUnbounded<(byte[] Piece, int Size)>());
        for (var n = 0; n < Pieces; n++) empty.Writer.TryWrite(GC.AllocateUninitializedArray<byte>((int)Math.Clamp(source.Length, 1, Piece)));
        // The one that writes comes first: when it fails, the other one only stops because of it
        await Task.WhenAll(Write(), Read());
        return Convert.ToHexStringLower(hash.GetHashAndReset());

        async Task Read()
        {
            try
            {
                while (true)
                {
                    var piece = await empty.Reader.ReadAsync(stop.Token);
                    var size = await source.ReadAtLeastAsync(piece, piece.Length, throwOnEndOfStream: false, stop.Token);
                    if (size == 0) return;
                    hash.AppendData(piece, 0, size);
                    full.Writer.TryWrite((piece, size));
                }
            }
            finally { full.Writer.Complete(); }
        }

        async Task Write()
        {
            try
            {
                var writeout = new Writeout(Piece);
                await foreach (var (piece, size) in full.Reader.ReadAllAsync(stop.Token))
                {
                    await target.WriteAsync(piece.AsMemory(0, size), stop.Token);
                    writeout.Wrote(target.SafeFileHandle, target.Length);
                    empty.Writer.TryWrite(piece);
                    if (each is not null) await each(size, stop.Token);
                }
            }
            catch { await stop.CancelAsync(); throw; }
        }
    }

    /// <summary>Reads a file to its last byte, from the disk and not from what the computer still remembers of it. Two files with the same sum are the same.</summary>
    public static async Task<string> Sum(string path, Func<long, CancellationToken, ValueTask>? each = null, CancellationToken cancel = default)
    {
        await using var file = Open(path, FileMode.Open, FileAccess.Read);
        if (OperatingSystem.IsLinux()) posix_fadvise(file.SafeFileHandle, 0, 0, 4);
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var piece = GC.AllocateUninitializedArray<byte>((int)Math.Clamp(file.Length, 1, Piece));
        for (int size; (size = await file.ReadAtLeastAsync(piece, piece.Length, throwOnEndOfStream: false, cancel)) > 0;)
        {
            hash.AppendData(piece, 0, size);
            if (each is not null) await each(size, cancel);
        }

        return Convert.ToHexStringLower(hash.GetHashAndReset());
    }

    /// <summary>Removes a file of movo's own, such as a test file or half a copy.</summary>
    public static void Forget(string path)
    {
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>Free bytes on the disk this folder is on, or would be on. Null when nobody can tell.</summary>
    public static long? Free(string? folder)
    {
        try { return Nearest(folder) is { } there ? Drives.Room(there)?.Free : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    public static long? Total(string? folder)
    {
        try { return Nearest(folder) is { } there ? Drives.Room(there)?.Total : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException) { return null; }
    }

    /// <summary>The folder itself, or the closest one above it that is there. A path on a disk that isn't connected gives null when even its root is missing.</summary>
    public static string? Nearest(string? folder)
    {
        while (!string.IsNullOrEmpty(folder) && !Directory.Exists(folder)) folder = Path.GetDirectoryName(folder);
        return string.IsNullOrEmpty(folder) ? null : folder;
    }

    /// <summary>Why movo can't put files here, or null when it can.</summary>
    public static string? WhyNot(string folder)
    {
        if (!Directory.Exists(folder)) return "gone";
        var file = Path.Combine(folder, $".movo-test-{Ids.New()}");
        try
        {
            File.WriteAllBytes(file, [1]);
            return null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return "locked"; }
        finally { Forget(file); }
    }

    /// <summary>Whether a path is this folder or lies in it. Both are whole paths of this computer.</summary>
    public static bool Inside(string path, string folder)
    {
        var (a, b) = (Path.TrimEndingDirectorySeparator(Path.GetFullPath(path)), Path.TrimEndingDirectorySeparator(Path.GetFullPath(folder)));
        var way = OperatingSystem.IsLinux() ? StringComparison.Ordinal : StringComparison.OrdinalIgnoreCase;
        return a.Equals(b, way) || a.StartsWith(Path.EndsInDirectorySeparator(b) ? b : b + Path.DirectorySeparatorChar, way);
    }

    public static bool SameFolder(string a, string b) => Inside(a, b) && Inside(b, a);

    // .NET itself reads the number of a file through this function, the same way on Linux and on a Mac
    [StructLayout(LayoutKind.Sequential)]
    struct FileStatus
    {
        public int Flags; public int Mode; public uint Uid; public uint Gid; public long Size;
        public long ATime; public long ATimeNsec; public long MTime; public long MTimeNsec; public long CTime; public long CTimeNsec; public long BirthTime; public long BirthTimeNsec;
        public long Dev; public long RDev; public long Ino; public uint UserFlags;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct WindowsFile
    {
        public uint Attributes; public long Created; public long Accessed; public long Written; public uint Volume; public uint SizeHigh; public uint SizeLow; public uint Links; public uint IndexHigh; public uint IndexLow;
    }

    [LibraryImport("libSystem.Native", EntryPoint = "SystemNative_Stat", StringMarshalling = StringMarshalling.Utf8, SetLastError = true)]
    private static partial int Stat(string path, out FileStatus status);

    [LibraryImport("libc", StringMarshalling = StringMarshalling.Utf8, SetLastError = true)]
    private static partial int link(string from, string to);

    [LibraryImport("libc", StringMarshalling = StringMarshalling.Utf8, SetLastError = true)]
    private static partial int open(string path, int flags);

    [LibraryImport("libc", SetLastError = true)]
    private static partial int fsync(int file);

    [LibraryImport("libc")]
    private static partial int close(int file);

    [LibraryImport("libc", StringMarshalling = StringMarshalling.Utf8)]
    private static partial int clonefile(string from, string to, int flags);

    [LibraryImport("libc")]
    private static partial int ioctl(SafeFileHandle file, nuint what, SafeFileHandle with);

    [LibraryImport("libc")]
    private static partial int posix_fadvise(SafeFileHandle file, long from, long size, int advice);

    [LibraryImport("kernel32", EntryPoint = "CreateHardLinkW", StringMarshalling = StringMarshalling.Utf16, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool CreateHardLink(string to, string from, nint nothing);

    [LibraryImport("kernel32", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool GetFileInformationByHandle(SafeFileHandle file, out WindowsFile information);
}
