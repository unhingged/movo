using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Whole.Tests;

/// <summary>The drawing somebody has for a face comes along wherever movo names them, and through updates and backups it stays one picture for one person.</summary>
public sealed class PictureTests : IDisposable
{
    readonly string at = Directory.CreateTempSubdirectory("movo-pictures-").FullName;

    public void Dispose() => Directory.Delete(at, true);

    static Task Choose(HttpClient who, string? picture) => who.Send("PUT", "/api/account/picture", new { picture }).Json();
    static async Task<JsonElement> Me(HttpClient who) => (await who.Send("GET", "/api/me").Json()).GetProperty("person");

    /// <summary>Every face of this person in an answer: whatever has their id and a name.</summary>
    static IEnumerable<string?> Faces(JsonElement in_, string id) => in_.ValueKind switch
    {
        JsonValueKind.Array => in_.EnumerateArray().SelectMany(e => Faces(e, id)),
        JsonValueKind.Object => (in_.TryGetProperty("id", out var i) && i.ValueKind is JsonValueKind.String && i.GetString() == id && in_.TryGetProperty("name", out _) ? [in_.TryGetProperty("picture", out var p) ? p.GetString() : "nothing about a picture"] : Array.Empty<string?>())
            .Concat(in_.EnumerateObject().SelectMany(p => Faces(p.Value, id))),
        _ => [],
    };

    /// <summary>Asks every address that only shows something. Each one that names this person has to say the same about their picture.</summary>
    static async Task<Dictionary<string, string?[]>> Everywhere(Whole h, HttpClient who, string id, params string[] things)
    {
        var all = new Dictionary<string, string?[]>();
        // Who has which picture is a list of pictures, and names nobody who has the letter
        foreach (var (method, path) in Addresses.Of(h).Where(a => a.Method == "GET" && a.Path != "/api/account/pictures"))
            foreach (var thing in path.Contains('{') ? things : things[..1])
            {
                using var answer = await who.Send(method, Addresses.Fill(path, thing));
                if (answer.StatusCode is not HttpStatusCode.OK || answer.Content.Headers.ContentType?.MediaType != "application/json") continue;
                var faces = Faces(JsonDocument.Parse(await answer.Content.ReadAsStringAsync()).RootElement, id).Distinct().ToArray();
                if (faces.Length > 0) all[path] = [.. all.GetValueOrDefault(path, []).Union(faces)];
            }

        return all;
    }

    [Fact]
    public async Task It_is_there_wherever_a_face_is_drawn_and_nobody_else_hears_of_it()
    {
        await using var h = await Whole.Open();
        await h.SetUp(subtitles: true);
        var (lili, aron) = (await h.Join("Lili", Role.Admin), await h.Join("Aron", Role.Viewer));
        var id = (await Me(lili)).Text("id")!;
        await h.Nora.Send("PUT", "/api/subtitles/settings", new { home = new[] { "hu" } }).Json();
        h.Words.All.Add(new(1, 101, "hu", () => FakeWords.Lines("hu", 101, 118).Bytes()) { Release = "Made.Up" });
        await lili.Send("PUT", "/api/subtitles/mine", new { languages = new[] { "de" }, sounds = false }).Json();
        await lili.Send("POST", "/api/invites", new { role = "member", skipsApproval = false, times = 1, endsAt = h.Clock.GetUtcNow().AddDays(7) }).Json();
        var film = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(film, "ready");
        await h.Until(() => Task.FromResult(h.InLibrary.Any(f => f.EndsWith(".srt", StringComparison.Ordinal))));
        await lili.Send("POST", "/api/wrong", new { titleId = "m-101", kind = "picture" }).Json();
        await lili.Send("POST", "/api/subtitles/titles/m-101/hu/wrong", new { what = "step" }).Json();
        var asked = (await lili.Send("POST", "/api/requests", new { titleId = "s-201", seasons = new[] { 1 } }).Json()).Text("requestId")!;
        await h.Nora.Send("POST", $"/api/requests/{asked}/ask", new { kind = "stillWanted" }).Json();
        string[] things = ["m-101", "s-201", film, asked, id];
        foreach (var who in new[] { h.Nora, lili, aron }) await Choose(who, null);

        var before = await Everywhere(h, h.Nora, id, things);
        Assert.All(before, e => Assert.True(e.Value is [null], $"{e.Key} says {string.Join(", ", e.Value)}"));
        // The list may get longer. When one of these is gone, this test looks at less than it thinks
        foreach (var path in new[] { "/api/people", "/api/people/{id}", "/api/invites", "/api/requests", "/api/requests/{id}", "/api/requests/title/{titleId}", "/api/titles/{id}", "/api/overview", "/api/subtitles/settings", "/api/wrong/{titleId}" })
            Assert.True(before.ContainsKey(path), $"Nobody is named at {path}, only at {string.Join(", ", before.Keys)}");

        await Choose(lili, "night-train");
        var after = await Everywhere(h, h.Nora, id, things);
        Assert.Equal(before.Keys.Order(), after.Keys.Order());
        Assert.All(after, e => Assert.True(e.Value is ["night-train"], $"{e.Key} says {string.Join(", ", e.Value)}"));
        // Everybody who is signed in sees it wherever Lili is named to them, and so does Lili
        Assert.All(await Everywhere(h, aron, id, things), e => Assert.True(e.Value is ["night-train"], e.Key));
        Assert.All(await Everywhere(h, lili, id, things), e => Assert.True(e.Value is ["night-train"], e.Key));
        Assert.Equal("night-train", (await Me(lili)).Text("picture"));

        var stranger = h.From("192.168.1.77");
        foreach (var (method, path) in Addresses.Of(h).Where(a => a.Method == "GET"))
            foreach (var thing in things)
            {
                using var answer = await stranger.Send(method, Addresses.Fill(path, thing));
                Assert.DoesNotContain("night-train", await answer.Content.ReadAsStringAsync());
            }

        // Whoever is gone leaves no picture behind, as they leave no name
        await h.Nora.Send("DELETE", $"/api/people/{id}").Json();
        foreach (var (path, faces) in await Everywhere(h, h.Nora, id, things)) Assert.True(faces is [null], $"{path} says {string.Join(", ", faces)}");
        Assert.Equal(0, await h.Rows(db => db.People.CountAsync(p => p.Picture != null)));
    }

