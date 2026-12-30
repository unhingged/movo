using System.Text.Json;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>Attacks on Approve and Decline in a message on a phone. The address in the button is the only key, and the message may be days old.</summary>
public sealed class OldButtonTests
{
    sealed record Told(string Title, string Text, string Yes, string No);

    static async Task<Whole> Open()
    {
        var h = await Whole.Open();
        await h.SetUp();
        // Buttons lead to where phones reach movo, so it has to have an address
        await h.Rows(async db =>
        {
            var info = await new Settings(db).Get<ServerInfo>();
            info.Address = "http://192.168.1.20:6686";
            await new Settings(db).Save(info);
            return true;
        });
        await h.Nora.Send("POST", "/api/notify/ntfy/connect", new { address = $"{h.Address}/ntfy", key = "tk_abcdefghijklmnopqrstuvwxyz123" }).Json();
        await h.Nora.Send("POST", "/api/notify/ntfy/test").Json();
        await h.Nora.Send("POST", "/api/notify/ntfy/on").Json();
        h.Ntfy.Messages.Clear();
        return h;
    }

    /// <summary>The messages with buttons that reached a phone since the last look.</summary>
    static async Task<List<Told>> News(Whole h, bool keep = false)
    {
        for (var i = 0; i < 4; i++)
        {
            await h.Round();
            h.Clock.Ahead += TimeSpan.FromSeconds(10);
        }

        var all = h.Ntfy.Messages.Values.Where(m => m.Buttons.Count == 2).Select(m => new Told(m.Title, m.Text, new Uri(m.Buttons[0].Url).AbsolutePath, new Uri(m.Buttons[1].Url).AbsolutePath)).ToList();
        if (!keep) h.Ntfy.Messages.Clear();
        return all;
    }

    /// <summary>As ntfy does it on a phone somewhere: no cookie, only the address and the header.</summary>
    static async Task<(int Status, string? Code)> Press(Whole h, string path, string method = "POST")
    {
        using var answer = await h.From("192.168.1.90").Send(method, path);
        var text = await answer.Content.ReadAsStringAsync();
        Assert.True((int)answer.StatusCode < 500, $"{path}: {(int)answer.StatusCode} {text}");
        return ((int)answer.StatusCode, text.StartsWith('{') ? JsonDocument.Parse(text).RootElement.Text("code") : null);
    }

    static async Task<string> Ask(HttpClient who, params int[] seasons) => (await who.Send("POST", "/api/requests", new { titleId = "s-201", seasons }).Json()).Text("requestId")!;

    static async Task<int[]> Seasons(Whole h, string id) => [.. (await h.Nora.Send("GET", $"/api/requests/{id}").Json()).GetProperty("request").GetProperty("seasons").EnumerateArray().Select(s => s.GetInt32()).Order()];

    [Fact]
    public async Task A_season_was_added_after_the_message()
    {
        await using var h = await Open();
        var (lili, aron) = (await h.Join("Lili"), await h.Join("Aron"));
        var id = await Ask(lili, 1);
        var old = Assert.Single(await News(h));
        Assert.Equal(id, await Ask(aron, 2));

        Assert.Equal((422, "changed"), await Press(h, old.Yes));
        Assert.Equal((422, "changed"), await Press(h, old.No));
        Assert.Equal("asked", await h.State(id));
        Assert.Equal("1 2", string.Join(' ', await Seasons(h, id)));

        // ntfy only shows that a button failed, so the reason has to arrive as a message, in the place of the old one
        await News(h, keep: true);
        Assert.Contains(h.Ntfy.Messages.Values, m => m.Title.Contains("has changed") && m.Buttons.Count == 0 && m.Click!.EndsWith($"/requests/{id}", StringComparison.Ordinal));
        Assert.Equal("asked", await h.State(id));
    }

