using System.Diagnostics;
using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;

namespace Movo.Catalogue.Tests;

/// <summary>IMDb's daily file: when movo asks for it, what may take the place of the one it has, and what a page shows of it.</summary>
public sealed class ImdbTests
{
    static Score? Of(TitleView t) => t.Scores.SingleOrDefault(s => s.From is ScoreFrom.Imdb);
    static double Made(int id, int day = 1) => FakeImdb.Score(FakeTmdb.Titles.Single(t => t.Id == id), day);

    [Fact]
    public async Task The_first_page_somebody_opens_makes_movo_get_the_file_and_waits_for_nothing()
    {
        await using var fair = await Fair.Start();
        var nudged = 0;
        fair.File.Soon = () => nudged++;
        // Nobody has opened anything and there is no library, so there is nothing to ask for
        await fair.Look();
        Assert.Empty(fair.Imdb.Asked);
        Assert.Equal((ScoresState.Waiting, 0), ((await fair.View()).Imdb.State, nudged));

        var first = await fair.Page("m-101");
        // Until then TMDB's own stands in
        Assert.Equal([new Score(ScoreFrom.Tmdb, 7.8, 10, 6200, "https://www.themoviedb.org/movie/101")], first.Scores);
        Assert.Empty(first.ScoreCredits);
        await fair.Page("m-102");
        Assert.Equal(1, nudged);
        Assert.Empty(fair.Imdb.Asked);

        await fair.Look();
        Assert.Equal("", Assert.Single(fair.Imdb.Asked));
        Assert.Contains("titles", fair.Told.Topics);
        var page = await fair.Page("m-101");
        Assert.Equal([new Score(ScoreFrom.Imdb, Made(101), 10, 6200 * 3 + 1, "https://www.imdb.com/title/tt9000101/")], page.Scores);
        // The words IMDb asks for, to the letter
        Assert.Equal(["Information courtesy of IMDb (https://www.imdb.com). Used with permission."], page.ScoreCredits);
        Assert.Equal(Made(201), Of(await fair.Page("s-201"))!.Value);
        // Nobody has rated it yet
        Assert.Empty((await fair.Page("m-130")).Scores);

        var view = (await fair.View()).Imdb;
        Assert.Equal((true, ScoresState.Fine, (string?)null, fair.Clock.Now, new DateTimeOffset(2026, 12, 1, 0, 34, 28, TimeSpan.Zero)), (view.On, view.State, view.Says, view.LookedAt!.Value, view.MadeAt!.Value));
        Assert.Equal(new FileInfo(fair.Scores).Length, view.Bytes);
        Assert.Equal(FakeTmdb.Titles.Count(t => t.Votes > 0) + 2, view.Titles);
        // It says nothing about the home
        Assert.Equal("media-client/0.1", Assert.Single(fair.Imdb.Agents));
    }

    [Fact]
    public async Task A_library_is_reason_enough_and_the_database_stays_as_it_was()
    {
        await using var fair = await Fair.Start();
        await fair.Rows(async db => { db.Add(new HeldTitle { TitleId = "m-101", Kind = TitleKind.Movie, Name = "The Quiet Harbor", AddedAt = fair.Clock.Now, FoundAt = fair.Clock.Now }); return await db.SaveChangesAsync(); });
        await fair.Look();
        Assert.Single(fair.Imdb.Asked);
        Assert.True(File.Exists(fair.Scores));
        // A backup is the database and the keys, so none of it goes along
        Assert.Equal(0, await fair.Rows(db => db.Set<Answer>().CountAsync()));
        Assert.Empty(Directory.GetFiles(Path.Combine(fair.Data, "keys"), "*imdb*"));
    }

