using Movo.Contracts;

namespace Movo.Catalogue.Tests;

public class NamesTests
{
    static ReleaseFacts Nothing(string _) => Sets.Nothing;

    [Theory]
    [InlineData("The.Quiet.Harbor.2021.1080p.BluRay.x264-GRP", "The Quiet Harbor", 2021)]
    [InlineData("The Quiet Harbor (2021)", "The Quiet Harbor", 2021)]
    [InlineData("the_quiet_harbor_(2021)_[1080p]", "the quiet harbor", 2021)]
    [InlineData("Station 2049 (2017) {tmdb-105}", "Station 2049", 2017)]
    [InlineData("Station.2049.2017.2160p.WEB-DL", "Station 2049", 2017)]
    [InlineData("2061 (2019)", "2061", 2019)]
    [InlineData("2061.2019.1080p", "2061", 2019)]
    [InlineData("2061", "2061", null)]
    [InlineData("[Team] Garden of Rain [1080p]", "Garden of Rain", null)]
    [InlineData("Kőház 2020 1080p WEB-DL", "Kőház", 2020)]
    [InlineData("Mr. Pennywhistle 2 (2020)", "Mr. Pennywhistle 2", 2020)]
    [InlineData("Open Season 2 (2008)", "Open Season 2", 2008)]
    [InlineData("glass orchard", "glass orchard", null)]
    [InlineData("2015 - Paper Lions", "Paper Lions", 2015)]
    [InlineData("(2015) Paper Lions [1080p]", "Paper Lions", 2015)]
    [InlineData("2019 - 2061", "2061", 2019)]
    public void Reads_what_a_film_is_called(string name, string title, int? year) => Assert.Equal(new Called(title, year), Names.Title(name, TitleKind.Movie, Nothing, 2026));

    [Theory]
    [InlineData("Low.Tide.S01E02.1080p.WEB", "Low Tide", null)]
    [InlineData("Night Shift (2020) - S06E01 - Salt", "Night Shift", 2020)]
    [InlineData("low tide 1x02", "low tide", null)]
    [InlineData("[Team] Sky Courier - 14 [720p]", "Sky Courier", null)]
    [InlineData("The Late Table 2023-01-10", "The Late Table", null)]
    [InlineData("Low Tide Season 1", "Low Tide", null)]
    public void Reads_what_a_series_is_called(string name, string title, int? year) => Assert.Equal(new Called(title, year), Names.Title(name, TitleKind.Series, Nothing, 2026));

    [Fact]
    public void A_plain_name_keeps_every_word_and_a_release_name_is_read_by_the_reader()
    {
        // The reader takes "Cut" for a word about the edition
        ReleaseFacts Reader(string name) => name == "Final Cut" ? Nothing(name) with { Title = "Final" } : Nothing(name) with { Title = "Final Cut", Year = 2010, Resolution = 1080 };
        Assert.Equal(new Called("Final Cut", null), Names.Title("Final Cut", TitleKind.Movie, Reader, 2026));
        Assert.Equal(new Called("Final Cut", 2010), Names.Title("Final.Cut.2010.1080p", TitleKind.Movie, Reader, 2026));
        Assert.Equal(new DateOnly(2024, 3, 5), Names.Episodes("The Late Table 5 March 2024", [], n => Nothing(n) with { Aired = new(2024, 3, 5) })!.Day);
    }

