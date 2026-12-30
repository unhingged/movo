using System.Globalization;

namespace Movo.Play;

/// <summary>The words movo gives ffmpeg. All times are in the file's own time, and what comes out begins at <see cref="Lead"/>, so that no time is ever below zero.</summary>
static class Making
{
    public const double Lead = 10;

    static string N(double n) => n.ToString("0.######", CultureInfo.InvariantCulture);
    static string N(int n) => n.ToString(CultureInfo.InvariantCulture);

    /// <summary>Each picture keeps its own time. Otherwise ffmpeg moves them to a grid of one picture each, and when a film begins between two of its lines, some pictures share a time and others leave a hole.</summary>
    static readonly string[] Fine = ["-enc_time_base", "1:90000"];

    static readonly string[] Pieces = ["-f", "mp4", "-use_editlist", "0", "-avoid_negative_ts", "disabled", "-movflags"];
    const string Each = "+default_base_moof+frag_discont";

    /// <summary>At is counted from the beginning of the film. At the beginning nothing is said, because a sound may begin a blink before the picture and would lose its first frame.</summary>
    static string[] From(Facts f, double at) => at <= 0 || f.Start + at - f.Begin <= 0 ? ["-copyts"] : ["-copyts", "-ss", N(f.Start + at - f.Begin)];
    static string[] Shift(Facts f) => ["-output_ts_offset", N(Lead - f.Start), "-map_metadata", "-1", "-map_chapters", "-1"];

    // ---------- The picture ----------

    /// <summary>Begins at the last place to cut at or before this, or a little earlier.</summary>
    public static string[] Copied(string path, Facts f, Order o, double at) =>
    [
        .. From(f, at), .. Programs.In(path, f.Form), "-map", $"0:{f.Picture.Index}", "-c:v", "copy",
        .. f.Picture.Codec switch { "hevc" => (string[])["-tag:v", o.Vision && f.Picture.Vision is 5 ? "dvh1" : "hvc1"], "h264" => ["-tag:v", "avc1"], _ => [] },
        // The second layer of a disc and what belongs to it, which only its own players know
        .. o.Strip ? (string[])["-bsf:v", "filter_units=remove_types=62-63"] : [],
        // Only then the head says that it is Dolby Vision
        .. o.Vision ? (string[])["-strict", "unofficial"] : [],
        .. Shift(f), .. Pieces, "+frag_keyframe+empty_moov" + Each, "pipe:1",
    ];

