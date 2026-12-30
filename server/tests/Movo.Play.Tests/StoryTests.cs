namespace Movo.Play.Tests;

/// <summary>Which episode comes next, without a server.</summary>
public sealed class StoryTests
{
    static readonly DateTimeOffset Then = DateTimeOffset.UnixEpoch;

    static IReadOnlyList<Step> Line(IReadOnlyList<HeldFile> files, params (int Season, int Episodes)[] seasons) => Story.Line([.. seasons.Select(s => new SeasonInfo(s.Season, s.Episodes, null))], files);

    static Dictionary<(int, int), PlaceRow> Rows(params (int Season, int Number, double? At, int Times, int? Played)[] rows) => rows.ToDictionary(r => (r.Season, r.Number), r => new PlaceRow
    {
        PersonId = "a", TitleId = "s-1", Season = r.Season, Episode = r.Number, At = r.At, Times = r.Times, WatchedAt = r.Times > 0 ? Then : null, PlayedAt = r.Played is { } p ? Then.AddHours(p) : null,
    });

    static (int, int)? Next(IReadOnlyList<Step> line, params (int, int, double?, int, int?)[] rows) => Story.Next(line, Rows(rows)) is { } s ? (s.Season, s.Number) : null;

    static readonly IReadOnlyList<Step> Two = Line([.. Theatre.Season(1, 1, 3), .. Theatre.Season(2, 1, 3)], (1, 3), (2, 3));

    [Fact]
    public void Somebody_new_begins_at_the_beginning() => Assert.Equal((1, 1), Next(Two));

    [Fact]
    public void In_the_middle_of_one_it_is_that_one() => Assert.Equal((1, 2), Next(Two, (1, 1, null, 1, 1), (1, 2, 900, 0, 2)));

    [Fact]
    public void After_the_last_of_a_season_comes_the_first_of_the_next() => Assert.Equal((2, 1), Next(Two, (1, 3, null, 1, 1)));

    [Fact]
    public void Whoever_jumped_ahead_goes_on_from_there() => Assert.Equal((2, 2), Next(Two, (1, 1, null, 1, 1), (2, 1, null, 1, 2)));

    [Fact]
    public void Ones_marked_by_hand_are_passed_over() => Assert.Equal((2, 1), Next(Two, (1, 1, null, 1, 1), (1, 2, null, 1, null), (1, 3, null, 1, null)));

    [Fact]
    public void Everything_seen_is_the_end() => Assert.Null(Next(Two, (1, 1, null, 1, 1), (1, 2, null, 1, 2), (1, 3, null, 1, 3), (2, 1, null, 1, 4), (2, 2, null, 1, 5), (2, 3, null, 1, 6)));

    [Fact]
    public void Everything_marked_and_nothing_played_is_the_end_too() => Assert.Null(Next(Line(Theatre.Season(1, 1, 2), (1, 2)), (1, 1, null, 1, null), (1, 2, null, 1, null)));

    [Fact]
    public void Whoever_begins_again_goes_through_it_again() => Assert.Equal((1, 2), Next(Two, (1, 1, null, 2, 9), (1, 2, null, 1, 2), (1, 3, null, 1, 3), (2, 1, null, 1, 4)));

    [Fact]
    public void Nobody_jumps_over_one_that_is_missing()
    {
        var line = Line([.. Theatre.Season(1, 1, 1), .. Theatre.Season(1, 3, 3)], (1, 3));
        var next = Story.Next(line, Rows((1, 1, null, 1, 1)));
        Assert.Equal((1, 2, false), (next!.Season, next.Number, next.Here));
        Assert.False(Story.After(line, 1, 1)!.Here);
    }

    [Fact]
    public void Without_the_catalogue_a_hole_still_counts() => Assert.Equal([(1, 1, true), (1, 2, false), (1, 3, true)], Line([.. Theatre.Season(1, 1, 1), .. Theatre.Season(1, 3, 3)]).Select(s => (s.Season, s.Number, s.Here)));

    [Fact]
    public void Specials_are_never_next_by_themselves()
    {
        var line = Line([.. Theatre.Season(0, 1, 2), .. Theatre.Season(1, 1, 2)], (0, 2), (1, 2));
        Assert.Equal((1, 1), Next(line));
        Assert.Null(Next(line, (1, 1, null, 1, 1), (1, 2, null, 1, 2)));
        // One seen in between changes nothing, and one in the middle can be finished
        Assert.Equal((1, 2), Next(line, (1, 1, null, 1, 1), (0, 1, null, 1, 5)));
        Assert.Equal((0, 1), Next(line, (1, 1, null, 1, 1), (0, 1, 700, 0, 5)));
        Assert.Null(Story.After(line, 0, 1));
        Assert.Null(Story.After(line, 1, 2));
    }

    [Fact]
    public void A_show_that_counts_from_nothing_keeps_its_first_one() => Assert.Equal([0, 1, 2], Line([Theatre.Episode(1, 0), .. Theatre.Season(1, 1, 2)], (1, 2)).Select(s => s.Number));
}
