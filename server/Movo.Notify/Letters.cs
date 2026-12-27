using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>A finished email. Where a poster goes the design has a mark, because the pictures are only looked up when it is sent.</summary>
public sealed record Mail(string Subject, string Html, string Text, IReadOnlyList<Film>? Films = null, bool Row = false);

/// <summary>A title in a letter. Jellyfin is the address that plays it there.</summary>
public sealed record Film(string Id, string Name, bool Series = false, int? Year = null, string About = "", string? Jellyfin = null);

public sealed record Picture(string Id, string Name, byte[] Bytes)
{
    public string Kind => Name.EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? "image/png" : "image/jpeg";
}

/// <summary>What letters say and show about titles. A letter goes out also when the catalogue doesn't answer, only plainer.</summary>
public sealed class Films(IServiceScopeFactory scopes)
{
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(4);

    public async Task<Film?> Of(string id, CancellationToken cancel)
    {
        await using var scope = scopes.CreateAsyncScope();
        async Task<T?> Ask<T>(Func<CancellationToken, Task<T>> what)
        {
            using var soon = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            soon.CancelAfter(Patience);
            try { return await what(soon.Token); }
            catch (Exception) when (!cancel.IsCancellationRequested) { return default; }
        }

        if (scope.ServiceProvider.GetService<ICatalogue>() is not { } all || await Ask(c => all.Title(id, c)) is not { } t) return null;
        return new(id, t.Name, t.Kind is TitleKind.Series, t.Year, t.Overview, scope.ServiceProvider.GetService<IPlayer>() is { } player ? await Ask(c => player.LinkTo(id, c)) : null);
    }

    /// <summary>Titles of this library, for the row in an invite. A few more than the row holds, because some have no poster.</summary>
    public async Task<IReadOnlyList<Film>> Some(CancellationToken cancel)
    {
        await using var scope = scopes.CreateAsyncScope();
        return scope.ServiceProvider.GetService<ILibrary>() is { } library ? [.. (await library.All(cancel)).Take(12).Select(h => new Film(h.TitleId, ""))] : [];
    }

    /// <summary>The pictures of this letter, as far as there are any.</summary>
    public async Task<IReadOnlyList<Picture>> Of(Mail mail, CancellationToken cancel)
    {
        if (mail.Films is not { Count: > 0 } films) return [];
        await using var scope = scopes.CreateAsyncScope();
        if (scope.ServiceProvider.GetService<ICatalogue>() is not { } all) return [];
        var found = new List<Picture>();
        using var soon = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        soon.CancelAfter(TimeSpan.FromSeconds(8));
        foreach (var film in films)
        {
            if (found.Count == Letters.InRow) break;
            try
            {
                if (await all.Poster(film.Id, soon.Token) is { } file && new FileInfo(file).Length < 2_000_000) found.Add(new(film.Id, Path.GetFileName(file), await File.ReadAllBytesAsync(file, soon.Token)));
            }
            catch (Exception) when (!cancel.IsCancellationRequested) { }
        }

        return found;
    }
}

/// <summary>Every email movo sends: one subject, one button, and why it came. The plain text says the same as the designed one.</summary>
public sealed class Letters(string owner, string? address)
{
    public const int InRow = 5;
    const string PosterMark = "<!--poster-->";

    sealed record Page(string Subject, string Head, IReadOnlyList<string> Body, string Button, string? Link, string? Fine, string Why, bool Needs = false, string? Code = null, IReadOnlyList<Film>? Films = null, bool Row = false);

    const string Choose = "You can choose what reaches you in movo, under your name.";
    const string ForYou = $"You asked for it. {Choose}", ForWho = $"You help run movo. {Choose}", Waits = $"You help run movo, and it can't go on without you. {Choose}";

    public static async Task<Letters> For(Db db, CancellationToken cancel) =>
        new(await db.People.AsNoTracking().Where(p => p.Role == Role.Owner).Select(p => p.Name).FirstOrDefaultAsync(cancel) ?? "home", (await new Settings(db).Get<ServerInfo>(cancel)).Address);