    /// <summary>One message about one request, wherever it is read. The old button is dead, the new one says yes to what the message says.</summary>
    [Fact]
    public async Task A_new_message_takes_the_place_of_the_old_one()
    {
        await using var h = await Open();
        var (lili, aron) = (await h.Join("Lili"), await h.Join("Aron"));
        var id = await Ask(lili, 1);
        var old = Assert.Single(await News(h, keep: true));
        var number = Assert.Single(h.Ntfy.Messages).Key;
        await Ask(aron, 2);
        h.Clock.Ahead += TimeSpan.FromMinutes(1);
        await Ask(aron, 3);
        Assert.Equal(old, Assert.Single(await News(h, keep: true)));
        h.Clock.Ahead += TimeSpan.FromMinutes(2);

        var now = Assert.Single(await News(h, keep: true));
        Assert.Equal(number, Assert.Single(h.Ntfy.Messages).Key);
        Assert.Contains("seasons 1 to 3", now.Title);
        var notes = (await h.Nora.Send("GET", "/api/notes").Json()).GetProperty("notes").EnumerateArray().Where(n => n.Text("kind") == "asked").Select(n => n.Text("text")).ToList();
        Assert.Contains("seasons 1 to 3", Assert.Single(notes));

        Assert.Equal((422, "changed"), await Press(h, old.Yes));
        Assert.Equal("asked", await h.State(id));
        Assert.Equal(204, (await Press(h, now.Yes)).Status);
        Assert.NotEqual("asked", await h.State(id));
        Assert.Equal("1 2 3", string.Join(' ', await Seasons(h, id)));
    }

    [Fact]
    public async Task A_season_was_taken_back()
    {
        await using var h = await Open();
        var lili = await h.Join("Lili");
        var id = await Ask(lili, 1, 2);
        var old = Assert.Single(await News(h));
        await lili.Send("PATCH", $"/api/requests/{id}", new { seasons = new[] { 1 } }).Json();
        Assert.Equal((422, "changed"), await Press(h, old.Yes));
        Assert.Equal(("asked", 1), (await h.State(id), (await Seasons(h, id)).Length));
    }

