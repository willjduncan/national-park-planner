using Azure.Data.Tables;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using ParkPlanner.Api.Functions;
using ParkPlanner.Api.Models;
using ParkPlanner.Api.Services;
using static ParkPlanner.Api.Tests.Requests;

namespace ParkPlanner.Api.Tests;

public class TipTests
{
    private const string OwnerSignIn = """{"identityProvider":"github","userId":"123","userRoles":["authenticated"]}""";
    private const string Add = """{"after":{"kind":"tip","category":"camping","text":"Book early","link":{"name":"DOC","url":"https://example.com"}}}""";

    private static readonly Guid Id = Guid.Parse("7f3c0000-0000-4000-8000-000000000001");
    private static readonly DateTimeOffset Now = new(2026, 12, 29, 9, 0, 0, TimeSpan.Zero);

    private readonly FakeStore _users = new();
    private readonly FakeTips _tips = new();
    private readonly TipsFunction _sut;

    public TipTests() => _sut = new TipsFunction(
        _tips,
        new PlaceDirectory([new Place("zion", "US", 0, 0, "NPS", [])]),
        new SharedReads(new MemoryCache(new MemoryCacheOptions()), NullLogger<SharedReads>.Instance),
        new SignedInRequests(_users, NullLogger<SignedInRequests>.Instance));

    [Fact]
    public void Loses_nothing_in_storage()
    {
        foreach (var tip in new TipContent[]
                 {
                     new("tip", "camping", null, "Book early", new TipLink("DOC", "https://example.com")),
                     new("tip", "other", "Tides", "Low tide only", null),
                     new("link", "booking", null, null, new TipLink("DOC", "https://example.com")),
                     new("tip", "camping", null, "Book early", null, ["day-hike", "tour"]),
                     new("tip", "camping", null, "Only on the park", null, []),
                 })
            Assert.Equal(tip, TableTipStore.ToTip(TableTipStore.ToRow("zion", Id, tip, null, 1000, "u1", Now)).Content);
    }

    [Fact]
    public void Keeps_the_author_when_someone_else_edits()
    {
        var old = TableTipStore.ToRow("zion", Id, new("tip", "camping", null, "Old", new TipLink("DOC", "https://example.com")), null, 3000, "u1", Now);
        Assert.False(old.ContainsKey("editedAt"));

        var edited = TableTipStore.ToRow("zion", Id, new("tip", "camping", null, "New", null), old, null, "u2", Now.AddDays(1));
        Assert.Equal(("u1", Now.ToString("O"), Now.AddDays(1).ToString("O")), (edited.GetString("createdBy"), edited.GetString("createdAt"), edited.GetString("editedAt")));
        Assert.Equal(3000, edited.GetDouble("position"));
        Assert.False(edited.ContainsKey("linkUrl"));
    }

    [Fact]
    public void Orders_tips_by_park_then_position()
    {
        TableEntity Row(string slug, string id, object position) => new(slug, id) { ["kind"] = "tip", ["category"] = "gear", ["text"] = id, ["position"] = position };
        var all = TableTipStore.InOrder([Row("zion", "c", 2000d), Row("arches", "x", 1000d), Row("zion", "b", 1500.5), Row("zion", "a", 1000)]);
        Assert.Equal(["arches", "zion"], all.Keys);
        Assert.Equal(["a", "b", "c"], all["zion"].Select(t => t.Id));
    }

    [Theory]
    [InlineData("""{"kind":"tip","text":"x"}""")]
    [InlineData("""{"category":"camping","text":"x"}""")]
    [InlineData("""{"kind":"photo","category":"camping","text":"x"}""")]
    [InlineData("""{"kind":"link","category":"camping","text":"x"}""")]
    [InlineData("""{"kind":"tip","category":"camping","link":{"name":"x","url":"https://example.com"}}""")]
    [InlineData("""{"kind":"tip","category":"Not An Id","text":"x"}""")]
    [InlineData("""{"kind":"tip","category":"camping"}""")]
    [InlineData("""{"kind":"tip","category":"camping","text":"  ","link":{}}""")]
    [InlineData("""{"kind":"tip","category":"other","text":"x"}""")]
    [InlineData("""{"kind":"tip","category":"camping","heading":"Mine","text":"x"}""")]
    [InlineData("""{"kind":"link","category":"camping","link":{"url":"https://example.com"}}""")]
    [InlineData("""{"kind":"link","category":"camping","link":{"name":"x"}}""")]
    [InlineData("""{"kind":"link","category":"camping","link":{"name":"x","url":"javascript:alert(1)"}}""")]
    [InlineData("""{"kind":"link","category":"camping","link":{"name":"x","url":"data:text/html,x"}}""")]
    [InlineData("""{"kind":"link","category":"camping","link":{"name":"x","url":"example.com"}}""")]
    [InlineData("""{"kind":"link","category":"camping","link":"x"}""")]
    [InlineData("""{"kind":"tip","category":"camping","text":"x","showOn":["Day hike"]}""")]
    [InlineData("""{"kind":"tip","category":"camping","text":"x","showOn":["a,b"]}""")]
    [InlineData("""{"kind":"tip","category":"camping","text":"x","showOn":[null]}""")]
    [InlineData("""{"kind":"tip","category":"camping","text":"x","showOn":"tour"}""")]
    public async Task Rejects_a_bad_tip(string tip)
    {
        Assert.Equal(400, Status(await Edit("zion", $$"""{"after":{{tip}}}""")));
        Assert.Empty(_tips.Edits);
    }

