using System.Text.Json;

namespace Movo;

/// <summary>
/// Looks after the data folder before anybody opens the database. A newer movo than last time first makes a whole copy, in "before". An older one than last
/// time puts that copy back, and what the newer one had goes to "after", so going back loses nothing either way. The same in Docker, on Windows and on a Mac.
/// <para>Every step may be the last one before the power fails. The next start goes on from there.</para>
/// </summary>
public sealed class Care : IDisposable
{
    public const string Before = "before", After = "after";
    const string Part = "before.part", Notes = "care.json", LockFile = "in-use", TurnFile = "opening";

    /// <summary>
    /// What an update doesn't copy: what belongs to this class, and what can be fetched or made again. Some of it is many gigabytes in thousands of files, and nobody could use movo until they were
    /// copied. It stays where it is on the way back too, so an older movo must be able to read what a newer one puts there, or to see that it can't.
    /// </summary>
    public static readonly IReadOnlySet<string> Leaves = new HashSet<string> { Before, After, Part, Notes, LockFile, TurnFile, "art", "backups", "log", "running", "strips", "glimpses", "play", "imdb.scores" };

    /// <summary>
    /// What it copies. The database counts on the rest: it knows the subtitles by what is in them, and some are somebody's own. It knows the archive of sites in the same way. Whatever stands in neither
    /// list is copied too, but a test asks for a decision.
    /// </summary>
    public static readonly IReadOnlySet<string> Takes = new HashSet<string> { "movo.db", "keys", "subtitles", "sites.zip", "copies", "ncore-tries.json" };

    enum Move { None, Out, In }

    sealed record Note(string Version, Move Move = Move.None);

    readonly string folder, version;
    readonly Action step;
    FileStream? held;

    /// <summary>The version that used this folder before, when this start is the first one of another version.</summary>
    public string? From { get; private set; }

    /// <summary>The version whose data is in "before".</summary>
    public string? Kept => Path.Combine(In(Before), Notes) is var note && File.Exists(note) ? Read(note).Version : null;

    Care(string folder, string version, Action? step) => (this.folder, this.version, this.step) = (folder, version, step ?? (() => { }));

    /// <summary>Throws a <see cref="Problem"/> "data" when movo can't work in this folder.</summary>
    /// <param name="step">For tests: called before every change on the disk, and may throw as if the power had failed.</param>
    public static Care Open(string folder, string version, Action? step = null)
    {
        var care = new Care(folder, version, step);
        try
        {
            care.Try();
            care.Look();
            return care;
        }
        catch (Exception e)
        {
            care.Dispose();
            if (e is UnauthorizedAccessException or IOException) throw NotOurs(folder);
            throw;
        }
    }

    void Try()
    {
        Directory.CreateDirectory(folder);
        // Not possible on some network disks, and then the disk decides who may read
        if (!OperatingSystem.IsWindows()) try { File.SetUnixFileMode(folder, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute); } catch (Exception e) when (e is UnauthorizedAccessException or IOException) { }
        foreach (var place in (string[])[folder, In("keys")])
        {
            if (!Directory.Exists(place)) continue;
            var probe = Path.Combine(place, $".try-{Ids.New()}");
            File.WriteAllText(probe, "");
            File.Delete(probe);
        }

        foreach (var file in Directory.GetFiles(folder, "movo.db*")) using (File.Open(file, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite | FileShare.Delete)) { }
        Hold(FileShare.ReadWrite);
        // What a power cut left of a note. "care.json.*" would find care.json too
        foreach (var part in Directory.GetFiles(folder, Notes + ".*.new").Where(f => DateTime.UtcNow - File.GetLastWriteTimeUtc(f) > TimeSpan.FromMinutes(1))) File.Delete(part);
    }

    void Hold(FileShare share)
    {
        held?.Dispose();
        Found(In(LockFile));
        held = new(In(LockFile), FileMode.OpenOrCreate, share is FileShare.None ? FileAccess.ReadWrite : FileAccess.Read, share);
    }