    /// <summary>The home is one hour ahead, so noon in the world is 13:00 there.</summary>
    [Fact]
    public async Task Asks_once_a_day_at_its_own_minute_of_the_night()
    {
        await using var fair = await Fair.Start();
        Assert.InRange(fair.File.Quiet, TimeSpan.FromHours(2), TimeSpan.FromHours(6));
        fair.File.Quiet = new(3, 17, 0);
        await fair.Page("m-101");
        await fair.Look();

        async Task<int> At(int day, int hour, int minute)
        {
            fair.Clock.Now = new(2026, 12, day, hour, minute, 0, TimeSpan.FromHours(1));
            await fair.Look();
            return fair.Imdb.Asked.Count;
        }

        Assert.Equal(1, await At(28, 23, 59));
        Assert.Equal(1, await At(29, 3, 16));
        Assert.Equal(2, await At(29, 3, 17));
        // It had this one already, and says so with the tag it got
        Assert.Equal("\"made-up-1\"", fair.Imdb.Asked.Last());
        Assert.Equal(fair.Clock.Now, (await fair.View()).Imdb.LookedAt);
        Assert.Equal(Made(101), Of(await fair.Page("m-101"))!.Value);
        Assert.Equal(2, await At(29, 23, 0));

        // Off during the night, and on again in the evening
        fair.Imdb.Day = 2;
        var heard = fair.Told.Of("titles");
        Assert.Equal(3, await At(30, 19, 0));
        Assert.Equal(heard + 1, fair.Told.Of("titles"));
        Assert.Equal(Made(101, 2), Of(await fair.Page("m-101"))!.Value);
        Assert.Equal(4, await At(31, 4, 0));
        Assert.Equal(heard + 1, fair.Told.Of("titles"));

        // A computer whose clock was wrong for a while
        fair.Clock.Now = fair.Clock.Now.AddYears(-1);
        await fair.Look();
        Assert.Equal(5, fair.Imdb.Asked.Count);
    }

    // ---------- What may not take the place of a good file ----------

    static byte[] Good => FakeImdb.Pack(FakeImdb.Text(2));
    static string Many(int titles) => FakeImdb.Head + string.Concat(Enumerable.Range(1, titles).Select(i => $"tt{i:0000000}\t5.0\t9\n"));

    static async Task Whole(HttpContext c, byte[] file, long? says = null)
    {
        c.Response.ContentLength = says ?? file.Length;
        await c.Response.Body.WriteAsync(file);
        await c.Response.Body.FlushAsync();
        if (says > file.Length) c.Abort();
    }

    /// <summary>Sends this, and then nothing more until movo has had enough.</summary>
    static async Task Slowly(HttpContext c, ReadOnlyMemory<byte> begins, long says)
    {
        c.Response.ContentLength = says;
        await c.Response.Body.WriteAsync(begins);
        await c.Response.Body.FlushAsync();
        await Task.Delay(Timeout.Infinite, c.RequestAborted).ContinueWith(_ => { }, TaskScheduler.Default);
    }

    /// <summary>The same line without end, and small on the way.</summary>
    static async Task Bomb(HttpContext c)
    {
        await using var zip = new System.IO.Compression.GZipStream(c.Response.Body, System.IO.Compression.CompressionLevel.Fastest);
        await zip.WriteAsync(Encoding.UTF8.GetBytes(FakeImdb.Head));
        var line = Encoding.UTF8.GetBytes(string.Concat(Enumerable.Repeat("tt0000001\t5.0\t9\n", 60_000)));
        try { for (var i = 0; i < 400; i++) await zip.WriteAsync(line, c.RequestAborted); }
        catch (Exception e) when (e is OperationCanceledException or IOException) { }
    }

