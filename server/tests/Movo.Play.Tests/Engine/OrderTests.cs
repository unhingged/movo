using Movo.Contracts;

namespace Movo.Play.Tests;

/// <summary>What movo decides to do with a film, for every kind of screen, and the sentence that says why.</summary>
public sealed class OrderTests
{
    static readonly PlayScreen Chrome = Projector.Chrome, AppleTv = Projector.AppleTv, AndroidTv = Projector.AndroidTv;

    static Picture Picture(string codec = "h264", int bits = 8, int width = 1920, int height = 1080, Light light = Light.Normal, int? vision = null, Light? under = null, bool whole = true) =>
        new(0, codec, null, 40, bits, width, height, 24, light, vision, 6, under ?? light, whole, false);
    static Sound Sound(string codec, int channels = 6, int index = 1, bool first = true) => new(index, codec, null, channels, 48000, 640_000, 0, null, "English", null, first, false, false);
    static Facts Film(Picture picture, string container = "mkv", int megabits = 10, params Sound[] sounds) => new("matroska", container, 6000, 6000, megabits * 1_000_000L, picture, sounds, [], [], 0);
    static Order Of(Facts film, PlayScreen screen, Wish? wish = null, bool cuts = true, bool hevc = true) => Choice.Of(film, screen, wish ?? new(0), cuts, hevc)!;

    [Fact]
    public void Nothing_is_done_when_the_screen_plays_the_file()
    {
        Assert.Equal(PlayHow.AsIs, Of(Film(Picture(), "mp4", 10, Sound("aac", 2)), Chrome).How);
        Assert.Equal(PlayHow.AsIs, Of(Film(Picture("hevc", 10, 3840, 2160, Light.Hdr10), "mkv", 60, Sound("eac3")), AndroidTv).How);
    }

    [Fact]
    public void Only_the_wrapper_is_changed_when_that_is_enough()
    {
        var order = Of(Film(Picture("hevc", 10, 3840, 1600, Light.DolbyVision, 8, Light.Hdr10), "mkv", 60, Sound("eac3")), AppleTv);
        Assert.Equal((PlayHow.Repack, true, true), (order.How, order.Copy, order.Vision));
        Assert.Equal(["This screen can't open MKV files, so movo wraps the film anew. The picture stays as it is."], order.Why);
        Assert.Equal(Way.Copy, order.Voices.Single().Way);
    }

    [Theory]
    [InlineData("dts", "This screen can't play DTS, so only the sound is changed. It gets Dolby Digital Plus.")]
    [InlineData("trueHd", "This screen can't play Dolby TrueHD, so only the sound is changed. It gets Dolby Digital Plus.")]
    public void A_sound_the_screen_cannot_play_becomes_one_it_can(string codec, string says)
    {
        var order = Of(Film(Picture(), "mkv", 10, Sound(codec)), AppleTv);
        Assert.Equal(PlayHow.Repack, order.How);
        Assert.Contains(says, order.Why);
        Assert.Equal((Way.Eac3, 6), (order.Voices[0].Way, order.Voices[0].Channels));
    }

    [Fact]
    public void A_browser_gets_AAC_and_two_speakers_when_it_has_no_more()
    {
        var two = Chrome with { Sound = [new("aac", 2)] };
        Assert.Equal((Way.Aac, 6), (Of(Film(Picture(), "mp4", 10, Sound("dts")), Chrome).Voices[0] is var v ? v.Way : default, v.Channels));
        var order = Of(Film(Picture(), "mp4", 10, Sound("aac")), two);
        Assert.Equal((PlayHow.Repack, Way.Aac, 2), (order.How, order.Voices[0].Way, order.Voices[0].Channels));
        Assert.Equal(["This screen can't play AAC with this many speakers, so only the sound is changed. It gets stereo."], order.Why);
    }

    [Fact]
    public void A_browser_cannot_choose_a_sound_inside_a_file_but_an_app_can()
    {
        var film = Film(Picture(), "mp4", 10, Sound("aac", 2), Sound("aac", 2, 2, false));
        Assert.Equal(PlayHow.AsIs, Of(film, Chrome).How);
        Assert.Equal(PlayHow.Repack, Of(film, Chrome, new(0, "in-2")).How);
        Assert.Equal(PlayHow.AsIs, Of(film, AppleTv, new(0, "in-2")).How);
    }

    [Fact]
    public void A_picture_the_screen_cannot_play_is_made_anew()
    {
        var order = Of(Film(Picture("hevc", 10, 3840, 2160, Light.Hdr10), "mkv", 60, Sound("eac3")), Chrome);
        Assert.Equal((PlayHow.Convert, "h264", 1920, 1080, true), (order.How, order.Codec, order.Width, order.Height, order.Calm));
        Assert.Contains("This screen can't play HEVC pictures.", order.Why);
        Assert.Contains("This screen can't show HDR, so movo turns it into a normal picture.", order.Why);
        Assert.Equal("This screen can't play H.264 with so many colours.", Of(Film(Picture(bits: 10), "mp4"), Chrome).Why[0]);
        Assert.Equal(PlayHow.Convert, Of(Film(Picture(whole: false), "mp4"), Chrome).How);
        Assert.Equal((1280, 720), Of(Film(Picture(), "mp4"), Chrome with { Video = [new("h264", 8, 720)] }) is var small ? (small.Width, small.Height) : default);
    }

