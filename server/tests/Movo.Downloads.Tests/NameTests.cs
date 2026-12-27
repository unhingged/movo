using System.Text;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>Needs the reader of release names that Movo.Indexers has: MOVO_NAMES="path of a built Movo.Indexers.dll".</summary>
sealed class NamesTheory : TheoryAttribute
{
    public NamesTheory() { if (Names.Real is null) Skip = "MOVO_NAMES isn't set."; }
}

/// <summary>The checks with names as they are on real sites, read by the real reader. "+" is a file, "code: why" what movo asks, "=" what lands.</summary>
public class NameTests
{
    static byte[] Film(double minutes, string sound) => FakeFilm.Matroska(minutes, sound.Split(','));

    [NamesTheory]
    // The language is only in the name
    [InlineData("Past.Lives.2023.1080p.BluRay.x264.HUN-PELIKAN", "Past.Lives.2023.1080p.BluRay.x264.HUN-PELIKAN.mkv", "und", null)]
    [InlineData("Past.Lives.2023.iTALiAN.1080p.WEB.h264-ONE", "past.lives.2023.italian.1080p.web.h264-one.mkv", "und", "lang: The name says it is in Italian.")]
    [InlineData("Past.Lives.2023.GERMAN.1080p.BluRay.x264-TWO", "two-pastlives-1080p.mkv", "und", "lang: The name says it is in German.")]
    // DL is German next to the original
    [InlineData("Past.Lives.2023.GERMAN.DL.1080p.BluRay.x264-TWO", "two-pastlives-1080p.mkv", "und", null)]
    [InlineData("Past.Lives.2023.TRUEFRENCH.1080p.WEB-DL.H265-SIX", "Past.Lives.2023.TRUEFRENCH.1080p.WEB-DL.H265-SIX.mkv", "und", "lang: The name says it is in French.")]
    [InlineData("Past.Lives.2023.MULTi.1080p.WEB.x264-SIX", "Past.Lives.2023.MULTi.1080p.WEB.x264-SIX.mkv", "und", null)]
    // The sound in the file wins over the name
    [InlineData("Past.Lives.2023.HUN.ENG.1080p.WEB-DL.DDP5.1.H.264-SEVEN", "Past.Lives.2023.HUN.ENG.1080p.WEB-DL.DDP5.1.H.264-SEVEN.mkv", "hun,eng", null)]
    [InlineData("Past.Lives.2023.HUNGARIAN.1080p.WEB-DL.H264-SEVEN", "Past.Lives.2023.HUNGARIAN.1080p.WEB-DL.H264-SEVEN.mkv", "eng", "lang: The name says Hungarian, but the sound is only in English.")]
    [InlineData("Past.Lives.2023.1080p.WEB-DL.H264-SEVEN", "Past.Lives.2023.1080p.WEB-DL.H264-SEVEN.mkv", "ita", "lang: The sound is only in Italian.")]
    // Subtitles aren't sound
    [InlineData("Past.Lives.2023.1080p.WEB-DL.HUNSUB.H264-SEVEN", "Past.Lives.2023.1080p.WEB-DL.HUNSUB.H264-SEVEN.mkv", "eng", null)]
    // Another film, and names that say nothing
    [InlineData("[ www.example.org ] Past.Lives.2023.1080p.WEB-DL.x264-SEVEN", "seven-pl23.mkv", "eng", null)]
    [InlineData("Past.Lives.2023.1080p.WEB-DL.x264-SEVEN", "Past.Tense.2023.1080p.WEB-DL.x264-SEVEN.mkv", "eng", "name: The file is called \"Past Tense\".")]
    [InlineData("Past.Lives.2023.PROPER.REPACK.2160p.UHD.BluRay.REMUX.HDR.HEVC.TrueHD.7.1.Atmos-SEVEN", "Past Lives (2023) [2160p] [4K] [BluRay] [5.1].mkv", "eng", null)]
    public async Task A_film(string release, string file, string sound, string? asks)
    {
        await using var home = await Home.Open();
        var job = await home.Job(await home.Arrives("m-666277", release, new() { [$"{release}/{file}"] = Film(106, sound) }));
        Assert.Equal(asks, job.Doubt is { } d ? $"{d.Code}: {d.Why}" : null);
        if (asks is null) Assert.Equal(["Movies/Past Lives (2023)/Past Lives (2023).mkv"], home.InLibrary);
    }