    /// <summary>What is wrong with it, what the owner reads, and in how many hours movo asks again.</summary>
    [Theory]
    [InlineData("a page", "broken or cut off", 24)]
    [InlineData("nothing", "almost nothing", 24)]
    [InlineData("cut off", "broken or cut off", 24)]
    [InlineData("cut off before the end", "broken or cut off", 24)]
    [InlineData("one byte wrong", "broken or cut off", 24)]
    [InlineData("another form", "another form", 24)]
    [InlineData("only broken lines", "another form", 24)]
    [InlineData("too many broken lines", "another form", 24)]
    [InlineData("a line without end", "another form", 24)]
    [InlineData("only the first line", "almost nothing", 24)]
    [InlineData("less than half", "almost nothing", 24)]
    [InlineData("says it is huge", "far too big", 24)]
    [InlineData("unpacks to more and more", "far too big", 24)]
    [InlineData("elsewhere", "the number 302", 24)]
    [InlineData("not found", "the number 404", 24)]
    [InlineData("the line breaks", "doesn't answer", 1)]
    [InlineData("down", "doesn't answer", 1)]
    [InlineData("busy", "doesn't answer", 1)]
    public async Task What_is_wrong_never_takes_the_place_of_what_was_good(string what, string says, int hours)
    {
        await using var fair = await Fair.Start();
        fair.File.Quiet = TimeSpan.FromHours(3);
        await fair.Page("m-101");
        await fair.Look();
        var good = await File.ReadAllBytesAsync(fair.Scores);

        fair.Imdb.Instead = c => what switch
        {
            "a page" => Whole(c, "<html>Service notice</html>"u8.ToArray()),
            "nothing" => Whole(c, []),
            "cut off" => Whole(c, Good[..(Good.Length / 2)]),
            "cut off before the end" => Whole(c, Good[..^5]),
            "one byte wrong" => Whole(c, [.. Good[..60], (byte)(Good[60] ^ 0x55), .. Good[61..]]),
            "another form" => Whole(c, FakeImdb.Pack("id\tscore\n1\t5\n")),
            "only broken lines" => Whole(c, FakeImdb.Pack(FakeImdb.Head + string.Concat(Enumerable.Repeat("what is this\n", 500)))),
            "too many broken lines" => Whole(c, FakeImdb.Pack(Many(500) + string.Concat(Enumerable.Repeat("tt1\tgood\tmany\n", 100)))),
            "a line without end" => Whole(c, FakeImdb.Pack(FakeImdb.Head + new string('t', 3_000_000))),
            "only the first line" => Whole(c, FakeImdb.Pack(FakeImdb.Head)),
            "less than half" => Whole(c, FakeImdb.Pack(Many(8))),
            "says it is huge" => Slowly(c, Good, 900_000_000),
            "unpacks to more and more" => Bomb(c),
            "elsewhere" => Task.Run(() => c.Response.Redirect(fair.ElsewhereAt)),
            "not found" => Task.Run(() => c.Response.StatusCode = 404),
            "the line breaks" => Whole(c, Good[..(Good.Length / 2)], Good.Length),
            "busy" => Task.Run(() => c.Response.StatusCode = 429),
            _ => Task.Run(() => c.Response.StatusCode = 500),
        };
        fair.Clock.Now = fair.Clock.Now.AddDays(1);
        await fair.Look();
        Assert.Equal(2, fair.Imdb.Asked.Count);
        Assert.Equal(good, await File.ReadAllBytesAsync(fair.Scores));
        Assert.False(File.Exists($"{fair.Scores}.new"));
        Assert.Empty(fair.Elsewhere);
        Assert.Equal(Made(101), Of(await fair.Page("m-101"))!.Value);
        var view = (await fair.View()).Imdb;
        Assert.Equal(ScoresState.Away, view.State);
        Assert.Contains(says, view.Says);
        Assert.DoesNotContain("—", view.Says);

        // Not again before it is time, and then everything is well
        fair.Clock.Now = fair.Clock.Now.AddHours(hours).AddMinutes(-1);
        await fair.Look();
        Assert.Equal(2, fair.Imdb.Asked.Count);
        (fair.Imdb.Instead, fair.Imdb.Day) = (null, 2);
        fair.Clock.Now = fair.Clock.Now.AddMinutes(1);
        await fair.Look();
        Assert.Equal(3, fair.Imdb.Asked.Count);
        Assert.Equal((ScoresState.Fine, (string?)null), ((await fair.View()).Imdb.State, (await fair.View()).Imdb.Says));
        Assert.Equal(Made(101, 2), Of(await fair.Page("m-101"))!.Value);
    }

    [Fact]
    public async Task Old_scores_say_how_old_they_are()
    {
        await using var fair = await Fair.Start();
        await fair.Page("m-101");
        await fair.Look();
        var since = fair.Clock.Now;
        fair.Imdb.Down = true;
        foreach (var (days, old) in new[] { (1, false), (3, false), (4, true), (400, true) })
        {
            fair.Clock.Now = since.AddDays(days);
            await fair.Look();
            Assert.Equal(old ? since : null, Of(await fair.Page("m-101"))!.OldSince);
        }
    }

