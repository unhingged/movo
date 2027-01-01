namespace Movo.Tests;

public class SteadyTests
{
    [Fact]
    public async Task Whatever_way_it_is_written_the_file_is_whole_and_nothing_is_written_twice()
    {
        var path = Path.Combine(Path.GetTempPath(), $"movo-{Ids.New()}");
        try
        {
            var some = new byte[3_000_000];
            Random.Shared.NextBytes(some);
            await using (var file = new Steady(path))
            {
                file.Write(some, 0, some.Length);
                Short(file, some);
                await file.WriteAsync(some.AsMemory());
                await file.WriteAsync(some, 0, some.Length);
                await new MemoryStream(some).CopyToAsync(file);
                Assert.Equal(5 * some.Length, file.Length);
            }

            Assert.Equal(Enumerable.Repeat(some, 5).SelectMany(b => b), await File.ReadAllBytesAsync(path));
        }
        finally { File.Delete(path); }
    }

    static void Short(Stream file, ReadOnlySpan<byte> some) => file.Write(some);
}
