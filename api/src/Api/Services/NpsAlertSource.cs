using System.Net.Http.Json;
using System.Text.Json.Serialization;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

/// <summary>US National Park Service. https://www.nps.gov/subjects/developer</summary>
public sealed class NpsAlertSource(HttpClient http) : IAlertSource
{
    public string Name => "NPS";

    public async Task<IReadOnlyList<ParkAlert>> GetAlertsAsync(Place place, CancellationToken ct)
    {
        var res = await http.GetFromJsonAsync<NpsResponse>($"alerts?parkCode={string.Join(',', place.AlertIds)}&limit=50", ct);
        return res?.Data
            .Select(a => new ParkAlert(a.Title, a.Description, a.Category, string.IsNullOrWhiteSpace(a.Url) ? null : a.Url))
            .ToList() ?? [];
    }

    private sealed record NpsResponse([property: JsonPropertyName("data")] List<NpsAlert> Data);

    private sealed record NpsAlert(
        [property: JsonPropertyName("title")] string Title,
        [property: JsonPropertyName("description")] string Description,
        [property: JsonPropertyName("category")] string Category,
        [property: JsonPropertyName("url")] string? Url);
}
