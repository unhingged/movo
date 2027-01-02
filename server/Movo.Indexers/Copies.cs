using Movo.Contracts;

namespace Movo.Indexers;

/// <summary>What was said about the last cleaned copy of nCore's search page.</summary>
public sealed class LastCopy { public PageCopyView? View { get; set; } }

/// <summary>Makes a cleaned copy of nCore's search page, so that somebody can write the search from it. It stays on this server until a person gives it away.</summary>
public sealed class Copies(NCore ncore, Book book, DataFolder data, Settings settings, TimeProvider clock)
{
    string Path => data.In("copies", "ncore-search.html");

    public async Task<PageCopyView?> Last(CancellationToken cancel) => File.Exists(Path) ? (await settings.Get<LastCopy>(cancel)).View : null;

    public async Task<PageCopyView> Make(string id, CancellationToken cancel)
    {
        await Check(id, cancel);
        var copy = PageCopy.Of(await ncore.SearchPage(cancel), ncore.Name);
        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
        await File.WriteAllTextAsync(Path, copy.Html, cancel);
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(Path, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        var view = new PageCopyView(Path, copy.Results, copy.Removed, clock.GetUtcNow());
        await settings.Save(new LastCopy { View = view }, cancel);
        return view;
    }

    /// <summary>As plain text: a page of another site never runs on movo's address.</summary>
    public async Task<IResult> Open(string id, CancellationToken cancel)
    {
        await Check(id, cancel);
        return File.Exists(Path) ? Results.File(await File.ReadAllBytesAsync(Path, cancel), "text/plain; charset=utf-8") : throw Problem.Missing("There is no copy yet.");
    }

    async Task Check(string id, CancellationToken cancel)
    {
        if ((await book.Page(id, cancel)).Indexer.Site.Id != "ncore") throw new Problem("site", "Only nCore needs this.");
    }
}
