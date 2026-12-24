using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>
/// New Zealand's Department of Conservation. https://api.doc.govt.nz
/// Alerts belong to tracks, not parks, so a park shows those for the tracks inside it.
/// </summary>
public sealed partial class DocAlertSource(HttpClient http, IMemoryCache cache) : IAlertSource
{
    private const string CacheKey = "doc:track-alerts";

    public string Name => "DOC";

    [GeneratedRegex("<[^>]+>")]
    private static partial Regex Tag();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();

    public async Task<IReadOnlyList<ParkAlert>> GetAlertsAsync(Place place, CancellationToken ct)
    {
        // One response covers every track in the country, so all parks share it.
        if (!cache.TryGetValue(CacheKey, out List<DocTrack>? tracks) || tracks is null)
        {
            tracks = await http.GetFromJsonAsync<List<DocTrack>>("v1/tracks/alerts", ct) ?? [];
            cache.Set(CacheKey, tracks, ConditionsService.ConditionsTtl);
        }

        var ids = place.AlertIds.ToHashSet();
        // DOC repeats a notice on every track it affects. Show it once and name the tracks.
        return tracks
            .Where(t => ids.Contains(t.AssetId))
            .SelectMany(t => t.Alerts.Select(a => (Track: t, Alert: a)))
            .GroupBy(x => x.Alert)
            .Select(g =>
            {
                var names = g.Select(x => ToText(x.Track.Name)).Distinct().Order().ToList();
                var heading = ToText(g.Key.Heading);
                var needsName = names.Count == 1 && !Plain(heading).Contains(Plain(names[0]), StringComparison.OrdinalIgnoreCase);
                return new ParkAlert(
                    needsName ? $"{names[0]}: {heading}" : heading,
                    names.Count == 1 ? ToText(g.Key.Detail) : $"{ToText(g.Key.Detail)} Affects: {string.Join(", ", names)}.",
                    "Track alert",
                    $"https://www.doc.govt.nz/link/{g.First().Track.AssetId.Replace("-", "")}.aspx");
            })
            .OrderBy(a => a.Title, StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>DOC mixes curly and straight apostrophes.</summary>
    private static string Plain(string s) => s.Replace('’', '\'');

    private static string ToText(string? html) =>
        Whitespace().Replace(WebUtility.HtmlDecode(Tag().Replace(html ?? "", " ")), " ").Trim();

    private sealed record DocTrack(
        [property: JsonPropertyName("assetId")] string AssetId,
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("alerts")] List<DocAlert> Alerts);

    private sealed record DocAlert(
        [property: JsonPropertyName("heading")] string? Heading,
        [property: JsonPropertyName("detail")] string? Detail);
}
