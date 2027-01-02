using System.IO.Compression;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;
using static Movo.Catalogue.Tests.SmallerTests;
using System.Text.Json;

namespace Movo.Catalogue.Tests;

/// <summary>The names of titles in white. The drawings in Names are made up: no film is called so.</summary>
public class WhiteTests
{
    static byte[] Drawn(string name) => File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Names", name + ".png"));

    /// <summary>
    /// Every server has to make the same white name of the same drawing, whatever its processor. These marks were written on a Mac with an M chip, and the server that builds movo has one from Intel or AMD.
    /// If one changes, the rule changed: then look at the names, and count up the number in <see cref="Whites.Made"/>.
    /// </summary>
    [Theory]
    [InlineData("two-colours", true, "f79806e2eab4a601")]
    [InlineData("large-and-small", true, "4311e23d0f6af56c")]
    [InlineData("two-edges", true, "49d4af05588b6cfc")]
    [InlineData("metal", true, "845ff3683a86728a")]
    [InlineData("greek-on-a-plate", true, "d8d02291f9444e9d")]
    [InlineData("glow", true, "97acfb7f3a21c9de")]
    [InlineData("hollow", true, "1bcc52d8fd5f7019")]
    // In doubt the colours stay: thin letters with an edge, thin letters on a plate, and letters with a picture inside that lost pieces
    [InlineData("thin-with-an-edge", false, "ed619434b32447db")]
    [InlineData("thin-on-a-plate", false, "3e587162ab894b2e")]
    [InlineData("picture-in-pieces", false, "b66fe8c2eccadf95")]
    public void The_same_drawing_gives_the_same_name_on_every_server(string name, bool white, string mark)
    {
        var got = White.Of(Drawn(name))!;
        Assert.Equal(white, got.White is not null);
        if (Png.Read(got.White, 10_000_000) is var (wide, high, points))
        {
            Assert.Equal(Png.Read(Drawn(name), 10_000_000) is var (w, h, _) ? (w, h) : default, (wide, high));
            for (var i = 0; i < points.Length; i += 4) Assert.Equal((255, 255, 255), (points[i], points[i + 1], points[i + 2]));
        }
        else points = [];

        Assert.Equal(mark, Convert.ToHexStringLower(SHA256.HashData([.. JsonSerializer.SerializeToUtf8Bytes(got.Look), .. points]))[..16]);
    }

    /// <summary>A small red word stands below a large golden one, in the same dark edge. An earlier rule let it go with the edge, and didn't notice.</summary>
    [Fact]
    public void No_word_is_lost()
    {
        var (was, got) = (Png.Read(Drawn("two-colours"), 10_000_000)!.Value, Png.Read(White.Of(Drawn("two-colours"))!.White, 10_000_000)!.Value);
        // How much of the lowest quarter is red there, and how much of it is white here
        var (red, white) = (Part(was, p => p[0] > 150 && p[1] < 80 && p[3] > 200), Part(got, p => p[3] > 128));
        Assert.InRange(red, 0.01, 0.2);
        Assert.InRange(white / red, 0.7, 1.4);

        static double Part((int Wide, int High, byte[] Points) p, Func<byte[], bool> which) => p.Points.Chunk(4).Skip(p.High * 3 / 4 * p.Wide).Count(which) / (double)(p.Wide * p.High / 4);
    }

    // ---------- Files from outside ----------

    static byte[] Draw(int wide, int high, byte bits, byte kind, byte[] raw, byte[]? colours = null, byte[]? clear = null, byte woven = 0)
    {
        byte[] Part(string name, byte[] data) => [.. Four(data.Length), .. Encoding.ASCII.GetBytes(name), .. data, 0, 0, 0, 0];
        static byte[] Four(int n) => [(byte)(n >> 24), (byte)(n >> 16), (byte)(n >> 8), (byte)n];
        using var packed = new MemoryStream();
        using (var zip = new ZLibStream(packed, CompressionLevel.Fastest, true)) zip.Write(raw);
        return [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, .. Part("IHDR", [.. Four(wide), .. Four(high), bits, kind, 0, 0, woven]), .. colours is null ? [] : Part("PLTE", colours), .. clear is null ? [] : Part("tRNS", clear), .. Part("IDAT", packed.ToArray()), .. Part("IEND", [])];
    }

