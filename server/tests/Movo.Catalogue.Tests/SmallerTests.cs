using System.Buffers.Binary;
using System.IO.Compression;
using System.Net;
using System.Text;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Catalogue.Tests;

/// <summary>The pictures get smaller when it's quiet. Nobody waits for it, and nobody gets one they can't open.</summary>
public class SmallerTests
{
    internal const string Chrome = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8", OlderApp = "image/*,*/*;q=0.8";

    internal static string Folder(Home home) => home.App.Services.GetRequiredService<DataFolder>().In("art");
    internal static string[] Lies(Home home) => [.. Directory.GetFiles(Folder(home)).Select(f => Path.GetFileName(f)!).Order(StringComparer.Ordinal)];
    static Smaller Worker(Home home) => ActivatorUtilities.CreateInstance<Smaller>(home.App.Services, NullLogger<Smaller>.Instance);
    internal static Task Round(Home home, Smaller? worker = null) => home.App.With(async s => { await (worker ?? Worker(home)).Once(s, default); return true; });

    /// <summary>Nobody has asked for it for so long.</summary>
    internal static void Rest(Home home, string name, double days) => File.SetLastAccessTimeUtc(Path.Combine(Folder(home), name), DateTime.UtcNow.AddDays(-days));

    internal static async Task<(HttpStatusCode Code, string? Type, string? Tag)> Ask(HttpClient who, string at, string? opens)
    {
        using var ask = new HttpRequestMessage(HttpMethod.Get, "/api/art/" + at);
        if (opens is not null) ask.Headers.Add("Accept", opens);
        using var got = await who.SendAsync(ask);
        if (got.IsSuccessStatusCode) Assert.Contains("Accept", got.Headers.Vary);
        return (got.StatusCode, got.Content.Headers.ContentType?.MediaType, got.Headers.ETag?.Tag.Trim('"'));
    }

    internal static string Name(Home home, string start) => Lies(home).Single(n => n.StartsWith(start, StringComparison.Ordinal) && n.EndsWith(".png", StringComparison.Ordinal));

    [Fact]
    public async Task A_picture_is_shown_at_once_and_smaller_later_to_whoever_can_open_it()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var first = await Ask(aron, "m-101/poster", Chrome);
        var name = Name(home, "w500-");
        Assert.Equal((HttpStatusCode.OK, "image/png", name), first);

        await Round(home);
        Assert.Equal([name, name + ".avif"], Lies(home));
        Assert.Equal((HttpStatusCode.OK, "image/avif", name + ".avif"), await Ask(aron, "m-101/poster", Chrome));
        // Whoever doesn't say it by its name gets what everybody can open
        foreach (var other in new[] { OlderApp, "*/*", null, "image/avif;q=0, image/*" }) Assert.Equal((HttpStatusCode.OK, "image/png", name), await Ask(aron, "m-101/poster", other));

