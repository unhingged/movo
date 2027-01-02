using System.Globalization;
using System.Text;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// How a film goes to one screen, with an address of its own. Another wish that needs other pictures gets another plan, and the old address ends. Picture is null when the file goes as it is.
/// </summary>
sealed class Plan : IAsyncDisposable
{
    /// <summary>In seconds. Parts are short, because a player only goes on after a jump when all of the first one is there. A sound has a whole number of frames in it, so that no frame lies half here and half there, and it fits together wherever ffmpeg began.</summary>
    const double Each = 2, EachAac = 94 * 1024 / 48000d, EachEac3 = 63 * 1536 / 48000d;
    const double Page = 300;

    readonly Shelf shelf;
    readonly Hurry hurry;
    readonly Facts facts;
    readonly CancellationTokenSource over = new();
    readonly Dictionary<string, Task<IReadOnlyList<Line>?>> lines = [];

    public Plan(Order order, Facts facts, string path, Able? able, IReadOnlyList<double> keys, IReadOnlyList<Words> words, double from, Func<Task<Contents?>>? film, Programs programs, Shelf shelf, Hurry hurry, Disks disks, TimeProvider clock, ILogger log)
    {
        (Order, this.facts, Path, Words, From, this.shelf, this.hurry, Over) = (order, facts, path, words, from, shelf, hurry, over.Token);
        if (order.How is PlayHow.AsIs) return;

        // What comes out is numbered from the beginning of the film, so a part is the same whether ffmpeg began at the film's beginning or right there
        var cuts = order.Copy ? Cuts.From(keys, facts.Shown, Each) : Cuts.Even(Each, facts.Shown);
        var bites = new Bites(path, disks.Of(path));
        // Recordings have no list of the places where a picture can begin, so ffmpeg lands anywhere
        double blind = facts.Form is "mpegts" or "mpeg" ? 12 : 0;
        Picture = new("picture", Folder, cuts, false, !order.Copy, async (n, early, own) =>
        {
            var (at, before) = order.Copy ? (Before(n, early), 0) : (cuts.Starts[n] - (n == 0 ? 0 : 0.001), n == 0 ? 0 : Math.Max(early, blind));
            // Subtitles that are drawn into the picture are a second track
            var given = own || order.Burn is not null ? null : await Given(facts.Picture.Index, 1, facts.Picture.Codec, at - before);
            var all = order.Copy ? [Making.Copied(path, facts, order, at, given is not null)] : Making.New(path, facts, order, able!, at, Each, before, given is not null);
            return [.. all.Select(a => new Call(a, given))];
        }, path, programs, shelf, hurry, clock, log);
        foreach (var voice in order.Voices)
        {
            var (each, frame) = voice switch
            {
                { Way: Way.Aac } => (EachAac, 1024 / 48000d), { Way: Way.Eac3 } => (EachEac3, 1536 / 48000d),
                { Sound: { Codec: "aac", Rate: > 0 } s } => (EachAac, (s.Profile?.StartsWith("HE", StringComparison.Ordinal) is true ? 2048d : 1024) / s.Rate), { Sound: { Codec: "ac3" or "eac3", Rate: > 0 } s } => (EachEac3, 1536d / s.Rate),
                { Sound.Codec: "aac" } => (EachAac, 0), { Sound.Codec: "ac3" or "eac3" } => (EachEac3, 0), _ => (Each, 0),
            };
            var parts = order.One ? cuts.Along(frame) : Cuts.Even(each, facts.Shown);
            // A few frames earlier, because the first ones of a new sound aren't clean
            var before = voice.Way is Way.Copy ? 0 : frame * 6;
            Sounds[voice.Id] = new(voice.Id, Folder, parts, true, false, async (n, early, own) =>
            {
                var at = Math.Max(0, parts.Starts[n] - before - early);
                var given = own ? null : await Given(voice.Sound.Index, 2, voice.Sound.Codec, at);
                return [new Call(Making.Heard(path, facts, voice, at, given is not null), given)];
            }, path, programs, shelf, hurry, clock, log);
        }

        // Null when ffmpeg has to read the film by itself
        async Task<Giving?> Given(int index, int kind, string codec, double at)
        {
            if (film is null || await film() is not { } all || all.Of(index, kind, codec) is not { } track) return null;
            return (at <= 0 ? all.First : all.Where(track, facts.Start + at)) is not (>= 0 and var from) ? null : (to, cancel) =>
            {
                var held = TimeSpan.Zero;
                return Reel.Give(bites, all, track, from, to, async () => held = await hurry.Over(held, cancel, Folder), cancel);
            };
        }

        double Before(int n, double early)
        {
            if (n == 0) return 0;
            var start = cuts.Starts[n];
            var next = keys.FirstOrDefault(k => k > start + 0.001, start + 1);
            return Math.Max(0, start + Math.Min(0.15, (next - start) / 2) - Math.Max(early, blind));
        }
    }

