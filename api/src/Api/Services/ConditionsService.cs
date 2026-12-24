using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public sealed class ConditionsService(
    PlaceDirectory places,
    IEnumerable<IAlertSource> alertSources,
    IWeatherClient weather,
    IMemoryCache cache,
    TimeProvider clock,
    ILogger<ConditionsService> log)
{
    public static readonly TimeSpan ConditionsTtl = TimeSpan.FromMinutes(30);
    /// <summary>When alerts failed to load, try again soon.</summary>
    public static readonly TimeSpan MissingAlertsTtl = TimeSpan.FromMinutes(2);

    public static TimeSpan TtlFor(Conditions c) => c.Alerts is null ? MissingAlertsTtl : ConditionsTtl;

    /// <returns>Null when we have no such place.</returns>
    public async Task<Conditions?> GetAsync(string slug, CancellationToken ct)
    {
        if (places.Find(slug) is not { } place) return null;
        if (cache.TryGetValue($"conditions:{slug}", out Conditions? cached)) return cached;

        var alertsTask = GetAlertsAsync(place, ct);
        var forecastTask = weather.GetForecastAsync(new GeoPoint(place.Lat, place.Lng), ct);
        await Task.WhenAll(alertsTask, forecastTask);

        var result = new Conditions(slug, alertsTask.Result, forecastTask.Result, clock.GetUtcNow());
        cache.Set($"conditions:{slug}", result, TtlFor(result));
        return result;
    }

    /// <summary>A source that is down or has no key shouldn't hide the forecast.</summary>
    private async Task<IReadOnlyList<ParkAlert>?> GetAlertsAsync(Place place, CancellationToken ct)
    {
        var source = alertSources.FirstOrDefault(s => s.Name == place.Source);
        if (source is null) return null;
        try
        {
            return await source.GetAlertsAsync(place, ct);
        }
        catch (Exception ex) when (ex is HttpRequestException or JsonException
                                   || (ex is OperationCanceledException && !ct.IsCancellationRequested))
        {
            log.LogWarning(ex, "Could not load {Source} alerts for {Place}", place.Source, place.Slug);
            return null;
        }
    }
}
