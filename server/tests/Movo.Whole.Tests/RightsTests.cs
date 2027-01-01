using System.Text.RegularExpressions;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Who may use which address. A new address fails the first test until it has a line here, so somebody has to think about who may.</summary>
public sealed class RightsTests
{
    /// <summary>
    /// Open: everybody, without signing in. New: everybody with movo's code while nobody has an account, and after that the owner. Look: the same, and admins may look. Signed: whoever is signed in.
    /// Asks: not somebody who only watches. Runs: the owner and the admins. Owner: only the owner.
    /// </summary>
    const string Table = """
        Open   GET /me
        Open   GET /server/hello
        Open   POST /server/who
        Open   GET /setup
        Open   POST /setup/code
        Open   POST /setup/owner
        Open   GET /session
        Open   GET /art/door
        Open   POST /session
        Open   POST /invites/open
        Open   POST /invites/free
        Open   POST /invites/join
        Open   POST /password
        Open   POST /password/forgot
        Open   POST /password/open
        Open   POST /password/code
        Open   POST /once/{}

        Look   GET /backup
        New    POST /backup/upload
        New    POST /backup/update
        New    POST /backup/{}/restore

        Signed DELETE /session
        Signed GET /account
        Signed PUT /account
        Signed DELETE /account
        Signed PUT /account/password
        Signed PUT /account/picture
        Signed GET /account/pictures
        Signed GET /account/address
        Signed DELETE /account/devices/{}
        Signed POST /account/devices/{}/undo
        Signed GET /discover
        Signed GET /discover/rows/{}
        Signed GET /discover/filters
        Signed GET /discover/find
        Signed GET /discover/search
        Signed GET /discover/known
        Signed GET /discover/people/{}
        Signed GET /titles/{}
        Signed GET /titles/{}/seasons/{}
        Signed GET /titles/{}/people
        Signed GET /titles/{}/like
        Signed GET /titles/{}/alike
        Signed GET /titles/{}/collection
        Signed GET /titles/{}/play
        Signed GET /titles/{}/place
        Signed GET /art/door/{}
        Signed GET /art/glimpse/{}
        Signed GET /art/person/{}
        Signed GET /art/{}/poster
        Signed GET /art/{}/backdrop
        Signed GET /art/{}/lettering
        Signed GET /art/{}/scene/{}
        Signed GET /art/{}/{}/{}
        Signed GET /art/{}/{}/{}/sharp
        Signed GET /library
        Signed GET /quality
        Signed GET /notes
        Signed POST /notes/read
        Signed GET /notify/mine
        Signed PUT /notify/mine
        Signed POST /notify/mine/topic
        Signed POST /notify/mine/test
        Signed GET /requests
        Signed GET /requests/progress
        Signed GET /requests/title/{}
        Signed GET /requests/title/{}/episodes/{}
        Signed GET /requests/title/{}/follow
        Signed PUT /requests/title/{}/follow
        Signed GET /requests/{}
        Signed PATCH /requests/{}
        Signed PUT /requests/{}/note
        Signed POST /requests/{}/cancel
        Signed POST /requests/{}/undo
        Signed POST /requests/{}/answer
        Signed GET /wrong/{}
        Signed GET /subtitles
        Signed GET /subtitles/titles/{}
        Signed GET /subtitles/titles/{}/{}
        Signed GET /subtitles/mine
        Signed PUT /subtitles/mine
        Signed DELETE /subtitles/mine
        Signed POST /wrong
        Asks   POST /requests
        Asks   POST /subtitles/titles/{}/{}/look
        Asks   PUT /subtitles/titles/{}/{}/tell
        Asks   POST /subtitles/titles/{}/{}/wrong
        Asks   GET /subtitles/titles/{}/{}/timing
        Asks   PUT /subtitles/titles/{}/{}/timing
        Asks   POST /subtitles/titles/{}/{}/timing/still

        Runs   GET /people
        Runs   GET /people/{}
        Runs   GET /people/left
        Runs   PUT /people/{}/role
        Runs   PUT /people/{}/asking
        Runs   DELETE /people/{}/devices/{}
        Runs   POST /people/{}/devices/{}/undo
        Runs   POST /people/{}/password
        Runs   POST /people/{}/password/letter
        Runs   DELETE /people/{}
        Runs   GET /invites
        Runs   POST /invites
        Runs   GET /invites/{}/link
        Runs   POST /invites/{}/letter
        Runs   DELETE /invites/{}
        Runs   POST /invites/{}/undo
        Runs   GET /server
        Runs   PUT /server/home
        Runs   GET /email
        Runs   PUT /email/draft
        Runs   DELETE /email/draft
        Runs   POST /email/test
        Runs   POST /email/on
        Runs   POST /email/again
        Runs   POST /email/undo
        Runs   DELETE /email
        Runs   GET /email/letters
        Runs   GET /email/sent
        Runs   GET /notify
        Runs   PUT /notify/titles
        Runs   PUT /notify/phones
        Runs   POST /notify/phones/test
        Runs   PUT /notify/ntfy/draft
        Runs   POST /notify/ntfy/connect
        Runs   POST /notify/ntfy/test
        Runs   POST /notify/ntfy/on
        Runs   POST /notify/ntfy/undo

        Open   GET /pair/{}
        Open   POST /pair
        Signed DELETE /play/carry-on/{}
        Signed DELETE /play/{}
        Signed GET /pair/code/{}
        Signed GET /play/carry-on
        Signed GET /play/light/{}
        Signed GET /play/seen
        Signed GET /play/titles/{}
        Signed GET /play/unseen
        Signed GET /play/{}
        Signed POST /pair/code/{}
        Signed POST /play
        Signed POST /play/carry-on/{}/undo
        Signed PUT /play/titles/{}/place
        Signed PUT /play/titles/{}/watched
        Signed PUT /play/{}
        Signed PUT /play/{}/place
        Runs   GET /play/busy
        Runs   GET /play/settings
        Runs   PUT /play/settings
        Runs   DELETE /notify/ntfy/draft
        Runs   DELETE /notify/ntfy
        Runs   GET /health
        Runs   POST /health/check
        Runs   GET /catalogue
        Owner  PUT /catalogue/key
        Runs   PUT /catalogue/region
        Runs   GET /catalogue/scores
        Runs   PUT /catalogue/scores
        Runs   PUT /catalogue/scores/key
        Runs   DELETE /catalogue/scores/key
        Runs   DELETE /library/titles/{}
        Runs   GET /library/scan
        Runs   POST /library/scan
        Runs   GET /library/unsure
        Runs   PUT /library/unsure/{}
        Runs   DELETE /library/unsure/{}
        Runs   GET /library/asks
        Runs   GET /library/asks/clear
        Runs   GET /library/asks/of/{}
        Runs   POST /library/asks/answers
        Runs   POST /library/asks/leave
        Runs   POST /library/asks/undo/{}
        Runs   GET /library/left
        Runs   DELETE /library/left/{}
        Runs   GET /library/folders
        Runs   POST /library/folders
        Runs   PUT /library/folders/{}
        Runs   DELETE /library/folders/{}
        Runs   POST /library/folders/{}/gone
        Runs   GET /folders
        Runs   POST /folders
        Runs   GET /sites
        Runs   GET /sites/how
        Runs   POST /sites/look
        Runs   POST /sites/read
        Runs   POST /sites/refresh
        Runs   GET /indexers
        Runs   POST /indexers
        Runs   GET /indexers/{}
        Runs   PATCH /indexers/{}
        Runs   DELETE /indexers/{}
        Runs   POST /indexers/{}/test
        Runs   POST /indexers/{}/again
        Runs   POST /indexers/{}/proxy
        Runs   POST /indexers/{}/repair
        Runs   POST /indexers/{}/copy
        Runs   GET /indexers/{}/copy
        Runs   PUT /quality
        Runs   POST /quality/own
        Runs   PUT /quality/own/{}
        Runs   DELETE /quality/own/{}
        Runs   GET /quality/example
        Runs   POST /search/try
        Runs   GET /clients
        Runs   POST /clients/{}/look
        Runs   POST /clients/{}/try
        Runs   POST /clients/{}/folder
        Runs   PUT /clients/{}
        Runs   POST /clients/{}/test
        Runs   DELETE /clients/{}
        Runs   GET /files/places
        Runs   GET /files/place
        Runs   GET /files/storage
        Runs   GET /files/titles
        Runs   GET /files/room
        Runs   POST /files/room
        Runs   PATCH /files/places
        Runs   POST /files/places/try
        Runs   POST /files/places/usenet
        Runs   GET /tags
        Runs   GET /tags/fits
        Runs   PATCH /tags
        Runs   POST /tags/{}/move
        Runs   GET /tags/{}/strays
        Runs   GET /downloads
        Runs   POST /downloads/undo
        Runs   POST /downloads/{}/pause
        Runs   POST /downloads/{}/resume
        Runs   POST /downloads/{}/retry
        Runs   POST /downloads/{}/direct
        Runs   POST /downloads/{}/remove
        Runs   POST /downloads/{}/fix/preview
        Runs   POST /downloads/{}/fix
        Runs   GET /checks
        Runs   GET /checks/count
        Runs   PATCH /checks/{}
        Runs   POST /checks/{}/yes
        Runs   POST /checks/{}/no
        Runs   POST /checks/{}/leave
        Runs   GET /player
        Runs   POST /player/look
        Runs   POST /player/try
        Runs   POST /player/quick
        Runs   POST /player/quick/{}
        Runs   PUT /player
        Runs   PATCH /player
        Runs   DELETE /player
        Runs   GET /overview
        Runs   GET /overview/needs
        Runs   GET /requests/counts
        Runs   GET /requests/person/{}
        Runs   GET /requests/title/{}/better
        Runs   POST /requests/title/{}/better
        Runs   POST /requests/{}/approve
        Runs   POST /requests/{}/decline
        Runs   POST /requests/{}/reset
        Runs   POST /requests/{}/ask
        Runs   POST /requests/{}/start
        Runs   POST /requests/{}/pause
        Runs   POST /requests/{}/resume
        Runs   POST /requests/{}/next
        Runs   POST /requests/{}/wait
        Runs   POST /requests/{}/again
        Runs   POST /requests/{}/look
        Runs   POST /requests/{}/take
        Runs   POST /requests/{}/old
        Runs   POST /requests/{}/test
        Runs   POST /requests/{}/link
        Runs   GET /requests/{}/files
        Runs   POST /requests/{}/file
        Runs   POST /wrong/{}/fine
        Runs   POST /wrong/{}/not-fine
        Runs   GET /subtitles/titles/{}/{}/offers
        Runs   POST /subtitles/titles/{}/{}/offers/{}
        Runs   POST /subtitles/titles/{}/{}/file
        Runs   PUT /subtitles/titles/{}/{}/file/{}
        Runs   DELETE /subtitles/titles/{}/{}
        Runs   GET /subtitles/settings
        Runs   PUT /subtitles/settings
        Runs   POST /subtitles/site/try
        Runs   PUT /subtitles/site
        Runs   DELETE /subtitles/site
        Runs   POST /subtitles/site/undo
        Runs   POST /subtitles/site/check
        Runs   POST /subtitles/folders/check
        Runs   GET /subtitles/needs
        Runs   GET /subtitles/history
        Runs   POST /subtitles/history/{}/undo
        Runs   POST /subtitles/history/{}/again

        Owner  PUT /setup/name
        Owner  PUT /setup/place
        Owner  POST /setup/done
        Owner  POST /people/{}/owner
        Owner  PUT /server/outside
        Owner  DELETE /server/outside
        Owner  POST /server/look
        Owner  POST /server/update
        Owner  POST /server/restart
        Owner  GET /server/history
        Owner  GET /server/log
        Owner  PUT /backup/every
        Owner  POST /backup
        Owner  GET /backup/{}/file
        """;