    [Fact]
    public void Every_kind_of_PNG_is_read_as_it_was_drawn()
    {
        string Read(byte[] file) => Png.Read(file, 100) is var (_, _, p) ? Convert.ToHexString(p) : "none";
        // Two points: orange, and blue that is half there
        Assert.Equal("FF8000FF0010FF80", Read(Draw(2, 1, 8, 6, [0, 255, 128, 0, 255, 0, 16, 255, 128])));
        Assert.Equal("FF8000FF0010FF80", Read(Draw(2, 1, 16, 6, [0, 255, 1, 128, 2, 0, 3, 255, 4, 0, 5, 16, 6, 255, 7, 128, 8])));
        Assert.Equal("FF8000FF0010FF80", Read(Draw(2, 1, 4, 3, [0, 0x10], [0, 16, 255, 255, 128, 0], [128])));
        Assert.Equal("646464FFC8C8C840", Read(Draw(2, 1, 8, 4, [0, 100, 255, 200, 64])));
        Assert.Equal("FFFFFFFF55555500", Read(Draw(2, 1, 2, 0, [0, 0b1101_0000], clear: [0, 1])));
        Assert.Equal("0A0B0CFF01020300", Read(Draw(2, 1, 8, 2, [0, 10, 11, 12, 1, 2, 3], clear: [0, 1, 0, 2, 0, 3])));
        // The five ways to write a line, and one that comes in seven rounds
        Assert.Equal(string.Concat(Enumerable.Repeat("05050505" + "06060606", 5)), Read(Draw(2, 5, 8, 6, [0, 5, 5, 5, 5, 6, 6, 6, 6, 1, 5, 5, 5, 5, 1, 1, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 3, 3, 1, 1, 1, 1, 4, 0, 0, 0, 0, 0, 0, 0, 0])));
        Assert.Equal("0100000A0200000A0300000A0400000A", Read(Draw(2, 2, 8, 6, [0, 1, 0, 0, 10, 0, 2, 0, 0, 10, 0, 3, 0, 0, 10, 4, 0, 0, 10], woven: 1)));
        // All of it is solid: that is a picture. And one that says it is huge isn't opened
        Assert.Equal("none", Read(Draw(2, 1, 8, 2, [0, 10, 11, 12, 1, 2, 3])));
        Assert.Equal("none", Read(Draw(60000, 60000, 8, 6, [0])));
    }

    /// <summary>In its full size the large one has 12 MB, and movo needs it several times over when it takes all of it at once.</summary>
    [Fact]
    public void A_large_drawing_takes_hardly_more_memory_than_a_small_one()
    {
        // A bar with nothing around it
        static byte[] Bar(int wide, int high)
        {
            var raw = new byte[high * (1 + wide * 4)];
            for (var y = high / 4; y < high * 3 / 4; y++) for (var x = wide / 8; x < wide * 7 / 8; x++) new byte[] { 230, 120, 20, 255 }.CopyTo(raw, y * (1 + wide * 4) + 1 + x * 4);
            return Draw(wide, high, 8, 6, raw);
        }

        static double Takes(byte[] file)
        {
            var before = GC.GetAllocatedBytesForCurrentThread();
            Assert.NotNull(White.Of(file)?.White);
            return (GC.GetAllocatedBytesForCurrentThread() - before) / 1e6;
        }

        var (small, large) = (Bar(999, 333), Bar(3000, 1000));
        Takes(small);
        var (less, more) = (Takes(small), Takes(large));
        Assert.True(more < less + 6, $"The small one takes {less:0.0} MB, the large one {more:0.0} MB");
    }

    [Fact]
    public void A_damaged_file_gives_no_name_and_never_stops_movo()
    {
        var (whole, chance) = (Draw(20, 9, 8, 6, [.. Enumerable.Range(0, 9).SelectMany(y => new byte[] { (byte)(y % 5) }.Concat(Enumerable.Range(0, 80).Select(x => (byte)(x * y))))]), new Random(5));
        Assert.NotNull(White.Of(whole));
        for (var n = 0; n < whole.Length; n++) White.Of(whole.AsSpan(0, n));
        for (var n = 0; n < 2000; n++)
        {
            var hurt = whole.ToArray();
            for (var k = 0; k < 4; k++) hurt[chance.Next(hurt.Length)] = (byte)chance.Next(256);
            White.Of(hurt);
        }

        Assert.Null(White.Of([]));
    }

