using System.Collections.Concurrent;
using System.Globalization;
using System.IO.Compression;
using System.Text;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace Movo.Fakes.Outside;

/// <summary>
/// A daily file with made-up scores for the made-up titles of <see cref="FakeTmdb"/>. /imdb/switch?down=true makes it stop answering, and ?day=2 is another day
/// with other scores. A test can put anything else in the place of the answer.
/// </summary>
public sealed class FakeImdb : IOutside
{
    public string Name => "imdb";
    public bool Down { get; set; }
    public int Day { get; set; } = 1;
    /// <summary>What it is asked with: the tag of the file somebody has already, or nothing.</summary>
    public ConcurrentQueue<string> Asked { get; } = new();
    public ConcurrentQueue<string> Agents { get; } = new();
    public Func<HttpContext, Task>? Instead { get; set; }

    public const string Head = "tconst\taverageRating\tnumVotes\n";

    /// <summary>The titles in the order IMDb has them: as words, so tt10000001 stands before tt9000101.</summary>
    public static string Text(int day) => Head + string.Concat(FakeTmdb.Titles.Where(t => t.Votes > 0).Select(t => (t.Imdb, Score(t, day), t.Votes * 3 + day)).Append(("tt10000001", 6.6, 12)).Append(("tt0000001", 5.7, 2100))
        .OrderBy(r => r.Item1, StringComparer.Ordinal).Select(r => string.Create(CultureInfo.InvariantCulture, $"{r.Item1}\t{r.Item2:0.0}\t{r.Item3}\n")));

    public static double Score(FakeTmdb.Title t, int day) => Math.Clamp(Math.Round(t.Rating - .4 + t.Id % 5 * .2 + day * .1, 1), 1, 10);

    public static byte[] Pack(string text)
    {
        using var to = new MemoryStream();
        using (var zip = new GZipStream(to, CompressionLevel.Fastest, true)) zip.Write(Encoding.UTF8.GetBytes(text));
        return to.ToArray();
    }

    public void Map(IEndpointRouteBuilder at)
    {
        at.MapGet("/switch", (bool? down, int? day) => { (Down, Day) = (down ?? Down, day ?? Day); return $"down: {Down}, day: {Day}"; });
        at.MapGet("/title.ratings.tsv.gz", async (HttpContext c) =>
        {
            var had = c.Request.Headers.IfNoneMatch.ToString();
            Asked.Enqueue(had);
            Agents.Enqueue(c.Request.Headers.UserAgent.ToString());
            if (Down) { c.Response.StatusCode = 503; return; }
            if (Instead is { } other) { await other(c); return; }
            var tag = $"\"made-up-{Day}\"";
            c.Response.Headers.ETag = tag;
            if (had == tag) { c.Response.StatusCode = 304; return; }
            var file = Pack(Text(Day));
            c.Response.ContentType = "binary/octet-stream";
            c.Response.ContentLength = file.Length;
            c.Response.Headers.LastModified = new DateTimeOffset(2026, 12, Math.Clamp(Day, 1, 28), 0, 34, 28, TimeSpan.Zero).ToString("R");
            await c.Response.Body.WriteAsync(file);
        });
    }
}
