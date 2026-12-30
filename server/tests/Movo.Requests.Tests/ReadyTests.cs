using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Requests.Tests;

/// <summary>"Ready to watch" also says what each of them can read, and never waits long for it.</summary>
public class ReadyTests
{
    sealed class Words : ISubtitles
    {
        public Func<IReadOnlyCollection<string>, bool, IReadOnlyDictionary<string, string>?> Says { get; set; } = (_, _) => new Dictionary<string, string>();
        public int Asked { get; private set; }
        public Task<IReadOnlyDictionary<string, string>?> Behind(string titleId, IReadOnlyCollection<string> personIds, bool now, CancellationToken cancel = default) { Asked++; return Task.FromResult(Says(personIds, now)); }
        public Task<IReadOnlyDictionary<string, SubtitleLack>> Lacking(Caller who, CancellationToken cancel = default) => throw new NotSupportedException();
        public Task<IReadOnlyList<PlayFind>?> Finds(string titleId, int? season, int? episode, Caller who, CancellationToken cancel = default) => throw new NotSupportedException();
    }

    static async Task<(House, Words)> Landed(Func<IReadOnlyCollection<string>, bool, IReadOnlyDictionary<string, string>?> says)
    {
        var words = new Words { Says = says };
        var h = await House.Open(s => s.AddSingleton<ISubtitles>(words));
        var id = await h.Ask(h.Aron, "m-666277");
        await h.Ask(h.Lili, "m-666277");
        await h.Nora.Send("POST", $"/api/requests/{id}/approve").Read<string>();
        await h.Settle();
        await h.Land(h.Downloads.Started.Single());
        await h.Step(3);
        return (h, words);
    }

    static List<(string, string, string)> Told(House h) => [.. h.Told(NoteKind.Ready).Select(n => (n.Text, n.Short!, string.Join(' ', n.To.Order()))).Order()];

    [Fact]
    public async Task Each_hears_what_is_there_for_them()
    {
        var (h, _) = await Landed((_, _) => new Dictionary<string, string> { ["aron"] = ", with Hungarian subtitles" });
        await using var house = h;
        Assert.Equal([("Past Lives is ready to watch", "Ready to watch", "lili"), ("Past Lives is ready to watch, with Hungarian subtitles", "Ready to watch, with Hungarian subtitles", "aron")], Told(h));
    }

    [Fact]
    public async Task While_movo_looks_it_waits_and_after_two_minutes_it_says_what_it_knows()
    {
        var (h, words) = await Landed((_, now) => now ? new Dictionary<string, string> { ["aron"] = ". Hungarian subtitles come later" } : null);
        await using var house = h;
        Assert.Empty(Told(h));
        for (var i = 0; i < 20; i++) { h.Clock.Now += TimeSpan.FromSeconds(3); await h.Step(); }
        Assert.Empty(Told(h));
        Assert.InRange(words.Asked, 15, 30);
        // movo stops and starts in between, and nobody is forgotten
        h.Restart();
        for (var i = 0; i < 25; i++) { h.Clock.Now += TimeSpan.FromSeconds(3); await h.Step(); }
        Assert.Equal([("Past Lives is ready to watch", "Ready to watch", "lili"), ("Past Lives is ready to watch. Hungarian subtitles come later", "Ready to watch. Hungarian subtitles come later", "aron")], Told(h));
    }

    [Fact]
    public async Task Whatever_is_wrong_with_the_subtitles_the_film_is_told()
    {
        var (h, _) = await Landed((_, _) => throw new InvalidOperationException("broken"));
        await using var house = h;
        Assert.Equal([("Past Lives is ready to watch", "Ready to watch", "aron lili")], Told(h));
    }

    [Fact]
    public async Task Who_asked_and_who_follows_are_the_ones_it_is_for()
    {
        var (h, _) = await Landed((_, _) => new Dictionary<string, string>());
        await using var house = h;
        var requests = h.App.Services.GetRequiredService<IRequests>();
        Assert.Equal(["aron", "lili"], (await requests.Askers(["m-666277", "m-496243"]))["m-666277"].Order());
        await h.Mate.Send("PUT", "/api/requests/title/s-95480/follow", new FollowChange(null, true)).Read<string>();
        Assert.Equal(["mate"], (await requests.Askers(["s-95480"]))["s-95480"]);
        // A line in its history changes nothing else about the request
        var id = (await h.Db(db => Task.FromResult(db.Set<Request>().Single().Id)));
        var before = await h.Request(id);
        await requests.Log("m-666277", "Hungarian subtitles found, made for this copy", "Hungarian subtitles found, made for this copy");
        await h.Run();
        var after = await h.Request(id);
        Assert.Equal((before.State, before.DoneAt, before.Steps.Count + 1), (after.State, after.DoneAt, after.Steps.Count));
        Assert.Single(h.Told(NoteKind.Ready));
        await requests.Log("m-1", "x", "x");
    }
}
