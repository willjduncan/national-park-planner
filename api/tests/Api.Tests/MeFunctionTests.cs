using static ParkPlanner.Api.Tests.Requests;
using Azure.Data.Tables;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using ParkPlanner.Api.Functions;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;

namespace ParkPlanner.Api.Tests;

public class MeFunctionTests
{
    private const string OwnerSignIn = """{"identityProvider":"github","userId":"123","userDetails":"owner","userRoles":["anonymous","authenticated"]}""";
    private const string Visit = """{"after":{"years":[2026],"notes":"new"}}""";
    private const string Outing = """{"after":{"excursion":"zion--narrows","year":2026}}""";
    private const string Ranking = """{"before":{"places":[["arches"],["zion","sequoia"]]},"after":{"places":[["zion","sequoia"],[],["arches"]]}}""";
    private static readonly Guid Id = Guid.Parse("7f3c0000-0000-4000-8000-000000000001");
    private static readonly DateTimeOffset Now = new(2026, 12, 28, 9, 0, 0, TimeSpan.Zero);

    private readonly FakeStore _store = new();
    private readonly ProfileService _profiles;
    private readonly MeFunction _sut;

    public MeFunctionTests()
    {
        var places = new PlaceDirectory([new Place("zion", "US", 0, 0, "NPS", [])]);
        _profiles = new ProfileService(_store, places, new MemoryCache(new MemoryCacheOptions()));
        _sut = new MeFunction(_store, _profiles, places, new FakeExcursions("zion--narrows"), new SignedInRequests(_store, NullLogger<SignedInRequests>.Instance));
    }

    public static TheoryData<string?> NotSignedIn => new()
    {
        null,
        "",
        "not base64!",
        Encode("not json"),
        Encode("null"),
        Encode("""{"identityProvider":"github","userId":"123"}"""),
        Encode("""{"identityProvider":"github","userId":"123","userRoles":["anonymous"]}"""),
        Encode("""{"identityProvider":"github","userId":"a/b","userRoles":["authenticated"]}"""),
        Encode("""{"identityProvider":"github","userId":"","userRoles":["authenticated"]}"""),
    };

    [Theory]
    [MemberData(nameof(NotSignedIn))]
    public async Task Turns_away_anyone_not_signed_in(string? header)
    {
        Assert.Equal(401, Status(await _sut.Get(Request(header), default)));
        Assert.Equal(401, Status(await _sut.EditVisit(Request(header, Visit), "zion", default)));
        Assert.Equal(401, Status(await _sut.EditOuting(Request(header, Outing), Id, default)));
        Assert.Equal(401, Status(await _sut.EditRanking(Request(header, Ranking), "us", default)));
        Assert.Empty(_store.Edits);
    }

