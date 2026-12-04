using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json.Serialization;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public interface IWeatherClient
{
    Task<IReadOnlyList<DailyForecast>> GetForecastAsync(GeoPoint point, CancellationToken ct);
}

/// <summary>Open-Meteo: free, no API key. https://open-meteo.com/en/docs</summary>
public sealed class OpenMeteoClient(HttpClient http) : IWeatherClient
{
    public async Task<IReadOnlyList<DailyForecast>> GetForecastAsync(GeoPoint point, CancellationToken ct)
    {
        const string query =
            "daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,weather_code" +
            "&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=7";
        var url = string.Create(CultureInfo.InvariantCulture,
            $"forecast?latitude={point.Latitude:F4}&longitude={point.Longitude:F4}&{query}");

        var res = await http.GetFromJsonAsync<Response>(url, ct);
        if (res?.Daily is not { } d) return [];

        return d.Time
            .Select((date, i) => new DailyForecast(
                DateOnly.Parse(date, CultureInfo.InvariantCulture),
                d.TempMax[i],
                d.TempMin[i],
                d.PrecipChance?.ElementAtOrDefault(i),
                d.WindMax?.ElementAtOrDefault(i),
                d.WeatherCode[i]))
            .ToList();
    }

    private sealed record Response([property: JsonPropertyName("daily")] Daily? Daily);

    private sealed record Daily(
        [property: JsonPropertyName("time")] List<string> Time,
        [property: JsonPropertyName("temperature_2m_max")] List<double> TempMax,
        [property: JsonPropertyName("temperature_2m_min")] List<double> TempMin,
        [property: JsonPropertyName("precipitation_probability_max")] List<int?>? PrecipChance,
        [property: JsonPropertyName("wind_speed_10m_max")] List<double?>? WindMax,
        [property: JsonPropertyName("weather_code")] List<int> WeatherCode);
}
