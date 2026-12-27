using System.Text.Json;
using System.Text.Json.Serialization;

namespace Movo.Keeper;

/// <summary>What the installer wrote. Args goes to movo as it is.</summary>
public sealed record Choices(string Data, int Port = 6686, string Listen = "any", IReadOnlyList<string>? Args = null, int Patience = 180);

public enum Trying { None, Ready, Now, Failed, Done }

/// <summary>
/// Which version runs, and how far an update is. Current is null for the version that was installed. Told: movo has already said how the update ended.
/// </summary>
public sealed record Journal(string? Current = null, string? From = null, string? To = null, Trying State = Trying.None, int Tries = 0, string? Why = null, bool Told = false);

/// <summary>
/// The folder movo is installed in: movo.json, the installed version in "server", newer ones in "versions" with the journal, and "run" with what the small
/// menu next to the clock reads. On a Mac "server" is inside the app.
/// </summary>
public sealed class Home(string path, string? server = null)
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) } };

    public static string Program => OperatingSystem.IsWindows() ? "Movo.Server.exe" : "Movo.Server";

    public string Folder => path;
    public string Server { get; } = server ?? AppContext.BaseDirectory;
    public string Versions { get; } = Path.Combine(path, "versions");
    public string Run { get; } = Path.Combine(path, "run");
    string Notes => Path.Combine(Versions, "journal.json");

    public Choices Choices() => JsonSerializer.Deserialize<Choices>(File.ReadAllText(Path.Combine(path, "movo.json")), Json)!;

    public string Place(string version) => Path.Combine(Versions, version);

    public Journal Read()
    {
        try { return File.Exists(Notes) ? JsonSerializer.Deserialize<Journal>(File.ReadAllText(Notes), Json) ?? new() : new(); }
        catch (JsonException) { return new(); }
    }

    public void Write(Journal journal) => Save(Notes, journal);

    public void Say(string state, string version, int port)
    {
        try { Save(Path.Combine(Run, "keeper.json"), new { state, version, port }); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Console.WriteLine($"The menu next to the clock can't be told: {e.Message}"); }
    }

    /// <summary>Whole or not at all, whenever the power fails.</summary>
    static void Save(string file, object what)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        using (var to = File.Create(file + ".new"))
        {
            JsonSerializer.Serialize(to, what, Json);
            to.Flush(true);
        }

        File.Move(file + ".new", file, true);
    }

    public static Version Number(string version) => System.Version.TryParse(version.Split('-', '+')[0], out var n) ? n : new(0, 0);

    /// <summary>Every version that is neither running nor about to, and halves of downloads.</summary>
    public void Tidy()
    {
        if (!Directory.Exists(Versions)) return;
        var journal = Read();
        string?[] keep = [journal.Current, journal.State is Trying.Ready or Trying.Now ? journal.To : null];
        foreach (var old in Directory.GetFileSystemEntries(Versions).Where(p => Path.GetFileName(p) is var name && name != "journal.json" && !keep.Contains(name)))
            try { if (Directory.Exists(old)) Directory.Delete(old, true); else File.Delete(old); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Console.WriteLine($"{old} is still there: {e.Message}"); }
    }
}
