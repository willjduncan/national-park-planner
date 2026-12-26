namespace ParkPlanner.Api.Models;

public sealed record ParkAlert(string Title, string Description, string Category, string? Url);

public sealed record DailyForecast(
    DateOnly Date,
    double HighF,
    double LowF,
    int? PrecipitationChance,
    double? WindMaxMph,
    int WeatherCode);

/// <param name="Alerts">Null when they couldn't be loaded, which is not the same as having none.</param>
public sealed record Conditions(
    string Place,
    IReadOnlyList<ParkAlert>? Alerts,
    IReadOnlyList<DailyForecast> Forecast,
    DateTimeOffset FetchedAt);

public sealed record GeoPoint(double Latitude, double Longitude);

/// <summary>What the API needs to know about a place. Written by scripts/build-content.ts.</summary>
/// <param name="Country">A code from content/countries.json.</param>
/// <param name="Source">Whose alerts to show, such as "NPS" or "DOC".</param>
/// <param name="AlertIds">What to ask that source for: an NPS park code, or DOC track IDs.</param>
public sealed record Place(string Slug, string Country, double Lat, double Lng, string Source, IReadOnlyList<string> AlertIds);
