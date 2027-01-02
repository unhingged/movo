using System.Diagnostics;
using System.Net.Http.Json;
using System.Reflection;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Movo.Updates.Tests;

/// <summary>movo itself, started as people start it. Every start is its own process, because the data folder and the port belong to it.</summary>
public sealed class GateTests : IDisposable
{
    readonly string data = Directory.CreateTempSubdirectory("movo-gate-").FullName;
    readonly HttpClient http = new(new SocketsHttpHandler { UseCookies = false }) { Timeout = TimeSpan.FromSeconds(30) };
    readonly int port = Free();
    Process? movo;

    static readonly string Program = typeof(GateTests).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>().First(a => a.Key == "Movo.Server").Value!;

    static int Free()
    {
        using var any = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        any.Start();
        return ((System.Net.IPEndPoint)any.LocalEndpoint).Port;
    }

    async Task Start(params string[] more)
    {
        movo = Process.Start(new ProcessStartInfo("dotnet", [Program, $"--data={data}", $"--port={port}", .. more]) { RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true })!;
        var says = new System.Collections.Concurrent.ConcurrentQueue<string?>();
        movo.OutputDataReceived += (_, e) => says.Enqueue(e.Data);
        movo.ErrorDataReceived += (_, e) => says.Enqueue(e.Data);
        movo.BeginOutputReadLine();
        movo.BeginErrorReadLine();
        for (var n = 0; n < 600 && !movo.HasExited; n++) // A minute: on a busy computer several programs that start together take turns at the data
        {
            // While it still looks after its data it says so, and that isn't the answer these tests are about
            try { if (!(await http.GetStringAsync($"http://127.0.0.1:{port}/")).Contains("movo is starting", StringComparison.Ordinal)) return; }
            catch (HttpRequestException e) when (e.StatusCode is not (null or System.Net.HttpStatusCode.ServiceUnavailable)) { return; }
            catch (HttpRequestException) { }
            await Task.Delay(100);
        }

        throw new TimeoutException($"movo didn't answer{(movo.HasExited ? $" and ended with {movo.ExitCode}" : "")}. It said:\n{string.Join('\n', says)}");
    }

    async Task<(int Status, string Body)> Ask(string method, string path, object? body = null)
    {
        using var asks = new HttpRequestMessage(new(method), $"http://127.0.0.1:{port}{path}") { Content = body is null ? null : JsonContent.Create(body), Headers = { { "X-Movo", "1" }, { "Cookie", "movo=an-old-one; movo.session=an-old-one" } } };
        using var answer = await http.SendAsync(asks);
        return ((int)answer.StatusCode, await answer.Content.ReadAsStringAsync());
    }

    void Rights(UnixFileMode mode) => File.SetUnixFileMode(data, mode);

    public void Dispose()
    {
        if (movo is { HasExited: false }) { movo.Kill(true); movo.WaitForExit(); }
        movo?.Dispose();
        Rights(UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        Directory.Delete(data, true);
    }

    [Fact]
    public async Task Without_the_right_to_write_every_page_opens_and_every_address_says_why_until_it_is_put_right()
    {
        // The folder belongs to this user here, and movo gives its own folder the right to write back. So a file it can't open stands in for a stranger's folder
        File.WriteAllText(Path.Combine(data, "movo.db"), "");
        File.SetUnixFileMode(Path.Combine(data, "movo.db"), UnixFileMode.None);
        await Start();
        foreach (var (method, path) in new[] { ("GET", "/api/setup"), ("GET", "/api/me"), ("POST", "/api/session"), ("GET", "/api/anything") })
        {
            var (status, body) = await Ask(method, path, method is "POST" ? new { name = "a", password = "b" } : null);
            Assert.Equal(422, status);
            Assert.Equal("data", JsonDocument.Parse(body).RootElement.GetProperty("code").GetString());
        }

        Assert.Equal(503, (await Ask("GET", "/live/ready")).Status);
        Assert.NotInRange((await Ask("GET", "/")).Status, 500, 599);
        File.Delete(Path.Combine(data, "movo.db"));
        Assert.Equal(200, (await Ask("GET", "/api/setup")).Status);
        Assert.Equal(200, (await Ask("GET", "/live/ready")).Status);
        Assert.True(new FileInfo(Path.Combine(data, "movo.db")).Length > 0);
    }

    [Fact]
    public async Task While_a_new_version_is_tried_out_nothing_can_be_changed_until_the_keeper_says_go()
    {
        await Start("--trial=true", $"--kept={data}/home");
        Assert.Equal(200, (await Ask("GET", "/live/ready")).Status);
        Assert.Equal(200, (await Ask("GET", "/api/setup")).Status);
        var (status, body) = await Ask("PUT", "/api/setup/name", new { name = "Home" });
        Assert.Equal((503, "updating"), (status, JsonDocument.Parse(body).RootElement.GetProperty("code").GetString()));
        await movo!.StandardInput.WriteLineAsync("go");
        await movo.StandardInput.FlushAsync();
        for (var n = 0; n < 300 && (await Ask("PUT", "/api/setup/name", new { name = "Home" })).Status == 503; n++) await Task.Delay(100);
        Assert.NotEqual(503, (await Ask("PUT", "/api/setup/name", new { name = "Home" })).Status);
        // And when the keeper is gone, movo finishes too
        movo.StandardInput.Close();
        await movo.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(20));
        Assert.Equal(0, movo.ExitCode);
    }

