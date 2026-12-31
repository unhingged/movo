using static Movo.Play.Tests.Scenes;

namespace Movo.Play.Tests;

/// <summary>Black bars that are part of a film's picture, and films that only look as if they had some.</summary>
[Collection(Clips.Name)]
public sealed class BarTests(Clips clips)
{
    /// <summary>One picture of 1920 by 1080 with so much black on each side. Soft: how many lines it takes until it is light.</summary>
    static Edges Shot(int top, int bottom, int left = 0, int right = 0, double light = 90, int soft = 0)
    {
        return new(Way(1080, top, bottom), Way(1920, left, right), light * (1080 - top - bottom) / 1080 * (1920 - left - right) / 1920);

        double[] Way(int length, int before, int after) => [.. Enumerable.Range(0, length).Select(i => Math.Min(i - before, length - 1 - after - i) is var deep && deep < 0 ? 1 : soft == 0 ? light : Math.Min(light, light * (deep + 1) / soft))];
    }

    static IEnumerable<Edges> Some(int count, Func<int, Edges> one) => Enumerable.Range(0, count).Select(one);

    /// <summary>What stays, in points of 1920 by 1080: from the left, from above, how wide, how high.</summary>
    static (int, int, int, int) Kept(IEnumerable<Edges> all)
    {
        var i = Bars.Find([.. all]);
        return ((int)(i.Left * 1920), (int)(i.Top * 1080), (int)(i.Wide * 1920), (int)(i.High * 1080));
    }

    static readonly (int, int, int, int) Whole = (0, 0, 1920, 1080);

    [Fact]
    public void The_same_goes_on_both_sides_and_an_even_number()
    {
        Assert.Equal((0, 142, 1920, 796), Kept(Some(16, _ => Shot(140, 140))));
        Assert.Equal((242, 0, 1436, 1080), Kept(Some(16, _ => Shot(0, 0, 240, 240))));
        Assert.Equal((242, 142, 1436, 796), Kept(Some(16, _ => Shot(140, 140, 240, 240))));
        // Three lines more on one side: that much goes on the other one too
        Assert.Equal((0, 136, 1920, 808), Kept(Some(16, _ => Shot(130, 133))));
        Assert.Equal((0, 24, 1920, 1032), Kept(Some(16, _ => Shot(22, 22))));
    }

    [Fact]
    public void Nights_in_a_film_with_bars_dont_hide_them()
    {
        // In a dark scene the film seems to begin further inside, or nothing can be seen at all
        Assert.Equal((0, 142, 1920, 796), Kept([.. Some(6, _ => Shot(140, 140)), .. Some(7, n => Shot(150 + 20 * n, 160 + 9 * n, light: 20)), .. Some(3, _ => Shot(540, 540))]));
    }

    [Fact]
    public void What_isnt_sure_stays()
    {
        Assert.Equal(Whole, Kept(Some(16, _ => Shot(0, 0))));
        Assert.Equal(Whole, Kept([]));
        // Black only above, or much more of it there
        Assert.Equal(Whole, Kept(Some(16, _ => Shot(140, 0))));
        Assert.Equal(Whole, Kept(Some(16, _ => Shot(160, 120))));
        // A dark film ends at another line in every scene, or grows dark slowly towards its edge
        Assert.Equal(Whole, Kept(Some(16, n => Shot(60 + 37 * n % 200, 60 + 53 * n % 200))));
        Assert.Equal(Whole, Kept(Some(16, _ => Shot(100, 100, soft: 120))));
        // Too few places in which anything can be seen
        Assert.Equal(Whole, Kept([.. Some(3, _ => Shot(140, 140)), .. Some(13, _ => Shot(140, 140, light: 9))]));
        // So little nobody sees, and so much is no bar any more
        Assert.Equal(Whole, Kept(Some(16, _ => Shot(3, 3))));
        Assert.Equal(Whole, Kept(Some(16, _ => Shot(400, 400))));
    }

    [Fact]
    public void A_film_that_changes_its_shape_keeps_all_of_it()
    {
        Assert.Equal(Whole, Kept([.. Some(15, _ => Shot(140, 140)), Shot(0, 0)]));
        Assert.Equal(Whole, Kept([.. Some(10, _ => Shot(140, 140)), .. Some(6, _ => Shot(22, 22))]));
        // One picture from edge to edge is enough to stop looking
        Assert.True(Bars.Possible([Shot(140, 140), Shot(540, 540)]));
        Assert.False(Bars.Possible([Shot(140, 140), Shot(0, 0)]));
    }

    [Fact]
    public void Whether_they_stay_black_is_looked_at_in_the_piece_itself()
    {
        byte[] With(int top, int left)
        {
            var p = Picture(new("scene", 1, 1), 0);
            for (var i = 0; i < p.Length; i++)
                if (i / Moments.Wide is var y && (y < top || y >= Moments.High - top) || i % Moments.Wide is var x && (x < left || x >= Moments.Wide - left)) p[i] = 0;
            return p;
        }

        var (wide, old) = (Bars.Find([.. Some(16, _ => Shot(140, 140))]), Bars.Find([.. Some(16, _ => Shot(0, 0, 240, 240))]));
        Assert.True(Bars.Stay(wide, [With(11, 0), With(14, 0)]));
        Assert.False(Bars.Stay(wide, [With(11, 0), With(0, 0)]));
        Assert.True(Bars.Stay(old, [With(0, 20)]));
        Assert.False(Bars.Stay(old, [With(0, 20), With(0, 12)]));
        Assert.True(Bars.Stay(Inside.All, [With(0, 0)]));
    }

    /// <summary>The film as a file, and the piece that comes out of it: how wide, how high.</summary>
    [Theory]
    [InlineData("above and below", "scale=640:268:in_range=pc:out_range=tv,pad=640:360:0:46", "640 264")]
    [InlineData("at the sides", "scale=480:360:in_range=pc:out_range=tv,pad=640:360:80:0", "476 360")]
    [InlineData("none", "scale=640:360:in_range=pc:out_range=tv", "640 360")]
    // Its scenes are black above and below, but each one differently
    [InlineData("dark", "scale=640:360:in_range=pc:out_range=tv", "640 360")]
    // Forty seconds with bars, ten without, again and again
    [InlineData("changes", "scale=640:360:in_range=pc:out_range=tv,drawbox=y=0:w=iw:h=46:color=black:t=fill:enable='lt(mod(t,50),40)',drawbox=y=314:w=iw:h=46:color=black:t=fill:enable='lt(mod(t,50),40)'", "640 360")]
    // Points that aren't square, as on a DVD: 720 by 576 is shown as 1024 by 576, and the film in it is wider
    [InlineData("dvd", "scale=720:432:in_range=pc:out_range=tv,pad=720:576:0:72,setsar=64/45", "1024 428")]
    public async Task The_piece_has_the_shape_of_the_film(string kind, string how, string comes)
    {
        var parts = kind is "dark" ? [.. Enumerable.Range(1, 26).Select(n => new Scene("night", 5, n))] : Many(1, 26, 5);
        var film = Film(clips, $"bars {kind}.mkv", parts, "-vf", how + ",format=yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-g", "24");
        await using var movo = await Projector.Open();
        Assert.True(await movo.Glimpses.Make("m-1", film, default));
        var file = movo.Glimpses.Take("m-1")!.Value.File;
        Assert.Equal((comes, "1:1"), (Projector.Probe(file, "stream=width,height"), Projector.Probe(file, "stream=sample_aspect_ratio")));
    }
}