    /// <summary>The second line of a message on a phone.</summary>
    public static string Opened(string? device) => $"Your account was opened {(device is null ? "in a browser movo hasn't seen before" : device.Contains(" on ") ? $"in {device}" : $"on {device}")}";

    public static string Under(NewsKind kind) => kind switch
    {
        NewsKind.Asked => "Approve or decline it in movo",
        NewsKind.Approved => "movo is looking for a good copy",
        NewsKind.Ready => "It's in the library, so you can watch it right away",
        NewsKind.Question or NewsKind.Answer => "Open the request to answer",
        NewsKind.Joined => "They have an account of their own now",
        NewsKind.SignIn => "If that was you, there is nothing to do",
        _ => "Open movo to see more",
    };

    /// <summary>Link is a path in movo, or a whole address somewhere else. More is what the part that tells it adds.</summary>
    public Mail News(NewsKind kind, string text, string link, Film? film = null, string? more = null, DateTimeOffset? at = null)
    {
        const string Ready = " is ready to watch";
        more = more is null ? null : Clean(more, 600);
        var play = kind is NewsKind.Ready ? film?.Jellyfin : null;
        var whole = play ?? (kind is NewsKind.SignIn ? Home("/forgot") : Home(link));
        var fine = whole is null ? "Open movo as you always do." : Far(whole, play is null ? "movo" : "Jellyfin");
        Page Of(string head, IReadOnlyList<string> body, string button, string why, bool needs = false) => new(text, head, body, button, whole, fine, why, needs, Films: film is null ? null : [film]);
        return Draw(kind switch
        {
            NewsKind.Ready => Of(text.EndsWith(Ready, StringComparison.Ordinal) ? text[..^" to watch".Length] : text, [$"{Dot(more)}It's in the library, so you can watch it right away."], play is null ? "Open in movo" : "Watch in Jellyfin", ForYou),
            NewsKind.Approved => Of(text, [$"{Dot(more)}movo is looking for a good copy. You hear again when it's ready."], "See how far it is", ForYou),
            NewsKind.Declined => Of(text, [more ?? $"No reason was given. {owner} can tell you more."], "See the request", ForYou),
            NewsKind.Asked => Of(text, [film is null ? more ?? "Open the request to see it." : $"{Dot(more)}{(film.Series ? "A series" : "A movie")}{(film.Year is { } y ? $" from {y}" : "")}. {Clean(film.About, 400)}".Trim()], "Approve or decline", ForWho),
            NewsKind.Stuck => Of(text, [more ?? "Open the request to see what happened."], "See what to do", Waits, true),
            NewsKind.Check => Of(text, [more ?? "movo wants to be sure before it goes into the library.", "The file waits until you answer. Nothing is lost."], "Check it", Waits, true),
            NewsKind.Question => Of(text, [more ?? "Open the request to answer."], "Answer", $"It is about something you asked for. {Choose}"),
            NewsKind.Answer => Of(text, [more ?? "Open the request to go on."], "See the answer", ForWho),
            NewsKind.Problem => Of(text, [more ?? "Open it to see what happened and what you can do."], "See what to do", ForWho, true),
            NewsKind.Joined => Of(text, [more ?? "They have an account of their own now."], "See the household", ForWho),
            NewsKind.SignIn => Of("New sign-in", [$"{Opened(more)}{(at is { } t ? $", on {When(t)}" : "")}.", "If that was you, there is nothing to do."], "This wasn't me", $"movo tells you about new devices. {Choose}") with { Subject = "New sign-in to movo" },
            _ => Of(text, [more ?? "Open movo to see more."], "Open movo", ForWho),
        });
    }

    string? Home(string link) => link.StartsWith('/') ? address is null ? null : address + link : link;

    static string Dot(string? more) => more is null ? "" : $"{more.TrimEnd('.')}. ";

    static string When(DateTimeOffset at) => at.ToString("dddd d MMMM 'at' HH:mm", CultureInfo.InvariantCulture);

