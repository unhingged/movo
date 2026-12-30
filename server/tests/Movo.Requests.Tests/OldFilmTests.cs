using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>Who may say that a film from before movo goes, for which file, and for which new copy. Whether the file on the disk still is that one is in ReplaceTests of Movo.Downloads.</summary>
public sealed class OldFilmTests
{
    const string Title = "m-666277", Path = "/media/Movies/Past Lives (2023)/Past.Lives.DVDRip.avi";
    static readonly OldFilm Film = new(Path, 4_100_000_000, new(2020, 1, 1, 0, 0, 0, TimeSpan.Zero), "stamp");
    static readonly OldFile Shown = new(Path, 4_100_000_000, new(2020, 1, 1, 0, 0, 0, TimeSpan.Zero));

    static void Has(House h, HeldFile file) => h.Library.Holdings.AddOrUpdate(Title, new Holding(Title, [file]), (_, old) => old with { Files = [.. old.Files, file] });

    static async Task<RequestPage> Page(House h, string id, HttpClient? who = null) => await (who ?? h.Nora).Send("GET", $"/api/requests/{id}").Read<RequestPage>();

    /// <summary>Lili asked for it, movo got a first copy, and the film from before movo is still there beside it.</summary>
    static async Task<(House House, string Id)> Here()
    {
        var h = await House.Open();
        Has(h, House.File(Path, 4.1));
        h.Downloads.Older.Add(Path);
        h.Downloads.Film = Film;
        var id = Ids.New();
        await h.Db(async db =>
        {
            var lili = await db.People.Where(p => p.Name == "Lili").Select(p => p.Id).FirstAsync();
            var r = new Request { Id = id, TitleId = Title, Kind = TitleKind.Movie, TitleName = "Past Lives", Year = 2023, AskedAt = h.Clock.Now, Wish = Looker.Usual, Pieces = [Planner.Movie], State = RequestState.Ready, DoneAt = h.Clock.Now };
            r.Askers.Add(new() { RequestId = id, PersonId = lili, At = h.Clock.Now });
            db.Add(r);
            return await db.SaveChangesAsync();
        });
        return (h, id);
    }

    static async Task<OfferView> Offer(House h, string id)
    {
        await Page(h, id);
        await h.Run();
        return (await Page(h, id)).Offers.First(o => o.Fits);
    }

    static Task<HttpResponseMessage> Take(House h, HttpClient who, string id, string offer, OldFile? old) => who.Send("POST", $"/api/requests/{id}/take", new TakeRelease(offer, false, old));

    [Fact]
    public async Task The_yes_goes_along_with_the_release_it_was_for_and_the_page_says_what_became_of_it()
    {
        var (h, id) = await Here();
        await using var _ = h;
        var offer = await Offer(h, id);
        Assert.Equal((Shown, false, null), ((await Page(h, id)).Old, (await Page(h, id)).Stays, (await Page(h, id)).Both));
        await Take(h, h.Nora, id, offer.Id, Shown).Read<string>();
        await h.Settle();
        var row = Assert.Single(h.Downloads.Started);
        Assert.Equal(Film with { By = "Nora" }, row.Order.Old);

        await h.Land(row);
        for (var i = 0; i < 2; i++) await h.Say(new OldFilmSettled(row.Id, id, row.Order.Old!, null));
        await h.Run();
        Assert.Equal(RequestState.Ready, await h.State(id));
        var steps = (await h.Request(id)).Steps;
        Assert.Contains(steps, s => s is { Text: "Nora said that Past.Lives.DVDRip.avi, 4.1 GB, goes when the new one is here", Plain: null });
        Assert.Single(steps, s => s is { Text: "Past.Lives.DVDRip.avi, 4.1 GB, is deleted. Nora said so", Plain: null });
        Assert.Empty(h.Told(NoteKind.Check));
        Assert.All((await h.Request(id)).Fetches, f => Assert.Null(f.Old));
        // Lili sees neither the file nor who said so
        var page = await Page(h, id, h.Lili);
        Assert.Equal((null, false, null), (page.Old, page.Stays, page.Both));
        Assert.DoesNotContain(page.Request.Steps, s => s.Text.Contains("DVDRip"));
    }

