using System.Globalization;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>
/// Which one to take, and why. There is no score: each fact is a sentence somebody can read, and the order is the order in which people would choose. First what was made for this very file,
/// then for the same release, then what others found good.
/// </summary>
static class Judge
{
    public sealed record Verdict(Offered Offer, string Title, IReadOnlyList<SubtitleReason> Why, bool Fits, bool Same);

    public static IReadOnlyList<Verdict> Order(IEnumerable<Offered> offers, VideoRow video, ReleaseFacts? copy, Func<string, ReleaseFacts> read, IReadOnlyDictionary<string, string> refused, Kind kind, bool sounds) =>
        [.. offers.Select(o => Of(o, video, copy, read, refused.GetValueOrDefault(o.Id), kind))
            .OrderByDescending(v => v.Fits).ThenByDescending(v => v.Offer.Exact).ThenByDescending(v => v.Offer.Sounds == sounds).ThenByDescending(v => v.Same)
            .ThenByDescending(v => Speed(v.Offer, video)).ThenByDescending(v => v.Offer.Trusted).ThenByDescending(v => v.Offer.Votes >= 3 ? v.Offer.Rating : 0).ThenByDescending(v => v.Offer.Taken).ThenBy(v => v.Offer.Id, StringComparer.Ordinal)];

    static bool Speed(Offered o, VideoRow v) => o.Speed is not { } a || v.Speed is not { } b || Math.Abs(a - b) < .1;

    static Verdict Of(Offered o, VideoRow video, ReleaseFacts? copy, Func<string, ReleaseFacts> read, string? refused, Kind kind)
    {
        var what = video.Season is null ? "film" : "episode";
        var theirs = read(o.Release.Length > 0 ? o.Release : o.FileName);
        var same = o.Exact || copy is { Group: { } g } && g.Equals(theirs.Group, StringComparison.OrdinalIgnoreCase) && (copy.Source is null || theirs.Source is null || copy.Source == theirs.Source);
        var why = new List<SubtitleReason>();
        void Good(string text) => why.Add(new(ReasonTone.Good, text));
        void Know(string text) => why.Add(new(ReasonTone.Know, text));
        void Bad(string text) => why.Add(new(ReasonTone.Bad, text));

        if (same) Good("Same release");
        if (o.Votes > 0 && o.Rating >= 6) Good($"Rated {Math.Round(o.Rating).ToString(CultureInfo.InvariantCulture)} of 10");
        if (o.Taken >= 100) Good($"{o.Taken.ToString("#,##0", CultureInfo.InvariantCulture)} people took it");
        if (o.Trusted) Good("From somebody with many good ones");
        if (o.Sounds) Know("Also says when a door slams or music plays");
        if (!same && refused is null && !o.Another && o.Parts == 1) Know("Another release. movo checks the timing once it has them");
        if (o.Another) Bad($"It says that it is for another {what}");
        if (o.Parts > 1) Bad($"Cut into {o.Parts} parts, so it can't fit one file");
        if (o.Foreign != kind is Kind.Foreign) Bad(o.Foreign ? "Only the foreign words and signs" : "All the words, not only the foreign ones");
        if (o.Machine) Bad("Sentences can be odd. movo never takes these by itself");
        if (refused is not null) Bad(refused);
        var title = o.Machine ? "Translated by a machine" : refused is not null && refused.Contains(" longer than ", StringComparison.Ordinal) ? "For a longer version" : o.Another ? $"For another {what}"
            : o.Sounds ? "With sounds described" : o.Exact ? "Made for exactly this copy" : same ? "Made for the same release" : "Made for another copy";
        return new(o, title, why, why.All(r => r.Tone is not ReasonTone.Bad), same);
    }

    /// <summary>What movo thinks of a file once it has it. Why is set when it is no good for this copy.</summary>
    public sealed record Weighed(IReadOnlyList<Said> Lines, SubtitleFit Fit, double? Moved, string? Why, Match? Match, Tongue? Against, int Fixed);

    public static async Task<Weighed> Weigh(byte[] bytes, bool exact, VideoRow video, Tongue tongue, Kind kind, Func<Task<Shelving.Compared?>> reference)
    {
        var text = Text.Read(bytes, tongue);
        var (lines, series) = (text.Lines, video.Season is not null);
        Weighed No(string why) => new(lines, SubtitleFit.Likely, null, why, null, null, text.Fixed);
        if (text.Lost * 50 > lines.Count) return No("Its letters can't be read any more");
        if (kind is Kind.Foreign) return new(lines, exact ? SubtitleFit.Sure : SubtitleFit.Likely, null, null, null, null, text.Fixed);
        if (Tongues.Guess(lines.Select(l => Text.Bare(l.Text))) is { } guess && !Near(guess, tongue)) return No($"It is in {guess.Name}");
        if (lines.Count < Timing.Enough) return No("It has only a few lines");

        var other = await reference();
        var match = other is null ? null : Timing.Find([.. lines.Select(l => l.At)], other.Starts);
        if (match is not null && Timing.Fits(match) is true)
            return match is { Move: 0, Stretch: 1 } ? new(lines, SubtitleFit.Sure, null, null, match, other!.Language, text.Fixed)
                : new(Timing.Shift(lines, match.Move, match.Stretch), SubtitleFit.Sure, Moved(lines, match), null, match, other!.Language, text.Fixed);
        if (Timing.Length(lines, video.Minutes, series) is { } wrong) return No(wrong);
        if (match is not null && Timing.Fits(match) is false && !exact) return No("Its lines don't begin where the others in this copy do");
        return new(lines, exact ? SubtitleFit.Sure : SubtitleFit.Likely, null, null, match, other?.Language, text.Fixed);
    }

    /// <summary>One number for people: how far the words moved in the middle of the film.</summary>
    public static double Moved(IReadOnlyList<Said> lines, Match m) => Math.Round(m.Move + (m.Stretch - 1) * lines[lines.Count / 2].At, 1);

    /// <summary>Languages that a few words can't tell apart.</summary>
    static readonly string[][] Alike = [["no", "da", "sv"], ["hr", "sr", "sl"], ["cs", "sk"], ["ru", "uk", "bg", "sr"], ["pt", "es"]];
    static bool Near(Tongue a, Tongue b) => a == b || Alike.Any(x => x.Contains(a.Code) && x.Contains(b.Code));
}
