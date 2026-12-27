using System.Net;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>A release with several seasons inside, "Slow.Horses.S01-S02.1080p": from its name to the last episode. Whatever comes along nobody asked for needs a yes first.</summary>
public sealed class PackTests
{
    const string Pack = "Slow.Horses.S01-S02.1080p-PACK";

    static async Task<House> Open(params (string Name, double Gb)[] has)
    {
        var h = await House.Open();
        h.Releases.Has.RemoveAll(x => x.Name.StartsWith("Slow", StringComparison.Ordinal));
        h.Releases.Has.AddRange(has);
        return h;
    }

    static async Task<RequestPage> Page(House h, string id)
    {
        await h.Nora.Send("GET", $"/api/requests/{id}");
        await h.Run();
        return await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>();
    }

    internal static async Task<string> Refused(Task<HttpResponseMessage> asked)
    {
        var said = await asked;
        Assert.Equal(HttpStatusCode.UnprocessableEntity, said.StatusCode);
        return await said.Content.ReadAsStringAsync();
    }

    [Fact]
    public async Task A_pack_of_both_seasons_is_one_download_with_every_episode()
    {
        await using var h = await Open((Pack, 40), ("Slow.Horses.S01.1080p-ONE", 20), ("Slow.Horses.S02.1080p-ONE", 22), ("Slow.Horses.S01-S02.720p-PACK", 9));
        var id = await h.Ask(h.Aron, "s-95480", [1, 2]);

        // Size and time are those of all its seasons, and only what brings both is counted and listed
        var p = await Page(h, id);
        Assert.Equal((Pack, 1, 40_000_000_000, 12, 0, 2), (p.Gets!.Offer!.Name, p.Gets.Downloads, p.Gets.Size, p.Gets.Episodes, p.Gets.Short, p.Gets.Found));
        Assert.Equal(2, p.Look.Found);
        Assert.Equal([Pack, "Slow.Horses.S01-S02.720p-PACK"], p.Offers.Select(o => o.Name));

        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        var d = Assert.Single(h.Downloads.Started);
        Assert.Equal((Pack, "1, 2"), (d.Name, string.Join(", ", d.Order.Seasons)));

        // One season filed isn't ready yet
        await h.Say(new DownloadFinished(d.Id, id));
        await h.Say(new DownloadLanded(d.Id, id, "s-95480", [.. House.Season(1).Concat(House.Season(2)).Select(e => House.File($"/media/s{e.Season}e{e.Number}.mkv", 3, e))]));
        await h.Run();
        var r = await h.Request(id);
        Assert.Equal((RequestState.Ready, 1), (r.State, r.Fetches.Count));
        Assert.Equal("Slow Horses is ready to watch", Assert.Single(h.Told(NoteKind.Ready)).Text);
    }

    [Theory]
    [InlineData("only season 1 was asked for")]
    [InlineData("season 2 is here already")]
    [InlineData("season 2 was taken out before the yes")]
    public async Task A_season_nobody_asked_for_never_comes_along_unsaid(string how)
    {
        await using var h = await Open((Pack, 40));
        if (how.EndsWith("already", StringComparison.Ordinal)) h.Library.Holdings["s-95480"] = new("s-95480", [House.File("/media/s2.mkv", 20, House.Season(2))]);
        var id = await h.Ask(h.Aron, "s-95480", how.StartsWith("only", StringComparison.Ordinal) ? [1] : [1, 2]);
        if (how.EndsWith("yes", StringComparison.Ordinal)) await h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange([1], null, null, null, null, null, null)).Read<string>();

        // Before anybody says yes the page says what would come along
        var p = await Page(h, id);
        Assert.Null(p.Gets!.Offer);
        var offer = Assert.Single(p.Offers);
        Assert.Equal((false, "Brings season 2 along too"), (offer.Fits, string.Join(", ", offer.WhyNot)));

