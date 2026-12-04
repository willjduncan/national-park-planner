using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Time.Testing;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

public class ConditionsServiceTests
{
    private readonly FakeNps _nps = new();
    private readonly FakeWeather _weather = new();
    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero));
    private readonly ConditionsService _sut;

    public ConditionsServiceTests() =>
        _sut = new ConditionsService(_nps, _weather, new MemoryCache(new MemoryCacheOptions()), _clock);

    [Theory]
    [InlineData("zion", true)]
    [InlineData("ZION", false)]
    [InlineData("zio", false)]
    [InlineData("zion1", false)]
    [InlineData("../x", false)]
    [InlineData(null, false)]
    public void Validates_park_codes(string? code, bool valid) =>
        Assert.Equal(valid, ConditionsService.IsValidParkCode(code));

    [Fact]
    public async Task Combines_alerts_and_forecast()
    {
        var result = await _sut.GetAsync("zion", default);

        Assert.NotNull(result);
        Assert.Equal("zion", result.ParkCode);
        Assert.Single(result.Alerts);
        Assert.Equal(2, result.Forecast.Count);
        Assert.Equal(_clock.GetUtcNow(), result.FetchedAt);
        Assert.Equal(new GeoPoint(37.3, -113.0), _weather.LastPoint);
    }

    [Fact]
    public async Task Returns_null_for_unknown_park()
    {
        _nps.Location = null;
        Assert.Null(await _sut.GetAsync("zzzz", default));
        Assert.Equal(0, _nps.AlertCalls);
    }

    [Fact]
    public async Task Caches_results_between_calls()
    {
        await _sut.GetAsync("zion", default);
        await _sut.GetAsync("zion", default);

        Assert.Equal(1, _nps.AlertCalls);
        Assert.Equal(1, _nps.LocationCalls);
        Assert.Equal(1, _weather.Calls);
    }

    [Fact]
    public async Task Rejects_invalid_codes() =>
        await Assert.ThrowsAsync<ArgumentException>(() => _sut.GetAsync("bad!", default));

    private sealed class FakeNps : INpsClient
    {
        public GeoPoint? Location { get; set; } = new(37.3, -113.0);
        public int AlertCalls { get; private set; }
        public int LocationCalls { get; private set; }

        public Task<IReadOnlyList<ParkAlert>> GetAlertsAsync(string parkCode, CancellationToken ct)
        {
            AlertCalls++;
            return Task.FromResult<IReadOnlyList<ParkAlert>>(
                [new ParkAlert("Angels Landing permit required", "Seasonal lottery.", "Information", null)]);
        }

        public Task<GeoPoint?> GetLocationAsync(string parkCode, CancellationToken ct)
        {
            LocationCalls++;
            return Task.FromResult(Location);
        }
    }

    private sealed class FakeWeather : IWeatherClient
    {
        public int Calls { get; private set; }
        public GeoPoint? LastPoint { get; private set; }

        public Task<IReadOnlyList<DailyForecast>> GetForecastAsync(GeoPoint point, CancellationToken ct)
        {
            Calls++;
            LastPoint = point;
            return Task.FromResult<IReadOnlyList<DailyForecast>>(
            [
                new(new DateOnly(2026, 6, 1), 92, 64, 10, 12, 0),
                new(new DateOnly(2026, 6, 2), 95, 66, 0, 8, 1),
            ]);
        }
    }
}