    /// <summary>Members can't, a path somebody made up doesn't count, and neither does the page of a minute ago.</summary>
    [Fact]
    public async Task Only_for_who_runs_movo_and_only_the_very_file_on_the_page()
    {
        var (h, id) = await Here();
        await using var _ = h;
        var offer = await Offer(h, id);
        foreach (var who in new[] { h.Aron, h.Lili, h.Mate }) Assert.Equal(403, (int)(await Take(h, who, id, offer.Id, Shown)).StatusCode);
        foreach (var other in new[] { Shown with { Path = "/media/Movies/Coco.mkv" }, Shown with { Size = 1 }, Shown with { ChangedAt = Shown.ChangedAt.AddTicks(1) } })
            Assert.Equal("changed", (await Take(h, h.Nora, id, offer.Id, other).Problem()).Code);
        h.Downloads.Film = null;
        Assert.Equal("changed", (await Take(h, h.Nora, id, offer.Id, Shown).Problem()).Code);
        await h.Settle();
        Assert.Empty(h.Downloads.Started);
        Assert.Equal(RequestState.Ready, await h.State(id));

        // The page says so before: this one stays beside the new one
        Assert.True((await Page(h, id)).Stays);
        await Take(h, h.Nora, id, offer.Id, null).Read<string>();
        await h.Settle();
        Assert.Null(Assert.Single(h.Downloads.Started).Order.Old);
    }

    [Fact]
    public async Task A_series_never()
    {
        await using var h = await House.Open();
        h.Library.Holdings["s-95480"] = new("s-95480", [.. House.Season(1).Select(e => House.File($"/media/Series/{e.Number}.mkv", 2, e))]);
        h.Downloads.Film = Film;
        async Task<BetterCopies> Better() => await h.Nora.Send("GET", "/api/requests/title/s-95480/better?season=1&kind=picture").Read<BetterCopies>();
        await Better();
        await h.Run();
        var b = await Better();
        Assert.Null(b.Old);
        Assert.Equal("old", (await h.Nora.Send("POST", "/api/requests/title/s-95480/better", new SwapCopy(b.Offers[0].Id, 1, WrongKind.Picture, Shown)).Problem()).Code);
        await h.Settle();
        Assert.Empty(h.Downloads.Started);
    }

    /// <summary>Find another copy, on the page of the title, for a film nobody ever asked for.</summary>
    [Fact]
    public async Task Another_copy_from_the_page_of_the_title()
    {
        await using var h = await House.Open();
        Has(h, House.File(Path, 4.1));
        h.Downloads.Older.Add(Path);
        h.Downloads.Film = Film;
        async Task<BetterCopies> Better() => await h.Nora.Send("GET", $"/api/requests/title/{Title}/better?kind=picture").Read<BetterCopies>();
        await Better();
        await h.Run();
        var b = await Better();
        Assert.Equal((Shown, false), (b.Old, b.Stays));
        Assert.Equal("changed", (await h.Nora.Send("POST", $"/api/requests/title/{Title}/better", new SwapCopy(b.Offers[0].Id, null, null, Shown with { Size = 2 })).Problem()).Code);
        Assert.Equal(403, (int)(await h.Lili.Send("POST", $"/api/requests/title/{Title}/better", new SwapCopy(b.Offers[0].Id, null, null, Shown))).StatusCode);
        await h.Nora.Send("POST", $"/api/requests/title/{Title}/better", new SwapCopy(b.Offers[0].Id, null, null, Shown)).Read<AskAnswer>();
        await h.Settle();
        Assert.Equal(Film with { By = "Nora" }, Assert.Single(h.Downloads.Started).Order.Old);
    }