    [Theory]
    [InlineData("github", "999")]
    [InlineData("aad", "123")] // The same id from another provider is someone else.
    public async Task Turns_away_a_sign_in_that_is_not_linked_and_says_its_id(string provider, string id)
    {
        var header = Encode($$"""{"identityProvider":"{{provider}}","userId":"{{id}}","userRoles":["authenticated"]}""");
        var result = await _sut.Get(Request(header), default);
        Assert.Equal(403, Status(result));
        Assert.Contains(id, ((ObjectResult)result).Value!.ToString());
        Assert.Equal(403, Status(await _sut.EditOuting(Request(header, Outing), Id, default)));
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public async Task Returns_your_own_profile_even_when_private_and_never_lets_it_be_cached()
    {
        _store.IsPrivate = true;
        var req = Request(Encode(OwnerSignIn));
        var profile = Assert.IsType<Profile>(Assert.IsType<JsonResult>(await _sut.Get(req, default)).Value);
        Assert.Equal("owner", profile.Handle);
        Assert.Equal("no-store", req.HttpContext.Response.Headers.CacheControl);
    }

    [Fact]
    public async Task Saves_a_tidied_outing_to_the_signed_in_persons_records()
    {
        await EditOuting("""
            {"userId":"u2",
             "before":{"excursion":"zion--narrows","year":2026,"notes":"Old\r\n"},
             "after":{"excursion":"zion--narrows","year":2026,"date":"2026-06-20","partial":true,"miles":3.5,"gainFt":0,"rating":5,
                      "notes":"  Go early\r\n\r\nBring water ","company":{"name":" River Co ","url":" "}}}
            """);
        var before = new OutingContent("zion--narrows", 2026, null, false, null, null, null, "Old", null);
        var after = new OutingContent("zion--narrows", 2026, "2026-06-20", true, 3.5, 0, 5, "Go early\n\nBring water", new Company("River Co", null));
        Assert.Equal([("u1", $"outing {Id}", new Edit<OutingContent>(before, after))], _store.Edits);
    }

    [Fact]
    public async Task Saves_a_visit_with_its_years_in_order()
    {
        await EditVisit("""{"before":{"notes":"Old"},"after":{"years":[2026,2009,2026],"notes":"  "}}""");
        Assert.Equal([("u1", "visit zion", new Edit<VisitContent>(new([], "Old"), new([2009, 2026], null)))], _store.Edits);
    }

    [Fact]
    public async Task Can_remove_a_record()
    {
        Assert.Equal(200, Status(await EditOuting("""{"before":{"excursion":"zion--narrows","year":2026}}""")));
        Assert.Null(((Edit<OutingContent>)_store.Edits.Single().Edit).After);
    }

    [Fact]
    public async Task Shows_an_edit_in_the_public_profile_right_away()
    {
        await _profiles.GetPublicAsync("owner", default);
        await EditVisit(Visit);
        await _profiles.GetPublicAsync("owner", default);
        Assert.Equal(2, _store.HistoryReads);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("null")]
    [InlineData("""{"after":""")]
    [InlineData("""{"after":{"excursion":"zion--narrows","year":2026}}""", "text/plain")]
    [InlineData("""{"notes":"x","rating":5,"before":{"notes":"y"}}""")] // What pages sent before outings could be added. Never a removal.
    public async Task Rejects_a_bad_request(string body, string type = "application/json")
    {
        _store.NextStatus = EditStatus.Conflict; // As storage would answer the last one.
        Assert.NotEqual(200, Status(await _sut.EditOuting(Request(Encode(OwnerSignIn), body, type), Id, default)));
    }

    [Theory]
    [InlineData(""" "year":2026 """)] // No excursion.
    [InlineData(""" "excursion":"zion--unknown","year":2026 """)]
    [InlineData(""" "excursion":"zion--narrows" """)]
    [InlineData(""" "excursion":"zion--narrows","year":1850 """)]
    [InlineData(""" "excursion":"zion--narrows","year":2999 """)]
    [InlineData(""" "excursion":"zion--narrows","year":2025,"date":"2024-06-01" """)]
    [InlineData(""" "excursion":"zion--narrows","year":2025,"date":"2025-02-30" """)]
    [InlineData(""" "excursion":"zion--narrows","year":2025,"date":"June 1" """)]
    [InlineData(""" "excursion":"zion--narrows","year":2026,"rating":6 """)]
    [InlineData(""" "excursion":"zion--narrows","year":2026,"rating":0 """)]
    [InlineData(""" "excursion":"zion--narrows","year":2026,"rating":4.5 """)]
    [InlineData(""" "excursion":"zion--narrows","year":2026,"miles":0 """)]
    [InlineData(""" "excursion":"zion--narrows","year":2026,"gainFt":100 """)]
    [InlineData(""" "excursion":"zion--narrows","year":2026,"company":{"url":"https://example.com"} """)]
    [InlineData(""" "excursion":"zion--narrows","year":2026,"company":{"name":"x","url":"javascript:alert(1)"} """)]
    public async Task Rejects_a_bad_outing(string fields)
    {
        Assert.Equal(400, Status(await EditOuting($$"""{"after":{ {{fields}} } }""")));
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public async Task Accepts_today_but_not_a_later_date()
    {
        string Body(DateOnly day) => $$"""{"after":{"excursion":"zion--narrows","year":{{day.Year}},"date":"{{day:yyyy-MM-dd}}"} }""";
        Assert.Equal(200, Status(await EditOuting(Body(DateOnly.FromDateTime(DateTime.UtcNow)))));
        Assert.Equal(400, Status(await EditOuting(Body(DateOnly.FromDateTime(DateTime.UtcNow.AddDays(2))))));
    }

    [Fact]
    public async Task Never_turns_an_outing_into_another_excursion()
    {
        Assert.Equal(400, Status(await EditOuting("""{"before":{"excursion":"zion--old","year":2026},"after":{"excursion":"zion--narrows","year":2026}}""")));
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public async Task Rejects_a_bad_visit()
    {
        var longNotes = new string('x', Text.MaxNotesLength + 1);
        Assert.Equal(400, Status(await EditVisit($$"""{"after":{"notes":"{{longNotes}}"} }""")));
        Assert.Equal(400, Status(await EditVisit("""{"after":{"years":[20266]}}""")));
        Assert.Equal(404, Status(await _sut.EditVisit(Request(Encode(OwnerSignIn), Visit), "nowhere", default)));
        Assert.Empty(_store.Edits);
    }

    [Theory]
    [InlineData(EditStatus.Conflict, 409)]
    [InlineData(EditStatus.Refused, 400)]
    public async Task Says_when_an_edit_was_not_saved(EditStatus status, int expected)
    {
        _store.NextStatus = status;
        Assert.Equal(expected, Status(await EditOuting(Outing)));
    }

    [Fact]
    public async Task Says_when_storage_is_down()
    {
        _store.IsDown = true;
        Assert.Equal(503, Status(await _sut.Get(Request(Encode(OwnerSignIn)), default)));
    }

    [Fact]
    public void Loses_nothing_in_storage()
    {
        var full = new OutingContent("zion--narrows", 2026, "2026-06-20", true, 3.5, 0, 5, "Wet", new Company("River Co", "https://example.com"));
        var bare = new OutingContent("zion--narrows", 2026, null, false, null, null, null, null, null);
        var row = TableProfileStore.ApplyTo(new TableEntity("u", "o1") { ["coverPhotoId"] = "p1" }, full, Now);
        Assert.Equal(full, TableProfileStore.ToOutingContent(row));
        Assert.StartsWith("2026-12-28T09:00", row.GetString("editedAt"));

        // Clearing everything leaves only what the app doesn't edit.
        Assert.Equal(bare, TableProfileStore.ToOutingContent(TableProfileStore.ApplyTo(row, bare, Now)));
        Assert.Equal(["coverPhotoId", "editedAt", "excursionId", "isPartial", "year"], row.Keys.Except(["PartitionKey", "RowKey"]).Order());

        var visit = new VisitContent([2009, 2026], "Go");
        var place = TableProfileStore.ApplyTo(new TableEntity("u", "zion") { ["rankPosition"] = 4000 }, visit, Now);
        Assert.Equal(visit, TableProfileStore.ToVisitContent(place));
        Assert.Equal(4000, TableProfileStore.ToVisit(place).RankPosition);
    }

    [Fact]
    public void Ranks_a_new_visit_last_in_its_country()
    {
        Place In(string slug, string country) => new(slug, country, 0, 0, "x", []);
        var store = new TableProfileStore(TableStorage.Connect(null), new PlaceDirectory([In("zion", "US"), In("arches", "US"), In("nz-a", "NZ"), In("nz-b", "NZ")]));
        StoredVisit[] visits = [new("zion", 4000, [], null, null), new("nz-a", 2000, [], null, null)];
        Assert.Equal(5000, store.LastPosition(visits, "arches"));
        Assert.Equal(3000, store.LastPosition(visits, "nz-b"));
        Assert.Equal(1000, store.LastPosition([], "zion"));
    }

    [Fact]
    public async Task Saves_a_ranking_with_its_ties_in_a_set_order()
    {
        Assert.Equal(200, Status(await EditRanking(Ranking)));
        var (user, record, edit) = _store.Edits.Single();
        Assert.Equal(("u1", "ranking us"), (user, record));
        Assert.Equal(new RankingContent([["sequoia", "zion"], ["arches"]]), ((Edit<RankingContent>)edit).After);
    }

    [Theory]
    [InlineData("""{"after":{"places":[["zion"]]}}""")]
    [InlineData("""{"before":{"places":[["zion"]]}}""")]
    [InlineData("""{"before":{"places":[["zion"]]},"after":{}}""")]
    [InlineData("""{"before":{"places":[["zion"]]},"after":{"places":[["zion"],["zion"]]}}""")]
    [InlineData("""{"before":{"places":[["zion"]]},"after":{"places":[["zion",null]]}}""")]
    [InlineData("""{"before":{"places":[["zion"]]},"after":{"places":["zion"]}}""")]
    public async Task Rejects_a_bad_ranking(string body)
    {
        Assert.Equal(400, Status(await EditRanking(body)));
        Assert.Equal(404, Status(await _sut.EditRanking(Request(Encode(OwnerSignIn), Ranking), "xx", default)));
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public void Moves_only_the_parks_whose_position_changes()
    {
        TableEntity At(string place, object position) => new("u", place) { ["rankPosition"] = position, ["years"] = "[2026]", ["notes"] = "Go" };
        // Whole numbers and decimals are both in storage.
        TableEntity[] rows = [At("arches", 1000), At("zion", 2000.0), At("sequoia", 3000), At("kings-canyon", 3000)];
        Assert.Equal(new RankingContent([["arches"], ["zion"], ["kings-canyon", "sequoia"]]), TableProfileStore.ToRankingContent(rows));

        var after = new RankingContent([["zion"], ["arches"], ["kings-canyon", "sequoia"]]);
        var moves = TableProfileStore.Moves(rows, after);
        Assert.Equal([("arches", 2000.0), ("zion", 1000.0)], moves.Select(e => (e.RowKey, e.GetDouble("rankPosition")!.Value)));
        Assert.All(moves, e => Assert.DoesNotContain("notes", e.Keys));
        Assert.Empty(TableProfileStore.Moves(rows, TableProfileStore.ToRankingContent(rows)));

        Assert.True(after.HasSameParksAs(TableProfileStore.ToRankingContent(rows)));
        Assert.False(after.HasSameParksAs(TableProfileStore.ToRankingContent(rows[1..])));
    }

    private Task<IActionResult> EditRanking(string body) => _sut.EditRanking(Request(Encode(OwnerSignIn), body), "us", default);
    private Task<IActionResult> EditOuting(string body) => _sut.EditOuting(Request(Encode(OwnerSignIn), body), Id, default);
    private Task<IActionResult> EditVisit(string body) => _sut.EditVisit(Request(Encode(OwnerSignIn), body), "zion", default);
}