    [Fact]
    public void A_slow_line_gets_a_smaller_picture_and_as_it_is_means_no_limit()
    {
        var film = Film(Picture(), "mp4", 12, Sound("aac", 2));
        var order = Of(film, Chrome, new(0, Most: 3000));
        Assert.Equal((PlayHow.Convert, 1280, 720, 2800), (order.How, order.Width, order.Height, order.Rate));
        Assert.Equal(["The picture gets smaller, so that it comes through a slower line."], order.Why);
        Assert.Equal((640, 360), Of(film, Chrome, new(0, Most: 700)) is var least ? (least.Width, least.Height) : default);
        // Whoever calls the engine has looked at what the screen wants. No limit is really none
        Assert.Equal(PlayHow.AsIs, Of(film, Chrome with { Most = 3000 }).How);
        Assert.Equal(PlayHow.AsIs, Of(film, Chrome, new(0, Most: 20_000)).How);
    }

    [Fact]
    public void Dolby_Vision_falls_back_to_what_is_under_it()
    {
        var tv = AppleTv with { Hdr = ["hdr10"] };
        var order = Of(Film(Picture("hevc", 10, 3840, 2160, Light.DolbyVision, 8, Light.Hdr10), "mkv", 60), tv);
        Assert.Equal((PlayHow.Repack, false, false), (order.How, order.Vision, order.Strip));
        // From a disc, with a second layer that only its own players know
        order = Of(Film(Picture("hevc", 10, 3840, 2160, Light.DolbyVision, 7, Light.Hdr10), "mkv", 80), AppleTv);
        Assert.Equal((PlayHow.Repack, false, true), (order.How, order.Vision, order.Strip));
        // Under this one lies a normal picture
        Assert.False(Of(Film(Picture("hevc", 10, 1920, 1080, Light.DolbyVision, 8, Light.Normal), "mkv"), Chrome).Calm);
    }

    [Theory]
    [InlineData(null, 1920, 1080)]
    [InlineData(8000, 1920, 1080)]
    [InlineData(4000, 1280, 720)]
    [InlineData(1500, 854, 480)]
    public void A_new_picture_is_as_small_as_somebody_chose_even_when_a_large_one_would_come_through(int? most, int width, int height)
    {
        // Few bits for its size, so half as many again still fit
        var order = Of(Film(Picture("hevc", 10, light: Light.Hdr10), "mkv", 2), Chrome, new(0, Most: most), hevc: false);
        Assert.Equal((PlayHow.Convert, width, height), (order.How, order.Width, order.Height));
        Assert.InRange(order.Rate, 800, 3000);
        // What can be copied and fits isn't touched
        Assert.Equal(PlayHow.Repack, Of(Film(Picture(), "mkv", 1), Chrome, new(0, Most: most)).How);
        Assert.Equal(PlayHow.Repack, Of(Film(Picture("hevc", 10, light: Light.Hdr10), "mkv", 1), Calm, new(0, Most: most)).How);
    }

    static readonly PlayScreen Calm = AppleTv with { Hdr = [], Calms = true };

    [Theory]
    [InlineData("Hdr10", null, false)]
    [InlineData("Hdr10Plus", null, false)]
    [InlineData("Hlg", null, false)]
    [InlineData("DolbyVision", 8, true)]
    [InlineData("DolbyVision", 7, true)]
    public void A_screen_that_makes_normal_colours_by_itself_gets_the_picture_as_it_is(string name, int? vision, bool strip)
    {
        var light = Enum.Parse<Light>(name);
        foreach (var container in new[] { "mkv", "mp4" })
        {
            var order = Of(Film(Picture("hevc", 10, light: light, vision: vision, under: vision is null ? light : Light.Hdr10), container, 10, Sound("eac3"), Sound("eac3", 6, 2, false)), Calm, new(0, "in-2"));
            Assert.Equal((PlayHow.Repack, true, true, false, strip), (order.How, order.Copy, order.One, order.Vision, order.Strip));
            Assert.Equal(["This screen makes normal colours of HDR by itself, so movo only wraps the film anew and the picture stays as it is."], order.Why);
            // Only the one that somebody hears
            Assert.Equal((2, Way.Copy), (order.Voices.Single().Sound.Index, order.Voices.Single().Way));
        }
    }

