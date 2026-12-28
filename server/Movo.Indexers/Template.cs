using System.Text;
using System.Text.RegularExpressions;

namespace Movo.Indexers;

/// <summary>What a template can fill in: a text, a list, or nothing. The names are those of the format, such as ".Keywords" and ".Config.sort".</summary>
public sealed class Values
{
    readonly Dictionary<string, object?> all = new(StringComparer.Ordinal) { [".True"] = "True", [".False"] = null };

    public Values() { }
    public Values(Values from) => Add(from);

    public object? this[string name] { get => all.GetValueOrDefault(name); set => all[name] = value; }
    public string? Text(string name) => Template.Text(this[name]);
    public void Add(Values more) { foreach (var (key, value) in more.all) all[key] = value; }
}

/// <summary>
/// A text with parts in {{ and }}, as the files of the public list write them. It is a small part of Go's templates: and, or, eq, ne, join, re_replace, if with else, and range.
/// It is taken apart once, when the file is read, so a mistake in it shows at once.
/// </summary>
public sealed partial class Template
{
    const int MostText = 200_000, MostLoop = 500, Deepest = 30;

    abstract record Part;
    sealed record Words(string Text) : Part;
    sealed record Put(Value Value) : Part;
    sealed record When(Value Test, IReadOnlyList<Part> Then, IReadOnlyList<Part> Else) : Part;
    sealed record Each(string? Index, string? Item, Value List, IReadOnlyList<Part> Body) : Part;

    abstract record Value;
    sealed record Named(string Name) : Value;
    sealed record Fixed(string Text) : Value;
    sealed record Call(string Name, IReadOnlyList<Value> With) : Value;

    [GeneratedRegex("""\{\{-?\s*(?<in>(?:"(?:\\.|[^"\\])*"|`[^`]*`|(?!-?\}\}).)*?)\s*-?\}\}""", RegexOptions.Singleline)] private static partial Regex Marks();
    [GeneratedRegex("""\G\s*(?:(?<open>\()|(?<close>\))|(?<text>"(?:\\.|[^"\\])*"|`[^`]*`)|(?<name>\.[\w.\-]*|\$\w*)|(?<word>[\w.\-]+))""")] private static partial Regex Pieces();
    [GeneratedRegex(@"^range\s+(?:(?<a>\$\w+)\s*(?:,\s*(?<b>\$\w+)\s*)?:=\s*)?(?<list>.+)$", RegexOptions.Singleline)] private static partial Regex Range();
    [GeneratedRegex("""\\(["\\])""")] private static partial Regex Marked();

    readonly IReadOnlyList<Part> parts;

    /// <summary>As it stands in the file.</summary>
    public string Source { get; }
    /// <summary>Every name it fills in.</summary>
    public IReadOnlySet<string> Uses { get; }

    public Template(string source)
    {
        Source = source;
        var uses = new HashSet<string>();
        List<(string? Words, string? Mark)> all = [];
        var at = 0;
        foreach (Match m in Marks().Matches(source))
        {
            if (m.Index > at) all.Add((source[at..m.Index], null));
            all.Add((null, m.Groups["in"].Value));
            at = m.Index + m.Length;
        }

        if (at < source.Length) all.Add((source[at..], null));
        var next = 0;
        parts = Block(all, ref next, uses, out var end, 0);
        if (end is not null) throw Bad($"\"{end}\" stands there without its if or range");
        Uses = uses;
    }

    static NotSupportedException Bad(string why) => new(why);

