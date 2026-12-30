using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Catalogue.Tests;

/// <summary>A folder can have a quality of its own, when it is sure what goes into it before there is a release.</summary>
public sealed class FolderQualityTests
{
    static LibraryFolderForm Form(Home home, string? quality, string? tag = null) => new(home.Movies, TitleKind.Movie, tag, quality);

    [Fact]
    public async Task It_is_kept_and_goes_away_again()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var folder = await nora.Send("POST", "/api/library/folders?read=false", Form(home, "small")).Read<LibraryFolderView>();
        Assert.Equal(("small", true), (folder.QualityId, folder.MayHaveQuality));
        Assert.Equal("small", Assert.Single(await home.Library.Folders()).QualityId);

        Task<LibraryFolderView> Put(LibraryFolderForm form) => nora.Send("PUT", $"/api/library/folders/{folder.Id}?read=false", form).Read<LibraryFolderView>();
        // A form from before this movo says nothing about it, and changes nothing
        Assert.Equal("small", (await Put(Form(home, null))).QualityId);
        Assert.Equal("best", (await Put(Form(home, "best"))).QualityId);
        await home.Restart();
        nora = await home.App.SignIn("Nora", Role.Owner);
        Assert.Equal("best", Assert.Single(await home.Library.Folders()).QualityId);
        Assert.Null((await Put(Form(home, ""))).QualityId);
        Assert.Null(Assert.Single(await home.Library.Folders()).QualityId);
    }

    [Theory]
    [InlineData(null, true)]
    [InlineData("kids", true)]
    [InlineData("animation", true)]
    [InlineData("documentary", true)]
    [InlineData("4k", false)]
    [InlineData("hdr", false)]
    [InlineData("hungarian", false)]
    public async Task A_folder_that_waits_for_the_file_has_none(string? tag, bool may)
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var said = nora.Send("POST", "/api/library/folders?read=false", Form(home, "small", tag));
        if (may) Assert.Equal(("small", true), await said.Read<LibraryFolderView>() is var f ? (f.QualityId, f.MayHaveQuality) : default);
        else Assert.Equal(("quality", "qualityId"), await said.Problem() is var p ? (p.Code, p.Field) : default);
    }

    [Fact]
    public async Task A_rule_that_comes_later_takes_it_away()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var folder = await nora.Send("POST", "/api/library/folders?read=false", Form(home, "small")).Read<LibraryFolderView>();
        var now = await nora.Send("PUT", $"/api/library/folders/{folder.Id}?read=false", Form(home, null, "4k")).Read<LibraryFolderView>();
        Assert.Equal((null, false), (now.QualityId, now.MayHaveQuality));
    }

    [Fact]
    public async Task Nobody_can_choose_one_that_is_not_there()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        foreach (var wrong in new[] { "nothing-like-it", "Small", new string('x', 500), "small' OR 1=1" })
            Assert.Equal("quality", (await nora.Send("POST", "/api/library/folders?read=false", Form(home, wrong)).Problem()).Code);
        Assert.Empty(await home.Library.Folders());
        var aron = await home.App.SignIn("Aron");
        Assert.Equal(System.Net.HttpStatusCode.Forbidden, (await aron.Send("POST", "/api/library/folders?read=false", Form(home, "small"))).StatusCode);
    }
}