    [Theory]
    [InlineData("Low.Tide.S01E02.1080p", "", 1, "2")]
    [InlineData("Low.Tide.S01E02E03.1080p", "", 1, "2 3")]
    [InlineData("Low Tide S01E02-E05", "", 1, "2 3 4 5")]
    [InlineData("Low Tide S01E02-05 720p", "", 1, "2 3 4 5")]
    [InlineData("Low Tide S01E02-1080p", "", 1, "2")]
    [InlineData("Low Tide S01E02-720p", "", 1, "2")]
    [InlineData("low.tide.s01.e02", "", 1, "2")]
    [InlineData("low tide 1x02", "", 1, "2")]
    [InlineData("low tide 1x02-1x03", "", 1, "2 3")]
    [InlineData("Low Tide S00E01", "", 0, "1")]
    [InlineData("Episode 4", "Season 2", 2, "4")]
    [InlineData("04 - Half a Map", "Low Tide/Season 02", 2, "4")]
    [InlineData("04", "Low Tide/2. évad", 2, "4")]
    [InlineData("3. rész", "Low Tide/1. évad", 1, "3")]
    [InlineData("Folge 7", "Two Rivers/Staffel 2", 2, "7")]
    [InlineData("304", "Low Tide/S03", 3, "4")]
    [InlineData("304 - Rust", "Low Tide/Season 3", 3, "4")]
    [InlineData("01", "Low Tide/Specials", 0, "1")]
    [InlineData("[Team] Sky Courier - 14 [720p]", "Sky Courier", null, "14")]
    [InlineData("[Team] Sky Courier - 14v2 (1080p)", "", null, "14")]
    public void Reads_which_episodes_a_file_holds(string stem, string folders, int? season, string episodes)
    {
        var holds = Names.Episodes(stem, folders.Split('/', StringSplitOptions.RemoveEmptyEntries), Nothing);
        Assert.Equal((season, episodes), (holds!.Season, string.Join(' ', holds.Episodes)));
    }

    [Fact]
    public void Reads_a_day_in_place_of_an_episode() => Assert.Equal(new DateOnly(2023, 1, 10), Names.Episodes("The.Late.Table.2023.01.10.720p", [], Nothing)!.Day);

    [Theory]
    [InlineData("Low Tide - behind the camera")]
    [InlineData("Low Tide 1080p")]
    public void Says_when_there_is_no_episode_in_a_name(string stem) => Assert.Null(Names.Episodes(stem, [], Nothing));

    [Theory]
    [InlineData("sample", .05, true)]
    [InlineData("the.quiet.harbor.2021-sample", .05, true)]
    [InlineData("Harbor-trailer", .1, true)]
    [InlineData("Free Sample", 4, false)]
    [InlineData("Trailer Park", .2, false)]
    [InlineData("The.Quiet.Harbor.2021.Trailer.1080p", .06, true)]
    [InlineData("The.Quiet.Harbor.2021.sample.1080p.x264-GRP", .06, true)]
    [InlineData("The.Quiet.Harbor.2021.Trailer.1080p", 4, false)]
    [InlineData("Trailer Park Boys 2001 S01E01", .2, false)]
    public void Knows_samples_and_trailers(string stem, double gb, bool extra) => Assert.Equal(extra, Names.IsExtra(stem, (long)(gb * 1e9)));

    [Theory]
    [InlineData("Dune.srt", true)]
    [InlineData("Dune.hu.forced.srt", true)]
    [InlineData("Dune.nfo", true)]
    [InlineData("Dune.Part.Two.srt", false)]
    [InlineData("Dune.mkv", false)]
    [InlineData("Dune notes.txt", false)]
    public void Knows_which_small_files_belong_to_a_film(string file, bool belongs) => Assert.Equal(belongs, Names.IsBeside(file, "Dune"));

    [Theory]
    [InlineData("Élősködők", "eloskodok")]
    [InlineData("Amélie: Le film!", "amelie le film")]
    [InlineData("Mr. Robot & Co.", "mr robot and co")]
    [InlineData("Nobody's Dog", "nobodys dog")]
    [InlineData("雨の庭", "雨の庭")]
    public void Compares_names_without_accents_and_signs(string name, string plain) => Assert.Equal(plain, Titles.Fold(name));

    [Fact]
    public void Knows_a_picture_by_what_is_in_it()
    {
        Assert.Equal((true, 2, 3), Art.Look(Movo.Fakes.Outside.FakeTmdb.Png(2, 3, new byte[7 * 3])));
        Assert.Equal((false, 640, 480), Art.Look([0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 1, 2, 0xFF, 0xC0, 0, 17, 8, 0x01, 0xE0, 0x02, 0x80, 3, 1, 2, 3, 4]));
        Assert.Null(Art.Look("<html>not a picture, whatever its name says</html>"u8));
        Assert.Null(Art.Look([0xFF, 0xD8]));
    }
}
