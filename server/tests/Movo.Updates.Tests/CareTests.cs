using System.Runtime.Versioning;

[assembly: SupportedOSPlatform("macos"), SupportedOSPlatform("linux")]


namespace Movo.Updates.Tests;

public sealed class CareTests : IDisposable
{
    readonly string at = Directory.CreateTempSubdirectory("movo-care-").FullName;
    string Data => Path.Combine(at, "data");
    string In(params string[] parts) => Path.Combine([Data, .. parts]);

    public void Dispose()
    {
        foreach (var d in Directory.GetDirectories(at, "*", SearchOption.AllDirectories).Prepend(at)) File.SetUnixFileMode(d, (UnixFileMode)0b111_000_000);
        Directory.Delete(at, true);
    }

    sealed class PowerCut : Exception;

    void Fill(string what)
    {
        Directory.CreateDirectory(In("keys"));
        Directory.CreateDirectory(In("art"));
        File.WriteAllText(In("movo.db"), $"{what} database");
        File.WriteAllText(In("movo.db-wal"), $"{what} newest lines");
        File.WriteAllText(In("keys", "one.xml"), $"{what} key");
        File.WriteAllText(In("art", "poster.jpg"), "a picture");
    }

    void Use(string version, Action? step = null) => Care.Open(Data, version, step).Dispose();

    string[] Now() => [.. new[] { "movo.db", "movo.db-wal", "keys/one.xml" }.Select(f => File.Exists(In(f)) ? File.ReadAllText(In(f)) : "gone")];
    static string[] All(string what) => [$"{what} database", $"{what} newest lines", $"{what} key"];

    [Fact]
    public void The_same_version_changes_nothing()
    {
        Use("0.1.0");
        Fill("old");
        Use("0.1.0");
        Assert.Equal(All("old"), Now());
        Assert.False(Directory.Exists(In("before")));
    }

