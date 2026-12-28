using System.Text;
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
    private const string Will = """{"identityProvider":"github","userId":"123","userDetails":"will","userRoles":["anonymous","authenticated"]}""";
    private const string NoChange = """{"notes":"new","before":{}}""";

    private readonly FakeStore _store = new();
    private readonly ProfileService _profiles;
    private readonly MeFunction _sut;

    public MeFunctionTests()
    {
        _profiles = new ProfileService(_store, new PlaceDirectory([]), new MemoryCache(new MemoryCacheOptions()));
        _sut = new MeFunction(_store, _profiles, NullLogger<MeFunction>.Instance);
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
        Assert.Equal(401, Status(await _sut.EditVisit(Request(header, NoChange), "zion", default)));
        Assert.Equal(401, Status(await _sut.EditOuting(Request(header, NoChange), "o1", default)));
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
        Assert.Equal(403, Status(await _sut.EditOuting(Request(header, NoChange), "o1", default)));
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public async Task Returns_your_own_profile_even_when_private_and_never_lets_it_be_cached()
    {
        _store.IsPrivate = true;
        var req = Request(Encode(Will));
        var profile = Assert.IsType<Profile>(Assert.IsType<JsonResult>(await _sut.Get(req, default)).Value);
        Assert.Equal("will", profile.Handle);
        Assert.Equal("no-store", req.HttpContext.Response.Headers.CacheControl);
    }

    [Fact]
    public async Task Saves_tidied_notes_and_a_rating_to_the_signed_in_persons_record()
    {
        var req = Request(Encode(Will), """{"notes":"  Go early\r\n\r\nBring water ","rating":5,"userId":"u2","before":{"notes":"Old\r\n"}}""");
        Assert.Equal(200, Status(await _sut.EditOuting(req, "o1", default)));
        Assert.Equal([("u1", "outing o1", new Editable("Old", null), new Editable("Go early\n\nBring water", 5))], _store.Edits);
    }

    [Fact]
    public async Task Clears_empty_notes()
    {
        await _sut.EditVisit(Request(Encode(Will), """{"notes":"  ","before":{"notes":"Old"}}"""), "zion", default);
        Assert.Equal(new Editable(null, null), _store.Edits.Single().After);
    }

    [Fact]
    public async Task Shows_an_edit_in_the_public_profile_right_away()
    {
        await _profiles.GetPublicAsync("will", default);
        await _sut.EditVisit(Request(Encode(Will), NoChange), "zion", default);
        await _profiles.GetPublicAsync("will", default);
        Assert.Equal(2, _store.HistoryReads);
    }

    [Theory]
    [InlineData("""{"notes":"x"}""")] // No "before".
    [InlineData("""{"rating":6,"before":{}}""")]
    [InlineData("""{"rating":0,"before":{}}""")]
    [InlineData("""{"rating":4.5,"before":{}}""")]
    [InlineData("""{"notes":""")]
    [InlineData("null")]
    [InlineData("""{"notes":"x","before":{}}""", "text/plain")]
    public async Task Rejects_a_bad_request(string body, string type = "application/json")
    {
        Assert.Equal(400, Status(await _sut.EditOuting(Request(Encode(Will), body, type), "o1", default)));
        Assert.Empty(_store.Edits);
    }

    [Fact]
    public async Task Rejects_notes_that_are_too_long_and_ratings_on_parks()
    {
        var longNotes = """{"notes":"LONG","before":{}}""".Replace("LONG", new string('x', MeFunction.MaxNotesLength + 1));
        Assert.Equal(400, Status(await _sut.EditVisit(Request(Encode(Will), longNotes), "zion", default)));
        Assert.Equal(400, Status(await _sut.EditVisit(Request(Encode(Will), """{"rating":4,"before":{}}"""), "zion", default)));
        Assert.Empty(_store.Edits);
    }

    [Theory]
    [InlineData(EditStatus.Conflict, 409)]
    [InlineData(EditStatus.NotFound, 404)]
    public async Task Says_when_an_edit_was_not_saved(EditStatus status, int expected)
    {
        _store.NextEdit = new EditResult(status, new Editable("Theirs", 2));
        Assert.Equal(expected, Status(await _sut.EditOuting(Request(Encode(Will), NoChange), "o1", default)));
    }

    [Fact]
    public async Task Says_when_storage_is_down()
    {
        _store.IsDown = true;
        Assert.Equal(503, Status(await _sut.Get(Request(Encode(Will)), default)));
    }

    [Fact]
    public void Changes_only_the_edited_columns_of_a_row()
    {
        var e = new TableEntity("u", "o1") { ["excursionId"] = "zion--x", ["miles"] = 3.5, ["notes"] = "Old", ["rating"] = 2 };
        TableProfileStore.Apply(e, new Editable(null, 4), new DateTimeOffset(2026, 12, 28, 9, 0, 0, TimeSpan.Zero));
        Assert.Equal(new Editable(null, 4), TableProfileStore.ToEditable(e));
        Assert.False(e.ContainsKey("notes"));
        Assert.Equal((3.5, "zion--x"), (e.GetDouble("miles"), e.GetString("excursionId")));
        Assert.StartsWith("2026-12-28T09:00", e.GetString("editedAt"));
    }

    private static string Encode(string json) => Convert.ToBase64String(Encoding.UTF8.GetBytes(json));

    private static HttpRequest Request(string? principal, string? body = null, string type = "application/json")
    {
        var req = new DefaultHttpContext().Request;
        if (principal is not null) req.Headers["x-ms-client-principal"] = principal;
        if (body is null) return req;
        var bytes = Encoding.UTF8.GetBytes(body);
        (req.Method, req.ContentType, req.ContentLength, req.Body) = ("PUT", type, bytes.Length, new MemoryStream(bytes));
        return req;
    }

    private static int Status(IActionResult result) => result switch
    {
        ObjectResult o => o.StatusCode ?? 200,
        JsonResult j => j.StatusCode ?? 200,
        _ => throw new ArgumentException($"Unexpected {result.GetType().Name}"),
    };
}
