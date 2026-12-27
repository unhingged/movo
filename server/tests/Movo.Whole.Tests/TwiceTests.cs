using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Whole.Tests;

/// <summary>
/// The same thing for the first time, several times at the same moment: two tabs, a double click, two people. Whoever looks first and then adds breaks here.
/// Each answer is a yes or a sentence, never "movo couldn't do that", and afterwards it is there once.
/// </summary>
public sealed class TwiceTests
{
    static async Task<List<string>> AtOnce(IEnumerable<Func<Task<HttpResponseMessage>>> presses)
    {
        using var go = new SemaphoreSlim(0);
        var all = presses.Select(p => Task.Run(async () =>
        {
            await go.WaitAsync();
            using var answer = await p();
            return (int)answer.StatusCode >= 500 ? $"{answer.RequestMessage!.Method} {answer.RequestMessage.RequestUri!.PathAndQuery}: {(int)answer.StatusCode} {await answer.Content.ReadAsStringAsync()}" : "";
        })).ToList();
        go.Release(all.Count);
        return [.. (await Task.WhenAll(all)).Where(x => x.Length > 0).Distinct()];
    }

    static void Fine(List<string> broken) => Assert.True(broken.Count == 0, string.Join('\n', broken));

    [Fact]
    public async Task Somebody_chooses_what_reaches_them_in_two_tabs()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        await h.Nora.Send("PUT", "/api/notify/phones", new { on = true }).Json();
        List<string> broken = [];
        for (var i = 0; i < 8; i++)
        {
            var one = await h.Join($"Person {i}");
            var topics = (await one.Send("GET", "/api/notify/mine").Json()).GetProperty("choices").EnumerateArray().Select(c => c.Text("topic")!).Take(4).ToArray();
            broken.AddRange(await AtOnce([
                .. topics.Select(t => (Func<Task<HttpResponseMessage>>)(() => one.Send("PUT", "/api/notify/mine", new { choices = new[] { new { topic = t, movo = false, phone = false, email = false, always = false } } }))),
                () => one.Send("PUT", "/api/notify/mine", new { phoneOn = true }), () => one.Send("POST", "/api/notify/mine/topic")]));
        }