    [Fact]
    public async Task A_taken_port_is_said_in_one_line_and_touches_nothing()
    {
        using var other = new System.Net.Sockets.TcpListener(System.Net.IPAddress.Loopback, 0);
        other.Start();
        var taken = ((System.Net.IPEndPoint)other.LocalEndpoint).Port;
        var place = Path.Combine(data, "new");
        using var second = Process.Start(new ProcessStartInfo("dotnet", [Program, $"--data={place}", $"--port={taken}"]) { RedirectStandardOutput = true, RedirectStandardError = true })!;
        var says = await second.StandardOutput.ReadToEndAsync();
        await second.WaitForExitAsync();
        Assert.Equal((76, ""), (second.ExitCode, await second.StandardError.ReadToEndAsync()));
        Assert.Equal($"Port {taken} is taken. Another program on this computer already uses it. Choose a free one, such as --port 6687.", says.Trim());
        Assert.False(Directory.Exists(place));
    }

    [Fact]
    public async Task Asking_while_a_new_movo_makes_its_database_hurts_neither()
    {
        for (var round = 0; round < 3; round++)
        {
            var place = Path.Combine(data, $"round-{round}");
            var all = Enumerable.Range(0, 6).Select(_ => Process.Start(new ProcessStartInfo("dotnet", [Program, "new-password", "owner", $"--data={place}"]) { RedirectStandardOutput = true, RedirectStandardError = true })!).ToArray();
            foreach (var asks in all)
            {
                using var one = asks;
                var (says, wrong) = (await one.StandardOutput.ReadToEndAsync(), await one.StandardError.ReadToEndAsync());
                await one.WaitForExitAsync();
                // On a busy computer the last of them waits longer than three seconds, and says so
                Assert.Equal(("This movo has no owner yet. Open it to set it up.", "", 1), (says.Replace("Another movo is opening this folder right now. This one goes on as soon as that is done.", "", StringComparison.Ordinal).Trim(), wrong, one.ExitCode));
            }
        }
    }

    /// <summary>The tables of 0.1.0, and less, so that there is something to do. movo starts, and at the same moment somebody asks for a new password in a terminal.</summary>
    [Fact]
    public async Task Programs_that_start_at_the_same_moment_on_older_data_wait_for_each_other()
    {
        await using (var old = new SqliteConnection($"Data Source={Path.Combine(data, "movo.db")};Pooling=False"))
        {
            await old.OpenAsync();
            await using var fill = old.CreateCommand();
            fill.CommandText = $"""
                {File.ReadAllText(Path.Combine(Tests, "Movo.Whole.Tests", "Stored", "0.1.0.sql"))}
                ALTER TABLE "Requests" DROP COLUMN "Note"; DROP TABLE "RequestWrongs"; DROP INDEX "IX_Invite_SecretHash";
                INSERT INTO "People" ("Id", "Name", "Role", "SkipsApproval", "JoinedAt") VALUES ('nora', 'Nora', 'Owner', 1, 0);
                """;
            await fill.ExecuteNonQueryAsync();
        }

        var all = Enumerable.Range(0, 4).Select(_ => Process.Start(new ProcessStartInfo("dotnet", [Program, "new-password", "owner", $"--data={data}"]) { RedirectStandardOutput = true, RedirectStandardError = true })!).ToArray();
        await Start();
        foreach (var asks in all)
        {
            using var one = asks;
            var (says, wrong) = (await one.StandardOutput.ReadToEndAsync(), await one.StandardError.ReadToEndAsync());
            await one.WaitForExitAsync();
            Assert.True(one.ExitCode == 0 && wrong.Length == 0, says + wrong);
        }

        Assert.Equal(401, (await Ask("GET", "/api/requests")).Status);
        using var ready = await http.GetAsync($"http://127.0.0.1:{port}/live/ready");
        Assert.Equal(System.Net.HttpStatusCode.OK, ready.StatusCode);
        await using var now = new SqliteConnection($"Data Source={Path.Combine(data, "movo.db")};Pooling=False");
        await now.OpenAsync();
        await using var look = now.CreateCommand();
        look.CommandText = """SELECT (SELECT count(*) FROM pragma_table_info('Requests') WHERE name = 'Note') || (SELECT count(*) FROM sqlite_master WHERE name IN ('RequestWrongs', 'IX_Invite_SecretHash')) || (SELECT count(*) FROM "People")""";
        Assert.Equal("121", await look.ExecuteScalarAsync());
    }

    static readonly string Tests = Folder();
    static string Folder([System.Runtime.CompilerServices.CallerFilePath] string path = "") => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(path)!, ".."));

    [Fact]
    public async Task A_new_password_for_the_owner_needs_an_owner()
    {
        using var asks = Process.Start(new ProcessStartInfo("dotnet", [Program, "new-password", "owner", $"--data={data}"]) { RedirectStandardOutput = true })!;
        var says = await asks.StandardOutput.ReadToEndAsync();
        await asks.WaitForExitAsync();
        Assert.Equal(1, asks.ExitCode);
        Assert.EndsWith("This movo has no owner yet. Open it to set it up.", says.Trim());
    }
}
