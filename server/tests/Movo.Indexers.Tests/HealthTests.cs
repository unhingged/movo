using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Indexers;
using static Movo.Tests.World;

namespace Movo.Tests;

/// <summary>What the health page asks, and what movo forgets when a backup takes the place of its database.</summary>
public class HealthTests
{
    static Task<IReadOnlyList<HealthLine>> Look(World w) => w.App.With(s => s.GetServices<IHealth>().OfType<IndexersHealth>().Single().Look());
    static Task Check(World w) => w.App.With(async s => { await s.GetServices<IHealth>().OfType<IndexersHealth>().Single().Check(); return 0; });
    static Task Move(World w, string id, string address) => w.App.With(s => s.GetRequiredService<Db>().Set<Indexer>().Where(i => i.Id == id).ExecuteUpdateAsync(u => u.SetProperty(i => i.Address, address)));
    static Task<IndexerView> Tide(World w, string user = "mira", string? code = null) => w.Add(Draft("file", file: TidepoolFile(), user: user, password: "right", code: code));

    [Fact]
    public async Task Says_once_when_an_indexer_can_be_asked_again()
    {
        await using var w = await Start();
        var i = await w.Newznab();
        Assert.Equal(1, w.Ears.Heard());

        // Nothing new: a search, a test, another name, a refused key, and switching it off
        await w.Releases.Search(Want(PastLives));
        await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", Draft("newznab")).Read<TestResult>();
        await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", Draft("newznab", key: "wrong")).Read<TestResult>();
        await w.Change(i.Id, new { name = "Other", leastSeeds = 3 });
        await w.Change(i.Id, new { on = false });
        Assert.Equal(0, w.Ears.Heard());

        await w.Change(i.Id, new { on = true });
        Assert.Equal(1, w.Ears.Heard());
        await w.Change(i.Id, new { series = false });
        Assert.Equal(0, w.Ears.Heard());
        await w.Change(i.Id, new { series = true });
        Assert.Equal(1, w.Ears.Heard());
        await w.Nora.Send("POST", $"/api/indexers/{i.Id}/test", Draft("newznab", key: "abc124")).Read<TestResult>();
        Assert.Equal(1, w.Ears.Heard());

        // When one answers again after it didn't, and not again while it goes on answering
        await w.Change(i.Id, new { on = false });
        var archive = await w.Add(Draft("archive"));
        Assert.Equal(1, w.Ears.Heard());
        w.Archive.Down = true;
        await w.Releases.Search(Want(PastLives));
        Assert.Equal(TroubleKind.Down, (await w.See(archive.Id)).Trouble!.Kind);
        Assert.Equal(0, w.Ears.Heard());
        w.Archive.Down = false;
        w.Clock.Now += TimeSpan.FromHours(2);
        await w.Round();
        Assert.Null((await w.See(archive.Id)).Trouble);
        await w.Releases.Search(Want(PastLives));
        Assert.Equal(1, w.Ears.Heard());

        await w.Add(Draft("ncore", user: "Nora77", password: "right"));
        Assert.Equal(1, w.Ears.Heard());
    }