    [Fact]
    public void Nothing_and_next_to_nothing_are_no_reason_to_stop()
    {
        foreach (var (wide, high) in new[] { (1, 1), (3, 200), (200, 3), (1000, 7) })
            foreach (var solid in new byte[] { 0, 128 })
            {
                byte[] raw = [.. Enumerable.Range(0, high).SelectMany(_ => new byte[] { 0 }.Concat(Enumerable.Range(0, wide).SelectMany(x => new byte[] { 200, 30, 30, x % 7 == 0 ? (byte)230 : solid })))];
                White.Of(Draw(wide, high, 8, 6, raw));
            }
    }

    // ---------- In the server ----------

    static async Task<LetteringInk?> Says(HttpClient who, string title) => (await who.Send("GET", "/api/titles/" + title).Read<TitleView>()).Ink;

    /// <summary>The loops rest in the tests, so this is one round of theirs.</summary>
    static Task Round(Home home) => home.App.Services.GetRequiredService<Whites>().Work(default);

    [Fact]
    public async Task A_name_is_shown_in_colour_at_once_and_in_white_later()
    {
        await using var home = await Home.Start();
        home.Press.Busy = true;
        var aron = await home.App.SignIn("Aron");
        Assert.Null(await Says(aron, "m-103"));
        var coloured = await Ask(aron, "m-103/lettering", OlderApp);
        Assert.Equal(coloured, await Ask(aron, "m-103/lettering?in=en&white=1", OlderApp));
        Assert.DoesNotContain(Lies(home), n => n.Contains("white", StringComparison.Ordinal));

        // The film is over
        home.Press.Busy = false;
        await Round(home);
        Assert.Equal(LetteringInk.White, await Says(aron, "m-103"));
        Assert.Equal((HttpStatusCode.OK, "image/png", coloured.Tag!["original-".Length..] + Whites.Made), await Ask(aron, "m-103/lettering?in=en&white=1", OlderApp));
        // Whoever doesn't know of it gets what they always got
        Assert.Equal(coloured, await Ask(aron, "m-103/lettering?in=en", OlderApp));
        // It is as old as TMDB's drawing, and isn't made again
        var made = Path.Combine(Folder(home), coloured.Tag["original-".Length..] + Whites.Made);
        Assert.True(File.Exists(made), made);
        await home.Restart();
        Assert.Equal(LetteringInk.White, await Says(await home.App.SignIn("Aron"), "m-103"));
    }

    /// <summary>The lettering of a title as it came from TMDB, with one of the drawings in its place.</summary>
    static async Task<string> Draws(Home home, HttpClient who, string title, string name)
    {
        var tag = (await Ask(who, title + "/lettering", OlderApp)).Tag!;
        await File.WriteAllBytesAsync(Path.Combine(Folder(home), tag), Drawn(name));
        return tag;
    }

