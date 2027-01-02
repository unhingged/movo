using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Movo.Play;

/// <summary>Kinds of light. Normal is what every screen can show.</summary>
enum Light { Normal, Hdr10, Hdr10Plus, Hlg, DolbyVision }

/// <summary>
/// Vision is the profile of Dolby Vision, and Under what is left for a screen without it. Unit is the size of the picture in the way people name it, so 3840 by 1600 is 2160. Whole is false
/// for colours that no screen takes as they are (4:2:2 and 4:4:4).
/// </summary>
sealed record Picture(int Index, string Codec, string? Profile, int Level, int Bits, int Width, int Height, double Speed, Light Light, int? Vision, int? VisionLevel, Light Under, bool Whole, bool Woven)
{
    /// <summary>The four letters an mp4 has for it.</summary>
    public string? Tag { get; init; }
    /// <summary>The first picture was asked for its light as well, and not only the file around it. Null: it has no more than 8 bits, it didn't work out, or movo read this file before it did that.</summary>
    public bool? Asked { get; init; }
    public int Unit => Math.Max(Height, (int)Math.Round(Width * 9 / 16d / 8) * 8);
}

sealed record Sound(int Index, string Codec, string? Profile, int Channels, int Rate, long Bits, double Begins, double? Lasts, string? Language, string? Title, bool First, bool Comment, bool Atmos)
{
    public string Id => $"in-{Index}";
    /// <summary>It says what is to be seen, for somebody who can't see it. Null: movo read this file before it looked for that.</summary>
    public bool? Describes { get; init; }
}

/// <summary>Path is null for one inside the video. Drawn: it is made of pictures, on a sheet of Width by Height. Stamp is when a file beside the video was written last.</summary>
sealed record Words(string Id, int Index, string? Path, string Codec, string? Language, string? Title, bool Forced, bool Sounds, bool Drawn, int Width, int Height, long Stamp = 0);

/// <summary>
/// Everything movo knows about a file. Form is what ffmpeg calls its kind, and Container what a screen calls it. Shown is how long the picture lasts, which can be less than the sound. Rate is in
/// bits a second. Start is the time the film itself begins with, in the file's own time.
/// </summary>
sealed record Facts(string Form, string Container, double Length, double Shown, long Rate, Picture Picture, IReadOnlyList<Sound> Sounds, IReadOnlyList<Words> Words, IReadOnlyList<Mark> Chapters, double Start)
{
    /// <summary>When a picture begins that needs none before it, counted from the beginning of the film. Null: not looked for yet. Empty: there is no way to know.</summary>
    public IReadOnlyList<double>? Keys { get; init; }
    /// <summary>The first time of all in the file. ffmpeg counts a jump from there.</summary>
    public double Begin { get; init; }
}

sealed record Mark(double At, string Name);

