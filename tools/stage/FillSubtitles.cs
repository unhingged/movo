using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Movo;
using Movo.Contracts;
using Movo.Fakes;
using Movo.Fakes.Outside;
using Movo.Requests;
using Movo.Subtitles;

namespace Staging;

/// <summary>
/// Subtitles as the prototype has them. The words lie in the films and next to them, and movo reads them itself. Only what is long past is put into the database.
/// </summary>
static class FillSubtitles
{
    /// <summary>The one the prototype pastes. It is made up.</summary>
    const string Key = "k7Qm2xV9tLpR4sYw8HnB3cZj6FdG1aTe";
    static JsonObject all = [];

    /// <summary>What this world has. Known from before the first file is written. Titles it only finds later, while the setup reads the folders, are as they are at home.</summary>
    public static void Of(JsonObject state, JsonObject have)
    {
        all = state["subs"]!.AsObject();
        var known = all["have"]!.AsObject();
        foreach (var id in have.Select(h => h.Key).Where(id => !known.ContainsKey(id)).ToList()) known[id] = Worlds.World("home")!["subs"]!["have"]![id]?.DeepClone();
    }

    static string Code(string language) => Tongues.Of(language)!.Code;
    static readonly Dictionary<string, string> Sound = new() { ["English"] = "eng", ["Hungarian"] = "hun", ["Korean"] = "kor", ["Japanese"] = "jpn", ["French"] = "fre", ["German"] = "ger" };

    /// <summary>In all languages of one film the lines begin at the same times, by this number.</summary>
    static int Number(Title t, int season, int episode) => t.Number + season * 1000 + episode;
    static (int Season, int Episode) Part(string path) => Regex.Match(path, @"S(\d+)E(\d+)") is { Success: true } m ? (int.Parse(m.Groups[1].Value), int.Parse(m.Groups[2].Value)) : (0, 0);

    /// <summary>One film has one entry for a language, a series one for every episode.</summary>
    static JsonObject? Cell(string id, string language, int season, int episode) =>
        all["have"]?[id]?[language] is not JsonObject x ? null : season == 0 ? x : x["eps"]?[$"{season}"] is JsonArray eps && episode <= eps.Count ? eps[episode - 1] as JsonObject : null;

    /// <summary>A video with the words the prototype says are inside. A film that comes later has English ones.</summary>
    public static byte[] Film(Title t, string path, int lines, string[] sound, double minutes)
    {
        var (season, episode) = Part(path);
        var known = all["have"]?[t.Id] is not null;
        var inside = known ? Cell(t.Id, "English", season, episode) : new() { ["st"] = "in" };
        var number = Number(t, season, episode);
        return FakeWords.Film(minutes, sound, inside.Text("st") == "in" ? [new("eng", FakeWords.Lines("en", number, minutes), inside.Is("pics"))] : [], number, lines);
    }

    public static string[] Sounds(IEnumerable<string> languages) => [.. languages.Select(l => Sound.GetValueOrDefault(l, "eng"))];

    static bool Had(JsonObject? x) => x.Text("st") is "ok" or "bad";
    /// <summary>In the prototype the words for Interstellar come 2.4 seconds too late, until somebody moves them.</summary>
    static IReadOnlyList<FakeLine> Words(Title t, string language, int season, int episode, double minutes, bool late = false) => FakeWords.Lines(Code(language), Number(t, season, episode), minutes).Moved(late ? 2.4 : 0);

    /// <summary>What came with a film lies next to it from the start.</summary>
    public static void Beside(Title t, string path, double minutes)
    {
        var (season, episode) = Part(path);
        foreach (var language in (all["have"]?[t.Id] as JsonObject ?? []).Select(l => l.Key))
            if (Cell(t.Id, language, season, episode) is { } x && Had(x) && x.Text("from") == "came")
                File.WriteAllBytes(Path.ChangeExtension(path, $"{Code(language)}.srt"), Words(t, language, season, episode, minutes, t.Id == "interstellar").Bytes());
    }

    static double Minutes(Title t, int season, int episode) => season == 0 ? t.Minutes : t.Seasons[season - 1][episode - 1].Minutes;

