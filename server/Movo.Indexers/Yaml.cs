using Movo.Contracts;
using YamlDotNet.Core;
using YamlDotNet.Core.Events;

namespace Movo.Indexers;

/// <summary>
/// One place in a YAML file: a text, a list, or names with something under each. These files come from strangers, so there is a limit to everything, and what a
/// small file can grow without end with, a reference to another place in it, isn't read at all.
/// </summary>
public sealed class Yaml
{
    const int MostText = 300_000, MostPlaces = 20_000, Deepest = 16;

    static readonly Yaml Nothing = new();

    readonly Dictionary<string, Yaml> under = new(StringComparer.Ordinal);
    readonly List<string> order = [];

    /// <summary>What stands there, as it is written: 1.0 stays 1.0, and yes stays yes. Null for a list, for names, and where there is nothing.</summary>
    public string? Text { get; private init; }
    public IReadOnlyList<Yaml> List { get; private init; } = [];
    public IEnumerable<KeyValuePair<string, Yaml>> Under => order.Select(k => KeyValuePair.Create(k, under[k]));

    /// <summary>Whether the file has this place at all, even with nothing in it.</summary>
    public bool Is { get; private init; }
    public Yaml this[string name] => under.GetValueOrDefault(name) ?? Nothing;

    /// <summary>One text or a list of them.</summary>
    public IReadOnlyList<string> Texts => Text is { } one ? [one] : [.. List.Select(l => l.Text ?? "")];
    public bool Yes => Text is "true" or "True" or "yes";
    public double? Number => Rss.Decimal(Text);

    public static Yaml Read(string text)
    {
        if (text.Length > MostText) throw Bad("It is too long.");
        try
        {
            var from = new Parser(new StringReader(text));
            var places = 0;
            from.MoveNext();
            if (from.Current is StreamStart) from.MoveNext();
            if (from.Current is DocumentStart) from.MoveNext();
            return from.Current is null or StreamEnd ? Nothing : One(from, 0, ref places);
        }
        catch (YamlException e) { throw Bad($"Line {e.Start.Line}: {e.Message}"); }
    }

    static Problem Bad(string text) => new("site-file", text, "file");

    static Yaml One(Parser from, int deep, ref int places)
    {
        if (++places > MostPlaces) throw Bad("It has too much in it.");
        if (deep > Deepest) throw Bad("It is nested too deeply.");
        var here = from.Current;
        from.MoveNext();
        switch (here)
        {
            case Scalar s: return new() { Is = true, Text = s.Style is ScalarStyle.Plain && s.Value is "" or "~" or "null" ? null : s.Value };
            case SequenceStart:
                List<Yaml> all = [];
                while (from.Current is not SequenceEnd) all.Add(One(from, deep + 1, ref places));
                from.MoveNext();
                return new() { Is = true, List = all };
            case MappingStart:
                var map = new Yaml { Is = true };
                while (from.Current is not MappingEnd)
                {
                    if (from.Current is not Scalar { Value: var name } at) throw Bad("A name in it isn't a text.");
                    from.MoveNext();
                    if (!map.under.TryAdd(name, One(from, deep + 1, ref places))) throw Bad($"Line {at.Start.Line}: {name} is there twice.");
                    map.order.Add(name);
                }

                from.MoveNext();
                return map;
            case AnchorAlias: throw Bad("It refers to another place in itself, which movo doesn't read.");
            default: throw Bad("It ends in the middle.");
        }
    }
}