    [Fact]
    public async Task A_restart_keeps_it_and_a_backup_brings_it_back()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        await Choose(await h.Join("Lili"), null);
        await Choose(h.Nora, "cat");
        await h.Restart();
        Assert.Equal("cat", (await Me(h.Nora)).Text("picture"));

        var backup = (await h.Nora.Send("POST", "/api/backup").Json()).Text("id")!;
        await Choose(h.Nora, "fox");
        await h.Nora.Send("POST", $"/api/backup/{backup}/restore", new { password = Whole.Password }).Json();
        await h.SignInAgain();
        Assert.Equal(["Nora: cat", "Lili: "], (await h.Nora.Send("GET", "/api/people").Json()).EnumerateArray().Select(p => $"{p.Text("name")}: {p.Text("picture")}"));
        await Choose(h.Nora, null);
        Assert.Null((await Me(h.Nora)).Text("picture"));
    }

    static async Task<string[]> All(Whole h) => [.. (await h.Nora.Send("GET", "/api/people").Json()).EnumerateArray().Select(p => $"{p.Text("name")}: {p.Text("picture")}")];

    /// <summary>A backup is a whole home of that day. Whoever has a picture in it has it again, and whoever took it since has the one from then.</summary>
    [Fact]
    public async Task After_a_backup_is_back_a_picture_still_belongs_to_one_person()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var (lili, aron) = (await h.Join("Lili"), await h.Join("Aron"));
        // What movo gave them is a matter of luck, and here it has to be known
        foreach (var who in new[] { h.Nora, lili, aron }) await Choose(who, null);
        await Choose(h.Nora, "owl");
        await Choose(lili, "cat");
        var backup = (await h.Nora.Send("POST", "/api/backup").Json()).Text("id")!;

        // Lili is removed, Aron takes her picture, and somebody new comes
        await h.Nora.Send("DELETE", $"/api/people/{(await Me(lili)).Text("id")}").Json();
        await Choose(aron, "cat");
        await h.Join("Dora");
        Assert.Equal(["Nora: owl", "Aron: cat"], (await All(h))[..2]);

        await h.Nora.Send("POST", $"/api/backup/{backup}/restore", new { password = Whole.Password }).Json();
        await h.SignInAgain();
        Assert.Equal(["Nora: owl", "Lili: cat", "Aron: "], await All(h));
        using (var no = await h.Nora.Send("PUT", "/api/account/picture", new { picture = "cat" }))
        {
            Assert.Equal(HttpStatusCode.Conflict, no.StatusCode);
            Assert.Contains("Lili has this picture already.", await no.Content.ReadAsStringAsync());
        }

        for (var i = 0; i < 9; i++) await h.Join($"Guest {(char)('A' + i)}");
        var there = (await All(h)).Select(p => p.Split(": ")[1]).Where(p => p.Length > 0).ToList();
        Assert.Equal((11, 11), (there.Count, there.Distinct().Count()));
        // The database itself says no as well, whoever writes to it
        await Assert.ThrowsAsync<DbUpdateException>(() => h.Rows(async db => { (await db.People.SingleAsync(p => p.Name == "Aron")).Picture = "cat"; return await db.SaveChangesAsync(); }));
    }

    /// <summary>The versions from before there were pictures. 0.3.0 is the first one with them.</summary>
    public static TheoryData<string> Older => [.. Directory.GetFiles(Stored.Folder, "*.sql").Select(f => Path.GetFileNameWithoutExtension(f)!).Where(v => Version.Parse(v) < new Version(0, 3, 0))];

    /// <summary>What a released version left behind has no such column. That everything else in it stays is <see cref="StoredTests"/>.</summary>
    [Theory]
    [MemberData(nameof(Older))]
    public async Task After_an_update_everybody_has_their_letter_until_they_choose(string version)
    {
        var path = Path.Combine(at, "movo.db");
        Stored.Fill(path, version);
        await using (var db = Stored.Open(path))
        {
            Assert.Equal(["People.Picture"], Growth.Run(db).Where(d => d.Contains("People.", StringComparison.Ordinal)));
            var all = await db.People.OrderBy(p => p.Id).ToListAsync();
            Assert.NotEmpty(all);
            Assert.All(all, p => Assert.Null(p.Picture));
            all[0].Picture = "night-train";
            await db.SaveChangesAsync();
            // One picture, one person: also in a home that is older than this rule
            db.People.Add(new() { Id = "second", Name = "Somebody else", Picture = "night-train" });
            await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        }

        await using (var db = Stored.Open(path))
        {
            // The next start finds nothing to do
            Assert.Empty(Growth.Run(db));
            Assert.Equal("night-train", (await db.People.OrderBy(p => p.Id).FirstAsync()).View().Picture);
        }
    }

    /// <summary>The same with movo running on it: those who were here stay as they were, and somebody new has a picture.</summary>
    [Theory]
    [MemberData(nameof(Older))]
    public async Task In_an_older_home_only_somebody_new_gets_one(string version)
    {
        await using var h = await Whole.Open();
        await h.Restart(() =>
        {
            foreach (var file in Directory.GetFiles(h.Data, "movo.db*")) File.Delete(file);
            Stored.Fill(Path.Combine(h.Data, "movo.db"), version);
        });
        var before = await h.Rows(db => db.People.AsNoTracking().ToListAsync());
        Assert.All(before, p => Assert.Null(p.Picture));
        // What is stored there has every value a column can have, so more than one of them is an owner
        var owner = await h.App.SignIn(before.First(p => p.Role is Role.Owner).Name);
        Assert.Empty((await owner.Send("GET", "/api/account/pictures").Json()).GetProperty("taken").EnumerateArray());

        var secret = (await owner.Send("POST", "/api/invites", new { role = "member", skipsApproval = false, times = 2, endsAt = h.Clock.GetUtcNow().AddDays(7) }).Json()).Text("secret");
        var pictures = new List<string>();
        foreach (var name in new[] { "Somebody new", "One more" })
            pictures.Add((await h.From("192.168.1.31").Send("POST", "/api/invites/join", new { secret, jellyfin = false, name, password = "another green sofa", email = (string?)null }).Json()).GetProperty("person").Text("picture")!);
        Assert.Equal(2, pictures.Where(p => p.Length > 0).Distinct().Count());
        Assert.Equal(pictures.Order(), (await owner.Send("GET", "/api/account/pictures").Json()).GetProperty("taken").EnumerateArray().Select(t => t.Text("picture")!).Order());
        Assert.Equal(before.Count, await h.Rows(db => db.People.CountAsync(p => p.Picture == null)));
        // Whoever was here chooses when they like
        using (var no = await owner.Send("PUT", "/api/account/picture", new { picture = pictures[0] })) Assert.Equal(HttpStatusCode.Conflict, no.StatusCode);
        await Choose(owner, "a-picture-of-tomorrow");
        Assert.Equal("a-picture-of-tomorrow", (await Me(owner)).Text("picture"));
    }
}
