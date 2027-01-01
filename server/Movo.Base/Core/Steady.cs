using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace Movo;

/// <summary>
/// For whoever writes a large file. What a program writes stays in memory at first, and when the database then saves a single change, Linux writes out all of it before that change is safe. Measured
/// on a disk with 20 MB a second: 2 ms for a change, and 15 s while 300 MB were written beside it. All that time nobody else can save anything. So a large file leaves the memory in small pieces.
/// It isn't safe from a power cut by that, whoever needs this still flushes at the end. In return it costs almost nothing, also where a real flush takes half a second. Other systems don't need it.
/// </summary>
public sealed class Writeout
{
    const long Piece = 4 << 20;
    const uint Wait = 1, Begin = 2, Done = 4;
    long before, at;

    /// <summary>Says now and then how long the file is by now. The newest piece begins to leave, and this waits until the one before it is gone, so at most two of them lie in memory.</summary>
    public void Wrote(SafeFileHandle file, long length)
    {
        if (!OperatingSystem.IsLinux() || length - at < Piece) return;
        Out(file, at, length - at, Begin);
        if (at > before) Out(file, before, at - before, Wait | Begin | Done);
        (before, at) = (at, length);
    }

    /// <summary>A whole file that is there already. Comes back when it is out of the memory.</summary>
    public static void All(string path)
    {
        using var file = Beside(path);
        if (file is not null) Out(file, 0, 0, Wait | Begin | Done);
    }

    /// <summary>A file that somebody else writes, such as SQLite. .NET would put a lock on it, and that can stand in the way of theirs. Null when it isn't there, and where nobody needs it.</summary>
    public static SafeFileHandle? Beside(string path) => OperatingSystem.IsLinux() && Open(path, CloseOnExec) is var file and >= 0 ? new(file, true) : null;

    const int CloseOnExec = 0x80000;

    [DllImport("libc", EntryPoint = "open")]
    static extern int Open([MarshalAs(UnmanagedType.LPUTF8Str)] string path, int how);

    // It only makes others quicker, so nothing is lost where a disk in the network can't do it
    [DllImport("libc", EntryPoint = "sync_file_range")]
    static extern int Out(SafeFileHandle file, long from, long size, uint how);
}

/// <summary>A new file that is written in such pieces by itself.</summary>
public sealed class Steady(string path) : FileStream(path, FileMode.Create, FileAccess.ReadWrite, FileShare.Read, 1 << 16, FileOptions.Asynchronous)
{
    readonly Writeout writeout = new();

    // FileStream sends the other ways of writing through these two when somebody builds on it
    public override void Write(byte[] buffer, int offset, int count) { base.Write(buffer, offset, count); writeout.Wrote(SafeFileHandle, Length); }
    public override async Task WriteAsync(byte[] buffer, int offset, int count, CancellationToken cancel) { await base.WriteAsync(buffer, offset, count, cancel); writeout.Wrote(SafeFileHandle, Length); }
}
