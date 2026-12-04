using System.Text.RegularExpressions;
using Microsoft.Extensions.Caching.Memory;
using ParkPlanner.Api.Models;

namespace ParkPlanner.Api.Services;

public sealed partial class ConditionsService(
    INpsClient nps,
    IWeatherClient weather,
    IMemoryCache cache,
    TimeProvider clock)
{
    public static readonly TimeSpan ConditionsTtl = TimeSpan.FromMinutes(30);
    public static readonly TimeSpan LocationTtl = TimeSpan.FromDays(7);

    [GeneratedRegex("^[a-z]{4}$")]
    private static partial Regex ParkCodePattern();

    public static bool IsValidParkCode(string? code) => code is not null && ParkCodePattern().IsMatch(code);

    /// <returns>Null when the park code is unknown to the NPS.</returns>
    public async Task<Conditions?> GetAsync(string parkCode, CancellationToken ct)
    {
        if (!IsValidParkCode(parkCode)) throw new ArgumentException("Invalid park code.", nameof(parkCode));

        if (cache.TryGetValue($"conditions:{parkCode}", out Conditions? cached)) return cached;

        var location = await cache.GetOrCreateAsync($"location:{parkCode}", entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = LocationTtl;
            return nps.GetLocationAsync(parkCode, ct);
        });
        if (location is null) return null;

        var alertsTask = nps.GetAlertsAsync(parkCode, ct);
        var forecastTask = weather.GetForecastAsync(location, ct);
        await Task.WhenAll(alertsTask, forecastTask);

        var result = new Conditions(parkCode, alertsTask.Result, forecastTask.Result, clock.GetUtcNow());
        cache.Set($"conditions:{parkCode}", result, ConditionsTtl);
        return result;
    }
}
