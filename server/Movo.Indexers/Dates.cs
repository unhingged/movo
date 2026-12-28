using System.Globalization;
using System.Text.RegularExpressions;

namespace Movo.Indexers;

/// <summary>When something was added, in the many ways sites write it: "3 hours ago", "Yesterday 12:27", "Wednesday at 15:30", 1505788002, or a day in the site's own language.</summary>
public static partial class Dates
{
    const string Unit = "sec|min|hour|hr|h|day|d|week|wk|w|month|mon|mo|year|yr|y|m|s";

    [GeneratedRegex($@"(?<![\w.])(?<n>\d+(?:\.\d+)?|an?|one)\s*(?<u>{Unit})(?:u?te|ond|utes|onds)?s?(?![a-z])", RegexOptions.IgnoreCase)] private static partial Regex Pieces();
    [GeneratedRegex(@"\b(?<h>\d{1,2}):(?<m>\d{2})(?::(?<s>\d{2}))?\s*(?<half>am|pm)?", RegexOptions.IgnoreCase)] private static partial Regex Clock();
    [GeneratedRegex(@"[+-]\d{2}:?\d{2}\s*$")] private static partial Regex Zone();
    [GeneratedRegex(@"^\d{9,10}$|^\d{13}$")] private static partial Regex Stamp();
    [GeneratedRegex("2006|15:04|Jan|_2|02|01|MST|0700|PM|05|04|03|06|Mon|Monday|January")] private static partial Regex Layout();

    /// <summary>"2 hours and 1 day" and "9hr,12m,39s" as a time. Null when it says no such thing.</summary>
    public static TimeSpan? Ago(string text)
    {
        var days = 0d;
        var any = false;
        foreach (Match m in Pieces().Matches(text))
        {
            any = true;
            var n = double.TryParse(m.Groups["n"].ValueSpan, NumberStyles.Float, CultureInfo.InvariantCulture, out var number) ? Math.Min(number, 100_000) : 1;
            days += n * m.Groups["u"].Value.ToLowerInvariant() switch { "s" or "sec" => 1 / 86400d, "m" or "min" => 1 / 1440d, "h" or "hr" or "hour" => 1 / 24d, "d" or "day" => 1, "w" or "wk" or "week" => 7, "mo" or "mon" or "month" => 30, _ => 365 };
        }

        return any ? TimeSpan.FromDays(Math.Min(days, 36_500)) : null;
    }

    /// <summary>Anything a site may write. Nothing is from the future: a site's clock may be hours ahead.</summary>
    public static DateTimeOffset? Read(string? text, DateTimeOffset now, CultureInfo? spoken = null)
    {
        text = text?.Trim();
        if (string.IsNullOrEmpty(text) || text.Length > 200) return null;
        if (Stamp().IsMatch(text) && long.Parse(text, CultureInfo.InvariantCulture) is var stamp) return Past(text.Length == 13 ? DateTimeOffset.FromUnixTimeMilliseconds(stamp) : DateTimeOffset.FromUnixTimeSeconds(stamp), now);
        bool Says(string word) => text.Contains(word, StringComparison.OrdinalIgnoreCase);
        var zone = Zone().Match(text) is { Success: true } z && DateTimeOffset.TryParse($"2000-01-01 00:00 {z.Value.Trim()}", CultureInfo.InvariantCulture, out var at) ? at.Offset : TimeSpan.Zero;
        DateTimeOffset On(int daysAgo) => Clock().Match(text) is { Success: true } c
            ? new DateTimeOffset(now.ToOffset(zone).Date.AddDays(-daysAgo), zone).AddHours(int.Parse(c.Groups["h"].ValueSpan) % 24 % (c.Groups["half"].Success ? 12 : 24) + (c.Groups["half"].Value.Equals("pm", StringComparison.OrdinalIgnoreCase) ? 12 : 0)).AddMinutes(int.Parse(c.Groups["m"].ValueSpan))
            : now.AddDays(-daysAgo);
        if (Says("just now") || text.Equals("now", StringComparison.OrdinalIgnoreCase)) return now;
        if (Says("yesterday")) return Past(On(1), now);
        if (Says("today")) return Past(On(0), now);
        if (Says("tomorrow")) return now;
        if (Says("ago") && Ago(text) is { } ago) return now - ago;
        if (Exactly(text, now) is { } day) return day;
        if (Ago(text) is { } since && !text.Any(c => c is ':' or '/')) return now - since;
        // Only the name of a day: the last one that was
        foreach (var d in Enum.GetValues<DayOfWeek>()) if (text.StartsWith(d.ToString()[..3], StringComparison.OrdinalIgnoreCase) && !Regex.IsMatch(text, @"\d{4}")) return Past(On(((int)now.DayOfWeek - (int)d + 7) % 7), now);
        return Spoken(spoken).Select(s => Exactly(text, now, s)).FirstOrDefault(d => d is not null);
    }

    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, CultureInfo[]> spokenAs = new();