    public string Token { get; } = Ids.Secret();
    public string Folder { get; } = Ids.New();
    public Order Order { get; set; }
    public string Path { get; }
    public IReadOnlyList<Words> Words { get; private set; }
    public double From { get; }
    public Lane? Picture { get; }
    public Dictionary<string, Lane> Sounds { get; } = [];
    public CancellationToken Over { get; }
    public string Url => $"/api/play/s/{Token}/{(Picture is null ? $"film.{facts.Container}" : "film.m3u8")}";
    /// <summary>The sound that is in the same parts as the picture. Null when each has its own, or when there is none.</summary>
    public Lane? Inside => Order.One ? Sounds.Values.FirstOrDefault() : null;
    public IEnumerable<Lane> Lanes => Picture is null ? [] : Sounds.Values.Prepend(Picture);

    /// <summary>The first parts are on their way before the player asks for them.</summary>
    public void Prepare()
    {
        Picture?.Prepare(Picture.Cuts.At(From));
        if (Order.Heard is { } on && Sounds.TryGetValue(on, out var sound)) sound.Prepare(sound.Cuts.At(From));
    }

    // ---------- Playlists ----------

    static string N(double n) => n.ToString("0.######", CultureInfo.InvariantCulture);
    static string Quoted(string s) => $"\"{new string([.. s.Where(c => c is not '"' && !char.IsControl(c))])}\"";

    /// <summary>Everything there is to choose from.</summary>
    public async Task<string> Master(CancellationToken cancel)
    {
        var head = await Picture!.Head(cancel);
        var p = facts.Picture;
        var named = Boxes.Called(head) ?? "avc1.640028";
        var light = !Order.Copy ? (Order.Codec is "hevc" ? p.Under : Light.Normal) : p.Light is Light.DolbyVision ? p.Under : p.Light;
        var range = light switch { Light.Normal => "SDR", Light.Hlg => "HLG", _ => "PQ" };
        List<string> codecs = [named, .. Order.Voices.Select(Named).Distinct()];
        var rate = (Order.Copy ? facts.Rate / 1000 : Order.Rate) + 640L;
        var list = new StringBuilder("#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-INDEPENDENT-SEGMENTS\n");
        if (From > 0) list.Append("#EXT-X-START:TIME-OFFSET=").Append(N(From)).Append(",PRECISE=YES\n");
        // Apple's player calls every Hungarian sound "Hungarian" and every one without a language nothing at all, so nobody could ask it for the second one. A language with a private ending is another one
        var spoken = new HashSet<string>();
        foreach (var (v, i) in Order.Voices.Select((v, i) => (v, i)))
            list.Append("#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID=\"sound\",NAME=").Append(Quoted($"{v.Sound.Index}. {Telling.Name(v.Sound)}{v.Even switch { PlayEven.Little => ", a little even", PlayEven.Lot => ", a lot even", _ => "" }}")).Append((Tongue.Code(v.Sound.Language) ?? "und") is var l && spoken.Add(l) ? $",LANGUAGE=\"{l}\"" : $",LANGUAGE=\"{l}-x-{i + 1}\"")
                .Append(v.Id == Order.Heard ? ",DEFAULT=YES,AUTOSELECT=YES" : ",DEFAULT=NO,AUTOSELECT=NO").Append(CultureInfo.InvariantCulture, $",CHANNELS=\"{v.Channels}\",URI=\"{v.Id}.m3u8\"\n");
        var texts = Words.Where(w => !w.Drawn).ToList();
        // None is called FORCED: Apple's player fetches such a one by itself. movo's players choose and draw them, so it would only be read twice, and in some files that means the whole film
        foreach (var (w, i) in texts.Select((w, i) => (w, i)))
            list.Append("#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID=\"words\",NAME=").Append(Quoted($"{i + 1}. {Telling.Name(w)}")).Append(Tongue.Code(w.Language) is { } l ? $",LANGUAGE=\"{l}\"" : "")
                .Append(",DEFAULT=NO,AUTOSELECT=NO").Append(w.Sounds ? ",CHARACTERISTICS=\"public.accessibility.describes-music-and-sound\"" : "").Append($",URI=\"words/{w.Id}.m3u8\"\n");
        list.Append(CultureInfo.InvariantCulture, $"#EXT-X-STREAM-INF:BANDWIDTH={rate * 1500},AVERAGE-BANDWIDTH={rate * 1000},CODECS=\"{string.Join(',', codecs)}\"");
        if (Order.Vision && p.Vision is 8 && p.VisionLevel is { } level) list.Append(CultureInfo.InvariantCulture, $",SUPPLEMENTAL-CODECS=\"dvh1.08.{level:00}/{(light is Light.Hlg ? "db4h" : "db1p")}\"");
        list.Append(CultureInfo.InvariantCulture, $",RESOLUTION={Order.Width}x{Order.Height},FRAME-RATE={p.Speed.ToString("0.000", CultureInfo.InvariantCulture)},VIDEO-RANGE={range}");
        if (Order.Voices.Count > 0) list.Append(",AUDIO=\"sound\"");
        if (texts.Count > 0) list.Append(",SUBTITLES=\"words\"");
        // Without this Apple's player offers some that aren't there
        list.Append(",CLOSED-CAPTIONS=NONE");
        return list.Append("\npicture.m3u8\n").ToString();
    }

