using System.Net.Http.Json;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Runs against a real Jellyfin in Docker, only when somebody asks: MOVO_JELLYFIN="address|name|password|its /media on this computer".</summary>
sealed class JellyfinFact : FactAttribute
{
    public static readonly string[]? Given = Environment.GetEnvironmentVariable("MOVO_JELLYFIN")?.Split('|');
    public JellyfinFact() { if (Given is null) Skip = "MOVO_JELLYFIN isn't set."; Timeout = 400_000; }
}

public class RealJellyfinTests
{
    /// <summary>A new home: both libraries are empty when Jellyfin first reads them, and it knows none of the titles.</summary>
    [JellyfinFact]
    public async Task What_lands_in_an_empty_library_can_be_opened()
    {
        var (address, name, password, media) = (JellyfinFact.Given![0], JellyfinFact.Given[1], JellyfinFact.Given[2], JellyfinFact.Given[3]);
        var own = $"movo-{Guid.NewGuid():N}"[..12];
        await using var home = await Home.Open(real: true);
        var folders = new[] { (Name: $"{own}-m", Kind: "movies"), (Name: $"{own}-s", Kind: "tvshows") };
        foreach (var f in folders) Directory.CreateDirectory(Path.Combine(media, f.Name));
        home.Library.All.Clear();
        home.Library.All.AddRange([new("movies", Path.Combine(media, folders[0].Name), TitleKind.Movie, null, null), new("series", Path.Combine(media, folders[1].Name), TitleKind.Series, null, null)]);

        using var admin = new HttpClient { BaseAddress = new($"{address}/") };
        const string who = "MediaBrowser Client=\"test\", Device=\"test\", DeviceId=\"test\", Version=\"1\"";
        admin.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", who);
        var signed = await (await admin.PostAsJsonAsync("Users/AuthenticateByName", new { Username = name, Pw = password })).Content.ReadFromJsonAsync<Dictionary<string, System.Text.Json.JsonElement>>(Json.Options);
        admin.DefaultRequestHeaders.Remove("Authorization");
        admin.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", $"{who}, Token=\"{signed!.First(p => p.Key.Equals("AccessToken", StringComparison.OrdinalIgnoreCase)).Value.GetString()}\"");
        try
        {
            foreach (var f in folders) (await admin.PostAsJsonAsync($"Library/VirtualFolders?name={f.Name}&collectionType={f.Kind}&paths=/media/{f.Name}&refreshLibrary=true", new { LibraryOptions = new { } })).EnsureSuccessStatusCode();
            await Task.Delay(8000);

            var nora = await home.App.SignIn("Nora", Role.Owner);
            var trial = await nora.Send("POST", "/api/player/try", new PlayerSignIn(address, name, password, null)).Read<PlayerTrial>();
            Assert.Null(trial.Trial.Problem);
            await nora.Send("PUT", "/api/player", new PlayerSave(trial.Ticket!, [.. trial.Libraries.Where(l => folders.Any(f => f.Name == l.Name)).Select(l => l.Id)])).Read<string>();
            await home.Set<SavedPlayer>(s => s.OpensAt = address);

            string Lands(string id, string inside)
            {
                var path = Path.Combine(home.Library.All[id[0] == 'm' ? 0 : 1].Path, inside);
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                File.WriteAllBytes(path, FakeFilm.Matroska(106, ["eng"]));
                home.Library.Holdings[id] = new(id, [new(path, 1, new Names().Read(Path.GetFileName(path)), [])]);
                return path;
            }

            async Task<int> Opens(string id, int most)
            {
                for (var i = 0; i < most; i++)
                {
                    if (await home.With<IPlayer, string?>(p => p.LinkTo(id)) is { } link)
                    {
                        var item = await admin.GetStringAsync($"Items/{link.Split("id=")[1].Split('&')[0]}");
                        Assert.Contains($"/media/{own}", item);
                        return i;
                    }

                    await Task.Delay(1000);
                    home.Clock.Now += TimeSpan.FromMinutes(1);
                }

                throw new Xunit.Sdk.XunitException($"Jellyfin has no page for {id} after {most} seconds");
            }

            // Both at once in libraries that Jellyfin skipped
            await home.Do<Jellyfin>(async j => await j.Changed([Lands("m-666277", "Past Lives (2023)/Past Lives (2023).mkv"), Lands("s-95480", "Slow Horses (2022)/Season 01/Slow Horses (2022) S01E01.mkv")], [], default));
            await Opens("m-666277", 40);
            await Opens("s-95480", 40);

            // From then on the usual message is enough. Jellyfin waits a minute after it
            await home.Do<Jellyfin>(async j => await j.Changed([Lands("m-438631", "Dune (2021)/Dune (2021).mkv")], [], default));
            Assert.InRange(await Opens("m-438631", 120), 20, 120);
        }
        finally
        {
            foreach (var f in folders) { using var _ = await admin.DeleteAsync($"Library/VirtualFolders?name={f.Name}&refreshLibrary=false"); Directory.Delete(Path.Combine(media, f.Name), true); }
        }
    }
}
