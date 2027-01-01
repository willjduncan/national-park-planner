using Azure.Data.Tables;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using ParkPlanner.Api.Functions;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;
using static ParkPlanner.Api.Tests.Requests;

namespace ParkPlanner.Api.Tests;

public class ExcursionTests
{
    private const string OwnerSignIn = """{"identityProvider":"github","userId":"123","userRoles":["authenticated"]}""";
    private const string Slug = "zion--angels-landing";
    private const string Add = """{"after":{"name":"Angels Landing","type":"hike","style":"day-hike","miles":4.8}}""";
    private static readonly DateTimeOffset Now = new(2026, 12, 31, 9, 0, 0, TimeSpan.Zero);

    private static readonly ExcursionContent Full = new(
        "Angels Landing", "hike", "summit", "out-and-back", 4.8, 1699, 4, "3-4", "Seasonal lottery", [3, 4, 5, 9, 10, 11],
        "https://www.alltrails.com/trail/us/utah/angels-landing-trail", "https://example.com",
        "Navajo Nation", ["Utah", "Arizona"], new(36.98, -110.1));

    private readonly FakeStore _users = new();
    private readonly FakeExcursions _excursions = new();
    private readonly ExcursionsFunction _sut;

    public ExcursionTests() => _sut = new ExcursionsFunction(
        _excursions,
        new PlaceDirectory([new Place("zion", "US", 0, 0, "NPS", [])]),
        new SharedReads(new MemoryCache(new MemoryCacheOptions()), NullLogger<SharedReads>.Instance),
        new SignedInRequests(_users, NullLogger<SignedInRequests>.Instance));

    [Fact]
    public void Loses_nothing_in_storage()
    {
        foreach (var e in new[] { Full, new("Tour", "tour", null, null, null, null, null, null, null, null, null, null) })
        {
            var row = TableExcursionStore.ToRow(Slug, e, null, "u1", Now);
            Assert.Equal(("zion", Slug), (row.PartitionKey, row.RowKey));
            Assert.Equal(e, TableExcursionStore.ToContent(row));
        }
    }

    [Fact]
    public void Reads_the_whole_numbers_the_import_writes()
    {
        var row = new TableEntity("zion", Slug) { ["name"] = "A", ["type"] = "hike", ["style"] = "day-hike", ["miles"] = 3, ["gainFt"] = 100 };
        Assert.Equal((3d, 100d), (TableExcursionStore.ToContent(row).Miles, TableExcursionStore.ToContent(row).GainFt));
    }

    [Fact]
    public void Keeps_the_author_and_drops_what_was_cleared()
    {
        var old = TableExcursionStore.ToRow(Slug, Full, null, "u1", Now);
        Assert.False(old.ContainsKey("editedAt"));
        var edited = TableExcursionStore.ToRow(Slug, Full with { Permit = null }, old, "u2", Now.AddDays(1));
        Assert.Equal(("u1", Now.ToString("O"), Now.AddDays(1).ToString("O")), (edited.GetString("createdBy"), edited.GetString("createdAt"), edited.GetString("editedAt")));
        Assert.False(edited.ContainsKey("permit"));
    }

    [Theory]
    [InlineData(new[] { 11, 10, 9, 5, 4, 3, 3 }, new[] { 3, 4, 5, 9, 10, 11 })]
    [InlineData(new[] { 1, 2, 3, 10, 11, 12 }, new[] { 10, 11, 12, 1, 2, 3 })]
    [InlineData(new[] { 1, 6, 12 }, new[] { 12, 1, 6 })]
    [InlineData(new[] { 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1 }, new[] { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12 })]
    public void Keeps_months_in_one_order(int[] months, int[] expected) =>
        Assert.Equal(expected, (Full with { BestMonths = months }).Tidy().BestMonths);