    /// <summary>The yes was for one release. When it doesn't work, movo takes the next one by itself, and then it never touches a film it didn't bring. It asks instead.</summary>
    [Theory]
    [InlineData("fails")]
    [InlineData("broken")]
    [InlineData("next")]
    public async Task One_that_movo_chose_by_itself_replaces_nothing(string how)
    {
        var (h, id) = await Here();
        await using var _ = h;
        var offer = await Offer(h, id);
        if (how == "broken") h.Releases.Broken.Add(offer.Name);
        await Take(h, h.Nora, id, offer.Id, Shown).Read<string>();
        await h.Settle();
        if (how == "fails") await h.Say(new DownloadFailed(h.Downloads.Started.Last().Id, id, "It was broken."));
        if (how == "next") await h.Nora.Send("POST", $"/api/requests/{id}/next").Read<string>();
        await h.Settle();

        var row = h.Downloads.Started.Last();
        Assert.NotEqual(offer.Name, row.Name);
        Assert.Null(row.Order.Old);
        Assert.Null((await Page(h, id)).Both);
        await h.Land(row);
        Has(h, House.File("/media/new.mkv", 8));
        await h.Run();
        Assert.Contains("movo took another one by itself, so it kept the film you had", (await Page(h, id)).Both);
        Assert.Equal("Two copies of Past Lives are here. Should the old one go?", Assert.Single(h.Told(NoteKind.Check)).Text);
    }

    [Fact]
    public async Task Undo_takes_the_yes_back_and_another_choice_needs_its_own()
    {
        var (h, id) = await Here();
        await using var _ = h;
        var offer = await Offer(h, id);
        await Take(h, h.Nora, id, offer.Id, Shown).Read<string>();
        await h.Nora.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        await h.Settle();
        Assert.Empty(h.Downloads.Started);
        Assert.Equal(RequestState.Ready, await h.State(id));

        await Take(h, h.Nora, id, offer.Id, Shown).Read<string>();
        var other = (await Page(h, id)).Offers.First(o => o.Fits && o.Name != offer.Name);
        await Take(h, h.Nora, id, other.Id, null).Read<string>();
        await h.Settle();
        Assert.Equal((other.Name, null), (Assert.Single(h.Downloads.Started).Name, h.Downloads.Started.Single().Order.Old));
    }

    // ---------- movo kept both ----------

    static async Task<(House, string, FakeDownloads.Row)> Kept()
    {
        var (h, id) = await Here();
        await Take(h, h.Nora, id, (await Offer(h, id)).Id, Shown).Read<string>();
        await h.Settle();
        var row = h.Downloads.Started.Single();
        await h.Land(row);
        Has(h, House.File("/media/new.mkv", 8));
        for (var i = 0; i < 2; i++) await h.Say(new OldFilmSettled(row.Id, id, row.Order.Old!, "It isn't the same file any more."));
        await h.Run();
        Assert.Equal("movo kept the film you had. It isn't the same file any more.", (await Page(h, id)).Both);
        Assert.Single(h.Told(NoteKind.Check));
        Assert.Single((await h.Request(id)).Steps, s => s.Text == "Past.Lives.DVDRip.avi stays. It isn't the same file any more.");
        return (h, id, row);
    }

    [Fact]
    public async Task Both_can_stay()
    {
        var (h, id, _) = await Kept();
        await using var _ = h;
        Assert.Equal(403, (int)(await h.Lili.Send("POST", $"/api/requests/{id}/old", new OldChoice(null))).StatusCode);
        await h.Nora.Send("POST", $"/api/requests/{id}/old", new OldChoice(null)).Read<string>();
        Assert.Null((await Page(h, id)).Both);
        Assert.Contains((await h.Request(id)).Steps, s => s.Text == "Nora kept both copies");
        Assert.Equal("late", (await h.Nora.Send("POST", $"/api/requests/{id}/old", new OldChoice(Shown)).Problem()).Code);
    }

    [Fact]
    public async Task Or_the_old_one_goes_as_it_is_on_the_page_now()
    {
        var (h, id, row) = await Kept();
        await using var _ = h;
        h.Downloads.Film = Film with { Size = 5, Stamp = "now" };
        h.Downloads.Goes = async (download, film) =>
        {
            Assert.Equal((row.Id, h.Downloads.Film with { By = "Nora" }), (download, film));
            await h.Say(new OldFilmSettled(download, id, film, null));
        };
        // What the page showed the first time is another file by now
        Assert.Equal("changed", (await h.Nora.Send("POST", $"/api/requests/{id}/old", new OldChoice(Shown)).Problem()).Code);
        await h.Nora.Send("POST", $"/api/requests/{id}/old", new OldChoice((await Page(h, id)).Old)).Read<string>();
        Assert.Null((await Page(h, id)).Both);
        Assert.Contains((await h.Request(id)).Steps, s => s.Text.EndsWith("is deleted. Nora said so", StringComparison.Ordinal));
    }
}
