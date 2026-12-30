using System.Net.Http.Json;
using System.Text.Json;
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
    /// <summary>Two people watch the same series. Each of them has a place of their own, and somebody who hasn't begun has none.</summary>
    [JellyfinFact]
    public async Task Everybody_has_their_own_place_in_a_series()
    {
        var (address, name, password, media) = (JellyfinFact.Given![0], JellyfinFact.Given[1], JellyfinFact.Given[2], JellyfinFact.Given[3]);
        var (own, people) = ($"movo-{Guid.NewGuid():N}"[..12], new List<string>());
        await using var home = await Home.Open(real: true);
        Directory.CreateDirectory(Path.Combine(media, own));
        home.Library.All.Clear();
        home.Library.All.Add(new("series", Path.Combine(media, own), TitleKind.Series, null, null));
        List<HeldFile> files = [];
        foreach (var n in new[] { 1, 2, 3, 4 })
        {
            var path = Path.Combine(media, own, $"Slow Horses (2022)/Season 01/Slow Horses (2022) S01E0{n}.mkv");
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllBytes(path, FakeFilm.Matroska(106, ["eng"]));
            files.Add(new(path, 1, new Names().Read(Path.GetFileName(path)), []));
        }

        home.Library.Holdings["s-95480"] = new("s-95480", files);
        using var admin = await Enter(address, name, password);
        try
        {
            (await admin.PostAsJsonAsync($"Library/VirtualFolders?name={own}&collectionType=tvshows&paths=/media/{own}&refreshLibrary=true", new { LibraryOptions = new { } })).EnsureSuccessStatusCode();
            foreach (var who in new[] { "one", "two", "new" }) people.Add((await Read(await admin.PostAsJsonAsync("Users/New", new { Name = $"{own}-{who}", Password = "made-up-1" }))).GetProperty("Id").GetString()!);
            JsonElement[] all = [];
            for (var i = 0; i < 90 && all.Length < 4; i++)
            {
                await Task.Delay(1000);
                all = [.. (await Read(await admin.GetAsync("Items?recursive=true&includeItemTypes=Episode&fields=Path"))).GetProperty("Items").EnumerateArray().Where(e => e.GetProperty("Path").GetString()!.Contains(own) && e.TryGetProperty("IndexNumber", out _))];
            }

            string Episode(int n) => all.Single(e => e.GetProperty("IndexNumber").GetInt32() == n).GetProperty("Id").GetString()!;
            foreach (var n in new[] { 1, 2 }) (await admin.PostAsync($"UserPlayedItems/{Episode(n)}?userId={people[0]}", null)).EnsureSuccessStatusCode();
            (await admin.PostAsJsonAsync($"UserItems/{Episode(3)}/UserData?userId={people[0]}", new { PlayedPercentage = 40.0, PlaybackPositionTicks = 25_440_000_000 })).EnsureSuccessStatusCode();
            (await admin.PostAsync($"UserPlayedItems/{Episode(1)}?userId={people[1]}", null)).EnsureSuccessStatusCode();

            var nora = await home.App.SignIn("Nora", Role.Owner);
            var trial = await nora.Send("POST", "/api/player/try", new PlayerSignIn(address, name, password, null)).Read<PlayerTrial>();
            await nora.Send("PUT", "/api/player", new PlayerSave(trial.Ticket!, [.. trial.Libraries.Where(l => l.Name == own).Select(l => l.Id)])).Read<string>();
            await home.Set<SavedPlayer>(s => s.OpensAt = address);
            Task<WatchView?> Place(string who) => home.With<IPlayer, WatchView?>(p => p.PlaceIn("s-95480", who));

            var first = await Place(people[0]);
            Assert.Equal(new(1, 3), first!.Next);
            Assert.Equal([new(1, 1), new(1, 2)], first.Seen.OrderBy(e => e.Number));
            Assert.Contains(Episode(3), first.Link);
            var second = await Place(people[1]);
            Assert.Equal(new(1, 2), second!.Next);
            Assert.Equal([new(1, 1)], second.Seen);
            Assert.Null(await Place(people[2]));
            // An account that is gone has no place, and nobody else's either
            WatchView? nobody = null;
            try { nobody = await Place(Guid.NewGuid().ToString("N")); }
            catch (Problem) { }

            Assert.Null(nobody);
        }
        finally
        {
            foreach (var id in people) { using var _ = await admin.DeleteAsync($"Users/{id}"); }
            using var gone = await admin.DeleteAsync($"Library/VirtualFolders?name={own}&refreshLibrary=false");
            Directory.Delete(Path.Combine(media, own), true);
        }
    }

    static async Task<HttpClient> Enter(string address, string name, string password)
    {
        const string who = "MediaBrowser Client=\"test\", Device=\"test\", DeviceId=\"test\", Version=\"1\"";
        var admin = new HttpClient { BaseAddress = new($"{address}/") };
        admin.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", who);
        var token = (await Read(await admin.PostAsJsonAsync("Users/AuthenticateByName", new { Username = name, Pw = password }))).GetProperty("AccessToken").GetString();
        admin.DefaultRequestHeaders.Remove("Authorization");
        admin.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", $"{who}, Token=\"{token}\"");
        return admin;
    }

    static async Task<JsonElement> Read(HttpResponseMessage said) => JsonDocument.Parse(await said.EnsureSuccessStatusCode().Content.ReadAsStringAsync()).RootElement;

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

        using var admin = await Enter(address, name, password);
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
