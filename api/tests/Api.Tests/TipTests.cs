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
    private const string Add = """{"after":{"category":"camping","text":"Book early","link":{"name":"DOC","url":"https://example.com"}}}""";

    private static readonly Guid Id = Guid.Parse("7f3c0000-0000-4000-8000-000000000001");
    private static readonly DateTimeOffset Now = new(2026, 12, 29, 9, 0, 0, TimeSpan.Zero);

    private readonly FakeStore _users = new();
    private readonly FakeTips _tips = new();
    private readonly TipsFunction _sut;

    public TipTests() => _sut = new TipsFunction(
        _tips,
        new PlaceDirectory([new Place("zion", "US", 0, 0, "NPS", [])]),
        new MemoryCache(new MemoryCacheOptions()),
        new SignedInRequests(_users, NullLogger<SignedInRequests>.Instance),
        NullLogger<TipsFunction>.Instance);

    [Fact]
    public void Loses_nothing_in_storage()
    {
        foreach (var tip in new TipContent[]
                 {
                     new("camping", null, "Book early", new TipLink("DOC", "https://example.com")),
                     new("other", "Tides", "Low tide only", null),
                     new("booking", null, null, new TipLink("DOC", "https://example.com")),
                 })
            Assert.Equal(tip, TableTipStore.ToTip(TableTipStore.ToRow("zion", Id, tip, null, 1000, "u1", Now)).Content);
    }

    [Fact]
    public void Keeps_the_author_when_someone_else_edits()
    {
        var old = TableTipStore.ToRow("zion", Id, new("camping", null, "Old", new TipLink("DOC", "https://example.com")), null, 3000, "u1", Now);
        Assert.False(old.ContainsKey("editedAt"));

        var edited = TableTipStore.ToRow("zion", Id, new("camping", null, "New", null), old, null, "u2", Now.AddDays(1));
        Assert.Equal(("u1", Now.ToString("O"), Now.AddDays(1).ToString("O")), (edited.GetString("createdBy"), edited.GetString("createdAt"), edited.GetString("editedAt")));
        Assert.Equal(3000, edited.GetDouble("position"));
        Assert.False(edited.ContainsKey("linkUrl"));
    }

    [Fact]
    public void Orders_tips_by_park_then_position()
    {
        TableEntity Row(string slug, string id, object position) => new(slug, id) { ["category"] = "gear", ["text"] = id, ["position"] = position };
        var all = TableTipStore.InOrder([Row("zion", "c", 2000d), Row("arches", "x", 1000d), Row("zion", "b", 1500.5), Row("zion", "a", 1000)]);
        Assert.Equal(["arches", "zion"], all.Keys);
        Assert.Equal(["a", "b", "c"], all["zion"].Select(t => t.Id));
    }

    [Theory]
    [InlineData("""{"text":"x"}""")]
    [InlineData("""{"category":"Not An Id","text":"x"}""")]
    [InlineData("""{"category":"camping"}""")]
    [InlineData("""{"category":"camping","text":"  ","link":{}}""")]
    [InlineData("""{"category":"other","text":"x"}""")]
    [InlineData("""{"category":"camping","heading":"Mine","text":"x"}""")]
    [InlineData("""{"category":"camping","link":{"url":"https://example.com"}}""")]
    [InlineData("""{"category":"camping","link":{"name":"x"}}""")]
    [InlineData("""{"category":"camping","link":{"name":"x","url":"javascript:alert(1)"}}""")]
    [InlineData("""{"category":"camping","link":{"name":"x","url":"data:text/html,x"}}""")]
    [InlineData("""{"category":"camping","link":{"name":"x","url":"example.com"}}""")]
    [InlineData("""{"category":"camping","link":"x"}""")]
    public async Task Rejects_a_bad_tip(string tip)
    {
        Assert.Equal(400, Status(await Edit("zion", $$"""{"after":{{tip}}}""")));
        Assert.Empty(_tips.Edits);
    }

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
        await Edit("zion", """{"before":{"category":"camping","text":"Old\r\n","link":{"name":" "}},"after":{"category":"camping","text":" New ","link":{"name":" Book ","url":" https://example.com "}}}""");
        Assert.Equal(
            [new TipEdit(new("camping", null, "Old", null), new("camping", null, "New", new TipLink("Book", "https://example.com")))],
            _tips.Edits);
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
        public List<TipEdit> Edits { get; } = [];

        public Task<IReadOnlyDictionary<string, IReadOnlyList<Tip>>> GetAllAsync(CancellationToken ct)
        {
            Reads++;
            return Task.FromResult<IReadOnlyDictionary<string, IReadOnlyList<Tip>>>(new Dictionary<string, IReadOnlyList<Tip>>());
        }

        public Task<TipResult> EditAsync(string slug, Guid id, TipEdit edit, string userId, CancellationToken ct)
        {
            Edits.Add(edit);
            return Task.FromResult(new TipResult(Next, edit.After));
        }
    }
}
