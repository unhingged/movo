using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Compression;
using System.Text;
using Movo.Contracts;

namespace Movo.Catalogue;

/// <summary>What somebody who asks for a picture can open besides JPEG and PNG. Only what they call by its name counts: "image/*" is also said by older apps, and those can't.</summary>
public readonly record struct Opens(bool Avif, bool Webp)
{
    public static readonly Opens All = new(true, true);

    public static Opens By(HttpContext c)
    {
        var all = c.Request.GetTypedHeaders().Accept;
        bool Says(string type) => all.Any(a => a.MediaType.Equals(type, StringComparison.OrdinalIgnoreCase) && a.Quality is null or > 0);
        return new(Says("image/avif"), Says("image/webp"));
    }
}

/// <summary>
/// Makes the pictures smaller that lie here, one after the other, while nobody watches. Whoever opens a page never waits for it: a new picture is shown as TMDB sent it, until the smaller one is
/// ready. TMDB's own file goes when nobody has asked for it for a day. An older app or browser that asks again gets it anew. Pictures of episodes are too small already: see <see cref="Stills"/>.
/// </summary>
public sealed class Smaller(IServiceScopeFactory scopes, ILogger<Smaller> log, Art art, DataFolder data) : Loop(scopes, log)
{
    /// <summary>Beside a picture that doesn't get smaller, so that it isn't tried again and again.</summary>
    public const string Same = ".same";
    static readonly TimeSpan Turn = TimeSpan.FromMinutes(5), Longest = TimeSpan.FromSeconds(30);
    readonly string folder = data.In("art");
    readonly HashSet<string> broken = [];

    protected override TimeSpan Begins => TimeSpan.FromMinutes(5);
    protected override TimeSpan Every => TimeSpan.FromMinutes(2);
    protected override string What => "making pictures smaller";

    public override async Task Once(IServiceProvider services, CancellationToken cancel)
    {
        if (!art.MakesSmaller || !Directory.Exists(folder) || services.GetService<IPress>() is not { } press) return;
        var all = new DirectoryInfo(folder).GetFiles();
        var names = all.Select(f => f.Name).ToHashSet();
        var ours = all.Where(f => f.Extension is ".jpg" or ".jpeg" or ".png").OrderByDescending(f => f.LastAccessTimeUtc).ToList();
        bool Has(FileInfo f) => names.Contains(f.Name + Art.Avif) || names.Contains(f.Name + Art.Webp);

        foreach (var f in ours.Where(f => Has(f) && f.LastAccessTimeUtc < DateTime.UtcNow.AddDays(-1)))
            try { f.Delete(); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }

        var since = Stopwatch.GetTimestamp();
        foreach (var f in ours.Where(f => !f.Name.StartsWith(Art.Still, StringComparison.Ordinal) && !Has(f) && !names.Contains(f.Name + Same) && !broken.Contains(f.Name)))
        {
            var began = Stopwatch.GetTimestamp();
            if (await Make(press, f, cancel) is Pressed.Later) return;
            // What somebody opened meanwhile comes before what lies here for long
            if (Stopwatch.GetElapsedTime(since) > Turn) { Nudge(); return; }
            await Task.Delay(Stopwatch.GetElapsedTime(began) is var took && took < Longest ? took : Longest, cancel);
        }
    }

    async Task<Pressed> Make(IPress press, FileInfo f, CancellationToken cancel)
    {
        try
        {
            var (wanted, came) = (f.LastAccessTimeUtc, f.LastWriteTimeUtc);
            var bytes = await File.ReadAllBytesAsync(f.FullName, cancel);
            var (usual, clear) = Colours(bytes);
            var to = f.FullName + (clear ? Art.Webp : Art.Avif);
            var went = usual && Art.Look(bytes) is var (_, wide, high) ? await press.Press(f.FullName, to, wide, high, cancel: cancel) : Pressed.Same;
            if (went is Pressed.Same) await File.WriteAllBytesAsync(to = f.FullName + Same, [], cancel);
            if (went is Pressed.Broken) broken.Add(f.Name);
            // Its age counts from the day TMDB sent it. And to read it here isn't to want it
            if (went is Pressed.Made or Pressed.Same) { File.SetLastWriteTimeUtc(to, came); File.SetLastAccessTimeUtc(to, wanted); }
            File.SetLastAccessTimeUtc(f.FullName, wanted);
            return went;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            broken.Add(f.Name);
            return Pressed.Broken;
        }
    }