    void Look()
    {
        var last = File.Exists(In(Notes)) ? Read(In(Notes)) : null;
        if (last is null)
        {
            Write(new(version));
            return;
        }

        if (last.Version == version && last.Move is Move.None) return;
        // Nobody else may be in here while files move
        try { Hold(FileShare.None); }
        catch (IOException) { throw Busy(); }
        From = last.Version;
        if (last.Move is Move.None && Number(version) >= Number(last.Version)) Copy(last);
        else Back(last);
        Hold(FileShare.ReadWrite);
    }

    void Copy(Note last)
    {
        if (Directory.Exists(In(Part)))
        {
            Console.WriteLine("An update was stopped in the middle. movo clears away what it left, and begins again.");
            Clear(Part);
        }

        // The database first: it is what matters most, and the rest may be many small files
        var all = Items(folder).OrderByDescending(i => Path.GetFileName(i).StartsWith("movo.db", StringComparison.Ordinal)).ThenBy(i => i, StringComparer.Ordinal).SelectMany(i => Directory.Exists(i) ? Directory.GetFiles(i, "*", SearchOption.AllDirectories) : [i]).Select(f => new FileInfo(f)).ToList();
        var (size, done, said) = (all.Sum(f => f.Length), 0L, System.Diagnostics.Stopwatch.StartNew());
        if ((Drives.Room(Path.GetFullPath(folder))?.Free ?? long.MaxValue) < size + 50_000_000)
            throw new Problem("data", $"movo {version} copies its data before it changes anything, and there isn't enough room on the disk for that. Make some room, then try again.");
        // Nobody can open movo while this lasts, so its log has to say why
        Console.WriteLine(FormattableString.Invariant($"movo {version} copies its data first, {all.Count:N0} files, {size / 1e6:N0} MB. You can open movo after that."));
        Make(In(Part));
        foreach (var (file, n) in all.Select((f, n) => (f, n)))
        {
            if (said.Elapsed > TimeSpan.FromSeconds(10))
            {
                Console.WriteLine(FormattableString.Invariant($"{n:N0} of {all.Count:N0} files are copied, {done / 1e6:N0} of {size / 1e6:N0} MB."));
                said.Restart();
            }

            var to = Path.Combine(In(Part), Path.GetRelativePath(folder, file.FullName));
            Make(Path.GetDirectoryName(to)!);
            step();
            file.CopyTo(to);
            using var copy = File.Open(to, FileMode.Open, FileAccess.ReadWrite);
            copy.Flush(true);
            if (copy.Length != new FileInfo(file.FullName).Length) throw new Problem("data", $"movo {version} couldn't copy its data, so it didn't touch it. Look at the disk, then try again.");
            done += copy.Length;
        }

        Write(last, Path.Combine(In(Part), Notes));
        Clear(Before);
        step();
        Directory.Move(In(Part), In(Before));
        Write(new(version));
    }

    void Back(Note last)
    {
        var move = last.Move;
        if (move is Move.None)
        {
            var copy = Path.Combine(In(Before), Notes);
            if (!File.Exists(copy) || Number(Read(copy).Version) > Number(version))
                throw new Problem("data", $"This folder was last used by movo {last.Version}. This is {version}, and an older movo can't read what a newer one saved. Start {last.Version} or a newer one again.");
            Clear(After);
            Make(In(After));
            Write(last with { Move = move = Move.Out });
        }

        if (move is Move.Out)
        {
            foreach (var item in Items(folder)) Rename(item, Path.Combine(In(After), Path.GetFileName(item)));
            Write(last with { Move = Move.In });
        }

        if (Directory.Exists(In(Before))) foreach (var item in Items(In(Before))) Rename(item, In(Path.GetFileName(item)));
        Write(new(version));
        Clear(Before);
    }

    /// <summary>Waits until no movo uses the folder any more. After a crash of the keeper the movo it left behind needs a moment to finish.</summary>
    public static void Free(string folder, TimeSpan patience)
    {
        var path = Path.Combine(folder, LockFile);
        for (var end = DateTime.UtcNow + patience; File.Exists(path); Thread.Sleep(200))
        {
            try { using (new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) return; }
            catch (UnauthorizedAccessException) { return; }
            catch (IOException) { if (DateTime.UtcNow > end) throw Busy(); }
        }
    }

