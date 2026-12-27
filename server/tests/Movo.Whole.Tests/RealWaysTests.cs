using Microsoft.Extensions.DependencyInjection;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>What the real SABnzbd 5.2.0 and Jellyfin 12.4 do, all the way through movo.</summary>
public sealed class RealWaysTests
{
    [Fact]
    public async Task A_release_that_SABnzbd_turns_away_makes_room_for_the_next_best()
    {
        await using var h = await Whole.Open();
        await h.SetUp(torrents: false, usenet: true);
        var seen = new List<string>();
        // Each try has a name of its own, and SABnzbd refuses the same file every time
        h.Usenet.Refuses = name => { seen.Add(name.Split(".movo-")[0]); return seen[^1] == seen[0]; };
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        // Not the same one again and again, and the film is there
        Assert.Equal((2, 2), (seen.Count, seen.Distinct().Count()));
        Assert.Single(h.InLibrary, f => f.StartsWith("Movies/The Quiet Harbor (2021)/", StringComparison.Ordinal));
        Assert.Contains("SABnzbd can't use this file. Its own log says why. movo takes the next best release", (await h.Request(id)).ToString().Replace("\\u0027", "'"));
    }

    /// <summary>The Downloads part reads the address that the Server page of Notify remembers. When that is kept elsewhere one day, this fails.</summary>
    [Fact]
    public async Task A_link_in_a_message_leads_to_Jellyfin_at_home()
    {
        await using var h = await Whole.Open();
        await h.SetUp(torrents: false, player: true);
        async Task<string?> Link() { await using var scope = h.App.Services.CreateAsyncScope(); return await scope.ServiceProvider.GetRequiredService<IPlayer>().LinkTo("m-101"); }
        var name = (await h.Nora.Send("GET", "/api/titles/m-101").Json()).Text("name")!;
        h.Jellyfin.Items.Add(("x1", "Movie", name, 2020, "101"));
        // movo reaches it at 127.0.0.1, which is nobody else's Jellyfin
        Assert.Null(await Link());
        var admin = h.From("192.168.1.31", h.OwnersCookie);
        await admin.Send("GET", "/api/server").Json();
        Assert.StartsWith($"http://192.168.1.20:{new Uri(h.Address).Port}/jellyfin/web/#/details?id=x1&", await Link());
    }
}
