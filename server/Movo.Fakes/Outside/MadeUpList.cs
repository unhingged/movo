using System.Text.Json;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>A site of the made-up list. Program is what it runs on. Rule: the ratio and the days it asks for.</summary>
public sealed record MadeUpSite(string Id, string Name, bool Usenet, bool Torznab, string Way, string Joining, string Language, bool Movies, bool Series, string? About, bool Checks, bool Code, bool Moves, string? Lasts, (int Ratio, int Days)? Rule)
{
    public string Program => Way switch { "none" => "plain", "key" => "counter", "login" => MadeUpList.Hash(Id) % 7 == 0 ? "own" : MadeUpList.Hash(Id) % 2 == 1 ? "shelf" : "yard", _ => MadeUpList.Hash(Id) % 3 > 0 ? "yard" : "forum" };
    public string Address => Id switch { "harbor" => "https://api.nzbharbor.example", "northlight" => "https://northlight.example/torznab", _ => $"https://{(Usenet ? "api." : "")}{Id}.example" };
    public bool Standard => Usenet || Torznab;
}

/// <summary>Where a program has its pages, and how its results look in a site file.</summary>
public sealed record MadeUpProgram(string? SignIn, string? Code, string Search);

/// <summary>A made-up public list with the sites of the prototype, in movo's own format. No site in it exists.</summary>
public static class MadeUpList
{
    // id | name | t(orrents) or u(senet) | way in | who may join | language | m(ovies) s(eries) | what else | extras
    const string Raw = """
        openframe|Open Frame|t|none|open|English|m|Documentaries and short films
        commons|Commons Reel|t|none|open|English|m|Films whose copyright has ended
        marmalade|Marmalade Index|t|none|open|English|ms||check
        pixelorchard|Pixel Orchard|t|none|open|Japanese|s|Animation with English subtitles
        modra|Modrá Kamera|t|none|open|Czech|ms
        sombra|Sombra Abierta|t|none|open|Spanish|ms||check
        telhado|Telhado Vermelho|t|none|open|Portuguese|ms
        harbor|NZB Harbor|u|key|free|English|ms
        lantern|Usenet Lantern|u|key|free|English|ms|Older titles
        papercomet|Paper Comet|u|key|members|English|ms
        granite|Granite Post|u|key|free|English|ms
        nineherons|Nine Herons|u|key|members|English|s|New episodes within minutes
        quietcargo|Quiet Cargo|u|key|free|English|ms
        tinparcel|Tin Parcel|u|key|members|German|ms
        mossrelay|Moss and Relay|u|key|members|English|m|4K and disc copies
        northlight|Northlight|t|key|members|English|ms|Movies and series, new episodes first|torznab
        signalorchard|Signal Orchard|t|key|free|English|ms||torznab
        cedar|Cedar Exchange|t|key|members|English|ms||torznab
        reelhouse|Reelhouse|t|key|members|English|m|Large and well sorted
        brass|Brass Projector|t|key|members|English|m|Films from before 1970
        sprocket|Slate and Sprocket|t|key|members|English|ms
        halvmane|Halvmåne|t|key|members|Swedish|ms
        polana|Zielona Polana|t|key|members|Polish|ms
        ciel|Ciel de Papier|t|key|members|French|ms
        kinotar|Kinotár|t|login|members|Hungarian|ms||code,alt,rule:1/2
        lowtide|Low Tide|t|login|members|English|ms||alt
        velvet|Velvet Pigeon|t|login|free|English|m|Films nobody remembers
        copperkite|Copper Kite|t|login|members|English|s||code
        foghorn|Foghorn Nine|t|login|members|English|ms
        hollowoak|Hollow Oak|t|login|members|English|ms||alt
        winterarcade|Winter Arcade|t|login|members|English|ms
        marzipan|Marzipan Mond|t|login|members|German|ms
        nachtzug|Nachtzug Sieben|t|login|members|German|ms||code
        petitphare|Petit Phare|t|login|members|French|ms
        lumaca|Lumaca Blu|t|login|members|Italian|ms
        tramonto|Tramonto Lento|t|login|members|Italian|m
        girasol|Girasol Nocturno|t|login|members|Spanish|ms
        molino|Molino de Nieve|t|login|members|Spanish|ms||check
        barka|Barka Nocna|t|login|members|Polish|ms
        lampion|Kék Lampion|t|login|members|Hungarian|ms||alt
        sarkany|Papírsárkány|t|login|members|Hungarian|s|Children's series
        fyrtarn|Blå Fyrtårn|t|login|members|Danish|ms
        ijsbeer|IJsbeer Express|t|login|members|Dutch|ms||code
        turuncu|Turuncu Vapur|t|login|members|Turkish|ms
        kiiro|Kiiro Densha|t|login|members|Japanese|s|Animation
        matinee|Velour Matinee|t|cookie|members|English|m|Films from every decade|lasts:30 days
        patient|Patient Reel|t|cookie|members|English|m|World cinema|lasts:60 days
        thimble|Rust and Thimble|t|cookie|members|English|ms
        lanternfish|Lanternfish Bay|t|cookie|members|English|ms||check
        teacup|Teacup Society|t|cookie|members|English|s|British series
        glasshouse|Glasshouse Row|t|cookie|members|English|ms||alt
        tidewheel|Tidewheel|t|cookie|members|English|ms
        cometa|Cometa Verde|t|cookie|members|Spanish|ms||check
        tramvai|Zimny Tramvai|t|cookie|members|Russian|ms
        nuage|Nuage Orange|t|cookie|members|French|ms
        kastanien|Kastanien Kanal|t|cookie|members|German|ms
        szek|Vörös Szék|t|cookie|members|Hungarian|m
        sardinha|Sardinha Azul|t|cookie|members|Portuguese|ms||check
        paperwhale|Paper Whale|t|cookie|members|English|s|Children's series
        """;

