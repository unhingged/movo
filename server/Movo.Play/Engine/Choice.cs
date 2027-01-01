using Movo.Contracts;

namespace Movo.Play;

enum Way { Copy, Aac, Eac3 }

/// <summary>One sound and what happens to it. Id is its name in the addresses. Bare: without even sound this screen gets it untouched, so nothing else may change only because movo makes it anew.</summary>
sealed record Voice(Sound Sound, Way Way, int Channels, PlayEven Even = PlayEven.Off, bool Bare = false)
{
    public string Id => Named(Sound, Even);

    public static string Named(Sound s, PlayEven even) => even switch { PlayEven.Little => s.Id + "-little", PlayEven.Lot => s.Id + "-lot", _ => s.Id };
}

/// <summary>
/// What will be done with a film for one screen. Codec, Width, Height and Rate (kbit a second) are of a new picture and mean nothing while the old one is copied. Calm: HDR becomes a normal
/// picture. Vision: the screen shows Dolby Vision. Strip: what only a Dolby Vision screen understands is left out. One: the picture and the chosen sound come in the same parts, in one list.
/// Even: how even the chosen sound is, and null when it can't be. Apart: only for that it isn't the file as it is.
/// </summary>
sealed record Order(PlayHow How, IReadOnlyList<string> Why, bool Copy, string Codec, int Width, int Height, int Rate, bool Calm, bool Vision, bool Strip, IReadOnlyList<Voice> Voices, Sound? On, Words? Burn, bool One = false, PlayEven? Even = null, bool Apart = false)
{
    /// <summary>The name of the chosen sound in the addresses.</summary>
    public string? Heard => On is null ? null : Voice.Named(On, Even ?? PlayEven.Off);
}

/// <summary>Chooses the least work that lets a screen play a film, and says why. It only thinks: it reads nothing and starts nothing.</summary>
static class Choice
{
    /// <summary>A normal picture at each height, in kbit a second, and the least it needs to look like one.</summary>
    static readonly (int Height, int Rate, int From)[] Steps = [(2160, 22000, 16000), (1080, 9000, 5500), (720, 5000, 2600), (480, 2200, 1100), (360, 1000, 0)];
    const int ForSound = 200;