    /// <summary>Ways to make a new picture, the lightest first. When one doesn't work with a film, the next is tried. Every is how long a part is. Early: ffmpeg has to begin so much before, because it doesn't find the place by itself.</summary>
    public static IReadOnlyList<string[]> New(string path, Facts f, Order o, Able able, double at, double every, double early)
    {
        List<string[]> ways = [];
        // A Mac's chip shows the HDR of TV stations much too dark
        if (able is { OnCard: true, Card: { } card } && o.Burn is null && !f.Picture.Woven && !(o.Calm && f.Picture.Under is Light.Hlg) && f.Picture.Codec is "h264" or "hevc" or "av1" or "vp9" or "mpeg2video")
            ways.Add(
            [
                "-hwaccel", "videotoolbox", "-hwaccel_output_format", "videotoolbox_vld", .. From(f, at - early), .. Programs.In(path, f.Form), "-map", $"0:{f.Picture.Index}",
                "-vf", $"{(early > 0 ? Skip() + "," : "")}scale_vt=w={N(o.Width)}:h={N(o.Height)}{(o.Calm ? ":color_matrix=bt709:color_primaries=bt709:color_transfer=bt709" : "")}", .. Encoded(card, true),
            ]);
        if (able.Card is { } one) ways.Add(Mixed(one));
        // The processor alone can't make HDR fast enough, so there it is always a normal picture
        if (o.Codec is "h264") ways.Add(Mixed(null));
        return ways;

        string[] Mixed(string? with) => [.. Before(with), .. with is null ? (string[])[] : ["-hwaccel", "auto"], .. From(f, at - early), .. Programs.In(path, f.Form), .. Drawing(with), .. Encoded(with)];

        string Skip() => $"select=gte(t\\,{N(f.Start + at)})";

        string[] Drawing(string? with)
        {
            List<string> steps = early > 0 ? [Skip()] : [];
            if (f.Picture.Woven) steps.Add("bwdif=mode=send_frame");
            // From 4K down, every point is made of several anyway, and the quick way halves the work
            if (o.Width != f.Picture.Width || o.Height != f.Picture.Height) steps.Add($"scale={N(o.Width)}:{N(o.Height)}:flags={(f.Picture.Unit > 1080 ? "fast_bilinear" : "bicubic")}");
            if (o.Calm) steps.Add(Calmer(f.Picture.Under is Light.Hlg, able.Zscale) + "," + (able.Zscale ? "zscale=matrix=709:range=tv:dither=ordered" : "scale=out_color_matrix=bt709:out_range=tv"));
            if (o.Burn is not { } words) return ["-map", $"0:{f.Picture.Index}", "-vf", string.Join(',', [.. steps, Last(with, o.Codec)])];
            // They are drawn for a sheet as wide as the picture and often higher. The words are at its lower edge
            var sheet = words.Width > 0 ? $"scale={N(o.Width)}:-1" : "null";
            return ["-filter_complex", $"[0:{f.Picture.Index}]{string.Join(',', [.. steps, "null"])}[film];[0:{words.Index}]{sheet}[words];[film][words]overlay=(W-w)/2:H-h:eof_action=pass,{Last(with, o.Codec)}[out]", "-map", "[out]"];
        }

        // The names of the colours come with the picture as long as it stays on the card. Asking for them would make ffmpeg fetch it from there
        string[] Encoded(string? with, bool stays = false) =>
        [
            .. Encoder(with, o.Codec, o.Rate, f.Picture.Speed), .. o.Codec is "hevc" ? (string[])["-tag:v", "hvc1"] : [], .. stays ? (string[])[] : o.Codec is "hevc" ? Bright() : ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"],
            // A place to cut at the beginning of each part, and nowhere else. As a list, because the clock of an expression begins with the first picture and not with the film
            "-force_key_frames", string.Join(',', Enumerable.Range(1, (int)Math.Clamp((f.Shown - at) / every, 1, 10_000)).Select(n => N(Math.Round(f.Start + at + n * every, 3)))), "-fps_mode", "passthrough", .. Fine, .. Shift(f), .. Pieces, "+frag_keyframe+empty_moov" + Each, "pipe:1",
        ];

        string[] Bright() => ["-color_primaries", "bt2020", "-color_trc", f.Picture.Under is Light.Hlg ? "arib-std-b67" : "smpte2084", "-colorspace", "bt2020nc"];
    }

    /// <summary>Apart into red, green and blue, and through movo's own table. The table lies in the folder where ffmpeg starts, so no path has to stand here.</summary>
    static string Calmer(bool hlg, bool zscale) =>
        (zscale ? "zscale=matrixin=2020_ncl:rangein=tv:matrix=gbr:range=pc" : "scale=in_color_matrix=bt2020:in_range=tv:out_range=pc") +
        $",format=gbrp10le,lut3d=file={Colours.File(hlg)}:interp=tetrahedral,setparams=color_primaries=bt709:color_trc=bt709";

    // ---------- Small pictures ----------

    /// <summary>
    /// One picture from each of a few places, as bare points one after the other. At is where to jump, counted from the beginning of the film. Only pictures that need none before them are read, and
    /// for each place at most as many seconds as Patience. Nobody has asked for these, so a file that claims to have a huge picture gets none.
    /// </summary>
    public static string[] Small(string path, Facts f, IReadOnlyList<double> at, double patience, int wide, int high, bool zscale)
    {
        List<string> all = [];
        var ways = new System.Text.StringBuilder();
        // Cut to 16:9 in the middle. What a picture says about the shape of its points counts
        const string whole = "crop=w=if(gt(dar\\,16/9)\\,iw*16/9/dar\\,iw):h=if(gt(dar\\,16/9)\\,ih\\,ih*dar*9/16)";
        var calm = f.Picture.Under is Light.Hdr10 or Light.Hdr10Plus or Light.Hlg;
        // A JPG has its colours in the old way and from black to white in all its numbers
        var colours = calm ? "," + Calmer(f.Picture.Under is Light.Hlg, zscale) + ",scale=out_color_matrix=bt601:out_range=pc" : "";
        foreach (var (s, i) in at.Select((s, i) => (s, i)))
        {
            all.AddRange(["-threads", "1", "-skip_frame", "nokey", "-max_pixels", N(MostPoints), "-noaccurate_seek", .. From(f, s)[1..], "-t", N(patience), .. Programs.In(path, f.Form)]);
            ways.Append(CultureInfo.InvariantCulture, $"[{i}:{f.Picture.Index}]trim=end_frame=1,setpts=0,{whole},scale={wide}:{high}:flags=area{(calm ? "" : $":in_color_matrix={(f.Picture.Unit >= 720 ? "bt709" : "bt601")}:out_color_matrix=bt601:out_range=pc")}{colours},setsar=1,format=yuvj420p[p{i}];");
        }

        for (var i = 0; i < at.Count; i++) ways.Append(CultureInfo.InvariantCulture, $"[p{i}]");
        return [.. all, "-filter_complex_threads", "1", "-filter_complex", ways.Append(CultureInfo.InvariantCulture, $"concat=n={at.Count}:v=1:a=0[out]").ToString(), "-map", "[out]", "-fps_mode", "passthrough", "-f", "rawvideo", "pipe:1"];
    }

