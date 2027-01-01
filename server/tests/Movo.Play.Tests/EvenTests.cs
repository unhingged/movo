using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using static Movo.Play.Tests.Theatre;

namespace Movo.Play.Tests;

/// <summary>Even sound: who hears of it, and for how long movo remembers it.</summary>
public sealed class EvenTests
{
    static readonly PlayScreen Knows = Theatre.Screen with { Evens = true };

    static Task<PlayStart> Start(HttpClient who, string title, PlayScreen? screen = null) => who.Send("POST", "/api/play", new PlayAsk(title, screen ?? Knows)).Read<PlayStart>();
    static Task<PlayStart> Set(HttpClient who, PlayStart film, PlayEven even) => who.Send("PUT", $"/api/play/{film.Id}", new PlayChange { Even = even }).Read<PlayStart>();

    [Fact]
    public async Task It_is_remembered_for_every_film_on_this_device_and_nowhere_else()
    {
        await using var home = await Open();
        var (tv, phone, bela) = (await home.App.SignIn("Nora"), await home.App.SignIn("Nora"), await home.App.SignIn("Bela"));
        var film = await Start(tv, Film);
        Assert.Equal(PlayEven.Off, film.Even);
        Assert.Equal(PlayEven.Lot, (await Set(tv, film, PlayEven.Lot)).Even);
        Assert.Equal(PlayEven.Lot, home.Engine.Open[film.Id].Wish.Even);
        // Another film, and the second change goes over the first
        Assert.Equal(PlayEven.Lot, (await Start(tv, Other)).Even);
        await Set(tv, film, PlayEven.Little);
        Assert.Equal(PlayEven.Little, (await Start(tv, Horses)).Even);
        Assert.Equal((PlayEven.Off, PlayEven.Off), ((await Start(phone, Film)).Even, (await Start(bela, Film)).Even));
        // Another sound or a smaller picture changes nothing about it
        Assert.Equal(PlayEven.Little, (await tv.Send("PUT", $"/api/play/{film.Id}", new PlayChange(Most: 3000)).Read<PlayStart>()).Even);
        await Set(tv, film, PlayEven.Off);
        Assert.Equal(PlayEven.Off, (await Start(tv, Film)).Even);
    }

    /// <summary>Byte for byte what an app from before would send and read.</summary>
    [Fact]
    public async Task An_app_from_before_neither_hears_of_it_nor_loses_it()
    {
        await using var home = await Open();
        var nora = await home.App.SignIn("Nora");
        await Set(nora, await Start(nora, Film), PlayEven.Lot);
        var ask = $$"""{"titleId":"{{Film}}","screen":{"kind":"appleTv","containers":["mp4"],"video":[{"codec":"hevc","bits":10,"height":2160}],"hdr":[],"sound":[{"codec":"eac3","channels":8}]} }""";
        using var answer = await nora.PostAsync("/api/play", new StringContent(ask, System.Text.Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.OK, answer.StatusCode);
        var said = await answer.Content.ReadAsStringAsync();
        Assert.DoesNotContain("\"even\"", said, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(PlayEven.Off, home.Engine.Open[System.Text.Json.JsonDocument.Parse(said).RootElement.GetProperty("id").GetString()!].Wish.Even);
        // What it asks for by mistake isn't remembered
        var old = await Start(nora, Film, Theatre.Screen);
        Assert.Null((await Set(nora, old, PlayEven.Little)).Even);
        Assert.Equal(PlayEven.Lot, (await Start(nora, Film)).Even);
    }

    [Fact]
    public async Task A_film_where_it_cannot_be_says_so_and_changes_nothing_for_the_next_one()
    {
        await using var home = await Open();
        home.Engine.Uneven.Add($"/media/Movies/{Other}.mkv");
        var nora = await home.App.SignIn("Nora");
        await Set(nora, await Start(nora, Film), PlayEven.Little);
        var film = await Start(nora, Other);
        Assert.Null(film.Even);
        Assert.Null((await Set(nora, film, PlayEven.Lot)).Even);
        Assert.Equal(PlayEven.Little, (await Start(nora, Film)).Even);
    }

    [Fact]
    public async Task It_goes_with_the_sign_in()
    {
        await using var home = await Open();
        var (nora, other) = (await home.App.SignIn("Nora"), await home.App.SignIn("Nora"));
        foreach (var who in new[] { nora, other }) await Set(who, await Start(who, Film), PlayEven.Little);
        async Task<int> Kept()
        {
            await using var db = await home.App.Services.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync();
            return await db.Set<EvenRow>().CountAsync();
        }

        Assert.Equal(2, await Kept());
        await Went(nora.Send("DELETE", "/api/session"));
        Assert.Equal(1, await Kept());
    }
}
