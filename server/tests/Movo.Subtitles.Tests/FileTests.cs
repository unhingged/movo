using System.Text;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Subtitles.Tests;

/// <summary>The files beside the films: whole or not at all, never over somebody else's, and they go where their film goes.</summary>
public class FileTests
{
    sealed class PowerCut : Exception;

    static bool IsWhole(string path) => Text.Read(File.ReadAllBytes(path), Tongues.Need("hu")).Lines.Count == FakeWords.Lines("hu", Home.N(Home.Dune)).Count;

    /// <summary>The page of a title shows whether there are any. Nobody signed in to a service here, because this has nothing to do with one.</summary>
    [Fact]
    public async Task What_lies_beside_each_video_is_known_without_the_disk()
    {
        await using var h = await Home.Open(signIn: false);
        async Task<IReadOnlyDictionary<string, (bool Any, bool Sounds)>> Beside(string id) => await h.App.Services.GetRequiredService<ISubtitles>().Beside(id);
        var film = h.Film();
        var season = h.Season();
        Assert.Empty(await Beside(Home.Dune));

        File.WriteAllText(Home.Beside(film, ".en.sdh.srt"), "1\n00:00:01,000 --> 00:00:02,000\n[rain]\n");
        File.WriteAllText(Home.Beside(season[0], ".hu.srt"), "1\n00:00:01,000 --> 00:00:02,000\nEso\n");
        // Pictures of words, which movo can only show from inside a film
        File.WriteAllText(Home.Beside(season[1], ".en.sup"), "PG");
        // Only what is said in another language, and nobody can follow an episode with that
        File.WriteAllText(Home.Beside(season[2], ".en.forced.srt"), "1\n00:00:01,000 --> 00:00:02,000\nGood day\n");
        File.WriteAllText(Home.Beside(season[2], ".en.forced.sdh.srt"), "1\n00:00:01,000 --> 00:00:02,000\nGood day\n");
        await h.Round();
        Directory.Delete(h.Movies, true);
        Assert.Equal((true, true), Assert.Single(await Beside(Home.Dune)).Value);
        var episodes = await Beside(Home.Horses);
        Assert.Equal([(true, false), (false, false), (false, false)], season.Select(e => episodes[e]));
    }