    static readonly Dictionary<string, string> May = Table.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Select(l => l.Split(' ', 2, StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)).ToDictionary(l => l[1], l => l[0]);

    static string Bare(string method, string path) => $"{method} {Regex.Replace(path["/api".Length..], @"\{\w+(:[^/]*)?\}", "{}")}";

    [Fact]
    public async Task Every_address_has_a_line_that_says_who_may_use_it()
    {
        await using var h = await Whole.Open();
        var there = Addresses.Of(h).Select(a => Bare(a.Method, a.Path)).Distinct().Order(StringComparer.Ordinal).ToList();
        var (without, gone) = (there.Except(May.Keys).ToList(), May.Keys.Except(there).ToList());
        Assert.True(without.Count == 0 && gone.Count == 0, $"Without a line in the table:\n{string.Join('\n', without)}\nIn the table, but not there any more:\n{string.Join('\n', gone)}");
    }

    static readonly string[] Everybody = ["owner", "admin", "member", "viewer", "nobody"];

    /// <summary>Nothing in the body and nothing behind the ids: whoever may gets past the door and hears that it isn't there. Whoever may not hears nothing else.</summary>
    [Fact]
    public async Task Each_role_gets_in_where_it_may_and_nowhere_else()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        List<string> wrong = [];
        var many = 0;
        foreach (var (method, path) in Addresses.Of(h))
        {
            if (!May.TryGetValue(Bare(method, path), out var rule)) continue;
            foreach (var who in Everybody)
            {
                var may = rule switch { "Open" => true, "Signed" => who != "nobody", "Asks" => who is "owner" or "admin" or "member", "Runs" or "Look" => who is "owner" or "admin", _ => who == "owner" };
                var browser = who == "nobody" ? h.From("192.168.1.77") : await h.App.SignIn($"{who} {++many}", Enum.Parse<Role>(who, true));
                var status = 500;
                var said = "";
                try
                {
                    using var answer = await browser.Send(method, Addresses.Fill(path), method == "GET" ? null : new { titleId = "m-101", kind = "other", text = "x", name = "x", role = "member" });
                    (status, said) = ((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
                }
                catch (Exception e) when (e is not Xunit.Sdk.XunitException) { said = e.GetType().Name; }

                // What breaks behind the door is another test's business. Here it only counts who gets in
                var ok = may ? status is not (401 or 403) : status == (who == "nobody" ? 401 : 403);
                if (!ok) wrong.Add($"{who} {method} {path}: {status}, and {rule} means that they {(may ? "may" : "may not")}. {(said.Length > 160 ? said[..160] : said)}");
            }
        }

        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    /// <summary>The table asks with an id of nobody. With their own everybody gets their list, and nobody else's.</summary>
    [Fact]
    public async Task Everybody_sees_the_newest_requests_of_themselves_only()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var (aron, lili) = (await h.Join("Aron"), await h.Join("Lili"));
        await aron.Send("POST", "/api/requests", new { titleId = "m-101" }).Json();
        var id = (await aron.Send("GET", "/api/me").Json()).GetProperty("person").Text("id");
        Assert.Equal(1, (await aron.Send("GET", $"/api/requests/person/{id}").Json()).GetArrayLength());
        Assert.Equal(1, (await h.Nora.Send("GET", $"/api/requests/person/{id}").Json()).GetArrayLength());
        using var other = await lili.Send("GET", $"/api/requests/person/{id}");
        Assert.Equal(403, (int)other.StatusCode);
    }

    /// <summary>
    /// Getting in is one thing, what the answer says another: no paths, no releases, no sites, and what somebody wrote only for those who run movo.
    /// Who asked for a title is there to read while they wait for it, so others can join. Afterwards it isn't.
    /// Who has which profile picture is there for everybody: a taken one can't be chosen, and it says whose it is.
    /// </summary>
    [Theory]
    [InlineData(Role.Member)]
    [InlineData(Role.Viewer)]
    public async Task What_the_server_says_to_somebody_who_does_not_run_movo(Role role)
    {
        await using var h = await Whole.Open();
        await h.SetUp(player: true, subtitles: true);
        var lili = await h.Join("Lili");
        var id = (await lili.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await lili.Send("PUT", $"/api/requests/{id}/note", new { text = "For my birthday" }).Json();
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Json();
        await h.Until(id, "ready");
        var second = (await lili.Send("POST", "/api/requests", new { titleId = "s-201", seasons = new[] { 1 } }).Json()).Text("requestId")!;

        var somebody = await h.Join("Aron", role);
        string[] secret = [h.Movies, h.Series, h.Downloads, h.Data, "Lili", "birthday", "Northlight", "-HARBOR", "-GRANITE", "qbittorrent", "invented", "test-key", "umbrellas", ".srt"];
        List<string> wrong = [];
        foreach (var (method, path) in Addresses.Of(h).Where(a => a.Method == "GET" && May.GetValueOrDefault(Bare(a.Method, a.Path)) is "Open" or "Signed"))
            foreach (var thing in new[] { "m-101", "s-201", id, second }.Take(path.Contains('{') ? 4 : 1))
            {
                using var answer = await somebody.Send(method, Addresses.Fill(path, thing));
                var said = await answer.Content.ReadAsStringAsync();
                if ((int)answer.StatusCode >= 500) wrong.Add($"{path} with {thing}: {(int)answer.StatusCode}");
                foreach (var word in secret.Where(w => w != "Lili" || path is not "/api/account/pictures" && (thing != "s-201" || path is not ("/api/titles/{id}" or "/api/requests/title/{titleId}")))) if (said.Contains(word, StringComparison.OrdinalIgnoreCase)) wrong.Add($"{path} with {thing} says {word}: {said[Math.Max(0, said.IndexOf(word, StringComparison.OrdinalIgnoreCase) - 60)..][..Math.Min(140, said.Length - Math.Max(0, said.IndexOf(word, StringComparison.OrdinalIgnoreCase) - 60))]}");
            }

        Assert.True(wrong.Count == 0, string.Join('\n', wrong.Distinct()));
    }

    /// <summary>A page somewhere else can make a browser send something, but not with this header.</summary>
    [Fact]
    public async Task Nothing_is_changed_for_a_page_from_somewhere_else()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        List<string> wrong = [];
        foreach (var (method, path) in Addresses.Of(h).Where(a => a.Method != "GET"))
        {
            var browser = h.Nora;
            browser.DefaultRequestHeaders.Remove("X-Movo");
            using var answer = await browser.Send(method, Addresses.Fill(path), new { });
            if ((int)answer.StatusCode != 403) wrong.Add($"{method} {path}: {(int)answer.StatusCode}");
        }

        Assert.True(wrong.Count == 0, string.Join('\n', wrong));
    }

    [Fact]
    public async Task The_live_channel_is_only_for_people_who_are_signed_in()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        using var stranger = await h.From("192.168.1.77").Send("POST", "/live/negotiate?negotiateVersion=1");
        Assert.Equal(401, (int)stranger.StatusCode);
        using var nora = await h.Nora.Send("POST", "/live/negotiate?negotiateVersion=1");
        Assert.Equal(200, (int)nora.StatusCode);
    }
}
