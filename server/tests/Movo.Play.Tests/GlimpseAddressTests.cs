using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>How a TV gets the short piece of a film.</summary>
public sealed class GlimpseAddressTests
{
    static readonly byte[] Piece = [.. Enumerable.Range(0, 5000).Select(i => (byte)i)];

    /// <summary>A movo that made one earlier for this title.</summary>
    static async Task<Theatre> With(string titleId)
    {
        var home = await Open();
        var folder = Directory.CreateDirectory(home.App.Services.GetRequiredService<DataFolder>().In("glimpses")).FullName;
        await File.WriteAllBytesAsync(Path.Combine(folder, titleId + ".mp4"), Piece);
        await File.WriteAllTextAsync(Path.Combine(folder, titleId + ".json"), JsonSerializer.Serialize(new Glimpses.Kept(GlimpseEnd.Made, "x", 8, 9, Piece.Length, 0, null), Json.Options));
        return home;
    }

    static async Task<HttpResponseMessage> Get(HttpClient who, string titleId, string? range = null, string? tag = null)
    {
        using var ask = new HttpRequestMessage(HttpMethod.Get, $"/api/art/glimpse/{titleId}");
        if (range is not null) ask.Headers.Add("Range", range);
        if (tag is not null) ask.Headers.Add("If-None-Match", tag);
        return await who.SendAsync(ask);
    }

    [Theory]
    [InlineData(Role.Owner)]
    [InlineData(Role.Member)]
    [InlineData(Role.Viewer)]
    public async Task Whoever_sees_the_picture_of_a_title_sees_its_piece(Role role)
    {
        await using var home = await With(Film);
        var who = await home.App.SignIn("Nora", role);
        using var whole = await Get(who, Film);
        Assert.Equal((HttpStatusCode.OK, "video/mp4", (long?)Piece.Length), (whole.StatusCode, whole.Content.Headers.ContentType?.MediaType, whole.Content.Headers.ContentLength));
        Assert.Equal(Piece, await whole.Content.ReadAsByteArrayAsync());
        Assert.Contains("private", whole.Headers.CacheControl!.ToString(), StringComparison.Ordinal);
        Assert.Equal(TimeSpan.FromDays(1), whole.Headers.CacheControl.MaxAge);

        // A player asks for parts, and nothing is sent twice
        using var part = await Get(who, Film, "bytes=100-199");
        Assert.Equal((HttpStatusCode.PartialContent, 100, 5000), (part.StatusCode, (int)part.Content.Headers.ContentLength!, (int)part.Content.Headers.ContentRange!.Length!));
        Assert.Equal(Piece[100..200], await part.Content.ReadAsByteArrayAsync());
        using var again = await Get(who, Film, tag: whole.Headers.ETag!.ToString());
        Assert.Equal(HttpStatusCode.NotModified, again.StatusCode);
    }

    [Fact]
    public async Task Only_titles_of_the_library_have_one_and_only_people_of_this_movo_get_it()
    {
        await using var home = await With(Film);
        var who = await home.App.SignIn("Nora");
        Assert.Equal(HttpStatusCode.Unauthorized, (await Get(home.App.Browser(), Film)).StatusCode);
        foreach (var none in new[] { Other, "m-1", "nothing", "..%2f..%2fmovo.db", "%2e%2e", $"{Film}.mp4" })
        {
            using var answer = await Get(who, none);
            Assert.True(answer.StatusCode is HttpStatusCode.NotFound, $"{none}: {answer.StatusCode}");
        }

        // The film left the library a minute ago, and its piece isn't cleared away yet
        home.Library.Holdings.TryRemove(Film, out _);
        Assert.Equal(HttpStatusCode.NotFound, (await Get(who, Film)).StatusCode);
    }

    [Fact]
    public async Task Seeing_a_piece_is_not_watching_the_film()
    {
        await using var home = await With(Film);
        var who = await home.App.SignIn("Nora");
        (await Get(who, Film)).Dispose();
        Assert.Empty(await Row(who));
        Assert.False((await Title(who, Film)).Watched);
        Assert.Empty(home.Engine.Open);
    }
}