static class Reading
{
    /// <summary>The kind of file by its first bytes, never by its name. Null for everything that isn't a video, such as a playlist that points somewhere else.</summary>
    public static (string Form, string Container)? Kind(string path)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        Span<byte> head = stackalloc byte[4096];
        head = head[..file.ReadAtLeast(head, head.Length, false)];
        if (head.Length < 400) return null;
        if (head.StartsWith((ReadOnlySpan<byte>)[0x1A, 0x45, 0xDF, 0xA3])) return ("matroska", head[..64].IndexOf("webm"u8) >= 0 ? "webm" : "mkv");
        if (head[4..8] is var box && (box.SequenceEqual("ftyp"u8) || box.SequenceEqual("moov"u8) || box.SequenceEqual("mdat"u8) || box.SequenceEqual("wide"u8) || box.SequenceEqual("free"u8) || box.SequenceEqual("skip"u8)))
            return ("mov", box.SequenceEqual("ftyp"u8) && !head[8..12].SequenceEqual("qt  "u8) ? "mp4" : "mov");
        if (head[0] == 0x47 && head[188] == 0x47 && head[376] == 0x47) return ("mpegts", "ts");
        if (head[4] == 0x47 && head[196] == 0x47 && head[388] == 0x47) return ("mpegts", "m2ts");
        if (head.StartsWith("RIFF"u8) && head[8..12].SequenceEqual("AVI "u8)) return ("avi", "avi");
        if (head.StartsWith((ReadOnlySpan<byte>)[0x30, 0x26, 0xB2, 0x75, 0x8E, 0x66, 0xCF, 0x11])) return ("asf", "wmv");
        if (head.StartsWith((ReadOnlySpan<byte>)[0, 0, 1, 0xBA])) return ("mpeg", "mpg");
        if (head.StartsWith("FLV\u0001"u8)) return ("flv", "flv");
        if (head.StartsWith("OggS"u8)) return ("ogg", "ogg");
        return null;
    }

    static readonly string[] All = ["-show_format", "-show_streams", "-show_chapters"];

    public static async Task<Facts?> Of(string path, Programs programs, CancellationToken cancel)
    {
        if (Kind(path) is not var (form, container)) return null;
        if (await programs.Ffprobe(path, form, All, TimeSpan.FromSeconds(30), cancel) is not { } said) return null;
        using var all = JsonDocument.Parse(said);
        if (!all.RootElement.TryGetProperty("streams", out var streams) || !all.RootElement.TryGetProperty("format", out var format)) return null;
        Picture? picture = null;
        List<Sound> sounds = [];
        List<Words> words = [];
        var (longest, shown, begins) = ((double?)null, (double?)null, 0d);
        // Only where there is something to choose from
        var names = form is "mov" && streams.EnumerateArray().Count(s => Text(s, "codec_type") is "audio" or "subtitle") > 1 ? Keys.Names(path) : null;
        string? Named(JsonElement s) => Tag(s, "title") ?? (names is not null && Text(s, "id") is ['0', 'x', .. var id] && uint.TryParse(id, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var n) && names.GetValueOrDefault(n) is { } says ? says[..Math.Min(says.Length, 120)] : null);
        foreach (var s in streams.EnumerateArray())
        {
            var (index, codec) = ((int)(Real(s, "index") ?? 0), Text(s, "codec_name") ?? "unknown");
            if (Lasts(s) is { } d) longest = Math.Max(longest ?? 0, d);
            switch (Text(s, "codec_type"))
            {
                // The poster inside a file is a picture too
                case "video" when picture is null && !Is(s, "attached_pic") && !Is(s, "timed_thumbnails"): (picture, shown, begins) = (Look(s, index, codec), Lasts(s), Real(s, "start_time") ?? 0); break;
                case "audio": sounds.Add(Hear(s, index, codec, Named(s), sounds.Count == 0)); break;
                case "subtitle": words.Add(new($"in-{index}", index, null, codec, Tongue.Name(Tag(s, "language")), Named(s), Is(s, "forced"), Is(s, "hearing_impaired") || Marks.Deaf(Named(s)), Drawn(codec), (int)(Real(s, "width") ?? 0), (int)(Real(s, "height") ?? 0))); break;
            }
        }

        var begin = Real(format, "start_time") ?? 0;
        // Matroska says when it ends, and all others how long it is
        double Long(double says, double from) => form is "matroska" && from > 0.1 && says > from ? says - from : says;
        if (picture is null || (Real(format, "duration") ?? longest) is not { } length || (length = Long(length, begin)) < 0.2) return null;
        shown = shown is { } until ? Long(until, begins) : null;
        for (var i = 0; i < sounds.Count; i++) sounds[i] = sounds[i] with { Lasts = sounds[i].Lasts is { } lasts ? Long(lasts, sounds[i].Begins) : null };
        // One of several is meant to be heard first. Without a mark it is the first one
        if (sounds.FindIndex(s => s.First) is var first && first < 0 && sounds.Count > 0) sounds[0] = sounds[0] with { First = true };
        for (var i = first + 1; first >= 0 && i < sounds.Count; i++) sounds[i] = sounds[i] with { First = false };
        if (picture is { Light: Light.Hdr10 } or { Bits: > 8, Light: Light.Normal }) picture = await First(path, form, picture, programs, cancel);

        var marks = all.RootElement.TryGetProperty("chapters", out var chapters) ? chapters.EnumerateArray().Select(c => new Mark(Math.Max(0, Real(c, "start_time") ?? 0), Tag(c, "title") ?? "")).Take(500).ToList() : [];
        var rate = (long)(Films.Itself(path).Length * 8 / length);
        return new(form, container, Math.Round(length, 3), Math.Round(Math.Min(length, shown is > 0.2 ? shown.Value : length), 3), rate, picture, sounds, words, marks, begins) { Begin = begin };
    }

    static Picture Look(JsonElement s, int index, string codec)
    {
        var (form, width, height) = (Text(s, "pix_fmt") ?? "", (int)(Real(s, "width") ?? 0), (int)(Real(s, "height") ?? 0));
        var bits = form.Contains("12", StringComparison.Ordinal) ? 12 : form.Contains("10", StringComparison.Ordinal) ? 10 : 8;
        var light = Lit(s);
        var (under, vision, level) = (light, (int?)null, (int?)null);
        if (s.TryGetProperty("side_data_list", out var more))
            foreach (var side in more.EnumerateArray())
                if (Real(side, "dv_profile") is { } profile)
                {
                    (vision, level) = ((int)profile, (int?)Real(side, "dv_level"));
                    // 5 has colours of its own. The others carry a picture that every HDR screen, or every screen, can show
                    under = profile is 5 ? Light.DolbyVision : Real(side, "dv_bl_signal_compatibility_id") switch { 1 or 6 => Light.Hdr10, 2 => Light.Normal, 4 => Light.Hlg, _ => light };
                    light = Light.DolbyVision;
                }

        return new(index, codec, Text(s, "profile"), (int)(Real(s, "level") ?? 0), bits, width, height, Speed(Text(s, "avg_frame_rate")) ?? Speed(Text(s, "r_frame_rate")) ?? 24, light, vision, level, under,
            form is "" || form.StartsWith("yuv420", StringComparison.Ordinal) || form.StartsWith("yuvj420", StringComparison.Ordinal) || form is "nv12" or "p010le", Text(s, "field_order") is { } order and not "progressive" and not "unknown") { Tag = Text(s, "codec_tag_string") };
    }

    static Sound Hear(JsonElement s, int index, string codec, string? title, bool only)
    {
        var (profile, comment) = (Text(s, "profile"), Is(s, "comment") || Says(title, "commentary"));
        codec = codec switch { "truehd" => "trueHd", _ when codec.StartsWith("pcm_", StringComparison.Ordinal) => "pcm", _ => codec };
        return new(index, codec, profile, (int)(Real(s, "channels") ?? 2), (int)(Real(s, "sample_rate") ?? 48000), (long)(Real(s, "bit_rate") ?? (double.TryParse(Tag(s, "BPS"), CultureInfo.InvariantCulture, out var n) ? n : 0)), Real(s, "start_time") ?? 0, Lasts(s), Tongue.Name(Tag(s, "language")), title, Is(s, "default"),
            comment, Says(profile, "Atmos")) { Describes = Is(s, "visual_impaired") || !comment && Marks.Blind(title) };
    }

    /// <summary>
    /// HDR10+ says something about the light with each picture, so one has to be looked at. And the file around a picture doesn't always know that it is HDR: some leave it out, and TV stations say it
    /// in a note beside each picture. ffmpeg hands on what the picture says, and Apple's player refuses a film (-12927) whose list calls it normal then.
    /// </summary>
    static async Task<Picture> First(string path, string form, Picture p, Programs programs, CancellationToken cancel)
    {
        if (await programs.Ffprobe(path, form, ["-select_streams", $"{p.Index}", "-read_intervals", "%+#1", "-show_entries", "frame=color_transfer,side_data_list"], TimeSpan.FromSeconds(15), cancel) is not { } said) return p;
        using var all = JsonDocument.Parse(said);
        var light = p.Light is Light.Normal && all.RootElement.TryGetProperty("frames", out var frames) && frames.EnumerateArray().FirstOrDefault() is { ValueKind: JsonValueKind.Object } one ? Lit(one) : p.Light;
        return p with { Asked = true, Light = light is Light.Hdr10 && said.Contains("2094-40", StringComparison.Ordinal) ? Light.Hdr10Plus : light, Under = light };
    }

    static Light Lit(JsonElement e) => Text(e, "color_transfer") switch { "smpte2084" => Light.Hdr10, "arib-std-b67" => Light.Hlg, _ => Light.Normal };

    static bool Drawn(string codec) => codec is "hdmv_pgs_subtitle" or "dvd_subtitle" or "dvb_subtitle" or "xsub";
    static bool Says(string? text, string what) => text?.Contains(what, StringComparison.OrdinalIgnoreCase) is true;
    static string? Text(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.ValueKind is JsonValueKind.String ? v.GetString() : null;
    static bool Is(JsonElement e, string name) => e.TryGetProperty("disposition", out var d) && d.TryGetProperty(name, out var v) && v.ValueKind is JsonValueKind.Number && v.GetInt32() == 1;

    static string? Tag(JsonElement e, string name)
    {
        if (e.TryGetProperty("tags", out var tags))
            foreach (var tag in tags.EnumerateObject())
                if (tag.Name.Equals(name, StringComparison.OrdinalIgnoreCase) && tag.Value.ValueKind is JsonValueKind.String && tag.Value.GetString()?.Trim() is { Length: > 0 } says)
                    return says.Length > 120 ? says[..120] : says;
        return null;
    }

    static double? Real(JsonElement e, string name) => !e.TryGetProperty(name, out var v) ? null
        : v.ValueKind is JsonValueKind.Number ? v.GetDouble()
        : v.ValueKind is JsonValueKind.String && double.TryParse(v.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var n) && double.IsFinite(n) ? n : null;

    /// <summary>Matroska says it in words: 01:52:03.200000000.</summary>
    static double? Lasts(JsonElement s) => Real(s, "duration") ?? (Tag(s, "DURATION")?.Split(':') is [var h, var m, var sec] && int.TryParse(h, out var hours) && int.TryParse(m, out var minutes) && double.TryParse(sec, CultureInfo.InvariantCulture, out var rest) ? hours * 3600 + minutes * 60 + rest : null);

    static double? Speed(string? says) => says?.Split('/') is [var a, var b] && double.TryParse(a, CultureInfo.InvariantCulture, out var x) && double.TryParse(b, CultureInfo.InvariantCulture, out var y) && x > 0 && y > 0 && x / y is >= 1 and <= 300 ? x / y : null;
}

