using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;

namespace Movo.Tests;

/// <summary>An older movo's database becomes this one's. What 0.1.0 really had is tried in Movo.Whole.Tests/Stored.</summary>
public sealed class GrowthTests : IDisposable
{
    readonly string at = Directory.CreateTempSubdirectory("movo-growth-").FullName;
    string File => Path.Combine(at, "movo.db");

    public void Dispose() => Directory.Delete(at, true);

    // ---------- Two versions of a small movo ----------

    sealed class Shelf { public required string Id { get; init; } public required string Name { get; set; } public string? Room { get; set; } }

    /// <summary>What a newer one adds: each kind of column, one of them with a value it always begins with.</summary>
    sealed class Longer
    {
        public required string Id { get; init; }
        public required string Name { get; set; }
        public string? Room { get; set; }
        public string? Colour { get; set; }
        public required string Label { get; set; }
        public int Boards { get; set; } = 5;
        public bool Full { get; set; }
        public Role Whose { get; set; } = Role.Admin;
        public IReadOnlyList<string> Tags { get; set; } = [];
        public Limit Most { get; set; } = new(3, LimitPer.Week);
        public DateTimeOffset? At { get; set; }
        public double Wide { get; set; } = 1.5;
    }

    sealed class Book { public int Id { get; init; } public required string ShelfId { get; init; } public required string Title { get; set; } public int Pages { get; set; } }
    sealed class Reader { public required string Id { get; init; } }

    sealed class Part(Action<ModelBuilder> tables) : IModule
    {
        public void Services(IServiceCollection services, IConfiguration settings) { }
        public void Tables(ModelBuilder model) => tables(model);
        public void Endpoints(IEndpointRouteBuilder api) { }
    }

    static void Old(ModelBuilder m)
    {
        m.Entity<Shelf>().ToTable("Shelves");
        m.Entity<Book>(b => { b.ToTable("Books"); b.HasIndex(x => x.Title); b.HasOne<Shelf>().WithMany().HasForeignKey(x => x.ShelfId).OnDelete(DeleteBehavior.Cascade); });
    }

    static void New(ModelBuilder m)
    {
        m.Entity<Longer>(s => { s.ToTable("Shelves"); s.Property(x => x.Tags).AsJson(); s.Property(x => x.Most).AsJson(); s.HasIndex(x => x.Colour); });
        m.Entity<Book>(b => { b.ToTable("Books"); b.HasIndex(x => x.Title); b.HasOne<Longer>().WithMany().HasForeignKey(x => x.ShelfId).OnDelete(DeleteBehavior.Cascade); });
        m.Entity<Reader>().ToTable("Readers");
    }

    /// <summary>Each test has tables of its own, so no model is kept from another.</summary>
    sealed class Fresh : IModelCacheKeyFactory { public object Create(DbContext context, bool designTime) => (context, designTime); }

    static Db Open(string file, Action<ModelBuilder> tables) => new(new DbContextOptionsBuilder<Db>().UseSqlite($"Data Source={file};Pooling=False;Default Timeout=30").ReplaceService<IModelCacheKeyFactory, Fresh>().Options, [new Part(tables)]);

    IReadOnlyList<string> Grow(Action<ModelBuilder> tables, IReadOnlyList<HandStep>? steps = null, Action? cut = null, string? file = null)
    {
        using var db = Open(file ?? File, tables);
        return Growth.Run(db, steps ?? [], cut);
    }

    void Do(string sql, string? file = null)
    {
        using var c = new SqliteConnection($"Data Source={file ?? File};Pooling=False");
        c.Open();
        using var command = c.CreateCommand();
        command.CommandText = sql;
        command.ExecuteNonQuery();
    }

    List<string> Ask(string sql, string? file = null)
    {
        using var c = new SqliteConnection($"Data Source={file ?? File};Pooling=False");
        c.Open();
        using var command = c.CreateCommand();
        command.CommandText = sql;
        using var rows = command.ExecuteReader();
        var all = new List<string>();
        while (rows.Read()) all.Add(string.Join('|', Enumerable.Range(0, rows.FieldCount).Select(i => rows.IsDBNull(i) ? "-" : rows.GetValue(i))));
        return all;
    }

