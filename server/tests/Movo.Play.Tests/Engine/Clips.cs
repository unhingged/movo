using System.Buffers.Binary;
using System.Diagnostics;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Routing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Play.Tests;

/// <summary>Short films, made once with ffmpeg for all tests of the engine and thrown away afterwards.</summary>
public sealed class Clips : IDisposable
{
    public const string Name = "clips";
    readonly string folder = Directory.CreateTempSubdirectory("movo-clips-").FullName;

    public Clips()
    {
        File.WriteAllText(In("words.srt"), "1\n00:00:01,000 --> 00:00:02,500\nThe first <i>line</i>\n\n2\n00:00:14,200 --> 00:00:16,000\nSecond & last\n\n");
        File.WriteAllText(In("marks.txt"), ";FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=5000\ntitle=Intro\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=5000\nEND=24000\ntitle=The film\n");
        File.WriteAllBytes(In("drawn.sup"), Drawn(3, 9));
        // Places to cut every 60 pictures, so every 2.5 seconds, with pictures that need the next one too
        Make("-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=24", "-f", "lavfi", "-i", "sine=f=440:r=48000:d=24", "-f", "lavfi", "-i", "sine=f=880:r=48000:d=24", "-i", In("words.srt"), "-i", In("drawn.sup"), "-i", In("marks.txt"),
            "-map", "0:v", "-map", "1:a", "-map", "2:a", "-map", "3:s", "-map", "4:s", "-map_chapters", "5", "-c:v", "libx264", "-preset", "ultrafast", "-bf", "2", "-g", "60", "-keyint_min", "60", "-sc_threshold", "0", "-pix_fmt", "yuv420p",
            "-c:a:0", "aac", "-ac:a:0", "2", "-c:a:1", "ac3", "-ac:a:1", "6", "-c:s:0", "srt", "-c:s:1", "copy", "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=hun", "-metadata:s:s:0", "language=hun", "-metadata:s:s:1", "language=eng",
            "-disposition:a:0", "default", "-disposition:a:1", "0", Film);
        Make("-i", Film, "-map", "0:v", "-map", "0:a:0", "-c", "copy", "-movflags", "+faststart", Mp4);
        Make("-f", "lavfi", "-i", "testsrc2=s=640x360:r=24:d=6", "-f", "lavfi", "-i", "sine=f=440:r=48000:d=6", "-c:v", "libx265", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le", "-x265-params", "log-level=error:keyint=48:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc",
            "-c:a", "eac3", "-ac", "6", Hdr);
    }

    public string Film => In("film.mkv");
    public string Mp4 => In("film.mp4");
    public string Hdr => In("hdr.mkv");
    public string In(string name) => Path.Combine(folder, name);

    public static void Make(params string[] arguments)
    {
        var (code, trouble) = Run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", .. arguments], out _);
        // ffmpeg 9.0.1 falls over now and then while it makes DTS, on a Mac 2 of 12 times and without a word. The next time it goes well
        for (var i = 0; i < 4 && code > 128 && trouble.Length == 0; i++) (code, trouble) = Run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", .. arguments], out _);
        if (code != 0) throw new InvalidOperationException("ffmpeg: " + trouble);
    }

    public static (int Code, string Trouble) Run(string program, string[] arguments, out string said)
    {
        var how = new ProcessStartInfo(program) { RedirectStandardError = true, RedirectStandardOutput = true, RedirectStandardInput = true };
        foreach (var one in arguments) how.ArgumentList.Add(one);
        using var process = Process.Start(how)!;
        process.StandardInput.Close();
        var trouble = process.StandardError.ReadToEndAsync();
        said = process.StandardOutput.ReadToEnd();
        process.WaitForExit();
        return (process.ExitCode, trouble.Result);
    }

