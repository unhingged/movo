using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.Text;

namespace Movo.Play;

/// <summary>
/// Starts ffmpeg and ffprobe, which are separate programs. Every argument goes as one item of a list, so no name of a file can become an option or a command. Knows every one that runs, and
/// ends them all with movo. Should movo itself be ended by force, nobody reads what they write any more, and then they end by themselves.
/// </summary>
sealed class Programs : IDisposable
{
    readonly ConcurrentDictionary<int, Process> running = new();
    readonly string ffmpeg, ffprobe;
    readonly ILogger<Programs> log;
    readonly Shelf shelf;
    volatile bool over;

    public Programs(IConfiguration settings, IHostApplicationLifetime life, Shelf shelf, ILogger<Programs> log)
    {
        (ffmpeg, ffprobe, this.shelf, this.log) = (settings["Play:Ffmpeg"] ?? "ffmpeg", settings["Play:Ffprobe"] ?? "ffprobe", shelf, log);
        life.ApplicationStopping.Register(Dispose);
    }

    public int Running => running.Count;

    /// <summary>What every call begins with. Only files, never an address: a file that names others can't make ffmpeg go there.</summary>
    static readonly string[] Quiet = ["-hide_banner", "-loglevel", "error", "-nostdin"];
    static readonly string[] OnlyFiles = ["-protocol_whitelist", "file"];

    /// <summary>The kind of file is said, not guessed. A playlist called Film.mkv is then only a broken Matroska file. An mp4 may say that its pictures lie in another file, and that isn't followed.</summary>
    public static string[] In(string path, string form) => [.. OnlyFiles, .. form is "mov" ? (string[])["-enable_drefs", "0"] : [], "-f", form, "-i", "file:" + Path.GetFullPath(path)];

    /// <summary>The film comes from movo, through a pipe.</summary>
    public static readonly string[] Given = ["-protocol_whitelist", "pipe", "-f", "matroska", "-i", "pipe:0"];

    public Running Ffmpeg(IEnumerable<string> arguments, bool gently = false, Giving? film = null) => Start(ffmpeg, [.. Quiet, .. arguments], gently, film);

    /// <summary>What it says, or null when it fails or takes too long.</summary>
    public async Task<string?> Ffprobe(string path, string form, IEnumerable<string> what, TimeSpan patience, CancellationToken cancel) =>
        await Said(ffprobe, ["-hide_banner", "-loglevel", "error", .. what, "-of", "json", .. In(path, form)], patience, cancel);

    /// <summary>Time and marks of every picture in a file, one in a line.</summary>
    public Running Packets(string path, string form, int index) => Start(ffprobe, ["-hide_banner", "-loglevel", "error", "-select_streams", $"{index}", "-show_entries", "packet=pts_time,flags", "-of", "csv=p=0", .. In(path, form)], false);

    public Task<string?> Ask(IEnumerable<string> arguments, TimeSpan patience, CancellationToken cancel) => Said(ffmpeg, ["-hide_banner", "-nostdin", .. arguments], patience, cancel);

    /// <summary>
    /// All that ffmpeg writes, for work nobody has asked for. Null when it takes too long, and empty when it fails. Never more than most, whatever a file makes ffmpeg write. Trouble gets the last
    /// thing it said, and about is the path that may not stand in there.
    /// </summary>
    public async Task<byte[]?> Quietly(IEnumerable<string> arguments, long most, TimeSpan patience, string about, Action<string> trouble, CancellationToken cancel)
    {
        using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        time.CancelAfter(patience);
        await using var one = Ffmpeg(arguments, true);
        using var all = new MemoryStream();
        try
        {
            var part = new byte[81920];
            for (int n; all.Length <= most && (n = await one.Out.ReadAsync(part, time.Token)) > 0;) all.Write(part, 0, n);
            if (await one.Ended(time.Token) == 0) return all.ToArray();
            trouble(one.Trouble(about));
            return [];
        }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { return null; }
    }

    async Task<string?> Said(string program, IReadOnlyList<string> arguments, TimeSpan patience, CancellationToken cancel)
    {
        using var time = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        time.CancelAfter(patience);
        await using var one = Start(program, arguments, false);
        try
        {
            using var reader = new StreamReader(one.Out, Encoding.UTF8);
            var said = await reader.ReadToEndAsync(time.Token);
            return await one.Ended(time.Token) == 0 ? said : null;
        }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { return null; }
    }