    static readonly (int, int)[] Rules = [(1, 3), (1, 7), (1, 5), (1, 10)];

    static readonly Dictionary<string, MadeUpProgram> Programs = new()
    {
        ["plain"] = new(null, null, "search/{words}/{kind}\n  movies: movies\n  series: series"),
        ["counter"] = new(null, null, "api/search?q={words}&kind={kind}&key={key}\n  movies: movie\n  series: series"),
        ["shelf"] = new("/login", "/login/code", "torrents?name={words}&type={kind}\n  movies: movie\n  series: series"),
        ["yard"] = new("/takelogin.php", "/takecode.php", "browse.php?search={words}&cat={kind}\n  movies: movies\n  series: tv"),
        ["forum"] = new("/login.php", "/login.php?step=code", "tracker.php?nm={words}"),
        ["own"] = new("/account/enter", "/account/enter/code", "films/find?title={words}"),
    };

    public static IReadOnlyList<MadeUpSite> All { get; } = [.. Raw.Split('\n').Select(Site)];
    static readonly Dictionary<string, MadeUpSite> ByHost = All.ToDictionary(s => new Uri(s.Address).Host);

    public static uint Hash(string s) => s.Aggregate(7u, (n, c) => unchecked(n * 31 + c));

    /// <summary>The site at this host. The ones for Usenet are at api. and without it.</summary>
    public static MadeUpSite? Of(string host) => ByHost.GetValueOrDefault(host) ?? ByHost.GetValueOrDefault($"api.{host}");
    public static int Place(string host) => Of(host) is { } s ? All.ToList().IndexOf(s) : int.MaxValue;
    public static MadeUpProgram Program(string name) => Programs[name];

    internal static MadeUpSite Site(string line)
    {
        var p = line.Split('|');
        var extra = (p.ElementAtOrDefault(8) ?? "").Split(',');
        string? Said(string key) => extra.FirstOrDefault(e => e.StartsWith($"{key}:", StringComparison.Ordinal))?[(key.Length + 1)..];
        var rule = Said("rule") is { } r ? (int.Parse(r.Split('/')[0]), int.Parse(r.Split('/')[1])) : p[4] == "members" && p[2] == "t" ? Rules[Hash(p[0]) % 4] : ((int, int)?)null;
        return new(p[0], p[1], p[2] == "u", extra.Contains("torznab"), p[3], p[4] switch { "open" => "open to everyone", "free" => "free account", _ => "members only" }, p[5], p[6].Contains('m'), p[6].Contains('s'), p.ElementAtOrDefault(7) is { Length: > 0 } say ? say : null, extra.Contains("check"), extra.Contains("code"), extra.Contains("alt"), Said("lasts"), rule);
    }