    /// <summary>Known from the facts, so that no ffmpeg has to begin only for the name.</summary>
    static string Named(Voice v) => v.Way switch
    {
        Way.Aac => "mp4a.40.2", Way.Eac3 => "ec-3",
        _ => v.Sound.Codec switch { "ac3" => "ac-3", "eac3" => "ec-3", "opus" => "Opus", "flac" => "fLaC", "mp3" => "mp4a.40.34", _ => v.Sound.Profile switch { "HE-AAC" => "mp4a.40.5", "HE-AACv2" => "mp4a.40.29", _ => "mp4a.40.2" } },
    };

    /// <summary>Picture and sound in one list, without another list above it. Apple's players refuse HDR on a screen without it as soon as one is above, whatever that says.</summary>
    public string Whole() => List("film", Picture!.Cuts, From);

    public static string List(string name, Cuts cuts, double from = 0)
    {
        var list = new StringBuilder("#EXTM3U\n#EXT-X-VERSION:7\n").Append(CultureInfo.InvariantCulture, $"#EXT-X-TARGETDURATION:{(int)Math.Ceiling(cuts.Longest)}\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-PLAYLIST-TYPE:VOD\n");
        if (from > 0) list.Append("#EXT-X-START:TIME-OFFSET=").Append(N(from)).Append(",PRECISE=YES\n");
        list.Append(CultureInfo.InvariantCulture, $"#EXT-X-MAP:URI=\"{name}.mp4\"\n");
        for (var n = 0; n < cuts.Count; n++) list.Append("#EXTINF:").Append(N(cuts.Lasts(n))).Append(CultureInfo.InvariantCulture, $",\n{name}-{n}.m4s\n");
        return list.Append("#EXT-X-ENDLIST\n").ToString();
    }

    // ---------- Subtitles ----------

    public string WordsList(string id)
    {
        var cuts = Cuts.Even(Page, facts.Shown);
        var list = new StringBuilder("#EXTM3U\n#EXT-X-VERSION:7\n").Append(CultureInfo.InvariantCulture, $"#EXT-X-TARGETDURATION:{(int)Math.Ceiling(cuts.Longest)}\n#EXT-X-MEDIA-SEQUENCE:0\n#EXT-X-PLAYLIST-TYPE:VOD\n");
        for (var n = 0; n < cuts.Count; n++) list.Append("#EXTINF:").Append(N(cuts.Lasts(n))).Append(CultureInfo.InvariantCulture, $",\n{id}/{n}.vtt\n");
        return list.Append("#EXT-X-ENDLIST\n").ToString();
    }

    public (double From, double To)? WordsPage(int n) => Cuts.Even(Page, facts.Shown) is var cuts && n >= 0 && n < cuts.Count ? (cuts.Starts[n], n + 1 < cuts.Count ? cuts.Starts[n + 1] : double.MaxValue) : null;

    Task<IReadOnlyList<Line>?> Listed(Words w)
    {
        var held = TimeSpan.Zero;
        return Speech.Listed(Path, facts, w, async () => held = await hurry.Over(held, Over));
    }

    /// <summary>All of them at once, when they lie beside the film or the file has a list of them. Null when they have to be looked for in the whole film.</summary>
    public Task<IReadOnlyList<Line>?> Lines(Words w)
    {
        lock (lines)
        {
            if (!lines.TryGetValue(w.Id, out var all) || all.IsFaulted || all.IsCanceled) lines[w.Id] = all = Task.Run(async () => w.Path is null ? await Listed(w) : await Speech.Read(w, Over), Over);
            return all;
        }
    }

    /// <summary>Somebody put subtitles beside the film, or took some away, while it plays. Those that are still there keep their address.</summary>
    public void Beside(IReadOnlyList<Words> now)
    {
        lock (lines)
        {
            foreach (var gone in Words.Where(w => w.Path is not null && !now.Contains(w))) lines.Remove(gone.Id);
            Words = [.. now, .. Words.Where(w => w.Path is null)];
        }
    }

    public void Keep(Words w, IReadOnlyList<Line> all) { lock (lines) lines[w.Id] = Task.FromResult<IReadOnlyList<Line>?>(all); }

    public IAsyncEnumerable<Line> Find(Words w, double from, double? to, Programs programs, CancellationToken cancel) => Speech.Found(Path, facts, w, from, to, programs, cancel);

    public async ValueTask DisposeAsync()
    {
        await over.CancelAsync();
        await Task.WhenAll(Lanes.Select(l => l.DisposeAsync().AsTask()));
        shelf.Drop(Folder);
    }
}
