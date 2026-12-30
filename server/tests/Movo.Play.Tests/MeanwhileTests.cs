using System.Net;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>What comes while somebody watches: subtitles that movo finds, and the small pictures. The film goes on.</summary>
public sealed class MeanwhileTests
{
    static readonly PlaySubtitle English = new("in-2", "English", "English", false, false, false, "/x"), Drawn = new("in-3", "French", "French, pictures", false, false, true, null), German = new("by-1", "German", "German", false, false, false, "/y");

    static PlayFind Of(string code, string name, bool reads = false, FindState state = FindState.Missing) => new(new(code, name), reads, state, null);

    /// <summary>A service that lacks what a test says.</summary>
    sealed class Service : ISubtitles
    {
        public IReadOnlyList<PlayFind>? Lacks { get; set; } = [Of("hu", "Hungarian", true), Of("en", "English"), Of("de", "German"), Of("fr", "French")];
        public (string Title, int? Season, int? Episode, string Who)? Asked { get; private set; }
        public bool Breaks { get; set; }

        public Task<IReadOnlyDictionary<string, string>?> Behind(string titleId, IReadOnlyCollection<string> personIds, bool now, CancellationToken cancel = default) => Task.FromResult<IReadOnlyDictionary<string, string>?>(new Dictionary<string, string>());
        public Task<IReadOnlyDictionary<string, SubtitleLack>> Lacking(Caller who, CancellationToken cancel = default) => Task.FromResult<IReadOnlyDictionary<string, SubtitleLack>>(new Dictionary<string, SubtitleLack>());

        public Task<IReadOnlyList<PlayFind>?> Finds(string titleId, int? season, int? episode, Caller who, CancellationToken cancel = default)
        {
            Asked = (titleId, season, episode, who.Name);
            return Breaks ? throw new InvalidOperationException("It broke.") : Task.FromResult(Lacks);
        }
    }

    static async Task<(Theatre Home, Service Service, HttpClient Nora)> Begin()
    {
        var service = new Service();
        var home = await Open(s => s.AddSingleton<ISubtitles>(service));
        home.Engine.Subtitles = [English, Drawn];
        return (home, service, await home.App.SignIn("Nora"));
    }

    static Task<PlayStart> Now(HttpClient who, string id) => who.GetAsync($"/api/play/{id}").Read<PlayStart>();

    [Fact]
    public async Task Only_languages_without_words_are_offered_and_pictures_are_no_words()
    {
        var (home, service, nora) = await Begin();
        await using var _ = home;
        var film = await home.Start(nora, Film);
        Assert.Equal(["hu", "de", "fr"], film.Finds!.Select(f => f.Language.Code));
        Assert.Equal((Film, null, null, "Nora"), service.Asked);
        await home.Start(nora, Horses, 2, 3);
        Assert.Equal((Horses, 2, 3, "Nora"), service.Asked);
        // Nobody looks for subtitles here, or this person may not ask
        service.Lacks = null;
        Assert.Null((await home.Start(nora, Film)).Finds);
    }

    [Fact]
    public async Task What_is_found_comes_into_the_same_film_and_is_marked_as_new()
    {
        var (home, service, nora) = await Begin();
        await using var _ = home;
        var film = await home.Start(nora, Film, from: 600);
        Assert.All(film.Subtitles, s => Assert.False(s.Fresh));
        await Fine(nora.Send("PUT", $"/api/play/{film.Id}/place", new PlayPlace(700, true)));
        service.Lacks = [Of("hu", "Hungarian", true), Of("de", "German", false, FindState.Looking)];
        Assert.Equal(FindState.Looking, (await Now(nora, film.Id)).Finds!.Single(f => f.Language.Code == "de").State);

        home.Engine.Subtitles = [English, Drawn, German];
        var now = await Now(nora, film.Id);
        Assert.Equal(["hu"], now.Finds!.Select(f => f.Language.Code));
        Assert.Equal([("in-2", false), ("in-3", false), ("by-1", true)], now.Subtitles.Select(s => (s.Id, s.Fresh)));
        // Nothing began again, and movo doesn't choose them by itself
        Assert.Equal((film.Id, film.Url, film.Subtitle, 700d, 0), (now.Id, now.Url, now.Subtitle, now.From, home.Engine.Changed));
        now = await nora.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Subtitle: "by-1")).Read<PlayStart>();
        Assert.Equal(("by-1", 0), (now.Subtitle, home.Engine.Changed));
        Assert.True(now.Subtitles.Single(s => s.Id == "by-1").Fresh);
        // Next time they are part of the film, and movo remembers that this person reads them
        var next = await home.Start(nora, Film);
        Assert.Equal(("by-1", false), (next.Subtitle, next.Subtitles.Any(s => s.Fresh)));

        // Somebody removes them while the film runs
        home.Engine.Subtitles = [English, Drawn];
        Assert.Null((await Now(nora, next.Id)).Subtitle);
    }

    [Fact]
    public async Task Small_pictures_come_later_too()
    {
        var (home, _, nora) = await Begin();
        await using var _1 = home;
        var film = await home.Start(nora, Film);
        Assert.Null(film.Strip);
        var strip = new PlayStrip(film.Url.Replace("film.mp4", "strip", StringComparison.Ordinal), 10, 320, 180, 5, 5, 600);
        home.Engine.Draw(film.Id, strip);
        Assert.Equal(strip, (await Now(nora, film.Id)).Strip);
    }

    [Fact]
    public async Task A_film_never_fails_because_of_its_subtitles()
    {
        var (home, service, nora) = await Begin();
        await using var _ = home;
        service.Breaks = true;
        var film = await home.Start(nora, Film);
        Assert.Null(film.Finds);
        Assert.Null((await Now(nora, film.Id)).Finds);
    }

    [Fact]
    public async Task What_has_ended_says_so_and_nobody_sees_what_somebody_else_watches()
    {
        var (home, _, nora) = await Begin();
        await using var _1 = home;
        var film = await home.Start(nora, Film);
        var olga = await home.App.SignIn("Olga", Role.Owner);
        Assert.Equal(HttpStatusCode.NotFound, (await olga.GetAsync($"/api/play/{film.Id}")).StatusCode);
        await Fine(nora.Send("DELETE", $"/api/play/{film.Id}"));
        Assert.Equal(HttpStatusCode.NotFound, (await nora.GetAsync($"/api/play/{film.Id}")).StatusCode);
        Assert.Equal("This isn't playing any more. Press Watch again.", (await nora.GetAsync($"/api/play/{film.Id}").Problem()).Message);

        // The engine lost it, for example because movo was started again in between
        film = await home.Start(nora, Film);
        await home.Engine.End(film.Id);
        Assert.Equal(HttpStatusCode.NotFound, (await nora.GetAsync($"/api/play/{film.Id}")).StatusCode);
    }
}
