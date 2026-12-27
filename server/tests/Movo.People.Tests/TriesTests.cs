using Movo.Contracts;
using Movo.Fakes;
using Movo.People;

namespace Movo.Tests;

public class TriesTests
{
    [Fact]
    public async Task A_name_longer_than_any_real_one_is_answered_like_a_name_nobody_has()
    {
        await using var home = await Home.Open();
        await home.Owner();
        async Task<(int, string)> Say(string name)
        {
            var answer = await home.From().Send("POST", "/api/session", new SignInForm(name, "not the password"));
            return ((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
        }

        var nobody = await Say("Somebody Else");
        foreach (var name in new[] { new string('n', 60_000), "Nóra" + new string(' ', 60_000) + "x", new string('n', 60_000) + "@example.com" }) Assert.Equal(nobody, await Say(name));
        Assert.Equal((200, ""), await Forgot(home, "Somebody Else"));
        Assert.Equal((200, ""), await Forgot(home, new string('n', 60_000)));
    }

    static async Task<(int, string)> Forgot(Home home, string name)
    {
        var answer = await home.From("203.0.113.9").Send("POST", "/api/password/forgot", new ForgotForm(name));
        return ((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
    }

    [Fact]
    public void What_somebody_typed_is_never_kept_and_long_names_still_count_apart()
    {
        var tries = new Tries(new Clock());
        var (start, short_) = (new string('n', 60_000), "signs in nora");
        var (one, other) = ($"signs in {start}a", $"signs in {start}b");
        for (var i = 0; i < 10; i++) tries.Take(one, 10);
        tries.Take(short_, 10);
        Assert.False(tries.Allows(one, 10));
        Assert.Equal((0, 10, 9), (tries.Left(one, 10), tries.Left(other, 10), tries.Left(short_, 10)));
        Assert.True(tries.Allows(other, 10));

        Assert.Equal(3, tries.Kept.Count);
        Assert.All(tries.Kept, key => { Assert.Equal(64, key.Length); Assert.DoesNotContain("n", key); });
    }

    [Fact]
    public void Nobody_can_push_out_the_count_of_somebody_else()
    {
        var clock = new Clock();
        var tries = new Tries(clock);
        for (var i = 0; i < 10; i++) tries.Take("signs in nora", 10);
        for (var i = 0; i < 60_000; i++) tries.Allows($"signs in {i}", 10);
        Assert.InRange(tries.Kept.Count, Tries.Room, Tries.Room + 256);
        Assert.All(tries.Kept, key => Assert.InRange(key.Length, 1, 64));
        Assert.False(tries.Allows("signs in nora", 10));

        // Somebody who got in only takes back their own from a count they share
        var full = Enumerable.Range(100_000, 5000).Select(i => $"signs in {i}").First(who => !tries.Allows(who, 10));
        tries.Forget(full);
        Assert.Equal(1, tries.Left(full, 10));

        clock.Now += TimeSpan.FromMinutes(16);
        Assert.True(tries.Allows("signs in nora", 10));
        Assert.Single(tries.Kept);
    }
}