    [Fact]
    public async Task A_check_asks_every_site_once_and_counts_it()
    {
        await using var w = await Start();
        var (good, other) = (await w.Newznab(), await w.Torznab());
        var before = ((await w.See(good.Id)).AskedToday, (await w.See(other.Id)).AskedToday);
        Assert.All(await Look(w), l => Assert.Matches(@"^Answers in [\d.]+ seconds?\. \d+ of \d+ searches used today$", l.Text));
        Assert.All(await Look(w), l => Assert.Equal((HealthGroup.Finding, "indexers", HealthLevel.Fine), (l.Group, l.Icon, l.Level)));
        Assert.Equal(before, ((await w.See(good.Id)).AskedToday, (await w.See(other.Id)).AskedToday));

        // One goes down, and nobody has searched since: Look can't know, Check finds out
        await Move(w, other.Id, "http://localhost/torznab/down");
        Assert.All(await Look(w), l => Assert.Equal(HealthLevel.Fine, l.Level));
        await Check(w);
        var line = Assert.Single(await Look(w), l => l.Level is not HealthLevel.Fine);
        Assert.Equal((HealthLevel.Attention, "Good doesn't answer", $"/indexers/{other.Id}"), (line.Level, line.Title, line.Path));
        Assert.Equal(new("Test again", $"/indexers/{other.Id}", $"/indexers/{other.Id}/again"), line.Act);
        Assert.Equal(before.Item1 + 1, (await w.See(good.Id)).AskedToday);

        // It is back, long before movo would have looked by itself
        await Move(w, other.Id, "http://localhost/torznab/good");
        await Check(w);
        Assert.All(await Look(w), l => Assert.Equal(HealthLevel.Fine, l.Level));
    }

    [Fact]
    public async Task Says_when_there_is_none_and_when_one_is_off()
    {
        await using var w = await Start();
        Assert.Equal(new("indexers", HealthLevel.Attention, "No indexers yet", "An indexer is a site movo searches. Without one it can't find anything.", "/indexers", HealthGroup.Finding, "indexers", new("Open indexers", "/indexers")), Assert.Single(await Look(w)));
        var good = await w.Newznab();
        await w.Change(good.Id, new { on = false });
        Assert.True(Assert.Single(await Look(w)) is { Off: true, Icon: "pause", Text: "Paused. movo doesn't ask it.", Level: HealthLevel.Fine });
    }

    [Fact]
    public async Task A_check_stays_under_the_limit_of_the_day()
    {
        await using var w = await Start();
        var good = await w.Newznab();
        await w.Change(good.Id, new { cap = (await w.See(good.Id)).AskedToday + 1 });
        await Check(w);
        var asked = w.To("/newznab/").Count;
        await Check(w);
        await Check(w);
        Assert.Equal(asked, w.To("/newznab/").Count);
        Assert.Equal(TroubleKind.Limit, (await w.See(good.Id)).Trouble!.Kind);
    }

    [Fact]
    public async Task A_check_uses_the_session_and_asks_nobody_for_a_code()
    {
        await using var w = await Start();
        var tide = await Tide(w, "mira2", "246810");
        await Check(w);
        Assert.Equal((1, null), (w.Tidepool.SignIns, (await w.See(tide.Id)).Trouble));
        // A person who presses Test again doesn't need one either, as long as the session counts
        var again = await w.Nora.Send("POST", $"/api/indexers/{tide.Id}/test", Draft("file")).Read<TestResult>();
        Assert.Equal((false, 1), (again.AsksCode, w.Tidepool.SignIns));
        Assert.NotNull(again.Indexer);

        w.Tidepool.Round = 2;
        await Check(w);
        Assert.Equal((2, TroubleKind.Code), (w.Tidepool.SignIns, (await w.See(tide.Id)).Trouble!.Kind));
        await Check(w);
        Assert.Equal(2, w.Tidepool.SignIns);
    }

