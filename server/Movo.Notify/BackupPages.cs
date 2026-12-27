using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;
using Movo.Contracts;

namespace Movo.Notify;

/// <summary>
/// /api/backup, for the owner. One exception: on a new server where nobody has an account yet, whoever sets it up may put a backup back, because
/// that makes its owner the owner here. So they prove first what they would prove to make the owner's account.
/// </summary>
public static class BackupPages
{
    const long Most = 4L * 1024 * 1024 * 1024;

    public static void Map(RouteGroupBuilder at)
    {
        at.MapGet("", async (HttpContext c, Caller? me, Db db, INewServer free, Settings settings, Backups backups, IUpdates updates, IConfiguration config, CancellationToken cancel) =>
        {
            await May(c, me, db, free, cancel, look: true);
            var plan = await settings.Get<BackupPlan>(cancel);
            return new BackupsView(backups.Folder, plan.Every, plan.Trouble, backups.OpensElsewhere(), config["running"] ?? MovoHost.Version, await backups.List(cancel), ServerPages.Of(await updates.State(cancel)));
        }).AllowAnonymous();

        at.MapPut("/every", async (SaveBackupEvery say, Db db, Live live, CancellationToken cancel) =>
        {
            await db.Change<BackupPlan>(p => p.Every = say.Every, cancel);
            await live.Changed("notify", "health");
            return Results.NoContent();
        }).OwnerOnly();

        at.MapPost("", async (Backups backups, CancellationToken cancel) =>
        {
            var id = await backups.Make(Backups.Usual, cancel);
            return (await backups.List(cancel)).First(b => b.Id == id);
        }).OwnerOnly();

        // For a backup that a newer movo made. A new server hasn't looked for one yet
        at.MapPost("/update", async (HttpContext c, Caller? me, Db db, INewServer free, IUpdates updates, CancellationToken cancel) =>
        {
            await May(c, me, db, free, cancel);
            var now = await updates.State(cancel);
            if (now.Newer is null) now = await updates.Look(cancel);
            if (now.Newer is null) throw new Problem("update", now.Trouble ?? "movo found no newer version to get. Try again later.");
            await updates.Start(cancel);
            return Results.NoContent();
        }).AllowAnonymous();

        // Encrypted as it lies there
        at.MapGet("/{id}/file", (string id, Backups backups) => Results.File(backups.Find(id), "application/octet-stream", id)).OwnerOnly();

        at.MapPost("/upload", async (HttpContext c, Caller? me, Db db, INewServer free, Backups backups) =>
        {
            // Before a byte of the file is read
            await May(c, me, db, free, c.RequestAborted);
            if (c.Request.ContentLength > Most) throw new Problem("file", "This file is too large to be a backup from movo.");
            if (c.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } size) size.MaxRequestBodySize = Most;
            var id = await backups.Take(c.Request.Body, c.RequestAborted);
            return (await backups.List(c.RequestAborted)).First(b => b.Id == id);
        }).AllowAnonymous();

        at.MapPost("/{id}/restore", async (string id, RestoreBackup say, HttpContext c, Caller? me, Db db, INewServer free, Backups backups, IUpdates updates, CancellationToken cancel) =>
        {
            var fresh = await May(c, me, db, free, cancel);
            var back = await backups.Restore(id, say.Password, fresh, cancel);
            // A clean start is the surest way for every part to forget what it had in memory
            if (fresh || !updates.CanRestart) return back;
            await using (var now = await c.RequestServices.GetRequiredService<IDbContextFactory<Db>>().CreateDbContextAsync(default)) await new Settings(now).Save(new QuietStart { On = true }, default);
            await updates.Restart(default);
            return back with { Restarts = true };
        }).AllowAnonymous();
    }

    /// <summary>True for whoever may set up a new server, false for the owner. Everybody else is turned away. Admins may look at the list, and do nothing with it.</summary>
    static async Task<bool> May(HttpContext c, Caller? me, Db db, INewServer free, CancellationToken cancel, bool look = false)
    {
        if (me?.Role is Role.Owner || look && me?.Role is Role.Admin) return false;
        if (me is not null) throw Problem.NotAllowed("Only the owner can do this.");
        if (await db.People.AnyAsync(cancel)) throw new Problem("signed-out", "Sign in first.", status: 401);
        await free.Check(c, c.Request.Headers["X-Movo-Code"], cancel);
        return true;
    }
}