    Running Start(string program, IReadOnlyList<string> arguments, bool gently, Giving? film = null)
    {
        if (over) throw new OperationCanceledException("movo is stopping.");
        var how = new ProcessStartInfo(program) { RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = film is not null, UseShellExecute = false, CreateNoWindow = true };
        foreach (var one in arguments) how.ArgumentList.Add(one);
        // The tables for colours lie there
        if (Directory.Exists(shelf.Folder)) how.WorkingDirectory = shelf.Folder;
        Process process;
        try { process = Process.Start(how)!; }
        catch (Win32Exception) { throw new Problem("ffmpeg", "movo needs the program ffmpeg to play films, and it isn't there. The Docker image brings it. Without Docker, install ffmpeg and start movo again."); }

        running[process.Id] = process;
        // Films shouldn't slow down everything else on this computer
        if (gently)
            try { process.PriorityClass = ProcessPriorityClass.BelowNormal; }
            catch (Exception e) when (e is Win32Exception or InvalidOperationException or PlatformNotSupportedException) { }
        if (over) Kill(process);
        var doing = Doing.Beside(gently ? "ffmpeg in the background" : "ffmpeg for somebody who watches");
        return new(process, p => { running.TryRemove(p.Id, out _); doing.Dispose(); }, film, log);
    }

    internal static void Kill(Process process)
    {
        try { process.Kill(entireProcessTree: true); }
        catch (Exception e) when (e is InvalidOperationException or Win32Exception or AggregateException) { }
    }

    public void Dispose()
    {
        over = true;
        foreach (var process in running.Values) Kill(process);
    }
}

/// <summary>Writes a film into this stream, for ffmpeg. InvalidDataException or IOException: it can't.</summary>
delegate Task Giving(Stream to, CancellationToken cancel);

/// <summary>One that runs. Out is what it writes. While nobody reads it, it waits.</summary>
sealed class Running : IAsyncDisposable
{
    readonly Process process;
    readonly Action<Process> gone;
    readonly Task complaints;
    readonly Queue<string> last = new();
    readonly Lock turn = new();
    readonly CancellationTokenSource enough = new();
    Task? ending;

    public Running(Process process, Action<Process> gone, Giving? film, ILogger log)
    {
        (this.process, this.gone) = (process, gone);
        complaints = Task.Run(async () =>
        {
            try
            {
                while (await process.StandardError.ReadLineAsync() is { } line)
                    lock (last)
                    {
                        last.Enqueue(line);
                        if (last.Count > 6) last.Dequeue();
                    }
            }
            catch (Exception e) when (e is IOException or ObjectDisposedException or InvalidOperationException) { log.LogDebug("The words of a program broke off"); }
        });
        if (film is not null) _ = Give(film, process.StandardInput.BaseStream);
    }

    /// <summary>movo couldn't give it the film to its end. It was ended then, so that nobody takes the place where it stopped for the end of the film.</summary>
    public string? Broke { get; private set; }

    async Task Give(Giving film, Stream to)
    {
        try { await Task.Run(() => film(to, enough.Token)); }
        catch (OperationCanceledException) { }
        catch (Exception e) when (e is IOException or InvalidDataException or UnauthorizedAccessException or ArgumentException or OverflowException or ObjectDisposedException or IndexOutOfRangeException)
        {
            Broke = e is InvalidDataException ? e.Message : e.GetType().Name;
            Programs.Kill(process);
        }

        try { await to.DisposeAsync(); }
        catch (IOException) { }
    }

    public int Id => process.Id;
    public Stream Out => process.StandardOutput.BaseStream;

    /// <summary>The last thing it complained about, without the name of the file: what somebody watches is nobody's business, also not in the log.</summary>
    public string Trouble(string path)
    {
        lock (last) return string.Join(" / ", last).Replace(path, "the file", StringComparison.Ordinal);
    }

    public async Task<int> Ended(CancellationToken cancel = default)
    {
        await process.WaitForExitAsync(cancel);
        return process.ExitCode;
    }

    /// <summary>Whoever asks, also the second one, waits until it is really gone.</summary>
    public ValueTask DisposeAsync() { lock (turn) return new(ending ??= End()); }

    async Task End()
    {
        Programs.Kill(process);
        await enough.CancelAsync();
        try { await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(5)); }
        catch (TimeoutException) { }

        await Task.WhenAny(complaints, Task.Delay(500));
        gone(process);
        process.Dispose();
    }
}
