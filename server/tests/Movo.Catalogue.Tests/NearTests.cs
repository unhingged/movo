using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;

namespace Movo.Catalogue.Tests;

/// <summary>Real names, because what somebody confuses are real films. No question to anybody.</summary>
public class NearTests
{
    static readonly string[] Names =
    [
        "Interstellar", "Inception", "Interview with the Vampire", "Dune", "Dune: Part Two", "Dunkirk", "The Godfather", "The Godfather Part II", "The Godfather Part III", "The Shawshank Redemption", "Star Wars", "Star Trek", "Spider-Man", "Spider-Man 2", "Spider-Man: No Way Home",
        "WALL·E", "The Lord of the Rings: The Fellowship of the Ring", "The Lord of the Rings: The Two Towers", "The Lord of the Rings: The Return of the King", "Harry Potter and the Philosopher's Stone", "Harry Potter and the Chamber of Secrets", "Harry Potter and the Goblet of Fire",
        "Breaking Bad", "Better Call Saul", "Stranger Things", "Game of Thrones", "House of the Dragon", "House", "Her", "Heat", "Hercules", "Eternal Sunshine of the Spotless Mind", "Everything Everywhere All at Once", "Blade Runner", "Blade Runner 2049", "Schindler's List", "Amélie",
        "Le Fabuleux Destin d'Amélie Poulain", "Léon: The Professional", "Pirates of the Caribbean: The Curse of the Black Pearl", "The Silence of the Lambs", "Se7en", "Seven Samurai", "The Matrix", "The Matrix Reloaded", "Mad Max: Fury Road", "Mad Max", "Severance", "Shōgun", "Slow Horses",
        "Paddington", "Paddington 2", "Past Lives", "Parasite", "Portrait of a Lady on Fire", "Ratatouille", "The Grand Budapest Hotel", "Moneyball", "Ocean's Eleven", "Ocean's Twelve", "Ocean's Thirteen", "Rocky", "Rocky II", "Csillagok között", "A remény rabjai", "Gyűrűk ura", "Macskafogó", "Saul fia",
        "Üvegtigris", "Üvegtigris 2.", "It", "Up", "Us", "Alien", "Aliens", "Fight Club", "Monsters, Inc.", "1917", "300", "2001: A Space Odyssey", "The Big Lebowski", "O Brother, Where Art Thou?", "Dr. Strangelove", "Ghostbusters", "Ferris Bueller's Day Off", "Arrival", "Bluey", "The Bear",
    ];

