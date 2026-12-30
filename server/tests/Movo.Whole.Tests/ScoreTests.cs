using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Scores in a home that was there before them, and what a backup carries of them.</summary>
public sealed class ScoreTests
{
    const string Key = "a1b2c3d4e5";
    static Imdb Imdb(Whole h) => h.App.Services.GetRequiredService<Imdb>();

    static async Task<TitleView> Later(Whole h, HttpClient who, string id)
    {
        await who.Send("GET", $"/api/titles/{id}").Read<TitleView>();
        await h.App.Services.GetRequiredService<Omdb>().Settled();
        return await who.Send("GET", $"/api/titles/{id}").Read<TitleView>();
    }

    [Theory]
    [InlineData("0.1.0")]
    [InlineData("0.1.1")]
    public async Task A_home_of_an_older_version_gets_them_without_doing_anything(string version)
    {
        await using var h = await Whole.Open();
        await h.Restart(() =>
        {
            foreach (var file in Directory.GetFiles(h.Data, "movo.db*")) File.Delete(file);
            Stored.Fill(Path.Combine(h.Data, "movo.db"), version);
        });
        // Its own keys are gone with the made-up ones of the file, so the owner comes in by the back door
        var nora = await h.App.SignIn("Zoe", Role.Owner);
        await nora.Send("PUT", "/api/catalogue/key", new { key = "test-key-0123456789" }).Json();
        var scores = await nora.Send("GET", "/api/catalogue/scores").Read<ScoresView>();
        Assert.Equal((true, ScoresState.Waiting, true, ScoresState.Missing), (scores.Imdb.On, scores.Imdb.State, scores.Omdb.On, scores.Omdb.State));

        await nora.Send("GET", "/api/titles/m-101").Read<TitleView>();
        await Imdb(h).Look(default);
        await nora.Send("PUT", "/api/catalogue/scores/key", new { key = Key }).Json();
        Assert.Equal([ScoreFrom.Imdb, ScoreFrom.RottenTomatoes, ScoreFrom.Metacritic], (await Later(h, nora, "m-101")).Scores.Select(s => s.From));
        Assert.Empty(h.Strayed);
    }

    [Fact]
    public async Task A_backup_has_the_key_and_not_the_file()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        await Later(h, h.Nora, "m-101");
        await Imdb(h).Look(default);
        await h.Nora.Send("PUT", "/api/catalogue/scores/key", new { key = Key }).Json();
        Assert.Equal(3, (await Later(h, h.Nora, "m-101")).Scores.Count);
        var backup = (await h.Nora.Send("POST", "/api/backup").Json()).Text("id")!;
        await h.Nora.Send("DELETE", "/api/catalogue/scores/key").Json();
        Assert.Equal(ScoreFrom.Imdb, Assert.Single((await Later(h, h.Nora, "m-101")).Scores).From);
        File.Delete(Path.Combine(h.Data, "imdb.scores"));
        await h.Nora.Send("POST", $"/api/backup/{backup}/restore", new { password = Whole.Password }).Json();
        await h.SignInAgain();
        Assert.Equal((ScoresState.Fine, "••••••••"), (await h.Nora.Send("GET", "/api/catalogue/scores").Read<ScoresView>()).Omdb is var back ? (back.State, back.Key) : default);
        Assert.False(File.Exists(Path.Combine(h.Data, "imdb.scores")));
        // OMDb's word for IMDb stands in until the file is here again
        Assert.Equal([Omdb.Credit], (await Later(h, h.Nora, "m-101")).ScoreCredits);
        await Imdb(h).Look(default);
        Assert.Equal([Movo.Catalogue.Imdb.Credit, Omdb.Credit], (await Later(h, h.Nora, "m-101")).ScoreCredits);
    }
}
