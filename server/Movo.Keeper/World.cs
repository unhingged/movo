using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json;

namespace Movo.Keeper;

/// <summary>Real processes, and a log next to movo's data.</summary>
public sealed class World(Log log) : IWorld
{
    readonly HttpClient http = new(new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(5), MaxResponseContentBufferSize = 64 * 1024 };

    public void Copy(string data, string version)
    {
        Care.Free(data, TimeSpan.FromSeconds(40));
        Care.Open(data, version).Dispose();
    }

    public IChild? Start(string folder, IReadOnlyList<string> args)
    {
        var program = Path.Combine(folder, Home.Program);
        if (!File.Exists(program)) return null;
        try { return new Child(program, folder, args, log); }
        catch (System.ComponentModel.Win32Exception e)
        {
            Console.WriteLine($"{program} can't be started: {e.Message}");
            return null;
        }
    }

    public async Task<Answer?> Ask(int port, CancellationToken cancel)
    {
        try
        {
            using var answer = await http.GetAsync($"http://127.0.0.1:{port}/live/ready", cancel);
            var says = await answer.Content.ReadFromJsonAsync<Says>(Home.Json, cancel);
            return new(says!.Ok, says.Version, says.Why);
        }
        catch (JsonException) { return new(true, null, null); }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !cancel.IsCancellationRequested) { return null; }
    }

    sealed record Says(string? Version, bool Ok, string? Why);

    public Task Wait(TimeSpan time, CancellationToken cancel) => Task.Delay(time, cancel);

    sealed class Child : IChild
    {
        readonly Process process;
        readonly TaskCompletionSource<int> ended = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Child(string program, string folder, IReadOnlyList<string> args, Log log)
        {
            // Its input stays open for as long as the keeper lives. When it closes, for whatever reason, movo finishes too
            process = new() { StartInfo = new(program, args) { WorkingDirectory = folder, UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true }, EnableRaisingEvents = true };
            process.OutputDataReceived += (_, line) => log.Write(line.Data);
            process.ErrorDataReceived += (_, line) => log.Write(line.Data);
            process.Exited += (_, _) => ended.TrySetResult(process.ExitCode);
            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
        }

        public Task<int> Ended => ended.Task;

        public void Say(string word)
        {
            try { process.StandardInput.WriteLine(word); process.StandardInput.Flush(); }
            catch (IOException) { }
        }

        public async Task Stop()
        {
            try { process.StandardInput.Close(); }
            catch (IOException) { }
            if (await Task.WhenAny(Ended, Task.Delay(TimeSpan.FromSeconds(30))) == Ended) return;
            process.Kill(true);
            await Ended;
        }

        public void Dispose() => process.Dispose();
    }
}

/// <summary>Everything the keeper says and movo writes in its window, in log/start.log in the data folder. It tells what happened when movo couldn't write its own log. Two files of 2 MB.</summary>
public sealed class Log(string folder) : TextWriter
{
    const long Most = 2_000_000;
    readonly Lock one = new();
    bool broken;

    public override System.Text.Encoding Encoding => System.Text.Encoding.UTF8;

    public override void WriteLine(string? line) => Write(line);

    public override void Write(string? line)
    {
        if (line is null) return;
        lock (one)
            try
            {
                Directory.CreateDirectory(folder);
                var file = Path.Combine(folder, "start.log");
                if (File.Exists(file) && new FileInfo(file).Length > Most) File.Move(file, Path.Combine(folder, "start.1.log"), true);
                File.AppendAllText(file, $"{DateTimeOffset.Now:yyyy-MM-dd HH:mm:ss} {line}\n");
                broken = false;
            }
            // No room or no right to write: movo itself says so on its pages
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { if (!broken) Console.Error.WriteLine($"The log can't be written: {e.Message}"); broken = true; }
    }
}