    /// <summary>All of it: tables, rows and what was counted.</summary>
    List<string> All(string? file = null) =>
    [
        .. Ask("SELECT name, sql FROM sqlite_master ORDER BY name", file), .. Ask("PRAGMA user_version", file), .. Ask("PRAGMA integrity_check", file),
        .. Ask("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name", file).SelectMany(t => Ask($"SELECT * FROM \"{t}\" ORDER BY 1", file)),
    ];

    /// <summary>As an older movo left it: two shelves and three books.</summary>
    void Before()
    {
        Assert.Empty(Grow(Old));
        Do("PRAGMA journal_mode=WAL; INSERT INTO Shelves VALUES ('a', 'Upper', NULL), ('b', 'Lower', 'Hall'); INSERT INTO Books (Id, ShelfId, Title, Pages) VALUES (1, 'a', 'One', 10), (2, 'a', 'Two', 20), (7, 'b', 'Two', 30)");
    }

    // ---------- What is new ----------

    [Fact]
    public void New_tables_columns_and_indexes_come_by_themselves_and_every_row_stays()
    {
        Before();
        var did = Grow(New);
        Assert.Contains("the table Readers", did);
        Assert.Contains("Shelves.Tags", did);
        Assert.Contains("the index IX_Shelves_Colour", did);
        using (var db = Open(File, New))
        {
            var shelf = db.Set<Longer>().Single(s => s.Id == "b");
            Assert.Equal(("Lower", "Hall", null, "", 5, false, Role.Admin, null, 1.5), (shelf.Name, shelf.Room, shelf.Colour, shelf.Label, shelf.Boards, shelf.Full, shelf.Whose, shelf.At, shelf.Wide));
            Assert.Empty(shelf.Tags);
            Assert.Equal(new(3, LimitPer.Week), shelf.Most);
            Assert.Equal(3, db.Set<Book>().Count());
            Assert.Empty(db.Set<Reader>());
        }

        // The older one could still write next to it
        Do("INSERT INTO Shelves (Id, Name, Room) VALUES ('c', 'Third', NULL)");
        using (var db = Open(File, New)) Assert.Equal(5, db.Set<Longer>().Single(s => s.Id == "c").Boards);
        Assert.Empty(Grow(New));
    }

    [Fact]
    public void The_grown_one_is_the_same_as_a_new_one()
    {
        Before();
        Grow(New);
        var other = Path.Combine(at, "new.db");
        Grow(New, file: other);
        List<string> Columns(string file) => Ask("SELECT t.name, c.name, c.type, c.\"notnull\", c.pk FROM sqlite_master t, pragma_table_info(t.name) c WHERE t.type = 'table' ORDER BY 1, 2", file);
        Assert.Equal(Columns(other), Columns(File));
        List<string> Indexes(string file) => Ask("SELECT name, sql FROM sqlite_master WHERE type = 'index' ORDER BY 1", file);
        Assert.Equal(Indexes(other), Indexes(File));
    }

    [Fact]
    public void An_index_that_is_now_unique_or_gone_is_made_again()
    {
        Before();
        Do("UPDATE Books SET Title = 'Three' WHERE Id = 7");
        Grow(m => { Old(m); m.Entity<Book>().HasIndex(x => x.Title).IsUnique(); });
        Assert.Equal(19, Assert.Throws<SqliteException>(() => Do("INSERT INTO Books VALUES (8, 'a', 'One', 1)")).SqliteErrorCode);
        Grow(m => { Old(m); m.Entity<Book>().Metadata.RemoveIndex(m.Entity<Book>().Metadata.GetIndexes().Single(i => i.Properties[0].Name == "Title")); });
        Do("INSERT INTO Books (Id, ShelfId, Title, Pages) VALUES (8, 'a', 'One', 1)");
    }

    [Fact]
    public void Two_of_the_same_where_only_one_may_be_change_nothing()
    {
        Before();
        var before = All();
        Assert.Equal(19, Assert.Throws<SqliteException>(() => Grow(m => { New(m); m.Entity<Book>().HasIndex(x => x.Title).IsUnique(); })).SqliteErrorCode);
        Assert.Equal(before, All());
    }

    // ---------- What SQLite can't change in place ----------

