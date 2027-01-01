using System.Runtime.InteropServices;

namespace Movo.Play;

/// <summary>
/// How loud a piece of sound is for somebody who hears it, measured as TV stations do (ITU-R BS.1770): deep sounds count less, high ones a little more, and what is silent in between doesn't count.
/// The numbers are LUFS: 0 is as loud as it can be, and 10 less is half as loud. It works on bare stereo with 48,000 values a second.
/// </summary>
static class Loud
{
    public const int Rate = 48000;
    /// <summary>movo writes the sound this much softer, so that six speakers in two have room. Measuring takes it back.</summary>
    public const double Softer = 0.25;
    /// <summary>As loud as each piece should be, and by how much one may be raised for that. More would only make the noise of a quiet room loud.</summary>
    public const double Wanted = -20, Most = 15;
    /// <summary>The loudest single value, as a part of the most there can be. AAC adds a little of its own, and then it stays at about -2 dB.</summary>
    public const double Top = 0.7;
    /// <summary>Softer than this nobody hears anything in a living room.</summary>
    const double Silent = -50;
    const int Step = Rate / 10;

    /// <summary>The power in each tenth of a second, as an ear weighs it.</summary>
    static double[] Powers(ReadOnlySpan<byte> sound)
    {
        var all = MemoryMarshal.Cast<byte, short>(sound[..(sound.Length / 4 * 4)]);
        var powers = new double[all.Length / 2 / Step];
        for (var side = 0; side < 2; side++)
        {
            // The head of a listener first, and then that deep sounds count less
            double a1 = 0, a2 = 0, b1 = 0, b2 = 0;
            for (var n = 0; n < powers.Length; n++)
            {
                var sum = 0d;
                for (var i = n * Step; i < (n + 1) * Step; i++)
                {
                    var a = all[i * 2 + side] / (32768 * Softer) + 1.69065929318241 * a1 - 0.73248077421585 * a2;
                    var head = 1.53512485958697 * a - 2.69169618940638 * a1 + 1.19839281085285 * a2;
                    (a2, a1) = (a1, a);
                    var b = head + 1.99004745483398 * b1 - 0.99007225036621 * b2;
                    var heard = b - 2 * b1 + b2;
                    (b2, b1) = (b1, b);
                    sum += heard * heard;
                }

                powers[n] += sum / Step;
            }
        }

        return powers;
    }

    static double Said(double power) => -0.691 + 10 * Math.Log10(Math.Max(power, 1e-12));

    /// <summary>Null when there is nothing to hear.</summary>
    public static double? Of(ReadOnlySpan<byte> sound)
    {
        var powers = Powers(sound);
        var blocks = Enumerable.Range(0, Math.Max(0, powers.Length - 3)).Select(n => (powers[n] + powers[n + 1] + powers[n + 2] + powers[n + 3]) / 4).Where(p => Said(p) > -70).ToList();
        if (blocks.Count == 0) return null;
        var least = Said(blocks.Average()) - 10;
        return Said(blocks.Where(p => Said(p) > least).Average());
    }

    /// <summary>How much of it is silence, from 0 to 1. A breath between two words isn't.</summary>
    public static double Quiet(ReadOnlySpan<byte> sound)
    {
        var halves = Powers(sound).Chunk(5).Where(c => c.Length == 5).ToList();
        return halves.Count == 0 ? 1 : halves.Count(h => Said(h.Average()) < Silent) / (double)halves.Count;
    }

    /// <summary>By how many dB it has to be raised or lowered.</summary>
    public static double By(double? loud) => loud is { } l ? Math.Min(Wanted - l, Most) : 0;
}