    [NamesTheory]
    [InlineData("Paddington.Collection.2014-2017.1080p.BluRay.x264-ONE", "Paddington.2014.1080p.BluRay.x264-ONE.mkv|Paddington.2.2017.1080p.BluRay.x264-ONE.mkv", "two", "Paddington.2.2017.1080p.BluRay.x264-ONE.mkv")]
    [InlineData("Paddington 1-2 (2014-2017) 1080p", "Paddington (2014)/Paddington (2014) 1080p.mkv|Paddington 2 (2017)/Paddington 2 (2017) 1080p.mkv", "two", "Paddington 2 (2017)/Paddington 2 (2017) 1080p.mkv")]
    // One film in two parts
    [InlineData("Paddington.2.2017.DVDRip.XviD-ONE", "CD1/one-paddington2-cd1.avi|CD2/one-paddington2-cd2.avi", null, null)]
    public async Task Several_films(string release, string files, string? code, string? chosen)
    {
        await using var home = await Home.Open();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var job = await home.Job(await home.Arrives("m-346648", release, files.Split('|').ToDictionary(f => $"{release}/{f}", f => f.EndsWith("avi", StringComparison.Ordinal) ? Encoding.ASCII.GetBytes("RIFF" + new string('x', 4000)) : Film(100, "eng"))));
        Assert.Equal(code, job.Doubt?.Code);
        if (chosen is null) Assert.Equal(2, home.InLibrary.Count());
        else Assert.Equal(chosen, Path.GetRelativePath(release, Assert.Single(Assert.Single(await nora.Send("GET", "/api/checks").Read<IReadOnlyList<CheckView>>()).Files, f => f.Chosen).Path));
    }

    [NamesTheory]
    // Ranges, in the ways people write them
    [InlineData("Slow.Horses.S01.1080p.WEB-DL.H264-ONE", "Slow.Horses.S01E01-E03.1080p.WEB-DL.mkv|Slow.Horses.S01E04E05E06.1080p.WEB-DL.mkv", null, "S01E01-E03|S01E04-E06")]
    [InlineData("Slow.Horses.S01.1080p.WEB-DL.H264-ONE", "slow.horses.s01e01-03.1080p.mkv|slow.horses.1x04-06.mkv", null, "S01E01-E03|S01E04-E06")]
    [InlineData("Slow Horses Season 1 Complete 1080p WEB x265", "Season 1/01 - Failure's Contagious.mkv|Season 1/E02 - Work Drinks.mkv", "missing: Episodes 3, 4, 5 and 6 of season 1 aren't inside.", null)]
    [InlineData("Slow.Horses.S01.720p.WEB-DL.H264-ONE", "Slow.Horses.S01E01-E02.720p.mkv|Slow.Horses.S01E03-E04.720p.mkv", "missing: Episodes 5 and 6 of season 1 aren't inside.", null)]
    [InlineData("Slow.Horses.S01.720p.WEB-DL.H264-ONE", "Slow.Horses.S01E01-E03.720p.mkv|Slow.Horses.S01E03-E06.720p.mkv", "two: S01E03 is inside twice.", null)]
    // A day in place of the number: one episode a week from the first of April
    [InlineData("Slow.Horses.S01.720p.WEB-DL.H264-ONE", "Slow.Horses.2022.04.01.720p.mkv|Slow.Horses.2022.04.08.720p.mkv|Slow.Horses.2022.04.15.720p.mkv|Slow.Horses.2022.04.22.720p.mkv|Slow.Horses.2022.04.29.720p.mkv|Slow.Horses.2022.05.06.720p.mkv", null, "S01E01|S01E02|S01E03|S01E04|S01E05|S01E06")]
    [InlineData("Slow.Horses.S01.720p.WEB-DL.H264-ONE", "Slow.Horses.2022.04.02.720p.mkv", "name: The names inside don't say which episodes these are.", null)]
    public async Task Episodes(string release, string files, string? asks, string? lands)
    {
        await using var home = await Home.Open();
        var job = await home.Job(await home.Arrives("s-95480", release, files.Split('|').ToDictionary(f => $"{release}/{f}", _ => Film(50, "eng")), seasons: [1]));
        Assert.Equal(asks, job.Doubt is { } d ? $"{d.Code}: {d.Why}" : null);
        if (lands is not null) Assert.Equal(lands.Split('|').Select(l => $"Series/Slow Horses (2022)/Season 01/Slow Horses {l}.mkv"), home.InLibrary);
    }
}
