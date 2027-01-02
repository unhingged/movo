using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo.Catalogue;
using Movo.Contracts;
using Movo.Downloads;
using Movo.Fakes;
using Movo.Indexers;
using Movo.Notify;
using Movo.People;
using Movo.Requests;
using Movo.Subtitles;

namespace Movo.Whole.Tests;

/// <summary>A household with so many of everything: titles, requests, downloads, questions, people, notes, subtitles, indexers. Everything that begins with 0 is there however many there are.</summary>
static class Crowded
{
    public const string Movie = "m-1000", Series = "s-3000", Asked = "r-asked-0", Ready = "r-ready-0", Person = "p-0", Check = "j-checking-0", Indexer = "ix-0", Invite = "invite-0";
    static readonly ReleaseFacts Facts = new("Some film", 2020, 1080, "WEB-DL", "x264", false, false, "DDP", ["English"], [], [], "HARBOR", false);

    static OfferView Offer(string id) => new($"offer-{id}", $"Some.Film.{id}.2020.1080p.WEB-DL.x264-HARBOR", Indexer, "Northlight", Protocol.Torrent, 4_000_000_000, 20, DateTimeOffset.UtcNow.AddDays(-9), Facts, true, 50, [], []);

    public static async Task Fill(Whole h, int n)
    {
        // What TMDB says about one film, one series and one season is enough for all of them
        foreach (var path in new[] { "/api/titles/m-101", "/api/titles/s-202", "/api/titles/s-202/seasons/1" }) await h.Nora.Send("GET", path).Json();
        await h.App.Services.GetRequiredService<Tmdb>().Settled();
        var (now, clip) = (h.Clock.GetUtcNow(), new byte[2000]);
        await h.Rows(async db =>
        {
            var nora = await db.People.Select(p => p.Id).SingleAsync();
            var (movies, shows) = (await db.Set<Folder>().FirstAsync(f => f.Kind == TitleKind.Movie), await db.Set<Folder>().FirstAsync(f => f.Kind == TitleKind.Series));
            var (film, series, season) = (await db.Set<Answer>().AsNoTracking().SingleAsync(a => a.Key == Tmdb.AboutPath("m-101")), await db.Set<Answer>().AsNoTracking().SingleAsync(a => a.Key == Tmdb.AboutPath("s-202")), await db.Set<Answer>().AsNoTracking().SingleAsync(a => a.Key.StartsWith("tv/202/season/1")));

            void Known(string id, int seasons = 2)
            {
                var (kind, number) = Tmdb.Read(id);
                var all = JsonNode.Parse((kind is TitleKind.Movie ? film : series).Json)!;
                all["id"] = number;
                all[kind is TitleKind.Movie ? "title" : "name"] = $"Title number {number}";
                if (kind is TitleKind.Series)
                {
                    all["seasons"] = new JsonArray([.. Enumerable.Range(1, seasons).Select(s => new JsonObject { ["season_number"] = s, ["episode_count"] = 9, ["air_date"] = $"{2000 + s}-02-18" })]);
                    for (var s = 1; s <= seasons; s++) db.Add(new Answer { Key = season.Key.Replace("tv/202/season/1", $"tv/{number}/season/{s}"), Json = season.Json, At = now });
                }

                db.Add(new Answer { Key = Tmdb.AboutPath(id), Json = all.ToJsonString(), At = now });
                db.Add(new Known { Id = id, Kind = kind, Name = $"Title number {number}", Year = 2020, Rating = 7, Overview = "Somebody rings the bell.", Genres = ["Drama", "Family"], Poster = "/p.png", Backdrop = "/b.png", At = now });
            }

            void Held(string id, int seasons = 0)
            {
                var (kind, number) = Tmdb.Read(id);
                var (folder, files) = (kind is TitleKind.Movie ? movies : shows, kind is TitleKind.Movie ? [[]] : Enumerable.Range(1, seasons).SelectMany(s => Enumerable.Range(1, 8).Select(e => new EpisodeRef[] { new(s, e) })).ToArray());
                db.Add(new HeldTitle { TitleId = id, Kind = kind, Name = $"Title number {number}", AddedAt = now.AddHours(-number), FoundAt = now, Size = 4_000_000_000, Resolution = 1080, EpisodesMissing = seasons, SeasonsHere = seasons });
                db.Add(new FileSet { Id = $"set-{id}", FolderId = folder.Id, Read = $"Title number {number}", Said = true, TitleId = id });
                foreach (var e in files)
                {
                    var path = Path.Combine(folder.Path, $"Title number {number}", e is [var one] ? $"S{one.Season:00}E{one.Number:00}.mkv" : "film.mkv");
                    db.Add(new HeldRow { FolderId = folder.Id, Path = path, SetId = $"set-{id}", Size = 4_000_000_000, ChangedAt = now, AddedAt = now.AddHours(-number), State = FileState.Held, TitleId = id, Facts = Facts, Episodes = e });
                    db.Add(new VideoRow { Path = path, TitleId = id, Season = e is [var a] ? a.Season : null, Episode = e is [var b] ? b.Number : null, Stamp = "1", Size = 4_000_000_000, SeenAt = now });
                    foreach (var language in new[] { "en", "hu" })
                    {
                        var key = $"{id}-{string.Join('-', e.Select(x => $"{x.Season}x{x.Number}"))}-{language}";
                        db.Add(new PieceRow { Id = $"piece-{key}", VideoPath = path, TitleId = id, Season = e is [var c] ? c.Season : null, Episode = e is [var d] ? d.Number : null, Language = language, Kind = Subtitles.Kind.Full, Has = language == "en" ? Has.File : Has.Nothing, FileId = language == "en" ? $"file-{key}" : null, Auto = true, WrongBy = nora, WrongAt = now });
                        if (language == "en") db.Add(new FileRow { Id = $"file-{key}", TitleId = id, Language = language, Kind = Subtitles.Kind.Full, VideoPath = path, VideoStamp = "1", Path = Path.ChangeExtension(path, ".en.srt"), Hash = "abc", At = now, Stage = FileStage.Here });
                        db.Add(new ChangeRow { Id = $"change-{key}", At = now, TitleId = id, Language = language, Text = "Came", By = nora, After = $"file-{key}" });
                    }
                }
            }

            for (var i = 0; i < n; i++)
            {
                Known($"m-{1000 + i}"); Held($"m-{1000 + i}");
                Known($"s-{3000 + i}", i == 0 ? n : 2); Held($"s-{3000 + i}", i == 0 ? n : 2);

                var person = $"p-{i}";
                db.Add(new Person { Id = person, Name = $"Person {i}", Role = i % 2 == 0 ? Role.Member : Role.Admin, JoinedAt = now, Email = $"p{i}@example.com", Limit = new(5, LimitPer.Week) });
                db.Add(new Session { Id = $"session-{i}", PersonId = nora, TokenHash = $"hash-{i}", Device = "A browser", StartedAt = now, SeenAt = now });
                db.Add(new Invite { Id = $"invite-{i}", SecretHash = $"secret-{i}", ById = nora, Times = 1, MadeAt = now, EndsAt = now.AddDays(5) });
                db.Add(new Reaches { PersonId = person });
                db.Add(new ReaderRow { PersonId = person, Languages = ["de"] });
                db.Add(new NoteRow { Id = $"note-{i}", PersonId = nora, Kind = NewsKind.Asked, Text = "Somebody asked", TitleId = $"m-{1000 + i}", At = now });
                db.Add(new Happening { Id = $"happening-{i}", At = now, Title = "movo started", Text = "As ever" });
                db.Add(new Outgoing { Id = $"out-{i}", Kind = PostKind.News, PersonId = person, To = "", At = now, Until = now.AddDays(1), NextAt = now.AddDays(1), SentAt = now, Subject = "News" });

                db.Add(new HeldRow { FolderId = movies.Id, Path = Path.Combine(movies.Path, $"unsorted {i}.mkv"), SetId = $"ask-{i}", Size = 3_000_000_000, ChangedAt = now, AddedAt = now, State = FileState.Unsure, Facts = Facts });
                db.Add(new FileSet { Id = $"ask-{i}", FolderId = movies.Id, Read = $"Title number {1000 + i}", Guesses = [$"m-{1000 + i}", $"s-{3000 + i}"] });

                db.Add(new Play.PlaceRow { PersonId = nora, TitleId = $"m-{1000 + i}", Season = Play.PlaceRow.Film, Episode = Play.PlaceRow.Film, At = 600, Length = 6000, PlayedAt = now.AddMinutes(-i) });
                db.Add(new Play.PlaceRow { PersonId = nora, TitleId = $"s-{3000 + i}", Season = 1, Episode = 1, Times = 1, WatchedAt = now.AddMinutes(-i), PlayedAt = now.AddMinutes(-i) });
                db.Add(new Play.ChoiceRow { PersonId = nora, TitleId = $"m-{1000 + i}", Sound = "English" });

                db.Add(new Indexer { Id = $"ix-{i}", Site = "feed", Name = $"Feed {i}", Address = "localhost", Protocol = Protocol.Torrent, AddedAt = now, EveryMinutes = 60, ReadAt = now });
                db.Add(new IndexerCount { IndexerId = $"ix-{i}", Day = DateOnly.FromDateTime(now.UtcDateTime), Asked = 3, Found = 2 });
                db.Add(new FeedItem { Id = $"feed-{i}", IndexerId = $"ix-{i}", Hit = new("Some film", "", 1, null, now), Link = "", At = now });

                // ---------- On its way ----------

                foreach (var (state, title) in new[] { (RequestState.Asked, 5000), (RequestState.Nothing, 5200), (RequestState.Downloading, 5400), (RequestState.Importing, 5600), (RequestState.Declined, 5800), (RequestState.Ready, 1000) })
                {
                    var (id, name) = ($"m-{title + i}", $"r-{state.ToString().ToLowerInvariant()}-{i}");
                    if (state is not RequestState.Ready) Known(id);
                    db.Add(new Request { Id = name, TitleId = id, Kind = TitleKind.Movie, TitleName = $"Title number {title + i}", Year = 2020, OpenFor = state is RequestState.Ready or RequestState.Declined ? null : id, AskedBy = person, AskedAt = now.AddMinutes(-i), State = state, Wish = Looker.Usual, Pieces = [Planner.Movie], DoneAt = state is RequestState.Ready ? now : null, Stuck = state is RequestState.Nothing ? new(StuckCode.Nothing, "Nothing fits") : null });
                    db.AddRange(new Asker { RequestId = name, PersonId = person, At = now }, new Asker { RequestId = name, PersonId = nora, At = now });
                    db.Add(new Step { RequestId = name, At = now, Text = "Asked", Plain = "Asked" });
                    if (state is RequestState.Downloading or RequestState.Importing) db.Add(new Fetch { Id = $"fetch-{name}", RequestId = name, Offer = Offer(name), Brings = [Planner.Movie], State = state is RequestState.Downloading ? FetchState.Downloading : FetchState.Importing, DownloadId = state is RequestState.Downloading ? $"j-downloading-{i}" : $"j-placing-{i}", At = now });
                    db.Add(new Look { TitleId = id, At = now, Scopes = ["m"], Offers = [.. Enumerable.Range(0, n).Select(x => Offer($"{id}-{x}"))], Asked = 1, Answered = 1 });
                }

                db.Add(new Step { RequestId = Asked, At = now, Text = $"Something {i}", Plain = "Something" });
                db.Add(new Question { Id = $"question-{i}", RequestId = Asked, FromId = nora, ToId = person, Text = "Is one enough?", Yes = "One is enough", At = now });
                db.Add(new Follow { TitleId = $"s-{3000 + i}", Get = true, Since = DateOnly.FromDateTime(now.UtcDateTime), Tell = [nora] });
                db.Add(new Wrong { Id = $"wrong-{i}", TitleId = $"m-{1000 + i}", TitleName = $"Title number {1000 + i}", PersonId = person, Kind = WrongKind.Picture, At = now });
                if (i > 0) db.Add(new Wrong { Id = $"wrong-same-{i}", TitleId = Movie, TitleName = "Title number 1000", PersonId = person, Kind = WrongKind.Picture, At = now });

                foreach (var (stage, title) in new[] { (Stage.Downloading, 5400), (Stage.Placing, 5600), (Stage.Checking, 6000), (Stage.Landed, 1000) })
                {
                    var (id, files) = ($"j-{stage.ToString().ToLowerInvariant()}-{i}", Path.Combine(h.Downloads, $"Some.Film.{title + i}"));
                    if (stage is Stage.Checking) Known($"m-{title + i}");
                    Directory.CreateDirectory(files);
                    await File.WriteAllBytesAsync(Path.Combine(files, "film.mkv"), clip);
                    Downloads.Inside inside = new(files, "film.mkv", clip.Length, InsideKind.Video, [], Facts, 100, ["English"]);
                    db.Add(new Job { Id = id, RequestId = stage switch { Stage.Downloading => $"r-downloading-{i}", Stage.Placing => $"r-importing-{i}", _ => "" }, Name = $"Some.Film.{title + i}.2020.1080p.WEB-DL.x264-HARBOR", App = AppKind.QBittorrent, AppId = $"app-{id}", InApp = true, Stage = stage, At = now.AddMinutes(-i), MovedAt = now, EndedAt = stage is Stage.Landed ? now.AddMinutes(-i) : null,
                        Title = new($"m-{title + i}", TitleKind.Movie, $"Title number {title + i}", $"Title number {title + i}", 2020, [], [], "en", null, null, 100, null), Files = [inside], Tags = ["movie", "family"], Doubt = stage is Stage.Checking ? new("name", "It looks like another film", false, []) : null,
                        Plan = stage is Stage.Landed or Stage.Placing ? [new(inside.Full, inside.Full, How.Link, clip.Length, InsideKind.Video, [], Facts)] : [] });
                    if (stage is Stage.Landed) db.Add(new Filed { Path = Path.Combine(movies.Path, $"Title number {title + i}", "film.mkv"), TitleId = $"m-{title + i}", JobId = id, Stamp = "1", Size = clip.Length, At = now });
                }
            }

            return await db.SaveChangesAsync();
        });
    }
}
