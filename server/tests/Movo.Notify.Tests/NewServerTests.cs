using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Movo.Contracts;
using Movo.Fakes;
using Movo.People;

namespace Movo.Notify.Tests;

/// <summary>Whoever puts a backup back on a new server owns it afterwards. So nobody gets that far without the code from movo's window.</summary>
public class NewServerTests
{
    sealed class Seen : Window
    {
        public List<string> Said { get; } = [];
        public override void Say(string text) => Said.Add(text);
    }

    /// <summary>Notices when movo reads what somebody sends.</summary>
    sealed class Reader : IStartupFilter
    {
        public int Reads;

        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((c, go) => { c.Request.Body = new Counted(c.Request.Body, this); return go(c); });
            next(app);
        };

        sealed class Counted(Stream of, Reader reader) : Stream
        {
            public override bool CanRead => true;
            public override bool CanSeek => false;
            public override bool CanWrite => false;
            public override long Length => of.Length;
            public override long Position { get => of.Position; set => of.Position = value; }
            public override int Read(byte[] buffer, int offset, int count) { reader.Reads++; return of.Read(buffer, offset, count); }
            public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancel = default) { reader.Reads++; return of.ReadAsync(buffer, cancel); }
            public override void Flush() { }
            public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
            public override void SetLength(long value) => throw new NotSupportedException();
            public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
        }
    }

    static HttpRequestMessage Ask(string method, string path, string? code, HttpContent? body = null)
    {
        var ask = new HttpRequestMessage(new(method), path) { Content = body };
        if (code is not null) ask.Headers.Add("X-Movo-Code", code);
        return ask;
    }

    static string[] OnDisk(Home home) => Directory.Exists(Path.Combine(home.App.Folder, "data", "backups")) ? Directory.GetFileSystemEntries(Path.Combine(home.App.Folder, "data", "backups")) : [];

    static async Task Refused(HttpClient eve, Home home, Reader reader, string? code, string why)
    {
        Assert.Equal(why, (await eve.SendAsync(Ask("GET", "/api/backup", code)).Problem()).Code);
        Assert.Equal(why, (await eve.SendAsync(Ask("POST", "/api/backup/update", code)).Problem()).Code);
        Assert.Equal(why, (await eve.SendAsync(Ask("POST", "/api/backup/movo-2026-12-27.movo/restore", code, JsonContent.Create(new { password = "x" }))).Problem()).Code);
        reader.Reads = 0;
        Assert.Equal(why, (await eve.SendAsync(Ask("POST", "/api/backup/upload", code, new ByteArrayContent(new byte[200_000]))).Problem()).Code);
        Assert.Equal(0, reader.Reads);
        Assert.Empty(OnDisk(home));
    }

    [Fact]
    public async Task Nothing_about_backups_opens_without_the_code()
    {
        var reader = new Reader();
        await using var home = await Home.Start(change: s => s.AddSingleton<INewServer>(new StandInNewServer { Code = "ABCD-2345" }).AddSingleton<IStartupFilter>(reader));
        var nobody = home.App.Browser();
        await Refused(nobody, home, reader, null, "code");
        await Refused(nobody, home, reader, "ABCD-2346", "code");
        Assert.True((await nobody.SendAsync(Ask("GET", "/api/backup", "ABCD-2345"))).IsSuccessStatusCode);
        // With the code movo reads what comes, and says what is wrong with it
        Assert.Equal("file", (await nobody.SendAsync(Ask("POST", "/api/backup/upload", "ABCD-2345", new ByteArrayContent(new byte[200]))).Problem()).Code);
        Assert.True(reader.Reads > 0);
        Assert.Equal("missing", (await nobody.SendAsync(Ask("POST", "/api/backup/movo-2026-12-27.movo/restore", "ABCD-2345", JsonContent.Create(new { password = "x" }))).Problem()).Code);
    }

    [Fact]
    public async Task The_real_check_asks_for_the_code_in_movos_window_and_ends_after_too_many_tries()
    {
        var (window, reader) = (new Seen(), new Reader());
        await using var home = await Home.Start(change: s => s.AddSingleton<Window>(window).AddSingleton<IStartupFilter>(reader), more: [new PeopleModule()]);
        var eve = home.App.Browser();
        await Refused(eve, home, reader, null, "code");
        var code = Assert.Single(window.Said).Split(": ")[1];
        for (var i = 0; i < 25; i++) Assert.True((await eve.SendAsync(Ask("GET", "/api/backup", code))).IsSuccessStatusCode);
        for (var i = 0; i < 10; i++) Assert.Equal("code", (await eve.SendAsync(Ask("GET", "/api/backup", $"WRONG{i}AA")).Problem()).Code);
        await Refused(eve, home, reader, code, "wait");

        // Once somebody owns it, the code opens nothing
        await home.App.SignIn("Nora", Role.Owner);
        await Refused(eve, home, reader, code, "signed-out");
        var lili = await home.App.SignIn("Lili");
        await Refused(lili, home, reader, code, "not-allowed");
    }
}