    [Fact]
    public async Task A_broken_line_takes_out_only_itself()
    {
        await using var fair = await Fair.Start();
        string[] odd = ["", "tt", "tt\t5.0\t9", "nm0000001\t5.0\t9", "tt9000101", "tt9000102\t\t9", "tt9000103\t11.0\t9", "tt9000104\t0.0\t9", "tt9000105\t-3\t9", "tt9000106\tNaN\t9", "tt9000107\t5.0\t0", "tt9000108\t5.0\t-1", "tt9000109\t5.0\tmany", "tt99999999999999999999\t5.0\t9", "tt0\t5.0\t9", "tt9000110\\N\t\\N\t\\N", "tt9000111\t5,0\t9", "tt9000112\t5.0 \t9", "\0\0\0\0", new string('x', 3000)];
        // The good ones: more columns than today, as Windows ends its lines, the same one twice, more votes than there are people, the largest number, and the last line without an end
        var good = "tt9000115\t8.8\t100\tsomething new\r\ntt9000116\t9.1\t7\ntt9000116\t9.1\t7\ntt9000117\t1.0\t4000000000\ntt4294967295\t10.0\t5\ntt9000118\t2.3\t6";
        fair.Imdb.Instead = c => Whole(c, FakeImdb.Pack(Many(1000) + string.Join('\n', odd) + '\n' + good));
        await fair.Page("m-101");
        await fair.Look();
        Assert.Equal((ScoresState.Fine, 1005), ((await fair.View()).Imdb.State, (await fair.View()).Imdb.Titles));
        Assert.Equal((8.8, 100), (Of(await fair.Page("m-115"))!.Value, Of(await fair.Page("m-115"))!.Votes));
        Assert.Equal((9.1, 7), (Of(await fair.Page("m-116"))!.Value, Of(await fair.Page("m-116"))!.Votes));
        Assert.Equal(2.3, Of(await fair.Page("m-118"))!.Value);
        Assert.Equal((1, (1 << 25) - 1), (fair.File.Of("tt9000117")!.Value, fair.File.Of("tt9000117")!.Votes));
        Assert.Equal((10, 5), (fair.File.Of("tt4294967295")!.Value, fair.File.Of("tt4294967295")!.Votes));
        Assert.Equal(5, fair.File.Of("tt0000001")!.Value);
        Assert.Equal(5, fair.File.Of("tt1000")!.Value);
        foreach (var id in new[] { null, "", "tt", "tt0", "tt9000101", "tt9000103", "tt0001001", "nm0000001", "tt-1", "tt+1", "tt 1", "tt4294967296", "1000" }) Assert.Null(fair.File.Of(id));
    }