    public static async Task Run(World w)
    {
        var (s, now, services) = (all, w.State.Moment("now")!.Value, w.Host.Services);
        var (site, survey, store) = (s["site"] as JsonObject, services.GetRequiredService<Survey>(), services.GetRequiredService<Store>());
        Title Title(string id) => Worlds.Title(id);
        w.Outside.Words.Looks = (what, languages) => Offers(w, what, languages);

        // ---------- What is chosen, and who reads what. Films from before are looked for in a home that has it all set up. Where nobody has signed in yet nobody has said yes to that either ----------
        await w.Set<SubtitleChoices>(c => (c.Home, c.Skip, c.Foreign, c.Sounds, c.Old) = ([.. s.Texts("home").Select(Code)], s.Is("skip"), s.Is("forced"), s.Is("deaf"), site is not null && (s["old"] is null || s.Is("old"))));
        if (site is not null) await SignIn(w, site, now);
        await w.Set<SubtitleStarted>(x => x.At = site is null ? null : now.AddDays(-20));
        await w.Rows(db =>
        {
            foreach (var (person, own) in s["own"] as JsonObject ?? []) db.Add(new ReaderRow { PersonId = person, Languages = [.. own.Texts("langs").Select(Code)], Sounds = own.Is("deaf") });
        });
        // Whoever asked a while ago has no request any more, and is told all the same
        await w.Use<Db>(async db =>
        {
            foreach (var (title, _) in s["asked"] as JsonObject ?? [])
                if (await db.Set<Follow>().FindAsync(Title(title).MovoId) is null) db.Add(new Follow { TitleId = Title(title).MovoId, Since = DateOnly.FromDateTime(now.UtcDateTime), Tell = [.. s["asked"].Texts(title)] });
            await db.SaveChangesAsync();
        });

        // ---------- What movo sees by itself ----------
        survey.All();
        await survey.Go(default);
        // What somebody had before movo looked for subtitles
        var before = s.Texts("before").Select(b => Title(b).MovoId).ToList();
        await w.Use<Db>(async db =>
        {
            await db.Set<VideoRow>().ExecuteUpdateAsync(u => u.SetProperty(v => v.SeenAt, now.AddDays(-10)));
            await db.Set<VideoRow>().Where(v => before.Contains(v.TitleId)).ExecuteUpdateAsync(u => u.SetProperty(v => v.SeenAt, now.AddDays(-30)));
        });

        // ---------- What movo did in the past ----------
        var tonight = new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero).AddHours(23.5);
        List<FileRow> files = [];
        var videos = await w.Use<Db, List<VideoRow>>(db => db.Set<VideoRow>().AsNoTracking().ToListAsync());
        FileRow New(VideoRow v, string language, byte[] words, JsonObject x, FileStage stage)
        {
            var row = new FileRow
            {
                Id = Ids.New(), TitleId = v.TitleId, Season = v.Season, Episode = v.Episode, Language = Code(language), VideoPath = v.Path, VideoStamp = v.Stamp, Path = Path.ChangeExtension(v.Path, $"{Code(language)}.srt"), Hash = store.Put(words),
                From = x.Text("from") switch { "hand" => SubtitleFrom.Hand, "file" => SubtitleFrom.File, "copy" => SubtitleFrom.Copy, "came" => SubtitleFrom.Film, _ => SubtitleFrom.Service }, Fit = x.Text("fit") == "likely" ? SubtitleFit.Likely : SubtitleFit.Sure,
                Moved = x.Text("moved") is { } by ? -double.Parse(by, System.Globalization.CultureInfo.InvariantCulture) : null, At = x.Moment("at") ?? now, Stage = stage, GoneAt = stage is FileStage.Gone ? now : null,
                Offer = x.Text("from") is "site" or "hand" ? $"opensubtitles:{Offer(v.TitleId, v.Season, v.Episode, Code(language), 0)}" : null,
            };
            files.Add(row);
            return row;
        }