    /// <summary>A little more than 8K.</summary>
    public const int MostPoints = 8192 * 4608;

    /// <summary>Bare points become one sheet.</summary>
    public static string[] Sheet(string points, int wide, int high, int across, int down) =>
        ["-video_size", $"{wide}x{high}", "-pixel_format", "yuvj420p", "-framerate", "1", .. Programs.In(points, "rawvideo"), "-vf", $"tile={across}x{down}", "-frames:v", "1", "-q:v", "5", "-f", "mjpeg", "pipe:1"];

    /// <summary>What has to stand before the file for this card.</summary>
    public static string[] Before(string? card) => card is "vaapi" ? ["-vaapi_device", "/dev/dri/renderD128"] : [];

    /// <summary>The form in which this card takes a picture. HDR has ten bits.</summary>
    public static string Last(string? card, string codec) => (codec is "hevc" ? "format=p010le" : card is "vaapi" or "qsv" ? "format=nv12" : "format=yuv420p") + (card is "vaapi" ? ",hwupload" : "");

    /// <summary>Rate is in kbit a second.</summary>
    public static string[] Encoder(string? card, string codec, int rate, double speed)
    {
        // Places to cut are asked for one by one. By itself it makes one after 30 seconds at the latest
        var (rare, form) = (N((int)Math.Ceiling(speed * 30)), codec is "hevc" ? "main10" : "high");
        string[] sized = ["-b:v", $"{rate}k", "-maxrate", $"{rate * 3 / 2}k", "-bufsize", $"{rate * 3}k", "-g", rare];
        return card switch
        {
            "videotoolbox" => ["-c:v", $"{codec}_videotoolbox", "-profile:v", form, .. sized],
            "nvenc" => ["-c:v", $"{codec}_nvenc", "-preset", "p4", "-forced-idr", "1", "-no-scenecut", "1", "-profile:v", form, .. sized],
            "qsv" => ["-c:v", $"{codec}_qsv", "-preset", "veryfast", "-forced_idr", "1", "-profile:v", form, .. sized],
            "vaapi" => ["-c:v", $"{codec}_vaapi", "-profile:v", form, .. sized],
            _ => ["-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-profile:v", form, "-forced-idr", "1", "-sc_threshold", "0", "-maxrate", $"{rate * 3 / 2}k", "-bufsize", $"{rate * 3}k", "-g", rare],
        };
    }

    // ---------- The sound ----------

    /// <summary>Each frame comes as a piece of its own. For a new sound, at has to be a whole number of frames.</summary>
    public static string[] Heard(string path, Facts f, Voice v, double at) =>
    [
        .. From(f, v.Way is Way.Copy ? Math.Max(0, at - 0.2) : at), .. Programs.In(path, f.Form), "-map", $"0:{v.Sound.Index}",
        .. v.Way is Way.Copy ? (string[])["-c:a", "copy"] :
        [
            // Holes and a late beginning are filled with silence, and at the end it goes on until the picture ends
            "-af", $"aresample=48000:async=1:min_hard_comp=0.1:first_pts={((long)Math.Round((f.Start + at) * 48000)).ToString(CultureInfo.InvariantCulture)},apad", "-ac", N(v.Channels),
            .. v.Way is Way.Eac3 ? (string[])["-c:a", "eac3", "-b:a", "640k"] : ["-c:a", "aac", "-b:a", v.Channels > 2 ? "384k" : v.Channels == 2 ? "192k" : "96k"],
        ],
        .. Shift(f), .. Pieces, "+frag_every_frame+delay_moov" + Each, "pipe:1",
    ];
}
