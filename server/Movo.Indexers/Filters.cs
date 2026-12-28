using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>One step on the way from what stands in a page to what movo needs.</summary>
public sealed record Filter(string Name, IReadOnlyList<Template> With)
{
    static readonly HashSet<string> Known =
    [
        "querystring", "prepend", "append", "tolower", "toupper", "replace", "split", "trim", "regexp", "re_replace", "validate", "dateparse", "timeparse", "timeago", "reltime", "fuzzytime", "htmldecode", "htmlencode",
        "urldecode", "urlencode", "validfilename", "diacritics", "jsonjoinarray", "base64decode", "base64encode", "hexdump", "strdump", "andmatch",
    ];

    public static IReadOnlyList<Filter> All(Yaml from) => [.. from.List.Select(f => new Filter(f["name"].Text is { } name && Known.Contains(name) ? name : throw new NotSupportedException($"movo doesn't know the filter \"{f["name"].Text}\""), [.. f["args"].Texts.Select(a => new Template(a))]))];

    /// <summary>What a site needs for its texts: how it writes letters, the language of its months, and what time it is.</summary>
    public sealed record Place(Encoding Letters, CultureInfo? Spoken, DateTimeOffset Now);

    public static string Run(IReadOnlyList<Filter> all, string value, Values values, Place place)
    {
        foreach (var f in all) value = f.On(value, values, place);
        return value;
    }

    string On(string v, Values values, Place place)
    {
        string With(int n) => n < this.With.Count ? this.With[n].Fill(values) : "";
        switch (Name)
        {
            case "querystring": return Query(v, With(0), place.Letters) ?? "";
            case "prepend": return With(0) + v;
            case "append": return v + With(0);
            case "tolower": return v.ToLowerInvariant();
            case "toupper": return v.ToUpperInvariant();
            case "replace": return With(0) is { Length: > 0 } old ? v.Replace(old, With(1), StringComparison.Ordinal) : v;
            case "split":
                var parts = v.Split(With(0) is { Length: > 0 } by ? by[0] : ' ');
                var at = int.TryParse(With(1), NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out var n) ? n < 0 ? parts.Length + n : n : 0;
                return at >= 0 && at < parts.Length ? parts[at] : "";
            case "trim": return With(0) is { Length: > 0 } sign ? v.Trim(sign[0]) : v.Trim();
            case "regexp": return Patterns.Of(With(0)).Match(v) is { Success: true, Groups: { Count: > 1 } g } ? g[1].Value : "";
            case "re_replace": return Patterns.Of(With(0)).Replace(v, With(1));
            case "validate":
                static string[] Words(string s) => s.Split([',', ' ', '/', ')', '(', '.', ';', '[', ']', '"', '|', ':'], StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
                var good = Words(With(0)).ToHashSet(StringComparer.OrdinalIgnoreCase);
                return string.Join(", ", Words(v).Where(good.Contains).Select(w => w.Replace('_', ' ')));
            case "dateparse" or "timeparse": return Written(Dates.Read(v, With(0), place.Now, place.Spoken)) ?? v;
            case "timeago" or "reltime": return Written(Dates.Ago(v) is { } ago ? place.Now - ago : v.Contains("now", StringComparison.OrdinalIgnoreCase) ? place.Now : null) ?? v;
            case "fuzzytime": return Written(Dates.Read(v, place.Now, place.Spoken)) ?? v;
            case "htmldecode": return WebUtility.HtmlDecode(v);
            case "htmlencode": return WebUtility.HtmlEncode(v);
            case "urldecode": return Letters.Decoded(v, place.Letters);
            case "urlencode": return Letters.InForm(v, place.Letters);
            case "validfilename": return v.Replace('/', '_').Replace('\0', '_');
            case "diacritics": return string.Concat(v.Normalize(NormalizationForm.FormD).Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)).Normalize(NormalizationForm.FormC);
            case "jsonjoinarray":
                try { using var json = JsonDocument.Parse(v); return string.Join(With(1), JsonPlaces.Find(json.RootElement, With(0)).SelectMany(e => e.ValueKind is JsonValueKind.Array ? e.EnumerateArray() : (IEnumerable<JsonElement>)[e]).Select(JsonPlaces.Text)); }
                catch (JsonException) { throw new SiteTrouble(TroubleKind.Page, "The site answered with something movo can't read"); }
            case "base64encode": return Convert.ToBase64String(place.Letters.GetBytes(v));
            case "base64decode":
                try { return place.Letters.GetString(Convert.FromBase64String(v)); }
                catch (FormatException) { return ""; }
            // These only write to the log of the one who writes a file, or are for a whole line
            default: return v;
        }
    }

    static string? Written(DateTimeOffset? at) => at?.ToString("yyyy-MM-ddTHH:mm:sszzz", CultureInfo.InvariantCulture);

    static string? Query(string address, string name, Encoding letters)
    {
        var from = address.IndexOf('?');
        foreach (var part in address[(from + 1)..].Split('#')[0].Split('&', ';'))
            if (part.Split('=', 2) is [var key, var value] && Letters.Decoded(key, letters).Equals(name, StringComparison.OrdinalIgnoreCase)) return Letters.Decoded(value, letters);
        return null;
    }
}

/// <summary>Letters in an address or a form. Older sites have their own way to write the ones that aren't English.</summary>
public static class Letters
{
    static Letters() => Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);

    public static Encoding? Named(string? name)
    {
        try { return string.IsNullOrWhiteSpace(name) ? null : Encoding.GetEncoding(name.Trim('"', ' ')); }
        catch (ArgumentException) { return null; }
    }

    public static string InAddress(string text, Encoding letters)
    {
        if (letters.CodePage == Encoding.UTF8.CodePage) return Uri.EscapeDataString(text);
        var to = new StringBuilder();
        foreach (var b in letters.GetBytes(text)) if (b < 128 && (char.IsAsciiLetterOrDigit((char)b) || b is (byte)'-' or (byte)'_' or (byte)'.' or (byte)'~')) to.Append((char)b); else to.Append(CultureInfo.InvariantCulture, $"%{b:X2}");
        return to.ToString();
    }

    public static string InForm(string text, Encoding letters) => InAddress(text, letters).Replace("%20", "+");
    public static string Form(IEnumerable<KeyValuePair<string, string>> fields, Encoding letters) => string.Join('&', fields.Select(f => $"{InForm(f.Key, letters)}={InForm(f.Value, letters)}"));
    public static string Decoded(string text, Encoding letters)
    {
        var to = new List<byte>(text.Length);
        for (var i = 0; i < text.Length; i++)
            if (text[i] == '%' && i + 2 < text.Length && byte.TryParse(text.AsSpan(i + 1, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var b)) { to.Add(b); i += 2; }
            else if (text[i] == '+') to.Add((byte)' ');
            else { var many = char.IsHighSurrogate(text[i]) && i + 1 < text.Length ? 2 : 1; to.AddRange(letters.GetBytes(text.Substring(i, many))); i += many - 1; }
        return letters.GetString([.. to]);
    }
}