    static string Results(bool changed) => changed
        ? "each-result: div.cards article\n  name: h3 a\n  link: a.take\n  size: span.big\n  sharing: span.with\n  added: time\n"
        : "each-result: table.list tbody tr\n  name: td.name a\n  link: td.dl a\n  size: td.size\n  sharing: td.up\n  added: td.when\nnothing-found: p.none\n";

    static string File(MadeUpSite s, string? moved)
    {
        var address = moved ?? s.Address;
        List<string> l = [$"site: {s.Name}", $"address: {address}"];
        if (!s.Standard) l.Insert(0, $"program: {s.Program}");
        if (s.Moves) l.Add($"other-addresses: {(moved is null ? $"https://{s.Id}.example.com" : s.Address)}");
        if (s.About is not null) l.Add($"about: {s.About}");
        l.AddRange([$"kind: {(s.Usenet ? "usenet" : "torrents")}", $"has: {(s.Movies && s.Series ? "movies, series" : s.Movies ? "movies" : "series")}", $"language: {s.Language}", $"joining: {s.Joining}", $"lets-in: {(s.Way switch { "none" => "nothing", "login" => "name and password", _ => s.Way })}"]);
        if (s.Standard) l.AddRange([$"speaks: {(s.Usenet ? "newznab" : "torznab")}", $"searches-a-day: {(s.Usenet ? 1000 : 300)}"]);
        if (s.Way == "login")
        {
            var p = Programs[s.Program];
            l.AddRange([$"sign-in: {p.SignIn![1..]}", "  form: form#enter", "  name: username", "  password: password", "  signed-in: a.leave"]);
            if (s.Code) l.AddRange(["  code: code", $"  code-page: {p.Code![1..]}"]);
        }

        if (s.Rule is { } r) l.Add($"keep-sharing: ratio {r.Ratio} or {r.Days} days");
        if (s.Lasts is not null) l.Add($"lasts: {s.Lasts}");
        if (s.Checks) l.Add("browser-check: yes");
        return string.Join('\n', l) + "\n";
    }

    /// <summary>The whole list as it would be fetched. changed: the programs that have a new look, so the list has a repair for them. moved: where a site is now.</summary>
    public static string Json(DateTimeOffset now, Func<string, bool> changed, Func<string, string?> moved, IEnumerable<MoreSite>? more = null) => JsonSerializer.Serialize(new
    {
        version = now.ToString("yyyy.M.d"),
        write = $"https://{FakeSites.ListHost}/write",
        report = $"https://{FakeSites.ListHost}/report?site={{site}}",
        offer = $"https://{FakeSites.ListHost}/offer",
        names = (more ?? []).Where(m => m.Not is "name" or "gazelle").Select(m => m.Not == "name" ? m.Site.Name : $"{m.Site.Name}: Gazelle"),
        // The made-up list stands in for the public one, so it names the same makers
        from = new { name = "Prowlarr", address = "https://github.com/Prowlarr/Indexers" },
        programs = Programs.ToDictionary(p => p.Key, p => $"search: {p.Value.Search}\n{Results(changed(p.Key))}wait: 0 seconds\n"),
        sites = All.Select(s => new { s.Id, file = File(s, moved(s.Id)), repaired = !s.Standard && changed(s.Program) ? now.AddMinutes(-40) : (DateTimeOffset?)null }).Concat((more ?? []).Where(m => m.Not is not ("name" or "gazelle")).Select(m => new { m.Site.Id, file = m.File, repaired = (DateTimeOffset?)null })),
    }, Movo.Json.Options);
}