    public Mail Letter(Letter letter, TimeProvider clock, IReadOnlyList<Film>? row = null)
    {
        var (link, now) = (letter.Link, clock.GetLocalNow());
        var from = Clean(letter.From ?? owner, 60);
        return Draw(letter.Kind switch
        {
            LetterKind.Invite => new($"{from} invites you to movo", $"{from} invites you to movo", ["Find a movie or a series, ask for it, and hear when it's ready to watch."], "Create your account", link, $"The link {Works(letter, now)} {Far(link)}", $"{from} typed this address to invite you. Nothing else comes here unless you join.", Films: row, Row: true),
            LetterKind.NewPassword => new("Choose a new password for movo", "Choose a new password", [letter.Code is null ? "Use the button to choose one." : "Type this code where you asked for it, or use the button."], "Choose a new password", link, $"{(letter.Code is null ? "It" : "Both")} {Works(letter, now, letter.Code is not null)} {Far(link)}", "Somebody asked for a new password for your account. If it wasn't you, do nothing. Your password stays as it is.", Code: letter.Code),
            _ => new("Your movo password was changed", "Your password was changed", [$"This happened on {When(now)}. All your other devices were signed out."], "This wasn't me", link, Far(link), "movo always tells you when your password changes."),
        });
    }

    /// <summary>How often a link works, and how long. After more than two weeks the day says more than their number.</summary>
    static string Works(Letter letter, DateTimeOffset now, bool both = false)
    {
        var often = (both ? "work" : "works") + (letter.Times == 1 ? " once" : letter.Kind is LetterKind.Invite ? $" for {letter.Times} people" : $" {letter.Times} times");
        if (letter.EndsAt is not { } end) return $"{often}.";
        static string Many(double n, string what) => $", for {(int)Math.Max(1, Math.Round(n))} {what}{(Math.Round(n) > 1 ? "s" : "")}.";
        var left = end - now;
        return often + (left.TotalDays > 14.1 ? $", until {end.ToOffset(now.Offset).ToString("d MMMM yyyy", CultureInfo.InvariantCulture)}." : left.TotalHours >= 47.5 ? Many(left.TotalDays, "day") : left.TotalMinutes >= 90 ? Many(left.TotalHours, "hour") : Many(left.TotalMinutes, "minute"));
    }

    public Mail Test() => Draw(new("movo can send email", "It works", ["movo can send email now. People can choose a new password by themselves, and you can invite somebody by email."], "Open movo", address, address is null ? null : Far(address), "You sent this to yourself while setting up email."));

    /// <summary>One of each, for looking at. The people are made up, and so are the titles as long as the library is empty.</summary>
    public static async Task<IReadOnlyList<LetterSample>> Samples(string owner, string? address, Films films, TimeProvider clock, CancellationToken cancel)
    {
        var (home, now) = (address ?? "http://movo.home:6686", clock.GetLocalNow());
        var (letters, some) = (new Letters(owner, home), await films.Some(cancel));
        var known = new List<Film>();
        foreach (var f in some.Take(7)) if (await films.Of(f.Id, cancel) is { } film) known.Add(film);
        var at = 0;
        // Each letter its own title, and series where the words are about seasons
        Film Next(string name, bool series = false, int? year = null, string about = "") => known.Where(k => k.Series == series).Skip(at++ % 5).FirstOrDefault() ?? new("", name, series, year, about);
        LetterSample News(string name, NewsKind kind, Func<Film, string> text, Film film, string? more = null) => Show(kind.ToString(), name, letters.News(kind, text(film), "/requests/example", film, more));
        LetterSample Write(string name, LetterKind kind, string link, TimeSpan? works = null, string? code = null) => Show(kind.ToString(), name, letters.Letter(new(kind, "dora@example.com", "Dóra", home + link, owner, now + works, Code: code), clock, some));
        static LetterSample Show(string id, string name, Mail mail) => new(id, name, mail.Subject, Look(mail), mail.Text);
        return
        [
            Write("A new password", LetterKind.NewPassword, "/new-password/example", TimeSpan.FromMinutes(30), "482913"),
            News("Something needs you", NewsKind.Stuck, f => $"Nothing good enough for {f.Name} yet", Next("Aftersun"), "7 found, none fits. movo looks again every few hours."),
            News("Ready to watch", NewsKind.Ready, f => $"{f.Name} is ready to watch", Next("Parasite")),
            News("Something to check", NewsKind.Check, f => $"Is this right? {f.Name}", Next("Coco"), "movo thinks it belongs with the kids' movies, but isn't sure."),
            Write("An invite", LetterKind.Invite, "/join/example", TimeSpan.FromDays(7)),
            Show("SignIn", "A new sign-in", letters.News(NewsKind.SignIn, "", "/account", null, "iPad", now)),
            Write("Password changed", LetterKind.PasswordChanged, "/forgot"),
            News("Somebody asks", NewsKind.Asked, f => $"Lili asks for {f.Name}", Next("Slow Horses", true, 2022, "Agents who made a mistake end up in the worst office of the secret service."), "Seasons 1 and 2"),
            News("Approved", NewsKind.Approved, f => $"{f.Name} is approved", Next("Blade Runner 2049")),
            News("Declined", NewsKind.Declined, f => $"{f.Name} was declined", Next("Past Lives"), $"{owner} wrote: \"We have it on disc, on the shelf by the TV\""),
        ];
    }

