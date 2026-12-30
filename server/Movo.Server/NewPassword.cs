using System.Diagnostics;
using System.Runtime.InteropServices;
using Movo;

/// <summary>movo new-password owner: a link and a code for an owner who can't get in, for whoever sits at the server. Works while movo runs and while it doesn't.</summary>
static class NewPassword
{
    public static async Task<int> ForOwner(string[] args)
    {
        try
        {
            if (!OperatingSystem.IsWindows()) BecomeOwnerOf(args);
            await using var app = await MovoHost.Build(args, MovoHost.Find(), b => b.Logging.ClearProviders());
            if (app.Services.GetRequiredService<Gate>() is { Trouble: { } trouble } gate)
            {
                // This command writes no log
                if (gate.Why is { } why) Console.Error.WriteLine(why);
                throw trouble;
            }

            await using var scope = app.Services.CreateAsyncScope();
            var known = (await scope.ServiceProvider.GetRequiredService<Settings>().Get<ServerInfo>()).Address;
            var at = known ?? $"http://localhost:{app.Configuration["port"] ?? "6686"}";
            // From in here nobody can see the port that the compose file gives to people
            var port = known is null && Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true" ? "\nWhen your compose file has another port than 6686 in front, use that one in the link.\n" : "";
            var (link, code) = await scope.ServiceProvider.GetRequiredService<IPeople>().OwnerKey(at);
            Console.WriteLine($"Open this within 30 minutes and choose a new password:\n\n  {link}\n\nOr choose \"Forgot the password\" when you sign in, and type this code:\n\n  {code}\n{port}");
            return 0;
        }
        catch (Problem p)
        {
            Console.WriteLine(p.Message);
            return 1;
        }
    }

    /// <summary>Run by root, it would leave files in the data folder that movo can't write any more. So it goes on as the one the folder belongs to.</summary>
    static void BecomeOwnerOf(string[] args)
    {
        var data = new ConfigurationBuilder().AddEnvironmentVariables().AddCommandLine(args).Build()["data"];
        if (Environment.UserName != "root" || !Directory.Exists(data)) return;
        using var ask = Process.Start(new ProcessStartInfo("stat", [OperatingSystem.IsMacOS() ? "-f" : "-c", "%u %g", data]) { RedirectStandardOutput = true })!;
        if (ask.StandardOutput.ReadToEnd().Split(' ') is not [var user, var group] || SetGroup(uint.Parse(group)) != 0 || SetUser(uint.Parse(user)) != 0) throw new Problem("user", "Run this as the user movo runs as.");
    }

    [DllImport("libc", EntryPoint = "setuid")]
    static extern int SetUser(uint id);

    [DllImport("libc", EntryPoint = "setgid")]
    static extern int SetGroup(uint id);
}
