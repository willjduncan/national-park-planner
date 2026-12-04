namespace ParkPlanner.Api.Models;

public sealed record ParkAlert(string Title, string Description, string Category, string? Url);

public sealed record DailyForecast(
    DateOnly Date,
    double HighF,
    double LowF,
    int? PrecipitationChance,
    double? WindMaxMph,
    int WeatherCode);

public sealed record Conditions(
    string ParkCode,
    IReadOnlyList<ParkAlert> Alerts,
    IReadOnlyList<DailyForecast> Forecast,
    DateTimeOffset FetchedAt);

public sealed record GeoPoint(double Latitude, double Longitude);
