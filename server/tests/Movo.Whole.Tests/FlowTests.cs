using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>From asking to watching, with every part real.</summary>
public sealed class FlowTests
{
    [Fact]
    public async Task A_film_somebody_asks_for_is_in_the_library_and_they_hear_about_it()
    {
        await using var h = await Whole.Open();
        await h.SetUp(player: true);
        var aron = await h.Join("Aron");
        var ask = await aron.Send("POST", "/api/requests", new { titleId = "m-101" }).Json();
        var id = ask.Text("requestId")!;
        Assert.Equal(("asked", "asked"), (ask.Text("outcome"), await h.State(id)));
        await h.Round();
        Assert.Equal("asked", await h.State(id));
        Assert.Empty(h.Torrents.All);

        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Json();
        await h.Until(id, "ready");

        Assert.Contains(h.InLibrary, f => f.StartsWith("Movies/The Quiet Harbor (2021)/", StringComparison.Ordinal));
        // It keeps being shared from the finished folder
        Assert.Single(h.Torrents.All);
        Assert.Equal("here", (await aron.Send("GET", "/api/titles/m-101").Json()).GetProperty("standing").Text("kind"));
        Assert.Contains(h.Jellyfin.Heard, x => x.Path.Contains("The Quiet Harbor"));
        await h.Until(async () => (await aron.Send("GET", "/api/notes").Json()).GetProperty("notes").EnumerateArray().Any(n => n.Text("kind") == "ready"));
    }

    /// <summary>In the running movo nothing waits for anything else. In a real run after a hard end, filing and a look at the library counted the same new title at the same moment, and one of them broke.</summary>
    [Fact]
    public async Task A_new_title_is_counted_twice_at_the_same_moment()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        var library = h.App.Services.GetRequiredService<Catalogue.Library>();
        for (var i = 0; i < 12; i++)
        {
            await h.Rows(async db => await db.Set<Catalogue.HeldTitle>().ExecuteDeleteAsync());
            await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Task.Run(() => library.Count(["m-101"], default))));
        }

        Assert.Equal("here", (await h.Nora.Send("GET", "/api/titles/m-101").Json()).GetProperty("standing").Text("kind"));
    }

    [Fact]
    public async Task A_season_comes_by_usenet()
    {
        await using var h = await Whole.Open();
        await h.SetUp(torrents: false, usenet: true);
        h.Usenet.Brings = name => Enumerable.Range(1, 6).ToDictionary(e => $"Low.Tide.S01E{e:00}.1080p.WEB-DL.mkv", _ => FakeFilm.Matroska(52, ["eng"]));
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "s-201", seasons = new[] { 1 } }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        Assert.Equal(6, h.InLibrary.Count(f => f.StartsWith("Series/Low Tide", StringComparison.Ordinal)));
        Assert.Equal("part", (await h.Nora.Send("GET", "/api/titles/s-201").Json()).GetProperty("standing").Text("kind"));
    }

    [Fact]
    public async Task movo_goes_on_where_it_was_after_a_restart_at_any_moment()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        for (var i = 0; i < 40 && await h.State(id) != "ready"; i++)
        {
            await h.Round();
            h.Clock.Ahead += TimeSpan.FromSeconds(5);
            await h.Restart();
        }

        Assert.Equal("ready", await h.State(id));
        for (var i = 0; i < 4; i++) { h.Clock.Ahead += TimeSpan.FromSeconds(30); await h.Round(); await h.Restart(); }
        Assert.Single(h.InLibrary, f => f.EndsWith(".mkv", StringComparison.Ordinal));
        Assert.Single(h.Torrents.Did, d => d.StartsWith("add ", StringComparison.Ordinal));
        Assert.Single((await h.Nora.Send("GET", "/api/notes").Json()).GetProperty("notes").EnumerateArray(), n => n.Text("kind") == "ready");
    }

    [Fact]
    public async Task Two_people_press_at_the_same_moment()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var (aron, lili) = (await h.Join("Aron"), await h.Join("Lili"));
        var asked = await Task.WhenAll(Enumerable.Range(0, 12).Select(i => (i % 2 == 0 ? aron : lili).Send("POST", "/api/requests", new { titleId = "m-101" }).Json()));
        var id = Assert.Single(asked.Select(a => a.Text("requestId")!).Distinct());
        Assert.Equal(["Aron", "Lili"], (await h.Request(id)).GetProperty("request").GetProperty("by").EnumerateArray().Select(p => p.Text("name")).Order());

        // Everybody who may says yes at once
        var zita = await h.Join("Zita", Role.Admin);
        await Task.WhenAll(h.Nora.Send("POST", $"/api/requests/{id}/approve"), zita.Send("POST", $"/api/requests/{id}/approve"), h.Nora.Send("POST", $"/api/requests/{id}/approve"));
        await h.Until(id, "ready");
        Assert.Single(h.Torrents.Did, d => d.StartsWith("add ", StringComparison.Ordinal));
        Assert.Single(h.InLibrary, f => f.EndsWith(".mkv", StringComparison.Ordinal));
    }

    /// <summary>Reading which disks there are twice at once used to end the whole program on a Mac.</summary>
    [Fact]
    public async Task People_open_folders_and_try_apps_at_the_same_moment()
    {
        await using var h = await Whole.Open();
        await h.SetUp(usenet: true);
        var nora = h.Nora;
        await Task.WhenAll(Enumerable.Range(0, 160).Select(i => (i % 5) switch
        {
            0 => nora.Send("GET", "/api/folders").Json(),
            1 => nora.Send("GET", $"/api/folders?path={Uri.EscapeDataString(h.Movies)}").Json(),
            2 => nora.Send("POST", "/api/clients/qBittorrent/try", new { address = $"{h.Address}/qbittorrent", user = "admin", password = "right" }).Json(),
            3 => nora.Send("GET", "/api/library/folders").Json(),
            _ => nora.Send("GET", "/api/files/places").Json(),
        }));
    }
}
