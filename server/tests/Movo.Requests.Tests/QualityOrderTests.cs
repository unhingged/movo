using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>Several can say which quality counts: this one title, the folder it goes into, and the household. The nearest one wins.</summary>
public sealed class QualityOrderTests
{
    const string PastLives = "m-666277", Parasite = "m-496243";

    static LibraryFolder Movies(string? quality) => new("movies", "/media/Movies", TitleKind.Movie, quality, null);
    static LibraryFolder Kids(string? quality) => new("kids", "/media/Kids", TitleKind.Movie, quality, "kids");

    static RequestChange Change(string? quality = null, string? folder = null) => new(null, null, quality, null, null, null, folder);

    static async Task<string> Taken(House h, string id)
    {
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        return Assert.Single(h.Downloads.Started).Name;
    }

    [Theory]
    // Nobody says anything: the household's, which takes the best 1080p
    [InlineData(null, null, null, "Past.Lives.2023.1080p.WEB-DL-ONE")]
    // The folder comes before the household
    [InlineData(null, "tiny", null, "Past.Lives.2023.720p.WEB-DL-THREE")]
    // This one title comes before its folder
    [InlineData("tv", "tiny", null, "Past.Lives.2023.1080p.WEB-DL-ONE")]
    // A folder chosen for the request brings its own along, and one without any leaves it to the household
    [InlineData(null, null, "tiny", "Past.Lives.2023.720p.WEB-DL-THREE")]
    [InlineData(null, "tiny", "", "Past.Lives.2023.1080p.WEB-DL-ONE")]
    // A quality that was deleted says nothing
    [InlineData(null, "gone", null, "Past.Lives.2023.1080p.WEB-DL-ONE")]
    public async Task This_title_then_its_folder_then_the_household(string? title, string? folder, string? chosen, string takes)
    {
        await using var h = await House.Open();
        h.Releases.Own = h.Releases.Own with { All = [.. h.Releases.Own.All, new("tiny", "Only 720p", "720p")] };
        h.Releases.Judges = q => q == "tiny" ? o => o.Facts.Resolution == 720 : null;
        h.Downloads.Folders.AddRange([Movies(folder), Kids(chosen is { Length: > 0 } ? chosen : null)]);
        h.Library.All.Add(Kids(null));
        var id = await h.Ask(h.Aron, PastLives);
        if (title is not null || chosen is not null) await h.Nora.Send("PATCH", $"/api/requests/{id}", Change(title, chosen is null ? null : "kids")).Read<string>();
        Assert.Equal(takes, await Taken(h, id));
        // What counted isn't written into the wish: only what somebody chose is
        Assert.Equal(title, (await h.Request(id)).Wish.QualityId);
    }

    [Fact]
    public async Task The_page_says_which_folder_the_quality_comes_from()
    {
        await using var h = await House.Open();
        h.Downloads.Folders.Add(Movies("small"));
        var id = await h.Ask(h.Aron, PastLives);
        async Task<RequestPage> Page() => await h.Nora.Send("GET", $"/api/requests/{id}").Read<RequestPage>();
        Assert.Equal(("small", "/media/Movies"), ((await Page()).Choices!.Default, (await Page()).Choices!.Folder));
        h.Downloads.Folders.Clear();
        Assert.Equal(("tv", null), ((await Page()).Choices!.Default, (await Page()).Choices!.Folder));
    }

    [Fact]
    public async Task A_folder_whose_quality_changes_while_a_request_is_searching()
    {
        await using var h = await House.Open();
        h.Releases.Own = h.Releases.Own with { All = [.. h.Releases.Own.All, new("hd", "Never 4K", "1080p")] };
        h.Releases.Judges = q => q == "hd" ? o => o.Facts.Resolution == 1080 : null;
        h.Downloads.Folders.Add(Movies(null));
        var id = await h.Ask(h.Aron, Parasite);
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        // The household would take the 4K one. In the middle of the search its folder says otherwise
        h.Releases.OnSearch = async () =>
        {
            h.Releases.OnSearch = null;
            h.Downloads.Folders[0] = Movies("hd");
            await h.Say(new TasteChanged());
        };
        await h.Settle();
        Assert.Equal("Parasite.2019.1080p-TWO", Assert.Single(h.Downloads.Started).Name);
        Assert.Equal(RequestState.Downloading, await h.State(id));
        // What is on its way stays, whatever is chosen afterwards
        h.Downloads.Folders[0] = Movies("best");
        await h.Say(new TasteChanged());
        await h.Later(TimeSpan.FromHours(1));
        Assert.Single(h.Downloads.Started);
    }

    [Fact]
    public async Task What_found_nothing_looks_again_only_when_something_fits_now()
    {
        await using var h = await House.Open();
        h.Downloads.Folders.Add(Movies("best"));
        var id = await h.Ask(h.Aron, PastLives);
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        Assert.Equal(RequestState.Nothing, await h.State(id));
        var asked = h.Releases.Searches.Count;
        // Still nothing in 4K: the sites aren't asked for every press on the quality page
        await h.Say(new TasteChanged());
        await h.Run();
        Assert.Equal((RequestState.Nothing, asked), (await h.State(id), h.Releases.Searches.Count));
        h.Downloads.Folders[0] = Movies("tv");
        await h.Say(new TasteChanged());
        await h.Run();
        // What the sites said a moment ago is enough, so nobody is asked twice
        Assert.Equal((RequestState.Downloading, asked), (await h.State(id), h.Releases.Searches.Count));
        Assert.Equal("Past.Lives.2023.1080p.WEB-DL-ONE", Assert.Single(h.Downloads.Started).Name);
    }
}
