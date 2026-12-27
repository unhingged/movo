using System.Net;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

public class PeopleTests
{
    sealed class Heard : IHandle<PersonJoined>, IHandle<PersonLeft>
    {
        public List<object> All { get; } = [];
        public Task Handle(PersonJoined happened, CancellationToken cancel) { All.Add(happened); return Task.CompletedTask; }
        public Task Handle(PersonLeft happened, CancellationToken cancel) { All.Add(happened); return Task.CompletedTask; }
    }

    static Task<PersonPage> Page(HttpClient by, string id) => by.Send("GET", $"/api/people/{id}").Read<PersonPage>();
    static async Task<string> Refused(Task<HttpResponseMessage> sent) => (await sent.Problem()).Code;

    [Fact]
    public async Task The_list_can_say_how_much_somebody_may_still_ask_for()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var ((lilis, lili), (_, mate)) = (await home.Join(nora, "Lili"), await home.Join(nora, "Máté"));
        var requests = (StandInRequests)home.App.Services.GetRequiredService<IRequests>();
        (requests.MayAsk[lili.Id], requests.MayAsk[mate.Id]) = (3, 9);
        await nora.Send("PUT", $"/api/people/{lili.Id}/asking", new AskingForm(false, new(5, LimitPer.Week))).Read<string>();
        // Only whoever has a limit is in it, and only people who run movo hear it
        Assert.Equal(new Dictionary<string, int> { [lili.Id] = 3 }, await nora.Send("GET", "/api/people/left").Read<Dictionary<string, int>>());
        Assert.Equal(HttpStatusCode.Forbidden, (await lilis.Send("GET", "/api/people/left")).StatusCode);
    }

    [Fact]
    public async Task Only_people_who_run_movo_see_the_household()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (lili, person) = await home.Join(nora, "Lili");
        foreach (var (method, path) in new[] { ("GET", "/api/people"), ("GET", $"/api/people/{person.Id}"), ("DELETE", $"/api/people/{person.Id}"), ("GET", "/api/invites"), ("POST", $"/api/people/{person.Id}/owner") })
        {
            Assert.Equal("not-allowed", await Refused(lili.Send(method, path)));
            Assert.Equal("signed-out", await Refused(home.From().Send(method, path)));
        }

        Assert.Equal(["Nóra", "Lili"], (await nora.Send("GET", "/api/people").Read<List<PersonView>>()).Select(p => p.Name));
        Assert.Equal("missing", await Refused(nora.Send("GET", "/api/people/nobody")));
    }

    [Fact]
    public async Task The_owner_decides_everything_but_their_own_role()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (lili, person) = await home.Join(nora, "Lili");
        var me = (await nora.Send("GET", "/api/me").Read<Me>()).Person!;

        await nora.Send("PUT", $"/api/people/{person.Id}/asking", new AskingForm(true, new(2, LimitPer.Month))).Read<string>();
        Assert.Equal((true, new Limit(2, LimitPer.Month)), (await Page(nora, person.Id)).Person is var p ? (p.SkipsApproval, p.Limit) : default);
        Assert.Equal("limit", await Refused(nora.Send("PUT", $"/api/people/{person.Id}/asking", new AskingForm(true, new(0, LimitPer.Week)))));

        // The new role counts in the very next question
        await nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(Role.Admin)).Read<string>();
        Assert.Equal(2, (await lili.Send("GET", "/api/people").Read<List<PersonView>>()).Count);
        Assert.True((await Page(nora, person.Id)).Person.SkipsApproval);
        Assert.Equal("role", await Refused(nora.Send("PUT", $"/api/people/{person.Id}/asking", new AskingForm(false, null))));

        // As in the prototype: another role changes nothing about how somebody asks, so a wrong press can be put right
        foreach (var role in new[] { Role.Viewer, Role.Member }) await nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(role)).Read<string>();
        Assert.Equal((true, new Limit(2, LimitPer.Month)), (await Page(nora, person.Id)).Person is var a ? (a.SkipsApproval, a.Limit) : default);
        Assert.Equal("not-allowed", await Refused(lili.Send("GET", "/api/people")));

        foreach (var role in new[] { Role.Admin, Role.Member }) Assert.Equal("not-allowed", await Refused(nora.Send("PUT", $"/api/people/{me.Id}/role", new RoleForm(role))));
        Assert.Equal("not-allowed", await Refused(nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(Role.Owner))));
        Assert.Equal("self", await Refused(nora.Send("DELETE", $"/api/people/{me.Id}")));
    }

    [Fact]
    public async Task An_admin_cannot_reach_the_owner_another_admin_or_themselves()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var owner = (await nora.Send("GET", "/api/me").Read<Me>()).Person!;
        var (adam, me) = await home.Join(nora, "Adam", Role.Admin);
        var (_, other) = await home.Join(nora, "Bori", Role.Admin);
        var (_, lili) = await home.Join(nora, "Lili");

        foreach (var id in new[] { owner.Id, me.Id, other.Id })
        {
            Assert.Equal("not-allowed", await Refused(adam.Send("PUT", $"/api/people/{id}/role", new RoleForm(Role.Member))));
            Assert.Equal("not-allowed", await Refused(adam.Send("PUT", $"/api/people/{id}/asking", new AskingForm(true, null))));
            Assert.Equal("not-allowed", await Refused(adam.Send("POST", $"/api/people/{id}/password")));
            Assert.Equal("not-allowed", await Refused(adam.Send("DELETE", $"/api/people/{id}/devices/any")));
            Assert.Equal("not-allowed", await Refused(adam.Send("POST", $"/api/people/{id}/owner")));
            Assert.False((await Page(adam, id)).May.Change);
        }

        foreach (var id in new[] { owner.Id, other.Id }) Assert.Equal("not-allowed", await Refused(adam.Send("DELETE", $"/api/people/{id}")));
        Assert.Empty((await Page(adam, owner.Id)).Devices);

        Assert.Equal([Role.Member, Role.Viewer], (await Page(adam, lili.Id)).May.Roles);
        Assert.Equal("not-allowed", await Refused(adam.Send("PUT", $"/api/people/{lili.Id}/role", new RoleForm(Role.Admin))));
        await adam.Send("PUT", $"/api/people/{lili.Id}/role", new RoleForm(Role.Viewer)).Read<string>();
        await adam.Send("DELETE", $"/api/people/{lili.Id}").Read<string>();
    }

    [Fact]
    public async Task Handing_movo_over_leaves_exactly_one_owner()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var old = (await nora.Send("GET", "/api/me").Read<Me>()).Person!;
        var (lili, person) = await home.Join(nora, "Lili");
        await nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(Role.Viewer)).Read<string>();
        Assert.False((await Page(nora, person.Id)).May.HandOver);
        Assert.Equal("role", await Refused(nora.Send("POST", $"/api/people/{person.Id}/owner")));
        await nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(Role.Member)).Read<string>();
        Assert.True((await Page(nora, person.Id)).May.HandOver);

        await nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(Role.Admin)).Read<string>();
        var forAdmin = await nora.Send("POST", "/api/invites", new InviteForm(Role.Admin, null, false, 1, home.Clock.Now.AddDays(1))).Read<InviteLink>();
        await nora.Send("POST", $"/api/people/{person.Id}/owner").Read<string>();

        Assert.Equal([Role.Admin, Role.Owner], (await lili.Send("GET", "/api/people").Read<List<PersonView>>()).Select(p => p.Role));
        Assert.Equal("not-allowed", await Refused(nora.Send("POST", $"/api/people/{person.Id}/owner")));
        Assert.Equal("not-allowed", await Refused(nora.Send("PUT", $"/api/people/{person.Id}/role", new RoleForm(Role.Member))));
        // An admin can't bring in another one with a link from before
        Assert.Equal("invite", await Refused(home.From().Send("POST", "/api/invites/join", new JoinForm(forAdmin.Secret, false, "Eve", Home.Good, null))));
        Assert.Equal("not-allowed", await Refused(nora.Send("POST", $"/api/invites/{forAdmin.Invite.Id}/undo", new SecretForm("any"))));
        await lili.Send("DELETE", $"/api/people/{old.Id}").Read<string>();
    }

    [Fact]
    public async Task Handing_over_twice_at_once_still_leaves_one_owner()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var ids = new List<string>();
        foreach (var name in new[] { "Adam", "Bori", "Cili", "Dani" }) ids.Add((await home.Join(nora, name, Role.Admin)).Person.Id);
        var answers = await Task.WhenAll(ids.Select(id => Task.Run(() => nora.Send("POST", $"/api/people/{id}/owner"))));
        Assert.Single(answers, a => a.IsSuccessStatusCode);
        Assert.Equal(1, await home.App.With(s => s.GetRequiredService<Db>().People.CountAsync(p => p.Role == Role.Owner)));
    }

    [Fact]
    public async Task Removing_somebody_ends_everything_of_theirs_and_says_so()
    {
        var heard = new Heard();
        await using var home = await Home.Open(s => s.AddSingleton<IHandle<PersonJoined>>(heard).AddSingleton<IHandle<PersonLeft>>(heard));
        var nora = await home.Owner();
        var (adam, person) = await home.Join(nora, "Adam", Role.Admin);
        var invite = await adam.Send("POST", "/api/invites", new InviteForm(Role.Member, null, false, 5, home.Clock.Now.AddDays(1))).Read<InviteLink>();
        var link = await nora.Send("POST", $"/api/people/{person.Id}/password").Read<PasswordLink>();

        await nora.Send("DELETE", $"/api/people/{person.Id}").Read<string>();
        Assert.Equal([new PersonJoined((await nora.Send("GET", "/api/me").Read<Me>()).Person!.Id), new PersonJoined(person.Id), new PersonLeft(person.Id)], heard.All);
        Assert.Equal("signed-out", await Refused(adam.Send("GET", "/api/account")));
        Assert.Equal("invite", await Refused(home.From().Send("POST", "/api/invites/join", new JoinForm(invite.Secret, false, "Adam again", Home.Good, null))));
        Assert.Equal("invite", await Refused(nora.Send("POST", $"/api/invites/{invite.Invite.Id}/undo", new SecretForm("any"))));
        Assert.Equal(PasswordLinkState.Gone, (await home.From().Send("POST", "/api/password/open", new SecretForm(link.Link.Split('#')[1])).Read<PasswordLinkOffer>()).State);
        Assert.Equal((1, 0), await home.App.With(async s => (await s.GetRequiredService<Db>().Sessions.CountAsync(), await s.GetRequiredService<Db>().Set<Movo.People.PasswordReset>().CountAsync())));
        Assert.Equal("missing", await Refused(nora.Send("DELETE", $"/api/people/{person.Id}")));
    }

    [Fact]
    public async Task Signing_out_one_of_somebody_elses_devices()
    {
        await using var home = await Home.Open();
        var nora = await home.Owner();
        var (lili, person) = await home.Join(nora, "Lili");
        var device = Assert.Single((await Page(nora, person.Id)).Devices);
        Assert.False(device.Here);
        // The device has to be that person's: the owner's own isn't on Lili's page
        var own = (await nora.Send("GET", "/api/account").Read<AccountView>()).Devices.Single();
        await nora.Send("DELETE", $"/api/people/{person.Id}/devices/{own.Id}").Read<string>();
        await nora.Send("GET", "/api/account").Read<AccountView>();
        await nora.Send("DELETE", $"/api/people/{person.Id}/devices/{device.Id}").Read<string>();
        Assert.Equal("signed-out", await Refused(lili.Send("GET", "/api/account")));
    }
}
