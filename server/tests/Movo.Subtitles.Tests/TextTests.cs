using System.Diagnostics;
using System.Text;
using Movo.Fakes;

namespace Movo.Subtitles.Tests;

/// <summary>Files from strangers: letters, limits, and nothing in them that could do harm.</summary>
public class TextTests
{
    static SubtitleText Read(string text, string? language = null) => Text.Read(Encoding.UTF8.GetBytes(text), language is null ? null : Tongues.Need(language));
    static string One(string words) => Read($"1\n00:00:01,000 --> 00:00:02,000\n{words}\n").Lines.Single().Text;

    [Theory]
    [InlineData("<script>alert(1)</script>Hello", "alert(1)Hello")]
    [InlineData("<img src=x onerror=alert(1)>Hello", "Hello")]
    [InlineData("<font color=\"red\"><b>Hello</b></font>", "<b>Hello</b>")]
    [InlineData("<I>Hello</I>", "<i>Hello</i>")]
    [InlineData("<b onclick=\"x()\">Hello</b>", "Hello</b>")]
    [InlineData("<<b>script>Hello", "\u2039<b>script\u203aHello")]
    [InlineData("<scr<script>ipt>Hello", null)]
    [InlineData("a < b and c > d", null)]
    [InlineData("<a\u200b href='javascript:x'>Hello", null)]
    [InlineData("{\\an8}Up here", "{\\an8}Up here")]
    [InlineData("{\\pos(10,10)}{\\fnArial}Hello", "Hello")]
    [InlineData("He\u202ello\u0007 there\u2066", "Hello there")]
    public void Only_slanted_bold_underlined_and_the_place_stay(string said, string? kept)
    {
        var text = One(said);
        if (kept is not null) Assert.Equal(kept, text);
        // Whatever comes in: what is left of < and > is one of three tags
        var rest = System.Text.RegularExpressions.Regex.Replace(text, "</?[ibu]>", "");
        Assert.DoesNotContain('<', rest);
        Assert.DoesNotContain('>', rest);
    }

    [Fact]
    public void The_usual_kinds_are_read_and_written_as_one()
    {
        var srt = Read("1\r\n00:00:01,500 --> 00:00:02,250\r\nOne\r\nTwo\r\n\r\n2\r\n01:00:03,000 --> 01:00:04,000\r\nThree\r\n");
        var vtt = Read("WEBVTT\n\nNOTE made up\n\n00:01.500 --> 00:02.250 align:start\nOne\nTwo\n\n01:00:03.000 --> 01:00:04.000\nThree\n");
        var ass = Read("[Script Info]\nTitle: x\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.50,0:00:02.25,Default,,0,0,0,,{\\b1}One\\NTwo\nDialogue: 0,1:00:03.00,1:00:04.00,Default,,0,0,0,,Three\n");
        foreach (var one in new[] { srt, vtt, ass }) Assert.Equal([new Said(1.5, 2.25, "One\nTwo"), new Said(3603, 3604, "Three")], one.Lines);
        Assert.Equal("1\r\n00:00:01,500 --> 00:00:02,250\r\nOne\r\nTwo\r\n\r\n2\r\n01:00:03,000 --> 01:00:04,000\r\nThree\r\n\r\n", Encoding.UTF8.GetString(Text.Write(srt.Lines)));
    }