        Fine([.. broken.Distinct()]);
    }

    /// <summary>Two switches one right after the other are two calls that overlap. Neither may take the other one back.</summary>
    [Fact]
    public async Task No_switch_is_lost_when_two_are_pressed_together()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        await h.Nora.Send("PUT", "/api/notify/mine", new { own = false }).Json();
        var lost = 0;
        for (var i = 0; i < 10; i++)
        {
            var choices = (await h.Nora.Send("GET", "/api/notify/mine").Json()).GetProperty("choices").EnumerateArray().Where(c => c.TryGetProperty("always", out var a) && a.ValueKind is JsonValueKind.False).Select(c => (Topic: c.Text("topic")!, Movo: c.GetProperty("movo").GetBoolean())).Take(4).ToArray();
            Fine(await AtOnce(choices.Select(c => (Func<Task<HttpResponseMessage>>)(() => h.Nora.Send("PUT", "/api/notify/mine", new { choices = new[] { new { topic = c.Topic, movo = !c.Movo, phone = false, email = false, always = false } } })))));
            var now = (await h.Nora.Send("GET", "/api/notify/mine").Json()).GetProperty("choices").EnumerateArray().ToDictionary(c => c.Text("topic")!, c => c.GetProperty("movo").GetBoolean());
            lost += choices.Count(c => now[c.Topic] == c.Movo);
        }

        Assert.Equal(0, lost);
    }

    [Fact]
    public async Task The_tags_of_a_film_are_put_right_twice()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        var id = (await h.Nora.Send("POST", "/api/requests", new { titleId = "m-101" }).Json()).Text("requestId")!;
        await h.Until(id, "ready");
        var download = await h.Rows(db => db.Set<Downloads.Job>().Select(j => j.Id).FirstAsync());
        Fine(await AtOnce(Enumerable.Range(0, 5).Select(_ => (Func<Task<HttpResponseMessage>>)(() => h.Nora.Send("POST", $"/api/downloads/{download}/fix", new { tags = new[] { "1080p", "english", "family", "anime" } })))));
        Assert.Single(h.InLibrary, f => f.StartsWith("Movies/", StringComparison.Ordinal));
    }

    [Fact]
    public async Task Somebody_signs_in_twice_on_a_new_device()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        List<string> broken = [];
        for (var i = 0; i < 6; i++)
        {
            await h.Join($"Person {i}");
            var name = $"Person {i}";
            broken.AddRange(await AtOnce(Enumerable.Range(0, 5).Select(_ => (Func<Task<HttpResponseMessage>>)(() =>
            {
                var browser = h.From("192.168.1.40");
                browser.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/140.0");
                return browser.Send("POST", "/api/session", new { name, password = "another green sofa" });
            }))));
        }

        Fine([.. broken.Distinct()]);
    }

    [Fact]
    public async Task One_folder_is_added_twice()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        List<string> broken = [];
        for (var i = 0; i < 6; i++)
        {
            var path = Directory.CreateDirectory(Path.Combine(h.Movies, "..", $"More {i}")).FullName;
            broken.AddRange(await AtOnce(Enumerable.Range(0, 5).Select(_ => (Func<Task<HttpResponseMessage>>)(() => h.Nora.Send("POST", "/api/library/folders", new { path, kind = "movie" })))));
            Assert.Single((await h.Nora.Send("GET", "/api/library/folders").Json()).EnumerateArray(), f => f.Text("path") == path);
        }

        Fine([.. broken.Distinct()]);
    }

    [Fact]
    public async Task Two_people_say_which_film_it_is_while_the_library_is_looked_through()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        for (var i = 0; i < 8; i++)
        {
            Directory.CreateDirectory(Path.Combine(h.Movies, $"zz{i}"));
            using var file = File.Create(Path.Combine(h.Movies, $"zz{i}", $"holiday tape {i}.mkv"));
            file.SetLength(800_000_000);
        }

        await h.Nora.Send("POST", "/api/library/scan").Json();
        await h.Once<ScanLoop>();
        var sets = (await h.Nora.Send("GET", "/api/library/unsure").Json()).EnumerateArray().Select(s => s.Text("id")!).ToArray();
        Assert.Equal(8, sets.Length);
        List<string> broken = [];
        string[] titles = ["m-101", "m-106", "m-112"];
        for (var i = 0; i < sets.Length; i++)
        {
            var (set, title) = (sets[i], titles[i % 3]);
            await h.Nora.Send("POST", "/api/library/scan").Json();
            var scan = h.Once<ScanLoop>();
            broken.AddRange(await AtOnce(Enumerable.Range(0, 4).Select(_ => (Func<Task<HttpResponseMessage>>)(() => h.Nora.Send("PUT", $"/api/library/unsure/{set}", new { titleId = title })))));
            await scan;
        }

        Fine([.. broken.Distinct()]);
        Assert.Equal(8, await h.Rows(db => db.Set<HeldRow>().CountAsync(r => r.State == FileState.Held)));
    }

    /// <summary>Two people each make a quality of their own. Both have to be there afterwards.</summary>
    [Fact]
    public async Task Two_qualities_are_made_at_the_same_moment()
    {
        await using var h = await Whole.Open();
        await h.SetUp();
        Fine(await AtOnce(Enumerable.Range(1, 5).Select(i => (Func<Task<HttpResponseMessage>>)(() => h.Nora.Send("POST", "/api/quality/own", new { name = $"Mine {i}", resolutions = new[] { 1080 }, wantsHdr = false, movieBest = 8, movieMost = 20, episodeBest = 2, episodeMost = 5 })))));
        var all = (await h.Nora.Send("GET", "/api/quality").Json()).ToString();
        Assert.All(Enumerable.Range(1, 5), i => Assert.Contains($"Mine {i}", all));
    }
}
