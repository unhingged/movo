using System.Globalization;
using System.Text;
using Movo.Contracts;

namespace Movo;

/// <summary>How a phone, a tablet or a TV is called in the list of devices.</summary>
public static class Devices
{
    static string Kind(ScreenKind kind) => kind switch
    {
        ScreenKind.Iphone => "iPhone", ScreenKind.Ipad => "iPad", ScreenKind.Android => "Android", ScreenKind.AppleTv => "Apple TV", ScreenKind.AndroidTv => "Android TV", _ => "Browser",
    };

    /// <summary>A stranger may have written it, and somebody reads it before they say yes. So it is short, on one line, and nothing in it turns the text around.</summary>
    public static string Name(ScreenKind kind, string said)
    {
        var clean = string.Concat((said.Length > 200 ? said[..200] : said).EnumerateRunes().Where(r => Rune.GetUnicodeCategory(r) is not (UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.Surrogate
            or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator or UnicodeCategory.PrivateUse)).Take(40)).Trim();
        return clean is "" ? Kind(kind) : clean;
    }

    /// <summary>"Living room, Apple TV". What says already what it is stays as it is: "Nora's iPhone".</summary>
    public static string Full(ScreenKind kind, string said) => Name(kind, said) is var name && name.Contains(Kind(kind), StringComparison.OrdinalIgnoreCase) ? name : $"{name}, {Kind(kind)}";
}