    static List<Part> Block(List<(string? Words, string? Mark)> all, ref int next, HashSet<string> uses, out string? end, int deep)
    {
        if (deep > Deepest) throw Bad("it is nested too deeply");
        List<Part> to = [];
        while (next < all.Count)
        {
            var (words, mark) = all[next++];
            if (words is not null) { to.Add(new Words(words)); continue; }
            if (mark is "end" or "else" || mark!.StartsWith("else ", StringComparison.Ordinal)) { end = mark; return to; }
            if (mark.StartsWith("if ", StringComparison.Ordinal)) to.Add(If(mark[3..], all, ref next, uses, deep + 1));
            else if (mark.StartsWith("range ", StringComparison.Ordinal))
            {
                var m = Range().Match(mark);
                var body = Block(all, ref next, uses, out var closed, deep + 1);
                if (closed != "end") throw Bad("range has no end");
                var (a, b) = (m.Groups["a"] is { Success: true } x ? x.Value : null, m.Groups["b"] is { Success: true } y ? y.Value : null);
                to.Add(new Each(b is null ? null : a, b ?? a, Read(m.Groups["list"].Value, uses), body));
            }
            else to.Add(new Put(Read(mark, uses)));
        }

        end = null;
        return to;
    }

    static When If(string test, List<(string?, string?)> all, ref int next, HashSet<string> uses, int deep)
    {
        var (value, then) = (Read(test, uses), Block(all, ref next, uses, out var end, deep));
        if (end is null) throw Bad("if has no end");
        if (end == "end") return new(value, then, []);
        if (end.StartsWith("else if ", StringComparison.Ordinal)) return new(value, then, [If(end[8..], all, ref next, uses, deep + 1)]);
        var other = Block(all, ref next, uses, out end, deep);
        return end == "end" ? new(value, then, other) : throw Bad("if has no end");
    }

    static Value Read(string text, HashSet<string> uses)
    {
        var at = 0;
        var value = Some(text, ref at, uses, 0);
        return at >= text.TrimEnd().Length ? value : throw Bad($"movo can't read \"{text}\"");
    }

    static Value Some(string text, ref int at, HashSet<string> uses, int deep)
    {
        if (deep > Deepest) throw Bad("it is nested too deeply");
        List<Value> with = [];
        string? call = null;
        var closed = false;
        while (at < text.Length && Pieces().Match(text, at) is { Success: true, Length: > 0 } m)
        {
            at += m.Length;
            var said = m.Value.Trim();
            if (m.Groups["close"].Success) { closed = true; break; }
            if (m.Groups["open"].Success) with.Add(Some(text, ref at, uses, deep + 1));
            // \" and \\ are what stands behind the mark. In a pattern \d and the like stay as they are
            else if (m.Groups["text"].Success) with.Add(new Fixed(said[0] == '`' ? said[1..^1] : Marked().Replace(said[1..^1], "$1")));
            else if (m.Groups["name"].Success) { uses.Add(said); with.Add(new Named(said)); }
            else if (call is null && with.Count == 0) call = said;
            else with.Add(new Fixed(said));
        }

        if (deep > 0 != closed) throw Bad($"A bracket in \"{text}\" is missing");
        if (call is null) return with is [var one] ? one : throw Bad($"movo can't read \"{text}\"");
        return (call, with.Count) switch
        {
            ("and" or "or", >= 1) or ("eq" or "ne", >= 2) or ("join", 2) or ("re_replace", 3) or ("not", 1) => new Call(call, with),
            _ => throw Bad($"movo doesn't know \"{call}\""),
        };
    }

    // ---------- Filling in ----------

    /// <summary>safe: what is done to everything that is filled in, but not to what the file itself says. An address needs that.</summary>
    public string Fill(Values values, Func<string, string>? safe = null)
    {
        if (parts is []) return "";
        if (parts is [Words only]) return only.Text;
        var to = new StringBuilder();
        Write(parts, values, safe, to);
        return to.ToString();
    }