    /// <summary>More titles than there are, in no order at all.</summary>
    [Fact]
    public async Task A_file_of_three_million_titles_is_read_quickly_and_searched_at_once()
    {
        await using var fair = await Fair.Start();
        const int titles = 3_000_000;
        var packed = await Task.Run(() =>
        {
            using var to = new MemoryStream();
            using (var zip = new System.IO.Compression.GZipStream(to, System.IO.Compression.CompressionLevel.Fastest, true))
            {
                using var text = new StreamWriter(zip, new UTF8Encoding(false), 1 << 16);
                text.Write(FakeImdb.Head);
                // A step that shares no divisor with the count comes by every number once
                for (long i = 0, n = 1; i < titles; i++, n = (n + 1_234_577) % titles) text.Write($"tt{n * 7 + 1:0000000}\t{1 + n % 9}.{n % 10}\t{n + 1}\n");
            }

            return to.ToArray();
        });
        fair.Imdb.Instead = c => Whole(c, packed);
        await fair.Page("m-101");
        var clock = Stopwatch.StartNew();
        await fair.Look();
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(30), $"It took {clock.Elapsed.TotalSeconds:0.0} s");
        Assert.Equal(titles, (await fair.View()).Imdb.Titles);
        Assert.Equal(256 + titles * 8L, new FileInfo(fair.Scores).Length);
        clock.Restart();
        for (long n = 0; n < titles; n += 3001)
        {
            var found = fair.File.Of($"tt{n * 7 + 1:0000000}")!;
            Assert.Equal((Math.Round(1 + n % 9 + n % 10 / 10.0, 1), (int)n + 1), (found.Value, found.Votes));
            Assert.Null(fair.File.Of($"tt{n * 7 + 2:0000000}"));
        }

        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(4), $"2,000 titles took {clock.ElapsedMilliseconds} ms");
    }

    [Fact]
    public async Task Two_at_once_are_one_question()
    {
        await using var fair = await Fair.Start();
        await fair.Page("m-101");
        await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => fair.Look()));
        Assert.Single(fair.Imdb.Asked);
        // People go on reading while a new one comes in
        for (var day = 2; day < 6; day++)
        {
            (fair.Clock.Now, fair.Imdb.Day) = (fair.Clock.Now.AddDays(1), day);
            var look = Task.Run(() => fair.Look());
            do Assert.InRange(fair.File.Of("tt9000101")!.Value, Made(101, day - 1), Made(101, day)); while (!look.IsCompleted);
            await look;
        }

        Assert.Equal(Made(101, 5), fair.File.Of("tt9000101")!.Value);
    }

    [Fact]
    public async Task A_restart_in_the_middle_of_it_costs_nothing()
    {
        await using var fair = await Fair.Start();
        await fair.Page("m-101");
        await fair.Look();
        var half = new TaskCompletionSource();
        fair.Imdb.Instead = c => { var sent = Slowly(c, Good.AsMemory(0, Good.Length / 2), Good.Length); half.SetResult(); return sent; };
        fair.Clock.Now = fair.Clock.Now.AddDays(1);
        using var stop = new CancellationTokenSource();
        var look = fair.Look(stop.Token);
        await half.Task;
        await stop.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => look.WaitAsync(TimeSpan.FromSeconds(30)));

        // And as if the power had failed while it was written
        await fair.Restart(() => File.WriteAllText($"{fair.Scores}.new", "half of it"));
        Assert.Equal(Made(101), Of(await fair.Page("m-101"))!.Value);
        (fair.Imdb.Instead, fair.Imdb.Day) = (null, 2);
        await fair.Look();
        Assert.Equal(Made(101, 2), Of(await fair.Page("m-101"))!.Value);
        Assert.False(File.Exists($"{fair.Scores}.new"));

        // Nothing new since, so the next start doesn't ask again
        var asked = fair.Imdb.Asked.Count;
        await fair.Restart();
        await fair.Page("m-101");
        await fair.Look();
        Assert.Equal(asked, fair.Imdb.Asked.Count);
    }

    [Theory]
    [InlineData("empty")]
    [InlineData("short")]
    [InlineData("other")]
    public async Task A_file_that_was_damaged_on_the_disk_is_got_again(string how)
    {
        await using var fair = await Fair.Start();
        await fair.Page("m-101");
        await fair.Look();
        var good = await File.ReadAllBytesAsync(fair.Scores);
        await fair.Restart(() => File.WriteAllBytes(fair.Scores, how switch { "empty" => [], "short" => good[..^20], _ => new byte[good.Length] }));
        Assert.Null(Of(await fair.Page("m-101")));
        Assert.Equal(ScoresState.Waiting, (await fair.View()).Imdb.State);
        await fair.Look();
        // Without a good one there is no tag to ask with
        Assert.Equal("", fair.Imdb.Asked.Last());
        Assert.Equal(good, await File.ReadAllBytesAsync(fair.Scores));
    }

    [Fact]
    public async Task A_data_folder_that_cannot_be_written_is_said_and_mended()
    {
        if (OperatingSystem.IsWindows()) return;
        await using var fair = await Fair.Start();
        await fair.Page("m-101");
        Directory.CreateDirectory($"{fair.Scores}.new");
        await fair.Look();
        Assert.Contains("can't write", (await fair.View()).Imdb.Says);
        Directory.Delete($"{fair.Scores}.new");
        fair.Clock.Now = fair.Clock.Now.AddHours(1);
        await fair.Look();
        Assert.Equal(Made(101), Of(await fair.Page("m-101"))!.Value);
    }

    [Fact]
    public async Task The_switch_turns_it_off_and_on()
    {
        await using var fair = await Fair.Start();
        var nora = await fair.Nora();
        var off = await nora.Send("PUT", "/api/catalogue/scores", new ScoresSwitch(false, null)).Read<ScoresView>();
        Assert.Equal((false, ScoresState.Off, true), (off.Imdb.On, off.Imdb.State, off.Omdb.On));
        await fair.Page("m-101");
        await fair.Look();
        Assert.Empty(fair.Imdb.Asked);

        var nudged = 0;
        fair.File.Soon = () => nudged++;
        Assert.True((await nora.Send("PUT", "/api/catalogue/scores", new ScoresSwitch(true, null)).Read<ScoresView>()).Imdb.On);
        Assert.Equal(1, nudged);
        await fair.Page("m-101");
        await fair.Look();
        Assert.NotNull(Of(await fair.Page("m-101")));

        // Off again: nothing is shown and nothing is asked. On once more on the same day costs no new download
        await nora.Send("PUT", "/api/catalogue/scores", new ScoresSwitch(false, null)).Read<ScoresView>();
        Assert.Null(Of(await fair.Page("m-101")));
        await nora.Send("PUT", "/api/catalogue/scores", new ScoresSwitch(true, null)).Read<ScoresView>();
        await fair.Look();
        Assert.NotNull(Of(await fair.Page("m-101")));
        Assert.Single(fair.Imdb.Asked);
    }
}
