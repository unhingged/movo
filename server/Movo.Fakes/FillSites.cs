using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Movo.Contracts;

namespace Movo.Fakes;

/// <summary>
/// The indexers of the prototype, in a movo that runs with --Outside:Sites, --Outside:NCore and --SiteList. Each one is really added, against the made-up sites. Only what lies before
/// today, such as the last seven days, is told to movo afterwards.
/// </summary>
public static class FillSites
{
    sealed record Made(string Id, string Host, int Ms, int Used, int? Most, bool Usenet = false, object? Secret = null);

    static readonly Made Archive = new("archive", "archive.org", 410, 38, null), Harbor = new("harbor", "api.nzbharbor.example", 180, 212, 1000, true, new { key = "harbor-key-1a2b" }), Northlight = new("northlight", "northlight.example", 260, 64, 300, false, new { key = "northlight-key-3c4d" });

    /// <summary>
    /// what: a use case, or the name of a world. Null is "home". movo is signed in as the owner, sends X-Movo, and its address ends in /api/. fakes ends in /sites/.
    /// now is the time movo has.
    /// </summary>
    public static async Task Fill(string? what, HttpClient movo, HttpClient fakes, DateTimeOffset? now = null)
    {
        var at = now ?? DateTimeOffset.UtcNow;
        Made[] all = what switch
        {
            "fresh" or "first-setup" or "install-windows" or "install-docker" or "install-mac" or "setup-resume" or "setup-restore" or "port-taken" or "data-folder" or "em-indexers" => [],
            "co-add" or "si-list" or "co-key" or "si-long" or "si-more" or "si-nolist" => [Archive],
            "si-limit" => [Archive, Harbor with { Used = 1000 }, Northlight],
            "si-expired" => [Archive, Harbor, Northlight, Brought("matinee", new { cookie = "session=until-today" })],
            "si-code" => [Archive, Harbor, Northlight, Brought("ncore", new { user = "nora_b", password = "a-password" })],
            "si-moved" => [Archive, Harbor, Northlight, Brought("kinotar", new { user = "nora_b", password = "a-password" })],
            "si-changed" => [Archive, Harbor, Northlight, Brought("lowtide", new { user = "nora_b", password = "a-password" })],
            "si-locked" => [Archive, Harbor, Northlight, Brought("foghorn", new { user = "nora_b", password = "a-password" })],
            _ => [Archive, Harbor, Northlight],
        };
        await Say(fakes, "_reset?quick=true", new { });
        // Here the list was never read
        if (what != "si-nolist") await Say(movo, "sites/refresh", new { });
        // In turn, because the list shows them in the order they came
        foreach (var (m, i) in all.Select((m, i) => (m, i)))
        {
            var id = await Add(m);
            await Say(fakes, $"_set/{m.Host}", new { ms = m.Ms, used = m.Used, most = m.Most });
            await Say(movo, $"indexers/{id}/past", new { days = Week(m, at), milliseconds = m.Ms, addedAt = at.AddDays(-200).AddMinutes(i), secretAt = at.AddDays(m.Id == "matinee" ? -31 : -11) });
            await Break(what, m, id);
        }

        await Say(movo, "sites/past", new { at = what == "si-nolist" ? (DateTimeOffset?)null : at.AddMinutes(-312) });
        await Say(fakes, "_quick/false", new { });

        async Task<string> Add(Made m)
        {
            var draft = JsonSerializer.SerializeToNode(m.Secret ?? new { }, Json.Options)!.AsObject();
            (draft["site"], draft["anyWay"]) = (m.Id, false);
            var said = await Say(movo, "indexers", draft);
            if (said?["asksCode"]?.GetValue<bool>() == true)
            {
                draft["code"] = "123456";
                said = await Say(movo, "indexers", draft);
            }

            return said?["indexer"]?["id"]?.GetValue<string>() ?? throw new InvalidOperationException($"{m.Id} wasn't added: {said?["problem"]}");
        }

        async Task Break(string? what, Made m, string id)
        {
            var morning = new DateTimeOffset(at.Date.AddHours(8), at.Offset);
            var (site, trouble) = (what, m.Id) switch
            {
                ("trouble" or "co-down" or "admin-trouble" or "ph-run", "northlight") => ((object?)new { wrong = true }, (object?)new { trouble = "key", troubleAt = morning }),
                ("si-expired", "matinee") => (new { wrong = true }, new { trouble = "cookie", troubleAt = morning }),
                ("si-code", "ncore") => (null, new { trouble = "code" }),
                ("si-moved", "kinotar") => (new { moved = "https://kinotar.example.com" }, new { trouble = "moved", movedTo = "https://kinotar.example.com" }),
                ("si-changed", "lowtide") => (new { changed = true }, new { trouble = "page" }),
                ("si-locked", "foghorn") => (new { wrong = true }, new { trouble = "locked" }),
                ("si-limit", "harbor") => (new { until = at.Date.AddHours(23).AddMinutes(10) is var t ? new DateTimeOffset(t, at.Offset) : at }, new { trouble = "limit", until = new DateTimeOffset(at.Date.AddHours(23).AddMinutes(10), at.Offset) }),
                _ => (null, null),
            };
            if (site is not null) await Say(fakes, $"_set/{m.Host}", site);
            if (trouble is not null) await Say(movo, $"indexers/{id}/past", trouble);
        }
    }

    static Made Brought(string id, object secret) => new(id, $"{id}.example", 310, 41, null, false, secret);

    /// <summary>The seven days the prototype draws for this one. Today is last.</summary>
    static IndexerDay[] Week(Made m, DateTimeOffset at)
    {
        var h = MadeUpList.Hash(m.Id);
        return [.. Enumerable.Range(0, 7).Select(i =>
        {
            var asked = i == 6 ? m.Used : Math.Max(1, (int)Math.Floor((m.Most is { } most ? Math.Min(m.Used, most * .6) : m.Used) * (.55 + (h >> (i * 3)) % 8 / 10.0) + .5));
            return new IndexerDay(DateOnly.FromDateTime(at.DateTime).AddDays(i - 6), asked, asked * (m.Usenet ? 7 : 4) + (int)((h >> i) % 19), asked > 4 && m.Id != "archive" ? (int)((h >> (i * 2)) % 4) : 0);
        })];
    }

    static async Task<JsonNode?> Say(HttpClient to, string path, object body)
    {
        using var answer = await to.PostAsync(path, new StringContent(JsonSerializer.Serialize(body, Json.Options), Encoding.UTF8, new MediaTypeHeaderValue("application/json")));
        var said = await answer.Content.ReadAsStringAsync();
        return !answer.IsSuccessStatusCode ? throw new InvalidOperationException($"{path}: {(int)answer.StatusCode} {said}") : said.Length > 0 && said[0] == '{' ? JsonNode.Parse(said) : null;
    }
}