    [Fact]
    public async Task A_refused_password_is_never_sent_again_without_a_person()
    {
        await using var w = await Start();
        var tide = await Tide(w);
        (w.Tidepool.Password, w.Tidepool.Round) = ("new one", 2);
        await Task.WhenAll(Check(w), Check(w), w.Releases.Search(Want(PastLives)));
        Assert.Equal((2, TroubleKind.SignIn), (w.Tidepool.SignIns, (await w.See(tide.Id)).Trouble!.Kind));

        // The site goes down while a person tests it. That is no reason to forget what was refused
        w.Tidepool.Down = true;
        Assert.Equal("down", (await w.Nora.Send("POST", $"/api/indexers/{tide.Id}/test", Draft("file")).Read<TestResult>()).Problem!.Code);
        w.Tidepool.Down = false;
        Assert.Equal(TroubleKind.SignIn, (await w.See(tide.Id)).Trouble!.Kind);

        await using var again = await Start(w);
        for (var n = 0; n < 3; n++)
        {
            again.Clock.Now += TimeSpan.FromHours(13);
            await Check(again);
            await again.Round();
            await again.Releases.Search(Want(PastLives));
        }

        Assert.Equal(2, w.Tidepool.SignIns);
        Assert.Equal($"/indexers/{tide.Id}", Assert.Single(await Look(again)).Path);
        Assert.NotNull((await again.Nora.Send("POST", $"/api/indexers/{tide.Id}/test", Draft("file", user: "mira", password: "new one")).Read<TestResult>()).Indexer);
        await Check(again);
        Assert.Equal((3, HealthLevel.Fine), (w.Tidepool.SignIns, Assert.Single(await Look(again)).Level));
    }

    [Fact]
    public async Task An_old_search_does_not_bring_back_an_old_password()
    {
        await using var w = await Start();
        var tide = await Tide(w);
        var book = w.App.Services.GetRequiredService<Book>();
        var row = (await book.Rows(default)).Single();
        var (web, site) = book.Door(row, book.Open(row), 0);

        w.Tidepool.Password = "new one";
        Assert.NotNull((await w.Nora.Send("POST", $"/api/indexers/{tide.Id}/test", Draft("file", user: "mira", password: "new one")).Read<TestResult>()).Indexer);
        await book.Note([new(row.Id, web, site, 3, 100, null)]);
        await book.Note([new(row.Id, web, site, 0, 100, new SiteTrouble(TroubleKind.SignIn, "refused"))]);
        Assert.Equal("new one", book.Open((await book.Rows(default)).Single()).Password);
        Assert.Null((await w.See(tide.Id)).Trouble);
    }

    [Fact]
    public async Task A_check_of_nCore_goes_on_with_the_visit()
    {
        await using var w = await Start();
        await w.Add(Draft("ncore", user: "Nora77", password: "right"));
        await Check(w);
        Assert.Equal(1, w.MadeNCore.SignIns);
        Assert.Equal((false, HealthLevel.Fine), Assert.Single(await Look(w)) is var l ? (l.Off, l.Level) : default);
    }

    [Fact]
    public async Task Forgets_everything_when_a_backup_is_restored()
    {
        await using var w = await Start();
        await w.Add(Draft("ncore", user: "Nora77", password: "right"));
        var good = await w.Newznab();
        var offer = (await w.Releases.Search(Want(PastLives))).Offers[0];
        Assert.Equal("tv", (await w.Nora.Send("GET", "/api/quality").Read<QualitySettings>()).Movies);
        Assert.True(w.App.Services.GetRequiredService<NCore>().SignedIn);
        Assert.Equal(5, w.App.Services.GetRequiredService<Book>().LeastSeeds(good.Id));

        // What a restore does: the database has other things in it, and nobody was told what
        await w.App.With(async s =>
        {
            var settings = s.GetRequiredService<Settings>();
            var taste = await settings.Get<Taste>();
            taste.Movies = "best";
            await settings.Save(taste);
            await s.GetRequiredService<Db>().Set<Indexer>().ExecuteUpdateAsync(u => u.SetProperty(i => i.LeastSeeds, 9));
            await s.GetRequiredService<Bus>().Say(new DataRestored());
            return 0;
        });

        Assert.Equal("best", (await w.Nora.Send("GET", "/api/quality").Read<QualitySettings>()).Movies);
        Assert.False(w.App.Services.GetRequiredService<NCore>().SignedIn);
        Assert.Equal(9, w.App.Services.GetRequiredService<Book>().LeastSeeds(good.Id));
        Assert.Equal("offer-gone", (await Assert.ThrowsAsync<Problem>(() => w.Releases.Fetch(offer.Id))).Code);
    }
}
