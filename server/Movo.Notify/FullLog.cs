using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace Movo.Notify;

/// <summary>What movo says in its window also goes into a file, so that it can be read when nobody has the window. Two files of 2 MB at most.</summary>
public sealed class LogFile(DataFolder data, TimeProvider clock) : ILoggerProvider
{
    const long Most = 2_000_000;
    readonly Lock one = new();
    bool over;

    public string Path { get; } = data.In("log", "movo.log");
    public string Older { get; } = data.In("log", "movo.1.log");

    public ILogger CreateLogger(string category) => new Line(this, category);

    void Write(LogLevel level, string category, string text)
    {
        var line = $"{clock.GetUtcNow().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture)} {level} {category}: {FullLog.Shapes(text)}\n";
        lock (one)
            try
            {
                if (over) return;
                Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
                if (File.Exists(Path) && new FileInfo(Path).Length > Most) File.Move(Path, Older, true);
                File.AppendAllText(Path, line);
            }
            // A full disk must not stop anything else. The window still has it
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }

    /// <summary>The older lines first.</summary>
    public string Read()
    {
        lock (one) return string.Concat(new[] { Older, Path }.Where(File.Exists).Select(File.ReadAllText));
    }

    public void Dispose() { lock (one) over = true; }

    sealed class Line(LogFile file, string category) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => level >= LogLevel.Information;

        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? e, Func<TState, Exception?, string> say)
        {
            if (IsEnabled(level)) file.Write(level, category, e is null ? say(state, e) : $"{say(state, e)}\n{e}");
        }
    }
}

/// <summary>
/// The full log, for a bug report. It goes to strangers, so everything secret comes out: first every secret movo knows, wherever a part keeps it, then
/// everything that looks like one.
/// </summary>
public sealed partial class FullLog(IDbContextFactory<Db> dbs, LogFile file, History history, Watch watch, Secrets secrets, IUpdates updates)
{
    const int Most = 1_000_000;
    public const string Gone = "[taken out]";

    public async Task<string> Copy(CancellationToken cancel)
    {
        var text = new StringBuilder($"movo {MovoHost.Version}, {RuntimeInformation.OSDescription}, {RuntimeInformation.RuntimeIdentifier}, {(updates.CanRestart ? "starts by itself" : "started by hand")}\n\nHealth\n");
        foreach (var l in (await watch.Look(cancel)).Groups.SelectMany(g => g.Lines)) text.Append($"{(l.Off ? "Off" : l.Level)}: {l.Title}. {l.Text}\n");
        text.Append("\nWhat happened\n");
        foreach (var h in await history.Latest(500, cancel)) text.Append($"{h.At.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture)} {h.Title}. {h.Text}\n");
        var log = file.Read();
        text.Append("\nmovo's own log\n").Append(log.Length > Most ? log[^Most..] : log);
        return Shapes(await Known(text.ToString(), cancel));
    }

    /// <summary>Every locked secret lies in the database, whichever part put it there, so all of them can be found and taken out word for word.</summary>
    async Task<string> Known(string text, CancellationToken cancel)
    {
        var found = new HashSet<string>();
        await using var db = await dbs.CreateDbContextAsync(cancel);
        var file = db.Database.GetDbConnection();
        await db.Database.OpenConnectionAsync(cancel);
        foreach (var table in db.Model.GetEntityTypes().Select(t => t.GetTableName()!).Distinct())
        {
            await using var ask = file.CreateCommand();
            ask.CommandText = $"SELECT * FROM \"{table}\"";
            await using var rows = await ask.ExecuteReaderAsync(cancel);
            while (await rows.ReadAsync(cancel))
                for (var i = 0; i < rows.FieldCount; i++)
                    if (rows.GetValue(i) is string cell)
                        foreach (Match m in Locked().Matches(cell)) Open(m.Value, found);
        }

        // The longest first: one may be a part of another
        foreach (var secret in found.OrderByDescending(s => s.Length))
            foreach (var way in new[] { secret, Uri.EscapeDataString(secret), JsonSerializer.Serialize(secret)[1..^1] }.Distinct()) text = text.Replace(way, Gone, StringComparison.Ordinal);
        return text;
    }

    void Open(string locked, HashSet<string> found)
    {
        string plain;
        try { plain = secrets.Open(locked); }
        catch (System.Security.Cryptography.CryptographicException) { return; }

        void Take(string s)
        {
            if (s.Length is >= 4 and <= 2000) found.Add(s);
        }

        // Some lock a few things together
        try
        {
            using var json = JsonDocument.Parse(plain);
            void Walk(JsonElement e)
            {
                if (e.ValueKind is JsonValueKind.Object) foreach (var p in e.EnumerateObject()) Walk(p.Value);
                else if (e.ValueKind is JsonValueKind.Array) foreach (var x in e.EnumerateArray()) Walk(x);
                else if (e.ValueKind is JsonValueKind.String) Take(e.GetString()!);
            }

            Walk(json.RootElement);
            if (json.RootElement.ValueKind is JsonValueKind.Object or JsonValueKind.Array or JsonValueKind.String) return;
        }
        catch (JsonException) { }
        Take(plain);
    }

    /// <summary>What looks like a secret, also one movo doesn't know any more.</summary>
    public static string Shapes(string text)
    {
        text = InAddress().Replace(text, $"$1{Gone}@");
        text = Whole().Replace(text, $"$1{Gone}");
        text = Named().Replace(text, $"$1{Gone}");
        text = Bearer().Replace(text, $"$1 {Gone}");
        text = Links().Replace(text, $"$1{Gone}");
        text = Mail().Replace(text, Gone);
        return Random().Replace(text, m => m.Value.Any(char.IsAsciiDigit) && m.Value.Any(char.IsAsciiLetter) ? Gone : m.Value);
    }

    /// <summary>What data protection makes always starts like this.</summary>
    [GeneratedRegex("CfDJ8[A-Za-z0-9_-]{40,}")]
    private static partial Regex Locked();

    [GeneratedRegex(@"(://)[^\s/@""']+@")]
    private static partial Regex InAddress();

    /// <summary>apikey=…, "password": "…", Cookie: …, passkey=…</summary>
    [GeneratedRegex(@"(?i)((?:api[-_ ]?key|passkey|authkey|rsskey|torrent_pass|key|token|password|passwd|pass|pwd|secret|auth|sid|session|code|topic|x-[a-z-]*key)[""']?\s*[=:]\s*[""']?)(?!\s)[^\s""',;&<>]+")]
    private static partial Regex Named();

    /// <summary>These go to the end of the line.</summary>
    [GeneratedRegex(@"(?i)((?:cookie|authorization)[""']?\s*[=:]\s*)[^\r\n]+")]
    private static partial Regex Whole();

    [GeneratedRegex(@"(?i)\b(bearer|basic)\s+[A-Za-z0-9+/=._~-]+")]
    private static partial Regex Bearer();

    /// <summary>Links that let somebody in, and topics.</summary>
    [GeneratedRegex(@"(/(?:join|new-password|once)[/#]|movo-(?=[a-z0-9]{12,}))[^\s""'<>)]+")]
    private static partial Regex Links();

    [GeneratedRegex(@"[^\s@<>""'(:,;=\[\]]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")]
    private static partial Regex Mail();

    /// <summary>Long and without a break: a key, a hash, a cookie. Words this long have no digits in them.</summary>
    [GeneratedRegex(@"(?<![A-Za-z0-9_+/=-])[A-Za-z0-9_+/=-]{24,}(?![A-Za-z0-9_+/=-])")]
    private static partial Regex Random();
}
