using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>A request grows while it waits for a yes. Whoever runs movo hears of it once, in place of the message before.</summary>
public sealed class GrowTests
{
    const string Horses = "s-95480";

    static Task Add(HttpClient who, params int[] seasons) => who.Send("POST", "/api/requests", new AskFor(Horses, seasons, null, null)).Read<AskAnswer>();

    [Fact]
    public async Task Several_additions_make_one_message_that_says_all_of_it()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, Horses, [1]);
        await h.Settle();
        var first = Assert.Single(h.Told(NoteKind.Asked));
        Assert.Null(first.Since);

        await h.Later(TimeSpan.FromMinutes(10));
        await Add(h.Lili, 2);
        await h.Later(TimeSpan.FromSeconds(30));
        await Add(h.Aron, 3);
        await h.Later(TimeSpan.FromSeconds(50));
        Assert.Single(h.Told(NoteKind.Asked));
        await h.Later(TimeSpan.FromSeconds(10));
        var now = h.Told(NoteKind.Asked)[1];
        Assert.Equal(("Aron and Lili ask for seasons 1 to 3 of Slow Horses", "Series, 2022, seasons 1 to 3", "s1 s2 s3", id), (now.Text, now.Short, now.About, now.RequestId));
        // It takes the place of everything since they asked, and the first message is one of those
        Assert.Equal((await h.Request(id)).AskedAt, now.Since);

        await h.Later(TimeSpan.FromHours(1));
        Assert.Equal(2, h.Told(NoteKind.Asked).Count);
        await Add(h.Lili, 4);
        await h.Later(TimeSpan.FromMinutes(1));
        Assert.Equal("s1 s2 s3 s4", h.Told(NoteKind.Asked)[2].About);
    }

    [Fact]
    public async Task Somebody_who_goes_on_adding_does_not_hold_it_back_forever()
    {
        await using var h = await House.Open();
        await h.Ask(h.Aron, Horses, episodes: [new(1, 1)]);
        await h.Settle();
        for (var i = 2; i <= 6; i++)
        {
            await h.Aron.Send("POST", "/api/requests", new AskFor(Horses, null, [new(1, i)], null)).Read<AskAnswer>();
            await h.Later(TimeSpan.FromSeconds(55));
        }

        Assert.Single(h.Told(NoteKind.Asked));
        await Add(h.Aron, 2);
        await h.Later(TimeSpan.FromSeconds(25));
        Assert.Equal(2, h.Told(NoteKind.Asked).Count);
        Assert.Contains("season 2", h.Told(NoteKind.Asked)[1].Text);
    }

    /// <summary>A season is added before the first message is out: then there is only one.</summary>
    [Fact]
    public async Task What_nobody_heard_yet_is_said_in_one_go()
    {
        await using var h = await House.Open();
        await h.Ask(h.Aron, Horses, [1]);
        await h.Later(TimeSpan.FromSeconds(3));
        await Add(h.Lili, 2);
        await h.Later(TimeSpan.FromMinutes(2));
        Assert.Equal("Aron and Lili ask for seasons 1 and 2 of Slow Horses", Assert.Single(h.Told(NoteKind.Asked)).Text);
    }

    [Fact]
    public async Task Taken_back_it_says_nothing_and_decided_neither()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, Horses, [1]);
        await h.Settle();
        await Add(h.Lili, 2);
        await h.Lili.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        await h.Later(TimeSpan.FromMinutes(6));
        Assert.Single(h.Told(NoteKind.Asked));

        // Taken off again on the page, which has no Undo
        await h.Aron.Send("PATCH", $"/api/requests/{id}", new RequestChange([1, 3], null, null, null, null, null, null)).Read<string>();
        await h.Aron.Send("PATCH", $"/api/requests/{id}", new RequestChange([1], null, null, null, null, null, null)).Read<string>();
        await h.Later(TimeSpan.FromMinutes(6));
        Assert.Single(h.Told(NoteKind.Asked));

        // A yes to all of it comes first. The next wish begins again, and is told once
        await Add(h.Lili, 2);
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        await Add(h.Lili, 3);
        await h.Later(TimeSpan.FromMinutes(6));
        Assert.Equal(["Aron asks for Slow Horses", "Lili asks for season 3 of Slow Horses"], h.Told(NoteKind.Asked).Select(n => n.Text));
    }

    /// <summary>It is approved and that is undone, just when the message is due.</summary>
    [Fact]
    public async Task An_undone_yes_does_not_swallow_it()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, Horses, [1]);
        await h.Settle();
        await Add(h.Lili, 2);
        await h.Later(TimeSpan.FromSeconds(58));
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        h.Clock.Now += TimeSpan.FromSeconds(4);
        await h.Step();
        Assert.Single(h.Told(NoteKind.Asked));
        await h.Nora.Send("POST", $"/api/requests/{id}/undo").Read<string>();
        await h.Later(TimeSpan.FromSeconds(10));
        Assert.Equal("s1 s2", h.Told(NoteKind.Asked)[1].About);
    }

    [Fact]
    public async Task Whoever_runs_movo_does_not_hear_of_their_own_addition()
    {
        await using var h = await House.Open();
        await h.App.SignIn("Zita", Role.Admin);
        var id = await h.Ask(h.Aron, Horses, [1]);
        await h.Settle();
        await h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange([1, 2], null, null, null, null, null, null)).Read<string>();
        await h.Later(TimeSpan.FromMinutes(2));
        Assert.Equal(["zita"], h.Told(NoteKind.Asked)[1].To);

        // Two people added: each hears what the other one did
        await h.Nora.Send("PATCH", $"/api/requests/{id}", new RequestChange([1, 2, 3], null, null, null, null, null, null)).Read<string>();
        await Add(h.Lili, 4);
        await h.Later(TimeSpan.FromMinutes(2));
        Assert.Equal(["nora", "zita"], h.Told(NoteKind.Asked)[2].To.Order());
    }

    [Fact]
    public async Task More_of_what_is_on_its_way_grows_the_same_way()
    {
        await using var h = await House.Open();
        var id = await h.Ask(h.Aron, Horses, [1]);
        await h.Settle();
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        await Add(h.Lili, 2);
        await h.Later(TimeSpan.FromMinutes(2));
        Assert.Null(h.Told(NoteKind.Asked)[1].Since);
        await Add(h.Lili, 3);
        await Add(h.Aron, 4);
        await h.Later(TimeSpan.FromMinutes(2));
        var now = h.Told(NoteKind.Asked)[2];
        Assert.Equal(3, h.Told(NoteKind.Asked).Count);
        Assert.Equal(("Lili and Aron ask for seasons 2 to 4 of Slow Horses", "s2 s3 s4"), (now.Text, now.About));
        // The message about season 1 was answered, and stays where it is
        Assert.Equal((await h.Request(id)).More!.At, now.Since);
    }

    /// <summary>Told, and then the power goes before movo wrote that down.</summary>
    [Fact]
    public async Task Told_again_after_a_crash_it_has_the_same_key_unless_it_says_more()
    {
        await using var h = await House.Open();
        await h.Ask(h.Aron, Horses, [1]);
        await h.Settle();
        await Add(h.Lili, 2);
        var row = await h.Db(db => Task.FromResult(db.Set<Telling>().Single()));
        await h.Later(TimeSpan.FromMinutes(1));
        await h.App.With(async s => { var db = s.GetRequiredService<Db>(); db.Add(new Telling { Id = row.Id, RequestId = row.RequestId, Note = row.Note, At = row.At, After = row.After, Grown = row.Grown }); return await db.SaveChangesAsync(); });
        h.Restart();
        await h.Run();
        Assert.Equal(3, h.Notify.Told.Count(n => n.Kind is NoteKind.Asked));
        Assert.Equal(2, h.Told(NoteKind.Asked).Count);
    }
}