    [Fact]
    public void A_table_that_has_to_be_made_anew_keeps_its_rows_and_what_belongs_to_them()
    {
        Before();
        // The title may be empty now, the room may not, and the number of pages is written in another way
        Grow(m =>
        {
            Old(m);
            m.Entity<Shelf>().Property(s => s.Room).IsRequired();
            m.Entity<Book>(b => { b.Property(x => x.Title).IsRequired(false); b.Property(x => x.Pages).HasConversion<string>(); });
        });
        Assert.Equal(["a|Upper|", "b|Lower|Hall"], Ask("SELECT Id, Name, Room FROM Shelves ORDER BY Id"));
        // Making Shelves anew would have deleted them, had SQLite looked after what points to it
        Assert.Equal(["1|a|One|10", "2|a|Two|20", "7|b|Two|30"], Ask("SELECT Id, ShelfId, Title, Pages FROM Books ORDER BY Id"));
        Do("INSERT INTO Books (ShelfId, Title, Pages) VALUES ('a', NULL, '5')");
        Assert.Equal(["8"], Ask("SELECT max(Id) FROM Books"));
        // And they still belong together
        Do("PRAGMA foreign_keys=ON; DELETE FROM Shelves WHERE Id = 'a'");
        Assert.Equal(["7"], Ask("SELECT Id FROM Books"));
        Assert.Equal(19, Assert.Throws<SqliteException>(() => Do("INSERT INTO Books (ShelfId, Title, Pages) VALUES ('nobody', 'x', '5')")).SqliteErrorCode);
    }

    [Fact]
    public void A_table_that_has_to_be_made_anew_can_get_new_columns_and_a_new_index_at_the_same_time()
    {
        Before();
        Do("""ALTER TABLE Shelves ADD COLUMN "Unknown" TEXT NULL""");
        Grow(m => { New(m); m.Entity<Longer>(s => { s.Property(x => x.Name).HasColumnType("BLOB").UseCollation("NOCASE"); s.HasIndex(x => x.Name).IsUnique(); }); });
        Assert.Equal(["a|Upper|-|5|[]", "b|Lower|Hall|5|[]"], Ask("SELECT Id, Name, Room, Boards, Tags FROM Shelves ORDER BY Id"));
        Assert.Equal(3, Ask("SELECT * FROM Books").Count);
        Assert.Equal(19, Assert.Throws<SqliteException>(() => Do("INSERT INTO Shelves (Id, Name, Label, Boards, \"Full\", Whose, Tags, Most, Wide) VALUES ('c', 'UPPER', '', 1, 0, 'Admin', '[]', '{}', 1)")).SqliteErrorCode);
    }

    [Fact]
    public void A_new_link_between_tables_is_made_unless_it_would_lead_nowhere()
    {
        void Linked(ModelBuilder m) { Old(m); m.Entity<Reader>().ToTable("Readers"); m.Entity<Shelf>().HasOne<Reader>().WithMany().HasForeignKey(s => s.Room); }
        Before();
        Grow(m => { Old(m); m.Entity<Reader>().ToTable("Readers"); });
        var before = All();
        Assert.Contains("isn't there", Assert.Throws<Growth.Unfit>(() => Grow(Linked)).Message);
        Assert.Equal(before, All());
        Do("INSERT INTO Readers VALUES ('Hall')");
        Grow(Linked);
        Assert.Equal(["Hall"], Ask("SELECT Room FROM Shelves WHERE Room IS NOT NULL"));
        Assert.Equal(3, Ask("SELECT * FROM Books").Count);
    }

    [Fact]
    public void Something_new_that_has_to_be_filled_and_has_no_beginning_is_refused()
    {
        Before();
        Assert.Contains("nothing to begin with", Assert.Throws<Growth.Unfit>(() => Grow(m => { Old(m); m.Entity<Shelf>().Property<Limit>("Most").AsJson().IsRequired(); })).Message);
    }

    // ---------- Steps by hand ----------

    static readonly HandStep Renamed = new("0.2.0", "Shelves", "Room is called Place", """ALTER TABLE "Shelves" RENAME COLUMN "Room" TO "Place" """);
    static readonly HandStep Once = new("0.2.0", "Books", "Only the longest of two books with one title", """DELETE FROM "Books" WHERE EXISTS (SELECT 1 FROM "Books" b WHERE b."Title" = "Books"."Title" AND b."Pages" > "Books"."Pages")""");
    static readonly HandStep Elsewhere = new("0.3.0", "Lamps", "This movo has no lamps", """UPDATE "Lamps" SET "On" = 0""");
    static readonly HandStep Double = new("0.3.0", "Books", "Pages counts both sides", """UPDATE "Books" SET "Pages" = "Pages" * 2""");
    static void Stepped(ModelBuilder m) { Old(m); m.Entity<Shelf>().Property(s => s.Room).HasColumnName("Place"); m.Entity<Book>().HasIndex(b => b.Title).IsUnique(); }