    [Theory]
    [InlineData("interstelar", "Interstellar")]
    [InlineData("intersteller", "Interstellar")]
    [InlineData("intrestellar", "Interstellar")]
    [InlineData("intertsellar", "Interstellar")]
    [InlineData("inseption", "Inception")]
    [InlineData("dnue", "Dune")]
    [InlineData("dune 2", "Dune: Part Two")]
    [InlineData("dune part 2", "Dune: Part Two")]
    [InlineData("godfater", "The Godfather")]
    [InlineData("the god father", "The Godfather")]
    [InlineData("godfather 2", "The Godfather Part II")]
    [InlineData("godfather 3", "The Godfather Part III")]
    [InlineData("shawshank", "The Shawshank Redemption")]
    [InlineData("shawshenk redemtion", "The Shawshank Redemption")]
    [InlineData("starwars", "Star Wars")]
    [InlineData("star wras", "Star Wars")]
    [InlineData("spiderman", "Spider-Man")]
    [InlineData("spider man 2", "Spider-Man 2")]
    [InlineData("spiderman no way home", "Spider-Man: No Way Home")]
    [InlineData("wall-e", "WALL·E")]
    [InlineData("walle", "WALL·E")]
    [InlineData("lord of teh rings two towers", "The Lord of the Rings: The Two Towers")]
    [InlineData("return of the king", "The Lord of the Rings: The Return of the King")]
    [InlineData("harry poter filosofers stone", "Harry Potter and the Philosopher's Stone")]
    [InlineData("hary potter chamber", "Harry Potter and the Chamber of Secrets")]
    [InlineData("breaking bda", "Breaking Bad")]
    [InlineData("braking bad", "Breaking Bad")]
    [InlineData("beter call soul", "Better Call Saul")]
    [InlineData("stranger thigns", "Stranger Things")]
    [InlineData("strangers things", "Stranger Things")]
    [InlineData("game of throns", "Game of Thrones")]
    [InlineData("house dragon", "House of the Dragon")]
    [InlineData("eternal sunshine", "Eternal Sunshine of the Spotless Mind")]
    [InlineData("spotless mind", "Eternal Sunshine of the Spotless Mind")]
    [InlineData("everything everywhere", "Everything Everywhere All at Once")]
    [InlineData("everywhere everything", "Everything Everywhere All at Once")]
    [InlineData("bladerunner", "Blade Runner")]
    [InlineData("blade runer 2049", "Blade Runner 2049")]
    [InlineData("shindlers list", "Schindler's List")]
    [InlineData("amelie", "Amélie")]
    [InlineData("amelie poulain", "Le Fabuleux Destin d'Amélie Poulain")]
    [InlineData("pirates carribean", "Pirates of the Caribbean: The Curse of the Black Pearl")]
    [InlineData("silence lambs", "The Silence of the Lambs")]
    [InlineData("samurai seven", "Seven Samurai")]
    [InlineData("matrix reloded", "The Matrix Reloaded")]
    [InlineData("fury road", "Mad Max: Fury Road")]
    [InlineData("severence", "Severance")]
    [InlineData("shogun", "Shōgun")]
    [InlineData("slow horse", "Slow Horses")]
    [InlineData("padington 2", "Paddington 2")]
    [InlineData("portrait lady fire", "Portrait of a Lady on Fire")]
    [InlineData("ratatouile", "Ratatouille")]
    [InlineData("ratatuille", "Ratatouille")]
    [InlineData("grand budapest", "The Grand Budapest Hotel")]
    [InlineData("budapest grand hotel", "The Grand Budapest Hotel")]
    [InlineData("oceans 11", "Ocean's Eleven")]
    [InlineData("oceans 13", "Ocean's Thirteen")]
    [InlineData("rocky 2", "Rocky II")]
    [InlineData("csillagok kozott", "Csillagok között")]
    [InlineData("csilagok között", "Csillagok között")]
    [InlineData("remeny rabjai", "A remény rabjai")]
    [InlineData("a gyuruk ura", "Gyűrűk ura")]
    [InlineData("macskafógó", "Macskafogó")]
    [InlineData("uvegtigris 2", "Üvegtigris 2.")]
    [InlineData("üveg tigris", "Üvegtigris")]
    [InlineData("it", "It")]
    [InlineData("aliens", "Aliens")]
    [InlineData("monsters inc", "Monsters, Inc.")]
    [InlineData("1917", "1917")]
    [InlineData("space odyssey 2001", "2001: A Space Odyssey")]
    [InlineData("big lebovski", "The Big Lebowski")]
    [InlineData("doctor strangelove", "Dr. Strangelove")]
    [InlineData("gost busters", "Ghostbusters")]
    [InlineData("ferris buellers", "Ferris Bueller's Day Off")]
    [InlineData("the baer", "The Bear")]
    public void The_right_name_is_the_nearest(string typed, string meant)
    {
        var order = Names.Select(n => (n, Like: Near.Like(new(typed), new(n)))).OrderByDescending(x => x.Like).ToList();
        Assert.True(order[0].n == meant && order[0].Like >= .68, string.Join(", ", order.Take(3).Select(o => $"{o.n} {o.Like:0.000}")));
    }

    [Theory]
    [InlineData("zzzzz")]
    [InlineData("asdfgh")]
    [InlineData("qwertyuiop")]
    [InlineData("xkcd")]
    [InlineData("the")]
    [InlineData("pizza margherita")]
    [InlineData("2050")]
    [InlineData("rocky 7")]
    [InlineData("szia uram")]
    public void Nothing_is_near_nonsense(string typed) => Assert.DoesNotContain(Names, n => Near.Like(new(typed), new(n)) >= Near.Good);

    /// <summary>The browser looks through what movo knows by itself, with the same rules. web/tests/near.mjs holds the web app and the prototype to this list.</summary>
    [Fact]
    public void The_browser_says_the_same()
    {
        static string Here([CallerFilePath] string file = "") => file;
        var list = JsonNode.Parse(File.ReadAllText(Path.Combine(Path.GetDirectoryName(Here())!, "../../../tests/near.json")))!;
        var names = list["names"]!.AsArray().Select(n => (string)n!).ToList();
        foreach (var (typed, says) in list["says"]!.AsObject())
        {
            var read = Typed.Read(typed, 2026);
            var mine = names.Select(n => (Name: n, Fit: read.Like([new(n)], null))).Where(x => x.Fit.Like > .3).ToDictionary(x => x.Name, x => x.Fit);
            var web = says!.AsArray().ToDictionary(x => (string)x![0]!, x => (Like: (double)x![1]!, Slip: (bool)x[2]!));
            Assert.True(mine.Keys.Concat(web.Keys).Distinct().All(n => (mine.TryGetValue(n, out var a) ? a.Like : .3) is var m && (web.TryGetValue(n, out var b) ? b.Like : .3) is var w && Math.Abs(m - w) < .002 && a.Slip == b.Slip),
                $"\"{typed}\": here {string.Join(", ", mine.Select(x => $"{x.Key} {x.Value.Like:0.000} {x.Value.Slip}"))}, in the browser {string.Join(", ", web.Select(x => $"{x.Key} {x.Value.Like:0.000} {x.Value.Slip}"))}");
        }
    }
}
