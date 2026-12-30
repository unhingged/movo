namespace Movo.Play;

/// <summary>
/// What this computer's ffmpeg can do. Card is the graphics card that makes pictures: videotoolbox (Mac), nvenc (NVIDIA), qsv (Intel) or vaapi (Intel and AMD on Linux), and null when the
/// processor has to. Zscale: this part of ffmpeg is there, which needs half the work to take a picture apart into its colours. OnCard: the picture never leaves the card.
/// </summary>
sealed record Able(string? Card, bool Hevc, bool Zscale, bool OnCard);

/// <summary>Asks once, and only when the first film has to be converted. What ffmpeg says it has isn't always true, so each card makes a few pictures first.</summary>
sealed class Abilities(Programs programs, Limits limits, ILogger<Abilities> log)
{
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(15);
    readonly SemaphoreSlim turn = new(1);
    Able? known;

    public async Task<Able> Of(CancellationToken cancel)
    {
        if (known is { } k) return k;
        await turn.WaitAsync(cancel);
        try { return known ??= await Look(cancel); }
        finally { turn.Release(); }
    }

    async Task<Able> Look(CancellationToken cancel)
    {
        var (encoders, filters) = (await programs.Ask(["-encoders"], Patience, cancel) ?? "", await programs.Ask(["-filters"], Patience, cancel) ?? "");
        bool Has(string all, string name) => all.Contains($" {name} ", StringComparison.Ordinal);
        string? card = null;
        foreach (var one in new[] { "videotoolbox", "nvenc", "qsv", "vaapi" })
            if (Has(encoders, $"h264_{one}") && await Works(one, "h264", cancel)) { card = one; break; }
        var able = new Able(card, card is not null && Has(encoders, $"hevc_{card}") && await Works(card, "hevc", cancel),
            Has(filters, "zscale"), card is "videotoolbox" && Has(filters, "scale_vt"));
        // A card does this almost by the way. More than four at once need somebody to say so
        if (card is not null) limits.Own = 4;
        log.LogInformation("Films are converted by {What}", able.Card ?? "the processor");
        return able;
    }

    async Task<bool> Works(string card, string codec, CancellationToken cancel) =>
        await programs.Ask([.. Making.Before(card), "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=24:d=1", "-frames:v", "6", "-vf", Making.Last(card, codec), .. Making.Encoder(card, codec, 4000, 24), "-f", "null", "-"], Patience, cancel) is not null;
}