    /// <summary>
    /// One after the other: whoever comes while another movo makes or takes over the data here waits until that one is done. "movo new-password owner" can come at the same moment as the very
    /// first start. Null when the folder can't be used, because <see cref="Open"/> says that better.
    /// </summary>
    public static IDisposable? Turn(string folder, Action<string>? say = null, TimeSpan? patience = null)
    {
        var (path, clock, said) = (Path.Combine(folder, TurnFile), System.Diagnostics.Stopwatch.StartNew(), false);
        for (;; Thread.Sleep(50))
        {
            try
            {
                Directory.CreateDirectory(folder);
                Found(path);
                return new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
            }
            // Only this one says that somebody else has it: on Linux, on a Mac and on Windows
            catch (IOException e) when (e.HResult is 11 or 35 or unchecked((int)0x80070020)) { }
            catch (Exception e) when (e is UnauthorizedAccessException or IOException) { return null; }

            if (clock.Elapsed > (patience ?? TimeSpan.FromMinutes(10))) throw Busy();
            if (said || clock.Elapsed < TimeSpan.FromSeconds(3)) continue;
            said = true;
            (say ?? Console.WriteLine)("Another movo is opening this folder right now. This one goes on as soon as that is done.");
        }
    }

    /// <summary>Makes an empty file and lets go of it. A lock on a file counts for everybody only when it was there before (<see cref="Stays"/>).</summary>
    static void Found(string path)
    {
        if (!File.Exists(path)) using (new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.ReadWrite | FileShare.Delete)) { }
    }

    static Problem Busy() => new("data", "Another movo still uses this folder. Stop that one, then try again.");

    /// <summary>The copies hold keys and password hashes, so each one goes once it is old enough that nobody needs it.</summary>
    public void Forget(string which, TimeSpan age)
    {
        if (Directory.Exists(In(which)) && DateTime.UtcNow - Directory.GetLastWriteTimeUtc(In(which)) >= age) Clear(which);
    }

    string In(string name) => Path.Combine(folder, name);

    static IReadOnlyList<string> Items(string folder) => [.. Directory.GetFileSystemEntries(folder).Where(i => !Leaves.Contains(Path.GetFileName(i)) && !Path.GetFileName(i).StartsWith(".try-", StringComparison.Ordinal) && !Path.GetFileName(i).StartsWith(Notes + ".", StringComparison.Ordinal))];

    void Rename(string from, string to)
    {
        step();
        if (Directory.Exists(from)) Directory.Move(from, to);
        else File.Move(from, to);
    }

    static void Make(string path)
    {
        if (OperatingSystem.IsWindows()) Directory.CreateDirectory(path);
        else Directory.CreateDirectory(path, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
    }

    void Clear(string name)
    {
        step();
        if (Directory.Exists(In(name))) Directory.Delete(In(name), true);
    }

    static Note Read(string path) => JsonSerializer.Deserialize<Note>(File.ReadAllText(path), Json.Options)!;

    void Write(Note note, string? path = null)
    {
        path ??= In(Notes);
        step();
        // A name of its own: movo and "movo new-password owner" can both be the first in a new folder
        var part = $"{path}.{Ids.New()}.new";
        using (var file = File.Create(part))
        {
            JsonSerializer.Serialize(file, note, Json.Options);
            file.Flush(true);
        }

        step();
        File.Move(part, path, true);
        // movo 0.1.0 deletes this note when it is older than a minute, and then doesn't know that a newer one was here. So for 0.1.0 it never gets old
        try { File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddYears(10)); } catch (Exception e) when (e is UnauthorizedAccessException or IOException) { }
    }

    static Version Number(string version) => System.Version.TryParse(version.Split('-', '+')[0], out var n) ? n : new(0, 0);

    /// <summary>Nobody is signed in when this is read, so it says no more than how to put it right.</summary>
    static Problem NotOurs(string folder) => new("data", Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true"
        ? $"The folder ./movo belongs to another user, so movo can't create its database there. Run this on the server, then try again.\n\nsudo chown -R {Id("Uid")}:{Id("Gid")} ./movo"
        : $"movo isn't allowed to write to {folder}. Open the folder's permissions, allow the service called movo to change it, then try again.");

    static string Id(string which) => File.Exists("/proc/self/status") ? File.ReadLines("/proc/self/status").First(l => l.StartsWith(which + ":", StringComparison.Ordinal)).Split('\t')[1] : "1000";

    public void Dispose() => held?.Dispose();
}