    [Fact]
    public void A_newer_version_copies_everything_first_and_only_its_owner_can_read_it()
    {
        Use("0.1.0");
        Fill("old");
        using var care = Care.Open(Data, "0.2.0");
        Assert.Equal("0.1.0", care.From);
        Assert.Equal("old database", File.ReadAllText(In("before", "movo.db")));
        Assert.Equal("old key", File.ReadAllText(In("before", "keys", "one.xml")));
        Assert.False(Directory.Exists(In("before", "art")));
        foreach (var folder in new[] { Data, In("before"), In("before", "keys") }) Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute, File.GetUnixFileMode(folder));
    }

    [Theory]
    [InlineData("art")]
    [InlineData("strips")]
    [InlineData("glimpses")]
    [InlineData("play")]
    public void What_movo_can_make_again_is_never_copied_and_stays_where_it_is(string folder)
    {
        Use("0.1.0");
        Fill("old");
        Directory.CreateDirectory(In(folder, "of a film"));
        File.WriteAllText(In(folder, "of a film", "0.jpg"), "a picture");
        Use("0.2.0");
        Assert.False(Directory.Exists(In("before", folder)));
        Use("0.1.0");
        Assert.False(Directory.Exists(In("after", folder)));
        Assert.Equal("a picture", File.ReadAllText(In(folder, "of a film", "0.jpg")));
    }

    [Fact]
    public void What_a_start_left_that_was_stopped_goes_first()
    {
        Use("0.1.0");
        Fill("old");
        Directory.CreateDirectory(In("before.part", "strips", "of a film"));
        File.WriteAllText(In("before.part", "strips", "of a film", "0.jpg"), "a picture");
        var steps = 0;
        try { Use("0.2.0", () => { if (++steps == 2) throw new PowerCut(); }); } catch (PowerCut) { }
        Assert.False(Directory.Exists(In("before.part", "strips")));
        Use("0.2.0");
        Assert.Equal("old database", File.ReadAllText(In("before", "movo.db")));
        Assert.False(Directory.Exists(In("before", "strips")) || Directory.Exists(In("before.part")));
    }

    [Fact]
    public void Going_back_brings_the_old_data_and_keeps_what_the_newer_one_had()
    {
        Use("0.1.0");
        Fill("old");
        Use("0.2.0");
        Fill("new");
        Use("0.1.0");
        Assert.Equal(All("old"), Now());
        Assert.Equal("new database", File.ReadAllText(In("after", "movo.db")));
        Assert.False(Directory.Exists(In("before")));
        Assert.Equal("a picture", File.ReadAllText(In("art", "poster.jpg")));
        // And forward again, as if nothing had been
        Use("0.2.0");
        Assert.Equal(All("old"), Now());
    }

    [Fact]
    public void An_older_version_without_a_copy_leaves_everything_alone()
    {
        Use("0.2.0");
        Fill("new");
        var p = Assert.Throws<Problem>(() => Use("0.1.0"));
        Assert.Equal("data", p.Code);
        Assert.Contains("0.2.0", p.Message);
        Assert.Equal(All("new"), Now());
        Use("0.2.0");
        Assert.Equal(All("new"), Now());
    }

    /// <summary>The power fails before every single step on the disk, one after the other. Each time the next start has all of the data.</summary>
    [Fact]
    public void A_power_cut_at_any_step_of_the_way_there_loses_nothing()
    {
        for (var cut = 0; ; cut++)
        {
            if (Directory.Exists(Data)) Directory.Delete(Data, true);
            Use("0.1.0");
            Fill("old");
            var (steps, failed) = (0, false);
            try { Use("0.2.0", () => { if (steps++ == cut) throw new PowerCut(); }); }
            catch (PowerCut) { failed = true; }

            Assert.Equal(All("old"), Now());
            Use("0.2.0");
            Assert.Equal(All("old"), Now());
            Fill("new");
            Use("0.1.0");
            Assert.Equal(All("old"), Now());
            if (failed) continue;
            Assert.True(cut > 8, "The test should have cut the power more often than that.");
            return;
        }
    }

    [Theory]
    [InlineData("0.1.0", "old")]
    // Whoever changes their mind in the middle of it gets the newer data back whole, or the older. Never a mix
    [InlineData("0.2.0", null)]
    public void A_power_cut_at_any_step_of_the_way_back_loses_nothing(string next, string? has)
    {
        for (var cut = 0; ; cut++)
        {
            if (Directory.Exists(Data)) Directory.Delete(Data, true);
            Use("0.1.0");
            Fill("old");
            Use("0.2.0");
            Fill("new");
            var (steps, failed) = (0, false);
            try { Use("0.1.0", () => { if (steps++ == cut) throw new PowerCut(); }); }
            catch (PowerCut) { failed = true; }

            // The power may go a second time, at the same place
            steps = 0;
            try { Use(next, () => { if (steps++ == cut) throw new PowerCut(); }); }
            catch (PowerCut) { }
            Use(next);
            Assert.Equal(has is null ? All(Now()[0].Split(' ')[0]) : All(has), Now());
            if (has is not null && cut > 3) Assert.Equal("new database", File.ReadAllText(In("after", "movo.db")));
            if (!failed) return;
        }
    }

    [Fact]
    public void Two_movos_never_move_files_at_the_same_time()
    {
        using var one = Care.Open(Data, "0.1.0");
        Fill("old");
        using (Care.Open(Data, "0.1.0")) { }
        Assert.Contains("Another movo", Assert.Throws<Problem>(() => Use("0.2.0")).Message);
        Assert.Equal(All("old"), Now());
        one.Dispose();
        Use("0.2.0");
    }

    [Fact]
    public void A_folder_movo_may_not_write_in_says_how_to_put_it_right()
    {
        Directory.CreateDirectory(at);
        File.SetUnixFileMode(at, UnixFileMode.UserRead | UnixFileMode.UserExecute);
        var p = Assert.Throws<Problem>(() => Use("0.1.0"));
        Assert.Equal(("data", $"movo isn't allowed to write to {Data}. Open the folder's permissions, allow the service called movo to change it, then try again."), (p.Code, p.Message));
        File.SetUnixFileMode(at, (UnixFileMode)0b111_000_000);
        Use("0.1.0");
        Fill("old");
        File.SetUnixFileMode(In("movo.db"), UnixFileMode.UserRead);
        Assert.Throws<Problem>(() => Use("0.1.0"));
    }

    /// <summary>Every other test starts one version right after the other. People do it days later.</summary>
    [Fact]
    public void Days_later_it_still_knows_which_version_was_here()
    {
        Use("0.1.0");
        Fill("old");
        File.SetLastWriteTimeUtc(In("care.json"), DateTime.UtcNow.AddDays(-3));
        File.WriteAllText(In("care.json.cut.new"), "");
        File.SetLastWriteTimeUtc(In("care.json.cut.new"), DateTime.UtcNow.AddDays(-3));
        using (var care = Care.Open(Data, "0.2.0")) Assert.Equal("0.1.0", care.From);
        Assert.Equal("old database", File.ReadAllText(In("before", "movo.db")));
        Assert.False(File.Exists(In("care.json.cut.new")));
        // The published 0.1.0 deletes a note that is older than a minute, and then takes the newer one's data for its own. This one is never old
        Assert.True(File.GetLastWriteTimeUtc(In("care.json")) > DateTime.UtcNow.AddYears(9));
    }

    [Fact]
    public void Old_copies_go_after_their_time()
    {
        Use("0.1.0");
        Fill("old");
        using var care = Care.Open(Data, "0.2.0");
        care.Forget(Care.Before, TimeSpan.FromDays(7));
        Assert.True(Directory.Exists(In("before")));
        Directory.SetLastWriteTimeUtc(In("before"), DateTime.UtcNow.AddDays(-8));
        care.Forget(Care.Before, TimeSpan.FromDays(7));
        Assert.False(Directory.Exists(In("before")));
    }

    [Fact]
    public async Task Waits_for_a_movo_that_is_still_finishing()
    {
        var folder = Directory.CreateTempSubdirectory("movo-care-").FullName;
        var other = Care.Open(folder, "0.1.0");
        Assert.Equal("data", Assert.Throws<Problem>(() => Care.Free(folder, TimeSpan.FromMilliseconds(300))).Code);
        var waits = Task.Run(() => Care.Free(folder, TimeSpan.FromSeconds(20)));
        await Task.Delay(300);
        Assert.False(waits.IsCompleted);
        other.Dispose();
        await waits;
        Directory.Delete(folder, true);
    }
}