/// <summary>Many files have no mark for whom a track is, and only say it in its name.</summary>
static partial class Marks
{
    /// <summary>"English [SDH]", "English (CC)". Not "HI", which can also be Hindi.</summary>
    public static bool Deaf(string? track) => track is not null && ForDeaf().IsMatch(track);

    /// <summary>"English - Audio Description", "Descriptive", "English AD", "Audiodeskription".</summary>
    public static bool Blind(string? track) => track is not null && ForBlind().IsMatch(track);

    /// <summary>"English (Forced)", "Français forcés", "Foreign parts only", "Signs &amp; Songs": not for the whole film.</summary>
    public static bool Few(string? track) => track is not null && ForFew().IsMatch(track);

    [GeneratedRegex(@"(?<!\p{L})(sdh|hard[ -]of[ -]hearing|hearing[ -]impaired|closed captions?|h.rgesch.digt\p{L}*|hall.ss.r.lt\p{L}*|(?-i:CC))(?!\p{L})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ForDeaf();

    [GeneratedRegex(@"(?<!\p{L})(audio[ _-]?(des[ck]r|narr)\p{L}*|descri(ptive|bed)|vis(ually|ion)[ -]impaired|h.rfilm\p{L}*|(?-i:AD|DVS))(?!\p{L})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ForBlind();

    [GeneratedRegex(@"(?<!\p{L}|non[ -]|not )(forc(ed|é|és)|foreign|signs? ?(&|and|/) ?songs?)(?!\p{L})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ForFew();
}

/// <summary>Languages by the short words that stand in files, as English names.</summary>
static class Tongue
{
    static readonly Dictionary<string, string> Names = Make();

    static Dictionary<string, string> Make()
    {
        var all = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var c in CultureInfo.GetCultures(CultureTypes.NeutralCultures).Where(c => c.Name.Length is 2 or 3))
        {
            all.TryAdd(c.Name, c.EnglishName);
            if (c.ThreeLetterISOLanguageName is { Length: 3 } three) all.TryAdd(three, c.EnglishName);
        }

        // The other three letters that some languages have, which Matroska uses
        foreach (var (old, now) in new[] { ("ger", "de"), ("fre", "fr"), ("cze", "cs"), ("dut", "nl"), ("gre", "el"), ("rum", "ro"), ("slo", "sk"), ("chi", "zh"), ("per", "fa"), ("alb", "sq"), ("arm", "hy"), ("baq", "eu"), ("bur", "my"), ("geo", "ka"), ("ice", "is"), ("mac", "mk"), ("may", "ms"), ("wel", "cy") })
            if (all.TryGetValue(now, out var name)) all[old] = name;
        return all;
    }

    public static string? Name(string? code) => code?.Split('-', '_')[0] is { Length: 2 or 3 } word && word is not ("und" or "mis" or "mul" or "zxx") ? Names.GetValueOrDefault(word) : null;

    /// <summary>Also a language that is written out, as in "2_English.srt".</summary>
    public static string? Written(string word) => Name(word) ?? Names.Values.FirstOrDefault(n => n.Equals(word, StringComparison.OrdinalIgnoreCase));

    /// <summary>The short word again, for a playlist.</summary>
    public static string? Code(string? name) => name is null ? null : Names.Where(n => n.Value == name).OrderBy(n => n.Key.Length).Select(n => n.Key).FirstOrDefault();
}
