using System.Globalization;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>
/// The steps for ffmpeg that even a sound out: voices come forward, and what is loud besides them goes down. In a film with six speakers the voices have one of their own, in the middle. With two
/// they are looked for in what both sides have in common, which finds most of them. All numbers were tried on free films, and the tests hold them.
/// </summary>
static class Evening
{
    /// <summary>Everything above From (dB) grows only one Ratio-th as fast. Before and After are dB, In and Out ms.</summary>
    sealed record Hold(double Before, double From, double Ratio, int In, int Out, double After = 0)
    {
        public string Steps => $"{(Before is 0 ? "" : $"volume={N(Before)}dB,")}acompressor=threshold={N(Math.Pow(10, From / 20))}:ratio={N(Ratio)}:attack={In}:release={Out}:knee=6:detection=rms:link=maximum{(After is 0 ? "" : $",volume={N(After)}dB")}";
    }

    /// <summary>Whole is by how much everything gets louder in the end, so that the voices stay about where they were.</summary>
    sealed record Step(Hold Voices, Hold Rest, double Whole);

    static readonly Step Little = new(new(5, -26, 2.5, 10, 300, 4), new(0, -21, 2.4, 20, 800), 0.7), Lot = new(new(4, -32, 3, 10, 300, 7), new(0, -26, 3.5, 15, 800), 3);

    static string N(double n) => n.ToString("0.####", CultureInfo.InvariantCulture);

    /// <summary>Nothing may come out broken, whatever adds up.</summary>
    const string Top = "alimiter=limit=0.89:attack=5:release=100:level=0:latency=1";
    /// <summary>Films name the two speakers behind in two ways, and ffmpeg drops a name it doesn't find without a word. So every sound gets the same names first, and one with seven or eight becomes six.</summary>
    const string Six = "aformat=sample_fmts=fltp:channel_layouts=5.1(side)", Two = "aformat=sample_fmts=fltp:channel_layouts=stereo";

    /// <summary>Makes three channels of two: what both sides have in common is in the middle then. ffmpeg lets that come 1536 samples later without saying so, so they are taken off, or nobody's lips would fit.</summary>
    const string Apart = "apad=pad_len=1536,dialoguenhance=original=0:enhance=1.4:voice=2,atrim=start_sample=1536,asetpts=PTS-1536";

    /// <summary>Null when this sound stays as it is mixed. What comes out has as many channels as the voice says.</summary>
    public static string? Steps(Voice v) => v switch
    {
        { Way: Way.Copy } => null,
        // Where movo itself makes two of six, voices keep their place. By the usual rule they lose half of their strength
        { Even: PlayEven.Off, Channels: 2, Sound.Channels: > 2 } => $"{Six},pan=stereo|c0=FL+1.1207*FC+0.7071*SL|c1=FR+1.1207*FC+0.7071*SR,volume=-1.5dB,{Top}",
        { Even: PlayEven.Off } => null,
        _ => Evened(v, v.Even is PlayEven.Little ? Little : Lot),
    };

    static string Evened(Voice v, Step by)
    {
        var (voices, rest, whole) = by;
        var end = $"amix=inputs=2:normalize=0,volume={N(whole)}dB,{Top}";
        return (v.Sound.Channels, v.Channels) switch
        {
            // Voices and everything else are one, so only loud and quiet come closer
            (1, _) => $"{(voices with { After = voices.After - 3 }).Steps},{Top}",
            (2, _) => $"{Two},volume=-4.2dB,{Apart},asplit=2[a][b];[a]pan=mono|c0=FC,{(voices with { Before = 0 }).Steps},pan=stereo|c0=0.7071*c0|c1=0.7071*c0[v];[b]pan=stereo|c0=FL|c1=FR,{rest.Steps}[r];[v][r]{end}",
            (_, > 2) => $"{Six},asplit=2[a][b];[a]pan=mono|c0=FC,{voices.Steps},pan=5.1(side)|FC=c0[v];[b]pan=5.1(side)|FL=FL|FR=FR|LFE=LFE|SL=SL|SR=SR,{rest.Steps}[r];[v][r]{end}",
            _ => $"{Six},asplit=2[a][b];[a]pan=mono|c0=FC,{voices.Steps},pan=stereo|c0=0.7071*c0|c1=0.7071*c0[v];[b]pan=stereo|c0=FL+0.7071*SL|c1=FR+0.7071*SR,{rest.Steps}[r];[v][r]{end}",
        };
    }
}
