using System.Net.Http.Json;
using System.Text.Json.Serialization;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public interface INpsClient
{
    Task<IReadOnlyList<ParkAlert>> GetAlertsAsync(string parkCode, CancellationToken ct);
    Task<GeoPoint?> GetLocationAsync(string parkCode, CancellationToken ct);
}

public sealed class NpsClient(HttpClient http) : INpsClient
{
    public async Task<IReadOnlyList<ParkAlert>> GetAlertsAsync(string parkCode, CancellationToken ct)
    {
        var res = await http.GetFromJsonAsync<NpsResponse<NpsAlert>>($"alerts?parkCode={parkCode}&limit=50", ct);
        return res?.Data
            .Select(a => new ParkAlert(a.Title, a.Description, a.Category, string.IsNullOrWhiteSpace(a.Url) ? null : a.Url))
            .ToList() ?? [];
    }

    public async Task<GeoPoint?> GetLocationAsync(string parkCode, CancellationToken ct)
    {
        var res = await http.GetFromJsonAsync<NpsResponse<NpsPark>>($"parks?parkCode={parkCode}&fields=latitude,longitude", ct);
        var park = res?.Data.FirstOrDefault();
        return park is not null
               && double.TryParse(park.Latitude, System.Globalization.CultureInfo.InvariantCulture, out var lat)
               && double.TryParse(park.Longitude, System.Globalization.CultureInfo.InvariantCulture, out var lon)
            ? new GeoPoint(lat, lon)
            : null;
    }

    private sealed record NpsResponse<T>([property: JsonPropertyName("data")] List<T> Data);

    private sealed record NpsAlert(
        [property: JsonPropertyName("title")] string Title,
        [property: JsonPropertyName("description")] string Description,
        [property: JsonPropertyName("category")] string Category,
        [property: JsonPropertyName("url")] string? Url);

    private sealed record NpsPark(
        [property: JsonPropertyName("latitude")] string Latitude,
        [property: JsonPropertyName("longitude")] string Longitude);
}
