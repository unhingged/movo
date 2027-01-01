using System.Globalization;
using Movo.Contracts;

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

    /// <summary>The film itself. Given: it comes from movo with only one track in it and begins near the right place, so ffmpeg looks for nothing.</summary>
    static string[] Film(string path, Facts f, double at, bool given) => given ? ["-copyts", .. Programs.Given] : [.. From(f, at), .. Programs.In(path, f.Form)];
    static string Only(int index, bool given) => given ? "0:0" : $"0:{index}";

    static string[] Shift(Facts f) => ["-output_ts_offset", N(Lead - f.Start), "-map_metadata", "-1", "-map_chapters", "-1"];

    // ---------- The picture ----------

    /// <summary>Begins at the last place to cut at or before this, or a little earlier.</summary>
    public static string[] Copied(string path, Facts f, Order o, double at, bool given = false) =>
    [
        .. Film(path, f, at, given), "-map", Only(f.Picture.Index, given), "-c:v", "copy",
        .. f.Picture.Codec switch { "hevc" => (string[])["-tag:v", o.Vision && f.Picture.Vision is 5 ? "dvh1" : "hvc1"], "h264" => ["-tag:v", "avc1"], _ => [] },
        // The second layer of a disc and what belongs to it, which only its own players know
        .. o.Strip ? (string[])["-bsf:v", "filter_units=remove_types=62-63"] : [],
        // Only then the head says that it is Dolby Vision
        .. o.Vision ? (string[])["-strict", "unofficial"] : [],
        .. Shift(f), .. Pieces, "+frag_keyframe+empty_moov" + Each, "pipe:1",
    ];

    /// <summary>Ways to make a new picture, the lightest first. When one doesn't work with a film, the next is tried. Every is how long a part is. Early: ffmpeg has to begin so much before, because it doesn't find the place by itself. Given: it begins at a place to cut, and what comes before is left out here.</summary>
    public static IReadOnlyList<string[]> New(string path, Facts f, Order o, Able able, double at, double every, double early, bool given = false)
    {
        List<string[]> ways = [];
        var skips = early > 0 || given && at > 0;
        // A Mac's chip shows the HDR of TV stations much too dark
        if (able is { OnCard: true, Card: { } card } && o.Burn is null && !f.Picture.Woven && !(o.Calm && f.Picture.Under is Light.Hlg) && f.Picture.Codec is "h264" or "hevc" or "av1" or "vp9" or "mpeg2video")
            ways.Add(
            [
                "-hwaccel", "videotoolbox", "-hwaccel_output_format", "videotoolbox_vld", .. Film(path, f, at - early, given), "-map", Only(f.Picture.Index, given),
                "-vf", $"{(skips ? Skip() + "," : "")}scale_vt=w={N(o.Width)}:h={N(o.Height)}{(o.Calm ? ":color_matrix=bt709:color_primaries=bt709:color_transfer=bt709" : "")}", .. Encoded(card, true),
            ]);
        if (able.Card is { } one) ways.Add(Mixed(one));
        // The processor alone can't make HDR fast enough, so there it is always a normal picture
        if (o.Codec is "h264") ways.Add(Mixed(null));
        return ways;

        string[] Mixed(string? with) => [.. Before(with), .. with is null ? (string[])[] : ["-hwaccel", "auto"], .. Film(path, f, at - early, given), .. Drawing(with), .. Encoded(with)];

        string Skip() => $"select=gte(t\\,{N(f.Start + at)})";

        string[] Drawing(string? with)
        {
            List<string> steps = skips ? [Skip()] : [];
            if (f.Picture.Woven) steps.Add("bwdif=mode=send_frame");
            // From 4K down, every point is made of several anyway, and the quick way halves the work
            if (o.Width != f.Picture.Width || o.Height != f.Picture.Height) steps.Add($"scale={N(o.Width)}:{N(o.Height)}:flags={(f.Picture.Unit > 1080 ? "fast_bilinear" : "bicubic")}");
            if (o.Calm) steps.Add(Calmer(f.Picture.Under is Light.Hlg, able.Zscale) + "," + (able.Zscale ? "zscale=matrix=709:range=tv:dither=ordered" : "scale=out_color_matrix=bt709:out_range=tv"));
            if (o.Burn is not { } words) return ["-map", Only(f.Picture.Index, given), "-vf", string.Join(',', [.. steps, Last(with, o.Codec)])];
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

    // ---------- A short piece for the top of Home ----------

    /// <summary>
    /// Every picture of a short time, small and grey, from 0 for black to 255 for white, whatever shape the film has. Nobody has asked for it, so it takes one core. A film in 4K is read a little
    /// carelessly: what that leaves in a picture can't be seen in one this small, and it saves a quarter of the work. The sound of the same time goes into a file of its own, because the film is being
    /// read anyway: bare stereo, as <see cref="Loud"/> wants it, and always as long as the pictures. Voices come from the speaker in the middle, so that one counts fully and those behind only half.
    /// </summary>
    public static string[] Grey(string path, Facts f, double at, double lasts, double speed, bool zscale, Sound? sound = null, string? to = null)
    {
        var calm = f.Picture.Under is Light.Hdr10 or Light.Hdr10Plus or Light.Hlg;
        var steps = $"{(f.Picture.Woven ? "bwdif=mode=send_frame," : "")}fps={N(speed)}:start_time=0,scale={Moments.Wide}:{Moments.High}:flags=area{(calm ? "" : $":{Matrix(f)}:out_range=pc")}";
        if (calm) steps += "," + Calmer(f.Picture.Under is Light.Hlg, zscale) + ",scale=out_range=pc";
        return
        [
            "-threads", "1", "-filter_threads", "1", "-max_pixels", N(MostPoints), .. f.Picture.Unit > 1080 ? (string[])["-skip_loop_filter", "all"] : [], .. f.Picture.Speed > 31 ? (string[])["-skip_frame", "noref"] : [],
            .. From(f, at)[1..], "-t", N(lasts), .. Programs.In(path, f.Form), "-map", $"0:{f.Picture.Index}", "-vf", steps + ",format=gray", "-f", "rawvideo", "pipe:1",
            .. sound is null || to is null ? (string[])[] :
            [
                "-map", $"0:{sound.Index}", "-af", $"aresample={Loud.Rate}:async=1:min_hard_comp=0.1:first_pts=0:osf=flt:ochl=stereo:clev=1:slev=0.5:lfe_mix_level=0,volume={N(Loud.Softer)},apad=whole_dur={N(lasts)}", "-t", N(lasts),
                "-c:a", "pcm_s16le", "-f", "s16le", "-y", "file:" + to,
            ],
        ];
    }

    static string Matrix(Facts f) => $"in_color_matrix={(f.Picture.Unit >= 720 ? "bt709" : "bt601")}";

    /// <summary>
    /// The piece itself: a normal picture, at most this wide, and its head in front so that it begins at once. Rate is the most the picture takes in any one second, in kbit, so a slow line never has
    /// to wait for a wild scene. Heard is the sound movo has read already, and null for a piece without.
    /// </summary>
    public static string[] Piece(string path, Facts f, double at, double lasts, Inside inside, int wide, int rate, bool zscale, Aloud? heard, string to)
    {
        // In a file as TV stations send it, a jump ends behind the picture that the next ones need. So it goes a little further back, and what is too early falls away
        var back = f.Form is "mpegts" or "mpeg" ? Math.Min(3, at) : 0;
        List<string> steps = back > 0 ? [$"trim=start={N(back)},setpts=PTS-{N(back)}/TB"] : [];
        if (f.Picture.Woven) steps.Add("bwdif=mode=send_frame");
        if (f.Picture.Speed > 31) steps.Add("framestep=2");
        // The jump ends between two pictures. The first one counts from the beginning, like the sound, and all others keep their time
        steps.Add("setpts=if(N\\,PTS\\,0)");
        if (!inside.Whole) steps.Add($"crop=w=trunc(iw*{N(inside.Wide)}/2)*2:h=trunc(ih*{N(inside.High)}/2)*2:x=iw*{N(inside.Left)}:y=ih*{N(inside.Top)}");
        var calm = f.Picture.Under is Light.Hdr10 or Light.Hdr10Plus or Light.Hlg;
        // What a picture says about the shape of its points counts, and afterwards they are square
        steps.Add($"scale=w=2*trunc(min(min({N(wide)}\\,iw*sar)\\,{N(wide * 9 / 16)}*dar)/2):h=2*trunc(ow/dar/2):flags={(f.Picture.Unit > 1080 ? "fast_bilinear" : "bicubic")}{(calm ? "" : $":{Matrix(f)}:out_color_matrix=bt709:out_range=tv")}");
        if (calm) steps.Add(Calmer(f.Picture.Under is Light.Hlg, zscale) + "," + (zscale ? "zscale=matrix=709:range=tv:dither=ordered" : "scale=out_color_matrix=bt709:out_range=tv"));
        return
        [
            "-y", "-threads", "1", "-filter_threads", "1", "-max_pixels", N(MostPoints), .. From(f, at - back)[1..], .. Programs.In(path, f.Form),
            .. heard is null ? (string[])[] : ["-ss", N(heard.At), "-ar", N(Loud.Rate), "-ac", "2", .. Programs.In(heard.File, "s16le")],
            "-map", $"0:{f.Picture.Index}", .. heard is null ? (string[])[] : ["-map", "1:0", "-af", Even(heard.By, lasts), "-c:a", "aac", "-b:a", "128k"], "-t", N(lasts), "-vf", string.Join(',', [.. steps, Square]),
            .. Small264(rate, Math.Min(f.Picture.Speed, 60) / (f.Picture.Speed > 31 ? 2 : 1), to),
        ];
    }

    /// <summary>Sound that lies in a file, as <see cref="Grey"/> writes it. At is where the piece begins in it, and By by how many dB it gets louder.</summary>
    public sealed record Aloud(string File, double At, double By);

    /// <summary>
    /// As loud as every other piece, without a click at the beginning or the end. The same for all of it, because a voice that gets louder while somebody speaks sounds wrong. Only a bang that would be
    /// too loud is held down.
    /// </summary>
    static string Even(double by, double lasts) =>
        $"aformat=sample_fmts=fltp:channel_layouts=stereo,volume={N(Math.Pow(10, by / 20) / Loud.Softer)},alimiter=limit={N(Loud.Top)}:level=disabled:attack=5:release=80,afade=t=in:d={N(Fade)},afade=t=out:st={N(lasts - Fade)}:d={N(Fade)}";

    const double Fade = 0.3;

    /// <summary>The same piece once more, lighter, and narrower if it was wide. From the piece and not from the film, because reading a film in 4K again is most of the work. Its sound stays as it is.</summary>
    public static string[] Lighter(string from, double speed, int wide, int rate, string to) =>
        ["-y", "-threads", "1", "-filter_threads", "1", .. Programs.In(from, "mov"), "-map", "0:0", "-map", "0:a?", "-c:a", "copy", "-vf", $"scale=min({N(wide)}\\,iw):-2:flags=bicubic,{Square}", .. Small264(rate, speed, to)];

    /// <summary>What a picture says about itself counts more than what the encoder is told, so an old film without a word about its colours gets it here.</summary>
    const string Square = "setsar=1,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv";

    static string[] Small264(int rate, double speed, string to) =>
    [
        "-c:v", "libx264", "-threads", "1", "-preset", "medium", "-crf", "22", "-profile:v", "high", "-maxrate", $"{rate}k", "-bufsize", $"{rate}k", "-g", N((int)Math.Ceiling(speed * 10)),
        "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-map_metadata", "-1", "-map_chapters", "-1", "-movflags", "+faststart", "-f", "mp4", "file:" + to,
    ];

    /// <summary>A finished piece, as small grey pictures.</summary>
    public static string[] Again(string piece) =>
        ["-threads", "1", .. Programs.In(piece, "mov"), "-map", "0:0", "-vf", $"scale={Moments.Wide}:{Moments.High}:flags=area:in_color_matrix=bt709:out_range=pc,format=gray", "-fps_mode", "passthrough", "-f", "rawvideo", "pipe:1"];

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
    public static string[] Heard(string path, Facts f, Voice v, double at, bool given = false)
    {
        var steps = Evening.Steps(v);
        return
        [
            // ffmpeg evens Dolby sound a little by itself, and players that get it untouched don't. Where movo makes it anew anyway it stays, or a step could be less even than none
            .. v.Bare && v.Sound.Codec is "ac3" or "eac3" ? (string[])["-drc_scale", "0"] : [],
            .. Film(path, f, v.Way is Way.Copy ? Math.Max(0, at - 0.2) : at, given), "-map", Only(v.Sound.Index, given),
            .. v.Way is Way.Copy ? (string[])["-c:a", "copy"] :
            [
                // Holes and a late beginning are filled with silence, and at the end it goes on until the picture ends. ffmpeg counts first_pts in the rate that comes in, so that is changed before
                "-af", $"{(given && at > 0 ? $"atrim=start={N(f.Start + at)}," : "")}aresample=48000{(steps is null && v.Sound.Rate is 48000 ? ":" : ",aresample=")}async=1:min_hard_comp=0.1:first_pts={((long)Math.Round((f.Start + at) * 48000)).ToString(CultureInfo.InvariantCulture)},{(steps is null ? "" : steps + ",")}apad", "-ac", N(v.Channels),
                .. v.Way is Way.Eac3 ? (string[])["-c:a", "eac3", "-b:a", "640k"] : ["-c:a", "aac", "-b:a", v.Channels > 2 ? "384k" : v.Channels == 2 ? "192k" : "96k"],
            ],
            .. Shift(f), .. Pieces, "+frag_every_frame+delay_moov" + Each, "pipe:1",
        ];
    }
}