    /// <summary>The same letter on a page of movo, where the pictures come from movo itself.</summary>
    static string Look(Mail mail) => Fill(mail, [.. (mail.Films ?? []).Where(f => f.Id.Length > 0).Take(InRow).Select(f => (f.Id, $"/api/art/{Uri.EscapeDataString(f.Id)}/poster"))]);

    /// <summary>Puts the posters where the marks are. Without its picture a title gets one drawn from its name, and a row that isn't full is left out.</summary>
    public static string Fill(Mail mail, IReadOnlyList<(string Id, string From)> pictures)
    {
        if (mail.Films is not { Count: > 0 } films) return mail.Html;
        static string E(string s) => WebUtility.HtmlEncode(s);
        if (mail.Row)
            return mail.Html.Replace(PosterMark, pictures.Count < InRow ? "" : $"""<tr><td style="padding:0 0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>{string.Join("<td width=\"10\" style=\"width:10px;font-size:0\">&nbsp;</td>", pictures.Take(InRow).Select(p => $"""<td style="font-size:0;line-height:0"><img src="{E(p.From)}" width="96" alt="" style="display:block;width:100%;height:auto;border:0;border-radius:10px"></td>"""))}</tr></table></td></tr>""");

        var film = films[0];
        var hue = film.Id.Aggregate(7, (n, c) => (n * 31 + c) % 360);
        var (light, dark) = (Colour(hue, .34, .42), Colour(hue + 40, .42, .18));
        var one = pictures.FirstOrDefault(p => p.Id == film.Id).From is { } from ? $"""<img src="{E(from)}" width="170" alt="" style="display:block;width:170px;height:auto;margin:0 auto;border:0;border-radius:10px;box-shadow:0 16px 36px rgba(0,0,0,.4)">"""
            : $"""<table role="presentation" align="center" width="170" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;box-shadow:0 16px 36px rgba(0,0,0,.4);border-radius:10px"><tr><td height="255" valign="bottom" bgcolor="{Colour(hue, .34, .3)}" style="height:225px;padding:15px;border-radius:10px;background:linear-gradient(160deg,{light},{Colour(hue + 40, .4, .2)});color:#ffffff;font-size:20px;line-height:24px;font-weight:700;text-align:left;word-break:break-word">{E(film.Name)}</td></tr></table>""";
        return mail.Html.Replace(PosterMark, $"""<tr><td class="art" style="padding:0 24px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="{dark}" style="padding:26px;border-radius:16px;background:linear-gradient(160deg,{light},{dark})">{one}</td></tr></table></td></tr>""");
    }