    [Theory]
    [InlineData("""{"type":"hike","style":"day-hike","miles":3}""")] // No name.
    [InlineData("""{"name":"A"}""")]
    [InlineData("""{"name":"A","type":"Not An Id"}""")]
    [InlineData("""{"name":"A","type":"hike","miles":3}""")] // No style.
    [InlineData("""{"name":"A","type":"hike","style":"stroll","miles":3}""")]
    [InlineData("""{"name":"A","type":"tour","style":"day-hike"}""")]
    [InlineData("""{"name":"A","type":"hike","style":"day-hike"}""")] // No distance.
    [InlineData("""{"name":"A","type":"hike","style":"day-hike","miles":0}""")]
    [InlineData("""{"name":"A","type":"tour","gainFt":-1}""")]
    [InlineData("""{"name":"A","type":"tour","estHours":0}""")]
    [InlineData("""{"name":"A","type":"tour","route":"circle"}""")]
    [InlineData("""{"name":"A","type":"tour","days":"a few"}""")]
    [InlineData("""{"name":"A","type":"tour","days":"4-3"}""")]
    [InlineData("""{"name":"A","type":"tour","bestMonths":[0]}""")]
    [InlineData("""{"name":"A","type":"tour","bestMonths":[13]}""")]
    [InlineData("""{"name":"A","type":"tour","bestMonths":["June"]}""")]
    [InlineData("""{"name":"A","type":"tour","bestMonths":[null]}""")]
    [InlineData("""{"name":"A","type":"tour","alltrails":"https://example.com"}""")]
    [InlineData("""{"name":"A","type":"tour","alltrails":"https://notalltrails.com/x"}""")]
    [InlineData("""{"name":"A","type":"tour","guide":"javascript:alert(1)"}""")]
    [InlineData("""{"name":"A","type":"tour","location":{"lat":91,"lng":0}}""")]
    [InlineData("""{"name":"A","type":"tour","location":{"lat":"x","lng":0}}""")]
    public async Task Rejects_a_bad_one(string excursion)
    {
        Assert.Equal(400, Status(await Edit(Slug, $$"""{"after":{{excursion}}}""")));
        Assert.Empty(_excursions.Edits);
    }

    [Theory]
    [InlineData(Slug, 200)]
    [InlineData("zion", 404)]
    [InlineData("zion--", 404)]
    [InlineData("zion--a--b", 404)]
    [InlineData("zion--a/b", 404)]
    [InlineData("zion--A", 404)]
    [InlineData("nowhere--hike", 404)]
    [InlineData("ca--hike", 404)] // A country there are no parks for.
    public async Task Only_lists_them_in_known_parks(string slug, int expected) => Assert.Equal(expected, Status(await Edit(slug, Add)));

    [Fact]
    public async Task Lists_ones_outside_the_parks_with_every_state_they_are_in()
    {
        const string slug = "us--monument-valley";
        Assert.Equal(400, Status(await Edit(slug, """{"after":{"name":"Monument Valley","type":"tour","regions":[" "]}}""")));
        Assert.Empty(_excursions.Edits);

        Assert.Equal(200, Status(await Edit(slug, """{"after":{"name":"Monument Valley","type":"tour","area":" ","regions":["Utah"," Arizona","Utah"],"location":{"lat":36.9800001,"lng":-110.1}}}""")));
        var after = _excursions.Edits.Single().Edit.After!;
        Assert.Equal(["Utah", "Arizona"], after.Regions!);
        Assert.Equal((null, new MapPoint(36.98, -110.1)), (after.Area, after.Location));
        Assert.Equal(200, Status(await Edit(slug, """{"before":{"name":"Monument Valley","type":"tour","regions":["Utah"]}}""")));
    }

    [Fact]
    public async Task Only_lets_the_owner_edit()
    {
        Assert.Equal(401, Status(await _sut.Edit(Request(null, Add), Slug, default)));
        _users.IsOwner = false;
        Assert.Equal(403, Status(await Edit(Slug, Add)));
        Assert.Empty(_excursions.Edits);
    }

    [Fact]
    public async Task Caches_for_readers_until_an_edit()
    {
        await _sut.Get(Request(null), default);
        await _sut.Get(Request(null), default);
        Assert.Equal(1, _excursions.Reads);
        await Edit(Slug, Add);
        await _sut.Get(Request(null), default);
        Assert.Equal(2, _excursions.Reads);
    }

    private Task<IActionResult> Edit(string slug, string body) => _sut.Edit(Request(Encode(OwnerSignIn), body), slug, default);
}