    [Fact]
    public void Each_step_runs_once_and_in_order_whichever_version_was_there()
    {
        Before();
        Grow(Stepped, [Renamed, Once]);
        Assert.Equal(["-", "Hall"], Ask("SELECT Place FROM Shelves ORDER BY Id"));
        Assert.Equal(["1|10", "7|30"], Ask("SELECT Id, Pages FROM Books ORDER BY Id"));
        Grow(Stepped, [Renamed, Once]);
        Grow(Stepped, [Renamed, Once, Elsewhere, Double]);
        Grow(Stepped, [Renamed, Once, Elsewhere, Double]);
        Assert.Equal(["1|20", "7|60"], Ask("SELECT Id, Pages FROM Books ORDER BY Id"));
        Assert.Equal(["4"], Ask("PRAGMA user_version"));
    }

    [Fact]
    public void A_new_database_needs_no_steps_and_counts_them_all()
    {
        Assert.Empty(Grow(Stepped, [Renamed, Once]));
        Assert.Equal(["2"], Ask("PRAGMA user_version"));
        Assert.Empty(Grow(Stepped, [Renamed, Once]));
    }

    // ---------- What can go wrong ----------

    /// <summary>The power fails before every single change. What is on the disk at that moment is opened again: it is all as it was, and growing it once more works.</summary>
    [Fact]
    public void A_power_cut_at_any_moment_leaves_the_old_one_whole()
    {
        void Much(ModelBuilder m) { New(m); m.Entity<Longer>().Property(s => s.Room).HasColumnName("Place"); m.Entity<Book>(b => { b.HasIndex(x => x.Title).IsUnique(); b.Property(x => x.Pages).HasConversion<string>(); }); }
        IReadOnlyList<HandStep> steps = [Renamed, Once];
        Before();
        var (old, before) = (Path.Combine(at, "old"), All());
        Directory.CreateDirectory(old);
        foreach (var part in Directory.GetFiles(at, "movo.db*")) System.IO.File.Copy(part, Path.Combine(old, Path.GetFileName(part)));
        for (var cut = 0; ; cut++)
        {
            var (n, now, left) = (0, Path.Combine(at, $"cut-{cut}"), Path.Combine(at, $"left-{cut}"));
            foreach (var place in new[] { now, left }) Directory.CreateDirectory(place);
            foreach (var part in Directory.GetFiles(old)) System.IO.File.Copy(part, Path.Combine(now, Path.GetFileName(part)));
            try
            {
                Grow(Much, steps, () =>
                {
                    if (n++ != cut) return;
                    foreach (var part in Directory.GetFiles(now, "movo.db*").Where(p => !p.EndsWith("-shm", StringComparison.Ordinal))) System.IO.File.Copy(part, Path.Combine(left, Path.GetFileName(part)));
                    throw new IOException("The power is gone.");
                }, Path.Combine(now, "movo.db"));
            }
            catch (IOException)
            {
                foreach (var file in new[] { Path.Combine(now, "movo.db"), Path.Combine(left, "movo.db") })
                {
                    Assert.Equal(before, All(file));
                    Assert.NotEmpty(Grow(Much, steps, file: file));
                    Assert.Equal(["1|10", "7|30"], Ask("SELECT Id, Pages FROM Books ORDER BY Id", file));
                }

                continue;
            }

            Assert.True(cut > 15, $"It was cut only {cut} times.");
            return;
        }
    }

    [Fact]
    public async Task Many_at_once_do_it_once()
    {
        for (var round = 0; round < 5; round++)
        {
            foreach (var part in Directory.GetFiles(at)) System.IO.File.Delete(part);
            Before();
            using var ready = new Barrier(6);
            var did = await Task.WhenAll(Enumerable.Range(0, 6).Select(who => Task.Factory.StartNew(() =>
            {
                using var db = Open(File, m => { New(m); m.Entity<Longer>().Property(s => s.Room).HasColumnName("Place"); });
                _ = db.Model;
                ready.SignalAndWait();
                return Growth.Run(db, [Renamed]);
            }, TaskCreationOptions.LongRunning)));
            Assert.Single(did, d => d.Count > 0);
            Assert.Equal(["-", "Hall"], Ask("SELECT Place FROM Shelves ORDER BY Id"));
        }
    }