    /// <summary>
    /// Usual: in the colours of every screen (sRGB). A picture that says it has others stays as it is, or its colours would change, and so does one made for printing. Clear: one can see through it.
    /// The file comes from outside, so whatever doesn't add up isn't usual.
    /// </summary>
    public static (bool Usual, bool Clear) Colours(ReadOnlySpan<byte> b)
    {
        try { return b[0] == 0x89 ? Png(b) : (Jpeg(b), false); }
        catch (Exception e) when (e is ArgumentOutOfRangeException or IndexOutOfRangeException or InvalidDataException or IOException) { return (false, false); }
    }

    static bool Jpeg(ReadOnlySpan<byte> b)
    {
        for (var i = 2; b[i] == 0xFF;)
        {
            var kind = b[i + 1];
            if (kind == 0xFF) { i++; continue; }
            var part = b.Slice(i + 4, BinaryPrimitives.ReadUInt16BigEndian(b[(i + 2)..]) - 2);
            if (kind == 0xDA) return true;
            // One colour or three. Four are for printing
            if (kind is >= 0xC0 and <= 0xCF and not (0xC4 or 0xC8 or 0xCC) && part[5] is not (1 or 3)) return false;
            // Red, green and blue as they are, which nearly no JPEG does
            if (kind == 0xEE && part.Length >= 12 && part[..5].SequenceEqual("Adobe"u8) && part[11] == 0) return false;
            if (kind == 0xE2 && part.StartsWith("ICC_PROFILE\0"u8) && part[12] == 1 && !Screen(part[14..])) return false;
            i += part.Length + 4;
        }

        return false;
    }

    static (bool, bool) Png(ReadOnlySpan<byte> b)
    {
        var (usual, clear) = (true, b[25] is 4 or 6);
        for (var i = 8; ;)
        {
            var kind = b.Slice(i + 4, 4);
            var part = b.Slice(i + 8, BinaryPrimitives.ReadInt32BigEndian(b[i..]));
            if (kind.SequenceEqual("IDAT"u8)) return (usual, clear);
            if (kind.SequenceEqual("tRNS"u8)) clear = true;
            if (kind.SequenceEqual("iCCP"u8))
            {
                using var zip = new ZLibStream(new MemoryStream(part[(part.IndexOf((byte)0) + 2)..].ToArray()), CompressionMode.Decompress);
                // A small file can unpack into a huge one. What a profile is called stands near its beginning
                var most = new byte[65536];
                usual = Screen(most.AsSpan(0, zip.ReadAtLeast(most, most.Length, throwOnEndOfStream: false)));
            }

            i += part.Length + 12;
        }
    }

    /// <summary>Whether a colour profile is that of a screen, by what it is called. "c2" is the short sRGB that some programs write.</summary>
    static bool Screen(ReadOnlySpan<byte> icc)
    {
        for (var i = 0; i < Math.Min(BinaryPrimitives.ReadInt32BigEndian(icc[128..]), 100); i++)
        {
            var tag = icc.Slice(132 + i * 12, 12);
            if (!tag[..4].SequenceEqual("desc"u8)) continue;
            var text = icc.Slice(BinaryPrimitives.ReadInt32BigEndian(tag[4..]), BinaryPrimitives.ReadInt32BigEndian(tag[8..]));
            var name = text[..4].SequenceEqual("mluc"u8)
                ? Encoding.BigEndianUnicode.GetString(text.Slice(BinaryPrimitives.ReadInt32BigEndian(text[24..]), BinaryPrimitives.ReadInt32BigEndian(text[20..])))
                : Encoding.ASCII.GetString(text.Slice(12, BinaryPrimitives.ReadInt32BigEndian(text[8..])));
            return name.Trim('\0', ' ') is var said && (said.Equals("c2", StringComparison.OrdinalIgnoreCase) || said.Contains("srgb", StringComparison.OrdinalIgnoreCase));
        }

        return false;
    }
}