    /// <summary>
    /// Null when this screen can't show the film's colours, whatever movo does. Apart: it goes in parts already because of even sound, and stays so without it, so that nothing has to begin again
    /// while somebody tries both.
    /// </summary>
    public static Order? Of(Facts f, PlayScreen screen, Wish wish, bool cuts, bool hevc, bool apart = false)
    {
        var (p, why) = (f.Picture, new List<string>());
        var most = wish.Most;
        var on = f.Sounds.FirstOrDefault(s => s.Id == wish.Sound) ?? f.Sounds.FirstOrDefault(s => s.First);
        var burn = f.Words.FirstOrDefault(w => w.Drawn && w.Id == wish.Burn);

        // ---------- The picture ----------
        var takes = screen.Video.Where(v => v.Codec.Equals(p.Codec, StringComparison.OrdinalIgnoreCase)).ToList();
        var light = Shown(p, screen);
        var rate = PictureRate(f);
        if (takes.Count == 0) why.Add($"This screen can't play {Named(p.Codec)} pictures.");
        else if (!p.Whole || takes.All(v => v.Bits < p.Bits)) why.Add($"This screen can't play {Named(p.Codec)} with so many colours.");
        else if (takes.All(v => v.Height < p.Unit)) why.Add($"This screen can't show a picture this large. It gets {takes.Max(v => v.Height)} lines.");
        // Dolby's own colours have no normal ones under them
        var calms = light is null && screen.Calms && p.Vision is not 5 && p.Under is not Light.Normal && cuts && Packs(p.Codec) && burn is null && why.Count == 0 && !(most is { } room && rate + ForSound > room);
        if (light is null && !calms) why.Add("This screen can't show HDR, so movo turns it into a normal picture.");
        if (most is { } m && rate + ForSound > m) why.Add("The picture gets smaller, so that it comes through a slower line.");
        if (burn is not null) why.Add("These subtitles are pictures, so movo draws them into the film.");
        var copy = why.Count == 0;

        // ---------- As it is ----------
        var contained = screen.Containers.Contains(f.Container, StringComparer.OrdinalIgnoreCase);
        // A browser always takes the first sound of a file. The apps can choose
        var chosen = on is null || on.First || screen.Kind is not ScreenKind.Browser;
        // The same picture, but Apple's players only know it by the other name
        var named = p.Tag is not "hev1" and not "dvhe" || screen.Kind is ScreenKind.Android or ScreenKind.AndroidTv;
        PlayEven? even = screen.Evens && on is not null ? wish.Even : null;
        var whole = copy && !calms && contained && chosen && named && (on is null || Hears(screen, on));
        // Never a new picture only for the sound
        if (whole && !(Packs(p.Codec) && cuts)) even = null;
        if (whole && (even is null || even is PlayEven.Off && !apart)) return new(PlayHow.AsIs, ["This screen plays the file as it is."], true, "", 0, 0, 0, false, light is Light.DolbyVision, false, [], on, null, Even: even);

        if (copy && !Packs(p.Codec)) { why.Add($"{Named(p.Codec)} pictures can't be sent in parts, so movo makes the picture anew."); copy = false; }
        else if (copy && !cuts) { why.Add("This file doesn't say where it can be cut, so movo makes its picture anew."); copy = false; }
        // Colours of its own, and only Dolby's screens know how to turn them. Anything else would be green and purple
        if (!copy && p.Vision is 5) return null;
        if (calms) why.Add("This screen makes normal colours of HDR by itself, so movo only wraps the film anew and the picture stays as it is.");
        else if (copy && contained && !named) why.Add("Apple's players don't know the name this file has for its picture, so movo wraps the film anew. The picture stays as it is.");
        if (copy && !calms && !contained) why.Add($"This screen can't open {f.Container.ToUpperInvariant()} files, so movo wraps the film anew. The picture stays as it is.");
        if (copy && !calms && !chosen) why.Add("A browser can't change the sound inside a file, so movo sends picture and sound apart. The picture stays as it is.");

        if (even is PlayEven.Little or PlayEven.Lot) why.Add($"Even sound is on, so movo makes the sound anew.{(copy && why.Count == 0 ? " The picture stays as it is." : "")}");
        else if (whole) why.Add("movo sends picture and sound apart, so that even sound can come and go without a stop. Both stay as they are.");

        var voices = f.Sounds.Select(s => For(screen, s, f, most < 3000)).ToList();
        if (on is not null && voices.First(v => v.Sound == on) is { Way: not Way.Copy } voice && !Hears(screen, on))
            why.Add($"This screen can't play {Named(on.Codec)}{(Plays(screen, on) ? " with this many speakers" : "")}, so {(copy ? "only the sound is changed" : "the sound is changed too")}. It gets {(voice.Way is Way.Eac3 ? "Dolby Digital Plus" : voice.Channels > 2 ? "AAC surround" : "stereo")}.");
        if (calms) voices = on is null ? [] : [For(screen, on, f, most < 3000, even ?? PlayEven.Off)];
        // They only stand in the list. movo makes one when a player asks for it
        else if (even is not null) voices.AddRange(new[] { PlayEven.Little, PlayEven.Lot }.SelectMany(e => f.Sounds.Select(s => For(screen, s, f, most < 3000, e))));
        if (copy) return new(PlayHow.Repack, why, true, p.Codec, p.Width, p.Height, 0, false, light is Light.DolbyVision, p.Vision is 7 || calms && p.Vision is not null, voices, on, null, calms, even, whole);

        // ---------- A new picture ----------
        // With a graphics card, HDR can stay HDR
        var keeps = hevc && burn is null && light is Light.Hdr10 or Light.Hdr10Plus or Light.Hlg && screen.Video.Any(v => v.Codec is "hevc" && v.Bits >= 10);
        var target = screen.Video.Where(v => v.Codec == (keeps ? "hevc" : "h264")).Select(v => v.Height).DefaultIfEmpty(1080).Max();
        var unit = Math.Min(Math.Min(p.Unit, target), keeps ? 2160 : 1080);
        rate = Math.Min(Steps.First(s => unit >= s.Height || s.From == 0).Rate, Math.Max(800, rate * 3 / 2));
        if (most is { } limit)
        {
            // Whoever chose less also chose a smaller picture, even when the large one would come through. It's far less work
            var space = Math.Max(300, limit - ForSound);
            (rate, unit) = (Math.Min(rate, space), Math.Min(unit, Steps.First(s => space >= s.From).Height));
        }

        var by = Math.Min(1, unit / (double)p.Unit);
        return new(PlayHow.Convert, why, false, keeps ? "hevc" : "h264", Even(p.Width * by), Even(p.Height * by), rate, !keeps && p.Under is not Light.Normal, false, p.Vision is 7, voices, on, burn, Even: even);
    }

