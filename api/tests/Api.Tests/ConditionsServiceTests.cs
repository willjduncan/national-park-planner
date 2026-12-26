using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Time.Testing;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

public class ConditionsServiceTests
{
    private static readonly Place Zion = new("zion", "US", 37.3, -113.0, "NPS", ["zion"]);
    private static readonly Place Tongariro = new("nz-tongariro", "NZ", -39.2, 175.6, "DOC", ["t1"]);

    private readonly FakeSource _nps = new("NPS");
    private readonly FakeSource _doc = new("DOC");
    private readonly FakeWeather _weather = new();
    private readonly FakeTimeProvider _clock = new(new DateTimeOffset(2026, 6, 1, 12, 0, 0, TimeSpan.Zero));
    private readonly ConditionsService _sut;

    public ConditionsServiceTests() =>
        _sut = new ConditionsService(new PlaceDirectory([Zion, Tongariro]), [_nps, _doc], _weather,
            new MemoryCache(new MemoryCacheOptions()), _clock, NullLogger<ConditionsService>.Instance);

    [Fact]
    public async Task Combines_alerts_and_forecast()
    {
        var result = await _sut.GetAsync("zion", default);

        Assert.NotNull(result);
        Assert.Equal("zion", result.Place);
        Assert.Single(result.Alerts!);
        Assert.Equal(2, result.Forecast.Count);
        Assert.Equal(_clock.GetUtcNow(), result.FetchedAt);
        Assert.Equal(new GeoPoint(37.3, -113.0), _weather.LastPoint);
    }

    [Fact]
    public async Task Asks_only_the_source_for_that_place()
    {
        await _sut.GetAsync("nz-tongariro", default);
        Assert.Equal((0, 1), (_nps.Calls, _doc.Calls));
    }

    [Theory]
    [InlineData("yell")]
    [InlineData("ZION")]
    [InlineData("../x")]
    public async Task Returns_null_for_unknown_places_without_calling_out(string slug)
    {
        Assert.Null(await _sut.GetAsync(slug, default));
        Assert.Equal(0, _nps.Calls + _doc.Calls + _weather.Calls);
    }

    [Fact]
    public async Task Caches_results_between_calls()
    {
        await _sut.GetAsync("zion", default);
        await _sut.GetAsync("zion", default);
        Assert.Equal((1, 1), (_nps.Calls, _weather.Calls));
    }

    public static TheoryData<Exception> SourceFailures =>
        [new HttpRequestException("down"), new System.Text.Json.JsonException(), new TaskCanceledException("timeout")];

    [Theory]
    [MemberData(nameof(SourceFailures))]
    public async Task Keeps_the_forecast_when_alerts_fail_and_retries_soon(Exception failure)
    {
        _doc.Failure = failure;
        var result = await _sut.GetAsync("nz-tongariro", default);

        Assert.NotNull(result);
        Assert.Null(result.Alerts);
        Assert.Equal(2, result.Forecast.Count);
        Assert.Equal(ConditionsService.MissingAlertsTtl, ConditionsService.TtlFor(result));
    }

    [Fact]
    public void Every_real_place_has_a_known_source()
    {
        var places = PlaceDirectory.Load();
        Assert.True(places.Count >= 64);
        Assert.Equal("NPS", places.Find("zion")?.Source);
        Assert.NotEmpty(places.Find("zion")!.AlertIds);
    }

    private sealed class FakeSource(string name) : IAlertSource
    {
        public string Name => name;
        public int Calls { get; private set; }
        public Exception? Failure { get; set; }

        public Task<IReadOnlyList<ParkAlert>> GetAlertsAsync(Place place, CancellationToken ct)
        {
            Calls++;
            return Failure is null
                ? Task.FromResult<IReadOnlyList<ParkAlert>>([new ParkAlert("Permit required", "Seasonal lottery.", "Information", null)])
                : Task.FromException<IReadOnlyList<ParkAlert>>(Failure);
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
