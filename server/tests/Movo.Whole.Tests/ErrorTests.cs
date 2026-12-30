using System.Text;
using System.Text.Json;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>What people read when something goes wrong: a sentence they can act on, at every address, whatever was sent.</summary>
public sealed class ErrorTests
{
    static string? Bad(string text)
    {
        if (text.Contains("   at ") || text.Contains("Exception") || text.Contains("Movo.")) return "shows the inside of movo";
        JsonElement said;
        try { said = JsonDocument.Parse(text).RootElement; } catch (JsonException) { return "isn't a problem movo's pages can read"; }
        var (code, message) = (said.Text("code"), said.Text("message") ?? "");
        return string.IsNullOrEmpty(code) ? "has no code" : message.Length < 8 ? "says nothing" : message[^1] is not ('.' or '?') ? "doesn't end like a sentence"
            : !char.IsUpper(message[0]) && !message.StartsWith("movo", StringComparison.Ordinal) && !message.StartsWith("qBittorrent", StringComparison.Ordinal) && !message.StartsWith("nCore", StringComparison.Ordinal) ? "doesn't start like a sentence"
            : message.Contains('\u2014') || message.Contains('\u2013') || message.Contains(" - ") ? "has a dash" : message.Contains("null") || message.Contains("JSON") || message.Contains("422") ? "speaks like a computer" : null;
    }

    static readonly (string What, string? Body)[] Nonsense =
    [
        ("nothing", null), ("an empty object", "{}"), ("null", "null"), ("a list", "[]"), ("a word", "\"x\""), ("half of it", "{\"name\": \"x"), ("numbers for words", """{"name":1,"password":2,"titleId":3,"address":4,"path":5,"kind":6,"key":7}"""),
        ("words for lists", """{"titleId":"m-101","seasons":"all","episodes":"all","done":"all","ids":"all","order":"all"}"""),
        ("empty words", """{"name":"","password":"","titleId":"","address":"","path":"","kind":"movie","key":"","secret":"","email":"","text":"","code":"","theirs":"","ours":"","signIn":null,"offerId":"","link":"","role":"member","endsAt":"2027-01-01T00:00:00Z"}"""),
        ("null everywhere", """{"name":null,"password":null,"titleId":null,"address":null,"path":null,"key":null,"secret":null,"email":null,"text":null,"code":null,"theirs":null,"ours":null,"signIn":null,"offerId":null,"link":null,"choices":null,"done":null,"skipped":null,"at":null,"id":null,"tag":null,"what":null}"""),
    ];

    [Fact]
    public async Task Whatever_is_sent_comes_back_as_a_sentence()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        // Whoever is alone may delete their account, and then the rest of the test has nobody
        await h.Join("Aron");
        List<string> wrong = [];
        // The health check takes nothing, and waits for a round that only a test starts here
        foreach (var (method, path) in Addresses.Of(h).Where(a => a.Method != "GET" && a.Path != "/api/health/check"))
            foreach (var stranger in new[] { false, true })
                foreach (var (what, body) in Nonsense)
                {
                    var who = stranger ? h.From("192.168.1.77") : h.Nora;
                    using var ask = new HttpRequestMessage(new(method), Addresses.Fill(path)) { Content = body is null ? null : new StringContent(body, Encoding.UTF8, "application/json") };
                    try
                    {
                        using var answer = await who.SendAsync(ask);
                        var text = await answer.Content.ReadAsStringAsync();
                        // Most addresses don't even read what a stranger sends
                        if (stranger && (int)answer.StatusCode == 401) break;
                        if ((int)answer.StatusCode >= 500) wrong.Add($"{method} {path} with {what} broke ({(int)answer.StatusCode})");
                        else if (!answer.IsSuccessStatusCode && Bad(text) is { } bad) wrong.Add($"{method} {path} with {what} {bad}: {(text.Length > 200 ? text[..200] : text)}");
                    }
                    catch (Exception e) when (e is not Xunit.Sdk.XunitException) { wrong.Add($"{method} {path} with {what}{(stranger ? " from a stranger" : "")} broke: {e.GetType().Name} {e.StackTrace?.Split('\n').FirstOrDefault(l => l.Contains(" Movo."))?.Trim().Split(" in ")[0]}"); }

                    // The last one may have signed Nora out or taken something away
                    if (!stranger && path is "/api/session") await h.SignInAgain();
                }