    static void Write(IReadOnlyList<Part> parts, Values values, Func<string, string>? safe, StringBuilder to)
    {
        foreach (var part in parts)
        {
            switch (part)
            {
                case Words w: to.Append(w.Text); break;
                case Put { Value: Call { Name: "join", With: [var list, var between] } }: to.AppendJoin(Text(Of(between, values)), All(Of(list, values)).Select(v => safe is null ? v : safe(v))); break;
                case Put p: to.Append(Text(Of(p.Value, values, safe)) is not { } text ? "" : safe is null || p.Value is Call { Name: "re_replace" } ? text : safe(text)); break;
                case When w: Write(Is(Of(w.Test, values)) ? w.Then : w.Else, values, safe, to); break;
                case Each e:
                    var inner = new Values(values);
                    var n = 0;
                    foreach (var item in All(Of(e.List, values)).Take(MostLoop))
                    {
                        inner["."] = item;
                        if (e.Item is not null) inner[e.Item] = item;
                        if (e.Index is not null) inner[e.Index] = $"{n}";
                        n++;
                        Write(e.Body, inner, safe, to);
                    }

                    break;
            }

            if (to.Length > MostText) throw new SiteTrouble(Contracts.TroubleKind.Page, "What movo should send there is far too long");
        }
    }

    static object? Of(Value value, Values values, Func<string, string>? safe = null)
    {
        if (value is Fixed f) return f.Text;
        if (value is Named n) return values[n.Name];
        var (name, with) = value is Call c ? (c.Name, c.With) : throw new InvalidOperationException();
        switch (name)
        {
            // A text in quotes says nothing here, because it is always there
            case "and" or "or":
                object? last = null;
                foreach (var one in with.Where(w => w is not Fixed)) { last = Of(one, values); if (Is(last) == (name == "or")) return last; }
                return last;
            case "not": return Is(Of(with[0], values)) ? null : "True";
            case "eq" or "ne": return ((Text(Of(with[0], values)) ?? "") == (Text(Of(with[1], values)) ?? "")) == (name == "eq") ? "True" : null;
            case "join": return string.Join(Text(Of(with[1], values)), All(Of(with[0], values)));
            default: return Replaced(Text(Of(with[0], values)) ?? "", Text(Of(with[1], values)) ?? "", Text(Of(with[2], values)) ?? "", safe);
        }
    }

    /// <summary>What the file puts in the place of a match goes into an address as it is, such as a plus between two words.</summary>
    static string Replaced(string text, string pattern, string by, Func<string, string>? safe)
    {
        var find = Patterns.Of(pattern);
        if (safe is null) return find.Replace(text, by);
        var (to, at) = (new StringBuilder(), 0);
        foreach (Match m in find.Matches(text))
        {
            to.Append(safe(text[at..m.Index])).Append(by.Contains('$') ? safe(m.Result(by)) : by);
            at = m.Index + m.Length;
        }

        return to.Append(safe(text[at..])).ToString();
    }

    static IReadOnlyList<string> All(object? value) => value switch { IReadOnlyList<string> list => list, string { Length: > 0 } one => [one], _ => [] };
    static bool Is(object? value) => value switch { IReadOnlyList<string> list => list.Count > 0, string s => !string.IsNullOrWhiteSpace(s), _ => false };
    public static string? Text(object? value) => value switch { string s => s, IReadOnlyList<string> list => string.Join(",", list), _ => null };
}

/// <summary>Patterns that strangers wrote. Each has little time, so that one that never ends takes out only its own site.</summary>
public static class Patterns
{
    static readonly TimeSpan Time = TimeSpan.FromMilliseconds(300);
    static readonly System.Collections.Concurrent.ConcurrentDictionary<string, Regex> all = new();

    public static Regex Of(string pattern)
    {
        if (all.TryGetValue(pattern, out var known)) return known;
        if (pattern.Length > 5000) throw new SiteTrouble(Contracts.TroubleKind.Page, "A pattern for this site is far too long");
        if (all.Count > 5000) all.Clear();
        try { return all[pattern] = new(pattern, RegexOptions.CultureInvariant, Time); }
        catch (ArgumentException) { throw new SiteTrouble(Contracts.TroubleKind.Page, "A pattern for this site has a mistake in it"); }
    }
}