        // The browser has the one from before and asks whether it is still right
        using var again = new HttpRequestMessage(HttpMethod.Get, "/api/art/m-101/poster") { Headers = { { "Accept", Chrome }, { "If-None-Match", $"\"{name}\"" } } };
        using var changed = await aron.SendAsync(again);
        Assert.Equal((HttpStatusCode.OK, TestPress.Small.Length), (changed.StatusCode, (await changed.Content.ReadAsByteArrayAsync()).Length));
    }

    [Fact]
    public async Task What_TMDB_sent_goes_after_a_day_and_comes_back_for_an_older_app()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        await Ask(aron, "m-101/backdrop?size=large", Chrome);
        var name = Name(home, "original-");
        var came = DateTime.UtcNow.AddDays(-100);
        File.SetLastWriteTimeUtc(Path.Combine(Folder(home), name), came);
        Rest(home, name, 3);
        await Round(home);
        // It took over how old it is and when it was last wanted. That movo read it doesn't count
        Assert.All(Directory.GetFiles(Folder(home)), f => Assert.Equal((-100, -3), (Math.Round((File.GetLastWriteTimeUtc(f) - DateTime.UtcNow).TotalDays), Math.Round((File.GetLastAccessTimeUtc(f) - DateTime.UtcNow).TotalDays))));
        await Round(home);
        Assert.Equal([name + ".avif"], Lies(home));

        home.Tmdb.Down = true;
        Assert.Equal("image/avif", (await Ask(aron, "m-101/backdrop?size=large", Chrome)).Type);
        home.Tmdb.Down = false;
        Assert.Equal("image/png", (await Ask(aron, "m-101/backdrop?size=large", OlderApp)).Type);
        await Round(home);
        Assert.Equal([name, name + ".avif"], Lies(home));
        Rest(home, name, 1.1);
        await Round(home);
        Assert.Equal([name + ".avif"], Lies(home));
        Assert.Single(home.Press.Asked);
    }

    [Fact]
    public async Task Names_stay_see_through_and_small_pictures_of_episodes_stay_as_they_are()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        foreach (var at in new[] { "m-103/lettering", "s-201/1/2" }) await Ask(aron, at, Chrome);
        await Round(home);
        var (letters, still) = (Name(home, "original-l-103"), Name(home, "w300-"));
        Assert.Equal([letters + ".webp"], home.Press.Asked);
        Assert.Equal((HttpStatusCode.OK, "image/webp", letters + ".webp"), await Ask(aron, "m-103/lettering", Chrome));
        Assert.Equal("image/png", (await Ask(aron, "m-103/lettering", "image/avif")).Type);
        Assert.Equal((HttpStatusCode.OK, "image/png", still), await Ask(aron, "s-201/1/2", Chrome));
    }

    [Fact]
    public async Task A_small_face_comes_in_the_small_size()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        var who = (await aron.Send("GET", "/api/titles/m-101").Read<TitleView>()).People.First(p => p.HasPicture == true).Id;
        Assert.StartsWith("w185-", (await Ask(aron, $"person/{who}?size=small", Chrome)).Tag);
        Assert.StartsWith("h632-", (await Ask(aron, $"person/{who}", Chrome)).Tag);
        await Round(home);
        Assert.Equal(2, home.Press.Asked.Count);
        Assert.Equal("image/avif", (await Ask(aron, $"person/{who}?size=small", Chrome)).Type);
    }

    [Fact]
    public async Task One_that_does_not_get_smaller_is_tried_once_and_when_somebody_watches_it_stops()
    {
        await using var home = await Home.Start();
        var aron = await home.App.SignIn("Aron");
        await Ask(aron, "m-101/poster", Chrome);
        await Ask(aron, "m-103/poster", Chrome);
        home.Press.Says = Pressed.Later;
        await Round(home);
        Assert.Single(home.Press.Asked);
        Assert.Equal(2, Lies(home).Length);

        // The one that was wanted last comes first
        Rest(home, Name(home, "w500-p-101"), 0.5);
        home.Press.Asked.Clear();
        home.Press.Says = Pressed.Same;
        await Round(home);
        Assert.Equal(["103", "101"], home.Press.Asked.Select(n => n.Split('-')[2][..3]));
        await Round(home);
        await home.Restart();
        await Round(home);
        Assert.Equal(2, home.Press.Asked.Count);
        Assert.Equal("image/png", (await Ask(aron = await home.App.SignIn("Aron"), "m-101/poster", Chrome)).Type);

        // A broken one waits for the next start of movo
        await Ask(aron, "m-105/poster", Chrome);
        home.Press.Says = Pressed.Broken;
        var worker = Worker(home);
        for (var i = 0; i < 3; i++) await Round(home, worker);
        Assert.Equal(3, home.Press.Asked.Count);
    }

    [Fact]
    public async Task One_setting_takes_all_of_it_back()
    {
        await using var home = await Home.Start(true, "--Pictures:Smaller=false");
        var aron = await home.App.SignIn("Aron");
        await Ask(aron, "m-101/poster", Chrome);
        await Round(home);
        Assert.Empty(home.Press.Asked);
        // As it looks when it was on until now
        var name = Name(home, "w500-");
        File.Move(Path.Combine(Folder(home), name), Path.Combine(Folder(home), name + ".avif"));
        Assert.Equal((HttpStatusCode.OK, "image/png", name), await Ask(aron, "m-101/poster", Chrome));
        home.App.Services.GetRequiredService<Art>().Sweep();
        Assert.Equal([name], Lies(home));
    }

    [Fact]
    public async Task The_wall_beside_the_sign_in_opens_in_every_browser()
    {
        await using var home = await Home.Start();
        await home.App.SignIn("Nora", Role.Owner);
        var wall = home.App.Services.GetRequiredService<DoorWall>();
        await wall.Hang(default);
        await Round(home);
        foreach (var name in Lies(home)) Rest(home, name, 1.5);
        // Once an hour it looks whether everything hangs
        await wall.Hang(default);
        await Round(home);
        home.Tmdb.Down = true;
        var all = await home.App.Browser().Send("GET", "/api/art/door").Read<List<PosterView>>();
        Assert.Equal(12, all.Count);
        foreach (var p in all) Assert.Equal(("image/avif", "image/png"), ((await Ask(home.App.Browser(), $"{p.Id}/poster", Chrome)).Type, (await Ask(home.App.Browser(), $"{p.Id}/poster", OlderApp)).Type));
    }

    [Fact]
    public async Task A_letter_gets_a_picture_every_mailbox_opens()
    {
        await using var home = await Home.Start();
        var all = home.App.Services.GetRequiredService<ICatalogue>();
        await all.Poster("m-101");
        await Round(home);
        Rest(home, Name(home, "w500-"), 2);
        await Round(home);
        Assert.EndsWith(".avif", await all.Cover("m-101"));
        Assert.EndsWith(".png", await all.Poster("m-101"));
    }

    // ---------- Colours ----------

    static byte[] Two(int n) => [(byte)(n >> 8), (byte)n];
    static byte[] Four(int n) { var b = new byte[4]; BinaryPrimitives.WriteInt32BigEndian(b, n); return b; }

    /// <summary>A colour profile that only has a name, in the older or the newer way of writing it.</summary>
    static byte[] Profile(string name, bool newer = false)
    {
        byte[] text = newer
            ? [.. "mluc"u8, .. Four(0), .. Four(1), .. Four(12), .. "enUS"u8, .. Four(name.Length * 2), .. Four(28), .. Encoding.BigEndianUnicode.GetBytes(name)]
            : [.. "desc"u8, .. Four(0), .. Four(name.Length + 1), .. Encoding.ASCII.GetBytes(name), 0];
        return [.. new byte[128], .. Four(2), .. "cprt"u8, .. Four(0), .. Four(0), .. "desc"u8, .. Four(156), .. Four(text.Length), .. text];
    }

    static byte[] Part(byte kind, params byte[] body) => [0xFF, kind, .. Two(body.Length + 2), .. body];
    static byte[] Icc(byte[] profile) => Part(0xE2, [.. "ICC_PROFILE\0"u8, 1, 1, .. profile]);
    static byte[] Jpeg(int colours, params byte[][] more) => [0xFF, 0xD8, .. Part(0xE0, [.. "JFIF\0"u8, 1, 1, 0, 0, 1, 0, 1, 0, 0]), .. more.SelectMany(m => m), .. Part(0xC2, [8, 0, 9, 0, 6, (byte)colours, .. new byte[colours * 3]]), .. Part(0xDA, 1, 1, 0, 0, 63, 0), 1, 2, 3, 0xFF, 0xD9];

    static byte[] Png(byte[]? profile = null, bool alpha = false, bool hole = false)
    {
        var plain = FakeTmdb.Png(1, 1, new byte[alpha ? 5 : 4], alpha);
        byte[] Chunk(string kind, byte[] body) => [.. Four(body.Length), .. Encoding.ASCII.GetBytes(kind), .. body, 0, 0, 0, 0];
        using var packed = new MemoryStream();
        if (profile is not null) using (var zip = new ZLibStream(packed, CompressionLevel.Fastest, true)) zip.Write(profile);
        return [.. plain[..33], .. profile is null ? [] : Chunk("iCCP", [.. "A name\0"u8, 0, .. packed.ToArray()]), .. hole ? Chunk("tRNS", new byte[6]) : [], .. plain[33..]];
    }

    [Fact]
    public void Only_pictures_in_the_colours_of_a_screen_are_changed()
    {
        Assert.True(Art.Look(Jpeg(3)) is (false, 6, 9));
        foreach (var fine in new[] { Jpeg(3), Jpeg(1), Jpeg(3, Icc(Profile("sRGB IEC61966-2.1"))), Jpeg(3, Icc(Profile("c2"))), Jpeg(3, Icc(Profile("sRGB built-in", true))), Jpeg(3, Part(0xEE, [.. "Adobe"u8, 0, 100, 0, 0, 0, 0, 1])), Png(), Png(Profile("sRGB")) })
            Assert.Equal((true, false), Smaller.Colours(fine));
        foreach (var other in new[] { Jpeg(4), Jpeg(3, Icc(Profile("Display P3", true))), Jpeg(3, Icc(Profile("Adobe RGB (1998)"))), Jpeg(3, Part(0xEE, [.. "Adobe"u8, 0, 100, 0, 0, 0, 0, 0])), Jpeg(3, Icc(new byte[200])), Jpeg(3, Icc([1, 2, 3])), Png(Profile("Display P3")), Png(new byte[90]) })
            Assert.False(Smaller.Colours(other).Usual);
        Assert.Equal((true, true), Smaller.Colours(Png(alpha: true)));
        Assert.Equal((true, true), Smaller.Colours(Png(hole: true)));
    }

    /// <summary>These files come from outside. Whatever is wrong with one, movo leaves it alone and goes on.</summary>
    [Fact]
    public void A_damaged_file_is_never_changed_and_never_stops_movo()
    {
        var chance = new Random(5);
        foreach (var whole in new[] { Jpeg(3, Icc(Profile("sRGB"))), Jpeg(3, Icc(Profile("sRGB", true))), Png(Profile("sRGB")) })
        {
            for (var n = 0; n < whole.Length; n++) Smaller.Colours(whole.AsSpan(0, n));
            for (var n = 0; n < 5000; n++)
            {
                var hurt = whole.ToArray();
                for (var k = 0; k < 4; k++) hurt[chance.Next(hurt.Length)] = (byte)chance.Next(256);
                Smaller.Colours(hurt);
            }
        }

        Assert.False(Smaller.Colours([]).Usual);
        Assert.False(Smaller.Colours(Jpeg(3).AsSpan(0, 30)).Usual);
    }
}