        Assert.True(wrong.Count == 0, $"{wrong.Count} answers:\n{string.Join('\n', wrong.Distinct())}");
    }

    [Fact]
    public async Task Whatever_stands_in_an_address_comes_back_as_a_sentence()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        List<string> wrong = [];
        string[] ids = ["m-999999", "s-0", "m-101x", "m-", "..%2F..%2Fetc%2Fpasswd", "'%20OR%201=1", new string('a', 3000), "%F0%9F%8E%AC", "m-99999999999999999999"];
        foreach (var (method, path) in Addresses.Of(h).Where(a => a.Path.Contains('{') && a.Method is "GET" or "DELETE"))
            foreach (var id in ids)
                try
                {
                    using var answer = await h.Nora.Send(method, Addresses.Fill(path, id));
                    var text = await answer.Content.ReadAsStringAsync();
                    if ((int)answer.StatusCode >= 500) wrong.Add($"{method} {path} with {id[..Math.Min(20, id.Length)]} broke ({(int)answer.StatusCode})");
                    else if (!answer.IsSuccessStatusCode && !(path.StartsWith("/api/art", StringComparison.Ordinal) && text.Length == 0) && Bad(text) is { } bad) wrong.Add($"{method} {path} with {id[..Math.Min(20, id.Length)]} {bad}: {(text.Length > 200 ? text[..200] : text)}");
                }
                catch (Exception e) when (e is not Xunit.Sdk.XunitException) { wrong.Add($"{method} {path} with {id[..Math.Min(20, id.Length)]} broke: {e.GetType().Name} {e.StackTrace?.Split('\n').FirstOrDefault(l => l.Contains(" Movo."))?.Trim().Split(" in ")[0]}"); }

        Assert.True(wrong.Count == 0, $"{wrong.Count} answers:\n{string.Join('\n', wrong.Distinct())}");
    }

    /// <summary>Everything outside is away. Pages still open, and say what they can't know.</summary>
    [Fact]
    public async Task Every_page_opens_while_everything_outside_is_away()
    {
        await using var h = await Whole.Open();
        await h.SetUp(usenet: true, player: true);
        await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json();
        (h.Tmdb.Down, h.Torrents.Away, h.Jellyfin.Away, h.Words.Down) = (true, true, true, true);
        await h.Restart();
        List<string> wrong = [];
        foreach (var (_, path) in Addresses.Of(h).Where(a => a.Method == "GET"))
        {
            var ask = Addresses.Fill(path, path.Contains("titles") || path.Contains("/title/") || path.Contains("/wrong") ? "m-101" : "nothing") + (path.EndsWith("/search", StringComparison.Ordinal) ? "?q=harbor" : path.EndsWith("/fits", StringComparison.Ordinal) ? "?kind=movie&tag=kids" : "");
            try
            {
                using var answer = await h.Nora.Send("GET", ask);
                var text = await answer.Content.ReadAsStringAsync();
                if ((int)answer.StatusCode >= 500 && Bad(text) is not null || !answer.IsSuccessStatusCode && text.Length > 0 && Bad(text) is not null) wrong.Add($"{ask}: {(int)answer.StatusCode} {(text.Length > 200 ? text[..200] : text)}");
            }
            catch (Exception e) when (e is not Xunit.Sdk.XunitException) { wrong.Add($"{ask} broke: {e.GetType().Name} {e.StackTrace?.Split('\n').FirstOrDefault(l => l.Contains(" Movo."))?.Trim().Split(" in ")[0]}"); }
        }

        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    /// <summary>Keys and passwords somebody typed are nowhere in what any page gets back.</summary>
    [Fact]
    public async Task No_page_ever_gets_a_key_or_a_password_back()
    {
        await using var h = await Whole.Open();
        await h.SetUp(usenet: true, player: true, subtitles: true);
        await h.Join("Aron");
        await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json();
        for (var i = 0; i < 4; i++) { await h.Round(); h.Clock.Ahead += TimeSpan.FromSeconds(5); }
        string[] secrets = ["test-key-0123456789", FakeSabnzbd.Key, "apikey=", "key=invented", Whole.Password, "another green sofa", "seven green umbrellas", Whole.SubtitleKey, .. h.Jellyfin.Keys.Keys];
        List<string> wrong = [];
        foreach (var (_, path) in Addresses.Of(h).Where(a => a.Method == "GET"))
        {
            using var answer = await h.Nora.Send("GET", Addresses.Fill(path));
            var text = await answer.Content.ReadAsStringAsync();
            foreach (var s in secrets.Where(text.Contains)) wrong.Add($"{path} says {s}");
        }

        foreach (var id in (await h.Nora.Send("GET", "/api/indexers").Json()).EnumerateArray().Select(i => i.Text("id"))) Assert.DoesNotContain("invented", (await h.Nora.Send("GET", $"/api/indexers/{id}").Json()).ToString());
        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }
}