    [Fact]
    public void Everything_has_a_limit_and_a_hundred_thousand_lines_are_refused_quickly()
    {
        var watch = Stopwatch.StartNew();
        Assert.Equal("large", Assert.Throws<Problem>(() => Read(string.Concat(Enumerable.Range(0, 100_000).Select(i => $"{i}\n00:00:01,000 --> 00:00:02,000\nx\n\n")))).Code);
        Assert.Equal("large", Assert.Throws<Problem>(() => Text.Read(new byte[(5 << 20) + 1], null)).Code);
        Assert.Equal("empty", Assert.Throws<Problem>(() => Text.Read([], null)).Code);
        Assert.Equal("kind", Assert.Throws<Problem>(() => Text.Read([1, 0, 2], null)).Code);
        // A film or a packed file can have words in it that look right, and it is none all the same
        Assert.Equal("kind", Assert.Throws<Problem>(() => Read("PK\u0003\u0004\0\0\0\n1\n00:00:01,000 --> 00:00:02,000\nHello\n")).Code);
        // One line can't fill the screen or the memory
        var long1 = Read($"1\n00:00:01,000 --> 00:00:02,000\n{new string('x', 100_000)}\n{string.Concat(Enumerable.Repeat("row\n", 90))}");
        Assert.Equal((8, 300), (long1.Lines.Single().Text.Split('\n').Length, long1.Lines.Single().Text.Split('\n')[0].Length));
        // What is made to keep a program busy
        foreach (var bad in new[] { new string('<', 4 << 20), new string('{', 4 << 20), string.Concat(Enumerable.Repeat("<b", 1 << 20)), new string('\n', 4 << 20), "00:00:01,000 --> 00:00:02,000\n" + new string('a', 4 << 20), "00:00:01,000 --> 00:00:02,000\n" + string.Concat(Enumerable.Repeat("a\n", 2 << 20)) })
            try { Assert.All(Read(bad).Lines, l => Assert.True(l.Text.Length <= 8 * 301)); }
            catch (Problem p) { Assert.Equal("kind", p.Code); }
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(10));
    }

    [Theory]
    [InlineData("99:99:99,999 --> 99:99:99,999")]
    [InlineData("00:00:05,000 --> 00:00:01,000")]
    [InlineData("999999999:00:00,000 --> 00:00:01,000")]
    [InlineData("00:00:01,000 --> 99:00:00,000")]
    public void Odd_times_do_no_harm(string times)
    {
        try { Assert.All(Read($"1\n{times}\nHello\n").Lines, l => Assert.InRange(l.End - l.At, 0, 30)); }
        catch (Problem p) { Assert.Equal("kind", p.Code); }
    }

    [Theory]
    [InlineData("hu", "Ő hűtőt fűt. Árvíztűrő tükörfúrógép", 1250)]
    [InlineData("cs", "Příliš žluťoučký kůň úpěl ďábelské ódy", 1250)]
    [InlineData("ro", "Să știi că țara e în față", 65001)]
    [InlineData("ru", "Съешь ещё этих мягких булок", 1251)]
    [InlineData("tr", "Pijamalı hasta yağız şoföre çabucak güvendi", 1254)]
    [InlineData("el", "Ξεσκεπάζω την ψυχοφθόρα βδελυγμία", 1253)]
    [InlineData("de", "Falsches Üben von Xylophonmusik quält jeden größeren Zwerg", 1252)]
    public void Old_alphabets_are_read_by_the_language(string language, string words, int page)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var bytes = Encoding.GetEncoding(page).GetBytes($"1\n00:00:01,000 --> 00:00:02,000\n{words}\n");
        Assert.Equal(words, Text.Read(bytes, Tongues.Need(language)).Lines.Single().Text);
    }

    [Fact]
    public void Letters_somebody_broke_before_are_put_right_and_those_of_other_languages_are_left_alone()
    {
        var hungarian = string.Concat(FakeWords.Lines("hu", 1).Take(40).Srt());
        var broken = hungarian.Replace('ő', 'õ').Replace('ű', 'û').Replace('Ő', 'Õ');
        var put = Read(broken, "hu");
        Assert.Equal(Read(hungarian, "hu").Lines, put.Lines);
        Assert.True(put.Fixed > 5);
        Assert.Equal(0, Read(hungarian, "hu").Fixed);
        // UTF-8 that was read as Western letters and saved again
        var twice = Encoding.Latin1.GetString(Encoding.UTF8.GetBytes("Árvíztűrő tükörfúrógép és hogy nem"));
        Assert.Equal("Árvíztűrő tükörfúrógép és hogy nem", Read($"1\n00:00:01,000 --> 00:00:02,000\n{twice}\n", "hu").Lines.Single().Text);
        const string portuguese = "Não são as ações que você põe";
        Assert.Equal((portuguese, 0), (Read($"1\n00:00:01,000 --> 00:00:02,000\n{portuguese}\n", "pt").Lines.Single().Text, Read($"1\n00:00:01,000 --> 00:00:02,000\n{portuguese}\n", "pt").Fixed));
    }

    [Fact]
    public void Each_language_is_known_by_its_words()
    {
        foreach (var l in new[] { "hu", "en", "de", "fr" }) Assert.Equal(l, Tongues.Guess(FakeWords.Lines(l, 5).Select(x => x.Text))?.Code);
        Assert.Equal("ru", Tongues.Guess(["Это не то, что вы думаете. Мы ждём её"])?.Code);
        Assert.Equal("uk", Tongues.Guess(["Це не те, що ти думаєш. Її тут немає"])?.Code);
        Assert.Equal("ja", Tongues.Guess(["これはペンです。どこにありますか"])?.Code);
        Assert.Null(Tongues.Guess(["Hm.", "Ah!"]));
    }
}

public class TimingTests
{
    static double[] At(IEnumerable<FakeLine> lines) => [.. lines.Select(l => l.At)];

    [Theory]
    [InlineData(0, 1)]
    [InlineData(2.4, 1)]
    [InlineData(-.8, 1)]
    [InlineData(95, 1)]
    [InlineData(0, 23.976 / 25)]
    [InlineData(-4.2, 25 / 23.976)]
    public void It_finds_how_far_and_how_fast(double by, double stretch)
    {
        var (theirs, ours) = (At(FakeWords.Lines("en", 5)), At(FakeWords.Lines("hu", 5).Moved(by, stretch)));
        var m = Timing.Find(ours, theirs);
        Assert.True(Timing.Fits(m));
        Assert.True(m.After >= m.Lines * .6);
        // At the start and at the end of the film
        foreach (var t in new[] { 100.0, 5000 }) Assert.Equal(t, (t * stretch + by) * m.Stretch + m.Move, .35);
        if (by == 0 && stretch == 1) Assert.Equal((0, 1), (m.Move, m.Stretch));
    }

    [Fact]
    public void Words_of_another_film_never_seem_to_fit()
    {
        for (var film = 1; film < 40; film++)
        {
            var m = Timing.Find(At(FakeWords.Lines("hu", film)), At(FakeWords.Lines("en", film + 100)));
            Assert.False(Timing.Fits(m) ?? true, $"{film}: {m}");
        }
    }

    [Theory]
    [InlineData(100, 100, null)]
    [InlineData(114, 100, "minutes longer than this film")]
    [InlineData(100, 200, "minutes before this film does")]
    [InlineData(99.9, 100, null)]
    [InlineData(101.5, 100, "minute longer than this film")]
    public void Length_alone_says_when_it_is_for_something_else(double words, double film, string? why)
    {
        var said = Timing.Length([.. FakeWords.Lines("hu", 3, words + 2.5).Select(l => new Said(l.At, l.At + 1, l.Text))], film, false);
        if (why is null) Assert.Null(said); else Assert.Contains(why, said);
    }
}