    static int Even(double n) => Math.Max(16, (int)Math.Round(n / 2) * 2);

    /// <summary>The picture alone, in kbit a second.</summary>
    static int PictureRate(Facts f) => (int)(Math.Max(f.Rate - f.Sounds.Sum(s => s.Bits), f.Rate / 3) / 1000);

    /// <summary>The kind of light this screen will show of it, and null when it can't show any that the picture has.</summary>
    static Light? Shown(Picture p, PlayScreen screen)
    {
        bool Can(string what) => screen.Hdr.Contains(what, StringComparer.OrdinalIgnoreCase);
        // Two layers, as on a disc: no screen gets the second one, and the first is HDR10
        if (p.Light is Light.DolbyVision && p.Vision is not 7 && Can("dolbyVision")) return Light.DolbyVision;
        return (p.Light is Light.DolbyVision ? p.Under : p.Light) switch
        {
            Light.Normal => Light.Normal,
            Light.Hlg => Can("hlg") ? Light.Hlg : null,
            Light.Hdr10Plus when Can("hdr10Plus") => Light.Hdr10Plus,
            Light.Hdr10 or Light.Hdr10Plus => Can("hdr10") ? Light.Hdr10 : null,
            _ => null,
        };
    }

    static bool Packs(string codec) => codec is "h264" or "hevc" or "av1" or "vp9";
    static bool Plays(PlayScreen screen, Sound s) => screen.Sound.Any(x => x.Codec.Equals(s.Codec, StringComparison.OrdinalIgnoreCase));
    static bool Hears(PlayScreen screen, Sound s) => screen.Sound.Any(x => x.Codec.Equals(s.Codec, StringComparison.OrdinalIgnoreCase) && x.Channels >= s.Channels);

    static Voice For(PlayScreen screen, Sound s, Facts f, bool slow, PlayEven even = PlayEven.Off)
    {
        // On a slow line the sound may not take most of the room
        if (slow && s.Bits is 0 or > 256_000 || slow && even is not PlayEven.Off) return new(s, Way.Aac, Math.Min(2, s.Channels), even);
        // Where it begins later than the picture or ends before it, silence has to fill the hole, and that is only possible in a new one
        var whole = s.Begins - f.Start < 0.3 && (s.Lasts is not { } lasts || s.Begins + lasts > f.Start + f.Shown - 1);
        var bare = whole && Hears(screen, s) && s.Codec is "aac" or "ac3" or "eac3" or "opus" or "flac" or "mp3";
        if (even is PlayEven.Off && bare) return new(s, Way.Copy, s.Channels);
        int Most(string codec) => screen.Sound.Where(x => x.Codec.Equals(codec, StringComparison.OrdinalIgnoreCase)).Select(x => x.Channels).DefaultIfEmpty(0).Max();
        if (s.Channels > 2 && Most("eac3") >= 6) return new(s, Way.Eac3, 6, even, bare);
        return new(s, Way.Aac, s.Channels > 2 && Most("aac") >= 6 ? 6 : Math.Min(2, s.Channels), even, bare);
    }

    public static string Named(string codec) => codec.ToLowerInvariant() switch
    {
        "h264" => "H.264", "hevc" => "HEVC", "av1" => "AV1", "vp9" => "VP9", "vp8" => "VP8", "mpeg2video" or "mpeg2" => "MPEG-2", "mpeg4" => "MPEG-4", "vc1" => "VC-1",
        "aac" => "AAC", "ac3" => "Dolby Digital", "eac3" => "Dolby Digital Plus", "dts" => "DTS", "truehd" => "Dolby TrueHD", "flac" => "FLAC", "opus" => "Opus", "mp3" => "MP3", "pcm" => "PCM", var other => other.ToUpperInvariant(),
    };
}
