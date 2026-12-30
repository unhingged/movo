using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Where a title goes as far as that is sure before there is a release. Its folder may have a quality of its own.</summary>
public class BeforeTests
{
    static LibraryFolder Of(string id, string? tag, string? quality, TitleKind kind = TitleKind.Movie) => new(id, $"/media/{id}", kind, quality, tag);

    static readonly LibraryFolder[] All =
    [
        Of("4k", "4k", "best"), Of("kids", "kids", "small"), Of("anim", "animation", null), Of("movies", null, "tv"), Of("series", null, null, TitleKind.Series),
    ];

    [Theory]
    [InlineData("", null, "movies", "tv")]
    [InlineData("kids", null, "kids", "small")]
    // Its rule wants it, though it has no quality of its own: then the household's counts, not the one of the ordinary folder
    [InlineData("animation", null, "anim", null)]
    [InlineData("animation kids", null, "kids", "small")]
    // Nobody knows yet whether the release will be 4K, so its folder says nothing
    [InlineData("4k", null, "movies", "tv")]
    [InlineData("kids", "movies", "movies", "tv")]
    [InlineData("", "4k", "4k", null)]
    // A folder for series, or one that is gone, isn't an answer for a film
    [InlineData("", "series", "movies", "tv")]
    [InlineData("", "gone", "movies", "tv")]
    public void Goes_by_what_is_sure(string tags, string? chosen, string folder, string? quality)
    {
        var f = Downloads.Where.Before(All, TitleKind.Movie, tags.Split(' ', StringSplitOptions.RemoveEmptyEntries), chosen)!;
        Assert.Equal((folder, quality), (f.Id, f.QualityId));
    }

    [Fact]
    public void Without_a_folder_there_is_none() => Assert.Null(Downloads.Where.Before([Of("series", null, "best", TitleKind.Series)], TitleKind.Movie, [], null));

    [Fact]
    public async Task What_somebody_corrected_counts()
    {
        await using var home = await Home.Open(folders: (library, root) =>
        {
            Directory.CreateDirectory(Path.Combine(root, "Kids"));
            library.All.Add(new("kids", Path.Combine(root, "Kids"), TitleKind.Movie, "small", "kids"));
        });
        var nora = await home.App.SignIn("Nora", Role.Owner);
        async Task<string?> Quality()
        {
            var title = await home.App.With(s => s.GetRequiredService<ICatalogue>().Title("m-346648"));
            return (await home.App.With(s => s.GetRequiredService<IDownloads>().FolderOf(title!, null)))?.QualityId;
        }

        Assert.Equal("small", await Quality());
        var id = await home.Arrives("m-346648", "Paddington.2.2017.1080p", new() { ["Paddington.2.2017.1080p.mkv"] = FakeFilm.Matroska(103, ["eng"]) });
        await nora.Send("POST", $"/api/downloads/{id}/fix", new FixChange(null, ["1080p", "english"], null)).Read<string>();
        await home.Settled();
        Assert.Null(await Quality());
    }
}