    [Theory]
    [InlineData("link", 300, null)]
    [InlineData("link", 301, "A link's note can be up to 300 characters.")]
    [InlineData("tip", 2000, null)]
    [InlineData("tip", 2001, "A tip can be up to 2,000 characters.")]
    public void Limits_the_text(string kind, int length, string? problem) =>
        Assert.Equal(problem, new TipContent(kind, "camping", null, new string('x', length), new TipLink("DOC", "https://example.com")).Problem());

    [Theory]
    [InlineData("{}")]
    [InlineData("null")]
    public async Task Rejects_an_edit_of_nothing(string body)
    {
        Assert.Equal(400, Status(await Edit("zion", body)));
        Assert.Empty(_tips.Edits);
    }

    [Theory]
    [InlineData("zion", 200)]
    [InlineData("zion--angels-landing", 200)]
    [InlineData("us", 200)]
    [InlineData("US", 404)]
    [InlineData("us--hike", 200)] // Outside the parks.
    [InlineData("ca--hike", 404)]
    [InlineData("nz", 404)] // No parks there in this test.
    [InlineData("nowhere", 404)]
    [InlineData("nowhere--hike", 404)]
    [InlineData("zion--a/b", 404)]
    [InlineData("Zion", 404)]
    public async Task Only_has_tips_on_known_parks_and_their_excursions(string slug, int expected) =>
        Assert.Equal(expected, Status(await Edit(slug, Add)));

    [Fact]
    public async Task Only_lets_the_owner_edit()
    {
        Assert.Equal(401, Status(await _sut.Edit(Request(null, Add), "zion", Id, default)));
        _users.IsOwner = false;
        Assert.Equal(403, Status(await Edit("zion", Add)));
        Assert.Empty(_tips.Edits);
    }

    [Fact]
    public async Task Tidies_what_it_saves()
    {
        await Edit("zion", """{"before":{"kind":"tip","category":"camping","text":"Old\r\n","link":{"name":" "}},"after":{"kind":"tip","category":"camping","text":" New ","link":{"name":" Book ","url":" https://example.com "}}}""");
        Assert.Equal(
            [new Edit<TipContent>(new("tip", "camping", null, "Old", null), new("tip", "camping", null, "New", new TipLink("Book", "https://example.com")))],
            _tips.Edits);
    }

    [Fact]
    public void Compares_where_it_shows_whatever_the_order()
    {
        TipContent On(params string[]? activities) => new TipContent("tip", "camping", null, "x", null, activities).Tidy();
        Assert.Equal(On("tour", "day-hike", "tour"), On("day-hike", "tour"));
        Assert.NotEqual(On("tour"), On("day-hike"));
        // Nowhere else, and wherever its category shows.
        Assert.NotEqual(On(), On(null));
    }

    [Fact]
    public async Task Says_when_a_tip_was_changed_somewhere_else()
    {
        _tips.Next = EditStatus.Conflict;
        Assert.Equal(409, Status(await Edit("zion", Add)));
    }

    [Fact]
    public async Task Caches_for_readers_but_not_after_an_edit_or_for_someone_signed_in()
    {
        await _sut.Get(Request(null), default);
        await _sut.Get(Request(null), default);
        Assert.Equal(1, _tips.Reads);
        await Edit("zion", Add);
        await _sut.Get(Request(null), default);
        Assert.Equal(2, _tips.Reads);
        var req = Request(Encode(OwnerSignIn));
        await _sut.Get(req, default);
        Assert.Equal(3, _tips.Reads);
        Assert.Equal("no-store", req.HttpContext.Response.Headers.CacheControl);
    }

    private Task<IActionResult> Edit(string slug, string body) => _sut.Edit(Request(Encode(OwnerSignIn), body), slug, Id, default);

    private sealed class FakeTips : ITipStore
    {
        public int Reads { get; private set; }
        public EditStatus Next { get; set; } = EditStatus.Saved;
        public List<Edit<TipContent>> Edits { get; } = [];

        public Task<IReadOnlyDictionary<string, IReadOnlyList<Tip>>> GetAllAsync(CancellationToken ct)
        {
            Reads++;
            return Task.FromResult<IReadOnlyDictionary<string, IReadOnlyList<Tip>>>(new Dictionary<string, IReadOnlyList<Tip>>());
        }

        public Task<EditResult<TipContent>> EditAsync(string slug, Guid id, Edit<TipContent> edit, string userId, CancellationToken ct)
        {
            Edits.Add(edit);
            return Task.FromResult(new EditResult<TipContent>(Next, edit.After));
        }
    }
}