        // movo doesn't take it by itself, now or later
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        await h.Later(TimeSpan.FromHours(30));
        Assert.Empty(h.Downloads.Started);
        Assert.Equal(RequestState.Nothing, await h.State(id));

        // By hand it's a question, also for somebody who doesn't use the page, and also with a link
        offer = Assert.Single((await Page(h, id)).Offers);
        Assert.Contains("Brings season 2 along too", await Refused(h.Nora.Send("POST", $"/api/requests/{id}/take", new TakeRelease(offer.Id, false))));
        var link = await h.Nora.Send("POST", $"/api/requests/{id}/link", new TakeLink($"magnet:?xt=urn:btih:0123456789012345678901234567890123456789&dn={Pack}")).Read<LinkAnswer>();
        Assert.Contains("Brings season 2 along too", link.Doubt!.WhyNot);
        await h.Settle();
        Assert.Empty(h.Downloads.Started);

        await h.Nora.Send("POST", $"/api/requests/{id}/take", new TakeRelease(offer.Id, true)).Read<string>();
        await h.Settle();
        var d = Assert.Single(h.Downloads.Started);
        Assert.Equal([1], d.Order.Seasons);
        await h.Land(d, House.Season(1));
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(id));
    }

    [Fact]
    public async Task One_season_is_taken_on_its_own_when_it_exists()
    {
        await using var h = await Open((Pack, 40), ("Slow.Horses.S01.1080p-ONE", 20), ("Slow.Horses.S02.1080p-ONE", 22));
        var id = await h.Ask(h.Aron, "s-95480", [1]);
        var p = await Page(h, id);
        Assert.Equal(("Slow.Horses.S01.1080p-ONE", 1), (p.Gets!.Offer!.Name, p.Look.Found));
        Assert.Equal(["Slow.Horses.S01.1080p-ONE"], p.Offers.Select(o => o.Name));
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Equal("Slow.Horses.S01.1080p-ONE", Assert.Single(h.Downloads.Started).Name);
    }

    [Fact]
    public async Task Without_a_pack_that_fits_each_season_is_a_download_and_all_of_them_are_listed()
    {
        await using var h = await Open(("Slow.Horses.S01-S02.720p-PACK", 9), ("Slow.Horses.S01.1080p-ONE", 20), ("Slow.Horses.S02.1080p-ONE", 22));
        var id = await h.Ask(h.Aron, "s-95480", [1, 2]);
        var p = await Page(h, id);
        Assert.Equal((2, 42_000_000_000, 3), (p.Gets!.Downloads, p.Gets.Size, p.Look.Found));
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Equal(["Slow.Horses.S01.1080p-ONE", "Slow.Horses.S02.1080p-ONE"], h.Downloads.Started.Select(d => d.Name).Order());
    }

    [Fact]
    public async Task A_name_that_says_no_season_could_hold_all_of_them()
    {
        await using var h = await Open(("Slow.Horses.1080p-ALL", 90));
        var id = await h.Ask(h.Aron, "s-95480", [1]);
        Assert.Equal(["Its name doesn't say which seasons are inside"], Assert.Single((await Page(h, id)).Offers).WhyNot);
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Empty(h.Downloads.Started);
    }

    [Fact]
    public async Task A_pack_that_fails_is_followed_by_the_seasons_on_their_own()
    {
        await using var h = await Open((Pack, 40), ("Slow.Horses.S01.1080p-ONE", 20), ("Slow.Horses.S02.1080p-ONE", 22));
        var id = await h.Ask(h.Nora, "s-95480", [1, 2]);
        await h.Settle();
        var d = Assert.Single(h.Downloads.Started);
        await h.Say(new DownloadFailed(d.Id, id, "Parts of it are missing."));
        await h.Settle();
        Assert.Equal([Pack, "Slow.Horses.S01.1080p-ONE", "Slow.Horses.S02.1080p-ONE"], h.Downloads.Started.Select(x => x.Name).Order());
    }
}