    [Theory]
    [InlineData("noted")]
    [InlineData("half written")]
    [InlineData("written")]
    [InlineData("in place")]
    [InlineData("old one gone")]
    public async Task A_power_cut_while_saving_leaves_nothing_or_a_whole_file(string at)
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        h.Between.Cut = step => { if (step == at) throw new PowerCut(); };
        try { await h.Round(); } catch (PowerCut) { }
        Assert.True(!File.Exists(Home.Beside(film)) || IsWhole(Home.Beside(film)));
        await h.Restart();
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.True(IsWhole(Home.Beside(film)));
        Assert.Equal((SubtitleState.Here, SubtitleFit.Sure), ((await h.Piece()).State, (await h.Piece()).Fit));
        Assert.Single(await h.History());
        // It was counted before the power went, and isn't counted again
        Assert.Equal([1], h.Site.Counted);
    }

    [Theory]
    [InlineData("noted")]
    [InlineData("half written")]
    [InlineData("written")]
    [InlineData("in place")]
    [InlineData("old one gone")]
    public async Task A_power_cut_while_replacing_leaves_the_old_or_the_new_one_whole(string at)
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1);
        await h.Round();
        var old = File.ReadAllBytes(Home.Beside(film));
        h.Site.All.Add(h.Offer(3, print: film, lines: [.. FakeWords.Lines("hu", Home.N(Home.Dune)).Select(l => l with { Text = "Hogy van ez? Nem, az és egy." })]) with { Id = 2, Sounds = true });
        h.Site.All.RemoveAll(f => f.Id == 3);
        h.Between.Cut = step => { if (step == at) throw new PowerCut(); };
        h.Clock.Ahead += TimeSpan.FromDays(1.01);
        try { await h.Round(); } catch (PowerCut) { }
        Assert.All(h.Files.Where(f => f.EndsWith(".srt", StringComparison.Ordinal)), f => Assert.True(IsWhole(Path.Combine(Path.GetDirectoryName(film)!, f))));
        Assert.Contains(h.Files, f => f.EndsWith(".srt", StringComparison.Ordinal));
        await h.Restart();
        await h.Round();
        Assert.Equal(["Dune (2021).hu.sdh.srt"], h.Files);
        var last = (await h.History())[0];
        Assert.Equal("Replaced with better ones, made for this copy", last.Text);
        Assert.True((await h.Nora.Send("POST", $"/api/subtitles/history/{last.Id}/undo").Read<SubtitleChange>()).Undone);
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal(old, File.ReadAllBytes(Home.Beside(film)));
    }

    [Fact]
    public async Task A_power_cut_while_removing_loses_nothing()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        h.Between.Cut = step => { if (step == "removal noted") throw new PowerCut(); };
        await h.Nora.Send("DELETE", $"/api/subtitles/titles/{Home.Dune}/hu");
        await h.Restart();
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
    }

    [Theory]
    [InlineData("before")]
    [InlineData("during")]
    [InlineData("at the last moment")]
    public async Task Somebody_elses_file_is_never_written_over(string when)
    {
        await using var h = await Home.Open();
        var film = h.Film(say: false);
        h.Offer(1, print: film);
        void Put() => File.WriteAllText(Home.Beside(film), "somebody's own");
        if (when == "before") Put();
        if (when == "during") h.Site.Before = what => { if (what == "file") Put(); return Task.CompletedTask; };
        if (when == "at the last moment") h.Between.Cut = step => { if (step == "written") Put(); };
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Equal("somebody's own", File.ReadAllText(Home.Beside(film)));
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        h.Between.Cut = null;
        await h.After(TimeSpan.FromHours(2));
        Assert.Equal("somebody's own", File.ReadAllText(Home.Beside(film)));
        Assert.Equal((SubtitleState.Here, SubtitleFrom.Film), ((await h.Piece()).State, (await h.Piece()).From));
    }

    [Fact]
    public async Task A_file_somebody_worked_on_is_theirs_from_then_on()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1);
        await h.Round();
        File.AppendAllText(Home.Beside(film), "\n999\n01:30:00,000 --> 01:30:02,000\nMine\n");
        h.Offer(2, print: film);
        h.Arrived(Home.Dune);
        await h.After(TimeSpan.FromDays(1), 3);
        Assert.Contains("Mine", File.ReadAllText(Home.Beside(film)));
        Assert.Equal(SubtitleFrom.Film, (await h.Piece()).From);
    }

    [Fact]
    public async Task A_locked_folder_is_one_thing_to_do_and_costs_nothing_again()
    {
        if (OperatingSystem.IsWindows()) return;
        await using var h = await Home.Open();
        var films = h.Season(episodes: 3);
        for (var n = 1; n <= 3; n++) h.Offer(n, Home.Horses, print: films[n - 1], season: 1, episode: n, minutes: 50);
        var folder = Path.GetDirectoryName(films[0])!;
        File.SetUnixFileMode(folder, UnixFileMode.UserRead | UnixFileMode.UserExecute);
        await h.Round();
        Assert.Empty(h.Files);
        Assert.All((await h.Title(Home.Horses)).Languages.Single().Pieces, p => Assert.Equal(SubtitleState.NotSaved, p.State));
        var need = Assert.Single(await h.Nora.Send("GET", "/api/subtitles/needs").Read<List<SubtitleNeed>>());
        Assert.Equal((SubtitleNeedKind.Folder, 1, h.Series), (need.Kind, need.Titles, need.Path));
        Assert.Equal((h.Series, 1), (await h.Nora.Send("GET", "/api/subtitles/settings").Read<SubtitleSettings>()).Locked.Select(l => (l.Path, l.Titles)).Single());
        Assert.Contains(await h.App.Services.GetServices<IHealth>().Single(x => x is Health).Look(), l => l is { Level: HealthLevel.Broken, Title: "movo can't save subtitles" });
        await h.After(TimeSpan.FromHours(1), 3);
        Assert.Equal(3, h.Site.Counted.Count);
        File.SetUnixFileMode(folder, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        Assert.Empty((await h.Nora.Send("POST", "/api/subtitles/folders/check").Read<SubtitleSettings>()).Locked);
        Assert.Equal(3, h.Files.Count);
        Assert.Equal(3, h.Site.Counted.Count);
        Assert.Empty(await h.Nora.Send("GET", "/api/subtitles/needs").Read<List<SubtitleNeed>>());
    }

    [Theory]
    [InlineData("subtitles")]
    [InlineData("download")]
    [InlineData("file")]
    public async Task A_film_that_goes_in_between_gets_nothing(string when)
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        h.Site.Before = what =>
        {
            if (what != when || !Directory.Exists(Path.GetDirectoryName(film))) return Task.CompletedTask;
            Directory.Delete(Path.GetDirectoryName(film)!, true);
            h.Library.Holdings.TryRemove(Home.Dune, out _);
            return Task.CompletedTask;
        };
        await h.Round();
        await h.After(TimeSpan.FromHours(2), 2);
        Assert.Empty(h.Files);
        Assert.False(Directory.Exists(Path.GetDirectoryName(film)));
        Assert.Equal(0, await h.Rows(db => db.Set<PieceRow>().CountAsync()));
        Assert.Equal(0, await h.Rows(db => db.Set<FileRow>().CountAsync()));
    }

    // ---------- Following the film ----------

    static void Move(Home h, string from, string to, bool beside)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(to)!);
        File.Move(from, to);
        if (beside && File.Exists(Home.Beside(from))) File.Move(Home.Beside(from), Home.Beside(to));
        h.Library.Holdings[Home.Dune] = new(Home.Dune, [h.Library.Holdings[Home.Dune].Files[0] with { Path = to }]);
        h.Arrived(Home.Dune);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task They_go_along_when_the_film_gets_another_name(bool movedAlready)
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        var to = Path.Combine(h.Movies, "Dune Part One (2021)", "Dune Part One (2021).mkv");
        Move(h, film, to, movedAlready);
        await h.Round();
        Assert.True(IsWhole(Home.Beside(to)));
        Assert.Equal(["Dune Part One (2021).hu.srt"], h.Files);
        Assert.Equal((SubtitleState.Here, SubtitleFit.Sure), ((await h.Piece()).State, (await h.Piece()).Fit));
        Assert.Equal([1], h.Site.Counted);
    }

    [Fact]
    public async Task A_better_copy_keeps_the_ones_that_fit_it()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        File.Delete(film);
        var english = new FakeTrack("eng", FakeWords.Lines("en", Home.N(Home.Dune)));
        var better = h.Film(name: "Dune (2021) 4K", inside: [english], mark: 99);
        await h.Round();
        Assert.Equal(["Dune (2021) 4K.hu.srt"], h.Files);
        Assert.Equal((SubtitleState.Here, SubtitleFit.Sure), ((await h.Piece()).State, (await h.Piece()).Fit));
        Assert.Equal([1], h.Site.Counted);
        Assert.True(IsWhole(Home.Beside(better)));
    }

    [Fact]
    public async Task A_longer_copy_gets_new_ones_and_when_the_old_one_comes_back_so_do_its_own()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        var (kept, stamp) = (Path.Combine(h.Data, "aside.mkv"), File.GetLastWriteTimeUtc(film));
        File.Move(film, kept);
        var longer = h.Film(name: "Dune (2021) long", minutes: 130, mark: 99);
        h.Offer(2, print: longer, minutes: 130, lines: FakeWords.Lines("hu", 4711, 130));
        await h.Round();
        Assert.Equal(["Dune (2021) long.hu.srt"], h.Files);
        Assert.Equal([1, 2], h.Site.Counted);

        File.Delete(longer);
        File.Move(kept, film);
        File.SetLastWriteTimeUtc(film, stamp);
        h.Library.Holdings[Home.Dune] = new(Home.Dune, [h.Library.Holdings[Home.Dune].Files[0] with { Path = film, Size = new FileInfo(film).Length }]);
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        Assert.True(IsWhole(Home.Beside(film)));
        Assert.Equal([1, 2], h.Site.Counted);
        Assert.Equal("Put the Hungarian subtitles back", (await h.History())[0].Text);
        // Nobody had to be asked for these, and movo isn't looking any more
        Assert.Equal((SubtitleState.Here, null), await h.Piece() is var now ? (now.State, now.Step) : default);
    }

    [Fact]
    public async Task When_the_film_is_gone_its_subtitles_go_and_when_only_the_disk_is_away_they_stay()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1, print: film);
        await h.Round();
        // The disk isn't there
        var folder = Path.GetDirectoryName(film)!;
        Directory.Move(folder, Path.Combine(h.Data, "unplugged"));
        h.Arrived(Home.Dune);
        await h.Round();
        Directory.Move(Path.Combine(h.Data, "unplugged"), folder);
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Equal((SubtitleState.Here, SubtitleFit.Sure), ((await h.Piece()).State, (await h.Piece()).Fit));
        // Somebody took the folder out of movo. That isn't about the files
        var holding = h.Library.Holdings[Home.Dune];
        h.Library.Holdings.Clear();
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
        h.Library.Holdings[Home.Dune] = holding;
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Equal(SubtitleState.Here, (await h.Piece()).State);
        // And now the film alone is deleted
        File.Delete(film);
        h.Library.Holdings.Clear();
        h.Arrived(Home.Dune);
        await h.Round();
        Assert.Empty(h.Files);
        Assert.Equal([1], h.Site.Counted);
    }

    [Fact]
    public async Task An_old_file_that_was_damaged_is_never_put_beside_a_film()
    {
        await using var h = await Home.Open();
        h.Offer(1, print: h.Film());
        await h.Round();
        var gone = await h.Nora.Send("DELETE", $"/api/subtitles/titles/{Home.Dune}/hu").Read<SubtitleDone>();
        foreach (var kept in Directory.EnumerateFiles(Path.Combine(h.Data, "subtitles"))) File.AppendAllText(kept, "4\n00:00:09,000 --> 00:00:10,000\nNot from movo\n");
        Assert.Equal("late", (await h.Nora.Send("POST", $"/api/subtitles/history/{gone.Undo}/undo").Problem()).Code);
        Assert.Empty(h.Files);
    }

    [Fact]
    public async Task What_was_replaced_is_kept_for_thirty_days()
    {
        await using var h = await Home.Open();
        var film = h.Film();
        h.Offer(1);
        await h.Round();
        h.Offer(2, print: film, lines: FakeWords.Lines("hu", Home.N(Home.Dune)).Moved(.01));
        await h.After(TimeSpan.FromDays(1.1));
        var line = (await h.History())[0];
        Assert.True(line.CanUndo);
        await h.After(TimeSpan.FromDays(29));
        Assert.True((await h.History()).Single(c => c.Id == line.Id).CanUndo);
        // Too late is too late, also before movo has tidied up
        h.Clock.Ahead += TimeSpan.FromDays(2);
        Assert.False((await h.History()).Single(c => c.Id == line.Id).CanUndo);
        Assert.Equal("late", (await h.Nora.Send("POST", $"/api/subtitles/history/{line.Id}/undo").Problem()).Code);
        await h.Round();
        Assert.Empty(Directory.GetFiles(Path.Combine(h.Data, "subtitles")));
        Assert.Equal(["Dune (2021).hu.srt"], h.Files);
    }

    [Fact]
    public void The_fingerprint_is_size_and_both_ends_added_up()
    {
        var at = Path.GetTempFileName();
        try
        {
            var bytes = new byte[200_000];
            bytes[0] = 1; bytes[9] = 1; bytes[^1] = 0x80; bytes[100_000] = 99;
            File.WriteAllBytes(at, bytes);
            // 200000 + 1 + 256 + 0x80 at the top
            Assert.Equal((0x8000000000000000UL + 200_257).ToString("x16"), Shelf.Fingerprint(at));
            File.WriteAllBytes(at, new byte[100_000]);
            Assert.Null(Shelf.Fingerprint(at));
        }
        finally { File.Delete(at); }
    }
}
