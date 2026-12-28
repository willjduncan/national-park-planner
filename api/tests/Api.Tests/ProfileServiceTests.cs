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

        var profile = await _sut.GetPublicAsync("will", default);

        Assert.Equal(
            [("arches", 3), ("kings-canyon", 2), ("nz-fiordland", 1), ("sequoia", 2), ("zion", 1)],
            profile!.Visits.Select(v => (v.Place, v.Rank)).Order());
    }

    [Fact]
    public async Task Puts_photos_in_their_chosen_order()
    {
        _store.History = new StoredHistory([], [], [Taken("b", 2000), Taken("c", 3000), Taken("a", 1000)]);
        Assert.Equal(["a", "b", "c"], (await _sut.GetPublicAsync("will", default))!.Photos.Select(p => p.Id));
    }

    [Fact]
    public async Task Hides_a_private_profile_without_reading_its_history()
    {
        _store.IsPrivate = true;
        Assert.Null(await _sut.GetPublicAsync("will", default));
        Assert.Equal(0, _store.HistoryReads);
    }

    [Theory]
    [InlineData("nobody")]
    [InlineData("Will")]
    [InlineData("")]
    [InlineData("a/b")]
    [InlineData("will\n")]
    [InlineData("x' or 'a' eq 'a")]
    public async Task Returns_null_for_unknown_and_malformed_handles(string handle) =>
        Assert.Null(await _sut.GetPublicAsync(handle, default));

    [Fact]
    public async Task Caches_a_profile_between_calls()
    {
        await _sut.GetPublicAsync("will", default);
        await _sut.GetPublicAsync("will", default);
        Assert.Equal(1, _store.HistoryReads);
    }

    [Theory]
    [InlineData(null, "not set")]
    [InlineData(" ", "not set")]
    [InlineData("abc123==", "not a valid")]
    [InlineData("\"DefaultEndpointsProtocol=https;AccountName=example;AccountKey=eA==;EndpointSuffix=core.windows.net\"", "not a valid")]
    public async Task Says_what_is_wrong_with_the_connection_string(string? connection, string expected)
    {
        var ex = await Assert.ThrowsAsync<StoreUnavailableException>(() => TableProfileStore.Connect(connection).FindUserAsync("will", default));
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

    private static StoredPhoto Taken(string id, double position) => new(new Photo(id, "zion", null, null, null, 1600, 1200), position);

    private sealed class FakeStore : IProfileStore
    {
        public bool IsPrivate { get; set; }
        public StoredHistory History { get; set; } = new([], [], []);
        public int HistoryReads { get; private set; }

        public Task<StoredUser?> FindUserAsync(string handle, CancellationToken ct) =>
            Task.FromResult(handle == "will" ? new StoredUser("u1", "will", "Will", IsPrivate, "https://photos/u1/") : null);

        public Task<StoredHistory> GetHistoryAsync(string userId, CancellationToken ct)
        {
            HistoryReads++;
            return Task.FromResult(History);
        }
    }
}
