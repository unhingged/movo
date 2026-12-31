using Microsoft.EntityFrameworkCore;

namespace Movo.People;

/// <summary>In one home a picture belongs to one person. Whoever changes theirs or leaves frees it, because nothing but <see cref="Person.Picture"/> says who has it.</summary>
static class Pictures
{
    /// <summary>
    /// The ones movo gives to somebody new. The drawings themselves are in the web and the apps, under these ids. An app that is newer than movo may bring more:
    /// people can choose those too, and movo never gives them away by itself.
    /// </summary>
    public static readonly IReadOnlyList<string> Known = ["cat", "owl", "ghost", "dog", "popcorn", "moon", "ticket", "curtain", "sofa", "mug", "reel", "lolly"];

    /// <summary>For somebody who comes in: what they wish for, or else one that nobody here has. Null when all are taken. Only in the turn that adds the person, or two people could get the same.</summary>
    public static async Task<string?> FreePicture(this Db db, string? wish, CancellationToken cancel)
    {
        var taken = await db.People.Where(p => p.Picture != null).Select(p => p.Picture!).ToListAsync(cancel);
        if (wish is not null && !taken.Contains(wish)) return wish;
        var free = Known.Except(taken).ToArray();
        return free.Length == 0 ? null : free[Random.Shared.Next(free.Length)];
    }

    /// <summary>Only in the turn that saves it, as <see cref="FreePicture"/>.</summary>
    public static async Task PictureMustBeFree(this Db db, string? picture, string myId, CancellationToken cancel)
    {
        if (picture is not null && await db.People.Where(p => p.Picture == picture && p.Id != myId).Select(p => p.Name).FirstOrDefaultAsync(cancel) is { } name)
            throw new Problem("picture-taken", $"{name} has this picture already. Choose another one.", "picture", status: 409);
    }
}