        foreach (var (id, h) in s["have"]!.AsObject())
            foreach (var v in videos.Where(v => v.TitleId == Title(id).MovoId))
                foreach (var language in h!.AsObject().Select(l => l.Key))
                    if (Cell(id, language, v.Season ?? 0, v.Episode ?? 0) is { } x && Had(x) && (x.Text("from") != "came" || s.Each("log").Any(h => h.Text("id") == id && h.Text("l") == language)))
                    {
                        var at = Path.ChangeExtension(v.Path, $"{Code(language)}.srt");
                        // One that came with the film stays as it is. movo knows it because it did something with it
                        var words = x.Text("from") == "came" ? File.ReadAllBytes(at) : Words(Title(id), language, v.Season ?? 0, v.Episode ?? 0, v.Minutes ?? 100, id == "interstellar").Bytes();
                        // Somebody can say that the letters in these are wrong, and movo puts them right
                        if (id == "knives-out" && language == "Hungarian") words = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(words).Replace('ő', 'õ').Replace('ű', 'û'));
                        File.WriteAllBytes(at, words);
                        New(v, language, words, x, FileStage.Here);
                    }

        await w.Rows(db => db.AddRange(files));
        survey.All();
        await survey.Go(default);
        var held = new List<(string Piece, Ready Words)>();
        await w.Use<Db>(async db =>
        {
            // Nobody has made any for only the foreign words, and movo has asked often enough
            if (site is not null)
                await db.Set<PieceRow>().Where(p => p.Kind == Kind.Foreign && p.Has == Has.Nothing).ExecuteUpdateAsync(u => u.SetProperty(p => p.Tries, 14).SetProperty(p => p.BeganAt, now.AddDays(-15)).SetProperty(p => p.LastAt, now.AddDays(-1)).SetProperty(p => p.NextAt, now.AddDays(6)));
            foreach (var p in await db.Set<PieceRow>().Where(p => p.Kind == Kind.Full).ToListAsync())
            {
                var (title, language) = (Worlds.Titles.First(t => t.MovoId == p.TitleId), Tongues.Need(p.Language).Name);
                var x = Cell(title.Id, language, p.Season ?? 0, p.Episode ?? 0);
                // Not the moment the stage opens. Without a sign-in nothing has been asked for yet
                if (p.Has is Has.Nothing && site is not null) p.NextAt = tonight;
                if (x.Text("why") == "none")
                    (p.Tries, p.PassedOver, p.LastAt, p.NextAt, p.BeganAt) = ((int)(x.Number("tries") ?? 1), (int)(x.Number("seen") ?? 0), x.Moment("last"), x.Moment("next"), x.Moment("last")?.AddDays(-(x.Number("tries") ?? 1)));
                if (x.Text("why") == "folder")
                    (p.Held, p.NextAt, p.Tries, p.LastAt) = (new(store.Put(Words(title, language, p.Season ?? 0, p.Episode ?? 0, Minutes(title, p.Season ?? 0, p.Episode ?? 0)).Bytes()), SubtitleFrom.Service, SubtitleFit.Sure,
                        $"Found {language} subtitles made for this copy", Offer: $"opensubtitles:{Offer(p.TitleId, p.Season, p.Episode, p.Language, 0)}"), null, 1, now.AddHours(-2));
                if (x.Text("st") == "bad") (p.WrongBy, p.WrongAt) = (x.Text("by"), now.AddMinutes(-20));
                // What movo passed over because it is for a longer version
                if (x.Text("why") == "none" || title.Id == "whiplash" && language == "Hungarian")
                    db.Add(new RefusalRow { Place = RefusalRow.Of(p.TitleId, p.Season, p.Episode), Offer = $"opensubtitles:{Offer(p.TitleId, p.Season, p.Episode, p.Language, 4)}", Stamp = videos.First(v => v.Path == p.VideoPath).Stamp, Why = $"14 minutes longer than this {(p.Season is null ? "film" : "episode")}, so it can't fit", At = now.AddDays(-2) });
            }

            // Whoever asked and still waits hears about it when they come
            foreach (var (key, tell) in s["tell"] as JsonObject ?? [])
                foreach (var (person, on) in tell!.AsObject()) db.Add(new TellRow { PersonId = person, TitleId = Title(key.Split('/')[0]).MovoId, Language = Code(key.Split('/')[1]), On = (bool)on! });
            await db.SaveChangesAsync();
            var home = await survey.Household(default);
            var asked = await db.Set<Follow>().AsNoTracking().SelectMany(f => db.Set<Follow>().Where(x => x.TitleId == f.TitleId)).ToListAsync();
            var requests = await w.Host.Services.GetRequiredService<IRequests>().Askers([.. videos.Select(v => v.TitleId).Distinct()]);
            foreach (var p in (await db.Set<PieceRow>().AsNoTracking().Where(p => p.Has == Has.Nothing && p.Auto).ToListAsync()).DistinctBy(p => (p.TitleId, p.Language)))
                foreach (var person in requests.GetValueOrDefault(p.TitleId, []).Where(x => home.Of(x).Contains(p.Language)))
                    if (await db.Set<TellRow>().FindAsync(person, p.TitleId, p.Language) is null) db.Add(new TellRow { PersonId = person, TitleId = p.TitleId, Language = p.Language, On = true });
            await db.SaveChangesAsync();
        });

        // ---------- What happened, the newest first. What was there before has other words, or an undo would change nothing ----------
        var after = files.ToDictionary(f => (f.TitleId, f.Season, f.Episode, f.Language), f => f.Id);
        List<object> lines = [];
        foreach (var h in s.Each("log"))
        {
            var (title, language, season, episode) = (Title(h.Text("id")!), h.Text("l")!, (int)(h.Number("s") ?? 0), (int)(h.Number("n") ?? 0));
            if (videos.FirstOrDefault(v => v.TitleId == title.MovoId && (v.Season ?? 0) == season && (v.Episode ?? 0) == episode) is not { } v) continue;
            var place = (v.TitleId, v.Season, v.Episode, Code(language));
            var was = h["was"] is JsonObject old && Had(old) ? New(v, language, FakeWords.Lines(Code(language), Number(title, season, episode), v.Minutes ?? 100).Moved(2.4).Bytes(), old, FileStage.Gone) : null;
            if (was is not null) lines.Add(was);
            lines.Add(new ChangeRow { Id = Ids.New(), At = h.Moment("at")!.Value, TitleId = v.TitleId, Season = v.Season, Episode = v.Episode, Language = Code(language), Text = h.Text("text")!, By = h.Text("by") is { Length: > 0 } by ? by : null, Before = was?.Id, After = after.GetValueOrDefault(place), Undone = h.Is("undone") });
            if (was is not null) after[place] = was.Id; else after.Remove(place);
        }

        await w.Rows(db => db.AddRange(lines));

        // The requests say it, too. These lines came with the film
        await w.Rows(db =>
        {
            foreach (var r in w.State.Each("requests"))
                foreach (var l in r.Each("log").Where(l => l.Text("text")!.Contains(" subtitles ", StringComparison.Ordinal))) db.Add(new Step { RequestId = r.Text("id")!, At = l.Moment("at")!.Value, Text = l.Text("text")!, Plain = l.Text("text")! });
        });
        // The files from above are new to movo. Without any it has nothing to read, and a setup without a key for the movie database asks for nothing
        if (files.Count > 0) await w.Rounds.Now("ScanLoop");
        // Signing in at the service was this program, and nobody's new device
        await w.Rows(db => db.Sessions.RemoveRange(db.Sessions.Where(x => x.Device == "stage")));
        w.Forget();
        if (Locked(w)) Machine.Shut(Films, true);
    }

    // ---------- The folder that can only be read ----------

    public const string Films = "/media/Movies";
    public static bool Locked(World w) => (w.State["subs"]?["have"] as JsonObject ?? []).Any(t => (t.Value as JsonObject ?? []).Any(l => l.Value.Text("why") == "folder"));

    /// <summary>Whoever presses "Check again" has put it right by then.</summary>
    public static void Pressed(string path) { if (path.EndsWith("/subtitles/folders/check", StringComparison.Ordinal)) Machine.Shut(Films, false); }

    // ---------- The service ----------

    static async Task SignIn(World w, JsonObject site, DateTimeOffset now)
    {
        var (service, state) = (w.Outside.Words, site.Text("state"));
        (service.Most, service.Used) = ((int)site.Number("max")!, (int)site.Number("used")!);
        var tried = await w.Ask("nora", "POST", "/subtitles/site/try", new { user = site.Text("user"), password = "a-password", key = Key });
        await w.Ask("nora", "PUT", "/subtitles/site", new { ticket = tried.Text("ticket") });
        if (state == "denied")
        {
            if (site.Text("why") == "key") service.RefusesKey = true; else service.Refuses = true;
            await w.Ask("nora", "POST", "/subtitles/site/check");
            await w.Set<OpenSubtitlesAccount>(a => a.RefusedAt = new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero).AddMinutes(9 * 60 + 10));
        }
        else if (state == "down")
        {
            service.Down = true;
            w.Clock.Set(new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero).AddMinutes(18 * 60 + 20));
            await w.Ask("nora", "POST", "/subtitles/site/check");
            w.Clock.Set(now);
            await w.Ask("nora", "POST", "/subtitles/site/check");
            service.BackOnAsk = true;
        }
        else await w.Set<OpenSubtitlesAccount>(a => a.GoesOnAt = a.Left == 0 ? Again(now) : null);
    }

    /// <summary>The service says that its day starts anew at 13:03.</summary>
    static DateTimeOffset Again(DateTimeOffset now) => new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero).AddMinutes(783) is var at && at > now ? at : at.AddDays(1);

    static int Offer(string titleId, int? season, int? episode, string code, int n) => (int)(Convert.ToUInt32(Ids.Hash($"{titleId}/{season}/{episode}/{code}")[..7], 16) % 90_000_000) * 10 + n;

    /// <summary>It has something for every title here, and the five that the prototype shows. Where nobody has made good ones yet, only the last two.</summary>
    static void Offers(World w, (string? Print, int? Tmdb, int? Season, int? Episode) what, IReadOnlyList<string> languages)
    {
        var service = w.Outside.Words;
        var titles = Worlds.Titles.Where(t => t.Number == what.Tmdb).Select(t => t.MovoId).ToList();
        var videos = w.Use<Db, List<VideoRow>>(db => db.Set<VideoRow>().AsNoTracking().Where(v => what.Print != null ? v.Fingerprint == what.Print : titles.Contains(v.TitleId) && v.Season == what.Season && v.Episode == what.Episode).ToListAsync()).GetAwaiter().GetResult();
        lock (service.All)
        {
            foreach (var v in videos)
                foreach (var asked in languages)
                {
                    var (title, code) = (Worlds.Titles.First(t => t.MovoId == v.TitleId), Tongues.Of(asked)!.Code);
                    var (season, episode, minutes) = (v.Season ?? 0, v.Episode ?? 0, v.Minutes ?? 100);
                    var none = Cell(title.Id, Tongues.Need(code).Name, season, episode) is { } x && x.Text("why") == "none" && !(x.Number("wait") is not null && x.Moment("next") <= w.Clock.GetUtcNow());
                    int Id(int n) => Offer(v.TitleId, v.Season, v.Episode, code, n);
                    // Made when somebody takes them, because most of them nobody ever does
                    Func<byte[]> Lines(double late) => () => FakeWords.Lines(code, Number(title, season, episode), minutes).Moved(late).Bytes();
                    var lines = Lines(0);
                    FakeOpenSubtitles.File New(int n, Func<byte[]> words, bool same = true) => new(Id(n), title.Number, asked, words)
                        { Season = v.Season, Episode = v.Episode, Prints = same && v.Fingerprint is { } p ? [p] : [], Release = same ? Path.GetFileNameWithoutExtension(v.Path) : $"{Sites.Plain(title.Name)}.{title.Year}.1080p.WEB-DL.x264-OTHER" };
                    service.All.RemoveAll(f => f.Id / 10 == Id(0) / 10);
                    if (!none)
                        service.All.AddRange([New(0, lines) with { Taken = 3120 }, New(1, Lines(-12), false) with { Rating = 9, Votes = 40 }, New(2, lines) with { Sounds = true }]);
                    service.All.AddRange([New(3, lines) with { Machine = true }, New(4, () => FakeWords.Lines(code, Number(title, season, episode) + 7, minutes + 16.5).Bytes(), false) with { Rating = 8, Votes = 12 }]);
                }
        }
    }
}