    [Fact]
    public void What_a_newer_movo_has_touched_is_left_alone()
    {
        Before();
        Do("PRAGMA user_version=3");
        var before = All();
        Assert.True(Assert.Throws<Growth.Unfit>(() => Grow(Old, [Renamed])).Newer);
        Assert.Equal(before, All());

        // One without steps that made this database itself, so that its columns have nothing to begin with
        var newer = Path.Combine(at, "newer.db");
        Grow(New, file: newer);
        before = All(newer);
        Assert.True(Assert.Throws<Growth.Unfit>(() => Grow(Old, file: newer)).Newer);
        Assert.Equal(before, All(newer));
    }

    // ---------- What a person sees ----------

    [Fact]
    public async Task When_it_cannot_be_every_address_says_why_nothing_changes_and_it_goes_on_once_that_is_put_right()
    {
        static void Strict(ModelBuilder m) { Old(m); m.Entity<Book>().HasIndex(b => b.Title).IsUnique(); }
        Before();
        var before = All();
        await using var app = await TestApp.Start([new Part(Strict)], null, "--data", at);
        foreach (var path in new[] { "/api/me", "/api/anything" })
        {
            var says = await app.Browser().Send("GET", path).Problem();
            Assert.Equal(("data", $"movo {MovoHost.Version} can't work with the data in its folder, so it changed nothing. What went wrong is in movo's log."), (says.Code, says.Message));
        }

        Assert.Equal(System.Net.HttpStatusCode.ServiceUnavailable, (await app.Browser().GetAsync("/live/ready")).StatusCode);
        Assert.Equal(before, All());
        Do("DELETE FROM Books WHERE Id = 7");
        await app.Browser().Send("GET", "/api/me").Read<Me>();
        Assert.Equal(System.Net.HttpStatusCode.OK, (await app.Browser().GetAsync("/live/ready")).StatusCode);
        Assert.Equal(2, Ask("SELECT * FROM Books").Count);
    }

    [Theory]
    [InlineData("0.0.9", "couldn't take over your data from movo 0.0.9, so it changed nothing. To go on as before, start movo 0.0.9 again. What went wrong is in movo's log.")]
    [InlineData(null, "can't work with the data in its folder")]
    public async Task After_an_update_it_says_which_one_to_start_again_however_often_somebody_looks(string? from, string says)
    {
        Before();
        if (from is not null) System.IO.File.WriteAllText(Path.Combine(at, "care.json"), $$"""{"version":"{{from}}","move":"none"}""");
        for (var start = 0; start < 2; start++)
        {
            await using var app = await TestApp.Start([new Part(m => { Old(m); m.Entity<Book>().HasIndex(b => b.Title).IsUnique(); })], null, "--data", at);
            for (var look = 0; look < 2; look++) Assert.Contains(says, (await app.Browser().Send("GET", "/api/me").Problem()).Message);
        }

        // The older one finds everything as it was
        if (from is null) return;
        using (Care.Open(at, from)) { }
        Assert.Equal(["1|One", "2|Two", "7|Two"], Ask("SELECT Id, Title FROM Books ORDER BY Id"));
    }

    [Fact]
    public async Task A_damaged_database_is_called_that_and_a_newer_one_too()
    {
        System.IO.File.WriteAllBytes(File, [.. Enumerable.Range(0, 9000).Select(i => (byte)(i * 7))]);
        await using (var app = await TestApp.Start([], null, "--data", at)) Assert.StartsWith("The file movo.db is damaged", (await app.Browser().Send("GET", "/api/me").Problem()).Message);
        System.IO.File.Delete(File);
        Before();
        Do("PRAGMA user_version=99");
        await using (var app = await TestApp.Start([new Part(Old)], null, "--data", at)) Assert.StartsWith("A newer movo has worked with this data", (await app.Browser().Send("GET", "/api/me").Problem()).Message);
    }
}