    /// <summary>Not every mail program knows hsl().</summary>
    static string Colour(double hue, double full, double light)
    {
        int Part(double n) => (n + hue % 360 / 30) % 12 is var k ? (int)Math.Round(255 * (light - full * Math.Min(light, 1 - light) * Math.Max(-1, Math.Min(Math.Min(k - 3, 9 - k), 1)))) : 0;
        return $"#{Part(0):x2}{Part(8):x2}{Part(4):x2}";
    }

    /// <summary>A name or a title comes from somebody else. No line breaks, nothing that turns the text around, and not endless.</summary>
    public static string Clean(string text, int most)
    {
        var plain = new StringBuilder();
        foreach (var c in text.EnumerateRunes()) plain.Append(Rune.GetUnicodeCategory(c) switch
        {
            UnicodeCategory.Control or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator => " ",
            // Emoji are held together by this one
            UnicodeCategory.Format when c.Value != 0x200D => "",
            _ => c.ToString(),
        });
        var line = string.Join(' ', plain.ToString().Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return line.Length <= most ? line : line[..(char.IsHighSurrogate(line[most - 2]) ? most - 2 : most - 1)] + "…";
    }

    /// <summary>From where the button works.</summary>
    string? Far(string link, string what = "movo")
    {
        if (!Uri.TryCreate(link, UriKind.Absolute, out var u)) return null;
        if (u.Host.EndsWith(".ts.net", StringComparison.OrdinalIgnoreCase)) return $"It opens {what} at {owner}'s, on devices that are in the same Tailscale network.";
        return AtHome(u.Host) ? $"It opens {what} at {owner}'s, so it works only at home, on the same Wi-Fi." : null;
    }

    public static bool AtHome(string host)
    {
        if (!IPAddress.TryParse(host.Trim('[', ']'), out var ip)) return !host.Contains('.') || new[] { ".local", ".lan", ".home", ".home.arpa", ".internal" }.Any(e => host.EndsWith(e, StringComparison.OrdinalIgnoreCase));
        if (IPAddress.IsLoopback(ip)) return true;
        if (ip.AddressFamily is AddressFamily.InterNetworkV6) return ip.IsIPv6UniqueLocal || ip.IsIPv6LinkLocal;
        var b = ip.GetAddressBytes();
        return b[0] == 10 || b[0] == 172 && b[1] is >= 16 and < 32 || b[0] == 192 && b[1] == 168 || b[0] == 169 && b[1] == 254;
    }

    static string Digits(string code) => code.Length == 6 ? $"{code[..3]} {code[3..]}" : code;

    Mail Draw(Page page)
    {
        var (subject, foot) = (Clean(page.Subject, 200), $"movo at {owner}'s");
        // Only a web address becomes a button: the text of a letter never decides what else could happen
        var link = Uri.TryCreate(page.Link, UriKind.Absolute, out var u) && u.Scheme is "http" or "https" ? u!.AbsoluteUri : null;
        var text = string.Join("\n\n", new[] { page.Head, string.Join("\n\n", page.Body), page.Code is null ? null : $"Code: {Digits(page.Code)}", link is null ? null : $"{page.Button}:\n{link}", page.Fine?.Trim(), $"--\n{page.Why}\n{foot}" }.Where(x => !string.IsNullOrEmpty(x)));

        static string E(string s) => WebUtility.HtmlEncode(s);
        var html = $$"""
            <!doctype html>
            <html lang="en">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light dark">
            <meta name="supported-color-schemes" content="light dark">
            <title>{{E(subject)}}</title>
            <style>
            @media (prefers-color-scheme: dark) {
              .ground { background: #0b0c0e !important; }
              .card { background: #17181b !important; }
              .ink { color: #f4f5f7 !important; }
              .soft { color: #abafb8 !important; }
              .line { border-color: #2b2d32 !important; }
              .key { background: linear-gradient(#ffffff, #f4f5f7 70%) !important; color: #111316 !important; }
              .need { background: #3a2c1c !important; color: #ffb765 !important; }
            }
            @media (max-width: 520px) { .edge { padding: 16px 12px !important; } .in { padding-left: 22px !important; padding-right: 22px !important; } .top { padding-top: 24px !important; } .art { padding-left: 12px !important; padding-right: 12px !important; } .code { font-size: 32px !important; } }
            </style>
            </head>
            <body class="ground" style="margin:0;padding:0;background:#f3f3f5;-webkit-text-size-adjust:100%;-webkit-font-smoothing:antialiased">
            <div style="display:none;max-height:0;overflow:hidden;opacity:0">{{E(page.Body[0])}}</div>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ground" style="background:#f3f3f5">
            <tr><td class="edge" align="center" style="padding:26px 14px">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="card" style="max-width:520px;background:#ffffff;border-radius:22px;border-collapse:separate;overflow:hidden;font-family:-apple-system,'SF Pro Text','Segoe UI Variable Text','Segoe UI',Roboto,system-ui,sans-serif;font-size:16px;line-height:24px;letter-spacing:-.15px;text-align:left">
            <tr><td class="in top" style="padding:30px 34px 20px"><p class="ink" style="margin:0;font-family:'Mona Sans',-apple-system,'SF Pro Display','Segoe UI Variable Display','Segoe UI',Roboto,system-ui,sans-serif;font-size:20px;line-height:28px;font-weight:780;font-stretch:118%;letter-spacing:-1.1px;color:#0e0f12">movo</p></td></tr>
            {{(page.Films is { Count: > 0 } ? PosterMark : "")}}
            <tr><td class="in" style="padding:0 34px 24px">
            {{(page.Needs ? "<p style=\"margin:0 0 10px\"><span class=\"need\" style=\"display:inline-block;padding:3px 10px 3px 8px;border-radius:99px;background:#f0e9e0;color:#874700;font-size:13px;line-height:18px;font-weight:600\">&#9888;&#65038;&nbsp; Needs you</span></p>" : "")}}
            <h1 class="ink" style="margin:0 0 10px;font-size:27px;line-height:32px;font-weight:750;letter-spacing:-.675px;color:#0e0f12;word-break:break-word;text-wrap:balance">{{E(page.Head)}}</h1>
            {{string.Join("\n", page.Body.Select(p => $"<p class=\"soft\" style=\"margin:0 0 12px;color:#50545c\">{E(p)}</p>"))}}
            {{(page.Code is null ? "" : $"<p class=\"code ink ground\" style=\"margin:18px 0 0;padding:16px 8px;border-radius:16px;background:#f3f3f5;font-family:ui-monospace,'SF Mono',Menlo,Consolas,monospace;font-size:38px;line-height:48px;font-weight:650;letter-spacing:2.28px;text-align:center;color:#0e0f12\">{E(Digits(page.Code))}</p>")}}
            {{(link is null ? "" : $"<a class=\"key\" href=\"{E(link)}\" style=\"display:block;margin:{(page.Code is null ? 22 : 28)}px 0 0;padding:12px 24px;border-radius:99px;background:#131418;background-image:linear-gradient(#2c2e35,#131418 70%);box-shadow:inset 0 .5px 0 rgba(255,255,255,.28),0 1px 2px rgba(14,15,18,.24),0 8px 18px -8px rgba(14,15,18,.5);color:#ffffff;font-size:17px;line-height:24px;font-weight:620;text-align:center;text-decoration:none\">{E(page.Button)}</a>")}}
            {{(string.IsNullOrWhiteSpace(page.Fine) ? "" : $"<p class=\"soft\" style=\"margin:16px 0 0;font-size:14px;line-height:20px;color:#50545c\">{E(page.Fine.Trim())}</p>")}}
            <div class="line soft" style="margin:24px 0 0;padding:16px 0 0;border-top:1px solid #e4e5e8;font-size:13px;line-height:19px;color:#50545c"><p style="margin:0">{{E(page.Why)}}</p><p style="margin:8px 0 0">{{E(foot)}}</p></div>
            </td></tr></table>
            </td></tr></table>
            </body>
            </html>
            """;
        return new(subject, html, text, page.Films, page.Row);
    }
}