    /// <summary>Declined, and then open again: by Undo, or because somebody asks once more. With another season in it, the old message must never say yes to it.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Declined_opened_again_and_asked_for_more(bool undo)
    {
        await using var h = await Open();
        var (lili, aron) = (await h.Join("Lili"), await h.Join("Aron"));
        var id = await Ask(lili, 1);
        var old = Assert.Single(await News(h));
        await h.Nora.Send("POST", $"/api/requests/{id}/decline", new { reason = "Later" }).Json();
        Assert.NotEqual(204, (await Press(h, old.Yes)).Status);
        Assert.Equal("declined", await h.State(id));

        if (undo) await h.Nora.Send("POST", $"/api/requests/{id}/undo").Json();
        var now = await Ask(aron, 1, 2);
        Assert.Equal("asked", await h.State(now));
        foreach (var path in new[] { old.Yes, old.No }) Assert.NotEqual(204, (await Press(h, path)).Status);
        Assert.Equal("asked", await h.State(now));
        Assert.Equal("1 2", string.Join(' ', await Seasons(h, now)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Pressed_on_many_devices_at_the_same_moment(bool both)
    {
        await using var h = await Open();
        var lili = await h.Join("Lili");
        var id = await Ask(lili, 1);
        var m = Assert.Single(await News(h));
        var all = await Task.WhenAll(Enumerable.Range(0, 8).Select(i => Task.Run(() => Press(h, both && i % 2 == 1 ? m.No : m.Yes))));
        Assert.Single(all, a => a.Status == 204);
        Assert.All(all.Where(a => a.Status != 204), a => Assert.True(a.Code is "used" or "answered", a.ToString()));
        if (!both) Assert.NotEqual("declined", await h.State(id));

        // One answer, so one line about it on the page
        var steps = (await h.Nora.Send("GET", $"/api/requests/{id}").Json()).ToString();
        Assert.True(steps.Split("Nora approved").Length + steps.Split("Nora declined").Length <= 3, steps);
    }

    [Fact]
    public async Task The_button_of_somebody_who_may_not_any_more()
    {
        await using var h = await Open();
        var (bea, tom, lili) = (await h.Join("Bea", Role.Admin), await h.Join("Tom", Role.Admin), await h.Join("Lili"));
        foreach (var admin in new[] { bea, tom }) await admin.Send("PUT", "/api/notify/mine", new { phoneOn = true }).Json();
        await h.Nora.Send("PUT", "/api/notify/mine", new { phoneOn = false }).Json();
        var id = await Ask(lili, 1);
        var all = await News(h);
        Assert.Equal(2, all.Count);

        async Task<string> Id(HttpClient who) => (await who.Send("GET", "/api/me").Json()).GetProperty("person").Text("id")!;
        var (beaId, tomId) = (await Id(bea), await Id(tom));
        await h.Nora.Send("PUT", $"/api/people/{beaId}/role", new { role = "member" }).Json();
        await h.Nora.Send("DELETE", $"/api/people/{tomId}").Json();
        foreach (var m in all)
            foreach (var path in new[] { m.Yes, m.No })
                Assert.True((await Press(h, path)).Status is 403 or 410);
        Assert.Equal("asked", await h.State(id));
    }

    [Fact]
    public async Task A_link_that_was_changed_by_hand()
    {
        await using var h = await Open();
        var lili = await h.Join("Lili");
        var id = await Ask(lili, 1);
        var m = Assert.Single(await News(h));
        var (root, secret) = (m.Yes[..(m.Yes.LastIndexOf('/') + 1)], m.Yes[(m.Yes.LastIndexOf('/') + 1)..]);
        Assert.True(secret.Length >= 20, "The secret is short enough to guess.");
        var kept = await h.Rows(db => Task.FromResult(db.Set<Notify.Once>().Select(o => o.Hash).ToList()));
        Assert.DoesNotContain(secret, kept);
        foreach (var other in new[] { secret[..^1], $"{secret}x", secret[..^1] + (secret[^1] == 'a' ? 'b' : 'a'), new string('a', 6000), "'%20OR%201=1--", "%2e%2e", "null", kept[0], kept[1], $"{secret}%20", $"{secret}%0a" })
            Assert.True((await Press(h, root + other)).Status is 404 or 410 or 400 or 414, other);
        // Looking isn't pressing: a messenger or a virus scanner opens links by itself
        Assert.True((await Press(h, m.Yes, "GET")).Status is 401 or 404 or 405);
        Assert.Equal("asked", await h.State(id));
        Assert.Equal(204, (await Press(h, m.Yes)).Status);
    }

    [Fact]
    public async Task A_message_from_before_a_backup_was_put_back()
    {
        await using var h = await Open();
        var lili = await h.Join("Lili");
        var id = await Ask(lili, 1);
        var before = Assert.Single(await News(h));
        var backup = (await h.Nora.Send("POST", "/api/backup").Json()).Text("id")!;
        // After the backup: one answered, and a new one asked for
        Assert.Equal(204, (await Press(h, before.No)).Status);
        var later = (await lili.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        var after = Assert.Single(await News(h));

        await h.Nora.Send("POST", $"/api/backup/{backup}/restore", new { password = Whole.Password }).Json();
        // movo knows nothing of the later one any more
        Assert.Equal(410, (await Press(h, after.Yes)).Status);
        using (var gone = await h.Nora.Send("GET", $"/api/requests/{later}")) Assert.Equal(404, (int)gone.StatusCode);
        // And the first is asked again, as it was that day. Its message says exactly that, so it may work once, or be over. Nothing in between
        Assert.Equal("asked", await h.State(id));
        var pressed = await Press(h, before.Yes);
        Assert.True(pressed.Status is 204 or 410, pressed.ToString());
        Assert.Equal(pressed.Status == 410, await h.State(id) == "asked");
        Assert.Equal(410, (await Press(h, before.Yes)).Status);
    }
}