    /// <summary>A white block at the lower edge, in the way discs carry their subtitles. ffmpeg can't make them out of words.</summary>
    static byte[] Drawn(double from, double to)
    {
        const int sheetWidth = 640, sheetHeight = 360, width = 200, height = 40;
        var all = new MemoryStream();
        List<byte> rows = [];
        // A long run of one colour, then the end of the line
        for (var y = 0; y < height; y++) rows.AddRange([0, 0x80 | 0x40 | width >> 8, width & 255, 1, 0, 0]);
        // ffmpeg lets a file begin with its first time, so there has to be something at zero
        Part(0, 0x16, [.. Two(sheetWidth), .. Two(sheetHeight), 0x10, .. Two(0), 0, 0, 0, 0]);
        Part(0, 0x80, []);
        Part(from, 0x16, [.. Two(sheetWidth), .. Two(sheetHeight), 0x10, .. Two(1), 0x80, 0, 0, 1, .. Two(0), 0, 0, .. Two(220), .. Two(300)]);
        Part(from, 0x17, [1, 0, .. Two(220), .. Two(300), .. Two(width), .. Two(height)]);
        Part(from, 0x14, [0, 0, 1, 235, 128, 128, 255]);
        Part(from, 0x15, [.. Two(0), 0, 0xC0, 0, .. Two(rows.Count + 4), .. Two(width), .. Two(height), .. rows]);
        Part(from, 0x80, []);
        Part(to, 0x16, [.. Two(sheetWidth), .. Two(sheetHeight), 0x10, .. Two(2), 0, 0, 0, 0]);
        Part(to, 0x17, [1, 0, .. Two(220), .. Two(300), .. Two(width), .. Two(height)]);
        Part(to, 0x80, []);
        return all.ToArray();

        static byte[] Two(int n) => [(byte)(n >> 8), (byte)n];
        void Part(double at, byte kind, byte[] body)
        {
            var head = new byte[13];
            "PG"u8.CopyTo(head);
            BinaryPrimitives.WriteUInt32BigEndian(head.AsSpan(2), (uint)(at * 90000));
            head[10] = kind;
            BinaryPrimitives.WriteUInt16BigEndian(head.AsSpan(11), (ushort)body.Length);
            all.Write(head);
            all.Write(body);
        }
    }

    public void Dispose() => Directory.Delete(folder, true);
}

[CollectionDefinition(Clips.Name)]
public sealed class ClipsForAll : ICollectionFixture<Clips>;

/// <summary>Time goes on when a test says so. Waiting stays real.</summary>
public sealed class Later : TimeProvider
{
    long more, days;

    public void Pass(TimeSpan time) => Interlocked.Add(ref more, (long)(time.TotalSeconds * TimestampFrequency));

    /// <summary>The same for the calendar, which only counts for what movo does again after days.</summary>
    public void Go(TimeSpan time) => Interlocked.Add(ref days, time.Ticks);
    public override DateTimeOffset GetUtcNow() => base.GetUtcNow().AddTicks(Interlocked.Read(ref days));
    public override long GetTimestamp() => base.GetTimestamp() + Interlocked.Read(ref more);
}

/// <summary>Only the engine, with its addresses and its table.</summary>
public sealed class OnlyEngine : IModule
{
    public void Services(IServiceCollection services, IConfiguration settings) => services.AddSingleton<Limits>().AddEngine(settings);
    public void Tables(ModelBuilder model) => model.EngineTables();
    public void Endpoints(IEndpointRouteBuilder api) => api.ServiceProvider.GetRequiredService<IEngine>().Endpoints(api.MapGroup("/play"));
}

/// <summary>One movo that plays, and somebody who asks it for parts.</summary>
sealed class Projector : IAsyncDisposable
{
    readonly TestApp app;

    Projector(TestApp app, Later clock, Heard log) => (this.app, Clock, Log, Client) = (app, clock, log, app.Server().CreateClient());

    public Later Clock { get; }
    public Heard Log { get; }
    public HttpClient Client { get; }
    public IEngine Engine => app.Services.GetRequiredService<IEngine>();
    public Programs Programs => app.Services.GetRequiredService<Programs>();
    public Shelf Shelf => app.Services.GetRequiredService<Shelf>();
    public Limits Limits => app.Services.GetRequiredService<Limits>();
    public Films Films => app.Services.GetRequiredService<Films>();
    public Strips Strips => app.Services.GetRequiredService<Strips>();
    public IServiceProvider Services => app.Services;
    public Glimpses Glimpses => app.Services.GetRequiredService<Glimpses>();
    public Task<Db> Rows() => app.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();

    /// <summary>What movo has written down about a film. Nobody waits until it is saved, so this does, also for where the film can be cut.</summary>
    public async Task<FilmRow> Kept(string path, Func<FilmRow, bool>? when = null)
    {
        await using var db = await Rows();
        for (var n = 0; n < 400; n++)
        {
            if (await db.Set<FilmRow>().AsNoTracking().SingleOrDefaultAsync(f => f.Path == path) is { Cuts.Length: > 0 } row && when?.Invoke(row) is not false) return row;
            await Task.Delay(25);
        }
        throw new TimeoutException($"movo didn't write down what it knows about {Path.GetFileName(path)}.");
    }
    public Task Sweep() => app.Services.GetRequiredService<Engine>().Sweep();

    public static async Task<Projector> Open(params string[] settings)
    {
        // movo draws no small pictures while a disk has less than 5 GB left. How full the disk of this computer is doesn't matter here
        Drives.Least = 500_000_000_000;
        var (clock, log) = (new Later(), new Heard());
        return new(await TestApp.Start([new OnlyEngine()], s => s.AddSingleton<TimeProvider>(clock).AddSingleton<Microsoft.Extensions.Logging.ILoggerProvider>(log), settings), clock, log);
    }

