using Azure.Data.Tables;
using Microsoft.Extensions.Caching.Memory;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

public class ProfileServiceTests
{
    private readonly FakeStore _store = new();
    private readonly ProfileService _sut;

    public ProfileServiceTests()
    {
        var places = new[] { "zion", "sequoia", "kings-canyon", "arches" }.Select(s => new Place(s, "US", 0, 0, "NPS", []))
            .Append(new Place("nz-fiordland", "NZ", 0, 0, "DOC", []));
        _sut = new ProfileService(_store, new PlaceDirectory(places), new MemoryCache(new MemoryCacheOptions()));
    }

    [Fact]
    public async Task Ranks_each_country_separately_and_keeps_ties()
    {
        _store.History = new StoredHistory(
            [Visited("arches", 9000), Visited("sequoia", 5000), Visited("nz-fiordland", 7000), Visited("zion", 4500.5), Visited("kings-canyon", 5000)], [], []);

        var profile = await _sut.GetPublicAsync("owner", default);

        Assert.Equal(
            [("arches", 3), ("kings-canyon", 2), ("nz-fiordland", 1), ("sequoia", 2), ("zion", 1)],
            profile!.Visits.Select(v => (v.Place, v.Rank)).Order());
    }

    [Fact]
    public async Task Puts_photos_oldest_first_then_by_name_with_untimed_ones_last()
    {
        _store.History = new StoredHistory([], [], [Taken("d", null, "IMG_1"), Taken("c", "2026-05-24T09:00", "IMG_3"), Taken("b", "2026-05-24T09:00", "IMG_2"), Taken("a", "2021-06-20T14:37", "IMG_9")]);
        Assert.Equal(["a", "b", "c", "d"], (await _sut.GetPublicAsync("owner", default))!.Photos.Select(p => p.Id));
    }

    [Fact]
    public async Task Leaves_photos_of_a_deleted_outing_with_the_park()
    {
        StoredPhoto From(string id, string outing) => Taken(id, null) is var p ? p with { Photo = p.Photo with { Outing = outing } } : null!;
        _store.History = new StoredHistory([], [new("o1", "zion--x", 2026, null, false, null, null, null, null, null, null)], [From("a", "o1"), From("b", "gone")]);
        Assert.Equal(["o1", null], (await _sut.GetPublicAsync("owner", default))!.Photos.Select(p => p.Outing));
    }

    [Fact]
    public async Task Hides_a_private_profile_without_reading_its_history()
    {
        _store.IsPrivate = true;
        Assert.Null(await _sut.GetPublicAsync("owner", default));
        Assert.Equal(0, _store.HistoryReads);
    }

    [Theory]
    [InlineData("nobody")]
    [InlineData("Owner")]
    [InlineData("")]
    [InlineData("a/b")]
    [InlineData("owner\n")]
    [InlineData("x' or 'a' eq 'a")]
    public async Task Returns_null_for_unknown_and_malformed_handles(string handle) =>
        Assert.Null(await _sut.GetPublicAsync(handle, default));

    [Fact]
    public async Task Caches_a_profile_between_calls()
    {
        await _sut.GetPublicAsync("owner", default);
        await _sut.GetPublicAsync("owner", default);
        Assert.Equal(1, _store.HistoryReads);
    }

    [Theory]
    [InlineData(null, "not set")]
    [InlineData(" ", "not set")]
    [InlineData("abc123==", "not a valid")]
    [InlineData("\"DefaultEndpointsProtocol=https;AccountName=example;AccountKey=eA==;EndpointSuffix=core.windows.net\"", "not a valid")]
    public async Task Says_what_is_wrong_with_the_connection_string(string? connection, string expected)
    {
        var ex = await Assert.ThrowsAsync<StoreUnavailableException>(() => new TableProfileStore(TableStorage.Connect(connection), new PlaceDirectory([])).FindUserAsync("owner", default));
        Assert.Contains(expected, ex.Message);
        Assert.DoesNotContain("eA==", ex.Message);
    }

    [Fact]
    public void Reads_whole_and_decimal_numbers_from_the_same_column()
    {
        var e = new TableEntity("u", "o1") { ["excursionId"] = "zion--x", ["year"] = 2021, ["miles"] = 3, ["gainFt"] = 131.5 };
        var outing = TableProfileStore.ToOuting(e);
        Assert.Equal((3d, 131.5, false), (outing.Miles, outing.GainFt, outing.Partial));
        Assert.Null(outing.Rating);
        Assert.Null(outing.Company);
    }

    [Fact]
    public void Reads_the_tour_company()
    {
        var e = new TableEntity("u", "o1") { ["excursionId"] = "zion--tour", ["year"] = 2026, ["companyName"] = "River Co" };
        Assert.Equal(new Company("River Co", null), TableProfileStore.ToOuting(e).Company);
    }

    [Fact]
    public void Reads_the_years_of_a_visit()
    {
        var visit = TableProfileStore.ToVisit(new TableEntity("u", "zion") { ["years"] = "[2009,2021]", ["rankPosition"] = 4000 });
        Assert.Equal([2009, 2021], visit.Years);
        Assert.Equal(4000, visit.RankPosition);
    }

    private static StoredVisit Visited(string place, double position) => new(place, position, [2021], null, null);

    private static StoredPhoto Taken(string id, string? at, string? name = null) => new(new Photo(id, "zion", null, at, null, 1600, 1200), name);
}
