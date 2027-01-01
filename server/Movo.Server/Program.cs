using Movo;

if (args is ["new-password", "owner", .. var rest]) return await NewPassword.ForOwner(rest);
if (args is ["keep", .. var how]) return await Movo.Keeper.Keep.Run(how, MovoHost.Version);

// A thread that reads from a slow disk is taken until the disk answers. .NET begins with one for each processor and adds others slowly, and until then nobody gets an answer, not even to a question
// that needs no disk. Measured with 2 processors and a slow disk while movo only did its own work: 6 of 271 questions took over a second, the slowest 2.3 s. With 32 threads from the start none of
// 334 did, the slowest 0.3 s
ThreadPool.GetMinThreads(out var threads, out var others);
ThreadPool.SetMinThreads(Math.Max(threads, 32), others);

// Before anything is touched. On a Mac two programs can share a port, and then the wrong one answers
var settings = new ConfigurationBuilder().AddEnvironmentVariables().AddCommandLine(args).Build();
var said = settings.GetValue("port", 6686);
if (await Listens(said)) return Taken(said);

WebApplication app;
for (var listening = false;;)
{
    // In there it copies its data after an update, and takes it over
    var meanwhile = Meanwhile.Open(settings);
    app = await MovoHost.Build(args, MovoHost.Find(), b => Opening.Last(b.Services, meanwhile));
    var ending = app.Services.GetRequiredService<Ending>();
    try { await app.StartAsync(); }
    catch (IOException e) when (e.InnerException is Microsoft.AspNetCore.Connections.AddressInUseException) { return Taken(said); }

    // In a container the port outside is whatever the compose file says, and Control C would only close the log
    Console.WriteLine(Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER") == "true"
        ? $"movo {MovoHost.Version} is running. Open it at the port from your compose file, usually http://localhost:{said}."
        : $"movo {MovoHost.Version} is running at http://localhost:{said}. Press Control C to stop it.");
    app.Services.GetRequiredService<ILoggerFactory>().CreateLogger(MovoHost.Opened).LogInformation("movo {Version} is running at port {Port}", MovoHost.Version, said);
    if (app.Configuration["kept"] is not null && !listening)
    {
        new Thread(Listen) { IsBackground = true }.Start();
        listening = true;
    }

    await app.WaitForShutdownAsync();
    await app.DisposeAsync();
    if (!ending.Again) return ending.Code;
    args = [.. args.Where(a => !a.StartsWith("--trial", StringComparison.Ordinal) && !a.StartsWith("--after", StringComparison.Ordinal)), "--after=asked"];
}

static async Task<bool> Listens(int port)
{
    if (!OperatingSystem.IsMacOS()) return System.Net.NetworkInformation.IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners().Any(l => l.Port == port);
    // A Mac only lists what belongs to the same user, so ask the port itself
    using var ask = new System.Net.Sockets.TcpClient();
    try { await ask.ConnectAsync("localhost", port); return true; }
    catch (System.Net.Sockets.SocketException) { return false; }
}

static int Taken(int port)
{
    Console.WriteLine($"Port {port} is taken. Another program on this computer already uses it. Choose a free one, such as --port {(port == 6687 ? 6688 : 6687)}.");
    return Ending.PortTaken;
}

// The keeper says "go" once a new version has proven itself. When it lets go of this end, or is gone itself, movo finishes
void Listen()
{
    while (Console.ReadLine() is { } word)
        if (word == "go") app.Services.GetRequiredService<Gate>().Proven().GetAwaiter().GetResult();
    app.Lifetime.StopApplication();
}