    /// <summary>The short names of months as the language has them, without the dot at the end, and with three letters: sites write all of these.</summary>
    static CultureInfo[] Spoken(CultureInfo? language) => language is null ? [] : spokenAs.GetOrAdd(language.Name, _ =>
    {
        CultureInfo With(Func<string, string> name)
        {
            var c = (CultureInfo)language.Clone();
            c.DateTimeFormat.AbbreviatedMonthNames = [.. language.DateTimeFormat.AbbreviatedMonthNames.Select(name)];
            c.DateTimeFormat.AbbreviatedMonthGenitiveNames = [.. language.DateTimeFormat.AbbreviatedMonthGenitiveNames.Select(name)];
            return c;
        }

        return [language, With(n => n.TrimEnd('.')), With(n => n.Length > 3 ? n[..3] : n)];
    });

    static DateTimeOffset? Exactly(string text, DateTimeOffset now, CultureInfo? spoken = null) =>
        DateTimeOffset.TryParse(text, spoken ?? CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AllowWhiteSpaces, out var day) && day.Year > 1990 ? Past(Regex.IsMatch(text, @"\d{4}") ? day : Lately(day, now), now) : null;

    /// <summary>The one format a site uses. A day without a year is the last one that was.</summary>
    public static DateTimeOffset? Read(string text, string format, DateTimeOffset now, CultureInfo? spoken = null)
    {
        text = Regex.Replace(text.Trim(), @"\s+", " ");
        format = Regex.Replace(format.Trim(), @"\s+", " ");
        // Go writes a format as how it would write one certain day
        if (Regex.IsMatch(format, @"\d")) format = Layout().Replace(format, m => m.Value switch { "2006" => "yyyy", "06" => "yy", "January" => "MMMM", "Jan" => "MMM", "01" => "MM", "Monday" => "dddd", "Mon" => "ddd", "02" => "dd", "_2" => "d", "15:04" => "HH:mm", "03" => "hh", "04" => "mm", "05" => "ss", "PM" => "tt", "0700" => "zzz", _ => "" }).Replace("-zzz", "zzz").Replace("+zzz", "zzz").Trim();
        foreach (var speaks in (CultureInfo[])[CultureInfo.InvariantCulture, .. Spoken(spoken)])
            if (DateTimeOffset.TryParseExact(text, format, speaks, DateTimeStyles.AssumeUniversal | DateTimeStyles.AllowWhiteSpaces, out var day) && day.Year > 1970) return Past(format.Contains('y') ? day : Lately(day, now), now);
        return null;
    }

    /// <summary>It was read as one of this year.</summary>
    static DateTimeOffset Lately(DateTimeOffset day, DateTimeOffset now) => day > now.AddDays(1) ? day.AddYears(-1) : day;
    static DateTimeOffset Past(DateTimeOffset day, DateTimeOffset now) => day > now ? now : day;
}
