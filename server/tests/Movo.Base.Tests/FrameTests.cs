using Movo.Fakes;

namespace Movo.Base.Tests;

/// <summary>A trailer plays in YouTube's own player. That is the one thing from somewhere else a page of movo may show, and nobody may show a page of movo.</summary>
public class FrameTests
{
    [Fact]
    public async Task Only_the_player_for_trailers_may_be_framed()
    {
        await using var app = await TestApp.Start([]);
        foreach (var path in new[] { "/", "/api/me", "/title/m-101" })
        {
            using var answer = await app.Browser().GetAsync(path);
            var rules = answer.Headers.GetValues("Content-Security-Policy").Single().Split("; ").ToDictionary(r => r.Split(' ')[0], r => r[(r.IndexOf(' ', StringComparison.Ordinal) + 1)..]);
            Assert.Equal("https://www.youtube-nocookie.com", rules["frame-src"]);
            Assert.Equal(("'self'", "'none'", "'self' data:", "'none'"), (rules["default-src"], rules["frame-ancestors"], rules["img-src"], rules["base-uri"]));
            // A film that comes in pieces is put together in the page
            Assert.Equal(("'self' blob:", "'self' blob:"), (rules["media-src"], rules["worker-src"]));
            Assert.Single(rules, r => r.Value.Contains("://", StringComparison.Ordinal));
            Assert.DoesNotContain("script-src", rules.Keys);
            // The page itself goes on saying nothing about where somebody was. The frame has a rule of its own
            Assert.Equal("no-referrer", answer.Headers.GetValues("Referrer-Policy").Single());
        }
    }
}