    [Fact]
    public void Its_sound_is_changed_when_it_has_to_be()
    {
        var order = Of(Film(Picture("hevc", 10, light: Light.Hdr10), "mkv", 10, Sound("dts"), Sound("aac", 2, 2, false)), Calm);
        Assert.Equal((PlayHow.Repack, true, Way.Eac3), (order.How, order.One, order.Voices.Single().Way));
        Assert.Contains("This screen can't play DTS, so only the sound is changed. It gets Dolby Digital Plus.", order.Why);
    }

    [Fact]
    public void Whatever_needs_a_new_picture_still_gets_one()
    {
        var film = Film(Picture("hevc", 10, light: Light.Hdr10), "mkv", 10, Sound("eac3"));
        var drawn = new Words("in-3", 3, null, "hdmv_pgs_subtitle", "English", null, false, false, true, 1920, 1080);
        foreach (var order in new[] { Of(film, Calm, new(0, Most: 3000)), Of(film with { Words = [drawn] }, Calm, new(0, Burn: "in-3")), Of(film, Calm, cuts: false), Of(film, Calm with { Video = [new("h264", 8, 2160)] }), Of(film, Calm with { Calms = false }) })
            Assert.Equal((PlayHow.Convert, false, true), (order.How, order.One, order.Calm));
        // Under these colours lie no normal ones
        Assert.Null(Choice.Of(Film(Picture("hevc", 10, light: Light.DolbyVision, vision: 5, under: Light.DolbyVision), "mkv"), Calm, new(0), true, true));
        // And a film without HDR comes as it always did
        var plain = Of(Film(Picture(), "mkv", 10, Sound("eac3"), Sound("eac3", 6, 2, false)), Calm);
        Assert.Equal((PlayHow.Repack, false, 2), (plain.How, plain.One, plain.Voices.Count));
    }

    [Fact]
    public void Colours_only_Dolby_knows_are_never_shown_wrong()
    {
        var film = Film(Picture("hevc", 10, 3840, 2160, Light.DolbyVision, 5, Light.DolbyVision), "mp4", 20);
        Assert.Null(Choice.Of(film, Chrome, new(0), true, true));
        Assert.Null(Choice.Of(film, AppleTv with { Hdr = ["hdr10"] }, new(0), true, true));
        Assert.Equal(PlayHow.AsIs, Of(film, AppleTv).How);
        Assert.Null(Choice.Of(film with { Container = "mkv" }, AppleTv, new(0), cuts: false, true));
    }

    [Fact]
    public void An_mp4_Apple_would_not_open_is_wrapped_anew()
    {
        var film = Film(Picture("hevc", 10) with { Tag = "hev1" }, "mp4");
        Assert.Equal(PlayHow.Repack, Of(film, AppleTv).How);
        Assert.Equal(PlayHow.AsIs, Of(film, AndroidTv).How);
    }

    [Fact]
    public void On_a_slow_line_the_sound_gets_smaller_too()
    {
        var film = Film(Picture(), "mp4", 12, Sound("ac3"));
        Assert.Equal((Way.Aac, 2), Of(film, AppleTv, new(0, Most: 1500)).Voices[0] is var v ? (v.Way, v.Channels) : default);
        Assert.Equal(Way.Copy, Of(film, AppleTv, new(0, Most: 8000)).Voices[0].Way);
    }

    [Fact]
    public void HDR_stays_HDR_only_with_a_graphics_card()
    {
        var film = Film(Picture("hevc", 10, 3840, 2160, Light.Hdr10), "mkv", 60);
        var order = Of(film, AppleTv, new(0, Most: 20_000));
        Assert.Equal((PlayHow.Convert, "hevc", false), (order.How, order.Codec, order.Calm));
        order = Of(film, AppleTv, new(0, Most: 20_000), hevc: false);
        Assert.Equal(("h264", true, 1080), (order.Codec, order.Calm, order.Height));
    }

    [Fact]
    public void Without_places_to_cut_the_picture_is_made_anew()
    {
        var order = Of(Film(Picture(), "mkv", 10, Sound("aac", 2)), Chrome, cuts: false);
        Assert.Equal(PlayHow.Convert, order.How);
        Assert.Equal(["This file doesn't say where it can be cut, so movo makes its picture anew."], order.Why);
    }

    [Fact]
    public void A_sound_with_a_hole_is_made_anew_so_that_nothing_shifts()
    {
        var late = Sound("aac", 2) with { Begins = 2 };
        Assert.Equal(Way.Aac, Of(Film(Picture(), "mkv", 10, late), Chrome).Voices[0].Way);
        Assert.Equal(Way.Aac, Of(Film(Picture(), "mkv", 10, Sound("aac", 2) with { Lasts = 3000 }), Chrome).Voices[0].Way);
        Assert.Equal(Way.Copy, Of(Film(Picture(), "mkv", 10, Sound("aac", 2) with { Lasts = 5999.8 }), Chrome).Voices[0].Way);
    }
}
