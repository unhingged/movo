using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Notify.Tests;

public class HealthTests
{
    sealed class Part : IHealth
    {
        public HealthLevel Level { get; set; } = HealthLevel.Broken;
        public int Checked { get; set; }
        public Task Check(CancellationToken cancel) { Checked++; return Task.CompletedTask; }
        public Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel) => Task.FromResult<IReadOnlyList<HealthLine>>([new("part", Level, "qBittorrent", "It doesn't answer.", "/settings/downloads", HealthGroup.Programs)]);
    }

    sealed class Space : IHealth { public Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel) => Task.FromResult<IReadOnlyList<HealthLine>>([new("space", HealthLevel.Fine, "Disk space", "Enough", null, HealthGroup.Files)]); }

    sealed class Breaks : IHealth { public Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel) => throw new InvalidOperationException("made up"); }
    sealed class Sleeps : IHealth { public async Task<IReadOnlyList<HealthLine>> Look(CancellationToken cancel) { await Task.Delay(Timeout.Infinite, cancel); return []; } }

    [Fact]
    public async Task The_groups_have_their_order_and_one_that_fails_hides_nothing()
    {
        var part = new Part();
        await using var home = await Home.Start(change: s => s.AddSingleton<IHealth>(part).AddScoped<IHealth, Breaks>().AddScoped<IHealth, Space>().AddScoped<IHealth, Sleeps>());
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var all = (await nora.Send("GET", "/api/health").Read<HealthView>()).Groups;
        Assert.Equal([HealthGroup.Files, HealthGroup.Programs, HealthGroup.Safety], all.Select(g => g.Group));
        Assert.Equal(["space", "part", "backup"], all.SelectMany(g => g.Lines).Select(l => l.Id));
        Assert.Equal(("No backup yet", "/backup"), (all[2].Lines[0].Title, all[2].Lines[0].Act!.Post));
        // An admin sees the same, without the button that only the owner may press
        var admin = (await (await home.App.SignIn("Aron", Role.Admin)).Send("GET", "/api/health").Read<HealthView>()).Groups;
        Assert.Null(admin[2].Lines[0].Act);
        home.Clock.Now = home.Clock.Now.AddMinutes(5);
        Assert.True((await nora.Send("POST", "/api/health/check").Read<HealthView>()).At >= home.Clock.Now);
        Assert.Equal(1, part.Checked);
    }

    [Fact]
    public async Task Who_runs_movo_hears_once_when_something_breaks()
    {
        var part = new Part();
        await using var home = await Home.Start(change: s => s.AddSingleton<IHealth>(part));
        var (nora, lili) = (await home.App.SignIn("Nora", Role.Owner), await home.App.SignIn("Lili"));
        Task<NotesView> Notes(HttpClient who) => who.Send("GET", "/api/notes").Read<NotesView>();
        await home.Run<Watch>();
        Assert.Empty((await Notes(nora)).Notes);
        await home.Run<Watch>();
        await home.Run<Watch>();
        Assert.Equal(("qBittorrent: It doesn't answer.", "/health"), (Assert.Single((await Notes(nora)).Notes).Text, (await Notes(nora)).Notes[0].Link));
        Assert.Empty((await Notes(lili)).Notes);
        part.Level = HealthLevel.Fine;
        await home.Run<Watch>();
        part.Level = HealthLevel.Broken;
        await home.Run<Watch>();
        await home.Run<Watch>();
        Assert.Equal(2, (await Notes(nora)).Notes.Count);
    }

    [Fact]
    public async Task The_address_from_outside_goes_into_links_until_it_is_switched_off()
    {
        await using var home = await Home.Start();
        var nora = await home.App.SignIn("Nora", Role.Owner);
        // The address the owner uses is one that works, so letters take it. Nobody types it
        nora.BaseAddress = new("http://192.168.1.20:6686");
        Assert.Equal("http://192.168.1.20:6686", (await nora.Send("GET", "/api/server").Read<ServerView>()).Home);
        Assert.Equal("address", (await nora.Send("PUT", "/api/server/outside", new OpenOutside(OutsideWay.Tailscale, "https://movo.example.com", true)).Problem()).Code);
        Assert.Equal("address", (await nora.Send("PUT", "/api/server/outside", new OpenOutside(OutsideWay.Domain, "http://movo.example.com", true)).Problem()).Code);
        Assert.Equal("address", (await nora.Send("PUT", "/api/server/outside", new OpenOutside(OutsideWay.Domain, "https://192.168.1.20", true)).Problem()).Code);
        var on = await nora.Send("PUT", "/api/server/outside", new OpenOutside(OutsideWay.Tailscale, "home.tail1234.ts.net", true)).Read<ServerView>();
        Assert.Equal(("http://home.tail1234.ts.net:6686", "http://192.168.1.20:6686"), (on.Outside, on.Home));
        Task<string?> Address() => home.App.With(async s => (await s.GetRequiredService<Settings>().Get<ServerInfo>()).Address);
        Assert.Equal("http://home.tail1234.ts.net:6686", await Address());
        Assert.Null((await nora.Send("DELETE", "/api/server/outside").Read<ServerView>()).Outside);
        Assert.Equal("http://192.168.1.20:6686", await Address());
        Assert.Equal([("Turned off from outside", "movo only answers at home"), ("Turned on from outside", "http://home.tail1234.ts.net:6686")], (await nora.Send("GET", "/api/server/history").Read<List<HappenedView>>()).Select(h => (h.Title, h.Text)));
    }

    [Fact]
    public async Task Checking_the_address_from_outside_notices_when_it_is_not_movo()
    {
        var there = "";
        await using var home = await Home.Start(change: s => s.AddHttpClient(Outside.Client).ConfigurePrimaryHttpMessageHandler(() => new Fake((_, _) => Fake.Say(there, type: "application/json"))));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        var open = new OpenOutside(OutsideWay.Domain, "https://movo.example.com", false);
        foreach (var other in new[] { "<html>", "[]", "{\"id\":\"another\"}" })
        {
            there = other;
            Assert.Equal("unreachable", (await nora.Send("PUT", "/api/server/outside", open).Problem()).Code);
        }

        there = await home.App.Browser().Send("GET", "/api/server/hello").Read<string>();
        Assert.Equal(OutsideWay.Domain, (await nora.Send("PUT", "/api/server/outside", open).Read<ServerView>()).Way);
    }

    [Theory]
    [InlineData("https", "https://home.tail1234.ts.net")]
    [InlineData("http", "http://home.tail1234.ts.net:6686")]
    public async Task A_name_in_Tailscale_works_with_and_without_https(string answers, string becomes)
    {
        var hello = "";
        await using var home = await Home.Start(change: s => s.AddHttpClient(Outside.Client).ConfigurePrimaryHttpMessageHandler(() => new Fake((ask, _) => ask.RequestUri!.Scheme == answers ? Fake.Say(hello, type: "application/json") : throw new HttpRequestException("made up"))));
        var nora = await home.App.SignIn("Nora", Role.Owner);
        await home.At("http://192.168.1.20:6686");
        hello = await home.App.Browser().Send("GET", "/api/server/hello").Read<string>();
        Assert.Equal(becomes, (await nora.Send("PUT", "/api/server/outside", new OpenOutside(OutsideWay.Tailscale, "home.tail1234.ts.net", false)).Read<ServerView>()).Outside);
    }
}
