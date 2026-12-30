using Movo;
using System.Runtime.InteropServices;
using System.Text;

namespace Staging;

/// <summary>What a world has for itself: disks that are empty again after a reset, a network without a way out, and any amount of free space.</summary>
static class Machine
{
    const ulong Lazy = 2;

    [DllImport("libc", SetLastError = true)] static extern int mount(string from, string to, string kind, ulong flags, string options);
    [DllImport("libc", SetLastError = true)] static extern int umount2(string at, int flags);
    [DllImport("libc", SetLastError = true)] static extern int socket(int family, int type, int protocol);
    [DllImport("libc", SetLastError = true)] static extern int ioctl(int file, ulong what, byte[] about);
    [DllImport("libc")] static extern int close(int file);
    [DllImport("/var/stage/free.so")] static extern void stage_room(int i, string path, ulong free, ulong total);
    [DllImport("/var/stage/free.so")] static extern unsafe void stage_used(delegate* unmanaged<int, ulong> count);

    static readonly List<string> rooms = [];
    static readonly Dictionary<string, (double Free, double Total)> says = [];

    static unsafe Machine()
    {
        stage_used(&Used);
        // movo asks the C library itself how much is free, which would go past free.c. The program's own handle looks through everything loaded, and free.c comes first there
        NativeLibrary.SetDllImportResolver(typeof(Drives).Assembly, (name, _, _) => name == "libc" ? NativeLibrary.GetMainProgramHandle() : 0);
    }

    /// <summary>What the files on a disk say they have. A file with two names counts once.</summary>
    [UnmanagedCallersOnly]
    static ulong Used(int i)
    {
        try
        {
            var seen = new HashSet<string>();
            ulong sum = 0;
            var all = new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint, IgnoreInaccessible = true };
            foreach (var f in new DirectoryInfo(rooms[i]).EnumerateFiles("*", all))
                if (Movo.Downloads.Disk.Number(f.FullName) is { } number && seen.Add(number)) sum += (ulong)f.Length;
            return sum;
        }
        // A file or the whole disk may go while this counts
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentOutOfRangeException) { return 0; }
    }


    /// <summary>A new, empty disk in this place. What was there is gone.</summary>
    public static void Disk(string at)
    {
        Gone(at);
        Directory.CreateDirectory(at);
        if (mount("stage", at, "tmpfs", 0, "size=64g,mode=755") != 0) throw new IOException($"{at} couldn't be made: {Marshal.GetLastPInvokeErrorMessage()}");
    }

    /// <summary>Nobody can write there any more, or everybody can again.</summary>
    public static void Lock(string at, bool on)
    {
        const ulong again = 32, readOnly = 1;
        if (mount("stage", at, "tmpfs", again | (on ? readOnly : 0), "") != 0) throw new IOException($"{at} couldn't be changed: {Marshal.GetLastPInvokeErrorMessage()}");
    }

    /// <summary>The same for one folder of a disk. It is laid over itself, so nothing in it moves, and taken away again when it opens.</summary>
    public static void Shut(string at, bool on)
    {
        const ulong bind = 4096, again = 32, readOnly = 1;
        if (on == Mounted(at)) return;
        if (on ? mount(at, at, "none", bind, "") != 0 || mount("none", at, "none", bind | again | readOnly, "") != 0 : umount2(at, (int)Lazy) != 0) throw new IOException($"{at} couldn't be changed: {Marshal.GetLastPInvokeErrorMessage()}");
    }

    /// <summary>movo's own image runs as user 1000, and movo says that number. A world has to be root, because it makes disks.</summary>
    public static void User()
    {
        var (self, told) = ($"/proc/{Environment.ProcessId}/status", $"/tmp/status-{Environment.ProcessId}");
        File.WriteAllLines(told, File.ReadLines(self).Select(l => l.StartsWith("Uid:") || l.StartsWith("Gid:") ? $"{l[..4]}\t1000\t1000\t1000\t1000" : l).ToList());
        const ulong bind = 4096;
        mount(told, self, "none", bind, "");
    }

    public static void Gone(string at) => umount2(at, (int)Lazy);

    public static bool Mounted(string at) => File.ReadLines("/proc/self/mountinfo").Any(l => l.Split(' ')[4] == at);

    /// <summary>How much is free there from now on, in GB.</summary>
    public static void Room(string at, double free, double total)
    {
        if (!rooms.Contains(at)) rooms.Add(at);
        says[at] = (free, total);
        stage_room(rooms.IndexOf(at), at, (ulong)(free * 1e9), (ulong)(total * 1e9));
    }

    /// <summary>The files that are there now belong to what each disk says. Only what changes from here on counts.</summary>
    public static void Level() { foreach (var at in rooms) Room(at, says[at].Free, says[at].Total); }

    public static void NoRooms()
    {
        for (var i = 0; i < rooms.Count; i++) stage_room(i, "", 0, 0);
        rooms.Clear();
    }

    /// <summary>This world's network has only itself in it. It answers as localhost and as the server at home, 192.168.1.20.</summary>
    public static void Network()
    {
        var s = socket(2, 2, 0);
        try
        {
            Up("lo");
            Address("lo:1", 0x8916, 192, 168, 1, 20);
            Address("lo:1", 0x891c, 255, 255, 255, 255);
        }
        finally { close(s); }

        byte[] Named(string name) { var b = new byte[40]; Encoding.ASCII.GetBytes(name).CopyTo(b, 0); return b; }
        void Up(string name)
        {
            var b = Named(name);
            // Read the flags, then add "up" and "running"
            if (ioctl(s, 0x8913, b) != 0) throw Failed();
            b[16] |= 0x41;
            if (ioctl(s, 0x8914, b) != 0) throw Failed();
        }

        void Address(string name, ulong what, params byte[] ip)
        {
            var b = Named(name);
            b[16] = 2;
            ip.CopyTo(b, 20);
            if (ioctl(s, what, b) != 0) throw Failed();
        }

        static IOException Failed() => new($"The world's network couldn't be made: {Marshal.GetLastPInvokeErrorMessage()}");
    }
}