    // ---------- Screens ----------

    /// <summary>Chrome on a computer.</summary>
    public static readonly PlayScreen Chrome = new(ScreenKind.Browser, ["mp4", "webm"], [new("h264", 8, 2160), new("vp9", 8, 2160), new("av1", 10, 2160)], [], [new("aac", 6), new("opus", 6), new("flac", 6), new("mp3", 2)]);
    /// <summary>A TV with everything Apple has.</summary>
    public static readonly PlayScreen AppleTv = new(ScreenKind.AppleTv, ["mp4", "mov"], [new("h264", 8, 2160), new("hevc", 10, 2160)], ["hdr10", "hdr10Plus", "dolbyVision", "hlg"], [new("aac", 6), new("ac3", 6), new("eac3", 8), new("flac", 6)]);
    /// <summary>Takes nearly everything as it is.</summary>
    public static readonly PlayScreen AndroidTv = new(ScreenKind.AndroidTv, ["mp4", "mkv", "webm", "ts"], [new("h264", 8, 2160), new("hevc", 10, 2160)], ["hdr10"], [new("aac", 6), new("ac3", 6), new("eac3", 8)]);

    // ---------- Asking ----------

    public async Task<Playing> Start(string path, PlayScreen screen, double from = 0, string? sound = null, int? most = null, string? burn = null, string id = "one") => await Engine.Start(id, path, screen, new(from, sound, most, burn));

    public static string Beside(string url, string name) => url[..(url.LastIndexOf('/') + 1)] + name;

    public Task<byte[]> Bytes(Playing film, string name) => Client.GetByteArrayAsync(Beside(film.Url, name));
    public Task<string> Text(Playing film, string name) => Client.GetStringAsync(Beside(film.Url, name));

    /// <summary>The head and these parts, one after the other, as a player puts them together.</summary>
    public async Task<string> Put(Playing film, string lane, Clips clips, params int[] parts)
    {
        var place = clips.In($"{Guid.NewGuid():N}.mp4");
        await using var file = File.Create(place);
        await file.WriteAsync(await Bytes(film, $"{lane}.mp4"));
        foreach (var n in parts) await file.WriteAsync(await Bytes(film, $"{lane}-{n}.m4s"));
        return place;
    }

    public static IReadOnlyList<double> Lengths(string list) => [.. list.Split('\n').Where(l => l.StartsWith("#EXTINF:", StringComparison.Ordinal)).Select(l => double.Parse(l[8..].TrimEnd(','), System.Globalization.CultureInfo.InvariantCulture))];

    /// <summary>Times of all pictures or frames in a file, in the order they are shown.</summary>
    public static IReadOnlyList<double> Times(string path)
    {
        var (code, trouble) = Clips.Run("ffprobe", ["-v", "error", "-show_entries", "packet=pts_time", "-of", "csv=p=0", path], out var said);
        Assert.True(code == 0, trouble);
        return [.. said.Split('\n', StringSplitOptions.RemoveEmptyEntries).Select(l => double.Parse(l.Trim(','), System.Globalization.CultureInfo.InvariantCulture)).Order()];
    }

    public static string Probe(string path, string what)
    {
        Clips.Run("ffprobe", ["-v", "error", "-show_entries", what, "-of", "default=nw=1:nk=1", path], out var said);
        return said.Trim().ReplaceLineEndings(" ");
    }

    /// <summary>True within ten seconds, or the test fails.</summary>
    public static async Task Until(Func<bool> what, string says)
    {
        for (var i = 0; i < 200; i++)
        {
            if (what()) return;
            await Task.Delay(50);
        }

        Assert.Fail(says);
    }

    public async ValueTask DisposeAsync()
    {
        Client.Dispose();
        await app.DisposeAsync();
    }
}

/// <summary>Everything movo writes into its log.</summary>
sealed class Heard : Microsoft.Extensions.Logging.ILoggerProvider, Microsoft.Extensions.Logging.ILogger
{
    readonly System.Collections.Concurrent.ConcurrentQueue<string> all = new();

    public string All => string.Join('\n', all);
    public Microsoft.Extensions.Logging.ILogger CreateLogger(string categoryName) => this;
    public void Dispose() { }
    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
    public bool IsEnabled(Microsoft.Extensions.Logging.LogLevel logLevel) => true;
    public void Log<TState>(Microsoft.Extensions.Logging.LogLevel logLevel, Microsoft.Extensions.Logging.EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => all.Enqueue($"{logLevel}: {formatter(state, exception)} {exception}");
}
