using System.Globalization;

namespace Movo.Fakes;

/// <summary>
/// The long tail of the made-up list, so that it is as long as a real one. The lines come from the prototype, and each becomes a file like those of the public list.
/// Asks: which fields it has. Others: how many more addresses. Not: why movo can't use it, or that only its name is known ("name"), and that it runs Gazelle ("gazelle").
/// </summary>
public sealed record MoreSite(MadeUpSite Site, string? Asks, int Others, string? Not)
{
    public static IReadOnlyList<MoreSite> Read(string path) => [.. System.IO.File.ReadAllLines(path).Where(l => l.Contains('|')).Select(l =>
    {
        var extra = (l.Split('|').ElementAtOrDefault(8) ?? "").Split(',').Select(e => e.Split(':')).Where(e => e[0].Length > 0).ToDictionary(e => e[0], e => e.ElementAtOrDefault(1));
        return new MoreSite(MadeUpList.Site(l), extra.GetValueOrDefault("ask"), int.Parse(extra.GetValueOrDefault("alt") ?? "0"), extra.GetValueOrDefault("not"));
    })];

    static readonly Dictionary<string, string> Codes = CultureInfo.GetCultures(CultureTypes.NeutralCultures).GroupBy(c => c.EnglishName).ToDictionary(g => g.Key, g => g.First().Name);

    const string Sort = """
          - name: sort
            type: select
            label: Sort requested from site
            default: created
            options:
              created: created
              seeders: seeders
              size: size
          - name: type
            type: select
            label: Order requested from site
            default: desc
            options:
              desc: desc
              asc: asc
          - name: freeleech
            type: checkbox
            label: Search freeleech only
            default: false

        """;

    static string Secret(string name, string label) => $"  - name: {name}\n    type: text\n    label: {label}\n";

    public string File
    {
        get
        {
            var (s, host) = (Site, new Uri(Site.Address).Host);
            var program = MadeUpList.Program(s.Program);
            var l = new System.Text.StringBuilder($"---\nid: {s.Id}\nname: \"{s.Name}\"\ndescription: \"{s.Name} is a Torrent Tracker for {s.About ?? "MOVIES / TV"}\"\nlanguage: {Codes[s.Language]}\ntype: {s.Joining switch { "open to everyone" => "public", "free account" => "semi-private", _ => "private" }}\nencoding: UTF-8\nlinks:\n");
            l.Append($"  - {(Not == "http" ? "http" : "https")}://{host}/\n");
            foreach (var end in new[] { "com", "net", "org" }.Take(Others)) l.Append($"  - https://{host}.{end}/\n");
            l.Append("caps:\n  categorymappings:\n");
            if (s.Movies) l.Append("    - {id: movies, cat: Movies/HD, desc: Movies}\n");
            if (s.Series) l.Append("    - {id: series, cat: TV/HD, desc: Series}\n");
            l.Append("  modes: {search: [q], movie-search: [q], tv-search: [q, season, ep]}\nsettings:\n");
            if (s.Way == "key") l.Append(Secret("apikey", "API key"));
            if (s.Way == "login") l.Append(Secret("username", "Username")).Append("  - name: password\n    type: password\n    label: Password\n");
            if (s.Way == "cookie") l.Append(Secret("cookie", "Cookie"));
            if (s.Code) l.Append(Secret("2facode", "2FA code"));
            if (Asks is "pin" or "all") l.Append(Secret("pin", "Pin"));
            if (Asks == "all") l.Append($"  - name: info_pin\n    type: info\n    label: About your PIN\n    default: \"You find your PIN on your <a href=\\\"https://{host}/profile\\\">profile page</a>, below your name.\"\n");
            if (Asks == "passkey") l.Append(Secret("passkey", "Passkey")).Append($"  - name: info_passkey\n    type: info\n    label: About your passkey\n    default: \"Find the Passkey from your <a href=\\\"https://{host}/profile\\\">account control panel</a>.\"\n");
            if (Asks is not null) l.Append(Sort);
            if (Asks == "all") l.Append($$"""
                  - name: uploader
                    type: text
                    label: Filter by Uploader
                  - name: info_activity
                    type: info
                    label: Account Inactivity
                    default: "Accounts that nobody signs in to for <b>90 days</b> are closed.<br>Parked ones are kept for a year."
                  - name: info_tpp
                    type: info
                    label: Results Per Page
                    default: "For best results, set <b>Torrents per page</b> to <b>100</b> on your <a href=\"https://{{host}}/profile\">profile page</a>."

                """);
            if (s.Checks) l.Append("  - name: info_flaresolverr\n    type: info_flaresolverr\n");
            if (l[^2] == ':') l.Append("  []\n");
            if (s.Way == "login")
            {
                l.Append($"login:\n  path: {program.SignIn}\n  method: form\n  form: form#enter\n  inputs:\n    username: \"{{{{ .Config.username }}}}\"\n    password: \"{{{{ .Config.password }}}}\"\n");
                if (s.Code) l.Append("    code: \"{{ .Config.2facode }}\"\n");
                if (Asks is "pin" or "all") l.Append("    pin: \"{{ .Config.pin }}\"\n");
                l.Append("  error:\n    - selector: p.wrong\n  test:\n    path: /\n    selector: a.leave\n");
            }

            if (s.Way == "cookie") l.Append("login:\n  method: cookie\n  inputs:\n    cookie: \"{{ .Config.cookie }}\"\n  test:\n    path: /\n    selector: a.leave\n");
            l.Append("search:\n  paths:\n    - path: find\n  inputs:\n    q: \"{{ .Keywords }}\"\n    kind: \"{{ join .Categories \\\",\\\" }}\"\n".Replace("\\\"", "'").Replace("','", "\\\",\\\""));
            if (s.Way == "key") l.Append("    key: \"{{ .Config.apikey }}\"\n");
            if (Asks == "passkey") l.Append("    passkey: \"{{ .Config.passkey }}\"\n");
            if (Asks is not null) l.Append("    sort: \"{{ .Config.sort }}\"\n    order: \"{{ .Config.type }}\"\n    free: \"{{ if .Config.freeleech }}1{{ else }}{{ end }}\"\n");
            if (Asks == "passkey") l.Append("  error:\n    - selector: p.wrong\n");
            l.Append("  rows:\n    selector: table.list > tbody > tr\n  fields:\n    title:\n      selector: td.name a\n    details:\n      selector: td.name a\n      attribute: href\n    download:\n      selector: td.dl a\n      attribute: href\n    size:\n      selector: td.size\n    seeders:\n      selector: td.up\n    date:\n      selector: td.when\n      filters:\n        - name: timeago\n");
            if (s.Rule is { } r) l.Append($"    minimumratio:\n      text: {r.Ratio}\n    minimumseedtime:\n      text: {r.Days * 86400}\n");
            if (Not == "file") l.Append("    leechers:\n      selector: td.up\n      filters:\n        - name: foretell\n");
            return l.ToString();
        }
    }
}