    [Fact]
    public async Task A_name_that_keeps_its_colours_says_so()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var tag = await Draws(home, aron, "m-103", "thin-on-a-plate");
        Assert.Null(await Says(aron, "m-103"));
        await Round(home);
        Assert.Equal(LetteringInk.Colours, await Says(aron, "m-103"));
        Assert.Equal((HttpStatusCode.OK, "image/png", tag), await Ask(aron, "m-103/lettering?white=1", OlderApp));
        Assert.Contains(tag["original-".Length..] + Whites.Keeps, Lies(home));
        await home.Restart();
        Assert.Equal(LetteringInk.Colours, await Says(await home.App.SignIn("Aron"), "m-103"));
    }

    /// <summary>Then the app decides by itself, as it did before: a black name would stay black on a dark picture.</summary>
    [Fact]
    public async Task Of_a_drawing_it_cant_read_movo_says_nothing()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var tag = (await Ask(aron, "m-103/lettering", OlderApp)).Tag!;
        await File.WriteAllBytesAsync(Path.Combine(Folder(home), tag), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
        Assert.Null(await Says(aron, "m-103"));
        await Round(home);
        Assert.Null(await Says(aron, "m-103"));
        var mark = Assert.Single(Lies(home), n => n.EndsWith(Whites.Unread, StringComparison.Ordinal));
        Assert.Equal((HttpStatusCode.OK, "image/png", tag), await Ask(aron, "m-103/lettering?white=1", OlderApp));

        // Once is enough, also after a restart
        await home.Restart();
        aron = await home.App.SignIn("Aron");
        Assert.Null(await Says(aron, "m-103"));
        File.Delete(Path.Combine(Folder(home), mark));
        Assert.Null(await Says(aron, "m-103"));
        await Round(home);
        Assert.DoesNotContain(mark, Lies(home));
    }

    /// <summary>In a new library movo makes small pictures of every film, for days. A name that waited for the end of it stayed in colour as long.</summary>
    [Fact]
    public async Task What_movo_does_by_itself_doesnt_hold_the_names_up()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        await Draws(home, aron, "m-103", "glow");
        Assert.Null(await Says(aron, "m-103"));
        home.Press.Works = true;
        await Round(home);
        Assert.Equal(LetteringInk.White, await Says(aron, "m-103"));
    }

    [Fact]
    public async Task A_film_that_begins_in_the_middle_comes_first()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        await Draws(home, aron, "m-103", "glow");
        Assert.Null(await Says(aron, "m-103"));
        home.Press.Begins = true;
        await Round(home);
        Assert.Null(await Says(aron, "m-103"));
        Assert.DoesNotContain(Lies(home), n => n.EndsWith(Whites.Made, StringComparison.Ordinal) || n.EndsWith(Whites.Keeps, StringComparison.Ordinal));

        // Nobody has to open the page again for it
        home.Press.Begins = false;
        await Round(home);
        Assert.Contains(Lies(home), n => n.EndsWith(Whites.Made, StringComparison.Ordinal));
        Assert.Equal(LetteringInk.White, await Says(aron, "m-103"));
    }

    /// <summary>Old pictures go, and room is needed for new ones. Then the page still says white, so what comes must be the name as TMDB has it, and the white one is made again.</summary>
    [Fact]
    public async Task What_had_to_make_room_is_made_again()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var tag = await Draws(home, aron, "m-103", "glow");
        await Says(aron, "m-103");
        await Round(home);
        var made = Path.Combine(Folder(home), tag["original-".Length..] + Whites.Made);
        // It is as old as the drawing it comes from, so it goes with it
        File.SetLastWriteTimeUtc(made, DateTime.UtcNow.AddYears(-1));
        home.App.Services.GetRequiredService<Art>().Sweep();
        Assert.False(File.Exists(made));
        Assert.Equal((HttpStatusCode.OK, "image/png", tag), await Ask(aron, "m-103/lettering?white=1", OlderApp));
        await Round(home);
        Assert.True(File.Exists(made));
        Assert.Equal((HttpStatusCode.OK, "image/png", Path.GetFileName(made)), await Ask(aron, "m-103/lettering?white=1", OlderApp));
    }

    [Fact]
    public async Task Without_TMDB_it_is_tried_again_after_an_hour()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        Assert.Null(await Says(aron, "m-103"));
        home.Tmdb.Down = true;
        await Round(home);
        home.Tmdb.Down = false;
        home.Clock.Ahead += TimeSpan.FromMinutes(50);
        Assert.Null(await Says(aron, "m-103"));
        await Round(home);
        Assert.Null(await Says(aron, "m-103"));
        home.Clock.Ahead += TimeSpan.FromMinutes(20);
        Assert.Null(await Says(aron, "m-103"));
        await Round(home);
        Assert.NotNull(await Says(aron, "m-103"));
    }

    /// <summary>Whoever wants nothing but TMDB's own files gets nothing else, and movo makes nothing.</summary>
    [Fact]
    public async Task Without_pictures_of_its_own_movo_makes_no_names_either()
    {
        await using var home = await Home.Start(true, "--Pictures:Smaller=false");
        var aron = await home.App.SignIn("Aron");
        Assert.Null(await Says(aron, "m-103"));
        var tag = (await Ask(aron, "m-103/lettering?white=1", OlderApp)).Tag;
        await Round(home);
        Assert.Null(await Says(aron, "m-103"));
        Assert.Equal([tag!], Lies(home));
    }
}
