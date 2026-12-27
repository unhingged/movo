namespace Movo.Downloads;

public static class Address
{
    /// <summary>Whatever somebody typed, as the address of a program at home. A page of the program at the end of it goes away.</summary>
    public static Uri Base(string address, string example)
    {
        var text = (address ?? "").Trim();
        if (!text.Contains("://")) text = $"http://{text}";
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || uri.UserInfo.Length > 0 || uri.Host.Length == 0)
            throw new Problem("address", $"This isn't an address. It looks like {example}.", "address");
        return new($"{uri.GetLeftPart(UriPartial.Path).TrimEnd('/')}/");
    }
}

/// <summary>Folder names on somebody else's computer, which can be Windows while movo runs on Linux.</summary>
public static class Theirs
{
    static bool Windows(string path) => path.Contains('\\') || path is [_, ':', ..];
    public static string Join(string folder, string inside) => Windows(folder) ? $"{folder.TrimEnd('\\', '/')}\\{inside.Replace('/', '\\')}" : $"{folder.TrimEnd('/')}/{inside}";
    public static string Name(string folder) => folder.TrimEnd('/', '\\').Split('/', '\\')[^1];

    /// <summary>What is left of a path below a folder, with / between, or null when it isn't in there. "" is the folder itself.</summary>
    public static string? Below(string path, string folder)
    {
        static string Even(string p) => Windows(p) ? p.Replace('\\', '/').TrimEnd('/') : p.TrimEnd('/');
        var (a, b) = (Even(path), Even(folder));
        var way = Windows(path) ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        return a.Equals(b, way) ? "" : a.StartsWith($"{b}/", way) ? a[(b.Length + 1)..] : null;
    }
}
