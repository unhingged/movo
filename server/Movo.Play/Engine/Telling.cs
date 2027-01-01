using System.Text.RegularExpressions;
using Movo.Contracts;

namespace Movo.Play;

/// <summary>What is in a file, in words for people.</summary>
static partial class Telling
{
    public static IReadOnlyList<string> Facts(Facts f)
    {
        List<string> all = [Lines(f.Picture) switch { 4320 => "8K", 2160 => "4K", var lines => $"{lines}p" }];
        if (f.Picture.Light is not Light.Normal) all.Add(f.Picture.Light switch { Light.DolbyVision => "Dolby Vision", Light.Hdr10Plus => "HDR10+", Light.Hlg => "HLG", _ => "HDR10" });
        if (f.Sounds.Any(s => s.Atmos)) all.Add("Dolby Atmos");
        else if (f.Sounds.Select(s => s.Channels).DefaultIfEmpty(0).Max() is > 5 and var most) all.Add(Speakers(most));
        return all;
    }

    /// <summary>What people call a picture of this size. A film is often a little lower or narrower than that.</summary>
    static int Lines(Picture p) => p.Unit switch { >= 4000 => 4320, >= 1800 => 2160, >= 1300 => 1440, >= 900 => 1080, >= 650 => 720, >= 540 => 576, >= 400 => 480, var small => small };

    /// <summary>The same for the page of a title. Subtitles only for the foreign words don't count there, because nobody can follow a film with them.</summary>
    public static FilmFacts Short(Facts f)
    {
        var whole = f.Words.Where(w => !Few(w)).ToList();
        return new(Lines(f.Picture), f.Picture.Light is not Light.Normal, f.Picture.Light is Light.DolbyVision, f.Sounds.Any(s => s.Atmos), f.Sounds.Select(s => s.Channels).DefaultIfEmpty(0).Max(),
            whole.Any(Deaf), f.Sounds.Any(Describes) ? true : f.Sounds.Any(s => s.Describes is null) ? null : false, whole.Any(w => w.Codec is not "unknown"));
    }

    /// <summary>What the name of such a sound says. The part that chooses a sound knows it by this.</summary>
    public const string Described = "describes the picture";

    // What movo read before it looked at everything in a name is looked at here again
    static bool Describes(Sound s) => s.Describes is true || !s.Comment && Marks.Blind(s.Title);
    static bool Few(Words w) => w.Forced || Marks.Few(w.Title);
    static bool Deaf(Words w) => w.Sounds || Marks.Deaf(w.Title);

    static string Speakers(int channels) => channels switch { 1 => "mono", 2 => "stereo", 6 => "5.1", 7 => "6.1", 8 => "7.1", _ => $"{channels} channels" };

    public static string Name(Sound s) => $"{s.Language ?? s.Title ?? "Language not named"}, {Choice.Named(s.Codec)} {(s.Atmos ? "Atmos" : Speakers(s.Channels))}{(s.Comment ? ", commentary" : "")}{(Describes(s) ? $", {Described}" : "")}";

    public static string Name(Words w) => $"{w.Language ?? w.Title ?? "Language not named"}{(Few(w) ? ", only foreign words" : "")}{(Deaf(w) ? ", describes sounds" : "")}";

    /// <summary>Everything there is to hear and to read. What movo can't show isn't in it.</summary>
    public static PlayTracks Tracks(Facts f, IReadOnlyList<Words> beside) => new([.. f.Sounds.Select(s => new TrackSound(s.Language, Name(s), s.Channels, s.Atmos, Describes(s), s.Comment))],
        [.. beside.Concat(f.Words).Where(w => w.Codec is not "unknown").Select(w => new TrackWords(w.Language, Name(w), Deaf(w), Few(w)))]);

    /// <summary>Those that simply belong to the film: nobody talks about it, nobody says what is to be seen, and movo can read them.</summary>
    public static IReadOnlyList<PlaySound> Plain(Facts f)
    {
        var all = f.Sounds.Where(s => s is { Comment: false, Codec: not "unknown", Channels: > 0 } && !Describes(s)).Select(s => s.Id).ToHashSet();
        return [.. Sounds(f, f.Sounds.FirstOrDefault(s => s.First)).Where(s => all.Contains(s.Id))];
    }

    public static IReadOnlyList<PlaySound> Sounds(Facts f, Sound? on) => [.. f.Sounds.Select(s => new PlaySound(s.Id, s.Language, Name(s), s.Codec, s.Channels, s == on))];

    /// <summary>Those that lie beside the film come first: somebody put them there, or movo did.</summary>
    public static IReadOnlyList<PlaySubtitle> Subtitles(IReadOnlyList<Words> words, string? token) =>
        [.. words.Select(w => new PlaySubtitle(w.Id, w.Language, Name(w), w.Forced, w.Sounds, w.Drawn, w.Drawn || token is null ? null : $"/api/play/s/{token}/words/{w.Id}.vtt"))];

    /// <summary>In their order, and none that is over at once. Many files have no names for them, or only the time, which stands beside them anyway. Those are counted.</summary>
    public static IReadOnlyList<PlayChapter> Chapters(Facts f)
    {
        List<PlayChapter> all = [];
        foreach (var (at, name) in f.Chapters.Select(c => (At: Math.Round(Math.Max(0, c.At - f.Start), 3), c.Name)).OrderBy(c => c.At))
        {
            if (at >= f.Length - 1) break;
            // One of less than a second is only a mark, and what follows begins there
            var from = all.Count > 0 && at - all[^1].At < 1 ? all[^1].At : at;
            if (from < at) all.RemoveAt(all.Count - 1);
            if (all.Count == 0 || from > all[^1].At) all.Add(new(from, Called(name) ?? $"Chapter {all.Count + 1}"));
        }

        return all;
    }

    static string? Called(string name)
    {
        name = string.Join(' ', name.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Select(w => string.Concat(w.Where(c => !char.IsControl(c)))).Where(w => w.Length > 0));
        return name.Length == 0 || NoName().IsMatch(name) ? null : Counted().Match(name) is { Success: true } n ? $"Chapter {n.Groups[1].Value}" : name;
    }

    /// <summary>"00:12:30.000", "(00:12:30)", "07"</summary>
    [GeneratedRegex(@"^\W*\d{1,3}(:\d{2}){0,2}([.,:]\d+)?\W*$")] private static partial Regex NoName();
    [GeneratedRegex(@"^chapter 0*(\d{1,3})$", RegexOptions.IgnoreCase)] private static partial Regex Counted();

    public static VideoLook Look(Facts f, IReadOnlyList<Words> beside) => new(f.Length, f.Picture.Height, Facts(f), [.. f.Sounds.Select(s => s.Language).OfType<string>().Distinct()],
        [.. beside.Concat(f.Words).Select(w => w.Language).OfType<string>().Distinct()], Chapters(f)) { Sounds = Sounds(f, f.Sounds.FirstOrDefault(s => s.First)), Tracks = Tracks(f, beside) };
}
