using System.Text.Json;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Somebody asks first and connects everything afterwards. Each step goes on as soon as what it waited for is there, not when its next turn comes.</summary>
public sealed class LaterTests
{
    [Fact]
    public async Task What_somebody_asked_for_goes_on_as_soon_as_each_thing_is_connected()
    {
        await using var h = await Whole.Open();
        var nora = await h.Owner();
        await nora.Send("PUT", "/api/catalogue/key", new { key = "test-key-0123456789" }).Json();
        await nora.Send("POST", "/api/setup/done").Json();
        var id = (await nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;

        await Wait(h);
        Assert.Equal(("nothing", "sites", "There is no indexer for movies yet, so movo can't look for it."), await Stuck(h, id));

        var added = await nora.Send("POST", "/api/indexers", new { site = "torznab", name = "Northlight", address = $"{h.Address}/torznab/good", key = "invented", anyWay = false }).Json();
        Assert.True(added.GetProperty("indexer").ValueKind is JsonValueKind.Object, added.ToString());
        await AtOnce(h, async () => (await Stuck(h, id)).Code == "client", id);
        Assert.Equal(("found", "client", "No download app for torrents is connected. movo keeps the release and sends it once one is connected."), await Stuck(h, id));
        Assert.True((await h.Request(id)).GetProperty("request").GetProperty("stuck").GetProperty("missing").GetBoolean());

        await Wait(h);
        Assert.Empty(h.Torrents.All);
        var signIn = new { address = $"{h.Address}/qbittorrent", user = "admin", password = "right" };
        var tried = await nora.Send("POST", "/api/clients/qBittorrent/try", signIn).Json();
        await nora.Send("PUT", "/api/clients/qBittorrent", new { signIn, theirs = tried.Text("theirs"), ours = h.Downloads }).Json();
        await AtOnce(h, () => Task.FromResult(h.Torrents.All.Any()), id);

        // The film is there, and there is no folder for it yet
        await Wait(h);
        Assert.Empty(h.InLibrary);
        Assert.Contains("There is no folder for movies yet", (await Stuck(h, id)).Text, StringComparison.Ordinal);
        await nora.Send("POST", "/api/library/folders", new { path = h.Movies, kind = "movie" }).Json();
        await AtOnce(h, async () => await h.State(id) == "ready", id);

        Assert.Single(h.InLibrary, f => f.EndsWith(".mkv", StringComparison.Ordinal));
        Assert.Single(h.Torrents.Did, d => d.StartsWith("add ", StringComparison.Ordinal));
    }

    /// <summary>Long enough for the pauses between two tries to grow.</summary>
    static async Task Wait(Whole h)
    {
        for (var i = 0; i < 8; i++) { await h.Round(); h.Clock.Ahead += TimeSpan.FromMinutes(11); }
        await h.Round();
    }

    /// <summary>A few rounds in which no time passes, so nothing can have come from waiting.</summary>
    static async Task AtOnce(Whole h, Func<Task<bool>> so, string id)
    {
        for (var i = 0; i < 6 && !await so(); i++) await h.Round();
        Assert.True(await so(), (await h.Request(id)).GetProperty("request").ToString());
    }

    static async Task<(string State, string? Code, string Text)> Stuck(Whole h, string id)
    {
        var r = (await h.Request(id)).GetProperty("request");
        var s = r.GetProperty("stuck");
        return s.ValueKind is JsonValueKind.Null ? (r.Text("state")!, null, "") : (r.Text("state")!, s.Text("code"), s.Text("text")!);
    }
}
